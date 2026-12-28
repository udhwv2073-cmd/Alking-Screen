import type {
  AiGatewayRequest,
  AiProviderAdapter,
  AiProviderExecutionResult,
  ModelCapabilityEntry,
} from '../types.ts';

/**
 * Server-side Gemini adapter placeholder/evaluator for Phase 1.
 *
 * Reads GEMINI_API_KEY exclusively from server-side `process.env`.
 * Never invoked without explicit cloud consent, and does NOT make paid
 * production model calls during Phase 1 foundation setup.
 */
export class GeminiServerProvider implements AiProviderAdapter {
  readonly id = 'gemini_cloud';
  readonly displayName = 'Gemini API (Server-Side Evaluation)';
  readonly executionMode = 'cloud' as const;
  readonly requiresCloudConsent = true;

  private readonly getApiKey: () => string | undefined;

  constructor(getApiKey: () => string | undefined = () => process.env.GEMINI_API_KEY) {
    this.getApiKey = getApiKey;
  }

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const key = this.getApiKey();
    if (!key || key.trim().length === 0 || key === 'MY_GEMINI_API_KEY') {
      return {
        available: false,
        reason:
          'Server-side GEMINI_API_KEY is not configured, and live execution is deferred in Phase 1 pending model benchmarking.',
      };
    }
    return {
      available: false,
      reason:
        'Live cloud execution is deferred in Phase 1 pending model benchmarking; server-side credentials remain isolated.',
    };
  }

  async execute(
    request: AiGatewayRequest,
    model: ModelCapabilityEntry,
    signal: AbortSignal,
  ): Promise<AiProviderExecutionResult> {
    if (signal.aborted) {
      const err = new Error('Operation cancelled.');
      err.name = 'AbortError';
      throw err;
    }

    const avail = await this.isAvailable();
    if (!avail.available) {
      const err = new Error(avail.reason ?? 'Gemini provider unavailable.');
      err.name = 'ProviderUnavailableError';
      throw err;
    }

    // Phase 1 explicitly avoids live production model integration.
    const err = new Error(
      `Live execution for "${request.capability}" on "${model.id}" is deferred to Phases 4-8 after model benchmarking.`,
    );
    err.name = 'ProviderNotEnabledError';
    throw err;
  }
}
