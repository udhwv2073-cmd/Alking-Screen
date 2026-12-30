import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewerVersion, isUpdateSnoozed, parseRelease, snoozeUpdate } from './appUpdate.ts';

test('isNewerVersion compares numerically and ignores malformed versions', () => {
  assert.equal(isNewerVersion('v1.10.0', '1.9.9'), true);
  assert.equal(isNewerVersion('1.1.0', '1.1.0'), false);
  assert.equal(isNewerVersion('1.0.9', '1.1.0'), false);
  assert.equal(isNewerVersion('2.0', '1.1.0'), false);
  assert.equal(isNewerVersion('9.9.9-beta', '1.1.0'), false);
});

test('parseRelease only accepts an APK with a SHA-256 digest', () => {
  const sha = 'a'.repeat(64);
  const apk = { browser_download_url: 'https://github.com/x/app.apk', size: 5, digest: `sha256:${sha}` };
  assert.deepEqual(parseRelease({ tag_name: 'v1.2.0', assets: [{ digest: null }, apk] }), {
    version: '1.2.0',
    url: apk.browser_download_url,
    sha256: sha,
    sizeBytes: 5,
  });
  assert.equal(parseRelease({ tag_name: 'v1.2.0', assets: [{ ...apk, digest: undefined }] }), null);
  assert.equal(parseRelease({ tag_name: 'v1.2.0', assets: [] }), null);
  assert.equal(parseRelease({ message: 'Not Found' }), null);
  assert.equal(parseRelease(null), null);
});

test('Later hides one version for a day, but never a newer one', () => {
  const data = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  });
  try {
    const hour = 60 * 60 * 1000;
    assert.equal(isUpdateSnoozed('1.2.0', 0), false);
    snoozeUpdate('1.2.0', 0);
    assert.equal(isUpdateSnoozed('1.2.0', 23 * hour), true);
    assert.equal(isUpdateSnoozed('1.2.0', 25 * hour), false);
    assert.equal(isUpdateSnoozed('1.3.0', hour), false);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
});
