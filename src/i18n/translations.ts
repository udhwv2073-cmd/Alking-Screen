import type { ScreenRecorderState } from '../recorder/types';

export type Locale = 'en' | 'de' | 'ar';

export interface LocaleConfig {
  code: Locale;
  shortLabel: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const LOCALES: readonly LocaleConfig[] = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English', dir: 'ltr' },
  { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', dir: 'ltr' },
  { code: 'ar', shortLabel: 'AR', nativeName: 'العربية', dir: 'rtl' },
] as const;

export interface TranslationDictionary {
  brand: string;
  brandTag: string;
  nav: {
    label: string;
    record: string;
    recordings: string;
    settings: string;
  };
  actions: {
    language: string;
    close: string;
    start: string;
    stop: string;
    pause: string;
    resume: string;
    cancel: string;
    retry: string;
    refresh: string;
    play: string;
    share: string;
    download: string;
    delete: string;
    confirmDelete: string;
    openSettings: string;
    viewRecordings: string;
    startFirstRecording: string;
  };
  states: Record<ScreenRecorderState, string>;
  home: {
    title: string;
    subtitle: string;
    readyBadge: string;
    completedTitle: string;
    completedSaved: string;
    countdownLabel: string;
    previewLabel: string;
    mobileBrowserTitle: string;
    mobileBrowserBody: string;
    unsupportedTitle: string;
    unsupportedBody: string;
    lowStorageWarning: string;
    pauseUnavailable: string;
    iosBroadcastNote: string;
    freeStorageLabel: string;
    storageUnknown: string;
    quickConfigTitle: string;
    quickResLabel: string;
    quickAudioLabel: string;
    quickCountdownLabel: string;
    quickStorageLabel: string;
    micToggleLabel: string;
    micOn: string;
    micOff: string;
    androidInternalNote: string;
    audioNone: string;
    audioMic: string;
    audioInternal: string;
    audioBoth: string;
    audioRecorded: string;
  };
  recordings: {
    title: string;
    subtitle: string;
    loadingTitle: string;
    errorTitle: string;
    emptyTitle: string;
    emptyBody: string;
    countLabel: string;
    sharedNotice: string;
    downloadedNotice: string;
    shareFailedNotice: string;
    deletedNotice: string;
    deleteFailedNotice: string;
    playbackUnavailable: string;
    loadingPlayback: string;
    metaResolution: string;
    metaDuration: string;
    metaSize: string;
    metaAudio: string;
    metaDate: string;
    portrait: string;
    landscape: string;
  };
  settings: {
    title: string;
    subtitle: string;
    videoSection: string;
    resolution: string;
    auto: string;
    fps: string;
    quality: string;
    qualityStandard: string;
    qualityHigh: string;
    qualityUltra: string;
    countdown: string;
    countdownOff: string;
    secondsSuffix: string;
    audioSection: string;
    microphone: string;
    microphoneDesc: string;
    internalAudio: string;
    internalAudioDesc: string;
    androidInternalHint: string;
    storageSection: string;
    availableSpaceLabel: string;
    libraryUsageLabel: string;
    capabilitiesSection: string;
    engineLabel: string;
    fullDeviceLabel: string;
    pauseResumeLabel: string;
    internalAudioSupportLabel: string;
    localStorageLabel: string;
    supported: string;
    unavailable: string;
    nativeRequired: string;
    logSection: string;
    emptyLog: string;
    appInfoSection: string;
    appVersionLabel: string;
    companyLabel: string;
    privacyNote: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  en: {
    brand: 'Alking',
    brandTag: 'Screen',
    nav: {
      label: 'Primary navigation',
      record: 'Record',
      recordings: 'Recordings',
      settings: 'Settings',
    },
    actions: {
      language: 'Language',
      close: 'Close',
      start: 'Start recording',
      stop: 'Stop recording',
      pause: 'Pause',
      resume: 'Resume',
      cancel: 'Cancel',
      retry: 'Try again',
      refresh: 'Refresh',
      play: 'Play',
      share: 'Share',
      download: 'Download',
      delete: 'Delete',
      confirmDelete: 'Confirm delete',
      openSettings: 'Video & audio settings',
      viewRecordings: 'Open library',
      startFirstRecording: 'Go to recorder',
    },
    states: {
      idle: 'Ready to record',
      countdown: 'Starting in',
      requesting_consent: 'Waiting for system consent',
      recording: 'Recording',
      paused: 'Paused',
      stopping: 'Finalizing recording',
      saving: 'Saving locally',
      error: 'Recording error',
    },
    home: {
      title: 'Screen recorder',
      subtitle: 'Consent-based capture stored directly on this device.',
      readyBadge: 'Ready',
      completedTitle: 'Completed',
      completedSaved: 'Recording finalized and saved locally.',
      countdownLabel: 'Tap cancel to abort before capture begins.',
      previewLabel: 'Live capture preview',
      mobileBrowserTitle: 'Native app required for full-device recording',
      mobileBrowserBody:
        'Mobile browsers cannot record other apps. Build with the included Android MediaProjection Capacitor module for full-screen capture.',
      unsupportedTitle: 'Screen capture unavailable here',
      unsupportedBody:
        'This browser does not expose getDisplayMedia and MediaRecorder. Use a supported desktop browser or the native Android build.',
      lowStorageWarning:
        'Low local storage detected. Free up space before starting a long recording.',
      pauseUnavailable: 'Pause and resume are not supported on this platform.',
      iosBroadcastNote:
        'Stop recording from the system status bar indicator or Control Center.',
      freeStorageLabel: 'free',
      storageUnknown: 'OS managed',
      quickConfigTitle: 'Capture configuration',
      quickResLabel: 'Video',
      quickAudioLabel: 'Audio',
      quickCountdownLabel: 'Countdown',
      quickStorageLabel: 'Free space',
      micToggleLabel: 'Microphone',
      micOn: 'On',
      micOff: 'Off',
      androidInternalNote:
        'Android internal audio is unavailable in this build and remains off.',
      audioNone: 'Muted',
      audioMic: 'Mic',
      audioInternal: 'System',
      audioBoth: 'System + Mic',
      audioRecorded: 'Audio',
    },
    recordings: {
      title: 'Recordings',
      subtitle: 'Stored locally on your device. No automatic uploads.',
      loadingTitle: 'Loading recordings…',
      errorTitle: 'Unable to load recordings',
      emptyTitle: 'No recordings yet',
      emptyBody:
        'Completed screen captures appear here with preview frames, duration, local playback, sharing, and safe deletion.',
      countLabel: 'clips',
      sharedNotice: 'Recording shared.',
      downloadedNotice: 'Recording downloaded locally.',
      shareFailedNotice: 'Sharing was cancelled or unavailable.',
      deletedNotice: 'Recording deleted.',
      deleteFailedNotice: 'Unable to delete recording.',
      playbackUnavailable: 'Playback is unavailable for this recording on this device.',
      loadingPlayback: 'Preparing video playback…',
      metaResolution: 'Resolution',
      metaDuration: 'Duration',
      metaSize: 'File size',
      metaAudio: 'Audio',
      metaDate: 'Recorded',
      portrait: 'Portrait',
      landscape: 'Landscape',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Capture quality, audio consent, local storage, and engine diagnostics.',
      videoSection: 'Video capture',
      resolution: 'Resolution',
      auto: 'Auto',
      fps: 'Frame rate',
      quality: 'Bitrate preset',
      qualityStandard: 'Standard',
      qualityHigh: 'High',
      qualityUltra: 'Ultra',
      countdown: 'Pre-roll countdown',
      countdownOff: 'Off',
      secondsSuffix: 's',
      audioSection: 'Audio & consent',
      microphone: 'Microphone audio',
      microphoneDesc: 'Requests explicit microphone permission before recording starts.',
      internalAudio: 'Internal device audio',
      internalAudioDesc:
        'Captured only where the OS and source app allow it. Protected content stays muted.',
      androidInternalHint:
        'Android MediaProjection captures video and optional microphone audio. Internal audio capture is not enabled in this release.',
      storageSection: 'Storage & library',
      availableSpaceLabel: 'Available device space',
      libraryUsageLabel: 'Saved clips footprint',
      capabilitiesSection: 'Engine capabilities',
      engineLabel: 'Active engine',
      fullDeviceLabel: 'Full-device capture',
      pauseResumeLabel: 'Pause / resume',
      internalAudioSupportLabel: 'Internal audio',
      localStorageLabel: 'Local storage',
      supported: 'Supported',
      unavailable: 'Unavailable',
      nativeRequired: 'Requires native Android app',
      logSection: 'Session log',
      emptyLog: 'No recording events logged yet.',
      appInfoSection: 'Application',
      appVersionLabel: 'Build phase',
      companyLabel: 'Developer',
      privacyNote:
        'Recording never starts silently. Explicit OS consent is required before every capture, system indicators remain visible, and all videos stay local.',
    },
  },
  de: {
    brand: 'Alking',
    brandTag: 'Screen',
    nav: {
      label: 'Hauptnavigation',
      record: 'Aufnehmen',
      recordings: 'Aufnahmen',
      settings: 'Einstellungen',
    },
    actions: {
      language: 'Sprache',
      close: 'Schließen',
      start: 'Aufnahme starten',
      stop: 'Aufnahme stoppen',
      pause: 'Pause',
      resume: 'Fortsetzen',
      cancel: 'Abbrechen',
      retry: 'Erneut versuchen',
      refresh: 'Aktualisieren',
      play: 'Abspielen',
      share: 'Teilen',
      download: 'Speichern',
      delete: 'Löschen',
      confirmDelete: 'Löschen bestätigen',
      openSettings: 'Video- & Audioeinstellungen',
      viewRecordings: 'Mediathek öffnen',
      startFirstRecording: 'Zur Aufnahme',
    },
    states: {
      idle: 'Bereit zur Aufnahme',
      countdown: 'Start in',
      requesting_consent: 'Warte auf Systemfreigabe',
      recording: 'Aufnahme läuft',
      paused: 'Pausiert',
      stopping: 'Aufnahme wird beendet',
      saving: 'Lokal gespeichert',
      error: 'Aufnahmefehler',
    },
    home: {
      title: 'Bildschirmaufnahme',
      subtitle: 'Aufnahme mit Einwilligung, direkt auf diesem Gerät gespeichert.',
      readyBadge: 'Bereit',
      completedTitle: 'Abgeschlossen',
      completedSaved: 'Aufnahme finalisiert und lokal gespeichert.',
      countdownLabel: 'Abbrechen tippen, um vor dem Start zu stoppen.',
      previewLabel: 'Live-Vorschau der Aufnahme',
      mobileBrowserTitle: 'Native App für systemweite Aufnahme erforderlich',
      mobileBrowserBody:
        'Mobile Browser können keine anderen Apps aufnehmen. Nutze das enthaltene Android MediaProjection-Modul über Capacitor.',
      unsupportedTitle: 'Bildschirmaufnahme hier nicht verfügbar',
      unsupportedBody:
        'Dieser Browser stellt getDisplayMedia und MediaRecorder nicht bereit. Nutze einen unterstützten Desktop-Browser oder die native Android-App.',
      lowStorageWarning:
        'Wenig freier Speicher erkannt. Vor langen Aufnahmen Platz freigeben.',
      pauseUnavailable: 'Pause und Fortsetzen werden auf dieser Plattform nicht unterstützt.',
      iosBroadcastNote:
        'Aufnahme über die Statusleiste oder das Kontrollzentrum beenden.',
      freeStorageLabel: 'frei',
      storageUnknown: 'Vom System verwaltet',
      quickConfigTitle: 'Aufnahme-Setup',
      quickResLabel: 'Video',
      quickAudioLabel: 'Audio',
      quickCountdownLabel: 'Countdown',
      quickStorageLabel: 'Freier Speicher',
      micToggleLabel: 'Mikrofon',
      micOn: 'Ein',
      micOff: 'Aus',
      androidInternalNote:
        'Internes Audio ist unter Android in dieser Version deaktiviert.',
      audioNone: 'Stumm',
      audioMic: 'Mikrofon',
      audioInternal: 'System',
      audioBoth: 'System + Mikro',
      audioRecorded: 'Audio',
    },
    recordings: {
      title: 'Aufnahmen',
      subtitle: 'Lokal auf diesem Gerät gespeichert. Keine automatischen Uploads.',
      loadingTitle: 'Aufnahmen werden geladen…',
      errorTitle: 'Aufnahmen konnten nicht geladen werden',
      emptyTitle: 'Noch keine Aufnahmen',
      emptyBody:
        'Abgeschlossene Bildschirmaufnahmen erscheinen hier mit Vorschau, Dauer, Wiedergabe, Teilen und sicherem Löschen.',
      countLabel: 'Clips',
      sharedNotice: 'Aufnahme geteilt.',
      downloadedNotice: 'Aufnahme lokal heruntergeladen.',
      shareFailedNotice: 'Teilen abgebrochen oder nicht verfügbar.',
      deletedNotice: 'Aufnahme gelöscht.',
      deleteFailedNotice: 'Aufnahme konnte nicht gelöscht werden.',
      playbackUnavailable: 'Die Wiedergabe dieser Aufnahme ist auf diesem Gerät nicht verfügbar.',
      loadingPlayback: 'Wiedergabe wird vorbereitet…',
      metaResolution: 'Auflösung',
      metaDuration: 'Dauer',
      metaSize: 'Dateigröße',
      metaAudio: 'Audio',
      metaDate: 'Aufgenommen',
      portrait: 'Hochformat',
      landscape: 'Querformat',
    },
    settings: {
      title: 'Einstellungen',
      subtitle: 'Aufnahmequalität, Audiofreigabe, Speicher und Gerätefunktionen.',
      videoSection: 'Videoaufnahme',
      resolution: 'Auflösung',
      auto: 'Auto',
      fps: 'Bildrate',
      quality: 'Bitraten-Preset',
      qualityStandard: 'Standard',
      qualityHigh: 'Hoch',
      qualityUltra: 'Ultra',
      countdown: 'Countdown',
      countdownOff: 'Aus',
      secondsSuffix: 's',
      audioSection: 'Audio & Freigabe',
      microphone: 'Mikrofon-Audio',
      microphoneDesc: 'Fragt vor der Aufnahme eine ausdrückliche Mikrofonberechtigung an.',
      internalAudio: 'Internes Geräteaudio',
      internalAudioDesc:
        'Nur verfügbar, wenn Betriebssystem und Quell-App es erlauben. Geschützte Inhalte bleiben stumm.',
      androidInternalHint:
        'Android MediaProjection erfasst Video und optionales Mikrofon-Audio. Interne Systemaudio-Aufnahme ist in diesem Release deaktiviert.',
      storageSection: 'Speicher & Mediathek',
      availableSpaceLabel: 'Verfügbarer Gerätespeicher',
      libraryUsageLabel: 'Größe gespeicherter Clips',
      capabilitiesSection: 'Gerätefunktionen',
      engineLabel: 'Aktive Engine',
      fullDeviceLabel: 'Systemweite Aufnahme',
      pauseResumeLabel: 'Pause / Fortsetzen',
      internalAudioSupportLabel: 'Internes Audio',
      localStorageLabel: 'Lokaler Speicher',
      supported: 'Unterstützt',
      unavailable: 'Nicht verfügbar',
      nativeRequired: 'Erfordert native Android-App',
      logSection: 'Sitzungsprotokoll',
      emptyLog: 'Noch keine Ereignisse erfasst.',
      appInfoSection: 'Anwendung',
      appVersionLabel: 'Release-Phase',
      companyLabel: 'Entwickler',
      privacyNote:
        'Aufnahmen starten niemals heimlich. Vor jeder Aufnahme ist eine Systemfreigabe nötig, Systemindikatoren bleiben sichtbar und Dateien bleiben lokal.',
    },
  },
  ar: {
    brand: 'ألكينغ',
    brandTag: 'للشاشة',
    nav: {
      label: 'التنقل الرئيسي',
      record: 'تسجيل',
      recordings: 'التسجيلات',
      settings: 'الإعدادات',
    },
    actions: {
      language: 'اللغة',
      close: 'إغلاق',
      start: 'بدء التسجيل',
      stop: 'إيقاف التسجيل',
      pause: 'إيقاف مؤقت',
      resume: 'استئناف',
      cancel: 'إلغاء',
      retry: 'إعادة المحاولة',
      refresh: 'تحديث',
      play: 'تشغيل',
      share: 'مشاركة',
      download: 'تنزيل',
      delete: 'حذف',
      confirmDelete: 'تأكيد الحذف',
      openSettings: 'إعدادات الفيديو والصوت',
      viewRecordings: 'فتح المكتبة',
      startFirstRecording: 'الانتقال للمسجّل',
    },
    states: {
      idle: 'جاهز للتسجيل',
      countdown: 'يبدأ خلال',
      requesting_consent: 'بانتظار موافقة النظام',
      recording: 'جاري التسجيل',
      paused: 'متوقف مؤقتًا',
      stopping: 'جاري إنهاء التسجيل',
      saving: 'جاري الحفظ محليًا',
      error: 'خطأ في التسجيل',
    },
    home: {
      title: 'مسجّل الشاشة',
      subtitle: 'التقاط بموافقة صريحة وحفظ محلي مباشرة على هذا الجهاز.',
      readyBadge: 'جاهز',
      completedTitle: 'مكتمل',
      completedSaved: 'تم إنهاء التسجيل وحفظه محليًا.',
      countdownLabel: 'اضغط إلغاء لإيقاف العد قبل بدء الالتقاط.',
      previewLabel: 'معاينة التسجيل المباشر',
      mobileBrowserTitle: 'يتطلب تطبيقًا أصليًا لتسجيل الجهاز بالكامل',
      mobileBrowserBody:
        'لا تستطيع متصفحات الهواتف تسجيل التطبيقات الأخرى. استخدم حزمة Android MediaProjection المرفقة عبر Capacitor.',
      unsupportedTitle: 'تسجيل الشاشة غير متاح هنا',
      unsupportedBody:
        'هذا المتصفح لا يوفر getDisplayMedia و MediaRecorder. استخدم متصفح سطح مكتب مدعومًا أو تطبيق أندرويد الأصلي.',
      lowStorageWarning:
        'المساحة المتاحة منخفضة. حرّر مساحة قبل بدء تسجيل طويل.',
      pauseUnavailable: 'الإيقاف المؤقت والاستئناف غير مدعومين على هذه المنصة.',
      iosBroadcastNote:
        'أوقف التسجيل من شريط الحالة الأحمر أو مركز التحكم.',
      freeStorageLabel: 'متاحة',
      storageUnknown: 'بإدارة النظام',
      quickConfigTitle: 'إعدادات الالتقاط',
      quickResLabel: 'الفيديو',
      quickAudioLabel: 'الصوت',
      quickCountdownLabel: 'العد التنازلي',
      quickStorageLabel: 'المساحة الحرة',
      micToggleLabel: 'الميكروفون',
      micOn: 'مفعّل',
      micOff: 'متوقف',
      androidInternalNote:
        'الصوت الداخلي على أندرويد غير مفعّل في هذا الإصدار.',
      audioNone: 'صامت',
      audioMic: 'الميكروفون',
      audioInternal: 'النظام',
      audioBoth: 'النظام + الميكروفون',
      audioRecorded: 'صوت',
    },
    recordings: {
      title: 'التسجيلات',
      subtitle: 'محفوظة محليًا على جهازك دون أي رفع تلقائي.',
      loadingTitle: 'جاري تحميل التسجيلات…',
      errorTitle: 'تعذر تحميل التسجيلات',
      emptyTitle: 'لا توجد تسجيلات بعد',
      emptyBody:
        'ستظهر تسجيلات الشاشة المكتملة هنا مع الصور المصغرة والمدة والتشغيل المحلي والمشاركة والحذف الآمن.',
      countLabel: 'مقاطع',
      sharedNotice: 'تمت مشاركة التسجيل.',
      downloadedNotice: 'تم تنزيل التسجيل محليًا.',
      shareFailedNotice: 'تم إلغاء المشاركة أو غير متاحة.',
      deletedNotice: 'تم حذف التسجيل.',
      deleteFailedNotice: 'تعذر حذف التسجيل.',
      playbackUnavailable: 'تعذر تشغيل هذا التسجيل على هذا الجهاز.',
      loadingPlayback: 'جاري تجهيز التشغيل…',
      metaResolution: 'الدقة',
      metaDuration: 'المدة',
      metaSize: 'حجم الملف',
      metaAudio: 'الصوت',
      metaDate: 'التاريخ',
      portrait: 'عمودي',
      landscape: 'أفقي',
    },
    settings: {
      title: 'الإعدادات',
      subtitle: 'جودة الفيديو وأذونات الصوت والتخزين وقدرات المحرك الفعلية.',
      videoSection: 'التقاط الفيديو',
      resolution: 'الدقة',
      auto: 'تلقائي',
      fps: 'معدل الإطارات',
      quality: 'جودة البت',
      qualityStandard: 'قياسية',
      qualityHigh: 'عالية',
      qualityUltra: 'فائقة',
      countdown: 'العد التنازلي',
      countdownOff: 'إيقاف',
      secondsSuffix: 'ث',
      audioSection: 'الصوت والأذونات',
      microphone: 'صوت الميكروفون',
      microphoneDesc: 'يطلب إذن الميكروفون صراحةً قبل بدء التسجيل.',
      internalAudio: 'الصوت الداخلي للجهاز',
      internalAudioDesc:
        'يُلتقط فقط عندما يسمح النظام والتطبيق المصدر بذلك. يبقى المحتوى المحمي مكتومًا.',
      androidInternalHint:
        'يلتقط محرك MediaProjection على أندرويد الفيديو وصوت الميكروفون الاختياري فقط. الصوت الداخلي معطّل في هذا الإصدار.',
      storageSection: 'التخزين والمكتبة',
      availableSpaceLabel: 'المساحة المتاحة على الجهاز',
      libraryUsageLabel: 'مساحة المقاطع المحفوظة',
      capabilitiesSection: 'قدرات المحرك',
      engineLabel: 'المحرك النشط',
      fullDeviceLabel: 'تسجيل الجهاز بالكامل',
      pauseResumeLabel: 'إيقاف مؤقت / استئناف',
      internalAudioSupportLabel: 'الصوت الداخلي',
      localStorageLabel: 'التخزين المحلي',
      supported: 'مدعوم',
      unavailable: 'غير متاح',
      nativeRequired: 'يتطلب تطبيق أندرويد الأصلي',
      logSection: 'سجل الجلسة',
      emptyLog: 'لا توجد أحداث تسجيل مسجلة بعد.',
      appInfoSection: 'التطبيق',
      appVersionLabel: 'إصدار البناء',
      companyLabel: 'المطور',
      privacyNote:
        'لا يبدأ التسجيل أبدًا بشكل خفي. يُطلب إذن صريح من النظام قبل كل تسجيل، وتبقى مؤشرات النظام مرئية والملفات محلية.',
    },
  },
};

export function getLocaleConfig(locale: Locale): LocaleConfig {
  return LOCALES.find((item) => item.code === locale) ?? LOCALES[0];
}
