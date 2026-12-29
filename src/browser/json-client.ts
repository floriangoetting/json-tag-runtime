import type {
  JsonTagTransport,
  ProducerEvent,
  TransportPayload,
} from '../core/index.js';

/** JSON Client hands the payload to server-side GTM, which reads these top-level fields. */
function toJsonClientEvent(event: ProducerEvent): ProducerEvent {
  return {
    ...event,
    event_name: event.event_name ?? event.event.name,
    timestamp: event.timestamp ?? Date.parse(event.event.occurred_at),
  };
}

export function withJsonClientFormat(transport: JsonTagTransport): JsonTagTransport {
  return {
    send(payload: TransportPayload, context) {
      return transport.send(
        Array.isArray(payload) ? payload.map(toJsonClientEvent) : toJsonClientEvent(payload),
        context,
      );
    },
  };
}
