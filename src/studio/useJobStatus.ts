import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultStudioApiClient,
  type ClientJobRecord,
  type JobType,
  type StudioApiError,
} from './apiClient';
import { createJobPollingController } from './jobPolling';

export interface UseJobStatusOptions {
  pollIntervalMs?: number;
  maxConsecutiveErrors?: number;
}

/**
 * Reusable React hook for tracking, cancelling, and retrying background jobs
 * via the typed studio API client.
 */
export function useJobStatus(
  jobId: string | null,
  options: UseJobStatusOptions = {},
) {
  const pollIntervalMs = options.pollIntervalMs ?? 750;
  const maxConsecutiveErrors = options.maxConsecutiveErrors ?? 5;
  const [job, setJob] = useState<ClientJobRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<StudioApiError | null>(null);

  const controllerRef = useRef<ReturnType<typeof createJobPollingController> | null>(null);

  useEffect(() => {
    const controller = createJobPollingController(defaultStudioApiClient, {
      pollIntervalMs,
      maxConsecutiveErrors,
      onUpdate: (snapshot) => {
        setJob(snapshot.job);
        setLoading(snapshot.loading);
        setError(snapshot.error);
      },
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [maxConsecutiveErrors, pollIntervalMs]);

  useEffect(() => {
    controllerRef.current?.trackJob(jobId);
  }, [jobId, maxConsecutiveErrors, pollIntervalMs]);

  const startJob = useCallback(
    async (input: {
      type: JobType;
      payload?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
      maxRetries?: number;
    }) => controllerRef.current?.startJob(input) ?? null,
    [],
  );

  const refresh = useCallback(
    () => controllerRef.current?.refresh(jobId ?? undefined) ?? Promise.resolve(null),
    [jobId],
  );

  const cancel = useCallback(
    () => controllerRef.current?.cancel() ?? Promise.resolve(null),
    [],
  );

  const retry = useCallback(
    () => controllerRef.current?.retry() ?? Promise.resolve(null),
    [],
  );

  return {
    job,
    loading,
    error,
    startJob,
    refresh,
    cancel,
    retry,
  };
}
