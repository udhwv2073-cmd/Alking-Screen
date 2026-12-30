import test from 'node:test';
import assert from 'node:assert/strict';
import { toSrt } from './captions.ts';

test('toSrt numbers cues, formats times, and drops emptied captions', () => {
  assert.equal(
    toSrt([
      { startMs: 0, endMs: 1_250, text: ' مرحبًا\n\nبكم ' },
      { startMs: 2_000, endMs: 3_000, text: '   ' },
      { startMs: 3_661_007, endMs: 3_662_000, text: 'Hello' },
    ]),
    '1\n00:00:00,000 --> 00:00:01,250\nمرحبًا بكم\n\n2\n01:01:01,007 --> 01:01:02,000\nHello\n',
  );
  assert.equal(toSrt([]), '');
});
