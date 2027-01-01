import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createJsonTag } from '../dist/browser/index.js';

/** Runs the callback with a fake sendBeacon and fetch, and lists the requests in order. */
async function withRequests(run) {
  const requests = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const names = (json) => [JSON.parse(json)].flat().map(({ event }) => event.name);
  const bodies = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    sendBeacon: (_, body) => {
      const request = { via: 'beacon' };
      requests.push(request);
      bodies.push(body.text().then((json) => { request.events = names(json); }));
      return true;
    },
  } });
  const fetch = async (_, { body, headers, keepalive }) => {
    requests.push({ via: keepalive ? 'keepalive' : 'fetch', events: names(body), token: headers.get('x-token') });
    return new Response(null, { status: 204 });
  };
  try {
    await run({ fetch, requests });
    await Promise.all(bodies);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
  return requests.map(({ via, events, token }) => [via, events.join('+'), ...(token ? [token] : [])]);
}
const event = (name) => ({ event: { name } });

test('an event with its own transport skips the batch, the others stay in it', async () => {
  const requests = await withRequests(async ({ fetch }) => {
    const jsonTag = createJsonTag({ fetch, batch: { enabled: true, delay: 1000 } });
    await jsonTag.send(event('one'));
    assert.equal((await jsonTag.send(event('click'), { transport: 'sendBeacon' })).state, 'sent');
    assert.equal((await jsonTag.send(event('leave'), { transport: 'fetchKeepalive' })).state, 'sent');
    assert.equal((await jsonTag.send(event('two'), { transport: 'fetch' })).state, 'queued');
    await jsonTag.flush();
  });
  assert.deepEqual(requests, [['beacon', 'click'], ['keepalive', 'leave'], ['fetch', 'one+two']]);
});

test('the transport of the instance stays the default', async () => {
  const requests = await withRequests(async ({ fetch }) => {
    const jsonTag = createJsonTag({ fetch, transport: 'sendBeacon' });
    await jsonTag.send(event('one'));
    await jsonTag.send(event('two'), { transport: 'fetch' });
    await jsonTag.send(event('three'), {});
  });
  assert.deepEqual(requests, [['beacon', 'one'], ['fetch', 'two'], ['beacon', 'three']]);
});

test('sendBeacon is replaced by fetchKeepalive if there are headers', async () => {
  const requests = await withRequests(async ({ fetch }) => {
    const withHeaders = createJsonTag({ fetch, headers: { 'X-Token': 'abc' } });
    await withHeaders.send(event('one'), { transport: 'sendBeacon' });
    const withoutHeaders = createJsonTag({ fetch, headers: {} });
    await withoutHeaders.send(event('two'), { transport: 'sendBeacon' });
  });
  assert.deepEqual(requests, [['keepalive', 'one', 'abc'], ['beacon', 'two']]);
});

test('events that waited for consent are sent in order with the default transport', async () => {
  const requests = await withRequests(async ({ fetch }) => {
    const jsonTag = createJsonTag({ fetch, wait_for_consent: true });
    await jsonTag.send(event('page_view'));
    assert.equal((await jsonTag.send(event('click'), { transport: 'sendBeacon' })).state, 'waiting');
    jsonTag.setConsent(true);
    await jsonTag.send(event('later'), { transport: 'sendBeacon' });
    await jsonTag.flush();
    jsonTag.setConsent(false);
    assert.equal((await jsonTag.send(event('denied'), { transport: 'sendBeacon' })).state, 'dropped');
  });
  assert.deepEqual(requests, [['fetch', 'page_view'], ['fetch', 'click'], ['beacon', 'later']]);
});

test('format and event data also apply to events with their own transport', async () => {
  const bodies = [];
  const jsonTag = createJsonTag({
    common_event_data: true,
    fetch: async (_, { body }) => { bodies.push(JSON.parse(body)); return new Response(null, { status: 204 }); },
    format: 'json_client',
  });
  await jsonTag.send(event('click'), { transport: 'fetchKeepalive' });
  assert.equal(bodies[0].event_name, 'click');
  assert.equal(bodies[0].event_id, bodies[0].event.id);
  assert.equal('transport' in bodies[0], false);
});

test('an invalid transport of an event is rejected, also while waiting', async () => {
  const jsonTag = createJsonTag({ wait_for_consent: true });
  await assert.rejects(jsonTag.send(event('one'), { transport: 'beacon' }), /must be one of/);
  assert.equal(jsonTag.pending(), 0);
  const own = createJsonTag({ transport: () => true });
  await assert.rejects(own.send(event('one'), { transport: 'sendBeacon' }), /uses your own/);
});
