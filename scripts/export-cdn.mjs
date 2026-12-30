import { mkdir, readFile, writeFile } from 'node:fs/promises';

const banner = '/* Generated from src/browser by npm run build:cdn. Do not edit. SPDX-License-Identifier: Apache-2.0 */\n';
await mkdir(new URL('../cdn/', import.meta.url), { recursive: true });
for (const filename of ['browser', 'browser-identity'].flatMap((name) => ['js', 'min.js', 'es5.min.js'].map((suffix) => `${name}.iife.${suffix}`))) {
  const source = await readFile(new URL(`../dist/${filename}`, import.meta.url), 'utf8');
  await writeFile(new URL(`../cdn/${filename}`, import.meta.url), banner + source);
}
