import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { BottomNav, type AppTab } from './components/BottomNav';
import { EditProgressBar } from './components/EditProgressBar';
import { PhaseNotice } from './components/PhaseNotice';
import { RecorderHomeScreen } from './components/RecorderHomeScreen';
import { RecordingsPlaybackModal } from './components/RecordingsPlaybackModal';
import { RecordingsScreen } from './components/RecordingsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { TopBar } from './components/TopBar';
import { UpdateDialog } from './components/UpdateDialog';
import { markWelcomeSeen, shouldShowWelcome, WelcomeDialog } from './components/WelcomeDialog';
import { translateMessage } from './i18n/messages';
import { getLocaleConfig, TRANSLATIONS, type Locale } from './i18n/translations';
import { fetchUpdate, isUpdateSnoozed, snoozeUpdate, type AppUpdate } from './recorder/appUpdate';
import { RECORDING_PRESETS } from './recorder/config';
import { detectNativeRecorderBridge } from './recorder/nativeBridge';
import type { EditRequest, RecordingMetadata } from './recorder/types';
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

  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [batteryUnrestricted, setBatteryUnrestricted] = useState<boolean | null>(null);
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [updatePercent, setUpdatePercent] = useState<number | null>(null);
  const [showWelcome, setShowWelcome] = useState(shouldShowWelcome);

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

  useEffect(() => {
    if (recorder.recoveredCount > 0) showNotice(t.recordings.recoveredNotice);
    // Only new recoveries matter, not a change of language.
  }, [recorder.recoveredCount]);

  // Tells the user why a recording ended by itself.
  const interruption = recorder.events.find((event) => event.type === 'interruption');
  useEffect(() => {
    if (interruption) showNotice(translateMessage(interruption.message, locale));
  }, [interruption?.id]);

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

  const handleShareMany = useCallback(
    async (items: RecordingMetadata[]) => {
      const outcome = await recorder.shareRecordings(items);
      if (outcome === 'shared') showNotice(t.recordings.sharedNotice);
      else if (outcome === 'downloaded') showNotice(t.recordings.downloadedNotice);
      else showNotice(t.recordings.shareFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  const handleDeleteMany = useCallback(
    async (ids: string[]) => {
      const complete = await recorder.deleteRecordings(ids);
      showNotice(complete ? t.recordings.deletedManyNotice : t.recordings.deleteFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

  useEffect(() => {
    if (!isAndroidApp) return;
    const plugin = detectNativeRecorderBridge().plugin;
    void (async () => {
      try {
        const native = await plugin?.getCapabilities();
        setBatteryUnrestricted(native?.batteryUnrestricted ?? null);
        const version = native?.appVersion;
        if (!version) return;
        setAppVersion(version);
        const found = await fetchUpdate(version);
        if (found && !isUpdateSnoozed(found.version)) setUpdate(found);
      } catch {
        // Offline or rate limited: stay quiet and check again on the next start.
      }
    })();
    const listener = plugin?.addListener?.('updateProgress', ({ percent }) =>
      setUpdatePercent(percent),
    );
    return () => void listener?.then((handle) => handle.remove()).catch(() => {});
  }, [isAndroidApp]);

  const checkForUpdate = useCallback(async () => {
    if (!appVersion) return;
    try {
      const found = await fetchUpdate(appVersion);
      if (found) setUpdate(found);
      else showNotice(t.update.upToDate);
    } catch {
      showNotice(t.update.checkFailed);
    }
  }, [appVersion, showNotice, t.update]);

  const openBatterySettings = useCallback(async () => {
    const result = await detectNativeRecorderBridge()
      .plugin?.openBatterySettings?.()
      .catch(() => null);
    if (result) setBatteryUnrestricted(result.unrestricted);
  }, []);

  const installUpdate = useCallback(async () => {
    if (!update) return;
    setUpdatePercent(0);
    try {
      const { url, sha256 } = update;
      const result = await detectNativeRecorderBridge().plugin?.installUpdate?.({ url, sha256 });
      if (result?.status === 'installing') setUpdate(null);
      else showNotice(result?.status === 'busy' ? t.update.busy : t.update.permissionNeeded);
    } catch {
      showNotice(t.update.failed);
    }
    setUpdatePercent(null);
  }, [showNotice, t.update, update]);

  const postponeUpdate = useCallback(() => {
    if (update) snoozeUpdate(update.version);
    setUpdate(null);
  }, [update]);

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

  const handleToggleOverlay = useCallback(
    async (key: 'floatingControls' | 'cameraBubble') => {
      const ok = await recorder.setOverlay(key, !recorder.settings[key]);
      if (!ok) showNotice(t.settings.overlayDenied);
    },
    [recorder, showNotice, t.settings.overlayDenied],
  );

  const handleEdit = useCallback(
    async (request: EditRequest) => {
      // The work goes on in the background, so nothing keeps the user in this window.
      setSelectedId(null);
      const problem = await recorder.editRecordings(request);
      showNotice(problem ? t.errors[problem] : t.recordings.editedNotice);
    },
    [recorder, showNotice, t],
  );

  const handleExportGif = useCallback(
    async (id: string, startMs: number, endMs: number) => {
      const ok = await recorder.exportGif(id, startMs, endMs);
      showNotice(ok ? t.recordings.gifSavedNotice : t.recordings.gifFailedNotice);
    },
    [recorder, showNotice, t.recordings],
  );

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
            onSelectPreset={(id) => recorder.updateSettings(RECORDING_PRESETS[id])}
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
            onKeepInApp={
              isAndroidApp && recorder.settings.saveToGallery && !recorder.settings.keepAppCopy
                ? () => recorder.updateSettings({ keepAppCopy: true })
                : undefined
            }
            onMerge={isAndroidApp ? handleEdit : undefined}
            onShareMany={handleShareMany}
            onDeleteMany={handleDeleteMany}
            onRestore={(id) => void recorder.restoreRecording(id)}
            onPurge={(id) => void recorder.purgeRecording(id)}
            isLoading={recorder.isLoadingRecordings}
            loadError={recorder.recordingsError && t.errors[recorder.recordingsError]}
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
            locale={locale}
            onShowWelcome={() => setShowWelcome(true)}
            settings={recorder.settings}
            capabilities={recorder.capabilities}
            recordings={recorder.recordings}
            events={recorder.events}
            onUpdateSettings={recorder.updateSettings}
            onToggleOverlay={(key) => void handleToggleOverlay(key)}
            onToggleLibraryLock={() => void handleToggleLibraryLock()}
            batteryUnrestricted={batteryUnrestricted}
            onOpenBatterySettings={() => void openBatterySettings()}
            appVersion={appVersion}
            onCheckForUpdate={appVersion ? () => void checkForUpdate() : undefined}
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

      {/* Never interrupts a recording; the dialog appears once the recorder is idle again. */}
      {update && recorder.state === 'idle' && !showWelcome && (
        <UpdateDialog
          t={t}
          update={update}
          percent={updatePercent}
          onUpdate={() => void installUpdate()}
          onLater={postponeUpdate}
        />
      )}

      {recorder.editProgress && !selectedRecording && (
        <EditProgressBar t={t} progress={recorder.editProgress} onCancel={recorder.cancelEdit} />
      )}

      {showWelcome && (
        <WelcomeDialog
          t={t}
          isAndroidApp={isAndroidApp}
          onClose={() => {
            markWelcomeSeen();
            setShowWelcome(false);
          }}
        />
      )}

      <RecordingsPlaybackModal
        recording={libraryLocked ? null : selectedRecording}
        t={t}
        locale={locale}
        onClose={closePlayback}
        onRename={(id, title) => void handleRename(id, title)}
        onTrim={isAndroidApp ? handleTrim : undefined}
        onEdit={isAndroidApp ? handleEdit : undefined}
        onExportGif={isAndroidApp ? handleExportGif : undefined}
        captionApi={isAndroidApp ? recorder.captionApi : undefined}
        voiceoverApi={isAndroidApp ? recorder.voiceoverApi : undefined}
        onSaveToGallery={isAndroidApp ? (id) => void handleSaveToGallery(id) : undefined}
        onLoadUrl={recorder.loadRecordingObjectUrl}
        onShare={(meta) => void handleShareRecording(meta)}
        onDownload={(meta) => void handleDownloadRecording(meta)}
        onDelete={(id) => void handleDeleteRecording(id)}
      />
    </div>
  );
}
