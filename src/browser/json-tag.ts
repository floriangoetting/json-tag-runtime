import {
  createJsonTagCore,
  JsonTagConfigurationError,
  type BatchOptions,
  type JsonTag,
  type JsonTagErrorContext,
  type JsonTagTransport,
  type JsonTagTransportFunction,
  type ProducerEvent,
  type ProducerEventInput,
  type RetryOptions,
  type SendResult,
} from '../core/index.js';
import { prepareEvent } from '../core/event.js';
import type { BrowserIdentity } from './identity.js';
import { withBrowserContext, withCommonEventData } from './context.js';
import { withEventId, withJsonClientFormat } from './json-client.js';
import {
  BROWSER_TRANSPORTS,
  createBrowserHttpTransport,
  type BrowserHttpTransportOptions,
  type BrowserTransportName,
} from './transport.js';

/** `json_client` adds the fields that JSON Client expects in server-side GTM. */
export type BrowserPayloadFormat = 'default' | 'json_client';

export interface BrowserJsonTagOptions extends Omit<
  BrowserHttpTransportOptions,
  'base64_fallback' | 'endpoint' | 'transport'
> {
  /** Device and session IDs, created with `browserIdentity()`. Without it, no IDs are stored. */
  identity?: BrowserIdentity;
  batch?: BatchOptions;
  /** Adds the objects `page` and `context`, with full URLs. Default: false. */
  browser_context?: boolean;
  clean_payload?: boolean;
  /** Adds the flat fields that many server-side GTM tags read, such as `page_location`. Default: false. */
  common_event_data?: boolean;
  endpoint?: string;
  format?: BrowserPayloadFormat;
  id_factory?: () => string;
  now?: () => Date;
  on_error?: (error: unknown, context: JsonTagErrorContext) => void;
  retry?: RetryOptions;
  /** Default for all events. A single event can use another one, see `BrowserSendOptions`. */
  transport?: BrowserTransportName | JsonTagTransport | JsonTagTransportFunction;
  /** Keeps events in memory until the first `setConsent()`. Default: false. */
  wait_for_consent?: boolean;
}

/** Consent choices, for example `{ analytics: true, marketing: false }`. */
export type BrowserConsent = Record<string, unknown>;

export interface BrowserSendOptions {
  /**
   * Transport for this event only. `sendBeacon` and `fetchKeepalive` also arrive when the page
   * closes, so they skip the batch and are sent immediately.
   */
  transport?: BrowserTransportName;
}

export interface BrowserJsonTag extends JsonTag {
  send(input: ProducerEventInput, options?: BrowserSendOptions): Promise<SendResult>;
  /**
   * An object allows sending and is added to every event as `consent`, `true` allows sending
   * without adding a field. `false` discards waiting and later events,
   * but not events that were already allowed.
   */
  setConsent(consent: BrowserConsent | boolean): void;
}

/** More events than this before a consent decision are dropped, so that memory use stays limited. */
const MAX_WAITING_EVENTS = 100;

function browserId(): string {
  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('crypto.randomUUID() is required; configure id_factory for older browsers');
  }

  return globalThis.crypto.randomUUID();
}

function resolveTransport(options: BrowserJsonTagOptions): JsonTagTransport {
  const format = options.format ?? 'default';
  if (format !== 'default' && format !== 'json_client') {
    throw new JsonTagConfigurationError("format must be 'default' or 'json_client'");
  }

  let transport = createTransport(options);
  if (options.common_event_data === true) transport = withEventId(transport);
  return format === 'json_client' ? withJsonClientFormat(transport) : transport;
}

function createTransport(options: BrowserJsonTagOptions): JsonTagTransport {
  if (typeof options.transport === 'function') {
    return { send: options.transport };
  }

  if (options.transport && typeof options.transport === 'object') {
    return options.transport;
  }

  const transportOptions: BrowserHttpTransportOptions = {
    base64_fallback: options.format === 'json_client',
    endpoint: options.endpoint ?? '/api/client-events',
  };
  if (options.compression !== undefined) transportOptions.compression = options.compression;
  if (options.credentials !== undefined) transportOptions.credentials = options.credentials;
  if (options.fetch !== undefined) transportOptions.fetch = options.fetch;
  if (options.headers !== undefined) transportOptions.headers = options.headers;
  if (options.transport !== undefined) transportOptions.transport = options.transport;

  return createBrowserHttpTransport(transportOptions);
}

export function createJsonTag(options: BrowserJsonTagOptions = {}): BrowserJsonTag {
  const { identity } = options;
  if (identity !== undefined && typeof identity?.enrich !== 'function') {
    throw new JsonTagConfigurationError('identity must be created with browserIdentity()');
  }

  const now = options.now ?? (() => new Date());
  const coreOptions = {
    id_factory: options.id_factory ?? browserId,
    now,
    origin: 'frontend',
    ...(options.clean_payload === undefined ? {} : { clean_payload: options.clean_payload }),
    ...(options.on_error === undefined ? {} : { on_error: options.on_error }),
    ...(options.retry === undefined ? {} : { retry: options.retry }),
  };
  const core = createJsonTagCore({
    ...coreOptions,
    ...(options.batch === undefined ? {} : { batch: options.batch }),
    transport: resolveTransport(options),
  });

  // Events with their own transport are sent without a batch.
  const unbatched = new Map<BrowserTransportName, JsonTag>();
  const coreFor = (transport: BrowserTransportName | undefined): JsonTag => {
    if (transport === undefined) return core;
    if (!BROWSER_TRANSPORTS.includes(transport)) {
      throw new JsonTagConfigurationError(`transport of an event must be one of: ${BROWSER_TRANSPORTS.join(', ')}`);
    }
    if (options.transport !== undefined && typeof options.transport !== 'string') {
      throw new JsonTagConfigurationError('An event cannot choose a transport when createJsonTag() uses your own');
    }
    if (transport === 'fetch' && (options.transport ?? 'fetch') === 'fetch') return core;
    let target = unbatched.get(transport);
    if (!target) {
      target = createJsonTagCore({ ...coreOptions, transport: resolveTransport({ ...options, transport }) });
      unbatched.set(transport, target);
    }
    return target;
  };

  const enriching = new Set<Promise<unknown>>();
  const deliver = async (input: ProducerEventInput, target = core): Promise<SendResult> => {
    const enriched = identity ? identity.enrich(input, now) : input;
    if (!(enriched instanceof Promise)) return target.send(enriched);
    // flush() must wait for Web Lock work before draining the batch queue.
    const prepared = enriched.then((value) => { enriching.delete(prepared); return value; });
    enriching.add(prepared);
    try { return await target.send(await prepared); }
    finally { enriching.delete(prepared); }
  };

  // undefined: no decision yet
  let consent: BrowserConsent | boolean | undefined = options.wait_for_consent === true ? undefined : true;
  let waiting: ProducerEvent[] = [];
  const withConsent = <T extends ProducerEventInput>(input: T): T =>
    typeof consent === 'object' ? { consent, ...input } : input;

  // Set while released events are being sent. Ends with the last event in line.
  let release: Promise<void> | undefined;
  let inLine = 0;
  // One after another: JSON Client assigns the IDs with its first response. Parallel requests
  // of a new visitor would get different ones.
  const deliverInLine = (event: ProducerEvent, target = core): Promise<SendResult> => {
    inLine += 1;
    const result = (release ?? Promise.resolve()).then(() => {
      inLine -= 1;
      return deliver(event, target);
    });
    const done: Promise<void> = result.then(() => undefined, () => undefined).then(() => {
      if (release === done) release = undefined;
    });
    release = done;
    return result;
  };

  return {
    async flush() {
      await release;
      await Promise.allSettled([...enriching]);
      return core.flush();
    },
    pending: () => core.pending() + enriching.size + waiting.length + inLine,
    async send(input: ProducerEventInput, sendOptions: BrowserSendOptions = {}) {
      const target = coreFor(sendOptions.transport);
      let event = input;
      if (options.browser_context === true) event = withBrowserContext(event);
      if (options.common_event_data === true) event = withCommonEventData(event);
      const allowed = consent !== undefined && consent !== false;
      if (allowed && !release) return deliver(withConsent(event), target);

      // Sets the ID and time now, not when the event is sent.
      const prepared = prepareEvent(event, {
        ...coreOptions,
        clean_payload: options.clean_payload ?? true,
      });
      if (allowed) return deliverInLine(withConsent(prepared), target);
      if (consent === false || waiting.length >= MAX_WAITING_EVENTS) {
        return { event: prepared, state: 'dropped' };
      }
      // Released with the default transport: the page is still open then, and the order is kept.
      waiting.push(prepared);
      return { event: prepared, state: 'waiting' };
    },
    setConsent(value) {
      if (typeof value !== 'boolean' && (!value || typeof value !== 'object' || Array.isArray(value))) {
        throw new JsonTagConfigurationError('setConsent() expects an object, true or false');
      }
      // A copy, because consent managers may change their object before the visitor saves the choice.
      consent = typeof value === 'boolean' ? value : JSON.parse(JSON.stringify(value)) as BrowserConsent;
      const decided = waiting;
      waiting = [];
      if (consent === false) return;
      // The decision is final for these events. A later one only applies to later events.
      for (const event of decided.map(withConsent)) {
        deliverInLine(event).catch((error) => {
          options.on_error?.(error, { attempt: 1, events: [event] });
        });
      }
    },
  };
}

export { createBrowserHttpTransport } from './transport.js';
export type {
  BrowserHttpTransportOptions,
  BrowserTransportName,
} from './transport.js';
export type {
  BatchOptions,
  FlushResult,
  JsonTag,
  JsonTagErrorContext,
  JsonTagTransport,
  JsonTagTransportFunction,
  ProducerEvent,
  ProducerEventInput,
  RetryOptions,
  SendResult,
  TransportResult,
} from '../core/index.js';
