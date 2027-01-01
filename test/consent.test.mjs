import assert from 'node:assert/strict';
import { test } from 'node:test';

import { browserIdentity, createJsonTag } from '../dist/browser/index.js';

function setup(options = {}) {
  const sent = [];
  let clock = Date.parse('2026-12-31T12:00:00.000Z');
  let id = 0;
  const jsonTag = createJsonTag({
    format: 'json_client',
    id_factory: () => `event-${id += 1}`,
    now: () => new Date(clock),
    transport: (payload) => { sent.push(structuredClone(payload)); },
    wait_for_consent: true,
    ...options,
  });
  return { jsonTag, sent, advance: (ms) => { clock += ms; } };
}

test('events wait for the first decision and keep their own ID and time', async () => {
  const { jsonTag, sent, advance } = setup();
  const result = await jsonTag.send({ event: { name: 'page_view' } });
  assert.equal(result.state, 'waiting');
  await jsonTag.flush();
  assert.equal(sent.length, 0);
  assert.equal(jsonTag.pending(), 1);

  advance(60_000);
  jsonTag.setConsent({ matomo: true, amplitude: false });
  await jsonTag.flush();
  assert.equal(sent.length, 1);
  assert.equal(jsonTag.pending(), 0);
  assert.equal(sent[0].event.id, result.event.event.id);
  assert.equal(sent[0].event.occurred_at, '2026-12-31T12:00:00.000Z');
  assert.equal(sent[0].timestamp, Date.parse('2026-12-31T12:00:00.000Z'));
  assert.deepEqual(sent[0].consent, { matomo: true, amplitude: false });
});

test('page data is taken when the event happens', async () => {
  globalThis.document = { title: 'Before' };
  try {
    const { jsonTag, sent } = setup({ common_event_data: true });
    await jsonTag.send({ event: { name: 'page_view' } });
    globalThis.document.title = 'After';
    jsonTag.setConsent(true);
    await jsonTag.flush();
    assert.equal(sent[0].page_title, 'Before');
    assert.equal('consent' in sent[0], false);
  } finally { delete globalThis.document; }
});

test('later events are sent immediately with the current choice', async () => {
  const { jsonTag, sent } = setup();
  const choice = { matomo: true };
  jsonTag.setConsent(choice);
  choice.matomo = false; // not saved yet, must not leak into events
  assert.equal((await jsonTag.send({ event: { name: 'one' } })).state, 'sent');
  jsonTag.setConsent({ matomo: false });
  await jsonTag.send({ event: { name: 'two' } });
  await jsonTag.send({ event: { name: 'three' }, consent: { own: true } });
  assert.deepEqual(sent.map((event) => event.consent), [{ matomo: true }, { matomo: false }, { own: true }]);
});

test('false discards waiting and later events until consent is given', async () => {
  const { jsonTag, sent } = setup();
  await jsonTag.send({ event: { name: 'before' } });
  jsonTag.setConsent(false);
  assert.equal(jsonTag.pending(), 0);
  assert.equal((await jsonTag.send({ event: { name: 'denied' } })).state, 'dropped');
  jsonTag.setConsent({ matomo: true });
  await jsonTag.send({ event: { name: 'after' } });
  assert.deepEqual(sent.map((event) => event.event_name), ['after']);
});

test('waiting events are sent one after another and in order', async () => {
  const order = [];
  let active = 0;
  const { jsonTag } = setup({
    transport: async (event) => {
      active += 1;
      assert.equal(active, 1);
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(event.event_name);
      active -= 1;
    },
  });
  for (const name of ['one', 'two', 'three']) await jsonTag.send({ event: { name } });
  jsonTag.setConsent(true);
  jsonTag.setConsent({ matomo: true }); // a second call must not send anything twice
  await jsonTag.flush();
  assert.deepEqual(order, ['one', 'two', 'three']);
});

test('a later decision does not change events that were already allowed', async () => {
  for (const batch of [undefined, { enabled: true, delay: 5 }]) {
    for (const later of [false, { matomo: false }]) {
      const { jsonTag, sent } = setup({ ...(batch ? { batch } : {}) });
      await jsonTag.send({ event: { name: 'one' } });
      await jsonTag.send({ event: { name: 'two' } });
      jsonTag.setConsent({ matomo: true });
      const three = jsonTag.send({ event: { name: 'three' } });
      jsonTag.setConsent(later);
      const four = jsonTag.send({ event: { name: 'four' } });
      await Promise.all([three, four]);
      await jsonTag.flush();
      assert.deepEqual(
        sent.flat().map((event) => [event.event_name, event.consent.matomo]),
        [['one', true], ['two', true], ['three', true], ...(later ? [['four', false]] : [])],
      );
      assert.equal(jsonTag.pending(), 0);
    }
  }
});

test('events sent during the release queue up with their own time and result', async () => {
  const order = [];
  let active = 0;
  const { jsonTag, advance } = setup({
    transport: async (event) => {
      active += 1;
      assert.equal(active, 1);
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push([event.event_name, event.event.occurred_at]);
      active -= 1;
    },
  });
  await jsonTag.send({ event: { name: 'one' } });
  await jsonTag.send({ event: { name: 'two' } });
  jsonTag.setConsent(true);
  advance(1000);
  const three = jsonTag.send({ event: { name: 'three' } });
  assert.equal(jsonTag.pending(), 3);
  advance(1000);
  assert.equal((await three).state, 'sent');
  assert.deepEqual(order, [
    ['one', '2026-12-31T12:00:00.000Z'],
    ['two', '2026-12-31T12:00:00.000Z'],
    ['three', '2026-12-31T12:00:01.000Z'],
  ]);
});

test('an event that fails during the release is reported and does not stop the others', async () => {
  const errors = [];
  const { jsonTag, sent } = setup({
    identity: { enrich(input) { if (input.event.name === 'one') throw new Error('broken'); return input; } },
    on_error: (error, { events }) => errors.push([error.message, events[0].event.name]),
  });
  await jsonTag.send({ event: { name: 'one' } });
  await jsonTag.send({ event: { name: 'two' } });
  jsonTag.setConsent(true);
  await jsonTag.flush();
  assert.deepEqual(errors, [['broken', 'one']]);
  assert.deepEqual(sent.map((event) => event.event_name), ['two']);
});

test('with batching, waiting events go into one request', async () => {
  const { jsonTag, sent } = setup({ batch: { enabled: true, delay: 1000 } });
  await jsonTag.send({ event: { name: 'one' } });
  await jsonTag.send({ event: { name: 'two' } });
  jsonTag.setConsent({ matomo: true });
  await jsonTag.flush();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].map((event) => event.consent), [{ matomo: true }, { matomo: true }]);
});

test('at most 100 events wait, the first ones are kept', async () => {
  const { jsonTag, sent } = setup({ batch: { enabled: true, max_size: 200 } });
  for (let index = 0; index < 100; index += 1) await jsonTag.send({ event: { name: `e${index}` } });
  assert.equal((await jsonTag.send({ event: { name: 'too_many' } })).state, 'dropped');
  jsonTag.setConsent(true);
  await jsonTag.flush();
  assert.equal(sent[0].length, 100);
  assert.equal(sent[0][0].event_name, 'e0');
});

test('device IDs are only created when waiting events are sent', async () => {
  const jar = [];
  globalThis.document = { get cookie() { return jar.join('; '); }, set cookie(value) { jar.push(value.split(';')[0]); } };
  try {
    const identity = browserIdentity({ cookie: { domain: null } });
    const { jsonTag, sent } = setup({ identity });
    await jsonTag.send({ event: { name: 'one' } });
    assert.equal(jar.length, 0);
    identity.setConsent(true);
    jsonTag.setConsent({ matomo: true });
    await jsonTag.flush();
    assert.match(sent[0].device.id, /^[0-9a-f-]{36}$/);
  } finally { delete globalThis.document; }
});

test('without wait_for_consent nothing changes, and invalid values are rejected', async () => {
  const { jsonTag, sent } = setup({ wait_for_consent: undefined });
  assert.equal((await jsonTag.send({ event: { name: 'one' } })).state, 'sent');
  assert.equal('consent' in sent[0], false);
  for (const value of [undefined, null, 'granted', []]) assert.throws(() => jsonTag.setConsent(value), /setConsent/);
});

test('invalid events are rejected right away while waiting', async () => {
  const { jsonTag } = setup();
  await assert.rejects(jsonTag.send({ event: {} }), /event.name/);
  assert.equal(jsonTag.pending(), 0);
});
