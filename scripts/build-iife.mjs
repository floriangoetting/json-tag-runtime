import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Two script-tag builds with the same API. Only browser-identity contains browserIdentity().
const entries = { browser: 'src/browser/json-tag.ts', 'browser-identity': 'src/browser/index.ts' };
for (const minify of [false, true]) {
  await build({
    absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
    bundle: true,
    entryPoints: entries,
    entryNames: `[name].iife${minify ? '.min' : ''}`,
    format: 'iife',
    globalName: 'JsonTagRuntime',
    minify,
    outdir: 'dist',
    platform: 'browser',
    target: 'es2020',
  });
}
