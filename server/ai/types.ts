import { AUDIO_POLICY_SYSTEM_INSTRUCTION } from '../../src/policy/audioPolicy.ts';

export type ExecutionMode = 'local' | 'cloud' | 'hybrid';

export type AiTaskCapability =
  | 'scene_detection'
  | 'silence_detection'
  | 'voice_enhancement'
  | 'noise_reduction'
  | 'media_probe'
  | 'transcription'
  | 'subtitle_translation'
  | 'text_to_speech'
  | 'video_understanding'
  | 'editing_plan'
  | 'script_generation'
  | 'thumbnail_suggestion';

export interface ModelPricingEstimate {
  inputUsdPer1kUnits: number;
  outputUsdPer1kUnits: number;
  unit: 'tokens' | 'seconds' | 'images';
}

export interface ModelCapabilityEntry {
  id: string;
  providerId: string;
  displayName: string;
  executionMode: ExecutionMode;
  capabilities: readonly AiTaskCapability[];
  supportedLanguages: readonly string[];
  version: string;
  license: string;
  requiresCloudConsent: boolean;
  pricing?: ModelPricingEstimate;
  notes: string;
}

export interface AiConsentContext {
  cloudProcessingApproved: boolean;
  approvedAt?: number;
  scope?: readonly AiTaskCapability[];
}

export interface AiGatewayRequest {
  capability: AiTaskCapability | string;
  input: Record<string, unknown>;
  consent: AiConsentContext;
  preferredProviderId?: string;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

export interface AiProviderExecutionResult {
  providerId: string;
  modelId: string;
  executionMode: ExecutionMode;
  output: Record<string, unknown>;
  inputUnits?: number;
  outputUnits?: number;
}

export interface AiGatewayResponse extends AiProviderExecutionResult {
  requestId: string;
  latencyMs: number;
  estimatedCostUsd: number | null;
  usedFallback: boolean;
  attempts: number;
  policyInstructionApplied: string;
}

export interface AiProviderAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly executionMode: ExecutionMode;
  readonly requiresCloudConsent: boolean;
  isAvailable(): Promise<{ available: boolean; reason?: string }>;
  execute(
    request: AiGatewayRequest,
    model: ModelCapabilityEntry,
    signal: AbortSignal,
  ): Promise<AiProviderExecutionResult>;
}

export interface AiUsageRecord {
  requestId: string;
  providerId: string;
  modelId: string;
  capability: string;
  executionMode: ExecutionMode;
  status: 'succeeded' | 'failed';
  latencyMs: number;
  inputUnits: number;
  outputUnits: number;
  estimatedCostUsd: number | null;
  timestamp: number;
  errorCode?: string;
}

export const DEFAULT_AI_POLICY_INSTRUCTION = AUDIO_POLICY_SYSTEM_INSTRUCTION;
