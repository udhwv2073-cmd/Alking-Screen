import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocaleConfig, LOCALES, TRANSLATIONS } from './translations';

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object') return [];
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') {
      keys.push(...collectKeys(value, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

test('all locales share identical translation key sets and non-empty strings', () => {
  const baseline = collectKeys(TRANSLATIONS.en);

  for (const locale of LOCALES) {
    const dict = TRANSLATIONS[locale.code];
    const keys = collectKeys(dict);
    assert.deepEqual(
      keys,
      baseline,
      `Translation keys mismatch for locale "${locale.code}"`,
    );

    for (const key of keys) {
      const value = key
        .split('.')
        .reduce<unknown>(
          (acc, part) =>
            acc && typeof acc === 'object'
              ? (acc as Record<string, unknown>)[part]
              : undefined,
          dict,
        );
      assert.equal(typeof value, 'string', `Expected string at ${locale.code}.${key}`);
      assert.ok((value as string).trim().length > 0, `Empty string at ${locale.code}.${key}`);
    }
  }
});

test('RTL direction is configured exclusively for Arabic', () => {
  assert.equal(getLocaleConfig('ar').dir, 'rtl');
  assert.equal(getLocaleConfig('en').dir, 'ltr');
  assert.equal(getLocaleConfig('de').dir, 'ltr');
});
