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
    play: string;
    share: string;
    download: string;
    delete: string;
    confirmDelete: string;
    openSettings: string;
  };
  states: Record<ScreenRecorderState, string>;
  home: {
    title: string;
    subtitle: string;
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
    audioNone: string;
    audioMic: string;
    audioInternal: string;
    audioBoth: string;
    audioRecorded: string;
  };
  recordings: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyBody: string;
    sharedNotice: string;
    downloadedNotice: string;
    shareFailedNotice: string;
    deletedNotice: string;
    deleteFailedNotice: string;
    playbackUnavailable: string;
    metaResolution: string;
    metaDuration: string;
    metaSize: string;
    metaAudio: string;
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
    privacyNote: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  en: {
    brand: 'Alking',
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
      play: 'Play',
      share: 'Share',
      download: 'Download',
      delete: 'Delete',
      confirmDelete: 'Confirm delete',
      openSettings: 'Audio & quality settings',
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
      subtitle: 'Consent-based recording saved locally on this device.',
      countdownLabel: 'Tap cancel to abort before capture begins.',
      previewLabel: 'Live capture preview',
      mobileBrowserTitle: 'Native app required for full-device recording',
      mobileBrowserBody:
        'Mobile browsers cannot record other apps. Package this app with the included Android MediaProjection or iOS ReplayKit Capacitor modules.',
      unsupportedTitle: 'Screen capture unavailable here',
      unsupportedBody:
        'This browser does not expose getDisplayMedia and MediaRecorder. Use a supported desktop browser or the native Capacitor Android/iOS build.',
      lowStorageWarning:
        'Low local storage detected. Free up space before starting a long recording.',
      pauseUnavailable: 'Pause and resume are not supported on this platform.',
      iosBroadcastNote:
        'On iOS, stop recording from the red status bar indicator or Control Center.',
      freeStorageLabel: 'free',
      audioNone: 'Muted',
      audioMic: 'Mic',
      audioInternal: 'System',
      audioBoth: 'System + Mic',
      audioRecorded: 'Audio',
    },
    recordings: {
      title: 'Recordings',
      subtitle: 'Saved locally on this device. No automatic uploads.',
      emptyTitle: 'No recordings yet',
      emptyBody:
        'Completed screen recordings appear here with thumbnails, duration, playback, sharing, and deletion.',
      sharedNotice: 'Recording shared.',
      downloadedNotice: 'Recording downloaded locally.',
      shareFailedNotice: 'Sharing was cancelled or unavailable.',
      deletedNotice: 'Recording deleted.',
      deleteFailedNotice: 'Unable to delete recording.',
      playbackUnavailable: 'Playback is unavailable for this recording on this device.',
      metaResolution: 'Resolution',
      metaDuration: 'Duration',
      metaSize: 'File size',
      metaAudio: 'Audio',
      portrait: 'Portrait',
      landscape: 'Landscape',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Video quality, audio consent, and real device capabilities.',
      videoSection: 'Video',
      resolution: 'Resolution',
      auto: 'Auto',
      fps: 'Frame rate',
      quality: 'Video quality',
      qualityStandard: 'Standard',
      qualityHigh: 'High',
      qualityUltra: 'Ultra',
      countdown: 'Countdown',
      countdownOff: 'Off',
      secondsSuffix: 's',
      audioSection: 'Audio',
      microphone: 'Microphone audio',
      microphoneDesc: 'Requests explicit microphone permission before recording.',
      internalAudio: 'Internal device audio',
      internalAudioDesc:
        'Captured only where the OS and source app allow it. Protected content stays muted.',
      capabilitiesSection: 'Device capabilities',
      engineLabel: 'Engine',
      fullDeviceLabel: 'Full-device capture',
      pauseResumeLabel: 'Pause / resume',
      internalAudioSupportLabel: 'Internal audio',
      localStorageLabel: 'Local storage',
      supported: 'Supported',
      unavailable: 'Unavailable',
      nativeRequired: 'Requires native Capacitor app',
      logSection: 'Recorder log',
      emptyLog: 'No recording events recorded yet.',
      privacyNote:
        'Recording never starts secretly. Explicit OS consent is requested before every capture, system recording indicators remain visible, and all videos stay local by default.',
    },
  },
  de: {
    brand: 'Alking',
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
      play: 'Abspielen',
      share: 'Teilen',
      download: 'Speichern',
      delete: 'Löschen',
      confirmDelete: 'Löschen bestätigen',
      openSettings: 'Audio- & Qualitätseinstellungen',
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
      subtitle: 'Aufnahme mit Einwilligung, lokal auf diesem Gerät gespeichert.',
      countdownLabel: 'Abbrechen tippen, um vor dem Start zu stoppen.',
      previewLabel: 'Live-Vorschau der Aufnahme',
      mobileBrowserTitle: 'Native App für systemweite Aufnahme erforderlich',
      mobileBrowserBody:
        'Mobile Browser können keine anderen Apps aufnehmen. Nutze die enthaltenen Android MediaProjection- oder iOS ReplayKit-Module über Capacitor.',
      unsupportedTitle: 'Bildschirmaufnahme hier nicht verfügbar',
      unsupportedBody:
        'Dieser Browser stellt getDisplayMedia und MediaRecorder nicht bereit. Nutze einen unterstützten Desktop-Browser oder die native Capacitor-App.',
      lowStorageWarning:
        'Wenig freier Speicher erkannt. Vor langen Aufnahmen Platz freigeben.',
      pauseUnavailable: 'Pause und Fortsetzen werden auf dieser Plattform nicht unterstützt.',
      iosBroadcastNote:
        'Auf iOS beendest du die Aufnahme über die rote Statusanzeige oder das Kontrollzentrum.',
      freeStorageLabel: 'frei',
      audioNone: 'Stumm',
      audioMic: 'Mikrofon',
      audioInternal: 'System',
      audioBoth: 'System + Mikro',
      audioRecorded: 'Audio',
    },
    recordings: {
      title: 'Aufnahmen',
      subtitle: 'Lokal auf diesem Gerät gespeichert. Keine automatischen Uploads.',
      emptyTitle: 'Noch keine Aufnahmen',
      emptyBody:
        'Abgeschlossene Bildschirmaufnahmen erscheinen hier mit Vorschau, Dauer, Wiedergabe, Teilen und Löschen.',
      sharedNotice: 'Aufnahme geteilt.',
      downloadedNotice: 'Aufnahme lokal heruntergeladen.',
      shareFailedNotice: 'Teilen abgebrochen oder nicht verfügbar.',
      deletedNotice: 'Aufnahme gelöscht.',
      deleteFailedNotice: 'Aufnahme konnte nicht gelöscht werden.',
      playbackUnavailable: 'Die Wiedergabe dieser Aufnahme ist auf diesem Gerät nicht verfügbar.',
      metaResolution: 'Auflösung',
      metaDuration: 'Dauer',
      metaSize: 'Dateigröße',
      metaAudio: 'Audio',
      portrait: 'Hochformat',
      landscape: 'Querformat',
    },
    settings: {
      title: 'Einstellungen',
      subtitle: 'Videoqualität, Audiofreigabe und echte Gerätefunktionen.',
      videoSection: 'Video',
      resolution: 'Auflösung',
      auto: 'Auto',
      fps: 'Bildrate',
      quality: 'Videoqualität',
      qualityStandard: 'Standard',
      qualityHigh: 'Hoch',
      qualityUltra: 'Ultra',
      countdown: 'Countdown',
      countdownOff: 'Aus',
      secondsSuffix: 's',
      audioSection: 'Audio',
      microphone: 'Mikrofon-Audio',
      microphoneDesc: 'Fragt vor der Aufnahme eine ausdrückliche Mikrofonberechtigung an.',
      internalAudio: 'Internes Geräteaudio',
      internalAudioDesc:
        'Nur verfügbar, wenn Betriebssystem und Quell-App es erlauben. Geschützte Inhalte bleiben stumm.',
      capabilitiesSection: 'Gerätefunktionen',
      engineLabel: 'Engine',
      fullDeviceLabel: 'Systemweite Aufnahme',
      pauseResumeLabel: 'Pause / Fortsetzen',
      internalAudioSupportLabel: 'Internes Audio',
      localStorageLabel: 'Lokaler Speicher',
      supported: 'Unterstützt',
      unavailable: 'Nicht verfügbar',
      nativeRequired: 'Erfordert native Capacitor-App',
      logSection: 'Aufnahme-Protokoll',
      emptyLog: 'Noch keine Ereignisse erfasst.',
      privacyNote:
        'Aufnahmen starten niemals heimlich. Vor jeder Aufnahme ist eine Systemfreigabe nötig, Systemindikatoren bleiben sichtbar und Dateien bleiben lokal.',
    },
  },
  ar: {
    brand: 'ألكينغ',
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
      play: 'تشغيل',
      share: 'مشاركة',
      download: 'تنزيل',
      delete: 'حذف',
      confirmDelete: 'تأكيد الحذف',
      openSettings: 'إعدادات الصوت والجودة',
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
      subtitle: 'تسجيل بموافقة المستخدم وحفظ محلي على هذا الجهاز.',
      countdownLabel: 'اضغط إلغاء لإيقاف العد قبل بدء الالتقاط.',
      previewLabel: 'معاينة التسجيل المباشر',
      mobileBrowserTitle: 'يتطلب تطبيقًا أصليًا لتسجيل الجهاز بالكامل',
      mobileBrowserBody:
        'لا تستطيع متصفحات الهواتف تسجيل التطبيقات الأخرى. استخدم وحدات Android MediaProjection و iOS ReplayKit المرفقة عبر Capacitor.',
      unsupportedTitle: 'تسجيل الشاشة غير متاح هنا',
      unsupportedBody:
        'هذا المتصفح لا يوفر getDisplayMedia و MediaRecorder. استخدم متصفح سطح مكتب مدعوم أو تطبيق Capacitor الأصلي.',
      lowStorageWarning:
        'المساحة المتاحة منخفضة. حرّر مساحة قبل بدء تسجيل طويل.',
      pauseUnavailable: 'الإيقاف المؤقت والاستئناف غير مدعومين على هذه المنصة.',
      iosBroadcastNote:
        'على نظام iOS يمكنك إيقاف التسجيل من المؤشر الأحمر أو مركز التحكم.',
      freeStorageLabel: 'متاحة',
      audioNone: 'صامت',
      audioMic: 'الميكروفون',
      audioInternal: 'النظام',
      audioBoth: 'النظام + الميكروفون',
      audioRecorded: 'صوت',
    },
    recordings: {
      title: 'التسجيلات',
      subtitle: 'محفوظة محليًا على هذا الجهاز دون رفع تلقائي.',
      emptyTitle: 'لا توجد تسجيلات بعد',
      emptyBody:
        'ستظهر تسجيلات الشاشة المكتملة هنا مع الصور المصغرة والمدة والتشغيل والمشاركة والحذف.',
      sharedNotice: 'تمت مشاركة التسجيل.',
      downloadedNotice: 'تم تنزيل التسجيل محليًا.',
      shareFailedNotice: 'تم إلغاء المشاركة أو غير متاحة.',
      deletedNotice: 'تم حذف التسجيل.',
      deleteFailedNotice: 'تعذر حذف التسجيل.',
      playbackUnavailable: 'تعذر تشغيل هذا التسجيل على هذا الجهاز.',
      metaResolution: 'الدقة',
      metaDuration: 'المدة',
      metaSize: 'حجم الملف',
      metaAudio: 'الصوت',
      portrait: 'عمودي',
      landscape: 'أفقي',
    },
    settings: {
      title: 'الإعدادات',
      subtitle: 'جودة الفيديو ومصادر الصوت وقدرات الجهاز الحقيقية.',
      videoSection: 'الفيديو',
      resolution: 'الدقة',
      auto: 'تلقائي',
      fps: 'معدل الإطارات',
      quality: 'جودة الفيديو',
      qualityStandard: 'قياسية',
      qualityHigh: 'عالية',
      qualityUltra: 'فائقة',
      countdown: 'العد التنازلي',
      countdownOff: 'إيقاف',
      secondsSuffix: 'ث',
      audioSection: 'الصوت',
      microphone: 'صوت الميكروفون',
      microphoneDesc: 'يطلب إذن الميكروفون صراحةً قبل بدء التسجيل.',
      internalAudio: 'الصوت الداخلي للجهاز',
      internalAudioDesc:
        'يُلتقط فقط عندما يسمح النظام والتطبيق المصدر بذلك. يبقى المحتوى المحمي مكتومًا.',
      capabilitiesSection: 'قدرات الجهاز',
      engineLabel: 'المحرك',
      fullDeviceLabel: 'تسجيل الجهاز بالكامل',
      pauseResumeLabel: 'إيقاف مؤقت / استئناف',
      internalAudioSupportLabel: 'الصوت الداخلي',
      localStorageLabel: 'التخزين المحلي',
      supported: 'مدعوم',
      unavailable: 'غير متاح',
      nativeRequired: 'يتطلب تطبيق Capacitor أصلي',
      logSection: 'سجل المسجّل',
      emptyLog: 'لا توجد أحداث تسجيل مسجلة بعد.',
      privacyNote:
        'لا يبدأ التسجيل أبدًا بشكل خفي. يُطلب إذن صريح من النظام قبل كل تسجيل، وتبقى مؤشرات النظام مرئية والملفات محلية افتراضيًا.',
    },
  },
};

export function getLocaleConfig(locale: Locale): LocaleConfig {
  return LOCALES.find((item) => item.code === locale) ?? LOCALES[0];
}
