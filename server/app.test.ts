import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from './app.ts';
import { loadServerConfig } from './config.ts';

async function startTestServer() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alking-api-test-'));
  const config = loadServerConfig({
    NODE_ENV: 'test',
    ALKING_TEMP_DIR: tmpRoot,
    ALKING_JOBS_FILE: path.join(tmpRoot, 'jobs.json'),
  });
  const { app } = createApiApp({ config });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    },
  };
}

test('API integration: health, capabilities, job lifecycle, validation, and no-music policy', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; phase: number; service: string };
    assert.equal(health.ok, true);
    assert.equal(health.phase, 1);
    assert.equal(health.service, 'alking-studio-api');

    // 2. Capabilities endpoint reports no-music policy & FFmpeg status
    const capRes = await fetch(`${srv.baseUrl}/api/capabilities`);
    assert.equal(capRes.status, 200);
    const caps = (await capRes.json()) as {
      ok: boolean;
      mediaProcessing: { arbitraryCommandsAllowed: boolean };
      audioPolicy: { musicEnabled: boolean; songEnabled: boolean; beatDetectionEnabled: boolean };
    };
    assert.equal(caps.ok, true);
    assert.equal(caps.mediaProcessing.arbitraryCommandsAllowed, false);
    assert.equal(caps.audioPolicy.musicEnabled, false);
    assert.equal(caps.audioPolicy.songEnabled, false);
    assert.equal(caps.audioPolicy.beatDetectionEnabled, false);

    // 3. Create & poll a valid job
    const createRes = await fetch(`${srv.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'system.noop', payload: { hello: 'world' } }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { ok: boolean; job: { id: string } };
    assert.equal(created.ok, true);

    await new Promise((r) => setTimeout(r, 80));

    const getRes = await fetch(`${srv.baseUrl}/api/jobs/${created.job.id}`);
    assert.equal(getRes.status, 200);
    const fetched = (await getRes.json()) as { job: { status: string; progress: number } };
    assert.equal(fetched.job.status, 'succeeded');
    assert.equal(fetched.job.progress, 100);

    // 4. List jobs includes created job
    const listRes = await fetch(`${srv.baseUrl}/api/jobs`);
    assert.equal(listRes.status, 200);
    const list = (await listRes.json()) as { jobs: Array<{ id: string }> };
    assert.ok(list.jobs.some((j) => j.id === created.job.id));

    // 5. Strict no-music rejection
    const musicRes = await fetch(`${srv.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'system.noop',
        payload: { task: 'generate background music' },
      }),
    });
    assert.equal(musicRes.status, 400);
    const musicErr = (await musicRes.json()) as { error: { code: string } };
    assert.equal(musicErr.error.code, 'audio_policy_violation');

    // 6. Invalid job type rejected
    const badTypeRes = await fetch(`${srv.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'shell.exec', payload: {} }),
    });
    assert.equal(badTypeRes.status, 400);

    // 7. Invalid job id blocked
    const badIdRes = await fetch(`${srv.baseUrl}/api/jobs/bad%20id!`);
    assert.equal(badIdRes.status, 400);

    // 8. Cancel and retry workflow on nonexistent returns 404
    const missingCancel = await fetch(`${srv.baseUrl}/api/jobs/job-missing/cancel`, {
      method: 'POST',
    });
    assert.equal(missingCancel.status, 404);

    // 9. Unknown API route returns JSON 404
    const unknownRes = await fetch(`${srv.baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
  } finally {
    await srv.close();
  }
});
