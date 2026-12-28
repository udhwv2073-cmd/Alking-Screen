import express, { type NextFunction, type Request, type Response } from 'express';
import { AUDIO_POLICY_SUMMARY, findMusicPolicyViolation } from '../src/policy/audioPolicy.ts';
import { validateEditingPlan } from '../src/studio/schema.ts';
import { createDefaultAiGateway, type AiModelGateway } from './ai/gateway.ts';
import type { ServerConfig } from './config.ts';
import { BackgroundJobQueue } from './jobs/queue.ts';
import { ALLOWED_JOB_TYPES } from './jobs/types.ts';
import { detectFfmpegCapabilities } from './media/ffmpegService.ts';
import { sanitizePublicError, SecureTempManager, SecurityValidationError } from './security/paths.ts';

export interface ApiAppDependencies {
  config: ServerConfig;
  gateway?: AiModelGateway;
  jobQueue?: BackgroundJobQueue;
  tempManager?: SecureTempManager;
}

function sendError(res: Response, statusCode: number, code: string, message: string): void {
  res.status(statusCode).json({
    ok: false,
    error: { code, message },
  });
}

export function createDefaultJobQueue(
  config: ServerConfig,
  tempManager: SecureTempManager,
  gateway: AiModelGateway,
): BackgroundJobQueue {
  const queue = new BackgroundJobQueue({
    concurrency: config.jobConcurrency,
    jobTimeoutMs: config.jobTimeoutMs,
    tempManager,
    persistenceFilePath:
      config.nodeEnv === 'test' ? undefined : config.jobsSnapshotPath,
  });

  queue.registerHandler('system.noop', async (payload, ctx) => {
    ctx.updateProgress(50);
    if (ctx.signal.aborted) {
      const err = new Error('Cancelled');
      err.name = 'AbortError';
      throw err;
    }
    return {
      echoedKeys: Object.keys(payload),
      note: 'Foundation job handler completed cleanly.',
    };
  });

  queue.registerHandler('media.probe_check', async (_payload, ctx) => {
    ctx.updateProgress(40);
    const caps = await detectFfmpegCapabilities();
    return {
      ffmpegAvailable: caps.ffmpegAvailable,
      ffprobeAvailable: caps.ffprobeAvailable,
      ffmpegVersion: caps.ffmpegVersion,
      ffprobeVersion: caps.ffprobeVersion,
    };
  });

  queue.registerHandler('ai.capability_check', async (payload, ctx) => {
    ctx.updateProgress(35);
    const capability =
      typeof payload.capability === 'string' ? payload.capability : 'scene_detection';
    const cloudApproved = payload.cloudProcessingApproved === true;
    const response = await gateway.execute({
      capability,
      input: {},
      consent: { cloudProcessingApproved: cloudApproved },
      signal: ctx.signal,
    });
    return {
      providerId: response.providerId,
      modelId: response.modelId,
      executionMode: response.executionMode,
      latencyMs: response.latencyMs,
      output: response.output,
    };
  });

  queue.registerHandler('ai.plan_validate', async (payload, ctx) => {
    ctx.updateProgress(50);
    const result = validateEditingPlan(payload.plan);
    if (!result.ok) {
      return {
        valid: false,
        issues: result.issues,
      };
    }
    return {
      valid: true,
      planId: result.value.id,
      operationCount: result.value.operations.length,
    };
  });

  return queue;
}

export function createApiApp(deps: ApiAppDependencies) {
  const { config } = deps;
  const tempManager = deps.tempManager ?? new SecureTempManager(config.tempRootDir);
  const gateway = deps.gateway ?? createDefaultAiGateway();
  const jobQueue =
    deps.jobQueue ?? createDefaultJobQueue(config, tempManager, gateway);

  // Local companion / preview API: single-user unauthenticated scope.
  // Production LAN or public exposure requires session/token auth, CORS origin
  // allowlisting, and per-IP rate limiting on POST /api/jobs endpoints.
  const app = express();
  app.disable('x-powered-by');

  // Basic hardening headers safe for embedded preview iframes.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: config.bodyLimit }));

  // Malformed JSON / oversized payload guard.
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err) {
      const type = String((err as { type: unknown }).type);
      if (type === 'entity.too.large') {
        sendError(res, 413, 'payload_too_large', `Request body exceeds ${config.bodyLimit} limit.`);
        return;
      }
      if (type === 'entity.parse.failed') {
        sendError(res, 400, 'invalid_json', 'Malformed JSON request body.');
        return;
      }
    }
    next(err);
  });

  // Enforce strict no-music policy across any API mutation body.
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      const violation = findMusicPolicyViolation(req.body, 'body');
      if (violation) {
        sendError(
          res,
          400,
          'audio_policy_violation',
          'Music, song, and beat-sync capabilities are not permitted.',
        );
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'alking-studio-api',
      phase: 1,
      environment: config.nodeEnv,
      timestamp: Date.now(),
      uptimeSeconds: Math.round(process.uptime()),
      jobs: jobQueue.getStats(),
    });
  });

  app.get('/api/capabilities', async (_req, res, next) => {
    try {
      const [ffmpeg, aiStatus] = await Promise.all([
        detectFfmpegCapabilities(),
        gateway.getStatus(),
      ]);

      res.json({
        ok: true,
        phase: 1,
        environment: config.nodeEnv,
        mediaProcessing: {
          ffmpegAvailable: ffmpeg.ffmpegAvailable,
          ffprobeAvailable: ffmpeg.ffprobeAvailable,
          ffmpegVersion: ffmpeg.ffmpegVersion,
          ffprobeVersion: ffmpeg.ffprobeVersion,
          arbitraryCommandsAllowed: false,
        },
        aiGateway: aiStatus,
        jobs: {
          allowedTypes: ALLOWED_JOB_TYPES,
          ...jobQueue.getStats(),
          durableDistributedQueue: false,
        },
        audioPolicy: AUDIO_POLICY_SUMMARY,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/jobs', (_req, res) => {
    res.json({
      ok: true,
      jobs: jobQueue.listJobs(),
      stats: jobQueue.getStats(),
    });
  });

  app.post('/api/jobs', (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new SecurityValidationError('invalid_body', 'Request body must be a JSON object.');
      }
      const job = jobQueue.createJob({
        type: (req.body as Record<string, unknown>).type,
        payload: (req.body as Record<string, unknown>).payload,
        metadata: (req.body as Record<string, unknown>).metadata,
        maxRetries: (req.body as Record<string, unknown>).maxRetries,
      });
      res.status(201).json({ ok: true, job });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/jobs/:id', (req, res, next) => {
    try {
      const job = jobQueue.getJob(req.params.id);
      if (!job) {
        sendError(res, 404, 'job_not_found', 'Job not found.');
        return;
      }
      res.json({ ok: true, job });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/jobs/:id/cancel', (req, res, next) => {
    try {
      const job = jobQueue.cancelJob(req.params.id);
      if (!job) {
        sendError(res, 404, 'job_not_found', 'Job not found.');
        return;
      }
      res.json({ ok: true, job });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/jobs/:id/retry', (req, res, next) => {
    try {
      const job = jobQueue.retryJob(req.params.id);
      if (!job) {
        sendError(res, 404, 'job_not_found', 'Job not found.');
        return;
      }
      res.json({ ok: true, job });
    } catch (err) {
      next(err);
    }
  });

  // Unknown API routes return clean JSON 404 (never fall through to SPA HTML).
  app.use('/api', (_req, res) => {
    sendError(res, 404, 'endpoint_not_found', 'API endpoint not found.');
  });

  // Consistent sanitized error handler.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const safe = sanitizePublicError(err);
    sendError(res, safe.statusCode, safe.code, safe.message);
  });

  return { app, gateway, jobQueue, tempManager };
}
