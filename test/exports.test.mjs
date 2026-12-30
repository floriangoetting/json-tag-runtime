import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';

test('package subpath exports resolve', async () => {
  const [core, browser, node] = await Promise.all([
    import('json-tag-runtime/core'),
    import('json-tag-runtime/browser'),
    import('json-tag-runtime/node'),
  ]);

  assert.equal(typeof core.createJsonTagCore, 'function');
  assert.equal(typeof browser.createJsonTag, 'function');
  assert.equal(typeof node.createJsonTag, 'function');
});

test('IIFE build exposes the browser API as JsonTagRuntime', async () => {
  const source = await readFile(
    new URL('../dist/browser.iife.js', import.meta.url),
    'utf8',
  );
  const context = {};

  vm.runInNewContext(source, context);

  assert.equal(typeof context.JsonTagRuntime.createJsonTag, 'function');
  assert.equal(
    typeof context.JsonTagRuntime.createBrowserHttpTransport,
    'function',
  );
});

test('bundlers drop the identity code unless browserIdentity is imported', async () => {
  const bundle = async (names) => {
    const { outputFiles: [file] } = await build({
      bundle: true, format: 'esm', minify: true, write: false,
      stdin: { contents: `import { ${names} } from 'json-tag-runtime/browser'; console.log(${names});`, resolveDir: process.cwd() },
    });
    return file.text;
  };
  assert.doesNotMatch(await bundle('createJsonTag'), /localStorage|\.cookie/);
  assert.match(await bundle('createJsonTag, browserIdentity'), /localStorage/);
});
