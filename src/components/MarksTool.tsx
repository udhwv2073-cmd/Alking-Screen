import { useState } from 'react';
import { X } from 'lucide-react';
import { formatDuration } from '../recorder/config';
import type { Mark } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';
import {
  ChoiceRow,
  FrameLayer,
  panelClass,
  primaryButton,
  secondaryButton,
  type FramePoint,
} from './EditPanels';

const COLORS = ['#FFFFFF', '#E5484D', '#FFD60A', '#34D399', '#4DA3FF'] as const;
const DURATIONS = [3, 5, 10, 0] as const;
const MIN_ARROW = 0.03;

export interface MarkDraft {
  kind: Mark['kind'];
  text: string;
  color: string;
  /** 0 keeps the mark until the end of the video. */
  seconds: number;
}

export const NEW_MARK: MarkDraft = { kind: 'text', text: '', color: COLORS[1], seconds: 5 };

/** Same proportions as MarksOverlay.kt, so the preview matches the saved video. */
function MarkShape({ mark, width, height }: { mark: Mark; width: number; height: number }) {
  const unit = Math.min(width, height);
  const outline = { stroke: 'black', strokeWidth: unit * 0.008, paintOrder: 'stroke' } as const;
  if (mark.kind === 'text') {
    return (
      <text
        x={mark.x * width}
        y={mark.y * height}
        fill={mark.color}
        fontSize={unit * 0.06}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="middle"
        {...outline}
      >
        {mark.text}
      </text>
    );
  }
  const [fromX, fromY] = [mark.x * width, mark.y * height];
  const [tipX, tipY] = [mark.x2 * width, mark.y2 * height];
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const head = Math.min(unit * 0.07, Math.hypot(tipX - fromX, tipY - fromY));
  const corner = (offset: number) =>
    `${tipX - head * Math.cos(angle + offset)},${tipY - head * Math.sin(angle + offset)}`;
  return (
    <>
      <line
        x1={fromX}
        y1={fromY}
        x2={tipX - head * 0.7 * Math.cos(angle)}
        y2={tipY - head * 0.7 * Math.sin(angle)}
        stroke={mark.color}
        strokeWidth={unit * 0.015}
        strokeLinecap="round"
      />
      <polygon points={`${tipX},${tipY} ${corner(-0.5)} ${corner(0.5)}`} fill={mark.color} />
    </>
  );
}

export function MarksLayer({
  label,
  videoWidth,
  videoHeight,
  positionMs,
  durationMs,
  draft,
  marks,
  onChange,
}: {
  label: string;
  videoWidth: number;
  videoHeight: number;
  positionMs: number;
  durationMs: number;
  draft: MarkDraft;
  marks: Mark[];
  onChange: (marks: Mark[]) => void;
}) {
  const [drag, setDrag] = useState<{ from: FramePoint; to: FramePoint } | null>(null);
  const clip = (value: number) => Math.min(1, Math.max(0, value));

  const build = (from: FramePoint, to: FramePoint): Mark => {
    // A mark placed on the very last frame would never be seen.
    const startMs = Math.round(Math.min(positionMs, Math.max(0, durationMs - 500)));
    return {
      kind: draft.kind,
      startMs,
      endMs: Math.round(draft.seconds ? startMs + draft.seconds * 1000 : Math.max(durationMs, startMs + 500)),
      x: clip(from.x),
      y: clip(from.y),
      x2: clip(to.x),
      y2: clip(to.y),
      text: draft.kind === 'text' ? draft.text.trim() : '',
      color: draft.color,
    };
  };

  const finish = (to: FramePoint | null) => {
    if (drag && to) {
      const mark = build(drag.from, to);
      const longEnough = Math.hypot(mark.x2 - mark.x, mark.y2 - mark.y) >= MIN_ARROW;
      if (mark.kind === 'text' ? mark.text : longEnough) onChange([...marks, mark]);
    }
    setDrag(null);
  };

  const visible = marks.filter((mark) => positionMs >= mark.startMs && positionMs < mark.endMs);

  return (
    <FrameLayer
      label={label}
      videoWidth={videoWidth}
      videoHeight={videoHeight}
      onDown={(point) => setDrag({ from: point, to: point })}
      onMove={(point) => drag && setDrag({ ...drag, to: point })}
      onUp={finish}
    >
      {({ width, height }) => (
        <svg width={width} height={height} aria-hidden="true">
          {[...visible, ...(drag && draft.kind === 'arrow' ? [build(drag.from, drag.to)] : [])].map(
            (mark, index) => (
              <MarkShape key={index} mark={mark} width={width} height={height} />
            ),
          )}
        </svg>
      )}
    </FrameLayer>
  );
}

export function MarksPanel({
  t,
  draft,
  marks,
  positionMs,
  durationMs,
  onDraft,
  onChange,
  onSeek,
  onSave,
  onCancel,
}: {
  t: TranslationDictionary;
  draft: MarkDraft;
  marks: Mark[];
  positionMs: number;
  durationMs: number;
  onDraft: (draft: MarkDraft) => void;
  onChange: (marks: Mark[]) => void;
  onSeek: (ms: number) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={panelClass}>
      <ChoiceRow
        label={t.actions.marks}
        value={draft.kind}
        options={[
          { value: 'text', label: t.tools.markText },
          { value: 'arrow', label: t.tools.markArrow },
        ]}
        onChange={(kind) => onDraft({ ...draft, kind })}
      />
      <label className="block text-xs text-[#98A0AD]">
        <span className="flex justify-between">
          <span>{t.tools.markPosition}</span>
          <span dir="ltr" className="font-mono tabular-nums text-[#F4F5F7]">
            {formatDuration(positionMs)}
          </span>
        </span>
        <input
          type="range"
          dir="ltr"
          min={0}
          max={durationMs}
          step={100}
          value={positionMs}
          onChange={(event) => onSeek(Number(event.target.value))}
          className="mt-1 h-10 w-full accent-[#E5A93C]"
        />
      </label>
      {draft.kind === 'text' && (
        <input
          dir="auto"
          value={draft.text}
          maxLength={200}
          aria-label={t.tools.markText}
          placeholder={t.tools.markText}
          onChange={(event) => onDraft({ ...draft, text: event.target.value })}
          className="min-h-[44px] w-full rounded-lg border border-white/14 bg-[#06070B] px-3 text-sm text-[#F4F5F7]"
        />
      )}
      <p className="text-xs leading-relaxed text-[#98A0AD]">
        {draft.kind === 'text' ? t.tools.markTextHint : t.tools.markArrowHint}
      </p>
      <p className="text-xs text-[#98A0AD]">{t.tools.markDuration}</p>
      <ChoiceRow
        label={t.tools.markDuration}
        value={draft.seconds}
        options={DURATIONS.map((seconds) => ({
          value: seconds,
          label: seconds ? `${seconds}${t.settings.secondsSuffix}` : t.tools.markToEnd,
        }))}
        onChange={(seconds) => onDraft({ ...draft, seconds })}
      />
      <ChoiceRow
        label={t.tools.markColor}
        value={draft.color}
        options={COLORS.map((color, index) => ({
          value: color as string,
          name: `${t.tools.markColor} ${index + 1}`,
          label: <span className="block h-5 w-5 rounded-full" style={{ background: color }} />,
        }))}
        onChange={(color) => onDraft({ ...draft, color })}
      />
      {marks.length > 0 && (
        <ul className="space-y-1">
          {marks.map((mark, index) => (
            <li key={index} className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onSeek(mark.startMs)}
                className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 text-start"
              >
                <span dir="ltr" className="font-mono tabular-nums text-[#E5A93C]">
                  {formatDuration(mark.startMs)}
                </span>
                <span dir="auto" className="truncate">
                  {mark.kind === 'text' ? mark.text : t.tools.markArrow}
                </span>
              </button>
              <button
                type="button"
                aria-label={`${t.actions.delete} ${mark.kind === 'text' ? mark.text : t.tools.markArrow}`}
                onClick={() => onChange(marks.filter((other) => other !== mark))}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center text-[#98A0AD]"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={marks.length === 0} onClick={onSave} className={primaryButton}>
          {t.tools.markSave}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          {t.actions.cancel}
        </button>
      </div>
    </div>
  );
}
