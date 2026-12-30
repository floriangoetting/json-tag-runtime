import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

for (const filename of ['browser', 'browser-identity'].flatMap((name) => [`${name}.iife.js`, `${name}.iife.min.js`, `${name}.iife.es5.min.js`])) {
  test(`${filename} matches a fresh build and sends native browser events`, async () => {
    const artifact = await readFile(new URL(`../cdn/${filename}`, import.meta.url), 'utf8');
    const build = await readFile(new URL(`../dist/${filename}`, import.meta.url), 'utf8');
    assert.equal(artifact.slice(artifact.indexOf('\n') + 1), build, 'Run npm run build:cdn and commit its generated output.');
    const context = {};
    vm.runInNewContext(artifact, context);
    let delivered;
    const tracking = context.JsonTagRuntime.createJsonTag({
      browser_context: false,
      id_factory: () => 'cdn-smoke-event',
      transport: async (payload) => { delivered = payload; return { accepted: true }; },
    });
    await tracking.send({ event: { name: 'cdn_smoke' }, device: { id: 'test-device' } });
    assert.equal(delivered.event.name, 'cdn_smoke');
    assert.equal(delivered.event.id, 'cdn-smoke-event');
    assert.equal(delivered.event.origin, 'frontend');
    assert.equal(delivered.device.id, 'test-device');
    if (!filename.startsWith('browser-identity')) {
      assert.equal(context.JsonTagRuntime.browserIdentity, undefined);
      assert.doesNotMatch(artifact, /localStorage|\.cookie|sessionStorage/, 'The build without IDs must not use browser storage.');
      return;
    }
    context.crypto = globalThis.crypto;
    const identity = context.JsonTagRuntime.browserIdentity({ session: { enabled: true } });
    const identityTracking = context.JsonTagRuntime.createJsonTag({
      browser_context: false,
      id_factory: () => 'identity-smoke-event',
      identity,
      transport: async (payload) => { delivered = payload; return { accepted: true }; },
    });
    identity.setConsent(true);
    await identityTracking.send({ event: { name: 'identity_smoke' } });
    assert.match(delivered.device.id, /^[0-9a-f-]{36}$/);
    assert.match(delivered.session.id, /^[0-9a-f-]{36}$/);
    identity.setConsent(false);
    await identityTracking.send({ event: { name: 'identity_smoke' } });
    assert.equal(delivered.device, undefined);
    assert.equal(delivered.session, undefined);
  });

}

test('release tags match the package version and generate the versioned CDN URL', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const script = fileURLToPath(new URL('../scripts/check-release.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script, `v${version}`], { encoding: 'utf8' });
  assert.ok(output.includes(`json-tag-runtime@v${version}/cdn/browser.iife.min.js`));
  for (const tag of ['main', 'latest', 'v999.999.999']) {
    assert.throws(() => execFileSync(process.execPath, [script, tag], { stdio: 'pipe' }));
  }
});

test('release notes contain only the section of their version', async () => {
  const { releaseBody, releaseNotes } = await import('../scripts/release-notes.mjs');
  const changelog = '# Changelog\n\n## 1.1.0\n\nnew\n\n## 1.0.0\n\nold\n\nOlder versions: elsewhere\n';
  assert.equal(releaseNotes(changelog, '1.1.0'), 'new');
  assert.equal(releaseNotes(changelog, '1.0.0'), 'old');
  for (const version of ['1.1', '2.0.0']) assert.throws(() => releaseNotes(changelog, version), /CHANGELOG/);
  const body = releaseBody('new', '1.1.0');
  assert.match(body, /^new\n/);
  assert.match(body, /npm install json-tag-runtime@1\.1\.0/);
  assert.match(body, /@v1\.1\.0\/cdn\/browser\.iife\.min\.js/);
});
