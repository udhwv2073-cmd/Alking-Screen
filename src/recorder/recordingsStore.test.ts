import test from 'node:test';
import assert from 'node:assert/strict';
import { ALKING_DB_STORES, closeAlkingDatabase } from '../studio/db.ts';
import {
  cleanupOrphanedRecordingBlobs,
  deleteLocalRecording,
  listLocalRecordings,
  listLocalTrash,
  saveRecordingLocally,
  updateLocalRecording,
} from './recordingsStore.ts';
import type { RecordingMetadata } from './types.ts';

function installMockIndexedDB() {
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const stores = {
    [ALKING_DB_STORES.RECORDINGS_META]: new Map<string, unknown>(),
    [ALKING_DB_STORES.RECORDINGS_BLOBS]: new Map<string, unknown>(),
    [ALKING_DB_STORES.STUDIO_PROJECTS]: new Map<string, unknown>(),
    [ALKING_DB_STORES.STUDIO_MEDIA_ASSETS]: new Map<string, unknown>(),
  };

  let forceDeleteFailure = false;

  const makeStoreApi = (name: keyof typeof stores, tx: {
    error: Error | null;
    oncomplete: (() => void) | null;
    onerror: (() => void) | null;
    onabort: (() => void) | null;
  }) => {
    const map = stores[name];
    return {
      put(val: unknown, key?: string) {
        const k = key ?? (val as { id: string }).id;
        map.set(k, val);
      },
      get(key: string) {
        const req = { result: undefined as unknown, error: null as Error | null, onsuccess: null as (() => void) | null, onerror: null as (() => void) | null };
        queueMicrotask(() => {
          req.result = map.get(key);
          req.onsuccess?.();
        });
        return req;
      },
      getAll() {
        const req = { result: [] as unknown[], error: null as Error | null, onsuccess: null as (() => void) | null, onerror: null as (() => void) | null };
        queueMicrotask(() => {
          req.result = [...map.values()];
          req.onsuccess?.();
        });
        return req;
      },
      getAllKeys() {
        const req = { result: [] as string[], error: null as Error | null, onsuccess: null as (() => void) | null, onerror: null as (() => void) | null };
        queueMicrotask(() => {
          req.result = [...map.keys()];
          req.onsuccess?.();
        });
        return req;
      },
      delete(key: string) {
        if (forceDeleteFailure) {
          tx.error = new Error('Simulated IDB delete I/O failure');
          queueMicrotask(() => tx.onerror?.());
          return;
        }
        map.delete(key);
      },
    };
  };

  const fakeDb = {
    objectStoreNames: {
      contains: (name: string) => name in stores,
    },
    createObjectStore: () => ({}),
    close: () => {},
    onclose: null,
    onversionchange: null,
    transaction() {
      const tx = {
        error: null as Error | null,
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        objectStore: (name: keyof typeof stores) => makeStoreApi(name, tx),
      };
      setTimeout(() => {
        if (!tx.error) tx.oncomplete?.();
      }, 0);
      return tx;
    },
  };

  (globalThis as Record<string, unknown>).indexedDB = {
    open() {
      const req = {
        result: fakeDb,
        error: null,
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };

  return {
    stores,
    setForceDeleteFailure: (v: boolean) => {
      forceDeleteFailure = v;
    },
    async restore() {
      await closeAlkingDatabase();
      if (prevIdb === undefined) {
        delete (globalThis as Record<string, unknown>).indexedDB;
      } else {
        (globalThis as Record<string, unknown>).indexedDB = prevIdb;
      }
    },
  };
}

test('cleanupOrphanedRecordingBlobs deletes orphan blobs safely across repeated runs and never deletes valid recordings', async () => {
  const env = installMockIndexedDB();
  try {
    const validMeta: RecordingMetadata = {
      id: 'rec-valid-1',
      title: 'Valid Clip',
      createdAt: 1_700_000_000_000,
      durationMs: 2500,
      sizeBytes: 4,
      width: 1280,
      height: 720,
      fps: 30,
      mimeType: 'video/webm',
      hasMicrophone: false,
      hasInternalAudio: true,
      orientation: 'landscape',
      engine: 'web_display_media',
    };
    const validBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/webm' });

    await saveRecordingLocally(validMeta, validBlob);
    env.stores[ALKING_DB_STORES.RECORDINGS_BLOBS].set(
      'orphan-blob-1',
      new Blob([new Uint8Array([9, 9])], { type: 'video/webm' }),
    );

    const removedFirst = await cleanupOrphanedRecordingBlobs();
    assert.equal(removedFirst, 1);
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_BLOBS].has('orphan-blob-1'), false);
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_BLOBS].has('rec-valid-1'), true);

    const listed = await listLocalRecordings();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, 'rec-valid-1');

    // Second run is idempotent with 0 removed.
    const removedSecond = await cleanupOrphanedRecordingBlobs();
    assert.equal(removedSecond, 0);
  } finally {
    await env.restore();
  }
});

test('deleteLocalRecording deletes metadata+blob and rejects honestly when storage delete fails', async () => {
  const env = installMockIndexedDB();
  try {
    const meta: RecordingMetadata = {
      id: 'rec-del-1',
      title: 'Delete Test',
      createdAt: 1_700_000_000_001,
      durationMs: 1000,
      sizeBytes: 3,
      width: 1280,
      height: 720,
      fps: 30,
      mimeType: 'video/webm',
      hasMicrophone: false,
      hasInternalAudio: false,
      orientation: 'landscape',
      engine: 'web_display_media',
    };
    await saveRecordingLocally(meta, new Blob([new Uint8Array([1, 2, 3])], { type: 'video/webm' }));

    env.setForceDeleteFailure(true);
    await assert.rejects(() => deleteLocalRecording('rec-del-1'), /Simulated IDB delete I/i);
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_META].has('rec-del-1'), true);

    env.setForceDeleteFailure(false);
    await deleteLocalRecording('rec-del-1');
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_META].has('rec-del-1'), false);
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_BLOBS].has('rec-del-1'), false);
  } finally {
    await env.restore();
  }
});

test('trashed recordings leave the library, can be restored, and expire after 30 days', async () => {
  const env = installMockIndexedDB();
  try {
    const now = 1_800_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    for (const id of ['rec-new', 'rec-old']) {
      await saveRecordingLocally(
        { id, title: id, createdAt: 1, durationMs: 1, sizeBytes: 1, width: 1, height: 1, fps: 30, mimeType: 'video/webm', hasMicrophone: false, hasInternalAudio: false, orientation: 'landscape', engine: 'web_display_media' },
        new Blob([new Uint8Array([1])]),
      );
    }
    await updateLocalRecording('rec-new', { deletedAt: now - 29 * day });
    await updateLocalRecording('rec-old', { deletedAt: now - 31 * day });
    assert.equal((await listLocalRecordings()).length, 0);
    assert.deepEqual((await listLocalTrash(now)).map((item) => item.id), ['rec-new']);
    assert.equal(env.stores[ALKING_DB_STORES.RECORDINGS_BLOBS].has('rec-old'), false);

    await updateLocalRecording('rec-new', { deletedAt: undefined });
    assert.deepEqual((await listLocalRecordings()).map((item) => item.id), ['rec-new']);
  } finally {
    await env.restore();
  }
});
