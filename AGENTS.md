# Agent guidance

JSON Tag Runtime is a standalone project for websites, web apps and backends without a
client-side GTM. It is the source of the core, browser and Node.js builds. The JSON Tag
template for the client-side GTM is developed separately on purpose: do not share code or
sync files between the two repositories.

## Changes

- Changes to the sending logic belong in `src/`, never in the generated files in `dist/`
  and `cdn/`. After a change in `src/`, run `npm run build:cdn` and commit `cdn/`.
- Before finishing any change, always run `npm run check`.
- Consumers install the npm package `json-tag-runtime`. Without npm, the ESM builds for
  browser and Node.js can be exported to any path:

  ```bash
  npm run export:esm -- /path/to/browser.js /path/to/node.js
  ```

  In consumer repositories these two files are build artifacts and must not be edited there.
  Runtime and consumers keep separate Git histories.

## Releases

- A tag `v<version>` publishes the package to npm through `.github/workflows/publish.yml`
  and creates the GitHub release. The steps are in the README under "Development".
- Never run an npm publish, push, tag or release without explicit approval. Never move a
  published tag.

### Release notes

The section of the version in `CHANGELOG.md` becomes the text of the GitHub release. Install
command and CDN links are added automatically. Write it for users of the library:

- Start with one or two sentences: what changes for them and why.
- Then short bullet points, grouped where it helps: **New**, **Changed**, **Fixed**,
  **Breaking changes**. For a breaking change, say what to replace with what.
- Explain the effect, not the code. Name options and files, and link to the README section
  if there is one.
- Not just a single sentence, but no more than about ten bullet points. Leave out internal
  changes such as tests or refactoring.
