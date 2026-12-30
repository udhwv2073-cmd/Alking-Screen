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
    rename: string;
    save: string;
    saveToGallery: string;
    trim: string;
    restore: string;
    deleteForever: string;
    unlock: string;
    compress: string;
    hideArea: string;
    merge: string;
    saveGif: string;
  };
  update: {
    title: string;
    body: string;
    now: string;
    later: string;
    downloading: string;
    check: string;
    upToDate: string;
    checkFailed: string;
    permissionNeeded: string;
    busy: string;
    failed: string;
  };
  captions: {
    title: string;
    hint: string;
    language: string;
    autoDetect: string;
    downloadNote: string;
    downloading: string;
    listening: string;
    create: string;
    burn: string;
    shareFile: string;
    redo: string;
    noSpeech: string;
    failed: string;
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
    remainingTimeLabel: string;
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
    searchLabel: string;
    noMatches: string;
    sortLabel: string;
    sortNewest: string;
    sortOldest: string;
    sortLargest: string;
    sortName: string;
    inGallery: string;
    gallerySavedNotice: string;
    galleryFailedNotice: string;
    deletedKeptInGallery: string;
    renameFailedNotice: string;
    trimStart: string;
    trimEnd: string;
    trimHint: string;
    trimSave: string;
    trimming: string;
    trimmedNotice: string;
    trimFailedNotice: string;
    trashTitle: string;
    trashHint: string;
    daysLeft: string;
    unlockTitle: string;
    editing: string;
    editedNotice: string;
    editFailedNotice: string;
    gifSavedNotice: string;
    gifFailedNotice: string;
    hideHint: string;
    hideSave: string;
    compressHint: string;
    mergeHint: string;
    galleryOnlyNotice: string;
    keepInApp: string;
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
    studioLabel: string;
    privacyNote: string;
    maxDuration: string;
    minutesSuffix: string;
    saveToGallery: string;
    saveToGalleryDesc: string;
    deleteAppCopy: string;
    deleteAppCopyDesc: string;
    controlsSection: string;
    floatingControls: string;
    floatingControlsDesc: string;
    stopOnShake: string;
    stopOnShakeDesc: string;
    stopOnScreenOff: string;
    stopOnScreenOffDesc: string;
    lockLibrary: string;
    lockLibraryDesc: string;
    lockUnavailable: string;
    overlayDenied: string;
    cameraBubble: string;
    cameraBubbleDesc: string;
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
      rename: 'Rename',
      save: 'Save',
      saveToGallery: 'Save to gallery',
      trim: 'Trim',
      restore: 'Restore',
      deleteForever: 'Delete forever',
      unlock: 'Unlock',
      compress: 'Compress',
      hideArea: 'Hide area',
      merge: 'Merge clips',
      saveGif: 'Save as GIF',
    },
    update: {
      title: 'Update available:',
      body: 'Android will ask you to confirm the installation. Your recordings stay.',
      now: 'Update now',
      later: 'Later',
      downloading: 'Downloading…',
      check: 'Check for updates',
      upToDate: 'You have the latest version.',
      checkFailed: 'Could not check for updates. Try again later.',
      permissionNeeded: 'Allow installing apps from Alking Screen, then try again.',
      busy: 'Finish the recording first, then update.',
      failed: 'The update could not be installed. Nothing was changed.',
    },
    captions: {
      title: 'Captions',
      hint: 'Turns speech into text on this phone. The sound never leaves it. Check the text, because mistakes are possible.',
      language: 'Spoken language',
      autoDetect: 'Detect automatically',
      downloadNote: 'The first time needs a one-time download. Wi-Fi is best.',
      downloading: 'Downloading the speech model…',
      listening: 'Recognising speech…',
      create: 'Create captions',
      burn: 'Add to video',
      shareFile: 'Share SRT file',
      redo: 'Start over',
      noSpeech: 'No speech was found.',
      failed: 'That did not finish. Check your connection and free space, then try again.',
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
        'Device audio needs Android 10 or newer, so it stays off here.',
      audioNone: 'Muted',
      audioMic: 'Mic',
      audioInternal: 'System',
      audioBoth: 'System + Mic',
      audioRecorded: 'Audio',
      remainingTimeLabel: 'of recording',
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
      deletedNotice: 'Moved to the trash for 30 days.',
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
      searchLabel: 'Search recordings',
      noMatches: 'No recordings match your search.',
      sortLabel: 'Sort by',
      sortNewest: 'Newest',
      sortOldest: 'Oldest',
      sortLargest: 'Largest',
      sortName: 'Name',
      inGallery: 'In gallery',
      gallerySavedNotice: 'Saved to the gallery (Movies/Alking Screen).',
      galleryFailedNotice: 'Could not save to the gallery. Check free space and permission.',
      deletedKeptInGallery: 'Moved to the trash. The gallery copy remains.',
      renameFailedNotice: 'Unable to rename recording.',
      trimStart: 'Start',
      trimEnd: 'End',
      trimHint: 'Saved as a new clip; the original stays. The cut may begin about a second earlier.',
      trimSave: 'Save clip',
      trimming: 'Trimming…',
      trimmedNotice: 'Trimmed clip saved.',
      trimFailedNotice: 'Unable to trim this recording.',
      trashTitle: 'Trash',
      trashHint: 'Deleted recordings can be restored for 30 days. They still use storage until then.',
      daysLeft: 'days left',
      unlockTitle: 'Unlock recordings',
      editing: 'Working… keep the app open.',
      editedNotice: 'Saved as a new recording.',
      editFailedNotice: 'Nothing was changed. The clip may already be compact, or space is low.',
      gifSavedNotice: 'GIF saved to Pictures/Alking Screen.',
      gifFailedNotice: 'Unable to create the GIF.',
      hideHint: 'Drag on the video to mark the area. It is hidden for the whole clip.',
      hideSave: 'Hide and save',
      compressHint: 'Choose a smaller size. The original stays.',
      mergeHint: 'Tap clips in the order you want them.',
      galleryOnlyNotice: 'New recordings are kept only in the phone gallery (Alking Screen album), so they do not appear here.',
      keepInApp: 'Keep them here too',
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
        'Requires Android 10 or newer.',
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
      studioLabel: 'Studio',
      privacyNote:
        'Recording never starts silently. Explicit OS consent is required before every capture, system indicators remain visible, and all videos stay local.',
      maxDuration: 'Maximum duration',
      minutesSuffix: 'min',
      saveToGallery: 'Save to gallery automatically',
      saveToGalleryDesc: 'Copies each recording to Movies/Alking Screen, where it survives uninstalling. Backup apps such as Google Photos may upload it.',
      deleteAppCopy: 'Keep only the gallery copy',
      deleteAppCopyDesc: 'Saves space: once the gallery copy is complete, new recordings disappear from this app.',
      controlsSection: 'Controls & privacy',
      floatingControls: 'Floating control panel',
      floatingControlsDesc: 'Keeps the Alking Screen icon above other apps. It disappears while recording, so it is not in the video. Tap the screen edge where it was to pause and bring the controls back.',
      stopOnShake: 'Shake to stop',
      stopOnShakeDesc: 'Shake the phone three times to finish and save.',
      stopOnScreenOff: 'Stop when the screen locks',
      stopOnScreenOffDesc: 'Finishes and saves as soon as the screen turns off.',
      lockLibrary: 'Lock recordings',
      lockLibraryDesc: 'Asks for your fingerprint, PIN, or pattern to open the list. Gallery copies are not locked.',
      lockUnavailable: 'Set a screen lock on this device first.',
      overlayDenied: 'Allow the requested permission to use this option.',
      cameraBubble: 'Camera bubble',
      cameraBubbleDesc: 'Shows the front camera on screen while recording. Drag it to move it.',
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
      rename: 'Umbenennen',
      save: 'Sichern',
      saveToGallery: 'In Galerie speichern',
      trim: 'Zuschneiden',
      restore: 'Wiederherstellen',
      deleteForever: 'Endgültig löschen',
      unlock: 'Entsperren',
      compress: 'Verkleinern',
      hideArea: 'Bereich verbergen',
      merge: 'Clips verbinden',
      saveGif: 'Als GIF speichern',
    },
    update: {
      title: 'Update verfügbar:',
      body: 'Android fragt vor der Installation nach. Deine Aufnahmen bleiben erhalten.',
      now: 'Jetzt aktualisieren',
      later: 'Später',
      downloading: 'Wird geladen…',
      check: 'Nach Updates suchen',
      upToDate: 'Du hast die neueste Version.',
      checkFailed: 'Update-Prüfung fehlgeschlagen. Versuche es später erneut.',
      permissionNeeded: 'Erlaube die Installation durch Alking Screen und versuche es erneut.',
      busy: 'Beende zuerst die Aufnahme und aktualisiere dann.',
      failed: 'Das Update konnte nicht installiert werden. Nichts wurde geändert.',
    },
    captions: {
      title: 'Untertitel',
      hint: 'Wandelt Sprache auf diesem Handy in Text um. Der Ton verlässt es nie. Prüfe den Text, Fehler sind möglich.',
      language: 'Gesprochene Sprache',
      autoDetect: 'Automatisch erkennen',
      downloadNote: 'Beim ersten Mal ist ein einmaliger Download nötig. Am besten im WLAN.',
      downloading: 'Sprachmodell wird geladen…',
      listening: 'Sprache wird erkannt…',
      create: 'Untertitel erstellen',
      burn: 'In Video einfügen',
      shareFile: 'SRT-Datei teilen',
      redo: 'Neu erstellen',
      noSpeech: 'Keine Sprache gefunden.',
      failed: 'Nicht abgeschlossen. Prüfe Verbindung und Speicher und versuche es erneut.',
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
        'Geräteaudio benötigt Android 10 oder neuer und bleibt hier aus.',
      audioNone: 'Stumm',
      audioMic: 'Mikrofon',
      audioInternal: 'System',
      audioBoth: 'System + Mikro',
      audioRecorded: 'Audio',
      remainingTimeLabel: 'Aufnahmezeit',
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
      deletedNotice: 'Für 30 Tage in den Papierkorb verschoben.',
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
      searchLabel: 'Aufnahmen suchen',
      noMatches: 'Keine passenden Aufnahmen.',
      sortLabel: 'Sortieren nach',
      sortNewest: 'Neueste',
      sortOldest: 'Älteste',
      sortLargest: 'Größte',
      sortName: 'Name',
      inGallery: 'In Galerie',
      gallerySavedNotice: 'In der Galerie gespeichert (Movies/Alking Screen).',
      galleryFailedNotice: 'Speichern in der Galerie fehlgeschlagen. Speicherplatz und Berechtigung prüfen.',
      deletedKeptInGallery: 'In den Papierkorb verschoben. Die Kopie in der Galerie bleibt.',
      renameFailedNotice: 'Umbenennen fehlgeschlagen.',
      trimStart: 'Anfang',
      trimEnd: 'Ende',
      trimHint: 'Wird als neuer Clip gespeichert, das Original bleibt. Der Schnitt kann etwa eine Sekunde früher beginnen.',
      trimSave: 'Clip speichern',
      trimming: 'Wird geschnitten…',
      trimmedNotice: 'Zugeschnittener Clip gespeichert.',
      trimFailedNotice: 'Zuschneiden fehlgeschlagen.',
      trashTitle: 'Papierkorb',
      trashHint: 'Gelöschte Aufnahmen lassen sich 30 Tage lang wiederherstellen. Bis dahin belegen sie Speicher.',
      daysLeft: 'Tage übrig',
      unlockTitle: 'Aufnahmen entsperren',
      editing: 'Wird bearbeitet… App geöffnet lassen.',
      editedNotice: 'Als neue Aufnahme gespeichert.',
      editFailedNotice: 'Nichts geändert. Der Clip ist evtl. schon klein oder der Speicher knapp.',
      gifSavedNotice: 'GIF in Pictures/Alking Screen gespeichert.',
      gifFailedNotice: 'GIF konnte nicht erstellt werden.',
      hideHint: 'Ziehe auf dem Video, um den Bereich zu markieren. Er bleibt im ganzen Clip verborgen.',
      hideSave: 'Verbergen und speichern',
      compressHint: 'Wähle eine kleinere Größe. Das Original bleibt.',
      mergeHint: 'Tippe die Clips in der gewünschten Reihenfolge an.',
      galleryOnlyNotice: 'Neue Aufnahmen bleiben nur in der Handy-Galerie (Album Alking Screen) und erscheinen deshalb nicht hier.',
      keepInApp: 'Auch hier behalten',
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
        'Benötigt Android 10 oder neuer.',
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
      studioLabel: 'Studio',
      privacyNote:
        'Aufnahmen starten niemals heimlich. Vor jeder Aufnahme ist eine Systemfreigabe nötig, Systemindikatoren bleiben sichtbar und Dateien bleiben lokal.',
      maxDuration: 'Maximale Dauer',
      minutesSuffix: 'Min',
      saveToGallery: 'Automatisch in Galerie speichern',
      saveToGalleryDesc: 'Kopiert jede Aufnahme nach Movies/Alking Screen, wo sie eine Deinstallation übersteht. Backup-Apps wie Google Fotos können sie hochladen.',
      deleteAppCopy: 'Nur Galerie-Kopie behalten',
      deleteAppCopyDesc: 'Spart Speicher: Neue Aufnahmen verschwinden aus der App, sobald die Galerie-Kopie fertig ist.',
      controlsSection: 'Steuerung & Datenschutz',
      floatingControls: 'Schwebendes Bedienfeld',
      floatingControlsDesc: 'Hält das Alking-Screen-Symbol über anderen Apps. Während der Aufnahme verschwindet es und ist nicht im Video. Tippe am Bildschirmrand auf seine Stelle, um zu pausieren und die Steuerung zurückzuholen.',
      stopOnShake: 'Schütteln zum Stoppen',
      stopOnShakeDesc: 'Dreimal schütteln, um zu beenden und zu speichern.',
      stopOnScreenOff: 'Beim Sperren des Bildschirms stoppen',
      stopOnScreenOffDesc: 'Beendet und speichert, sobald der Bildschirm ausgeht.',
      lockLibrary: 'Aufnahmen sperren',
      lockLibraryDesc: 'Fragt nach Fingerabdruck, PIN oder Muster. Kopien in der Galerie sind nicht gesperrt.',
      lockUnavailable: 'Richte zuerst eine Displaysperre ein.',
      overlayDenied: 'Erteile die angefragte Berechtigung, um diese Option zu nutzen.',
      cameraBubble: 'Kamera-Blase',
      cameraBubbleDesc: 'Zeigt die Frontkamera während der Aufnahme. Zum Verschieben ziehen.',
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
      rename: 'إعادة تسمية',
      save: 'حفظ',
      saveToGallery: 'حفظ في المعرض',
      trim: 'قص',
      restore: 'استعادة',
      deleteForever: 'حذف نهائي',
      unlock: 'فتح القفل',
      compress: 'ضغط',
      hideArea: 'تمويه جزء',
      merge: 'دمج مقاطع',
      saveGif: 'حفظ كصورة GIF',
    },
    update: {
      title: 'تحديث جديد متاح:',
      body: 'سيطلب أندرويد تأكيد التثبيت. تبقى تسجيلاتك كما هي.',
      now: 'تحديث الآن',
      later: 'لاحقًا',
      downloading: 'جاري التنزيل…',
      check: 'البحث عن تحديثات',
      upToDate: 'لديك أحدث إصدار.',
      checkFailed: 'تعذر البحث عن تحديثات. حاول لاحقًا.',
      permissionNeeded: 'اسمح لتطبيق Alking Screen بتثبيت التطبيقات ثم حاول مجددًا.',
      busy: 'أنهِ التسجيل أولًا ثم حدّث.',
      failed: 'تعذر تثبيت التحديث. لم يتغير شيء.',
    },
    captions: {
      title: 'ترجمة نصية',
      hint: 'تحوّل الكلام إلى نص داخل هاتفك، ولا يغادره الصوت أبدًا. راجع النص لأن الأخطاء ممكنة.',
      language: 'لغة الكلام',
      autoDetect: 'اكتشاف تلقائي',
      downloadNote: 'تحتاج أول مرة إلى تنزيل واحد. يفضّل عبر Wi-Fi.',
      downloading: 'جاري تنزيل نموذج الكلام…',
      listening: 'جاري التعرف على الكلام…',
      create: 'إنشاء الترجمة',
      burn: 'إضافة إلى الفيديو',
      shareFile: 'مشاركة ملف SRT',
      redo: 'إنشاء من جديد',
      noSpeech: 'لم يُعثر على كلام.',
      failed: 'لم تكتمل العملية. تحقق من الاتصال والمساحة ثم حاول مجددًا.',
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
        'يتطلب صوت الجهاز أندرويد 10 أو أحدث، لذا يبقى متوقفًا هنا.',
      audioNone: 'صامت',
      audioMic: 'الميكروفون',
      audioInternal: 'النظام',
      audioBoth: 'النظام + الميكروفون',
      audioRecorded: 'صوت',
      remainingTimeLabel: 'تسجيل',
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
      deletedNotice: 'نُقل إلى سلة المحذوفات لمدة 30 يومًا.',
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
      searchLabel: 'ابحث في التسجيلات',
      noMatches: 'لا توجد تسجيلات مطابقة لبحثك.',
      sortLabel: 'ترتيب حسب',
      sortNewest: 'الأحدث',
      sortOldest: 'الأقدم',
      sortLargest: 'الأكبر حجمًا',
      sortName: 'الاسم',
      inGallery: 'في المعرض',
      gallerySavedNotice: 'تم الحفظ في المعرض، ألبوم Alking Screen.',
      galleryFailedNotice: 'تعذر الحفظ في المعرض. تحقق من المساحة والإذن.',
      deletedKeptInGallery: 'نُقل إلى سلة المحذوفات، وبقيت نسخة المعرض.',
      renameFailedNotice: 'تعذرت إعادة التسمية.',
      trimStart: 'البداية',
      trimEnd: 'النهاية',
      trimHint: 'يُحفظ كمقطع جديد ويبقى الأصل. قد يبدأ المقطع قبل الموضع المحدد بنحو ثانية.',
      trimSave: 'حفظ المقطع',
      trimming: 'جاري القص…',
      trimmedNotice: 'تم حفظ المقطع المقصوص.',
      trimFailedNotice: 'تعذر قص هذا التسجيل.',
      trashTitle: 'سلة المحذوفات',
      trashHint: 'يمكن استعادة التسجيلات المحذوفة خلال 30 يومًا، وتبقى تشغل مساحة حتى ذلك الحين.',
      daysLeft: 'يومًا متبقيًا',
      unlockTitle: 'فتح قفل التسجيلات',
      editing: 'جاري المعالجة… أبقِ التطبيق مفتوحًا.',
      editedNotice: 'تم الحفظ كتسجيل جديد.',
      editFailedNotice: 'لم يتغير شيء. قد يكون المقطع مضغوطًا أصلًا أو المساحة غير كافية.',
      gifSavedNotice: 'تم حفظ GIF في المعرض، ألبوم Alking Screen.',
      gifFailedNotice: 'تعذر إنشاء GIF.',
      hideHint: 'اسحب على الفيديو لتحديد الجزء. يُموَّه طوال المقطع.',
      hideSave: 'تمويه وحفظ',
      compressHint: 'اختر حجمًا أصغر. يبقى الأصل كما هو.',
      mergeHint: 'اضغط على المقاطع بالترتيب الذي تريده.',
      galleryOnlyNotice: 'التسجيلات الجديدة تُحفظ في معرض الهاتف فقط (ألبوم Alking Screen)، لذلك لا تظهر هنا.',
      keepInApp: 'إبقاؤها هنا أيضًا',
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
        'يتطلب أندرويد 10 أو أحدث.',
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
      studioLabel: 'الاستوديو',
      privacyNote:
        'لا يبدأ التسجيل أبدًا بشكل خفي. يُطلب إذن صريح من النظام قبل كل تسجيل، وتبقى مؤشرات النظام مرئية والملفات محلية.',
      maxDuration: 'أقصى مدة للتسجيل',
      minutesSuffix: 'د',
      saveToGallery: 'حفظ تلقائي في المعرض',
      saveToGalleryDesc: 'ينسخ كل تسجيل إلى ألبوم Alking Screen، فيبقى حتى بعد حذف التطبيق. قد ترفعه تطبيقات النسخ الاحتياطي مثل Google Photos.',
      deleteAppCopy: 'الاحتفاظ بنسخة المعرض فقط',
      deleteAppCopyDesc: 'يوفر المساحة: بعد اكتمال نسخة المعرض تختفي التسجيلات الجديدة من التطبيق.',
      controlsSection: 'التحكم والخصوصية',
      floatingControls: 'لوحة التحكم العائمة',
      floatingControlsDesc: 'تُبقي أيقونة Alking Screen فوق التطبيقات. تختفي أثناء التسجيل فلا تظهر في الفيديو. اضغط حافة الشاشة في مكانها لإيقاف التسجيل مؤقتًا وإعادة أزرار التحكم.',
      stopOnShake: 'الإيقاف بهز الهاتف',
      stopOnShakeDesc: 'هز الهاتف ثلاث مرات لإنهاء التسجيل وحفظه.',
      stopOnScreenOff: 'الإيقاف عند قفل الشاشة',
      stopOnScreenOffDesc: 'ينهي التسجيل ويحفظه عند انطفاء الشاشة.',
      lockLibrary: 'قفل التسجيلات',
      lockLibraryDesc: 'يطلب البصمة أو الرمز أو النمط لفتح القائمة. نسخ المعرض غير مقفلة.',
      lockUnavailable: 'فعّل قفل الشاشة على هذا الجهاز أولًا.',
      overlayDenied: 'اسمح بالإذن المطلوب لاستخدام هذا الخيار.',
      cameraBubble: 'دائرة الكاميرا',
      cameraBubbleDesc: 'تعرض الكاميرا الأمامية على الشاشة أثناء التسجيل. اسحبها لتحريكها.',
    },
  },
};

export function getLocaleConfig(locale: Locale): LocaleConfig {
  return LOCALES.find((item) => item.code === locale) ?? LOCALES[0];
}
