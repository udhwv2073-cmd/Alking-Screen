import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { BottomNav, type AppTab } from './components/BottomNav';
import { PhaseNotice } from './components/PhaseNotice';
import { RecorderHomeScreen } from './components/RecorderHomeScreen';
import { RecordingsPlaybackModal } from './components/RecordingsPlaybackModal';
import { RecordingsScreen } from './components/RecordingsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { TopBar } from './components/TopBar';
import { getLocaleConfig, TRANSLATIONS, type Locale } from './i18n/translations';
import type { RecordingMetadata } from './recorder/types';
import { useScreenRecorder } from './recorder/useScreenRecorder';

const LOCALE_STORAGE_KEY = 'alking_recorder_locale';

function loadInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'de' || saved === 'ar') return saved;
  } catch {
    // Ignore storage access errors in private sandboxes.
  }
  const browserLang = navigator.language?.slice(0, 2).toLowerCase();
  if (browserLang === 'de') return 'de';
  if (browserLang === 'ar') return 'ar';
  return 'en';
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const [activeTab, setActiveTab] = useState<AppTab>('record');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const localeConfig = getLocaleConfig(locale);
  const t = TRANSLATIONS[locale];
  const recorder = useScreenRecorder();
  const selectedRecording =
    recorder.recordings.find((item) => item.id === selectedId) ?? null;
  const isAndroidApp =
    recorder.capabilities.nativeBridgeDetected &&
    recorder.capabilities.platform === 'android';

  useEffect(() => {
    document.documentElement.lang = localeConfig.code;
    document.documentElement.dir = localeConfig.dir;
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage access errors.
    }
  }, [locale, localeConfig]);

  // Android's credential screen also hides the WebView, so it must not count as leaving the app.
  const [isUnlocked, setIsUnlocked] = useState(false);
  const authenticatingRef = useRef(false);
  const libraryLocked = isAndroidApp && recorder.settings.lockLibrary && !isUnlocked;

  useEffect(() => {
    const relock = () => {
      if (document.visibilityState === 'hidden' && !authenticatingRef.current) {
        setIsUnlocked(false);
      }
    };
    document.addEventListener('visibilitychange', relock);
    return () => document.removeEventListener('visibilitychange', relock);
  }, []);

  const showNotice = useCallback((message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice(message);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const handleShareRecording = useCallback(
    async (meta: RecordingMetadata) => {
      const outcome = await recorder.shareRecording(meta);
      if (outcome === 'shared') showNotice(t.recordings.sharedNotice);
      else if (outcome === 'downloaded') showNotice(t.recordings.downloadedNotice);
      else showNotice(t.recordings.shareFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  const handleDownloadRecording = useCallback(
    async (meta: RecordingMetadata) => {
      const ok = await recorder.downloadRecording(meta);
      if (ok) showNotice(t.recordings.downloadedNotice);
    },
    [recorder, showNotice, t.recordings.downloadedNotice],
  );

  const handleDeleteRecording = useCallback(
    async (id: string) => {
      const inGallery = recorder.recordings.find((item) => item.id === id)?.savedToGallery;
      const deleted = await recorder.deleteRecording(id);
      if (!deleted) showNotice(t.recordings.deleteFailedNotice);
      else showNotice(inGallery ? t.recordings.deletedKeptInGallery : t.recordings.deletedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  const confirmIdentity = useCallback(async () => {
    if (authenticatingRef.current) return false;
    authenticatingRef.current = true;
    const result = await recorder.authenticate(t.recordings.unlockTitle);
    authenticatingRef.current = false;
    if (!result.available) showNotice(t.settings.lockUnavailable);
    return result.success;
  }, [recorder, showNotice, t]);

  const handleToggleLibraryLock = useCallback(async () => {
    if (!(await confirmIdentity())) return;
    setIsUnlocked(true);
    recorder.updateSettings({ lockLibrary: !recorder.settings.lockLibrary });
  }, [confirmIdentity, recorder]);

  const handleToggleFloatingControls = useCallback(async () => {
    const ok = await recorder.setFloatingControls(!recorder.settings.floatingControls);
    if (!ok) showNotice(t.settings.overlayDenied);
  }, [recorder, showNotice, t.settings.overlayDenied]);

  const handleSaveToGallery = useCallback(
    async (id: string) => {
      const saved = await recorder.saveRecordingToGallery(id);
      showNotice(saved ? t.recordings.gallerySavedNotice : t.recordings.galleryFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  const handleRename = useCallback(
    async (id: string, title: string) => {
      const renamed = await recorder.renameRecording(id, title);
      if (!renamed) showNotice(t.recordings.renameFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  const handleTrim = useCallback(
    async (id: string, startMs: number, endMs: number) => {
      const trimmed = await recorder.trimRecording(id, startMs, endMs);
      showNotice(trimmed ? t.recordings.trimmedNotice : t.recordings.trimFailedNotice);
      if (trimmed) setSelectedId(null);
    },
    [recorder, showNotice, t.recordings],
  );

  const closePlayback = useCallback(() => setSelectedId(null), []);

  const isRecordingActive =
    recorder.state === 'recording' || recorder.state === 'paused';

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-x-hidden bg-[#06070B] text-[#F4F5F7]"
      data-locale={locale}
      data-dir={localeConfig.dir}
      data-tab={activeTab}
    >
      <TopBar t={t} locale={locale} onChangeLocale={setLocale} />

      <PhaseNotice message={notice} />

      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {activeTab === 'record' && (
          <RecorderHomeScreen
            previewVideoRef={recorder.previewVideoRef}
            state={recorder.state}
            error={recorder.error}
            elapsedMs={recorder.elapsedMs}
            recordedBytes={recorder.recordedBytes}
            countdownRemaining={recorder.countdownRemaining}
            settings={recorder.settings}
            capabilities={recorder.capabilities}
            activeAudioStatus={recorder.activeAudioStatus}
            recentlyCompletedRecording={recorder.recentlyCompletedRecording}
            t={t}
            onStartRecording={recorder.startRecordingFlow}
            onStopRecording={() => void recorder.stopRecording()}
            onPauseRecording={recorder.pauseRecording}
            onResumeRecording={recorder.resumeRecording}
            onCancelCountdown={recorder.cancelCountdown}
            onToggleMicrophone={() =>
              recorder.updateSettings({
                includeMicrophone: !recorder.settings.includeMicrophone,
              })
            }
            onOpenSettings={() => setActiveTab('settings')}
            onOpenRecordings={() => setActiveTab('recordings')}
            onDismissCompleted={recorder.dismissCompletedNotice}
          />
        )}

        {activeTab === 'recordings' && libraryLocked && (
          <main className="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-6 text-center">
            <Lock className="h-8 w-8 text-[#E5A93C]" strokeWidth={1.65} />
            <h1 className="mt-4 text-lg font-semibold">{t.recordings.unlockTitle}</h1>
            <button
              type="button"
              onClick={() => void confirmIdentity().then((ok) => ok && setIsUnlocked(true))}
              className="mt-6 min-h-[44px] rounded-xl bg-[#F4F5F7] px-6 text-sm font-semibold text-[#06070B]"
            >
              {t.actions.unlock}
            </button>
          </main>
        )}

        {activeTab === 'recordings' && !libraryLocked && (
          <RecordingsScreen
            t={t}
            locale={locale}
            recordings={recorder.recordings}
            trash={recorder.trash}
            onRestore={(id) => void recorder.restoreRecording(id)}
            onPurge={(id) => void recorder.purgeRecording(id)}
            isLoading={recorder.isLoadingRecordings}
            loadError={recorder.recordingsError}
            onRetryLoad={() => void recorder.refreshRecordings()}
            onGoToRecord={() => setActiveTab('record')}
            onPlay={(meta) => setSelectedId(meta.id)}
            onSaveToGallery={
              isAndroidApp ? (id) => void handleSaveToGallery(id) : undefined
            }
            onShare={(meta) => void handleShareRecording(meta)}
            onDownload={(meta) => void handleDownloadRecording(meta)}
            onDelete={(id) => void handleDeleteRecording(id)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            t={t}
            settings={recorder.settings}
            capabilities={recorder.capabilities}
            recordings={recorder.recordings}
            events={recorder.events}
            onUpdateSettings={recorder.updateSettings}
            onToggleFloatingControls={() => void handleToggleFloatingControls()}
            onToggleLibraryLock={() => void handleToggleLibraryLock()}
          />
        )}
      </div>

      <BottomNav
        t={t}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        recordingsCount={recorder.recordings.length}
        isRecording={isRecordingActive}
      />

      <RecordingsPlaybackModal
        recording={libraryLocked ? null : selectedRecording}
        t={t}
        locale={locale}
        onClose={closePlayback}
        onRename={(id, title) => void handleRename(id, title)}
        onTrim={isAndroidApp ? handleTrim : undefined}
        onSaveToGallery={isAndroidApp ? (id) => void handleSaveToGallery(id) : undefined}
        onLoadUrl={recorder.loadRecordingObjectUrl}
        onShare={(meta) => void handleShareRecording(meta)}
        onDownload={(meta) => void handleDownloadRecording(meta)}
        onDelete={(id) => void handleDeleteRecording(id)}
      />
    </div>
  );
}
