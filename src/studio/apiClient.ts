/**
 * Typed client for the Alking Studio Express backend (/api/*).
 * Contains zero API keys and communicates strictly with same-origin server routes.
 */

export interface ApiErrorBody {
  code: string;
  message: string;
}

export class StudioApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'StudioApiError';
    this.status = status;
    this.code = code;
  }
}

export type JobStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type JobType =
  | 'system.noop'
  | 'media.probe_check'
  | 'ai.capability_check'
  | 'ai.plan_validate';

export interface ClientJobRecord {
  id: string;
  type: JobType;
  status: JobStatus;
  progress: number;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  error: ApiErrorBody | null;
  result: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  attempts: number;
  maxRetries: number;
}

export interface HealthResponse {
  ok: true;
  service: string;
  phase: number;
  environment: string;
  timestamp: number;
  uptimeSeconds: number;
  jobs: {
    concurrency: number;
    activeCount: number;
    queuedCount: number;
    totalJobs: number;
    persistenceMode: string;
  };
}

export interface CapabilitiesResponse {
  ok: true;
  phase: number;
  environment: string;
  mediaProcessing: {
    ffmpegAvailable: boolean;
    ffprobeAvailable: boolean;
    ffmpegVersion: string | null;
    ffprobeVersion: string | null;
    arbitraryCommandsAllowed: boolean;
  };
  aiGateway: {
    providers: Array<{
      id: string;
      displayName: string;
      executionMode: 'local' | 'cloud' | 'hybrid';
      requiresCloudConsent: boolean;
      available: boolean;
      reason: string | null;
    }>;
    models: Array<{
      id: string;
      providerId: string;
      displayName: string;
      executionMode: 'local' | 'cloud' | 'hybrid';
      capabilities: readonly string[];
      supportedLanguages: readonly string[];
      requiresCloudConsent: boolean;
    }>;
    usage: {
      totalRequests: number;
      succeeded: number;
      failed: number;
      averageLatencyMs: number;
      totalEstimatedCostUsd: number | null;
    };
  };
  jobs: {
    allowedTypes: readonly JobType[];
    concurrency: number;
    activeCount: number;
    queuedCount: number;
    totalJobs: number;
    persistenceMode: string;
    durableDistributedQueue: boolean;
  };
  audioPolicy: {
    musicEnabled: false;
    songEnabled: false;
    beatDetectionEnabled: false;
    allowed: readonly string[];
    forbidden: readonly string[];
  };
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    throw new StudioApiError(
      0,
      'network_error',
      err instanceof Error ? err.message : 'Network request failed.',
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new StudioApiError(
      response.status,
      'invalid_response',
      `Server returned non-JSON response (HTTP ${response.status}).`,
    );
  }

  if (!response.ok) {
    const errObj =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      payload.error &&
      typeof payload.error === 'object'
        ? (payload.error as Partial<ApiErrorBody>)
        : {};
    throw new StudioApiError(
      response.status,
      typeof errObj.code === 'string' ? errObj.code : 'request_failed',
      typeof errObj.message === 'string'
        ? errObj.message
        : `Request failed (HTTP ${response.status}).`,
    );
  }

  return payload as T;
}

export function createStudioApiClient(baseUrl = '') {
  const prefix = baseUrl.replace(/\/+$/, '');

  return {
    getHealth(): Promise<HealthResponse> {
      return requestJson<HealthResponse>(`${prefix}/api/health`);
    },

    getCapabilities(): Promise<CapabilitiesResponse> {
      return requestJson<CapabilitiesResponse>(`${prefix}/api/capabilities`);
    },

    async listJobs(): Promise<ClientJobRecord[]> {
      const res = await requestJson<{ ok: true; jobs: ClientJobRecord[] }>(
        `${prefix}/api/jobs`,
      );
      return res.jobs;
    },

    async createJob(input: {
      type: JobType;
      payload?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
      maxRetries?: number;
    }): Promise<ClientJobRecord> {
      const res = await requestJson<{ ok: true; job: ClientJobRecord }>(
        `${prefix}/api/jobs`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
      return res.job;
    },

    async getJob(id: string): Promise<ClientJobRecord> {
      const res = await requestJson<{ ok: true; job: ClientJobRecord }>(
        `${prefix}/api/jobs/${encodeURIComponent(id)}`,
      );
      return res.job;
    },

    async cancelJob(id: string): Promise<ClientJobRecord> {
      const res = await requestJson<{ ok: true; job: ClientJobRecord }>(
        `${prefix}/api/jobs/${encodeURIComponent(id)}/cancel`,
        { method: 'POST' },
      );
      return res.job;
    },

    async retryJob(id: string): Promise<ClientJobRecord> {
      const res = await requestJson<{ ok: true; job: ClientJobRecord }>(
        `${prefix}/api/jobs/${encodeURIComponent(id)}/retry`,
        { method: 'POST' },
      );
      return res.job;
    },
  };
}

export const defaultStudioApiClient = createStudioApiClient();
