/**
 * Singleton IndexedDB manager preserving the legacy `alking_camera_recordings_db`
 * database and its `recordings_meta` / `recordings_blobs` stores while safely
 * adding Phase 1 studio project and media metadata stores in schema version 2.
 */

export const ALKING_DB_NAME = 'alking_camera_recordings_db';
export const ALKING_DB_VERSION = 2;

export const ALKING_DB_STORES = {
  RECORDINGS_META: 'recordings_meta',
  RECORDINGS_BLOBS: 'recordings_blobs',
  STUDIO_PROJECTS: 'studio_projects',
  STUDIO_MEDIA_ASSETS: 'studio_media_assets',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

/**
 * Safe idempotent schema upgrade handler. Never deletes or renames legacy stores.
 */
export function applyAlkingSchemaUpgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(ALKING_DB_STORES.RECORDINGS_META)) {
    db.createObjectStore(ALKING_DB_STORES.RECORDINGS_META, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(ALKING_DB_STORES.RECORDINGS_BLOBS)) {
    db.createObjectStore(ALKING_DB_STORES.RECORDINGS_BLOBS);
  }
  if (!db.objectStoreNames.contains(ALKING_DB_STORES.STUDIO_PROJECTS)) {
    db.createObjectStore(ALKING_DB_STORES.STUDIO_PROJECTS, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS)) {
    db.createObjectStore(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS, { keyPath: 'id' });
  }
}

export function openAlkingDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDBAvailable()) {
    return Promise.reject(
      new Error('IndexedDB is unavailable in this browser environment.'),
    );
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(ALKING_DB_NAME, ALKING_DB_VERSION);

    request.onupgradeneeded = () => {
      applyAlkingSchemaUpgrade(request.result);
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(
        request.error ?? new Error('Unable to open local Alking database.'),
      );
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(
        new Error(
          'Database upgrade was blocked by another open tab. Close other tabs and retry.',
        ),
      );
    };
  });

  return dbPromise;
}

export async function closeAlkingDatabase(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    db.close();
  } catch {
    // Ignore close errors if open failed.
  } finally {
    dbPromise = null;
  }
}
