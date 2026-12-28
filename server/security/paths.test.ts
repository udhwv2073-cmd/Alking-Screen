import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildControlledArgs } from '../media/ffmpegService.ts';
import {
  assertSafeId,
  resolveConfinedPath,
  sanitizePublicError,
  SecureTempManager,
  SecurityValidationError,
} from './paths.ts';

test('assertSafeId accepts safe IDs and rejects traversal characters', () => {
  assert.equal(assertSafeId('job-123_abc'), 'job-123_abc');
  assert.throws(() => assertSafeId('../etc/passwd'), SecurityValidationError);
  assert.throws(() => assertSafeId('job/with/slash'), SecurityValidationError);
  assert.throws(() => assertSafeId(''), SecurityValidationError);
});

test('resolveConfinedPath keeps paths strictly inside base directory', () => {
  const base = path.resolve('/tmp/alking-base');
  const safe = resolveConfinedPath(base, 'session-1/output.mp4');
  assert.equal(safe, path.join(base, 'session-1', 'output.mp4'));
  assert.throws(() => resolveConfinedPath(base, '../../etc/passwd'), SecurityValidationError);
  assert.throws(() => resolveConfinedPath(base, '/etc/passwd'), SecurityValidationError);
  assert.throws(() => resolveConfinedPath(base, 'file\0.mp4'), SecurityValidationError);
});

test('SecureTempManager creates, cleans up, and sweeps stale directories', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-sec-'));
  const manager = new SecureTempManager(root);
  const handle = manager.createSessionDir('test');
  assert.equal(fs.existsSync(handle.dirPath), true);
  assert.equal(handle.dirPath.startsWith(path.resolve(root) + path.sep), true);

  await handle.cleanup();
  assert.equal(fs.existsSync(handle.dirPath), false);

  const stale = manager.createSessionDir('stale');
  const strayFile = path.join(path.resolve(root), 'stray-leftover.tmp');
  fs.writeFileSync(strayFile, 'leftover');
  const past = new Date(Date.now() - 10_000);
  fs.utimesSync(stale.dirPath, past, past);
  fs.utimesSync(strayFile, past, past);
  const removed = await manager.sweepOlderThan(1000);
  assert.equal(removed, 2);
  assert.equal(fs.existsSync(stale.dirPath), false);
  assert.equal(fs.existsSync(strayFile), false);

  fs.rmSync(root, { recursive: true, force: true });
});

test('sanitizePublicError hides internal stack/path details', () => {
  const generic = sanitizePublicError(new Error('/secret/server/path failed with token xyz'));
  assert.equal(generic.statusCode, 500);
  assert.equal(generic.code, 'internal_error');
  assert.equal(generic.message.includes('/secret'), false);
});

test('buildControlledArgs returns only strict allow-listed FFmpeg/ffprobe commands', () => {
  const probe = buildControlledArgs('probe_metadata', '/tmp/input.mp4');
  assert.equal(probe.binary, 'ffprobe');
  assert.ok(probe.args.includes('-print_format'));
  const silence = buildControlledArgs('detect_silence', '/tmp/input.mp4');
  assert.equal(silence.binary, 'ffmpeg');
  assert.ok(silence.args.includes('silencedetect=noise=-35dB:d=0.6'));
});
