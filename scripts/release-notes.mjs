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

export async function currentReleaseNotes() {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  return releaseNotes(await read('../CHANGELOG.md'), JSON.parse(await read('../package.json')).version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await currentReleaseNotes());
