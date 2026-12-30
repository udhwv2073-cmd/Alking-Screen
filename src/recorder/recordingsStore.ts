import {
  ALKING_DB_STORES,
  isIndexedDBAvailable,
  openAlkingDatabase,
} from '../studio/db.ts';
import { TRASH_RETENTION_MS } from './config.ts';
import type { RecordingMetadata } from './types.ts';
import { findOrphanedBlobKeys, isValidRecordingMetadata } from './validation.ts';

export async function saveRecordingLocally(
  metadata: RecordingMetadata,
  blob: Blob,
): Promise<void> {
  if (!blob || blob.size <= 0) {
    throw new Error('Refusing to save an empty recording file.');
  }
  const normalizedMeta: RecordingMetadata = {
    ...metadata,
    sizeBytes: blob.size,
  };
  if (!isValidRecordingMetadata(normalizedMeta)) {
    throw new Error('Invalid recording metadata.');
  }

  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [ALKING_DB_STORES.RECORDINGS_META, ALKING_DB_STORES.RECORDINGS_BLOBS],
      'readwrite',
    );
    tx.objectStore(ALKING_DB_STORES.RECORDINGS_META).put(normalizedMeta);
    tx.objectStore(ALKING_DB_STORES.RECORDINGS_BLOBS).put(blob, normalizedMeta.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Failed to save recording locally.'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('Recording save transaction was aborted.'));
  });
}

export async function listLocalRecordings(): Promise<RecordingMetadata[]> {
  return (await listAllLocalRecordings()).filter((item) => !item.deletedAt);
}

/** Lists the trash, removing recordings whose 30 days have passed. */
export async function listLocalTrash(now = Date.now()): Promise<RecordingMetadata[]> {
  const trash = (await listAllLocalRecordings()).filter((item) => item.deletedAt);
  const isExpired = (item: RecordingMetadata) => now - item.deletedAt! > TRASH_RETENTION_MS;
  for (const item of trash.filter(isExpired)) await deleteLocalRecording(item.id);
  return trash.filter((item) => !isExpired(item)).sort((a, b) => b.deletedAt! - a.deletedAt!);
}

async function listAllLocalRecordings(): Promise<RecordingMetadata[]> {
  if (!isIndexedDBAvailable()) return [];
  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ALKING_DB_STORES.RECORDINGS_META, 'readonly');
    const request = tx.objectStore(ALKING_DB_STORES.RECORDINGS_META).getAll();
    request.onsuccess = () => {
      const items = ((request.result as RecordingMetadata[]) ?? []).filter(
        isValidRecordingMetadata,
      );
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to list recordings.'));
  });
}

export async function getLocalRecordingBlob(id: string): Promise<Blob | null> {
  if (!id || !isIndexedDBAvailable()) return null;
  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ALKING_DB_STORES.RECORDINGS_BLOBS, 'readonly');
    const request = tx.objectStore(ALKING_DB_STORES.RECORDINGS_BLOBS).get(id);
    request.onsuccess = () =>
      resolve((request.result as Blob | undefined) ?? null);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to load recording.'));
  });
}

export async function updateLocalRecording(
  id: string,
  patch: Pick<Partial<RecordingMetadata>, 'title' | 'deletedAt'>,
): Promise<void> {
  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ALKING_DB_STORES.RECORDINGS_META, 'readwrite');
    const store = tx.objectStore(ALKING_DB_STORES.RECORDINGS_META);
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({ ...(request.result as RecordingMetadata), ...patch });
      else tx.abort();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update recording.'));
    tx.onabort = () => reject(tx.error ?? new Error('Recording to update was not found.'));
  });
}

export async function deleteLocalRecording(id: string): Promise<void> {
  if (!id) return;
  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [ALKING_DB_STORES.RECORDINGS_META, ALKING_DB_STORES.RECORDINGS_BLOBS],
      'readwrite',
    );
    tx.objectStore(ALKING_DB_STORES.RECORDINGS_META).delete(id);
    tx.objectStore(ALKING_DB_STORES.RECORDINGS_BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Failed to delete recording.'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('Recording delete transaction was aborted.'));
  });
}

/**
 * Removes orphaned video blobs whose metadata record no longer exists.
 * Never deletes blobs linked to a valid recording metadata entry.
 */
export async function cleanupOrphanedRecordingBlobs(): Promise<number> {
  if (!isIndexedDBAvailable()) return 0;
  const db = await openAlkingDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [ALKING_DB_STORES.RECORDINGS_META, ALKING_DB_STORES.RECORDINGS_BLOBS],
      'readwrite',
    );
    const metaReq = tx.objectStore(ALKING_DB_STORES.RECORDINGS_META).getAllKeys();
    const blobReq = tx.objectStore(ALKING_DB_STORES.RECORDINGS_BLOBS).getAllKeys();
    let metaKeys: string[] | null = null;
    let blobKeys: string[] | null = null;
    let removedCount = 0;

    const tryCleanup = () => {
      if (!metaKeys || !blobKeys) return;
      const orphans = findOrphanedBlobKeys(metaKeys, blobKeys);
      const blobStore = tx.objectStore(ALKING_DB_STORES.RECORDINGS_BLOBS);
      for (const orphanKey of orphans) {
        blobStore.delete(orphanKey);
        removedCount += 1;
      }
    };

    metaReq.onsuccess = () => {
      metaKeys = (metaReq.result ?? []).map((k) => String(k));
      tryCleanup();
    };
    blobReq.onsuccess = () => {
      blobKeys = (blobReq.result ?? []).map((k) => String(k));
      tryCleanup();
    };
    tx.oncomplete = () => resolve(removedCount);
    tx.onerror = () =>
      reject(tx.error ?? new Error('Failed to clean up orphaned recordings.'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('Orphan cleanup transaction was aborted.'));
  });
}

export async function estimateLocalStorage(): Promise<{
  freeBytes: number | null;
  totalBytes: number | null;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return { freeBytes: null, totalBytes: null };
  }
  try {
    const estimate = await navigator.storage.estimate();
    const quota = typeof estimate.quota === 'number' ? estimate.quota : null;
    const usage = typeof estimate.usage === 'number' ? estimate.usage : null;
    return {
      totalBytes: quota,
      freeBytes: quota !== null && usage !== null ? Math.max(0, quota - usage) : null,
    };
  } catch {
    return { freeBytes: null, totalBytes: null };
  }
}
