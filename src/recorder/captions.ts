import type { Caption } from './types.ts';

function srtTime(ms: number): string {
  const pad = (value: number, size = 2) => String(Math.floor(value)).padStart(size, '0');
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/** SubRip text. Blank lines end a cue, so line breaks inside a caption are flattened. */
export function toSrt(captions: readonly Caption[]): string {
  return captions
    .map((caption) => ({ ...caption, text: caption.text.replace(/\s+/g, ' ').trim() }))
    .filter((caption) => caption.text)
    .map(
      (caption, index) =>
        `${index + 1}\n${srtTime(caption.startMs)} --> ${srtTime(caption.endMs)}\n${caption.text}\n`,
    )
    .join('\n');
}
