import crypto from 'node:crypto';
import { assertNoMusicPolicy, findMusicPolicyViolation } from '../../src/policy/audioPolicy.ts';
import { assertCloudConsent, ConsentRequiredError } from './consent.ts';
import { GeminiServerProvider } from './providers/geminiProvider.ts';
import { LocalFfmpegProvider } from './providers/localFfmpegProvider.ts';
import { AiModelRegistry, DEFAULT_MODEL_REGISTRY } from './registry.ts';
import {
  DEFAULT_AI_POLICY_INSTRUCTION,
  type AiGatewayRequest,
  type AiGatewayResponse,
  type AiTaskCapability,
  type ModelCapabilityEntry,
} from './types.ts';
import { AiUsageLedger, estimateCostUsd } from './usage.ts';

export class AiGatewayError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 502) {
    super(message);
    this.name = 'AiGatewayError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface AiGatewayOptions {
  registry?: AiModelRegistry;
  usageLedger?: AiUsageLedger;
  defaultTimeoutMs?: number;
  defaultMaxRetries?: number;
}

const VALID_CAPABILITIES = new Set<string>([
  'scene_detection',
  'silence_detection',
  'voice_enhancement',
  'noise_reduction',
  'media_probe',
  'transcription',
  'subtitle_translation',
  'text_to_speech',
  'video_understanding',
  'editing_plan',
  'script_generation',
  'thumbnail_suggestion',
]);

async function executeWithTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      const abortErr = new Error('Operation cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fn(controller.signal);
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Provider timed out after ${timeoutMs}ms.`);
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export class AiModelGateway {
  readonly registry: AiModelRegistry;
  readonly usageLedger: AiUsageLedger;
  private readonly defaultTimeoutMs: number;
  private readonly defaultMaxRetries: number;

  constructor(options: AiGatewayOptions = {}) {
    this.registry = options.registry ?? new AiModelRegistry();
    this.usageLedger = options.usageLedger ?? new AiUsageLedger();
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 15_000;
    this.defaultMaxRetries = options.defaultMaxRetries ?? 1;
  }

  async getStatus() {
    const providers = await Promise.all(
      this.registry.listProviders().map(async (provider) => {
        const availability = await provider.isAvailable();
        return {
          id: provider.id,
          displayName: provider.displayName,
          executionMode: provider.executionMode,
          requiresCloudConsent: provider.requiresCloudConsent,
          available: availability.available,
          reason: availability.reason ?? null,
        };
      }),
    );

    return {
      providers,
      models: this.registry.listModels(),
      usage: this.usageLedger.getSummary(),
    };
  }

  async execute(request: AiGatewayRequest): Promise<AiGatewayResponse> {
    const requestId = `ai-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const startMs = Date.now();

    // 1. Strict no-music policy check before routing anywhere.
    assertNoMusicPolicy(String(request.capability), 'capability');
    const payloadViolation = findMusicPolicyViolation(request.input, 'input');
    if (payloadViolation) {
      assertNoMusicPolicy('music_generation', payloadViolation);
    }

    if (!VALID_CAPABILITIES.has(String(request.capability))) {
      throw new AiGatewayError(
        'unsupported_capability',
        `Unsupported AI capability "${String(request.capability)}".`,
        400,
      );
    }

    const capability = request.capability as AiTaskCapability;
    const candidates = this.registry.findModelsForCapability(
      capability,
      request.preferredProviderId,
    );

    if (candidates.length === 0) {
      throw new AiGatewayError(
        'no_provider_for_capability',
        `No model registered for capability "${capability}".`,
        404,
      );
    }

    const timeoutMs = Math.min(Math.max(100, request.timeoutMs ?? this.defaultTimeoutMs), 120_000);
    const maxRetries = Math.min(Math.max(0, request.maxRetries ?? this.defaultMaxRetries), 3);

    let lastError: unknown = null;
    let attempts = 0;
    let sawConsentError: ConsentRequiredError | null = null;

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const model: ModelCapabilityEntry = candidates[idx];
      const provider = this.registry.getProvider(model.providerId);
      if (!provider) continue;

      // 2. Enforce explicit user consent for any cloud provider.
      try {
        assertCloudConsent(
          capability,
          request.consent,
          model.requiresCloudConsent || provider.requiresCloudConsent,
        );
      } catch (consentErr) {
        if (consentErr instanceof ConsentRequiredError) {
          sawConsentError = consentErr;
          lastError = consentErr;
          continue;
        }
        throw consentErr;
      }

      const availability = await provider.isAvailable();
      if (!availability.available) {
        lastError = new AiGatewayError(
          'provider_unavailable',
          availability.reason ?? `Provider "${provider.id}" is unavailable.`,
          503,
        );
        continue;
      }

      for (let retry = 0; retry <= maxRetries; retry += 1) {
        attempts += 1;
        try {
          const result = await executeWithTimeout(
            (signal) => provider.execute(request, model, signal),
            timeoutMs,
            request.signal,
          );
          const latencyMs = Date.now() - startMs;
          const inputUnits = result.inputUnits ?? 0;
          const outputUnits = result.outputUnits ?? 0;
          const cost = estimateCostUsd(model.pricing, inputUnits, outputUnits);

          this.usageLedger.record({
            requestId,
            providerId: result.providerId,
            modelId: result.modelId,
            capability,
            executionMode: result.executionMode,
            status: 'succeeded',
            latencyMs,
            inputUnits,
            outputUnits,
            estimatedCostUsd: cost,
            timestamp: Date.now(),
          });

          return {
            ...result,
            requestId,
            latencyMs,
            estimatedCostUsd: cost,
            usedFallback: idx > 0,
            attempts,
            policyInstructionApplied: DEFAULT_AI_POLICY_INSTRUCTION,
          };
        } catch (err) {
          lastError = err;
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name: unknown }).name)
              : 'Error';
          // Do not retry explicit user cancellation or non-enabled providers.
          if (errName === 'AbortError' || errName === 'ProviderNotEnabledError') {
            break;
          }
        }
      }
    }

    const latencyMs = Date.now() - startMs;
    const errorCode =
      sawConsentError && !(lastError && !(lastError instanceof ConsentRequiredError))
        ? 'consent_required'
        : 'all_providers_failed';

    this.usageLedger.record({
      requestId,
      providerId: candidates[0].providerId,
      modelId: candidates[0].id,
      capability,
      executionMode: candidates[0].executionMode,
      status: 'failed',
      latencyMs,
      inputUnits: 0,
      outputUnits: 0,
      estimatedCostUsd: null,
      timestamp: Date.now(),
      errorCode,
    });

    if (sawConsentError && errorCode === 'consent_required') {
      throw sawConsentError;
    }

    throw lastError instanceof Error
      ? lastError
      : new AiGatewayError('all_providers_failed', 'All AI providers failed.', 502);
  }
}

export function createDefaultAiGateway(): AiModelGateway {
  const registry = new AiModelRegistry();
  registry.registerProvider(new LocalFfmpegProvider());
  registry.registerProvider(new GeminiServerProvider());
  for (const model of DEFAULT_MODEL_REGISTRY) {
    registry.registerModel(model);
  }
  return new AiModelGateway({ registry });
}
