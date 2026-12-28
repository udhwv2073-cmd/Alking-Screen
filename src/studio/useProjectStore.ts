import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createProjectDocument } from './schema';
import {
  classifyStorageError,
  createProjectAutosaver,
  defaultProjectStore,
  type StudioStorageError,
} from './store';
import type { ProjectDocument } from './types';

/**
 * Foundational React hook for non-destructive studio project persistence and
 * debounced autosave backed by the singleton IndexedDB store.
 */
export function useProjectStore() {
  const [projects, setProjects] = useState<ProjectDocument[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<StudioStorageError | null>(null);

  const isMountedRef = useRef(true);
  const reloadSeqRef = useRef(0);

  const autosaver = useMemo(
    () =>
      createProjectAutosaver(defaultProjectStore, {
        debounceMs: 600,
        onSaved: (saved) => {
          if (!isMountedRef.current) return;
          setActiveProject((prev) => (prev && prev.id !== saved.id ? prev : saved));
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === saved.id);
            const next = exists
              ? prev.map((p) => (p.id === saved.id ? saved : p))
              : [saved, ...prev];
            return next.sort((a, b) => b.updatedAt - a.updatedAt);
          });
          setSaving(false);
          setError(null);
        },
        onError: (storageErr) => {
          if (!isMountedRef.current) return;
          setSaving(false);
          setError(storageErr);
        },
      }),
    [],
  );

  const reload = useCallback(async () => {
    const seq = (reloadSeqRef.current += 1);
    if (isMountedRef.current) {
      setLoading(true);
    }
    try {
      const list = await defaultProjectStore.listProjects();
      if (!isMountedRef.current || reloadSeqRef.current !== seq) return;
      setProjects(list);
      setError(null);
    } catch (err) {
      if (!isMountedRef.current || reloadSeqRef.current !== seq) return;
      setError(classifyStorageError(err));
    } finally {
      if (isMountedRef.current && reloadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void reload();
    return () => {
      isMountedRef.current = false;
      // Flush pending debounced edits safely on unmount instead of discarding them.
      void autosaver.flush();
    };
  }, [autosaver, reload]);

  const createProject = useCallback(
    async (name: string, language?: 'en' | 'de' | 'ar') => {
      if (isMountedRef.current) {
        setSaving(true);
        setError(null);
      }
      try {
        const id = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const created = createProjectDocument({ id, name, language });
        const saved = await defaultProjectStore.saveProject(created);
        if (isMountedRef.current) {
          setActiveProject(saved);
          setProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        }
        return saved;
      } catch (err) {
        if (isMountedRef.current) {
          setError(classifyStorageError(err));
        }
        return null;
      } finally {
        if (isMountedRef.current) {
          setSaving(false);
        }
      }
    },
    [],
  );

  const scheduleAutosave = useCallback(
    (next: ProjectDocument) => {
      if (isMountedRef.current) {
        setActiveProject(next);
        setSaving(true);
      }
      autosaver.schedule(next);
    },
    [autosaver],
  );

  const deleteProject = useCallback(
    async (id: string) => {
      try {
        await defaultProjectStore.deleteProject(id);
        if (!isMountedRef.current) return;
        setProjects((prev) => prev.filter((p) => p.id !== id));
        setActiveProject((prev) => (prev?.id === id ? null : prev));
        setError(null);
      } catch (err) {
        if (isMountedRef.current) {
          setError(classifyStorageError(err));
        }
      }
    },
    [],
  );

  return {
    projects,
    activeProject,
    setActiveProject,
    loading,
    saving,
    error,
    reload,
    createProject,
    scheduleAutosave,
    flushAutosave: autosaver.flush,
    deleteProject,
  };
}
