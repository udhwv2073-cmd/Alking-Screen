import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface FfmpegCapabilities {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string | null;
  ffprobeVersion: string | null;
}

const ALLOWED_BINARY_NAMES = new Set(['ffmpeg', 'ffprobe']);

async function probeBinary(binary: 'ffmpeg' | 'ffprobe'): Promise<{
  available: boolean;
  version: string | null;
}> {
  if (!ALLOWED_BINARY_NAMES.has(binary)) {
    return { available: false, version: null };
  }
  try {
    const { stdout } = await execFileAsync(binary, ['-version'], {
      timeout: 3000,
      windowsHide: true,
    });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() ?? null;
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: null };
  }
}

let cachedCapabilities: FfmpegCapabilities | null = null;

/**
 * Controlled server-side FFmpeg/ffprobe wrapper.
 * Never accepts arbitrary shell commands or raw user filter strings.
 */
export async function detectFfmpegCapabilities(
  forceRefresh = false,
): Promise<FfmpegCapabilities> {
  if (cachedCapabilities && !forceRefresh) return cachedCapabilities;

  const [ffmpeg, ffprobe] = await Promise.all([
    probeBinary('ffmpeg'),
    probeBinary('ffprobe'),
  ]);

  cachedCapabilities = {
    ffmpegAvailable: ffmpeg.available,
    ffprobeAvailable: ffprobe.available,
    ffmpegVersion: ffmpeg.version,
    ffprobeVersion: ffprobe.version,
  };
  return cachedCapabilities;
}

export type ControlledFfmpegPreset =
  | 'probe_metadata'
  | 'detect_silence'
  | 'detect_scenes';

/**
 * Builds strictly allow-listed FFmpeg/ffprobe argument arrays.
 * Phase 1 defines the controlled execution boundary; media import & render
 * pipelines execute in Phase 3+.
 */
export function buildControlledArgs(
  preset: ControlledFfmpegPreset,
  confinedInputPath: string,
): { binary: 'ffmpeg' | 'ffprobe'; args: string[] } {
  switch (preset) {
    case 'probe_metadata':
      return {
        binary: 'ffprobe',
        args: [
          '-v',
          'error',
          '-print_format',
          'json',
          '-show_format',
          '-show_streams',
          confinedInputPath,
        ],
      };
    case 'detect_silence':
      return {
        binary: 'ffmpeg',
        args: [
          '-hide_banner',
          '-i',
          confinedInputPath,
          '-af',
          'silencedetect=noise=-35dB:d=0.6',
          '-f',
          'null',
          '-',
        ],
      };
    case 'detect_scenes':
      return {
        binary: 'ffmpeg',
        args: [
          '-hide_banner',
          '-i',
          confinedInputPath,
          '-vf',
          'scdet=t=12',
          '-f',
          'null',
          '-',
        ],
      };
  }
}
