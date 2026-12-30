import {
  createJsonTagCore,
  JsonTagConfigurationError,
  type BatchOptions,
  type JsonTag,
  type JsonTagErrorContext,
  type JsonTagTransport,
  type JsonTagTransportFunction,
  type ProducerEventInput,
  type RetryOptions,
} from '../core/index.js';
import type { BrowserIdentity } from './identity.js';
import { withBrowserContext, withCommonEventData } from './context.js';
import { withEventId, withJsonClientFormat } from './json-client.js';
import {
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
  transport?: BrowserTransportName | JsonTagTransport | JsonTagTransportFunction;
}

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

export function createJsonTag(options: BrowserJsonTagOptions = {}): JsonTag {
  const { identity } = options;
  if (identity !== undefined && typeof identity?.enrich !== 'function') {
    throw new JsonTagConfigurationError('identity must be created with browserIdentity()');
  }

  const now = options.now ?? (() => new Date());
  const coreOptions = {
    id_factory: options.id_factory ?? browserId,
    now,
    origin: 'frontend',
    transport: resolveTransport(options),
  };
  const core = createJsonTagCore({
    ...coreOptions,
    ...(options.batch === undefined ? {} : { batch: options.batch }),
    ...(options.clean_payload === undefined ? {} : { clean_payload: options.clean_payload }),
    ...(options.on_error === undefined ? {} : { on_error: options.on_error }),
    ...(options.retry === undefined ? {} : { retry: options.retry }),
  });

  const enriching = new Set<Promise<unknown>>();
  const sendEnriched = (input: ProducerEventInput) => {
    let event = input;
    if (options.browser_context === true) event = withBrowserContext(event);
    if (options.common_event_data === true) event = withCommonEventData(event);
    return core.send(event);
  };
  return {
    async flush() {
      await Promise.allSettled([...enriching]);
      return core.flush();
    },
    pending: () => core.pending() + enriching.size,
    async send(input: ProducerEventInput) {
      const enriched = identity ? identity.enrich(input, now) : input;
      if (!(enriched instanceof Promise)) return sendEnriched(enriched);
      // flush() must wait for Web Lock work before draining the batch queue.
      const prepared = enriched.then((value) => { enriching.delete(prepared); return value; });
      enriching.add(prepared);
      try { return await sendEnriched(await prepared); }
      finally { enriching.delete(prepared); }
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
