import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALKING_DB_NAME,
  ALKING_DB_STORES,
  ALKING_DB_VERSION,
  applyAlkingSchemaUpgrade,
} from './db.ts';
import { createProjectDocument } from './schema.ts';
import {
  classifyStorageError,
  createProjectAutosaver,
  InMemoryProjectStorageAdapter,
  type ProjectStorageAdapter,
} from './store.ts';
import type { ProjectDocument } from './types.ts';

test('legacy IndexedDB database name and recording stores remain preserved in v2 upgrade', () => {
  assert.equal(ALKING_DB_NAME, 'alking_camera_recordings_db');
  assert.equal(ALKING_DB_VERSION, 2);

  // Simulate upgrading an existing v1 database that already has legacy stores.
  const storeNames = new Set<string>([
    ALKING_DB_STORES.RECORDINGS_META,
    ALKING_DB_STORES.RECORDINGS_BLOBS,
  ]);
  const createdStores: string[] = [];

  const mockDb = {
    objectStoreNames: {
      contains: (name: string) => storeNames.has(name),
    },
    createObjectStore: (name: string) => {
      storeNames.add(name);
      createdStores.push(name);
      return {} as IDBObjectStore;
    },
  } as unknown as IDBDatabase;

  applyAlkingSchemaUpgrade(mockDb);

  // Legacy stores were untouched; only new studio stores were added.
  assert.deepEqual(createdStores, [
    ALKING_DB_STORES.STUDIO_PROJECTS,
    ALKING_DB_STORES.STUDIO_MEDIA_ASSETS,
  ]);
  assert.equal(storeNames.has(ALKING_DB_STORES.RECORDINGS_META), true);
  assert.equal(storeNames.has(ALKING_DB_STORES.RECORDINGS_BLOBS), true);
});

test('project store saves, loads, lists, and deletes non-destructive projects cleanly', async () => {
  const store = new InMemoryProjectStorageAdapter();
  const p1 = createProjectDocument({ id: 'proj-a', name: 'Tutorial A', nowMs: 1000 });
  const p2 = createProjectDocument({ id: 'proj-b', name: 'Tutorial B', nowMs: 2000 });

  await store.saveProject(p1);
  await store.saveProject(p2);

  const loaded = await store.loadProject('proj-a');
  assert.ok(loaded);
  assert.equal(loaded.name, 'Tutorial A');

  const list = await store.listProjects();
  assert.equal(list.length, 2);

  await store.deleteProject('proj-a');
  assert.equal(await store.loadProject('proj-a'), null);
});

test('autosave debounces updates, increments revision, and reports quota errors', async () => {
  const store = new InMemoryProjectStorageAdapter();
  const savedEvents: ProjectDocument[] = [];
  const saver = createProjectAutosaver(store, {
    debounceMs: 20,
    onSaved: (p) => savedEvents.push(p),
  });

  const base = createProjectDocument({ id: 'proj-auto', name: 'Autosave Test' });
  saver.schedule({ ...base, name: 'Draft 1' });
  saver.schedule({ ...base, name: 'Draft 2' });
  const flushed = await saver.flush();

  assert.ok(flushed);
  assert.equal(flushed.name, 'Draft 2');
  assert.equal(flushed.metadata.autosaveRevision, 1);
  assert.equal(savedEvents.length, 1);

  // Quota error classification & callback forwarding.
  const quotaAdapter: ProjectStorageAdapter = {
    async saveProject() {
      const err = new Error('Storage full');
      err.name = 'QuotaExceededError';
      throw err;
    },
    async loadProject() { return null; },
    async listProjects() { return []; },
    async deleteProject() {},
    async saveMediaAsset(a) { return a; },
    async listMediaAssets() { return []; },
  };
  let capturedCode = '';
  const failingSaver = createProjectAutosaver(quotaAdapter, {
    onError: (err) => {
      capturedCode = err.code;
    },
  });
  failingSaver.schedule(base);
  const result = await failingSaver.flush();
  assert.equal(result, null);
  assert.equal(capturedCode, 'quota_exceeded');
  assert.equal(classifyStorageError({ name: 'QuotaExceededError' }).code, 'quota_exceeded');
});

test('autosave serializes concurrent writes and flushes edits scheduled during an active save', async () => {
  let activeWrites = 0;
  let maxConcurrentWrites = 0;
  const savedSnapshots: ProjectDocument[] = [];
  let releaseFirstWrite!: () => void;
  const firstWriteGate = new Promise<void>((resolve) => {
    releaseFirstWrite = resolve;
  });

  const adapter: ProjectStorageAdapter = {
    async saveProject(project) {
      activeWrites += 1;
      maxConcurrentWrites = Math.max(maxConcurrentWrites, activeWrites);
      if (savedSnapshots.length === 0) {
        await firstWriteGate;
      } else {
        await new Promise((r) => setTimeout(r, 15));
      }
      const copy = structuredClone(project);
      savedSnapshots.push(copy);
      activeWrites -= 1;
      return copy;
    },
    async loadProject() { return null; },
    async listProjects() { return []; },
    async deleteProject() {},
    async saveMediaAsset(a) { return a; },
    async listMediaAssets() { return []; },
  };

  const saver = createProjectAutosaver(adapter, { debounceMs: 500 });
  const base = createProjectDocument({ id: 'proj-ser', name: 'Initial' });

  saver.schedule({ ...base, name: 'Edit 1' });
  // Simulate flush triggered on unmount/manual save.
  const firstFlushPromise = saver.flush();
  assert.equal(saver.hasPending(), true);

  // Schedule Edit 2 while Edit 1 write is still in flight, and call flush() again.
  saver.schedule({ ...base, name: 'Edit 2' });
  const secondFlushPromise = saver.flush();

  releaseFirstWrite();
  const [res1, res2] = await Promise.all([firstFlushPromise, secondFlushPromise]);

  assert.equal(maxConcurrentWrites, 1);
  assert.equal(savedSnapshots.length, 2);
  assert.equal(savedSnapshots[0].name, 'Edit 1');
  assert.equal(savedSnapshots[0].metadata.autosaveRevision, 1);
  assert.equal(savedSnapshots[1].name, 'Edit 2');
  assert.equal(savedSnapshots[1].metadata.autosaveRevision, 2);
  assert.equal(res1?.name, 'Edit 2');
  assert.equal(res2?.name, 'Edit 2');
  assert.equal(saver.hasPending(), false);
});

test('autosave preserves pending saves across different projects and blocks stale version overwrites', async () => {
  const store = new InMemoryProjectStorageAdapter();
  const saver = createProjectAutosaver(store, { debounceMs: 500 });

  const projA = createProjectDocument({ id: 'proj-multi-a', name: 'Project A v1' });
  const projB = createProjectDocument({ id: 'proj-multi-b', name: 'Project B v1' });

  // Switch between projects before flush -> neither project may be discarded.
  saver.schedule({ ...projA, name: 'Project A updated' });
  saver.schedule({ ...projB, name: 'Project B updated' });
  await saver.flush();

  assert.equal((await store.loadProject('proj-multi-a'))?.name, 'Project A updated');
  assert.equal((await store.loadProject('proj-multi-b'))?.name, 'Project B updated');

  // Save version 2 of Project A, then attempt to schedule stale version 1.
  saver.schedule({ ...projA, version: 2, name: 'Project A v2' });
  await saver.flush();
  assert.equal((await store.loadProject('proj-multi-a'))?.version, 2);

  saver.schedule({ ...projA, version: 1, name: 'Stale v1 overwrite' });
  await saver.flush();
  const loadedA = await store.loadProject('proj-multi-a');
  assert.equal(loadedA?.version, 2);
  assert.equal(loadedA?.name, 'Project A v2');
});


