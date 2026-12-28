import {
  StudioApiError,
  type ClientJobRecord,
  type JobType,
} from './apiClient.ts';

export const TERMINAL_JOB_STATUSES = new Set<ClientJobRecord['status']>([
  'succeeded',
  'failed',
  'cancelled',
]);

const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404]);

export interface JobPollingClient {
  getJob(id: string): Promise<ClientJobRecord>;
  createJob(input: {
    type: JobType;
    payload?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    maxRetries?: number;
  }): Promise<ClientJobRecord>;
  cancelJob(id: string): Promise<ClientJobRecord>;
  retryJob(id: string): Promise<ClientJobRecord>;
}

export interface JobPollingSnapshot {
  job: ClientJobRecord | null;
  loading: boolean;
  error: StudioApiError | null;
  activeJobId: string | null;
  polling: boolean;
  consecutiveErrors: number;
}

export interface JobPollingControllerOptions {
  pollIntervalMs?: number;
  maxConsecutiveErrors?: number;
  onUpdate?: (snapshot: JobPollingSnapshot) => void;
}

function toStudioApiError(err: unknown, fallbackMessage: string): StudioApiError {
  if (err instanceof StudioApiError) return err;
  return new StudioApiError(
    0,
    'unknown',
    err instanceof Error && err.message ? err.message : fallbackMessage,
  );
}

/**
 * Pure, testable polling controller for background jobs.
 * Ensures:
 * - startJob() and retry() start/restart polling immediately
 * - At most one active interval exists at any time
 * - Polling stops at terminal job states and on dispose()
 * - Transient poll errors keep polling up to maxConsecutiveErrors
 * - Stale in-flight poll responses cannot overwrite newer tracked jobs
 */
export function createJobPollingController(
  client: JobPollingClient,
  options: JobPollingControllerOptions = {},
) {
  let pollIntervalMs = Math.max(25, options.pollIntervalMs ?? 750);
  const maxConsecutiveErrors = Math.max(1, options.maxConsecutiveErrors ?? 5);

  let timer: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  let generation = 0;

  const state: JobPollingSnapshot = {
    job: null,
    loading: false,
    error: null,
    activeJobId: null,
    polling: false,
    consecutiveErrors: 0,
  };

  const emit = () => {
    if (disposed) return;
    options.onUpdate?.({ ...state });
  };

  const stopPolling = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    state.polling = false;
  };

  const ensurePolling = (jobId: string) => {
    if (disposed) return;
    stopPolling();
    state.activeJobId = jobId;
    state.polling = true;
    timer = setInterval(() => {
      if (disposed || !state.activeJobId) {
        stopPolling();
        return;
      }
      void refresh(state.activeJobId);
    }, pollIntervalMs);
  };

  const refresh = async (id?: string): Promise<ClientJobRecord | null> => {
    const targetId = id ?? state.activeJobId;
    if (!targetId || disposed) return null;

    const myGeneration = generation;
    try {
      const latest = await client.getJob(targetId);
      if (disposed || myGeneration !== generation || state.activeJobId !== targetId) {
        return null;
      }
      state.job = latest;
      state.error = null;
      state.consecutiveErrors = 0;
      if (TERMINAL_JOB_STATUSES.has(latest.status)) {
        stopPolling();
      }
      emit();
      return latest;
    } catch (err) {
      if (disposed || myGeneration !== generation || state.activeJobId !== targetId) {
        return null;
      }
      const apiErr = toStudioApiError(err, 'Unable to fetch job status.');
      state.error = apiErr;
      state.consecutiveErrors += 1;

      const isPermanent =
        NON_RETRYABLE_HTTP_STATUSES.has(apiErr.status) ||
        state.consecutiveErrors >= maxConsecutiveErrors;
      if (isPermanent) {
        stopPolling();
      }
      emit();
      return null;
    }
  };

  const trackJob = (jobId: string | null) => {
    if (disposed) return;
    generation += 1;
    stopPolling();
    state.consecutiveErrors = 0;

    if (!jobId) {
      state.activeJobId = null;
      state.job = null;
      state.error = null;
      state.loading = false;
      emit();
      return;
    }

    state.activeJobId = jobId;
    state.loading = true;
    state.error = null;
    ensurePolling(jobId);
    emit();

    const myGeneration = generation;
    void refresh(jobId).finally(() => {
      if (disposed || myGeneration !== generation) return;
      state.loading = false;
      emit();
    });
  };

  const startJob = async (input: {
    type: JobType;
    payload?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    maxRetries?: number;
  }): Promise<ClientJobRecord | null> => {
    if (disposed) return null;
    generation += 1;
    const myGeneration = generation;
    stopPolling();
    state.loading = true;
    state.error = null;
    state.consecutiveErrors = 0;
    emit();

    try {
      const created = await client.createJob(input);
      if (disposed || myGeneration !== generation) return null;
      state.job = created;
      state.activeJobId = created.id;
      state.error = null;
      if (!TERMINAL_JOB_STATUSES.has(created.status)) {
        ensurePolling(created.id);
      }
      return created;
    } catch (err) {
      if (disposed || myGeneration !== generation) return null;
      state.error = toStudioApiError(err, 'Unable to start job.');
      return null;
    } finally {
      if (!disposed && myGeneration === generation) {
        state.loading = false;
        emit();
      }
    }
  };

  const cancel = async (): Promise<ClientJobRecord | null> => {
    const targetId = state.job?.id ?? state.activeJobId;
    if (!targetId || disposed) return null;

    const myGeneration = generation;
    state.loading = true;
    emit();
    try {
      const updated = await client.cancelJob(targetId);
      if (disposed || myGeneration !== generation) return null;
      state.job = updated;
      state.error = null;
      stopPolling();
      return updated;
    } catch (err) {
      if (disposed || myGeneration !== generation) return null;
      state.error = toStudioApiError(err, 'Unable to cancel job.');
      return null;
    } finally {
      if (!disposed && myGeneration === generation) {
        state.loading = false;
        emit();
      }
    }
  };

  const retry = async (): Promise<ClientJobRecord | null> => {
    const targetId = state.job?.id ?? state.activeJobId;
    if (!targetId || disposed) return null;

    generation += 1;
    const myGeneration = generation;
    stopPolling();
    state.loading = true;
    state.error = null;
    state.consecutiveErrors = 0;
    emit();

    try {
      const updated = await client.retryJob(targetId);
      if (disposed || myGeneration !== generation) return null;
      state.job = updated;
      state.activeJobId = updated.id;
      state.error = null;
      if (!TERMINAL_JOB_STATUSES.has(updated.status)) {
        ensurePolling(updated.id);
      }
      return updated;
    } catch (err) {
      if (disposed || myGeneration !== generation) return null;
      state.error = toStudioApiError(err, 'Unable to retry job.');
      return null;
    } finally {
      if (!disposed && myGeneration === generation) {
        state.loading = false;
        emit();
      }
    }
  };

  const setPollIntervalMs = (nextIntervalMs: number) => {
    const clamped = Math.max(25, nextIntervalMs);
    if (clamped === pollIntervalMs) return;
    pollIntervalMs = clamped;
    if (state.polling && state.activeJobId && !disposed) {
      ensurePolling(state.activeJobId);
      emit();
    }
  };

  const dispose = () => {
    disposed = true;
    generation += 1;
    stopPolling();
  };

  const getSnapshot = (): JobPollingSnapshot => ({ ...state });

  return {
    trackJob,
    refresh,
    startJob,
    cancel,
    retry,
    stopPolling,
    setPollIntervalMs,
    getSnapshot,
    dispose,
  };
}
