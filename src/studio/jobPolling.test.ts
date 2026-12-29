import assert from 'node:assert/strict';
import test from 'node:test';
import { StudioApiError, type ClientJobRecord } from './apiClient.ts';
import { createJobPollingController, type JobPollingClient } from './jobPolling.ts';

function makeJob(overrides: Partial<ClientJobRecord> = {}): ClientJobRecord {
  return {
    id: 'job-1',
    type: 'system.noop',
    status: 'queued',
    progress: 0,
    createdAt: 1000,
    startedAt: null,
    completedAt: null,
    error: null,
    result: null,
    metadata: {},
    attempts: 0,
    maxRetries: 1,
    ...overrides,
  };
}

async function waitUntil(condition: () => boolean, timeoutMs = 3000) {
  const start = Date.now();
  while (!condition() && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('job polling starts on startJob(), stops on terminal state, and restarts on retry()', async () => {
  let statusSequence: ClientJobRecord[] = [
    makeJob({ id: 'job-a', status: 'running', progress: 40, attempts: 1 }),
    makeJob({ id: 'job-a', status: 'failed', progress: 40, attempts: 1, error: { code: 'boom', message: 'fail' } }),
  ];
  let getCalls = 0;

  const client: JobPollingClient = {
    async createJob() {
      return makeJob({ id: 'job-a', status: 'queued', progress: 0 });
    },
    async getJob(id) {
      getCalls += 1;
      const next = statusSequence.shift() ?? makeJob({ id, status: 'succeeded', progress: 100, attempts: 2 });
      return next;
    },
    async cancelJob(id) {
      return makeJob({ id, status: 'cancelled' });
    },
    async retryJob(id) {
      return makeJob({ id, status: 'queued', progress: 0, attempts: 1 });
    },
  };

  const controller = createJobPollingController(client, { pollIntervalMs: 30 });
  const created = await controller.startJob({ type: 'system.noop' });
  assert.equal(created?.id, 'job-a');
  assert.equal(controller.getSnapshot().polling, true);

  // Wait for polling to reach terminal 'failed' state.
  await waitUntil(() => !controller.getSnapshot().polling);
  assert.equal(controller.getSnapshot().job?.status, 'failed');
  assert.equal(controller.getSnapshot().polling, false);
  const callsBeforeRetry = getCalls;

  // Retry must restart polling and stop again on 'succeeded'.
  statusSequence = [
    makeJob({ id: 'job-a', status: 'running', progress: 60, attempts: 2 }),
    makeJob({ id: 'job-a', status: 'succeeded', progress: 100, attempts: 2, result: { ok: true } }),
  ];
  const retried = await controller.retry();
  assert.equal(retried?.status, 'queued');
  assert.equal(controller.getSnapshot().polling, true);

  await waitUntil(() => !controller.getSnapshot().polling);
  assert.equal(controller.getSnapshot().job?.status, 'succeeded');
  assert.equal(controller.getSnapshot().polling, false);
  assert.ok(getCalls > callsBeforeRetry);

  controller.dispose();
});

test('job polling survives transient poll errors and stops cleanly on dispose or permanent 404', async () => {
  let pollAttempt = 0;
  const client: JobPollingClient = {
    async createJob() {
      return makeJob({ id: 'job-t', status: 'running' });
    },
    async getJob(id) {
      pollAttempt += 1;
      if (pollAttempt <= 2) {
        throw new StudioApiError(503, 'temp_unavailable', 'Temporary error');
      }
      return makeJob({ id, status: 'succeeded', progress: 100 });
    },
    async cancelJob(id) {
      return makeJob({ id, status: 'cancelled' });
    },
    async retryJob(id) {
      return makeJob({ id, status: 'queued' });
    },
  };

  const controller = createJobPollingController(client, {
    pollIntervalMs: 30,
    maxConsecutiveErrors: 5,
  });
  await controller.startJob({ type: 'system.noop' });

  // Wait long enough for 2 transient errors + recovery poll to succeeded.
  await new Promise((r) => setTimeout(r, 160));
  assert.equal(controller.getSnapshot().job?.status, 'succeeded');
  assert.equal(controller.getSnapshot().error, null);
  assert.equal(controller.getSnapshot().polling, false);
  assert.ok(pollAttempt >= 3);

  // Permanent 404 must stop polling immediately.
  const notFoundClient: JobPollingClient = {
    ...client,
    async getJob() {
      throw new StudioApiError(404, 'not_found', 'Missing job');
    },
  };
  const nfController = createJobPollingController(notFoundClient, { pollIntervalMs: 30 });
  nfController.trackJob('missing-job');
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(nfController.getSnapshot().polling, false);
  assert.equal(nfController.getSnapshot().error?.status, 404);

  // dispose() stops active polling and suppresses updates.
  let updatesAfterDispose = 0;
  const slowClient: JobPollingClient = {
    ...client,
    async getJob(id) {
      await new Promise((r) => setTimeout(r, 40));
      return makeJob({ id, status: 'running' });
    },
  };
  const dController = createJobPollingController(slowClient, {
    pollIntervalMs: 25,
    onUpdate: () => {
      if (!dController.getSnapshot().polling) return;
      updatesAfterDispose += 1;
    },
  });
  dController.trackJob('job-dispose');
  dController.dispose();
  const snapshotAtDispose = updatesAfterDispose;
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(updatesAfterDispose, snapshotAtDispose);
  assert.equal(dController.getSnapshot().polling, false);

  controller.dispose();
  nfController.dispose();
});

test('job polling prevents stale responses when switching jobs and avoids duplicate intervals', async () => {
  let activeRequests = 0;
  const client: JobPollingClient = {
    async createJob() {
      return makeJob({ id: 'job-new', status: 'running' });
    },
    async getJob(id) {
      activeRequests += 1;
      if (id === 'job-old') {
        await new Promise((r) => setTimeout(r, 90));
        return makeJob({ id: 'job-old', status: 'succeeded', progress: 100 });
      }
      await new Promise((r) => setTimeout(r, 10));
      return makeJob({ id: 'job-new', status: 'running', progress: 25 });
    },
    async cancelJob(id) {
      return makeJob({ id, status: 'cancelled' });
    },
    async retryJob(id) {
      return makeJob({ id, status: 'queued' });
    },
  };

  const controller = createJobPollingController(client, { pollIntervalMs: 40 });
  controller.trackJob('job-old');
  // Switch to job-new before job-old resolves.
  await new Promise((r) => setTimeout(r, 10));
  controller.trackJob('job-new');
  await new Promise((r) => setTimeout(r, 130));

  assert.equal(controller.getSnapshot().job?.id, 'job-new');
  assert.equal(controller.getSnapshot().activeJobId, 'job-new');
  assert.ok(activeRequests >= 2);
  controller.dispose();
});
