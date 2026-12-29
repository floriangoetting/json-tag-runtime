# JSON Tag Runtime

A small library that sends JSON tracking events from browsers and Node.js to any HTTP
endpoint or to server-side Google Tag Manager. It handles event IDs, timestamps, page
context, batching, retries and compression. Your event schema and consent decisions stay
in your application.

**Sources** (where you add the library)

- Browser: websites and web apps. Sending is built in, you only set the `endpoint`.
- Node.js: backends. You pass a [function that sends the events](#nodejs), for example with
  `fetch` or into a queue.

**Destinations** (where the events go)

- Any HTTP endpoint that accepts JSON, such as your own API
- Server-side Google Tag Manager with [JSON Client](#send-to-json-client-server-side-gtm).
  The browser build has a ready-made format for it.

It is not made for client-side Google Tag Manager. To send events from a web container, use
the [JSON Tag](https://github.com/floriangoetting/json-tag) template instead.

## Installation

**In a website:** you only need one file and no build step. Load it from the jsDelivr CDN:

```html
<script src="https://cdn.jsdelivr.net/gh/floriangoetting/json-tag-runtime@v0.3.0/cdn/browser.iife.min.js"></script>
```

Or host it yourself, which avoids a request to a third party:
[download the file](https://cdn.jsdelivr.net/gh/floriangoetting/json-tag-runtime@v0.3.0/cdn/browser.iife.min.js),
put it next to your other scripts and change the `src`. Always use an exact version.

**In a project with a bundler (Vite, webpack …) or in Node.js:** the package is not on npm
yet. Export the ES modules into your project and import them from there:

```bash
git clone --branch v0.3.0 https://github.com/floriangoetting/json-tag-runtime.git
cd json-tag-runtime
npm ci
npm run export:esm -- /path/to/browser.js /path/to/node.js
```

```js
import { createJsonTag } from './path/to/browser.js';
```

## Quick start

The script provides the global object `JsonTagRuntime`. Create one instance and send your
events with it:

```html
<script>
  const jsonTag = JsonTagRuntime.createJsonTag({ endpoint: '/api/events' });

  jsonTag.send({
    event: { name: 'listing_view' },
    listing: { id: '123' },
  });
</script>
```

<details>
<summary>Other files in <code>cdn/</code></summary>

| File | Use |
|---|---|
| `browser.iife.min.js` | Default for every website |
| `browser.iife.js` | The same code, readable, for debugging |
| `browser.iife.es5.min.js` | Only for editors that reject modern JavaScript, such as custom HTML in a tag manager. Still needs modern browser APIs. |

"IIFE" only means that the file works with a normal `<script>` tag.

</details>

## Send to JSON Client (server-side GTM)

[JSON Client](https://github.com/floriangoetting/json-client) receives the events in
server-side Google Tag Manager:

```js
const jsonTag = JsonTagRuntime.createJsonTag({
  endpoint: '/sst/measure', // path to the Request Path of your JSON Client
  format: 'json_client',
  compression: true,
});

jsonTag.send({ event: { name: 'create_link' }, channel: 'email' });
```

`format: 'json_client'` adds `event_name` and `timestamp` (in milliseconds) at the top
level, unless you set them yourself. With `compression`, it sends base64 to
`<endpoint>/ba` where gzip cannot be used, for example in Safari.

- Allow the origin of your page in JSON Client.
- Let JSON Client manage the IDs and leave `identity` disabled. To use your own IDs,
  send `client_id` and `session_id`.
- If JSON Client checks a consent path for its cookies, send that field with every event.

## What is sent

The browser build adds these fields. Empty values are removed.

| Field | Content |
|---|---|
| `event.id` | Random UUID. It stays the same on retries, so you can use it for deduplication. |
| `event.occurred_at` | ISO timestamp |
| `event.origin` | `frontend` |
| `page` | `url`, `path`, `title`, `referrer`, with URLs stripped of query and hash |
| `context` | `locale`, `timezone`, `viewport`, `screen` |

## Browser options

| Option | Default | Description |
|---|---|---|
| `endpoint` | `/api/client-events` | URL that receives the events |
| `format` | `default` | `json_client` for JSON Client |
| `transport` | `fetch` | `fetch`, `fetchKeepalive`, `sendBeacon` or your own function |
| `compression` | `false` | gzip, only with `fetch` |
| `headers` | none | Additional request headers, not sent with `sendBeacon` |
| `credentials` | `include` | Credentials mode of `fetch` |
| `batch` | off | `{ enabled, delay: 150, max_size: 20 }` |
| `retry` | 3 attempts | `{ max_attempts: 3, delay: 250, backoff_factor: 2, max_delay: 5000 }` |
| `browser_context` | `true` | Adds `page` and `context` |
| `clean_payload` | `true` | Removes empty values |
| `identity` | off | See [Device and session IDs](#device-and-session-ids) |
| `on_error` | none | Called when an event could not be sent |

A batch is sent as a JSON array, a single event as an object. `flush()` sends waiting
events immediately. Only network errors and the status codes 408, 429 and 5xx are retried.
Events are kept in memory and are lost when the page closes.

## Device and session IDs

If your endpoint does not assign IDs, the browser build can:

```js
const jsonTag = JsonTagRuntime.createJsonTag({
  endpoint: '/api/events',
  identity: {
    enabled: true,
    storage_key: 'my_project_identity',
    session: { enabled: true, inactivity_minutes: 30 },
  },
});

// Connect these to your consent manager:
jsonTag.setIdentityConsent(true);
jsonTag.setIdentityConsent(false); // deletes the stored IDs
```

- Nothing is stored or read before consent. Events are still sent, but without
  generated IDs. Whether an event may be sent at all is up to your application.
- `device.id` and `session.id` are random UUIDs. IDs you send yourself take precedence.
- They are stored in one cookie for a year, shared across subdomains. Set
  `cookie: { domain: null }` for the current host only, or `storage: 'localStorage'`.
- Sessions are off by default. `device: { enabled: false }` turns off device IDs.
- `resetIdentity()` deletes the IDs. The next event with consent gets new ones.

## Node.js

You provide the transport, for example a queue or an HTTP client. `event.id` and
`event.occurred_at` are required, so that they match your business event:

```js
import { createJsonTag } from 'json-tag-runtime/node';

const jsonTag = createJsonTag({
  transport: async (eventOrBatch) => {
    await trackingQueue.add(eventOrBatch);
    return { accepted: true };
  },
});

await jsonTag.send({
  event: { id: trade.id, name: 'trade_completed', occurred_at: trade.completedAt },
});
```

## Development

Use Node.js 24.

```bash
npm ci
npm run build:cdn # rebuild cdn/ after changes in src/ and commit it
npm run check     # build and test
```

To release, raise the version in `package.json` and the lockfile, rebuild `cdn/`, run
`npm run check:release -- v<version>` and push a tag with that name. Never move a
published tag.

## License

[Apache 2.0](LICENSE)
