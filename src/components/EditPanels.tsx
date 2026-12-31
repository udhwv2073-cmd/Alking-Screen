import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { containRect, cropRegion, regionFromPoints } from '../recorder/config';
import type { FrameRegion } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

export const primaryButton =
  'min-h-[42px] rounded-xl bg-[#E5A93C] px-4 text-xs font-semibold text-[#06070B] disabled:opacity-50';
export const secondaryButton =
  'min-h-[42px] rounded-xl border border-white/10 px-4 text-xs font-medium text-[#F4F5F7] disabled:opacity-50';
export const panelClass = 'mt-4 space-y-3 rounded-xl border border-white/10 bg-[#151821] p-4';

export interface FramePoint {
  x: number;
  y: number;
}

/** Covers the letterboxed picture inside the video box, and reports touches as fractions of it. */
export function FrameLayer({
  label,
  videoWidth,
  videoHeight,
  onDown,
  onMove,
  onUp,
  children,
}: {
  label: string;
  videoWidth: number;
  videoHeight: number;
  onDown: (point: FramePoint) => void;
  onMove: (point: FramePoint) => void;
  onUp: (point: FramePoint | null) => void;
  children: (size: { width: number; height: number }) => ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState<ReturnType<typeof containRect> | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () =>
      setFrame(containRect(box.clientWidth, box.clientHeight, videoWidth, videoHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [videoHeight, videoWidth]);

  const pointIn = (event: PointerEvent): FramePoint => {
    const box = boxRef.current!.getBoundingClientRect();
    return {
      x: (event.clientX - box.left - frame!.left) / frame!.width,
      y: (event.clientY - box.top - frame!.top) / frame!.height,
    };
  };

  return (
    <div
      ref={boxRef}
      role="application"
      aria-label={label}
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onDown(pointIn(event));
      }}
      onPointerMove={(event) => onMove(pointIn(event))}
      onPointerUp={(event) => onUp(pointIn(event))}
      onPointerCancel={() => onUp(null)}
    >
      {frame && (
        <div className="absolute overflow-hidden" style={frame}>
          {children(frame)}
        </div>
      )}
    </div>
  );
}

/**
 * Chooses a part of the picture: by dragging a rectangle, or with a fixed `aspect` by moving the
 * largest frame of that shape. `keep` darkens what will be lost instead of what is selected.
 */
export function RegionPicker({
  label,
  videoWidth,
  videoHeight,
  region,
  aspect,
  keep = false,
  onChange,
}: {
  label: string;
  videoWidth: number;
  videoHeight: number;
  region: FrameRegion | null;
  aspect?: number;
  keep?: boolean;
  onChange: (region: FrameRegion | null) => void;
}) {
  const [origin, setOrigin] = useState<FramePoint | null>(null);
  const select = (from: FramePoint, to: FramePoint) =>
    onChange(aspect ? cropRegion(videoWidth, videoHeight, aspect, to) : regionFromPoints(from, to));

  return (
    <FrameLayer
      label={label}
      videoWidth={videoWidth}
      videoHeight={videoHeight}
      onDown={(point) => {
        setOrigin(point);
        select(point, point);
      }}
      onMove={(point) => origin && select(origin, point)}
      onUp={() => setOrigin(null)}
    >
      {() =>
        region && (
          <div
            className={`absolute border-2 border-[#E5A93C] ${keep ? 'shadow-[0_0_0_9999px_rgba(0,0,0,0.7)]' : 'bg-black/70'}`}
            style={{
              left: `${region.left * 100}%`,
              top: `${region.top * 100}%`,
              width: `${region.width * 100}%`,
              height: `${region.height * 100}%`,
            }}
          />
        )
      }
    </FrameLayer>
  );
}

/** One choice out of a few, for example a shape or a colour. */
export function ChoiceRow<T extends string | number>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode; name?: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          aria-label={option.name}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-[42px] min-w-[42px] rounded-xl border px-3 text-xs font-medium disabled:opacity-50 ${
            option.value === value
              ? 'border-[#E5A93C] bg-[#E5A93C]/12 text-[#F4F5F7]'
              : 'border-white/10 text-[#98A0AD]'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function EditActions({
  t,
  hint,
  actions,
  children,
  onCancel,
}: {
  t: TranslationDictionary;
  hint: string;
  actions: { label: string; disabled?: boolean; run: () => void }[];
  children?: ReactNode;
  onCancel: () => void;
}) {
  return (
    <div className={panelClass}>
      <p className="text-xs leading-relaxed text-[#98A0AD]">{hint}</p>
      {children}
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            disabled={action.disabled}
            onClick={action.run}
            className={primaryButton}
          >
            {action.label}
          </button>
        ))}
        <button type="button" onClick={onCancel} className={secondaryButton}>
          {t.actions.cancel}
        </button>
      </div>
    </div>
  );
}
