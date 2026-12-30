import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createJsonTag as createBrowserJsonTag } from '../dist/browser/index.js';
import { createJsonTag as createNodeJsonTag } from '../dist/node/index.js';

test('browser adapter creates event ID, time and origin, but adds no page data by default', async () => {
  let payload;
  const jsonTag = createBrowserJsonTag({
    id_factory: () => 'browser-event-1',
    now: () => new Date('2026-07-22T12:34:56.000Z'),
    transport(value) {
      payload = value;
    },
  });

  await jsonTag.send({ event: { name: 'marketplace_view', origin: 'backend' } });

  assert.equal(payload.event.id, 'browser-event-1');
  assert.equal(payload.event.occurred_at, '2026-07-22T12:34:56.000Z');
  assert.equal(payload.event.origin, 'frontend');
  assert.deepEqual(Object.keys(payload), ['event']);
});

test('browser fetch keepalive transport sends JSON and accepts an empty response', async () => {
  let request;
  const jsonTag = createBrowserJsonTag({
    endpoint: '/api/client-events',
    fetch: async (url, options) => {
      request = { url, options };
      return new Response(null, { status: 202 });
    },
    id_factory: () => 'browser-event-2',
    now: () => new Date('2026-07-22T12:34:56.000Z'),
    transport: 'fetchKeepalive',
  });

  const result = await jsonTag.send({ event: { name: 'listing_view' } });

  assert.equal(result.transport.accepted, true);
  assert.equal(request.url, '/api/client-events');
  assert.equal(request.options.keepalive, true);
  assert.equal(request.options.credentials, 'include');
  assert.equal(
    JSON.parse(request.options.body).event.id,
    'browser-event-2',
  );
});

test('node adapter passes events to an application transport without browser APIs', async () => {
  let payload;
  const jsonTag = createNodeJsonTag({
    transport(value) {
      payload = value;
    },
  });

  await jsonTag.send({
    event: {
      id: 'backend-event-1',
      name: 'trade_completed',
      occurred_at: '2026-07-22T12:34:56.000Z',
    },
    trade: { id: 'trade-1' },
  });

  assert.equal(payload.event.origin, 'backend');
  assert.equal(payload.trade.id, 'trade-1');
});

const PAGE = 'https://shop.example.test/marketplace?fbclid=abc#details';
const REFERRER = 'https://referrer.test/campaign?id=1';

function browserPage(t) {
  const globals = {
    document: { characterSet: 'UTF-8', referrer: REFERRER, title: 'Marketplace' },
    location: { hostname: 'shop.example.test', href: PAGE, pathname: '/marketplace' },
    navigator: { language: 'de-DE' },
    window: { innerHeight: 600, innerWidth: 800, screen: { height: 1080, width: 1920 } },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
}

async function sent(options, input = {}) {
  let payload;
  const jsonTag = createBrowserJsonTag({
    id_factory: () => 'event-1',
    transport(value) { payload = value; },
    ...options,
  });
  await jsonTag.send({ event: { name: 'page_view' }, ...input });
  const { event, ...rest } = payload;
  assert.equal(event.id, 'event-1');
  return rest;
}

const COMMON_EVENT_DATA = {
  event_id: 'event-1',
  language: 'de-DE',
  page_encoding: 'UTF-8',
  page_hostname: 'shop.example.test',
  page_location: PAGE,
  page_path: '/marketplace',
  page_referrer: REFERRER,
  page_title: 'Marketplace',
  screen_resolution: '1920x1080',
  viewport_size: '800x600',
};

test('page data is only sent when it is switched on', async (t) => {
  browserPage(t);
  assert.deepEqual(await sent({}), {});
  assert.deepEqual(await sent({ browser_context: false, common_event_data: false }), {});
});

test('browser_context adds page and context with full URLs', async (t) => {
  browserPage(t);
  const { context, page, ...rest } = await sent({ browser_context: true });
  assert.deepEqual(rest, {});
  assert.deepEqual(page, { path: '/marketplace', referrer: REFERRER, title: 'Marketplace', url: PAGE });
  assert.equal(context.locale, 'de-DE');
  assert.deepEqual(context.viewport, { height: 600, width: 800 });
  assert.deepEqual(context.screen, { height: 1080, width: 1920 });
});

test('common_event_data adds the flat fields and can be combined with browser_context', async (t) => {
  browserPage(t);
  assert.deepEqual(await sent({ common_event_data: true }), COMMON_EVENT_DATA);
  const { context, page, ...rest } = await sent({ browser_context: true, common_event_data: true });
  assert.deepEqual(rest, COMMON_EVENT_DATA);
  assert.equal(page.url, PAGE);
  assert.equal(context.locale, 'de-DE');
});

test('fields set in the event take precedence over page data', async (t) => {
  browserPage(t);
  const options = { browser_context: true, common_event_data: true };
  const result = await sent(options, { event_id: 'own', page: { url: 'own' }, page_location: 'own' });
  assert.equal(result.event_id, 'own');
  assert.equal(result.page_location, 'own');
  assert.equal(result.page.url, 'own');
  assert.equal(result.page.title, 'Marketplace');
});

test('common_event_data works with json_client and batches', async (t) => {
  browserPage(t);
  let payload;
  let id = 0;
  const jsonTag = createBrowserJsonTag({
    batch: { enabled: true, delay: 60_000 },
    common_event_data: true,
    format: 'json_client',
    id_factory: () => `event-${id += 1}`,
    transport(value) { payload = value; },
  });
  await jsonTag.send({ event: { name: 'one' } });
  globalThis.location.href = 'https://shop.example.test/next';
  await jsonTag.send({ event: { name: 'two' } });
  await jsonTag.flush();
  assert.deepEqual(payload.map((event) => [event.event_name, event.event_id, event.page_location]), [
    ['one', 'event-1', PAGE],
    ['two', 'event-2', 'https://shop.example.test/next'],
  ]);
});
