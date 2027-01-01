# JSON Tag Runtime

A small library that sends JSON tracking events from browsers and Node.js to any HTTP
endpoint or to server-side Google Tag Manager. It handles event IDs, timestamps, page
data, batching, retries and compression, and can hold events back until there is a consent
decision. Your event schema and the decision itself stay in your application.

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
<script src="https://cdn.jsdelivr.net/gh/floriangoetting/json-tag-runtime@v0.7.0/cdn/browser.iife.min.js"></script>
```

Or host it yourself, which avoids a request to a third party:
[download the file](https://cdn.jsdelivr.net/gh/floriangoetting/json-tag-runtime@v0.7.0/cdn/browser.iife.min.js),
put it next to your other scripts and change the `src`. Always use an exact version.

**In a project with a bundler (Vite, webpack …) or in Node.js:** install the package
[json-tag-runtime](https://www.npmjs.com/package/json-tag-runtime) from npm:

```bash
npm install json-tag-runtime
```

```js
import { createJsonTag } from 'json-tag-runtime/browser'; // or 'json-tag-runtime/node'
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

`send()` takes options for a single event as a second argument. For example, use `sendBeacon`
for a click that leaves the page:

```js
jsonTag.send({ event: { name: 'button_clicked' } }, { transport: 'sendBeacon' });
```

See [Transport per event](#transport-per-event) for the details.

`createJsonTag()` only needs the `endpoint`. These are its most important options with their
default values:

```js
const jsonTag = JsonTagRuntime.createJsonTag({
  endpoint: '/api/events',
  format: 'default',         // 'json_client' for JSON Client in server-side GTM
  compression: false,        // true: compress events with gzip
  browser_context: false,    // true: add the objects page and context
  common_event_data: false,  // true: add page_location, page_referrer … for server-side GTM tags
  batch: { enabled: false }, // true: send events that follow each other in one request
  wait_for_consent: false,   // true: hold events back until setConsent()
  transport: 'fetch',        // or 'fetchKeepalive', 'sendBeacon', your own function; also per event
});
```

See [Browser options](#browser-options) for all of them.

<details>
<summary>Other files in <code>cdn/</code></summary>

| File | Use |
|---|---|
| `browser.iife.min.js` | Default for every website |
| `browser-identity.iife.min.js` | The same plus [device and session IDs](#device-and-session-ids) |

Load only one of them. Both also exist in two other forms:

| Ending | Use |
|---|---|
| `.iife.js` | The same code, readable, for debugging and reviews |
| `.iife.es5.min.js` | Only for editors that reject modern JavaScript, such as custom HTML in a tag manager. Still needs modern browser APIs. |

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
level, unless you set them yourself.

`compression` is off by default, events are then sent as plain JSON. With
`compression: true`, events are compressed with gzip. Where that is not possible, for
example in Safari or with `sendBeacon`, they are sent base64-encoded to `<endpoint>/ba`
instead. Base64 does not make them smaller, it only keeps the content from being sent as
readable text.

- Allow the origin of your page in JSON Client.
- Set `common_event_data: true` if your tags expect fields such as `page_location`.
- Let JSON Client manage the IDs and leave `identity` out. To use your own IDs,
  send `client_id` and `session_id`.
- If JSON Client checks a consent path for its cookies, send that field with every event.

### Debug in the preview mode

The preview mode of server-side GTM normally recognizes your events by a cookie. This does
not work in a private window, in another browser or in an app. In these cases, copy the token
from "Send requests manually" in the preview and send it as a header:

```js
// In the browser console: localStorage.gtm_preview = '<token>', then reload the page
const previewToken = localStorage.getItem('gtm_preview');

const jsonTag = JsonTagRuntime.createJsonTag({
  endpoint: '/sst/measure',
  format: 'json_client',
  ...(previewToken && { headers: { 'X-Gtm-Server-Preview': previewToken } }),
});
```

Remove the token when you are done. With an invalid one, events can get lost.

## What is sent

The browser build adds these fields to every event. Empty values are removed.

| Field | Content |
|---|---|
| `event.id` | Random UUID. It stays the same on retries, so you can use it for deduplication. |
| `event.occurred_at` | ISO timestamp |
| `event.origin` | `frontend` |

### Page data

Data about the page and the browser is off by default. There are two options, which you can
also combine. Fields you set in the event take precedence.

| Option | Adds | Use it for |
|---|---|---|
| `browser_context: true` | Objects: `page` (`url`, `path`, `title`, `referrer`) and `context` (`locale`, `timezone`, `viewport`, `screen`) | Your own endpoint and schema |
| `common_event_data: true` | Flat fields: `page_location`, `page_path`, `page_hostname`, `page_referrer`, `page_title`, `page_encoding`, `language`, `screen_resolution`, `viewport_size`, `event_id` | Ready-made tags in server-side GTM |

`common_event_data` uses the names of Google's
[common event data](https://developers.google.com/tag-platform/tag-manager/server-side/common-event-data),
like "Common Data" in JSON Tag. Many tag templates read them. `event_id` is not part of
Google's list, but some tags use it to deduplicate events.

Both options send the full URL including the query, so that tags can read click IDs such as
`gclid`. Make sure that your URLs do not contain personal data or secrets, or set the field
yourself.

## Browser options

| Option | Default | Description |
|---|---|---|
| `endpoint` | `/api/client-events` | URL that receives the events |
| `format` | `default` | `json_client` for JSON Client |
| `transport` | `fetch` | `fetch`, `fetchKeepalive`, `sendBeacon` or your own function. Can also be set [per event](#transport-per-event). |
| `compression` | `false` | `true` compresses events with gzip, only with `fetch` and not in Safari. Otherwise they are sent as plain JSON, or as base64 with [`json_client`](#send-to-json-client-server-side-gtm). |
| `headers` | none | Additional request headers. `sendBeacon` cannot send them, so `fetchKeepalive` is used instead. |
| `credentials` | `include` | Credentials mode of `fetch` |
| `batch` | off | `{ enabled, delay: 150, max_size: 20 }` |
| `retry` | 3 attempts | `{ max_attempts: 3, delay: 250, backoff_factor: 2, max_delay: 5000 }` |
| `browser_context` | `false` | Adds `page` and `context`, see [Page data](#page-data) |
| `common_event_data` | `false` | Adds flat fields such as `page_location`, see [Page data](#page-data) |
| `clean_payload` | `true` | Removes empty values |
| `wait_for_consent` | `false` | Holds events back until `setConsent()`, see [Wait for consent](#wait-for-consent) |
| `identity` | none | See [Device and session IDs](#device-and-session-ids) |
| `on_error` | none | Called when an event could not be sent |

A batch is sent as a JSON array, a single event as an object. `flush()` sends waiting
events immediately. Only network errors and the status codes 408, 429 and 5xx are retried.
Events are kept in memory and are lost when the page closes.

## Transport per event

A click on a link can close the page before a normal request is finished. Send such an event
with `sendBeacon`, or with `fetchKeepalive` if you need the response:

```js
jsonTag.send({ event: { name: 'button_clicked' } }, { transport: 'sendBeacon' });
```

- The event skips the batch and is sent immediately. All other events keep the `transport`
  from `createJsonTag()`.
- If the event [waits for consent](#wait-for-consent), it is later sent together with the other
  waiting events and the default transport. The page is still open then.
- This is not possible if `createJsonTag()` uses your own function as `transport`.

## Wait for consent

With `wait_for_consent: true` you can track events right away. They are only sent once your
consent manager reports a decision:

```js
const jsonTag = JsonTagRuntime.createJsonTag({ endpoint: '/api/events', wait_for_consent: true });

jsonTag.send({ event: { name: 'page_view' } }); // waits

// Connect this to your consent manager:
jsonTag.setConsent({ analytics: true, marketing: false }); // sends waiting and later events
jsonTag.setConsent(false); // discards waiting and later events
```

- An object is added to every event as `consent`, so that your server can decide what to do
  with it. `setConsent(true)` sends events without this field.
- The object only passes the choices on: events are also sent if all of them are `false`.
  Use `setConsent(false)` if nothing may be sent.
- Waiting events keep the time and page data of the moment they happened.
- They are kept in memory only and are lost when the page closes. At most 100 events wait,
  later ones are dropped.
- Call `setConsent()` again when the visitor changes the choice. It applies to all later
  events. Events that were already allowed are still sent, with the choice made for them.
- The [IDs](#device-and-session-ids) have their own `identity.setConsent()`. Call it first, so
  that waiting events get IDs too.

`send()` returns the `state` `waiting` or `dropped` for events that were not sent.

## Device and session IDs

If your endpoint does not assign IDs, the browser build can. This part is optional: load
`browser-identity.iife.min.js` instead of `browser.iife.min.js`. With npm, import
`browserIdentity` from `json-tag-runtime/browser`.

```js
const identity = JsonTagRuntime.browserIdentity({
  storage_key: 'my_project_identity',
  session: { enabled: true, inactivity_minutes: 30 },
});
const jsonTag = JsonTagRuntime.createJsonTag({ endpoint: '/api/events', identity });

// Connect these to your consent manager:
identity.setConsent(true);
identity.setConsent(false); // deletes the stored IDs
```

- Nothing is stored or read before consent. Events are still sent, but without
  generated IDs. Whether an event may be sent at all is up to your application.
- `device.id` and `session.id` are random UUIDs. IDs you send yourself take precedence.
- They are stored in one cookie for a year, shared across subdomains. Set
  `cookie: { domain: null }` for the current host only, or `storage: 'localStorage'`.
- Sessions are off by default. `device: { enabled: false }` turns off device IDs.
- `identity.reset()` deletes the IDs. The next event with consent gets new ones.

Up to 0.3 the IDs were part of every file. To upgrade, move the options from
`identity: { enabled: true, … }` into `browserIdentity({ … })`, and replace
`jsonTag.setIdentityConsent()` and `jsonTag.resetIdentity()` with `identity.setConsent()`
and `identity.reset()`.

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

To release, raise the version in `package.json`, the lockfile and the links in this README,
add a section to `CHANGELOG.md`, rebuild `cdn/`, run `npm run check:release -- v<version>`
and push a tag with that name. The tag publishes the package to npm and creates the GitHub
release with the text from the changelog. Never move a published tag.

## License

[Apache 2.0](LICENSE)
