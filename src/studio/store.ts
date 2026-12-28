import {
  ALKING_DB_STORES,
  isIndexedDBAvailable,
  openAlkingDatabase,
} from './db.ts';
import {
  recomputeProjectDuration,
  validateMediaAsset,
  validateProjectDocument,
} from './schema.ts';
import type { MediaAsset, ProjectDocument } from './types.ts';

export class StudioStorageError extends Error {
  readonly code: 'quota_exceeded' | 'unavailable' | 'validation_failed' | 'unknown';

  constructor(
    code: 'quota_exceeded' | 'unavailable' | 'validation_failed' | 'unknown',
    message: string,
  ) {
    super(message);
    this.name = 'StudioStorageError';
    this.code = code;
  }
}

export function classifyStorageError(err: unknown): StudioStorageError {
  if (err instanceof StudioStorageError) return err;
  if (err && typeof err === 'object') {
    const name = 'name' in err ? String((err as { name: unknown }).name) : '';
    const message =
      'message' in err ? String((err as { message: unknown }).message) : 'Storage error';
    if (name === 'QuotaExceededError') {
      return new StudioStorageError(
        'quota_exceeded',
        'Local storage quota exceeded. Free up space and try again.',
      );
    }
    return new StudioStorageError('unknown', message);
  }
  return new StudioStorageError('unknown', 'Unexpected storage failure.');
}

export interface ProjectStorageAdapter {
  saveProject(project: ProjectDocument): Promise<ProjectDocument>;
  loadProject(id: string): Promise<ProjectDocument | null>;
  listProjects(): Promise<ProjectDocument[]>;
  deleteProject(id: string): Promise<void>;
  saveMediaAsset(asset: MediaAsset): Promise<MediaAsset>;
  listMediaAssets(): Promise<MediaAsset[]>;
}

/**
 * Pure in-memory adapter for unit tests and non-IndexedDB fallback inspection.
 */
export class InMemoryProjectStorageAdapter implements ProjectStorageAdapter {
  private readonly projects = new Map<string, ProjectDocument>();
  private readonly assets = new Map<string, MediaAsset>();

  async saveProject(project: ProjectDocument): Promise<ProjectDocument> {
    const normalized = prepareProjectForSave(project);
    this.projects.set(normalized.id, structuredClone(normalized));
    return structuredClone(normalized);
  }

  async loadProject(id: string): Promise<ProjectDocument | null> {
    const found = this.projects.get(id);
    return found ? structuredClone(found) : null;
  }

  async listProjects(): Promise<ProjectDocument[]> {
    return Array.from(this.projects.values())
      .map((p) => structuredClone(p))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async deleteProject(id: string): Promise<void> {
    this.projects.delete(id);
  }

  async saveMediaAsset(asset: MediaAsset): Promise<MediaAsset> {
    const validation = validateMediaAsset(asset);
    if (!validation.ok) {
      throw new StudioStorageError(
        'validation_failed',
        validation.issues.map((i) => `${i.path}: ${i.message}`).join('; '),
      );
    }
    this.assets.set(asset.id, structuredClone(asset));
    return structuredClone(asset);
  }

  async listMediaAssets(): Promise<MediaAsset[]> {
    return Array.from(this.assets.values()).map((a) => structuredClone(a));
  }
}

export function prepareProjectForSave(project: ProjectDocument): ProjectDocument {
  const updated: ProjectDocument = {
    ...project,
    duration: recomputeProjectDuration(project.tracks),
    updatedAt: Math.max(project.createdAt, Date.now()),
  };
  const validation = validateProjectDocument(updated);
  if (!validation.ok) {
    throw new StudioStorageError(
      'validation_failed',
      validation.issues.map((i) => `${i.path}: ${i.message}`).join('; '),
    );
  }
  return updated;
}

export class IndexedDbProjectStorageAdapter implements ProjectStorageAdapter {
  async saveProject(project: ProjectDocument): Promise<ProjectDocument> {
    if (!isIndexedDBAvailable()) {
      throw new StudioStorageError('unavailable', 'IndexedDB is unavailable in this environment.');
    }
    const normalized = prepareProjectForSave(project);
    try {
      const db = await openAlkingDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_PROJECTS, 'readwrite');
        tx.objectStore(ALKING_DB_STORES.STUDIO_PROJECTS).put(normalized);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to save project.'));
      });
      return normalized;
    } catch (err) {
      throw classifyStorageError(err);
    }
  }

  async loadProject(id: string): Promise<ProjectDocument | null> {
    if (!isIndexedDBAvailable()) return null;
    try {
      const db = await openAlkingDatabase();
      return await new Promise<ProjectDocument | null>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_PROJECTS, 'readonly');
        const req = tx.objectStore(ALKING_DB_STORES.STUDIO_PROJECTS).get(id);
        req.onsuccess = () => resolve((req.result as ProjectDocument | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Failed to load project.'));
      });
    } catch (err) {
      throw classifyStorageError(err);
    }
  }

  async listProjects(): Promise<ProjectDocument[]> {
    if (!isIndexedDBAvailable()) return [];
    try {
      const db = await openAlkingDatabase();
      return await new Promise<ProjectDocument[]>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_PROJECTS, 'readonly');
        const req = tx.objectStore(ALKING_DB_STORES.STUDIO_PROJECTS).getAll();
        req.onsuccess = () => {
          const rows = (req.result as ProjectDocument[]) ?? [];
          rows.sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(rows);
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to list projects.'));
      });
    } catch (err) {
      throw classifyStorageError(err);
    }
  }

  async deleteProject(id: string): Promise<void> {
    if (!isIndexedDBAvailable()) return;
    try {
      const db = await openAlkingDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_PROJECTS, 'readwrite');
        tx.objectStore(ALKING_DB_STORES.STUDIO_PROJECTS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project.'));
      });
    } catch (err) {
      throw classifyStorageError(err);
    }
  }

  async saveMediaAsset(asset: MediaAsset): Promise<MediaAsset> {
    const validation = validateMediaAsset(asset);
    if (!validation.ok) {
      throw new StudioStorageError(
        'validation_failed',
        validation.issues.map((i) => `${i.path}: ${i.message}`).join('; '),
      );
    }
    if (!isIndexedDBAvailable()) {
      throw new StudioStorageError('unavailable', 'IndexedDB is unavailable in this environment.');
    }
    try {
      const db = await openAlkingDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS, 'readwrite');
        tx.objectStore(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS).put(asset);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to save media asset.'));
      });
      return asset;
    } catch (err) {
      throw classifyStorageError(err);
    }
  }

  async listMediaAssets(): Promise<MediaAsset[]> {
    if (!isIndexedDBAvailable()) return [];
    try {
      const db = await openAlkingDatabase();
      return await new Promise<MediaAsset[]>((resolve, reject) => {
        const tx = db.transaction(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS, 'readonly');
        const req = tx.objectStore(ALKING_DB_STORES.STUDIO_MEDIA_ASSETS).getAll();
        req.onsuccess = () => resolve((req.result as MediaAsset[]) ?? []);
        req.onerror = () => reject(req.error ?? new Error('Failed to list media assets.'));
      });
    } catch (err) {
      throw classifyStorageError(err);
    }
  }
}

export interface AutosaveOptions {
  debounceMs?: number;
  onSaved?: (project: ProjectDocument) => void;
  onError?: (error: StudioStorageError) => void;
}

/**
 * Debounced non-destructive project autosave foundation.
 * Guarantees original media assets are never overwritten and surfaces quota
 * or validation errors cleanly through onError.
 */
export function createProjectAutosaver(
  adapter: ProjectStorageAdapter,
  options: AutosaveOptions = {},
) {
  const debounceMs = options.debounceMs ?? 600;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pendingByProject = new Map<string, ProjectDocument>();
  let inFlight: Promise<ProjectDocument | null> | null = null;
  let lastSavedResult: ProjectDocument | null = null;
  const lastSavedStateByProject = new Map<
    string,
    { version: number; autosaveRevision: number }
  >();

  const isStaleComparedToSaved = (candidate: ProjectDocument): boolean => {
    const prev = lastSavedStateByProject.get(candidate.id);
    if (!prev) return false;
    if (candidate.version < prev.version) return true;
    const candidateRev = candidate.metadata.autosaveRevision ?? 0;
    if (candidateRev > 0 && candidateRev < prev.autosaveRevision) return true;
    return false;
  };

  const runLoop = async (): Promise<ProjectDocument | null> => {
    while (pendingByProject.size > 0) {
      const batch = Array.from(pendingByProject.entries());
      pendingByProject.clear();

      for (const [projectId, next] of batch) {
        if (isStaleComparedToSaved(next)) {
          continue;
        }
        const prev = lastSavedStateByProject.get(projectId);
        const baseRevision = Math.max(
          next.metadata.autosaveRevision ?? 0,
          prev?.autosaveRevision ?? 0,
        );
        const revision = baseRevision + 1;
        try {
          const saved = await adapter.saveProject({
            ...next,
            metadata: {
              ...next.metadata,
              autosaveRevision: revision,
            },
          });
          lastSavedStateByProject.set(saved.id, {
            version: saved.version,
            autosaveRevision: saved.metadata.autosaveRevision ?? revision,
          });
          lastSavedResult = saved;
          options.onSaved?.(saved);
        } catch (err) {
          const classified = classifyStorageError(err);
          lastSavedResult = null;
          options.onError?.(classified);
        }
      }
    }
    return lastSavedResult;
  };

  const flush = async (): Promise<ProjectDocument | null> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    if (inFlight !== null) {
      return inFlight;
    }

    if (pendingByProject.size === 0) {
      return null;
    }

    lastSavedResult = null;
    const promise = runLoop().finally(() => {
      if (inFlight === promise) {
        inFlight = null;
      }
    });
    inFlight = promise;
    return promise;
  };

  const schedule = (project: ProjectDocument) => {
    const existingPending = pendingByProject.get(project.id);
    if (isStaleComparedToSaved(project)) {
      return;
    }
    if (existingPending && project.version < existingPending.version) {
      return;
    }
    const existingRev = existingPending?.metadata.autosaveRevision ?? 0;
    const nextRev = project.metadata.autosaveRevision ?? 0;
    if (existingPending && nextRev > 0 && nextRev < existingRev) {
      return;
    }

    pendingByProject.set(project.id, structuredClone(project));
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, debounceMs);
  };

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingByProject.clear();
  };

  const hasPending = () =>
    pendingByProject.size > 0 || timer !== null || inFlight !== null;

  return { schedule, flush, cancel, hasPending };
}

export const defaultProjectStore = new IndexedDbProjectStorageAdapter();
