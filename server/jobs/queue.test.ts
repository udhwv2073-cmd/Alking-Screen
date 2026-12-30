import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { SecureTempManager } from '../security/paths.ts';
import { BackgroundJobQueue } from './queue.ts';

async function waitForStatus(
  queue: BackgroundJobQueue,
  id: string,
  expected: string[],
  timeoutMs = 3000,
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const job = queue.getJob(id);
    if (job && expected.includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timed out waiting for job ${id} to reach ${expected.join('/')}`);
}

async function waitUntil(condition: () => boolean, timeoutMs = 3000) {
  const start = Date.now();
  while (!condition() && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('job queue runs handler, updates progress, and cleans temp dir', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qtest-'));
  const tempManager = new SecureTempManager(tmpRoot);
  const queue = new BackgroundJobQueue({ concurrency: 1, tempManager });
  let capturedTempDir = '';

  queue.registerHandler('system.noop', async (_payload, ctx) => {
    capturedTempDir = ctx.tempDir;
    assert.equal(fs.existsSync(capturedTempDir), true);
    ctx.updateProgress(60);
    return { done: true };
  });

  const created = queue.createJob({ type: 'system.noop', payload: { label: 'test' } });
  const finished = await waitForStatus(queue, created.id, ['succeeded']);
  assert.equal(finished.progress, 100);
  assert.deepEqual(finished.result, { done: true });
  assert.equal(fs.existsSync(capturedTempDir), false);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue supports cancellation of queued and running jobs and retry', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qcancel-'));
  const tempManager = new SecureTempManager(tmpRoot);
  const queue = new BackgroundJobQueue({ concurrency: 1, tempManager });

  let runCount = 0;
  queue.registerHandler('system.noop', async (_payload, ctx) => {
    runCount += 1;
    if (runCount === 1) {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 2000);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(t);
          const e = new Error('aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    }
    return { runCount };
  });

  const first = queue.createJob({ type: 'system.noop' });
  const second = queue.createJob({ type: 'system.noop' });

  // Cancel queued job immediately.
  const cancelledSecond = queue.cancelJob(second.id);
  assert.equal(cancelledSecond?.status, 'cancelled');

  // Wait briefly for first job to enter running state, then cancel and retry.
  await waitForStatus(queue, first.id, ['running']);
  const cancelledFirst = queue.cancelJob(first.id);
  assert.equal(cancelledFirst?.status, 'cancelled');

  const retried = queue.retryJob(first.id);
  assert.equal(retried?.status, 'queued');
  const completed = await waitForStatus(queue, first.id, ['succeeded']);
  assert.equal(completed.attempts, 2);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue marks in-flight jobs as interrupted_by_restart on reload', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qrestart-'));
  const snapshotPath = path.join(tmpRoot, 'jobs.json');
  fs.writeFileSync(
    snapshotPath,
    JSON.stringify([
      {
        record: {
          id: 'job-stale-1',
          type: 'system.noop',
          status: 'running',
          progress: 40,
          createdAt: 1000,
          startedAt: 1010,
          completedAt: null,
          error: null,
          result: null,
          metadata: {},
          attempts: 1,
          maxRetries: 0,
        },
        payload: {},
      },
    ]),
  );

  const queue = new BackgroundJobQueue({
    tempManager: new SecureTempManager(tmpRoot),
    persistenceFilePath: snapshotPath,
  });
  const recovered = queue.getJob('job-stale-1');
  assert.equal(recovered?.status, 'failed');
  assert.equal(recovered?.error?.code, 'interrupted_by_restart');

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue never runs two instances of the same job ID concurrently on cancel + immediate retry', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qlock-'));
  const tempManager = new SecureTempManager(tmpRoot);
  const queue = new BackgroundJobQueue({ concurrency: 2, tempManager });

  const activeByJob = new Map<string, number>();
  let maxConcurrentForSameJob = 0;
  const capturedTempDirs: string[] = [];
  let releaseFirstRun!: () => void;
  const firstRunGate = new Promise<void>((resolve) => {
    releaseFirstRun = resolve;
  });
  let attemptCounter = 0;

  queue.registerHandler('system.noop', async (_payload, ctx) => {
    attemptCounter += 1;
    const myAttempt = attemptCounter;
    capturedTempDirs.push(ctx.tempDir);

    // Track overlap per logical job (all runs here belong to the single job created below).
    const key = 'single-job';
    const nextActive = (activeByJob.get(key) ?? 0) + 1;
    activeByJob.set(key, nextActive);
    if (nextActive > maxConcurrentForSameJob) {
      maxConcurrentForSameJob = nextActive;
    }

    try {
      if (myAttempt === 1) {
        // Ignore abort briefly to simulate an unwinding FFmpeg/IO run.
        await firstRunGate;
        ctx.updateProgress(90); // stale run must NOT overwrite retry state
        return { winner: 'stale-run-1' };
      }
      await new Promise((r) => setTimeout(r, 25));
      return { winner: 'retry-run-2' };
    } finally {
      activeByJob.set(key, (activeByJob.get(key) ?? 1) - 1);
    }
  });

  const job = queue.createJob({ type: 'system.noop' });
  await waitForStatus(queue, job.id, ['running']);

  // Cancel and immediately retry while attempt 1 is still unwinding.
  queue.cancelJob(job.id);
  const retried = queue.retryJob(job.id);
  assert.equal(retried?.status, 'queued');

  // Give the queue a tick to confirm attempt 2 waits for attempt 1.
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(maxConcurrentForSameJob, 1);

  releaseFirstRun();
  const completed = await waitForStatus(queue, job.id, ['succeeded']);
  assert.equal(maxConcurrentForSameJob, 1);
  assert.deepEqual(completed.result, { winner: 'retry-run-2' });
  assert.equal(completed.attempts, 2);

  for (const dir of capturedTempDirs) {
    assert.equal(fs.existsSync(dir), false);
  }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue preserves concurrency across different job IDs', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qconc-'));
  const queue = new BackgroundJobQueue({
    concurrency: 2,
    tempManager: new SecureTempManager(tmpRoot),
  });

  let active = 0;
  let maxConcurrent = 0;
  queue.registerHandler('system.noop', async () => {
    active += 1;
    maxConcurrent = Math.max(maxConcurrent, active);
    await new Promise((r) => setTimeout(r, 60));
    active -= 1;
    return { ok: true };
  });

  const a = queue.createJob({ type: 'system.noop' });
  const b = queue.createJob({ type: 'system.noop' });
  await Promise.all([
    waitForStatus(queue, a.id, ['succeeded']),
    waitForStatus(queue, b.id, ['succeeded']),
  ]);
  assert.equal(maxConcurrent, 2);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue bounds retained terminal jobs and shuts down cleanly', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qret-'));
  const snapshotPath = path.join(tmpRoot, 'jobs.json');
  const queue = new BackgroundJobQueue({
    concurrency: 2,
    maxRetainedJobs: 10,
    persistDebounceMs: 10,
    tempManager: new SecureTempManager(tmpRoot),
    persistenceFilePath: snapshotPath,
  });

  queue.registerHandler('system.noop', async (_payload, ctx) => {
    const mode = (_payload as { mode?: string }).mode;
    if (mode === 'hang') {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 5000);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new Error('aborted'));
        });
      });
    }
    return { ok: true };
  });

  // Create 14 quick jobs -> should retain at most maxRetainedJobs (10).
  for (let i = 0; i < 14; i += 1) {
    queue.createJob({ type: 'system.noop' });
  }
  const idleStart = Date.now();
  while (Date.now() - idleStart < 3000) {
    const stats = queue.getStats();
    if (stats.activeCount === 0 && stats.queuedCount === 0) break;
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.ok(queue.getStats().totalJobs <= 10);

  // Start a hanging job and invoke shutdown().
  const hanging = queue.createJob({ type: 'system.noop', payload: { mode: 'hang' } });
  await waitForStatus(queue, hanging.id, ['running']);
  await queue.shutdown(1000);

  const afterShutdown = queue.getJob(hanging.id);
  assert.equal(afterShutdown?.status, 'failed');
  assert.equal(afterShutdown?.error?.code, 'interrupted_by_restart');
  assert.equal(fs.existsSync(snapshotPath), true);

  // New jobs must be rejected after shutdown starts.
  assert.throws(() => queue.createJob({ type: 'system.noop' }), /shutting down/i);
  assert.equal(queue.getStats().activeCount, 0);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue handles temp directory creation failure without leaking activeCount or locks', async () => {
  const failingTempManager = {
    createSessionDir() {
      throw new Error('ENOSPC: no space left on device');
    },
  } as unknown as SecureTempManager;

  const queue = new BackgroundJobQueue({
    concurrency: 1,
    tempManager: failingTempManager,
  });
  let handlerCalled = false;
  queue.registerHandler('system.noop', async () => {
    handlerCalled = true;
    return { ok: true };
  });

  const job = queue.createJob({ type: 'system.noop' });
  const failed = await waitForStatus(queue, job.id, ['failed']);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.attempts, 1);
  assert.equal(handlerCalled, false);
  assert.equal(queue.getStats().activeCount, 0);

  // Subsequent jobs can still be queued and processed cleanly once lock is released.
  const second = queue.createJob({ type: 'system.noop' });
  const secondFailed = await waitForStatus(queue, second.id, ['failed']);
  assert.equal(secondFailed.status, 'failed');
  assert.equal(queue.getStats().activeCount, 0);
});

test('job queue isolates temp directory cleanup failures without corrupting succeeded state', async () => {
  const badCleanupTempManager = {
    createSessionDir() {
      return {
        dirPath: os.tmpdir(),
        async cleanup() {
          throw new Error('EACCES: cleanup denied');
        },
      };
    },
  } as unknown as SecureTempManager;

  const queue = new BackgroundJobQueue({
    concurrency: 1,
    tempManager: badCleanupTempManager,
  });
  queue.registerHandler('system.noop', async () => ({ saved: true }));

  const job = queue.createJob({ type: 'system.noop' });
  const done = await waitForStatus(queue, job.id, ['succeeded']);
  assert.equal(done.status, 'succeeded');
  assert.deepEqual(done.result, { saved: true });
  assert.equal(done.progress, 100);
  assert.equal(queue.getStats().activeCount, 0);
});

test('job queue enforces maxRetries policy and never auto-retries cancelled jobs', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qretry-'));
  const queue = new BackgroundJobQueue({
    concurrency: 1,
    tempManager: new SecureTempManager(tmpRoot),
  });

  const runsByMode = new Map<string, number>();
  queue.registerHandler('system.noop', async (payload, ctx) => {
    const mode = String((payload as { mode?: string }).mode ?? 'always_fail');
    const count = (runsByMode.get(mode) ?? 0) + 1;
    runsByMode.set(mode, count);

    if (mode === 'always_fail') {
      throw new Error('boom');
    }
    if (mode === 'flaky_once' && count === 1) {
      throw new Error('transient');
    }
    if (mode === 'cancel_me') {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 2000);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new Error('aborted'));
        });
      });
    }
    return { attempt: count };
  });

  // maxRetries: 2 -> 1 initial + 2 retries = 3 total attempts, then terminal failed.
  const alwaysFail = queue.createJob({
    type: 'system.noop',
    payload: { mode: 'always_fail' },
    maxRetries: 2,
  });
  const failedDone = await waitForStatus(queue, alwaysFail.id, ['failed']);
  assert.equal(failedDone.attempts, 3);
  assert.equal(failedDone.maxRetries, 2);
  await waitUntil(() => queue.getStats().activeCount === 0);
  assert.equal(queue.getStats().activeCount, 0);

  // maxRetries: 1 with transient first failure -> succeeds on attempt 2.
  const flaky = queue.createJob({
    type: 'system.noop',
    payload: { mode: 'flaky_once' },
    maxRetries: 1,
  });
  const flakyDone = await waitForStatus(queue, flaky.id, ['succeeded']);
  assert.equal(flakyDone.attempts, 2);
  assert.deepEqual(flakyDone.result, { attempt: 2 });

  // Cancelled job with maxRetries: 3 must NOT auto-retry.
  const cancellable = queue.createJob({
    type: 'system.noop',
    payload: { mode: 'cancel_me' },
    maxRetries: 3,
  });
  await waitForStatus(queue, cancellable.id, ['running']);
  queue.cancelJob(cancellable.id);
  await new Promise((r) => setTimeout(r, 80));
  const cancelledAfter = queue.getJob(cancellable.id);
  assert.equal(cancelledAfter?.status, 'cancelled');
  assert.equal(cancelledAfter?.attempts, 1);
  await waitUntil(() => queue.getStats().activeCount === 0);
  assert.equal(queue.getStats().activeCount, 0);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue restoreSnapshot rejects malformed records, traversal IDs, and music-policy violations', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qsanitize-'));
  const snapshotPath = path.join(tmpRoot, 'jobs.json');

  const validBase = {
    id: 'job-valid-1',
    type: 'system.noop',
    status: 'succeeded',
    progress: 100,
    createdAt: 1000,
    startedAt: 1005,
    completedAt: 1010,
    error: null,
    result: { ok: true },
    metadata: {},
    attempts: 1,
    maxRetries: 0,
  };

  fs.writeFileSync(
    snapshotPath,
    JSON.stringify([
      { record: { ...validBase, id: '../evil-id' }, payload: {} },
      { record: { ...validBase, id: 'job-bad-type', type: 'shell.exec' }, payload: {} },
      { record: { ...validBase, id: 'job-bad-status', status: 'bogus' }, payload: {} },
      { record: { ...validBase, id: 'job-bad-progress', progress: 180 }, payload: {} },
      {
        record: { ...validBase, id: 'job-music-policy' },
        payload: { prompt: 'background music track' },
      },
      { record: { ...validBase, id: 'job-bad-payload' }, payload: ['not-an-object'] },
      { record: { ...validBase, id: 'job-valid-1' }, payload: { label: 'clean' } },
      // Duplicate ID must be dropped.
      { record: { ...validBase, id: 'job-valid-1' }, payload: { label: 'dup' } },
    ]),
  );

  const queue = new BackgroundJobQueue({
    tempManager: new SecureTempManager(tmpRoot),
    persistenceFilePath: snapshotPath,
  });

  const restored = queue.listJobs();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].id, 'job-valid-1');
  assert.throws(() => queue.getJob('../evil-id'), /Invalid jobId/i);
  assert.equal(queue.getJob('job-bad-type'), null);
  assert.equal(queue.getJob('job-music-policy'), null);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('job queue fails a job whose handler ignores the abort signal and resolves after the timeout', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-qlate-'));
  const queue = new BackgroundJobQueue({
    jobTimeoutMs: 500,
    tempManager: new SecureTempManager(tmpRoot),
  });
  queue.registerHandler('system.noop', async () => {
    await new Promise((r) => setTimeout(r, 600));
    return { late: true };
  });
  const job = queue.createJob({ type: 'system.noop' });
  const finished = await waitForStatus(queue, job.id, ['failed', 'succeeded']);
  assert.equal(finished.status, 'failed');
  assert.equal(finished.error?.code, 'job_timeout');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});
