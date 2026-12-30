import { useRef, useState, type PointerEvent } from 'react';
import { containRect, regionFromPoints } from '../recorder/config';
import type { HiddenRegion } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

const primaryButton =
  'min-h-[42px] rounded-xl bg-[#E5A93C] px-4 text-xs font-semibold text-[#06070B] disabled:opacity-50';
const secondaryButton =
  'min-h-[42px] rounded-xl border border-white/10 px-4 text-xs font-medium text-[#F4F5F7] disabled:opacity-50';

/** Drag on top of the letterboxed video to choose the area to hide. */
export function RegionPicker({
  label,
  videoWidth,
  videoHeight,
  region,
  onChange,
}: {
  label: string;
  videoWidth: number;
  videoHeight: number;
  region: HiddenRegion | null;
  onChange: (region: HiddenRegion | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);

  const pointIn = (event: PointerEvent) => {
    const box = boxRef.current!.getBoundingClientRect();
    const frame = containRect(box.width, box.height, videoWidth, videoHeight);
    return {
      x: (event.clientX - box.left - frame.left) / frame.width,
      y: (event.clientY - box.top - frame.top) / frame.height,
    };
  };

  const box = boxRef.current?.getBoundingClientRect();
  const frame = box && containRect(box.width, box.height, videoWidth, videoHeight);

  return (
    <div
      ref={boxRef}
      role="application"
      aria-label={label}
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setOrigin(pointIn(event));
        onChange(null);
      }}
      onPointerMove={(event) => {
        if (origin) onChange(regionFromPoints(origin, pointIn(event)));
      }}
      onPointerUp={() => setOrigin(null)}
      onPointerCancel={() => setOrigin(null)}
    >
      {region && frame && (
        <div
          className="absolute border-2 border-[#E5A93C] bg-black/70"
          style={{
            left: frame.left + region.left * frame.width,
            top: frame.top + region.top * frame.height,
            width: region.width * frame.width,
            height: region.height * frame.height,
          }}
        />
      )}
    </div>
  );
}

export function EditActions({
  t,
  hint,
  busy,
  actions,
  onCancel,
}: {
  t: TranslationDictionary;
  hint: string;
  busy: boolean;
  actions: { label: string; disabled?: boolean; run: () => void }[];
  onCancel: () => void;
}) {
  return (
    <div className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#151821] p-4">
      <p role="status" className="text-xs leading-relaxed text-[#98A0AD]">
        {busy ? t.recordings.editing : hint}
      </p>
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            disabled={busy || action.disabled}
            onClick={action.run}
            className={primaryButton}
          >
            {action.label}
          </button>
        ))}
        <button type="button" disabled={busy} onClick={onCancel} className={secondaryButton}>
          {t.actions.cancel}
        </button>
      </div>
    </div>
  );
}
