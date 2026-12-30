# Changelog

The section of a version becomes the text of its GitHub release.

## 0.4.1

**Fixed**
- With `compression: true`, Safari now gets plain JSON instead of gzip, which it sends unreliably. `format: 'json_client'` already avoided gzip there and still sends base64.

## 0.4.0

**Smaller by default**
- Device and session IDs are now optional. `browser.iife.min.js` no longer contains them and shrinks from 5.3 kB to 3.9 kB (gzip).
- If you need the IDs, load `browser-identity.iife.min.js` instead, or import `browserIdentity` from `json-tag-runtime/browser`.

**Breaking change, only if you use the IDs**
- Create them with `browserIdentity({ … })` and pass the result as `identity`.
- `jsonTag.setIdentityConsent()` is now `identity.setConsent()`, `jsonTag.resetIdentity()` is now `identity.reset()`.

Older versions: see the [GitHub releases](https://github.com/floriangoetting/json-tag-runtime/releases).
