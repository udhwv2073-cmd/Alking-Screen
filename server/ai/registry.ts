import { isForbiddenCapability, isForbiddenMusicText } from '../../src/policy/audioPolicy.ts';
import type { AiProviderAdapter, AiTaskCapability, ModelCapabilityEntry } from './types.ts';

export const DEFAULT_MODEL_REGISTRY: readonly ModelCapabilityEntry[] = [
  {
    id: 'ffmpeg-local-analyzer',
    providerId: 'local_ffmpeg',
    displayName: 'FFmpeg 4.x Local Analysis (scdet / silencedetect / ffprobe)',
    executionMode: 'local',
    capabilities: [
      'media_probe',
      'scene_detection',
      'silence_detection',
      'voice_enhancement',
      'noise_reduction',
    ],
    supportedLanguages: ['any'],
    version: '4.4.x',
    license: 'LGPL/GPL (system binary)',
    requiresCloudConsent: false,
    notes: 'Runs locally on server with zero API cost and no cloud upload.',
  },
  {
    id: 'gemini-cloud-eval',
    providerId: 'gemini_cloud',
    displayName: 'Gemini Multimodal (Evaluation Target)',
    executionMode: 'cloud',
    capabilities: [
      'transcription',
      'subtitle_translation',
      'video_understanding',
      'editing_plan',
      'script_generation',
      'thumbnail_suggestion',
    ],
    supportedLanguages: ['en', 'de', 'ar'],
    version: 'evaluation-pending',
    license: 'Commercial API',
    requiresCloudConsent: true,
    pricing: undefined,
    notes: 'Pending Phase 4+ benchmarking for accuracy, latency, and EN/DE/AR quality.',
  },
];

export class AiModelRegistry {
  private readonly providers = new Map<string, AiProviderAdapter>();
  private readonly models = new Map<string, ModelCapabilityEntry>();

  registerProvider(provider: AiProviderAdapter): void {
    this.providers.set(provider.id, provider);
  }

  registerModel(entry: ModelCapabilityEntry): void {
    for (const cap of entry.capabilities) {
      if (isForbiddenCapability(cap) || isForbiddenMusicText(cap)) {
        throw new Error(
          `Cannot register model "${entry.id}" with forbidden capability "${cap}".`,
        );
      }
    }
    if (isForbiddenMusicText(entry.displayName) || isForbiddenMusicText(entry.notes)) {
      throw new Error(
        `Cannot register model "${entry.id}": music/song descriptions are prohibited.`,
      );
    }
    this.models.set(entry.id, entry);
  }

  getProvider(id: string): AiProviderAdapter | undefined {
    return this.providers.get(id);
  }

  listProviders(): AiProviderAdapter[] {
    return Array.from(this.providers.values());
  }

  listModels(): ModelCapabilityEntry[] {
    return Array.from(this.models.values());
  }

  findModelsForCapability(
    capability: AiTaskCapability,
    preferredProviderId?: string,
  ): ModelCapabilityEntry[] {
    const matches = Array.from(this.models.values()).filter((m) =>
      m.capabilities.includes(capability),
    );
    return matches.sort((a, b) => {
      if (preferredProviderId) {
        if (a.providerId === preferredProviderId && b.providerId !== preferredProviderId) return -1;
        if (b.providerId === preferredProviderId && a.providerId !== preferredProviderId) return 1;
      }
      // Prefer local deterministic processing before cloud when both support the task.
      if (a.executionMode === 'local' && b.executionMode !== 'local') return -1;
      if (b.executionMode === 'local' && a.executionMode !== 'local') return 1;
      return 0;
    });
  }
}
