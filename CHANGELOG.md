# Changelog

The section of a version becomes the text of its GitHub release.

## 0.7.0

You can now choose the transport for each event. One instance is enough, even if some events must arrive while the page closes.

**New**
- `jsonTag.send(event, { transport: 'sendBeacon' })` sends a single event with `sendBeacon`, `fetchKeepalive` or `fetch`. With `sendBeacon` and `fetchKeepalive` it skips the batch and is sent immediately. The `transport` option of `createJsonTag()` stays the default for all other events.

**Changed**
- `sendBeacon` cannot send `headers`. If you set some, `fetchKeepalive` is now used instead. Until now the headers were left out. For an endpoint on another origin, CORS has to allow these headers.

If you created a second instance only for another transport, you can remove it. Events then also share one consent queue and keep their order.

See [Transport per event](https://github.com/floriangoetting/json-tag-runtime/blob/v0.7.0/README.md#transport-per-event) for the details.

## 0.6.0

Events can now wait for the consent decision. You track them when they happen, and the library sends them as soon as your consent manager reports a choice.

**New**
- `wait_for_consent: true` keeps events in memory until you call `jsonTag.setConsent()`. Nothing is sent or stored before that.
- `setConsent({ analytics: true })` sends the waiting events and adds the choices to every event as `consent`. `setConsent(false)` discards them.
- Waiting events keep their original time and page data. They are sent one after another, so that JSON Client assigns the same ID to all of them. Events tracked in the meantime queue up behind them.
- A later `setConsent()` only applies to later events. Events that were already allowed are still sent, with the choice made for them.

Without the new option nothing changes.

See [Wait for consent](https://github.com/floriangoetting/json-tag-runtime/blob/v0.6.0/README.md#wait-for-consent) for the setup.

## 0.5.0

You now decide whether data about the page is sent. It is off by default, and there is a new option for ready-made tags in server-side GTM.

**New**
- `common_event_data: true` adds the flat fields of Google's common event data, such as `page_location`, `page_referrer` and `screen_resolution`, plus `event_id`. Many tag templates read these names, so they need less custom mapping.

**Breaking changes**
- `browser_context` is now off by default. Set `browser_context: true` to keep the objects `page` and `context`.
- `page.url` and `page.referrer` now contain the full URL including the query and hash, so that click IDs are not lost. If your URLs can contain personal data, set these fields yourself.

See [Page data](https://github.com/floriangoetting/json-tag-runtime/blob/v0.5.0/README.md#page-data) for both options.

## 0.4.1

Events with `compression: true` now also arrive reliably from Safari, whatever format you use.

**Fixed**
- Safari sends gzip-compressed requests unreliably. It now gets plain JSON instead, so the events are a little larger there. All other browsers still use gzip.
- `format: 'json_client'` is not affected. It already avoided gzip in Safari and still sends base64 to `<endpoint>/ba`.

**Documentation**
- The README now explains what `compression` does: it is off by default, and base64 is only a fallback that does not make events smaller.

## 0.4.0

The browser library is about a quarter smaller, because device and session IDs are now optional. Most setups do not need them, for example when JSON Client assigns the IDs.

**Changed**
- `browser.iife.min.js` no longer contains the code for the IDs and shrinks from 5.3 kB to 3.9 kB (gzip).
- If you need the IDs, load `browser-identity.iife.min.js` instead. With npm, import `browserIdentity` from `json-tag-runtime/browser`. Bundlers leave the code out if you do not import it.

**Breaking changes, only if you use the IDs**
- Create them with `browserIdentity({ … })` and pass the result as `identity`. The old `identity: { enabled: true }` throws an error, so that the IDs do not go missing unnoticed.
- `jsonTag.setIdentityConsent()` is now `identity.setConsent()`, `jsonTag.resetIdentity()` is now `identity.reset()`.

See [Device and session IDs](https://github.com/floriangoetting/json-tag-runtime/blob/v0.4.0/README.md#device-and-session-ids) for the setup.

Older versions: see the [GitHub releases](https://github.com/floriangoetting/json-tag-runtime/releases).
