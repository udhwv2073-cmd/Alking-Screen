const LATEST_RELEASE_URL =
  'https://api.github.com/repos/udhwv2073-cmd/Alking-Screen/releases/latest';
const SNOOZE_KEY = 'alking_update_snooze';
const SNOOZE_MS = 24 * 60 * 60 * 1000;

export interface AppUpdate {
  version: string;
  url: string;
  sha256: string;
  sizeBytes: number;
}

/** Compares `1.10.0` style versions numerically; anything unparseable is never newer. */
export function isNewerVersion(candidate: string, installed: string): boolean {
  const parse = (value: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value)?.slice(1).map(Number);
  const next = parse(candidate);
  const current = parse(installed);
  if (!next || !current) return false;
  for (let i = 0; i < 3; i += 1) {
    if (next[i] !== current[i]) return next[i] > current[i];
  }
  return false;
}

/** Reads a GitHub release; null when it has no APK that can be verified. */
export function parseRelease(raw: unknown): AppUpdate | null {
  const release = raw as { tag_name?: unknown; assets?: unknown } | null;
  if (typeof release?.tag_name !== 'string' || !Array.isArray(release.assets)) return null;
  for (const asset of release.assets as Record<string, unknown>[]) {
    const digest = /^sha256:([0-9a-f]{64})$/.exec(String(asset?.digest ?? ''));
    const url = asset?.browser_download_url;
    if (digest && typeof url === 'string' && url.endsWith('.apk')) {
      return {
        version: release.tag_name.replace(/^v/, ''),
        url,
        sha256: digest[1],
        sizeBytes: Number(asset.size) || 0,
      };
    }
  }
  return null;
}

/** Resolves to the newer release, or null when up to date. Rejects when GitHub is unreachable. */
export async function fetchUpdate(installedVersion: string): Promise<AppUpdate | null> {
  const response = await fetch(LATEST_RELEASE_URL, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Update check failed (${response.status}).`);
  const update = parseRelease(await response.json());
  return update && isNewerVersion(update.version, installedVersion) ? update : null;
}

export function snoozeUpdate(version: string, now = Date.now()): void {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ version, until: now + SNOOZE_MS }));
  } catch {
    // Without storage the reminder simply returns next time.
  }
}

export function isUpdateSnoozed(version: string, now = Date.now()): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? 'null');
    return saved?.version === version && now < saved.until;
  } catch {
    return false;
  }
}
