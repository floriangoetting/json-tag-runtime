import type {
  JsonTagTransport,
  ProducerEvent,
  TransportPayload,
} from '../core/index.js';

/** Changes every event right before it is sent, when its ID and time are known. */
function withMappedEvents(
  transport: JsonTagTransport,
  map: (event: ProducerEvent) => ProducerEvent,
): JsonTagTransport {
  return {
    send(payload: TransportPayload, context) {
      return transport.send(Array.isArray(payload) ? payload.map(map) : map(payload), context);
    },
  };
}

/** JSON Client hands the payload to server-side GTM, which reads these top-level fields. */
export function withJsonClientFormat(transport: JsonTagTransport): JsonTagTransport {
  return withMappedEvents(transport, (event) => ({
    ...event,
    event_name: event.event_name ?? event.event.name,
    timestamp: event.timestamp ?? Date.parse(event.event.occurred_at),
  }));
}

/** Server-side GTM tags, for example for Meta, read `event_id` to deduplicate events. */
export function withEventId(transport: JsonTagTransport): JsonTagTransport {
  return withMappedEvents(transport, (event) => ({
    ...event,
    event_id: event.event_id ?? event.event.id,
  }));
}
