import type {
  JsonTagTransport,
  TransportPayload,
  TransportResult,
} from '../core/index.js';
import { base64EncodeUtf8, isCompressionStreamSafe } from './encoding.js';

export const BROWSER_TRANSPORTS = ['fetch', 'fetchKeepalive', 'sendBeacon'] as const;
export type BrowserTransportName = typeof BROWSER_TRANSPORTS[number];

export interface BrowserHttpTransportOptions {
  /**
   * With `compression`, sends base64 to `<endpoint>/ba` whenever gzip cannot be used.
   * The receiver has to support this path, as JSON Client does.
   */
  base64_fallback?: boolean;
  compression?: boolean;
  credentials?: RequestCredentials;
  endpoint: string;
  fetch?: typeof globalThis.fetch;
  /** sendBeacon cannot send headers, with headers it is replaced by fetchKeepalive. */
  headers?: Record<string, string>;
  transport?: BrowserTransportName;
}

function responseResult(status: number, response?: unknown): TransportResult {
  return {
    accepted: status >= 200 && status < 300,
    response,
    retryable: status === 408 || status === 429 || status >= 500,
    status,
  };
}

async function parseResponse(response: Response): Promise<unknown> {
  const body = await response.text();
  if (body === '') {
    return undefined;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }

  return body;
}

async function gzipBody(json: string): Promise<Blob> {
  const compressed = new Blob([json])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Response(compressed).blob();
}

export function createBrowserHttpTransport(
  options: BrowserHttpTransportOptions,
): JsonTagTransport {
  const sendMethod = options.transport ?? 'fetch';
  const hasHeaders = Object.keys(options.headers ?? {}).length > 0;
  const fetchImplementation = options.fetch ?? globalThis.fetch;

  return {
    async send(payload: TransportPayload): Promise<TransportResult> {
      const json = JSON.stringify(payload);
      const useGzip = options.compression === true
        && sendMethod === 'fetch'
        && isCompressionStreamSafe();
      const useBase64 = options.compression === true
        && options.base64_fallback === true
        && !useGzip;
      const endpoint = useBase64 ? `${options.endpoint}/ba` : options.endpoint;
      const encoded = useBase64 ? base64EncodeUtf8(json) : json;

      if (
        sendMethod === 'sendBeacon'
        && !hasHeaders
        && typeof navigator !== 'undefined'
        && typeof navigator.sendBeacon === 'function'
      ) {
        const accepted = navigator.sendBeacon(
          endpoint,
          useBase64 ? encoded : new Blob([json], { type: 'application/json' }),
        );
        return { accepted, retryable: !accepted };
      }

      if (typeof fetchImplementation !== 'function') {
        return { accepted: false, retryable: false };
      }

      const headers = new Headers(options.headers);
      headers.set('Content-Type', 'application/json');
      let body: BodyInit = encoded;

      if (useGzip) {
        body = await gzipBody(json);
        headers.set('Content-Encoding', 'gzip');
      }

      try {
        const response = await fetchImplementation(endpoint, {
          body,
          credentials: options.credentials ?? 'include',
          headers,
          keepalive: sendMethod === 'fetchKeepalive' || sendMethod === 'sendBeacon',
          method: 'POST',
        });
        return responseResult(response.status, await parseResponse(response));
      } catch (error) {
        return { accepted: false, response: error, retryable: true };
      }
    },
  };
}
