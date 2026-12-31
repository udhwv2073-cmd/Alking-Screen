import { useEffect, useRef, useState, type RefObject } from 'react';
import { mapRecorderError } from '../recorder/stateMachine';
import type { VoiceoverApi } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';
import { ChoiceRow, panelClass, primaryButton, secondaryButton } from './EditPanels';

/** Records the user's voice while the clip plays silently, then adds it to a copy. */
export function VoiceoverPanel({
  t,
  api,
  videoRef,
  hasSound,
  onSave,
  onCancel,
}: {
  t: TranslationDictionary;
  api: VoiceoverApi;
  videoRef: RefObject<HTMLVideoElement | null>;
  hasSound: boolean;
  onSave: (originalVolume: number) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'ready'>('idle');
  const [originalVolume, setOriginalVolume] = useState(0.3);
  const [message, setMessage] = useState<string | null>(null);
  /** True while a recorded or running take belongs to this panel. */
  const ownsTake = useRef(false);

  const stop = async () => {
    videoRef.current?.pause();
    if (videoRef.current) videoRef.current.muted = false;
    const recorded = await api.stop().catch(() => false);
    ownsTake.current = recorded;
    setPhase(recorded ? 'ready' : 'idle');
    if (!recorded) setMessage(t.errors.mic_unavailable);
  };
  const stopRef = useRef(stop);
  stopRef.current = stop;

  const start = async () => {
    const video = videoRef.current;
    if (!video) return;
    setMessage(null);
    setPhase('starting');
    try {
      video.pause();
      video.currentTime = 0;
      video.muted = true;
      await api.start();
      ownsTake.current = true;
      setPhase('recording');
      await video.play();
    } catch (err) {
      video.muted = false;
      if (ownsTake.current) api.discard();
      ownsTake.current = false;
      setPhase('idle');
      setMessage(t.errors[mapRecorderError(err).code]);
    }
  };

  useEffect(() => {
    if (phase !== 'recording') return;
    const video = videoRef.current;
    const finish = () => void stopRef.current();
    // Android silences the microphone once the app is in the background.
    const finishWhenHidden = () => document.visibilityState === 'hidden' && finish();
    video?.addEventListener('ended', finish);
    document.addEventListener('visibilitychange', finishWhenHidden);
    return () => {
      video?.removeEventListener('ended', finish);
      document.removeEventListener('visibilitychange', finishWhenHidden);
    };
  }, [phase, videoRef]);

  useEffect(
    () => () => {
      if (ownsTake.current) api.discard();
    },
    [api],
  );

  return (
    <div className={panelClass}>
      <p className="text-xs leading-relaxed text-[#98A0AD]">
        {phase === 'ready' ? t.tools.voiceReady : t.tools.voiceHint}
      </p>
      {phase === 'ready' && hasSound && (
        <ChoiceRow
          label={t.tools.voiceReady}
          value={originalVolume}
          options={[
            { value: 0, label: t.tools.voiceMute },
            { value: 0.3, label: t.tools.voiceQuiet },
            { value: 1, label: t.tools.voiceFull },
          ]}
          onChange={setOriginalVolume}
        />
      )}
      {message && (
        <p role="alert" className="text-xs text-[#E5A93C]">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {phase === 'recording' ? (
          <button
            type="button"
            onClick={() => void stop()}
            className="min-h-[42px] rounded-xl bg-[#E5484D] px-4 text-xs font-semibold text-white"
          >
            {t.tools.voiceStop}
          </button>
        ) : (
          <>
            {phase === 'ready' && (
              <button
                type="button"
                onClick={() => {
                  // The edit takes the file over; closing this panel must not delete it.
                  ownsTake.current = false;
                  onSave(hasSound ? originalVolume : 1);
                }}
                className={primaryButton}
              >
                {t.tools.voiceSave}
              </button>
            )}
            <button
              type="button"
              disabled={phase === 'starting'}
              onClick={() => void start()}
              className={phase === 'ready' ? secondaryButton : primaryButton}
            >
              {phase === 'ready' ? t.tools.voiceRedo : t.tools.voiceStart}
            </button>
            <button type="button" onClick={onCancel} className={secondaryButton}>
              {t.actions.cancel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
