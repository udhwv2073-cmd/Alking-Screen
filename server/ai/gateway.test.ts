import assert from 'node:assert/strict';
import test from 'node:test';
import { AiModelGateway } from './gateway.ts';
import { AiModelRegistry } from './registry.ts';
import type {
  AiProviderAdapter,
  AiProviderExecutionResult,
  ModelCapabilityEntry,
} from './types.ts';

function createStubProvider(opts: {
  id: string;
  mode: 'local' | 'cloud';
  requiresConsent: boolean;
  available?: boolean;
  behavior?: (signal: AbortSignal) => Promise<AiProviderExecutionResult>;
}): AiProviderAdapter {
  return {
    id: opts.id,
    displayName: opts.id,
    executionMode: opts.mode,
    requiresCloudConsent: opts.requiresConsent,
    async isAvailable() {
      return { available: opts.available ?? true };
    },
    async execute(_req, model, signal) {
      if (opts.behavior) return opts.behavior(signal);
      return {
        providerId: opts.id,
        modelId: model.id,
        executionMode: opts.mode,
        output: { ok: true },
        inputUnits: 1000,
        outputUnits: 500,
      };
    },
  };
}

function makeModel(
  id: string,
  providerId: string,
  mode: 'local' | 'cloud',
  capabilities: ModelCapabilityEntry['capabilities'],
  requiresCloudConsent: boolean,
): ModelCapabilityEntry {
  return {
    id,
    providerId,
    displayName: id,
    executionMode: mode,
    capabilities,
    supportedLanguages: ['en', 'de', 'ar'],
    version: '1.0.0',
    license: 'test',
    requiresCloudConsent,
    pricing:
      mode === 'cloud'
        ? { inputUsdPer1kUnits: 0.01, outputUsdPer1kUnits: 0.02, unit: 'tokens' }
        : undefined,
    notes: 'Unit test model',
  };
}

test('gateway prefers local execution before cloud and tracks usage/latency', async () => {
  const registry = new AiModelRegistry();
  registry.registerProvider(
    createStubProvider({ id: 'cloud_a', mode: 'cloud', requiresConsent: true }),
  );
  registry.registerProvider(
    createStubProvider({ id: 'local_a', mode: 'local', requiresConsent: false }),
  );
  registry.registerModel(
    makeModel('m-cloud', 'cloud_a', 'cloud', ['scene_detection'], true),
  );
  registry.registerModel(
    makeModel('m-local', 'local_a', 'local', ['scene_detection'], false),
  );

  const gateway = new AiModelGateway({ registry });
  const res = await gateway.execute({
    capability: 'scene_detection',
    input: { assetId: 'a1' },
    consent: { cloudProcessingApproved: false },
  });

  assert.equal(res.providerId, 'local_a');
  assert.equal(res.usedFallback, false);
  const summary = gateway.usageLedger.getSummary();
  assert.equal(summary.succeeded, 1);
  assert.equal(summary.failed, 0);
});

test('gateway enforces explicit cloud consent before calling cloud provider', async () => {
  const registry = new AiModelRegistry();
  let cloudCalled = false;
  registry.registerProvider(
    createStubProvider({
      id: 'cloud_only',
      mode: 'cloud',
      requiresConsent: true,
      behavior: async () => {
        cloudCalled = true;
        return {
          providerId: 'cloud_only',
          modelId: 'm-cloud',
          executionMode: 'cloud',
          output: { transcript: 'hello' },
          inputUnits: 1000,
          outputUnits: 500,
        };
      },
    }),
  );
  registry.registerModel(
    makeModel('m-cloud', 'cloud_only', 'cloud', ['transcription'], true),
  );

  const gateway = new AiModelGateway({ registry });
  await assert.rejects(
    () =>
      gateway.execute({
        capability: 'transcription',
        input: { assetId: 'a1' },
        consent: { cloudProcessingApproved: false },
      }),
    (err: Error) => err.name === 'ConsentRequiredError',
  );
  assert.equal(cloudCalled, false);

  const ok = await gateway.execute({
    capability: 'transcription',
    input: { assetId: 'a1' },
    consent: { cloudProcessingApproved: true },
  });
  assert.equal(cloudCalled, true);
  assert.equal(ok.estimatedCostUsd, 0.02);
});

test('gateway falls back to secondary provider when primary fails', async () => {
  const registry = new AiModelRegistry();
  registry.registerProvider(
    createStubProvider({
      id: 'local_flaky',
      mode: 'local',
      requiresConsent: false,
      behavior: async () => {
        throw new Error('local crash');
      },
    }),
  );
  registry.registerProvider(
    createStubProvider({
      id: 'cloud_backup',
      mode: 'cloud',
      requiresConsent: true,
    }),
  );
  registry.registerModel(
    makeModel('m-local-flaky', 'local_flaky', 'local', ['silence_detection'], false),
  );
  registry.registerModel(
    makeModel('m-cloud-backup', 'cloud_backup', 'cloud', ['silence_detection'], true),
  );

  const gateway = new AiModelGateway({ registry, defaultMaxRetries: 1 });
  const res = await gateway.execute({
    capability: 'silence_detection',
    input: {},
    consent: { cloudProcessingApproved: true },
  });

  assert.equal(res.providerId, 'cloud_backup');
  assert.equal(res.usedFallback, true);
  assert.equal(res.attempts, 3); // 2 failed local attempts + 1 backup success
});

test('gateway and registry reject forbidden music capabilities', async () => {
  const registry = new AiModelRegistry();
  assert.throws(() =>
    registry.registerModel({
      id: 'bad-model',
      providerId: 'local_a',
      displayName: 'Music Generator',
      executionMode: 'local',
      capabilities: ['scene_detection'],
      supportedLanguages: ['en'],
      version: '1.0',
      license: 'test',
      requiresCloudConsent: false,
      notes: 'forbidden',
    }),
  );

  const gateway = new AiModelGateway({ registry });
  await assert.rejects(
    () =>
      gateway.execute({
        capability: 'music_generation',
        input: {},
        consent: { cloudProcessingApproved: true },
      }),
    (err: Error) => err.name === 'AudioPolicyViolationError',
  );
});

test('GeminiServerProvider reports unavailable while live execution is deferred and never leaks key', async () => {
  const { GeminiServerProvider } = await import('./providers/geminiProvider.ts');
  const fakeKey = 'test-server-secret-value-not-for-output';
  const provider = new GeminiServerProvider(() => fakeKey);
  const avail = await provider.isAvailable();
  assert.equal(avail.available, false);
  assert.match(avail.reason ?? '', /deferred/i);
  assert.equal((avail.reason ?? '').includes(fakeKey), false);
});
