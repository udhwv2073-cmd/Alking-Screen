import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findMusicPolicyViolation } from '../../src/policy/audioPolicy.ts';
import {
  assertSafeId,
  sanitizePublicError,
  SecureTempManager,
  SecurityValidationError,
} from '../security/paths.ts';
import {
  ALLOWED_JOB_TYPES,
  type JobHandler,
  type JobRecord,
  type JobType,
} from './types.ts';

interface InternalJobEntry {
  record: JobRecord;
  payload: Record<string, unknown>;
  controller: AbortController | null;
  activeRunToken: symbol | null;
}

export interface JobQueueOptions {
  concurrency?: number;
  jobTimeoutMs?: number;
  maxRetainedJobs?: number;
  persistDebounceMs?: number;
  tempManager: SecureTempManager;
  persistenceFilePath?: string;
}

const ALLOWED_JOB_TYPE_SET = new Set<string>(ALLOWED_JOB_TYPES);

/**
 * Single-process background job queue with per-job active execution locking,
 * bounded terminal job retention, debounced async snapshot persistence, and
 * clean shutdown support.
 *
 * RETRY POLICY:
 * - `maxRetries` (clamped 0..3) is the maximum number of ADDITIONAL automatic
 *   execution attempts after the initial attempt (total automatic attempts =
 *   `1 + maxRetries`).
 * - `attempts` accurately counts execution attempts started so far.
 * - Failed jobs (handler error or timeout) automatically re-queue ONLY while
 *   `attempts <= maxRetries` and the server is not shutting down.
 * - Cancelled jobs NEVER retry automatically.
 * - Retries (automatic or manual) NEVER overlap with a prior execution of the
 *   same job ID because `activeJobIds` holds the lock until `finally` unwinds.
 *
 * NOTE: This is NOT a distributed multi-worker production queue (e.g., Redis/BullMQ
 * or Cloud Tasks). On restart, jobs that were mid-flight (`running` / `queued`)
 * are marked `failed` with code `interrupted_by_restart`.
 */
export class BackgroundJobQueue {
  private readonly jobs = new Map<string, InternalJobEntry>();
  private readonly queue: string[] = [];
  private readonly activeJobIds = new Set<string>();
  private readonly activeRunPromises = new Set<Promise<void>>();
  private readonly handlers = new Map<JobType, JobHandler>();
  private readonly concurrency: number;
  private readonly jobTimeoutMs: number;
  private readonly maxRetainedJobs: number;
  private readonly persistDebounceMs: number;
  private readonly tempManager: Pick<SecureTempManager, 'createSessionDir'>;
  private readonly persistenceFilePath?: string;
  private activeCount = 0;
  private shuttingDown = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private persistInFlight: Promise<void> | null = null;
  private persistDirty = false;

  constructor(options: JobQueueOptions) {
    this.concurrency = Math.max(1, options.concurrency ?? 2);
    this.jobTimeoutMs = Math.max(500, options.jobTimeoutMs ?? 30_000);
    this.maxRetainedJobs = Math.max(10, options.maxRetainedJobs ?? 500);
    this.persistDebounceMs = Math.max(0, options.persistDebounceMs ?? 50);
    this.tempManager = options.tempManager;
    this.persistenceFilePath = options.persistenceFilePath
      ? path.resolve(options.persistenceFilePath)
      : undefined;

    this.restoreSnapshot();
  }

  registerHandler(type: JobType, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  createJob(input: {
    type: unknown;
    payload?: unknown;
    metadata?: unknown;
    maxRetries?: unknown;
  }): JobRecord {
    if (this.shuttingDown) {
      throw new SecurityValidationError(
        'queue_shutting_down',
        'Server is shutting down and cannot accept new jobs.',
        503,
      );
    }

    if (typeof input.type !== 'string' || !ALLOWED_JOB_TYPE_SET.has(input.type)) {
      throw new SecurityValidationError(
        'invalid_job_type',
        `Unsupported job type. Allowed types: ${ALLOWED_JOB_TYPES.join(', ')}.`,
      );
    }

    const payload =
      input.payload === undefined
        ? {}
        : input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)
          ? (input.payload as Record<string, unknown>)
          : (() => {
              throw new SecurityValidationError('invalid_payload', 'Job payload must be an object.');
            })();

    const metadata =
      input.metadata === undefined
        ? {}
        : input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
          ? (input.metadata as Record<string, unknown>)
          : (() => {
              throw new SecurityValidationError('invalid_metadata', 'Job metadata must be an object.');
            })();

    const violation =
      findMusicPolicyViolation(payload, 'payload') ??
      findMusicPolicyViolation(metadata, 'metadata');
    if (violation) {
      const err = new Error(violation);
      err.name = 'AudioPolicyViolationError';
      throw err;
    }

    const rawRetries =
      typeof input.maxRetries === 'number' && Number.isInteger(input.maxRetries)
        ? input.maxRetries
        : 0;
    const maxRetries = Math.min(Math.max(0, rawRetries), 3);

    const id = `job-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const record: JobRecord = {
      id,
      type: input.type as JobType,
      status: 'queued',
      progress: 0,
      createdAt: Date.now(),
      startedAt: null,
      completedAt: null,
      error: null,
      result: null,
      metadata: structuredClone(metadata),
      attempts: 0,
      maxRetries,
    };

    this.jobs.set(id, {
      record,
      payload: structuredClone(payload),
      controller: null,
      activeRunToken: null,
    });
    this.pruneTerminalJobs();
    this.queue.push(id);
    this.schedulePersist();
    queueMicrotask(() => this.pump());
    return structuredClone(record);
  }

  getJob(id: string): JobRecord | null {
    const safeId = assertSafeId(id, 'jobId');
    const entry = this.jobs.get(safeId);
    return entry ? structuredClone(entry.record) : null;
  }

  listJobs(): JobRecord[] {
    return Array.from(this.jobs.values())
      .map((entry) => structuredClone(entry.record))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  cancelJob(id: string): JobRecord | null {
    const safeId = assertSafeId(id, 'jobId');
    const entry = this.jobs.get(safeId);
    if (!entry) return null;

    if (
      entry.record.status === 'succeeded' ||
      entry.record.status === 'failed' ||
      entry.record.status === 'cancelled'
    ) {
      return structuredClone(entry.record);
    }

    if (entry.record.status === 'queued') {
      const idx = this.queue.indexOf(safeId);
      if (idx !== -1) this.queue.splice(idx, 1);
      entry.record.status = 'cancelled';
      entry.record.completedAt = Date.now();
      entry.record.error = { code: 'cancelled', message: 'Job was cancelled before execution.' };
      this.pruneTerminalJobs();
      this.schedulePersist();
      return structuredClone(entry.record);
    }

    entry.record.status = 'cancelled';
    entry.record.completedAt = Date.now();
    entry.record.error = { code: 'cancelled', message: 'Job was cancelled while running.' };
    entry.activeRunToken = null;
    entry.controller?.abort();
    this.schedulePersist();
    return structuredClone(entry.record);
  }

  retryJob(id: string): JobRecord | null {
    const safeId = assertSafeId(id, 'jobId');
    const entry = this.jobs.get(safeId);
    if (!entry) return null;

    if (this.shuttingDown) {
      throw new SecurityValidationError(
        'queue_shutting_down',
        'Server is shutting down and cannot retry jobs.',
        503,
      );
    }

    if (entry.record.status !== 'failed' && entry.record.status !== 'cancelled') {
      throw new SecurityValidationError(
        'job_not_retryable',
        `Only failed or cancelled jobs can be retried (current status: ${entry.record.status}).`,
        409,
      );
    }

    entry.record.status = 'queued';
    entry.record.progress = 0;
    entry.record.startedAt = null;
    entry.record.completedAt = null;
    entry.record.error = null;
    entry.record.result = null;
    entry.controller = null;
    entry.activeRunToken = null;

    if (!this.queue.includes(safeId)) {
      this.queue.push(safeId);
    }
    this.schedulePersist();
    // If previous run for this jobId is still unwinding, pump() defers it until exit.
    queueMicrotask(() => this.pump());
    return structuredClone(entry.record);
  }

  getStats() {
    return {
      concurrency: this.concurrency,
      activeCount: this.activeCount,
      queuedCount: this.queue.length,
      totalJobs: this.jobs.size,
      maxRetainedJobs: this.maxRetainedJobs,
      persistenceMode: this.persistenceFilePath ? 'local_json_snapshot' : 'in_memory_only',
    };
  }

  async shutdown(gracePeriodMs = 2000): Promise<void> {
    this.shuttingDown = true;

    // Cancel any queued jobs cleanly before stopping.
    while (this.queue.length > 0) {
      const queuedId = this.queue.shift();
      if (!queuedId) continue;
      const entry = this.jobs.get(queuedId);
      if (entry && entry.record.status === 'queued') {
        entry.record.status = 'failed';
        entry.record.completedAt = Date.now();
        entry.record.error = {
          code: 'interrupted_by_restart',
          message: 'Server shut down before this job started.',
        };
      }
    }

    // Abort all active jobs and wait up to gracePeriodMs for cleanup.
    for (const activeId of this.activeJobIds) {
      const entry = this.jobs.get(activeId);
      if (entry) {
        entry.activeRunToken = null;
        entry.record.status = 'failed';
        entry.record.completedAt = Date.now();
        entry.record.error = {
          code: 'interrupted_by_restart',
          message: 'Server shut down before this job completed.',
        };
        entry.controller?.abort();
      }
    }

    if (this.activeRunPromises.size > 0) {
      await Promise.race([
        Promise.allSettled(Array.from(this.activeRunPromises)),
        new Promise((resolve) => setTimeout(resolve, gracePeriodMs)),
      ]);
    }

    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.persistSnapshotSync();
  }

  private pump(): void {
    if (this.shuttingDown) return;

    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      // Per-job lock: skip any job ID whose previous execution is still unwinding.
      const nextIdx = this.queue.findIndex((id) => !this.activeJobIds.has(id));
      if (nextIdx === -1) break;

      const [nextId] = this.queue.splice(nextIdx, 1);
      const entry = this.jobs.get(nextId);
      if (!entry || entry.record.status !== 'queued') continue;

      const runPromise = this.runEntry(entry).catch(() => {
        // Defensive guard so runEntry can never emit an unhandled rejection.
      });
      this.activeRunPromises.add(runPromise);
      void runPromise.finally(() => {
        this.activeRunPromises.delete(runPromise);
      });
    }
  }

  private async safeCleanup(
    tempHandle: { cleanup: () => Promise<void> } | null,
  ): Promise<void> {
    if (!tempHandle) return;
    try {
      await tempHandle.cleanup();
    } catch {
      // Cleanup failures must never corrupt job terminal state or leak execution locks.
    }
  }

  private handleFailureOrAutoRetry(
    entry: InternalJobEntry,
    errorInfo: { code: string; message: string },
  ): void {
    // Only auto-retry when not shutting down, not cancelled, and retries remain.
    if (
      !this.shuttingDown &&
      entry.record.status !== 'cancelled' &&
      entry.record.attempts <= entry.record.maxRetries
    ) {
      entry.record.status = 'queued';
      entry.record.progress = 0;
      entry.record.startedAt = null;
      entry.record.completedAt = null;
      entry.record.error = null;
      entry.record.result = null;
      if (!this.queue.includes(entry.record.id)) {
        this.queue.push(entry.record.id);
      }
      return;
    }

    entry.record.status = 'failed';
    entry.record.completedAt = Date.now();
    entry.record.error = errorInfo;
  }

  private async runEntry(entry: InternalJobEntry): Promise<void> {
    const handler = this.handlers.get(entry.record.type);
    if (!handler) {
      entry.record.status = 'failed';
      entry.record.completedAt = Date.now();
      entry.record.error = {
        code: 'missing_handler',
        message: `No handler registered for job type "${entry.record.type}".`,
      };
      this.pruneTerminalJobs();
      this.schedulePersist();
      return;
    }

    this.activeCount += 1;
    this.activeJobIds.add(entry.record.id);
    let slotReleased = false;
    const runToken = Symbol('job-run');
    const controller = new AbortController();
    entry.activeRunToken = runToken;
    entry.controller = controller;
    entry.record.status = 'running';
    entry.record.startedAt = Date.now();
    entry.record.attempts += 1;
    entry.record.progress = 5;
    this.schedulePersist();

    let tempHandle: { dirPath: string; cleanup: () => Promise<void> } | null = null;
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    try {
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.jobTimeoutMs);

      // Inside protected try/finally so createSessionDir failures transition safely
      // and never leak activeCount or activeJobIds.
      tempHandle = this.tempManager.createSessionDir(entry.record.type.replace('.', '_'));

      const result = await handler(entry.payload, {
        signal: controller.signal,
        tempDir: tempHandle.dirPath,
        metadata: entry.record.metadata,
        updateProgress: (percent: number) => {
          if (entry.activeRunToken !== runToken || entry.record.status !== 'running') return;
          const clamped = Math.max(0, Math.min(99, Math.round(percent)));
          entry.record.progress = clamped;
          this.schedulePersist();
        },
      });

      await this.safeCleanup(tempHandle);
      tempHandle = null;

      // A handler that ignores the abort signal can still resolve after the deadline.
      if (timedOut) throw new Error('Handler resolved after its timeout.');
      if (entry.activeRunToken !== runToken || controller.signal.aborted) {
        return;
      }

      entry.record.status = 'succeeded';
      entry.record.progress = 100;
      entry.record.result = result;
      entry.record.error = null;
      entry.record.completedAt = Date.now();
    } catch (err) {
      await this.safeCleanup(tempHandle);
      tempHandle = null;

      if (entry.activeRunToken !== runToken) {
        return;
      }
      if (timedOut) {
        this.handleFailureOrAutoRetry(entry, {
          code: 'job_timeout',
          message: `Job exceeded timeout limit of ${this.jobTimeoutMs}ms.`,
        });
      } else if (!controller.signal.aborted) {
        const sanitized = sanitizePublicError(err);
        this.handleFailureOrAutoRetry(entry, {
          code: sanitized.code,
          message: sanitized.message,
        });
      }
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      await this.safeCleanup(tempHandle);
      tempHandle = null;
      if (entry.activeRunToken === runToken) {
        entry.activeRunToken = null;
        entry.controller = null;
      }
      if (!slotReleased) {
        slotReleased = true;
        this.activeJobIds.delete(entry.record.id);
        this.activeCount = Math.max(0, this.activeCount - 1);
      }
      this.pruneTerminalJobs();
      this.schedulePersist();
      this.pump();
    }
  }

  private pruneTerminalJobs(): void {
    if (this.jobs.size <= this.maxRetainedJobs) return;
    const terminal = Array.from(this.jobs.values())
      .filter(
        (entry) =>
          entry.record.status === 'succeeded' ||
          entry.record.status === 'failed' ||
          entry.record.status === 'cancelled',
      )
      .sort((a, b) => (a.record.completedAt ?? a.record.createdAt) - (b.record.completedAt ?? b.record.createdAt));

    let excess = this.jobs.size - this.maxRetainedJobs;
    for (const entry of terminal) {
      if (excess <= 0) break;
      if (this.activeJobIds.has(entry.record.id)) continue;
      this.jobs.delete(entry.record.id);
      excess -= 1;
    }
  }

  private schedulePersist(): void {
    if (!this.persistenceFilePath) return;
    this.persistDirty = true;
    if (this.persistTimer !== null) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushPersistAsync();
    }, this.persistDebounceMs);
  }

  private async flushPersistAsync(): Promise<void> {
    if (!this.persistenceFilePath || !this.persistDirty) return;
    if (this.persistInFlight) return;
    this.persistDirty = false;

    const targetPath = this.persistenceFilePath;
    const serialized = JSON.stringify(
      Array.from(this.jobs.values()).map((entry) => ({
        record: entry.record,
        payload: entry.payload,
      })),
      null,
      2,
    );

    this.persistInFlight = (async () => {
      try {
        const dir = path.dirname(targetPath);
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
        const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
        await fs.promises.writeFile(tmpPath, serialized, {
          encoding: 'utf8',
          mode: 0o600,
        });
        await fs.promises.rename(tmpPath, targetPath);
      } catch {
        // Best-effort persistence for single-node Phase 1 queue.
      } finally {
        this.persistInFlight = null;
        if (this.persistDirty && !this.shuttingDown) {
          this.schedulePersist();
        }
      }
    })();

    await this.persistInFlight;
  }

  private persistSnapshotSync(): void {
    if (!this.persistenceFilePath) return;
    try {
      const dir = path.dirname(this.persistenceFilePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const serializable = Array.from(this.jobs.values()).map((entry) => ({
        record: entry.record,
        payload: entry.payload,
      }));
      const tmpPath = `${this.persistenceFilePath}.${process.pid}.sync.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(serializable, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmpPath, this.persistenceFilePath);
      this.persistDirty = false;
    } catch {
      // Best-effort sync snapshot on shutdown.
    }
  }

  private sanitizeRestoredEntry(item: unknown): InternalJobEntry | null {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const rawItem = item as Record<string, unknown>;
    const rawRec = rawItem.record;
    if (!rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) return null;
    const rec = rawRec as Record<string, unknown>;

    let safeId: string;
    try {
      safeId = assertSafeId(rec.id, 'jobId');
    } catch {
      return null;
    }

    if (typeof rec.type !== 'string' || !ALLOWED_JOB_TYPE_SET.has(rec.type)) {
      return null;
    }

    const validStatuses = new Set(['queued', 'running', 'succeeded', 'failed', 'cancelled']);
    if (typeof rec.status !== 'string' || !validStatuses.has(rec.status)) {
      return null;
    }

    if (
      typeof rec.progress !== 'number' ||
      !Number.isFinite(rec.progress) ||
      rec.progress < 0 ||
      rec.progress > 100
    ) {
      return null;
    }

    if (typeof rec.createdAt !== 'number' || !Number.isFinite(rec.createdAt) || rec.createdAt < 0) {
      return null;
    }

    if (
      rec.startedAt !== null &&
      rec.startedAt !== undefined &&
      (typeof rec.startedAt !== 'number' || !Number.isFinite(rec.startedAt) || rec.startedAt < 0)
    ) {
      return null;
    }

    if (
      rec.completedAt !== null &&
      rec.completedAt !== undefined &&
      (typeof rec.completedAt !== 'number' ||
        !Number.isFinite(rec.completedAt) ||
        rec.completedAt < 0)
    ) {
      return null;
    }

    if (
      typeof rec.attempts !== 'number' ||
      !Number.isInteger(rec.attempts) ||
      rec.attempts < 0
    ) {
      return null;
    }

    if (
      typeof rec.maxRetries !== 'number' ||
      !Number.isInteger(rec.maxRetries) ||
      rec.maxRetries < 0 ||
      rec.maxRetries > 3
    ) {
      return null;
    }

    const rawMetadata = rec.metadata;
    if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
      return null;
    }

    const rawPayload =
      rawItem.payload === undefined ? {} : rawItem.payload;
    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
      return null;
    }

    const rawError = rec.error;
    let cleanError: JobRecord['error'] = null;
    if (rawError !== null && rawError !== undefined) {
      if (typeof rawError !== 'object' || Array.isArray(rawError)) return null;
      const errObj = rawError as Record<string, unknown>;
      if (typeof errObj.code !== 'string' || typeof errObj.message !== 'string') return null;
      cleanError = { code: errObj.code, message: errObj.message };
    }

    const rawResult = rec.result;
    let cleanResult: JobRecord['result'] = null;
    if (rawResult !== null && rawResult !== undefined) {
      if (typeof rawResult !== 'object' || Array.isArray(rawResult)) return null;
      cleanResult = structuredClone(rawResult as Record<string, unknown>);
    }

    const cleanMetadata = structuredClone(rawMetadata as Record<string, unknown>);
    const cleanPayload = structuredClone(rawPayload as Record<string, unknown>);
    if (
      findMusicPolicyViolation(cleanPayload, 'payload') ||
      findMusicPolicyViolation(cleanMetadata, 'metadata')
    ) {
      return null;
    }

    let status = rec.status as JobRecord['status'];
    let completedAt = (rec.completedAt ?? null) as number | null;
    if (status === 'running' || status === 'queued') {
      status = 'failed';
      completedAt = Date.now();
      cleanError = {
        code: 'interrupted_by_restart',
        message: 'Server restarted before this job completed. Retry the job to run it again.',
      };
    }

    return {
      record: {
        id: safeId,
        type: rec.type as JobType,
        status,
        progress: rec.progress,
        createdAt: rec.createdAt,
        startedAt: (rec.startedAt ?? null) as number | null,
        completedAt,
        error: cleanError,
        result: cleanResult,
        metadata: cleanMetadata,
        attempts: rec.attempts,
        maxRetries: rec.maxRetries,
      },
      payload: cleanPayload,
      controller: null,
      activeRunToken: null,
    };
  }

  private restoreSnapshot(): void {
    if (!this.persistenceFilePath || !fs.existsSync(this.persistenceFilePath)) return;
    try {
      const raw = fs.readFileSync(this.persistenceFilePath, 'utf8');
      const items = JSON.parse(raw) as unknown;
      if (!Array.isArray(items)) return;

      for (const item of items) {
        const entry = this.sanitizeRestoredEntry(item);
        if (!entry) continue;
        if (this.jobs.has(entry.record.id)) continue;
        this.jobs.set(entry.record.id, entry);
      }
      this.pruneTerminalJobs();
    } catch {
      // Ignore corrupt snapshot safely rather than crashing startup.
    }
  }
}
