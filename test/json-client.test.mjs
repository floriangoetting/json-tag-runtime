import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { createJsonTag } from '../dist/browser/index.js';

const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function setNavigator(value) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
}

afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete globalThis.navigator;
});

function setup(options = {}) {
  const requests = [];
  const jsonTag = createJsonTag({
    browser_context: false,
    endpoint: '/sst/measure',
    fetch: async (url, request) => {
      requests.push({ url, ...request });
      return Response.json({ status: 'ok' });
    },
    format: 'json_client',
    id_factory: () => 'event-1',
    now: () => new Date('2026-07-22T12:34:56.000Z'),
    ...options,
  });
  return { jsonTag, requests };
}

const decodeBase64 = (body) => JSON.parse(Buffer.from(body, 'base64').toString('utf8'));

test('json_client adds event_name and timestamp and keeps the event', async () => {
  const { jsonTag, requests } = setup();
  await jsonTag.send({ event: { name: 'create_link' }, valid: false, count: 0 });

  assert.equal(requests[0].url, '/sst/measure');
  assert.deepEqual(JSON.parse(requests[0].body), {
    count: 0,
    event: {
      id: 'event-1',
      name: 'create_link',
      occurred_at: '2026-07-22T12:34:56.000Z',
      origin: 'frontend',
    },
    event_name: 'create_link',
    timestamp: Date.parse('2026-07-22T12:34:56.000Z'),
    valid: false,
  });
});

test('json_client keeps event_name and timestamp set by the caller', async () => {
  const { jsonTag, requests } = setup();
  await jsonTag.send({ event: { name: 'one' }, event_name: 'custom', timestamp: 42 });

  const payload = JSON.parse(requests[0].body);
  assert.equal(payload.event_name, 'custom');
  assert.equal(payload.timestamp, 42);
});

test('json_client maps every event of a batch', async () => {
  const { jsonTag, requests } = setup({ batch: { enabled: true, delay: 1000 } });
  await jsonTag.send({ event: { name: 'one' } });
  await jsonTag.send({ event: { name: 'two' } });
  await jsonTag.flush();

  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body).map((event) => event.event_name), ['one', 'two']);
});

test('json_client also applies to a custom transport', async () => {
  let payload;
  const { jsonTag } = setup({ transport: (value) => { payload = value; } });
  await jsonTag.send({ event: { name: 'one' } });

  assert.equal(payload.event_name, 'one');
});

test('json_client compresses with gzip where it is safe', async () => {
  setNavigator({ userAgent: CHROME });
  const { jsonTag, requests } = setup({ compression: true });
  await jsonTag.send({ event: { name: 'one' } });

  assert.equal(requests[0].url, '/sst/measure');
  assert.equal(requests[0].headers.get('Content-Encoding'), 'gzip');
  const json = await new Response(
    requests[0].body.stream().pipeThrough(new DecompressionStream('gzip')),
  ).json();
  assert.equal(json.event_name, 'one');
});

test('json_client falls back to base64 in Safari', async () => {
  setNavigator({ userAgent: SAFARI });
  const { jsonTag, requests } = setup({ compression: true });
  await jsonTag.send({ event: { name: 'one' }, label: 'Grüße' });

  assert.equal(requests[0].url, '/sst/measure/ba');
  assert.equal(requests[0].headers.has('Content-Encoding'), false);
  assert.equal(decodeBase64(requests[0].body).label, 'Grüße');
});

test('json_client uses base64 for fetchKeepalive and sendBeacon', async () => {
  const beacons = [];
  setNavigator({
    userAgent: CHROME,
    sendBeacon: (url, body) => { beacons.push({ url, body }); return true; },
  });

  const keepalive = setup({ compression: true, transport: 'fetchKeepalive' });
  await keepalive.jsonTag.send({ event: { name: 'one' } });
  assert.equal(keepalive.requests[0].url, '/sst/measure/ba');
  assert.equal(keepalive.requests[0].keepalive, true);
  assert.equal(decodeBase64(keepalive.requests[0].body).event_name, 'one');

  const beacon = setup({ compression: true, transport: 'sendBeacon' });
  await beacon.jsonTag.send({ event: { name: 'two' } });
  assert.equal(beacons[0].url, '/sst/measure/ba');
  assert.equal(decodeBase64(beacons[0].body).event_name, 'two');
});

test('the default format is unchanged and never uses the base64 path', async () => {
  setNavigator({ userAgent: SAFARI });
  const { jsonTag, requests } = setup({ compression: true, format: undefined, transport: 'fetchKeepalive' });
  await jsonTag.send({ event: { name: 'one' } });

  assert.equal(requests[0].url, '/sst/measure');
  const payload = JSON.parse(requests[0].body);
  assert.equal('event_name' in payload, false);
  assert.equal('timestamp' in payload, false);
});

test('the default format compresses with gzip, but sends plain JSON in Safari', async () => {
  for (const [userAgent, encoding] of [[CHROME, 'gzip'], [SAFARI, null]]) {
    setNavigator({ userAgent });
    const { jsonTag, requests } = setup({ compression: true, format: undefined });
    await jsonTag.send({ event: { name: 'one' } });

    assert.equal(requests[0].url, '/sst/measure');
    assert.equal(requests[0].headers.get('Content-Encoding'), encoding);
    const body = encoding
      ? await new Response(requests[0].body.stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : requests[0].body;
    assert.equal(JSON.parse(body).event.name, 'one');
  }
});

test('an unknown format is rejected', () => {
  assert.throws(() => createJsonTag({ format: 'gtm' }), /format must be/);
});
