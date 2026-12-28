/**
 * Strict product-wide audio policy shared across schemas, API validation,
 * AI Model Gateway capability registry, and UI definitions.
 *
 * Music and song production/editing features are strictly excluded.
 * Speech, voice recording, enhancement, transcription, narration, dubbing,
 * silence detection, and non-musical sound effects remain supported.
 */

export const ALLOWED_AUDIO_CAPABILITIES = [
  'speech_recognition',
  'voice_recording',
  'voice_enhancement',
  'noise_reduction',
  'speech_isolation',
  'silence_detection',
  'volume_normalization',
  'transcription',
  'subtitles',
  'subtitle_translation',
  'text_to_speech',
  'narration',
  'dubbing',
  'non_musical_sfx',
] as const;

export type AllowedAudioCapability = (typeof ALLOWED_AUDIO_CAPABILITIES)[number];

export const FORBIDDEN_AUDIO_CAPABILITIES = [
  'music_generation',
  'song_generation',
  'music_library',
  'music_selection',
  'music_import',
  'music_recommendation',
  'beat_detection',
  'beat_sync',
  'beat_synchronization',
  'music_production',
  'music_separation',
  'stem_separation_music',
  'song_editing',
] as const;

export type ForbiddenAudioCapability = (typeof FORBIDDEN_AUDIO_CAPABILITIES)[number];

export const AUDIO_POLICY_SYSTEM_INSTRUCTION =
  'Strict audio policy: Never generate, recommend, select, import, separate, or synchronize music or songs. ' +
  'No beat detection or music libraries are allowed. Only speech, voice recording, voice enhancement, ' +
  'transcription, subtitles, narration, dubbing, silence removal, and non-musical sound effects are permitted.';

const MAX_SCAN_DEPTH = 8;

const NON_MUSICAL_EXEMPTION_PATTERNS: readonly RegExp[] = [
  /\bnon[\s_-]*musical\b/gi,
  /\bnicht[\s_-]*musikalisch(?:e[rnsm]?)?\b/gi,
  /غير\s*موسيق[ىي][ةه]?/gu,
];

const FORBIDDEN_LATIN_PATTERNS: readonly RegExp[] = [
  /\bmusic(?:al|s|ian|ians)?\b/i,
  /\bmusic\s*(?:gen|generation|lib|library|select|selection|import|track|recommend|production|separat|sync|bed|bg|background|url|file|asset|loop|clip|stem|overlay)/i,
  /\bsongs?\b/i,
  /\bsound\s*tracks?\b/i,
  /\bbackground\s*music\b/i,
  /\bbgm\b/i,
  /\blo\s*fi\b/i,
  /\bmelod(?:y|ies)\b/i,
  /\binstrumentals?\b/i,
  /\bjingles?\b/i,
  /\bplaylists?\b/i,
  /\bbeat\s*(?:detect|detection|sync|synchronization|match|matching|track|drop|maker|gen|loop|box)\b/i,
  /\b(?:generate|add|create|compose|pick|suggest|find|play|insert|include|use|put)\s+(?:a\s+|some\s+|background\s+|my\s+|the\s+)?(?:music|song|songs|beat|beats|soundtrack|melody|instrumental|lofi|bgm)\b/i,
  // German music terms
  /\b(?:hintergrund|film|werbe|intro|outro|titel|basis)?musik(?:spur|bibliothek|generierung|produktion|stück|stueck|datei|titel|auswahl|tracks?|clip)?\b/i,
  /\b(?:lied|lieder|liedern|liedtext|schlager|gesangsspur)\b/i,
  /\bmelodien?\b/i,
  /\b(?:takt|takte|taktsynchronisation|takterkennung|beatsync)\b/i,
];

// Arabic patterns operate on tashkeel-stripped, alef-normalized text.
const ARABIC_BOUNDARY_PREFIX = '(?:^|[^\\p{L}\\p{N}])(?:و|ف|ب|ك|ل|ال|وال|بال|كال|لل)?';
const ARABIC_BOUNDARY_SUFFIX = '(?=$|[^\\p{L}\\p{N}])';

const FORBIDDEN_ARABIC_PATTERNS: readonly RegExp[] = [
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}موسيق[ىي](?:ة|ه)?${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}موسيق[ىي]\\s*خلفي[ةه]${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}اغني[ةه]${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}اغان[ي]${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}(?:لحن|الحان|الحانا)${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}ايقاع(?:ات|ي)?${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
  new RegExp(`${ARABIC_BOUNDARY_PREFIX}معزوف[ةه]${ARABIC_BOUNDARY_SUFFIX}`, 'u'),
];

const FORBIDDEN_CAPABILITY_SET = new Set<string>(FORBIDDEN_AUDIO_CAPABILITIES);

function decodeSafe(raw: string): string {
  let current = raw;
  // Decode percent-encoding (up to 2 passes for double-encoded payloads).
  for (let pass = 0; pass < 2; pass += 1) {
    if (!current.includes('%')) break;
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  // Decode \uXXXX and \u{XXXXX} escape sequences.
  if (current.includes('\\u')) {
    current = current
      .replace(/\\u\{([0-9a-fA-F]{1,6})\}/g, (match, hex: string) => {
        const codePoint = Number.parseInt(hex, 16);
        return Number.isFinite(codePoint) && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : match;
      })
      .replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
  }
  // Decode \xXX escape sequences.
  if (current.includes('\\x')) {
    current = current.replace(/\\x([0-9a-fA-F]{2})/g, (_match, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  }
  return current;
}

function normalizeForPolicyCheck(raw: string): { latinNormalized: string; arabicNormalized: string } {
  const decoded = decodeSafe(raw)
    // Strip zero-width joiners/marks often used to evade filters.
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');

  // Split camelCase and treat underscores/hyphens/dots/slashes as spaces BEFORE
  // applying exemptions so identifiers like "non_musical_sfx" match cleanly.
  let latinNormalized = decoded
    .replace(/([a-z\u00C0-\u024F])([A-Z])/g, '$1 $2')
    .replace(/[_\-./:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip Arabic diacritics (tashkeel), tatweel, and unify alef forms.
  let arabicNormalized = decoded
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();

  for (const exemption of NON_MUSICAL_EXEMPTION_PATTERNS) {
    latinNormalized = latinNormalized.replace(exemption, ' ').replace(/\s+/g, ' ').trim();
    arabicNormalized = arabicNormalized.replace(exemption, ' ').replace(/\s+/g, ' ').trim();
  }

  return { latinNormalized, arabicNormalized };
}

export function isForbiddenCapability(capability: string): boolean {
  return FORBIDDEN_CAPABILITY_SET.has(capability.trim().toLowerCase());
}

export function isForbiddenMusicText(value: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (isForbiddenCapability(trimmed)) return true;

  const { latinNormalized, arabicNormalized } = normalizeForPolicyCheck(trimmed);
  if (isForbiddenCapability(latinNormalized)) return true;

  if (FORBIDDEN_LATIN_PATTERNS.some((pattern) => pattern.test(latinNormalized))) {
    return true;
  }
  if (FORBIDDEN_ARABIC_PATTERNS.some((pattern) => pattern.test(arabicNormalized))) {
    return true;
  }
  return false;
}

export function assertNoMusicPolicy(value: string, fieldName = 'input'): void {
  if (isForbiddenMusicText(value)) {
    const error = new Error(
      `Rejected by audio policy (${fieldName}): music, song, and beat-sync capabilities are not permitted.`,
    );
    error.name = 'AudioPolicyViolationError';
    throw error;
  }
}

/**
 * Recursively checks keys and string values of an untrusted JSON payload for
 * forbidden music/song/beat-sync directives. Fails closed if nesting exceeds
 * MAX_SCAN_DEPTH or contains circular references.
 */
export function findMusicPolicyViolation(
  value: unknown,
  path = 'payload',
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): string | null {
  if (depth > MAX_SCAN_DEPTH) {
    return `${path}: payload exceeds maximum allowed nesting depth (${MAX_SCAN_DEPTH})`;
  }
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') {
    return isForbiddenMusicText(value)
      ? `${path}: forbidden music/song/beat-sync reference detected`
      : null;
  }

  if (typeof value !== 'object') return null;

  if (seen.has(value)) {
    return `${path}: circular payload reference rejected by audio policy`;
  }
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const hit = findMusicPolicyViolation(value[i], `${path}[${i}]`, depth + 1, seen);
        if (hit) return hit;
      }
      return null;
    }

    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isForbiddenMusicText(key)) {
        return `${path}.${key}: forbidden music/song/beat-sync field`;
      }
      const hit = findMusicPolicyViolation(entry, `${path}.${key}`, depth + 1, seen);
      if (hit) return hit;
    }
    return null;
  } finally {
    seen.delete(value);
  }
}

export const AUDIO_POLICY_SUMMARY = {
  musicEnabled: false as const,
  songEnabled: false as const,
  beatDetectionEnabled: false as const,
  allowed: ALLOWED_AUDIO_CAPABILITIES,
  forbidden: FORBIDDEN_AUDIO_CAPABILITIES,
} as const;
