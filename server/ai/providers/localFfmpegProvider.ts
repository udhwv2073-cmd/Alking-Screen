import { detectFfmpegCapabilities } from '../../media/ffmpegService.ts';
import type {
  AiGatewayRequest,
  AiProviderAdapter,
  AiProviderExecutionResult,
  ModelCapabilityEntry,
} from '../types.ts';

/**
 * Local deterministic media-analysis provider backed by server-side FFmpeg/ffprobe.
 * Zero cloud upload, zero API cost, zero music features.
 */
export class LocalFfmpegProvider implements AiProviderAdapter {
  readonly id = 'local_ffmpeg';
  readonly displayName = 'Local FFmpeg / ffprobe';
  readonly executionMode = 'local' as const;
  readonly requiresCloudConsent = false;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const caps = await detectFfmpegCapabilities();
    if (!caps.ffmpegAvailable || !caps.ffprobeAvailable) {
      return {
        available: false,
        reason: 'FFmpeg or ffprobe is not installed on this server.',
      };
    }
    return { available: true };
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

    const availability = await this.isAvailable();
    if (!availability.available) {
      throw new Error(availability.reason ?? 'Local FFmpeg provider unavailable.');
    }

    // Phase 1 foundation: returns capability readiness cleanly without simulating analysis results.
    return {
      providerId: this.id,
      modelId: model.id,
      executionMode: this.executionMode,
      output: {
        status: 'ready_foundation',
        capability: request.capability,
        note: 'Phase 1 foundation verified FFmpeg availability. Full media execution begins in Phase 3/4.',
      },
      inputUnits: 0,
      outputUnits: 0,
    };
  }
}
