export type JobStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export const ALLOWED_JOB_TYPES = [
  'system.noop',
  'media.probe_check',
  'ai.capability_check',
  'ai.plan_validate',
] as const;

export type JobType = (typeof ALLOWED_JOB_TYPES)[number];

export interface JobErrorInfo {
  code: string;
  message: string;
}

export interface JobRecord {
  id: string;
  type: JobType;
  status: JobStatus;
  progress: number; // 0..100
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  error: JobErrorInfo | null;
  result: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  attempts: number;
  maxRetries: number;
}

export interface JobExecutionContext {
  signal: AbortSignal;
  tempDir: string;
  updateProgress: (percent: number) => void;
  metadata: Record<string, unknown>;
}

export type JobHandler = (
  payload: Record<string, unknown>,
  ctx: JobExecutionContext,
) => Promise<Record<string, unknown>>;
