import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;

export class SecurityValidationError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'SecurityValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function assertSafeId(value: unknown, fieldName = 'id'): string {
  if (typeof value !== 'string' || !SAFE_ID_REGEX.test(value)) {
    throw new SecurityValidationError(
      'invalid_identifier',
      `Invalid ${fieldName}. Use 1-80 alphanumeric, underscore, or hyphen characters only.`,
    );
  }
  return value;
}

/**
 * Resolves a relative segment strictly inside `baseDir` and verifies the
 * canonical path stays within `baseDir + path.sep` (blocks traversal).
 */
export function resolveConfinedPath(baseDir: string, unsafeSegment: string): string {
  if (!unsafeSegment || unsafeSegment.includes('\0')) {
    throw new SecurityValidationError('path_traversal_blocked', 'Invalid path segment.');
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, unsafeSegment);
  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    throw new SecurityValidationError(
      'path_traversal_blocked',
      'Resolved path escapes the allowed directory.',
      403,
    );
  }
  return resolved;
}

export interface TempDirectoryHandle {
  id: string;
  dirPath: string;
  cleanup: () => Promise<void>;
}

/**
 * Manages isolated temporary working directories strictly confined under a
 * configured root directory.
 */
export class SecureTempManager {
  readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  ensureRoot(): void {
    fs.mkdirSync(this.rootDir, { recursive: true, mode: 0o700 });
  }

  createSessionDir(prefix = 'job'): TempDirectoryHandle {
    this.ensureRoot();
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'job';
    const id = `${safePrefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const dirPath = resolveConfinedPath(this.rootDir, id);
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });

    const cleanup = async () => {
      try {
        await fs.promises.rm(dirPath, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup; stale directories are swept by sweepOlderThan().
      }
    };

    return { id, dirPath, cleanup };
  }

  async sweepOlderThan(maxAgeMs: number): Promise<number> {
    if (!fs.existsSync(this.rootDir)) return 0;
    const now = Date.now();
    let removed = 0;
    const entries = await fs.promises.readdir(this.rootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isFile()) continue;
      try {
        const target = resolveConfinedPath(this.rootDir, entry.name);
        const stat = await fs.promises.stat(target);
        if (now - stat.mtimeMs > maxAgeMs) {
          await fs.promises.rm(target, { recursive: entry.isDirectory(), force: true });
          removed += 1;
        }
      } catch {
        // Skip unreadable or vanished entries.
      }
    }
    return removed;
  }
}

export function sanitizePublicError(err: unknown): {
  code: string;
  message: string;
  statusCode: number;
} {
  if (err instanceof SecurityValidationError) {
    return {
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
    };
  }
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: unknown }).name);
    if (name === 'AudioPolicyViolationError') {
      return {
        code: 'audio_policy_violation',
        message: 'Music, song, and beat-sync capabilities are not permitted.',
        statusCode: 400,
      };
    }
    if (name === 'ConsentRequiredError') {
      return {
        code: 'consent_required',
        message: 'Explicit user consent is required before cloud processing.',
        statusCode: 403,
      };
    }
    if (name === 'TimeoutError' || name === 'AbortError') {
      return {
        code: 'operation_timeout',
        message: 'The operation timed out or was cancelled.',
        statusCode: 408,
      };
    }
  }
  return {
    code: 'internal_error',
    message: 'An unexpected server error occurred.',
    statusCode: 500,
  };
}
