import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/** Returns the text below `## <version>` in the changelog, up to the next version. */
export function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.indexOf(`## ${version}`);
  const length = lines.slice(start + 1).findIndex((line) => line.startsWith('## ') || line.startsWith('Older versions:'));
  const notes = start < 0 ? '' : lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join('\n').trim();
  if (!notes) throw new Error(`CHANGELOG.md needs a section "## ${version}" with the release notes`);
  return notes;
}

/** Adds what every release needs, so that the changelog only describes the changes. */
export function releaseBody(notes, version) {
  const cdn = `https://cdn.jsdelivr.net/gh/floriangoetting/json-tag-runtime@v${version}/cdn`;
  return `${notes}

**Get this version**

\`\`\`bash
npm install json-tag-runtime@${version}
\`\`\`

CDN files:
- [Minified browser library](${cdn}/browser.iife.min.js)
- [Minified browser library with device and session IDs](${cdn}/browser-identity.iife.min.js)
- [All files, including readable and ES5 builds](https://github.com/floriangoetting/json-tag-runtime/tree/v${version}/cdn)`;
}

export async function currentReleaseBody() {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const { version } = JSON.parse(await read('../package.json'));
  return releaseBody(releaseNotes(await read('../CHANGELOG.md'), version), version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await currentReleaseBody());
