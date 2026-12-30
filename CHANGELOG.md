# Changelog

The section of a version becomes the text of its GitHub release.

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
