import type { PresetId } from '../recorder/config';
import type { RecorderErrorCode, ScreenRecorderState } from '../recorder/types';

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
    select: string;
    cutOut: string;
    speed: string;
    voiceover: string;
    marks: string;
    crop: string;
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
    editedNotice: string;
    gifSavedNotice: string;
    gifFailedNotice: string;
    hideHint: string;
    hideSave: string;
    compressHint: string;
    galleryOnlyNotice: string;
    keepInApp: string;
    recoveredNotice: string;
    selectHint: string;
    deletedManyNotice: string;
    deleteManyConfirm: string;
    editTitle: string;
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
    orientation: string;
    orientationAuto: string;
    orientationHint: string;
    battery: string;
    batteryDesc: string;
    batteryOk: string;
    batteryOpen: string;
    microphoneVolume: string;
    deviceVolume: string;
    noiseReduction: string;
    noiseReductionDesc: string;
    noiseReductionUnavailable: string;
    showWelcome: string;
  };
  presets: Record<PresetId | 'label', string>;
  welcome: {
    title: string;
    consentTitle: string;
    consentBody: string;
    savedTitle: string;
    savedBodyAndroid: string;
    savedBodyWeb: string;
    panelTitle: string;
    panelBody: string;
    next: string;
    done: string;
  };
  tools: {
    processing: string;
    listening: string;
    cancelled: string;
    speedHint: string;
    cropHint: string;
    cropFreeHint: string;
    cropFree: string;
    cropSave: string;
    markText: string;
    markArrow: string;
    markTextHint: string;
    markArrowHint: string;
    markPosition: string;
    markDuration: string;
    markToEnd: string;
    markColor: string;
    markSave: string;
    voiceHint: string;
    voiceStart: string;
    voiceStop: string;
    voiceRedo: string;
    voiceReady: string;
    voiceMute: string;
    voiceQuiet: string;
    voiceFull: string;
    voiceSave: string;
  };
  /** What went wrong, and what the user can do about it. */
  errors: Record<RecorderErrorCode, string>;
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
      select: 'Select',
      cutOut: 'Remove this part',
      speed: 'Speed',
      voiceover: 'Voice-over',
      marks: 'Text and arrows',
      crop: 'Crop',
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
      editedNotice: 'Saved as a new recording.',
      gifSavedNotice: 'GIF saved to Pictures/Alking Screen.',
      gifFailedNotice: 'Unable to create the GIF.',
      hideHint: 'Drag on the video to mark the area. It is hidden for the whole clip.',
      hideSave: 'Hide and save',
      compressHint: 'Choose a smaller size. The original stays.',
      galleryOnlyNotice: 'New recordings are kept only in the phone gallery (Alking Screen album), so they do not appear here.',
      keepInApp: 'Keep them here too',
      recoveredNotice: 'A recording that was cut off has been recovered.',
      selectHint: 'Tap recordings to select them. Clips are merged in the order you tap.',
      deletedManyNotice: 'Moved to the trash for 30 days.',
      deleteManyConfirm: 'Move the selected recordings to the trash?',
      editTitle: 'Edit',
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
      orientation: 'Video shape',
      orientationAuto: 'Automatic',
      orientationHint: 'Automatic on Android 10 or newer: when a game opens sideways, the recording continues in a second, sideways video. Choose landscape for one video from the start.',
      battery: 'Keep recording during heavy games',
      batteryDesc: 'Android may close the app to save power. Open its settings, tap Battery and choose “Unrestricted” or “Don’t optimise”.',
      batteryOk: 'Android will not stop the recording to save power.',
      batteryOpen: 'Open app settings',
      microphoneVolume: 'Microphone level',
      deviceVolume: 'Device audio level',
      noiseReduction: 'Noise reduction',
      noiseReductionDesc: 'Reduces background noise in the microphone.',
      noiseReductionUnavailable: 'This device does not offer noise reduction.',
      showWelcome: 'Show the introduction again',
    },
    presets: {
      label: 'Quick setup',
      heavyGame: 'Heavy games',
      game: 'Gaming',
      lesson: 'Tutorial',
      small: 'Small file',
    },
    welcome: {
      title: 'Welcome to Alking Screen',
      consentTitle: 'You decide every time',
      consentBody: 'Before each recording, the system asks for your permission. Nothing is recorded in secret or uploaded by this app.',
      savedTitle: 'Where your videos are',
      savedBodyAndroid: 'Finished videos appear under Recordings, and a copy goes to the Alking Screen album in your gallery. You can change this in Settings.',
      savedBodyWeb: 'Finished videos stay in this browser under Recordings. Download the ones you want to keep, because clearing browser data removes them.',
      panelTitle: 'Control it from any app',
      panelBody: 'Turn on the floating control panel in Settings to start, pause and stop without opening this app. It hides while recording, so it is not in the video.',
      next: 'Next',
      done: 'Start using the app',
    },
    tools: {
      processing: 'Processing the video. You can leave the app.',
      listening: 'Recognising speech. You can leave the app.',
      cancelled: 'Cancelled. Nothing was changed.',
      speedHint: 'Choose a speed. The sound changes with the video.',
      cropHint: 'Choose a shape, then drag the frame over what matters.',
      cropFreeHint: 'Drag on the video to mark the part to keep.',
      cropFree: 'Free',
      cropSave: 'Crop and save',
      markText: 'Text',
      markArrow: 'Arrow',
      markTextHint: 'Write the text, then tap the video where it should appear.',
      markArrowHint: 'Drag on the video from the start of the arrow to its tip.',
      markPosition: 'Moment in the video',
      markDuration: 'Shown for',
      markToEnd: 'To the end',
      markColor: 'Colour',
      markSave: 'Add to video',
      voiceHint: 'The video plays without sound while you speak. Stop when you are done.',
      voiceStart: 'Record my voice',
      voiceStop: 'Stop',
      voiceRedo: 'Record again',
      voiceReady: 'Your voice is recorded. How loud should the original sound be?',
      voiceMute: 'Off',
      voiceQuiet: 'Quiet',
      voiceFull: 'Unchanged',
      voiceSave: 'Add to video',
    },
    errors: {
      not_supported: 'Screen recording is not supported here. Use the Android app or a desktop browser.',
      insecure_context: 'Recording needs a secure page. Open the address with https.',
      consent_cancelled: 'You did not allow screen recording. Tap again and choose Start.',
      permission_denied: 'The system did not allow the recording. Try again and allow it.',
      mic_permission_denied: 'The microphone is not allowed. Allow it in the phone settings for this app.',
      encoder_error: 'The video could not be recorded. Choose a lower resolution or frame rate, then try again.',
      storage_quota_exceeded: 'Storage is full. Delete something you no longer need, then try again.',
      low_storage: 'There is not enough free space. Free some up, then try again.',
      stop_in_progress: 'The recording is being saved. Please wait a moment.',
      recording_finalize_failed: 'The recording could not be completed. Open Recordings; the app tries to recover it there.',
      invalid_recording_id: 'This recording no longer exists. Refresh the list.',
      delete_failed: 'The recording could not be deleted. Try again.',
      share_failed: 'Sharing did not work. Try another app.',
      interrupted: 'The system interrupted the recording. Start it again.',
      edit_busy: 'Another recording or video is still being processed. Wait until it is done, or cancel it.',
      edit_cancelled: 'Cancelled. Nothing was changed.',
      edit_failed: 'The video could not be processed. The original is unchanged.',
      no_size_gain: 'This video is already small, so nothing was changed.',
      mic_unavailable: 'The microphone could not be opened. Close other apps that use it.',
      unknown: 'Something went wrong. Try again.',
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
      select: 'Auswählen',
      cutOut: 'Teil entfernen',
      speed: 'Tempo',
      voiceover: 'Kommentar',
      marks: 'Text und Pfeile',
      crop: 'Bildausschnitt',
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
      editedNotice: 'Als neue Aufnahme gespeichert.',
      gifSavedNotice: 'GIF in Pictures/Alking Screen gespeichert.',
      gifFailedNotice: 'GIF konnte nicht erstellt werden.',
      hideHint: 'Ziehe auf dem Video, um den Bereich zu markieren. Er bleibt im ganzen Clip verborgen.',
      hideSave: 'Verbergen und speichern',
      compressHint: 'Wähle eine kleinere Größe. Das Original bleibt.',
      galleryOnlyNotice: 'Neue Aufnahmen bleiben nur in der Handy-Galerie (Album Alking Screen) und erscheinen deshalb nicht hier.',
      keepInApp: 'Auch hier behalten',
      recoveredNotice: 'Eine abgebrochene Aufnahme wurde wiederhergestellt.',
      selectHint: 'Tippe auf Aufnahmen, um sie auszuwählen. Beim Verbinden zählt die Reihenfolge.',
      deletedManyNotice: 'Für 30 Tage in den Papierkorb verschoben.',
      deleteManyConfirm: 'Ausgewählte Aufnahmen in den Papierkorb verschieben?',
      editTitle: 'Bearbeiten',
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
      orientation: 'Videoformat',
      orientationAuto: 'Automatisch',
      orientationHint: 'Automatisch ab Android 10: Öffnet sich ein Spiel im Querformat, läuft die Aufnahme in einem zweiten Video im Querformat weiter. Wähle „Querformat“ für ein einziges Video.',
      battery: 'Aufnahme bei schweren Spielen schützen',
      batteryDesc: 'Android kann die App schließen, um Strom zu sparen. Öffne ihre Einstellungen, tippe auf „Akku“ und wähle „Nicht eingeschränkt“ oder „Nicht optimieren“.',
      batteryOk: 'Android beendet die Aufnahme nicht, um Strom zu sparen.',
      batteryOpen: 'App-Einstellungen öffnen',
      microphoneVolume: 'Mikrofonlautstärke',
      deviceVolume: 'Lautstärke des Gerätetons',
      noiseReduction: 'Rauschunterdrückung',
      noiseReductionDesc: 'Verringert Hintergrundgeräusche im Mikrofon.',
      noiseReductionUnavailable: 'Dieses Gerät bietet keine Rauschunterdrückung.',
      showWelcome: 'Einführung erneut zeigen',
    },
    presets: {
      label: 'Schnelleinstellung',
      heavyGame: 'Schwere Spiele',
      game: 'Spiele',
      lesson: 'Erklärvideo',
      small: 'Kleine Datei',
    },
    welcome: {
      title: 'Willkommen bei Alking Screen',
      consentTitle: 'Du entscheidest jedes Mal',
      consentBody: 'Vor jeder Aufnahme fragt das System nach deiner Erlaubnis. Nichts wird heimlich aufgenommen oder von dieser App hochgeladen.',
      savedTitle: 'Wo deine Videos liegen',
      savedBodyAndroid: 'Fertige Videos stehen unter Aufnahmen, eine Kopie liegt im Album Alking Screen deiner Galerie. Das lässt sich in den Einstellungen ändern.',
      savedBodyWeb: 'Fertige Videos bleiben in diesem Browser unter Aufnahmen. Lade herunter, was du behalten willst, denn beim Löschen der Browserdaten gehen sie verloren.',
      panelTitle: 'Steuerung aus jeder App',
      panelBody: 'Schalte in den Einstellungen das schwebende Bedienfeld ein, um ohne diese App zu starten, zu pausieren und zu stoppen. Während der Aufnahme ist es ausgeblendet und nicht im Video.',
      next: 'Weiter',
      done: 'Los geht’s',
    },
    tools: {
      processing: 'Das Video wird verarbeitet. Du kannst die App verlassen.',
      listening: 'Sprache wird erkannt. Du kannst die App verlassen.',
      cancelled: 'Abgebrochen. Nichts wurde geändert.',
      speedHint: 'Wähle ein Tempo. Der Ton passt sich an.',
      cropHint: 'Wähle ein Format und ziehe den Rahmen auf das Wichtige.',
      cropFreeHint: 'Ziehe auf dem Video, um den Teil zu markieren, der bleibt.',
      cropFree: 'Frei',
      cropSave: 'Zuschneiden und speichern',
      markText: 'Text',
      markArrow: 'Pfeil',
      markTextHint: 'Schreibe den Text und tippe im Video auf die Stelle.',
      markArrowHint: 'Ziehe im Video vom Anfang des Pfeils bis zur Spitze.',
      markPosition: 'Stelle im Video',
      markDuration: 'Sichtbar für',
      markToEnd: 'Bis zum Ende',
      markColor: 'Farbe',
      markSave: 'In Video einfügen',
      voiceHint: 'Das Video läuft ohne Ton, während du sprichst. Stoppe, wenn du fertig bist.',
      voiceStart: 'Stimme aufnehmen',
      voiceStop: 'Stopp',
      voiceRedo: 'Neu aufnehmen',
      voiceReady: 'Deine Stimme ist aufgenommen. Wie laut soll der Originalton sein?',
      voiceMute: 'Aus',
      voiceQuiet: 'Leise',
      voiceFull: 'Unverändert',
      voiceSave: 'In Video einfügen',
    },
    errors: {
      not_supported: 'Bildschirmaufnahme wird hier nicht unterstützt. Nutze die Android-App oder einen Desktop-Browser.',
      insecure_context: 'Die Aufnahme braucht eine sichere Seite. Öffne die Adresse mit https.',
      consent_cancelled: 'Die Aufnahme wurde nicht erlaubt. Tippe erneut und wähle „Starten“.',
      permission_denied: 'Das System hat die Aufnahme nicht erlaubt. Versuche es erneut und stimme zu.',
      mic_permission_denied: 'Das Mikrofon ist nicht erlaubt. Erlaube es in den Einstellungen für diese App.',
      encoder_error: 'Das Video ließ sich nicht aufnehmen. Wähle eine niedrigere Auflösung oder Bildrate.',
      storage_quota_exceeded: 'Der Speicher ist voll. Lösche etwas und versuche es erneut.',
      low_storage: 'Es ist zu wenig Speicher frei. Schaffe Platz und versuche es erneut.',
      stop_in_progress: 'Die Aufnahme wird gerade gespeichert. Bitte warte kurz.',
      recording_finalize_failed: 'Die Aufnahme konnte nicht abgeschlossen werden. Öffne Aufnahmen; dort versucht die App, sie zu retten.',
      invalid_recording_id: 'Diese Aufnahme gibt es nicht mehr. Aktualisiere die Liste.',
      delete_failed: 'Die Aufnahme konnte nicht gelöscht werden. Versuche es erneut.',
      share_failed: 'Teilen hat nicht geklappt. Versuche eine andere App.',
      interrupted: 'Das System hat die Aufnahme unterbrochen. Starte sie erneut.',
      edit_busy: 'Eine andere Aufnahme oder Bearbeitung läuft noch. Warte, bis sie fertig ist, oder brich sie ab.',
      edit_cancelled: 'Abgebrochen. Nichts wurde geändert.',
      edit_failed: 'Das Video konnte nicht verarbeitet werden. Das Original ist unverändert.',
      no_size_gain: 'Dieses Video ist schon klein, daher wurde nichts geändert.',
      mic_unavailable: 'Das Mikrofon ließ sich nicht öffnen. Schließe andere Apps, die es verwenden.',
      unknown: 'Etwas ist schiefgelaufen. Versuche es erneut.',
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
      select: 'تحديد',
      cutOut: 'حذف هذا الجزء',
      speed: 'السرعة',
      voiceover: 'تعليق صوتي',
      marks: 'نص وأسهم',
      crop: 'قص الإطار',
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
      editedNotice: 'تم الحفظ كتسجيل جديد.',
      gifSavedNotice: 'تم حفظ GIF في المعرض، ألبوم Alking Screen.',
      gifFailedNotice: 'تعذر إنشاء GIF.',
      hideHint: 'اسحب على الفيديو لتحديد الجزء. يُموَّه طوال المقطع.',
      hideSave: 'تمويه وحفظ',
      compressHint: 'اختر حجمًا أصغر. يبقى الأصل كما هو.',
      galleryOnlyNotice: 'التسجيلات الجديدة تُحفظ في معرض الهاتف فقط (ألبوم Alking Screen)، لذلك لا تظهر هنا.',
      keepInApp: 'إبقاؤها هنا أيضًا',
      recoveredNotice: 'استُرجع تسجيل كان قد انقطع.',
      selectHint: 'اضغط على التسجيلات لتحديدها. يتم الدمج بترتيب الضغط.',
      deletedManyNotice: 'نُقلت إلى سلة المحذوفات لمدة 30 يومًا.',
      deleteManyConfirm: 'نقل التسجيلات المحددة إلى سلة المحذوفات؟',
      editTitle: 'تعديل',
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
      orientation: 'شكل الفيديو',
      orientationAuto: 'تلقائي',
      orientationHint: '«تلقائي» على أندرويد 10 أو أحدث: إذا فُتحت لعبة بالعرض يستمر التسجيل في فيديو ثانٍ أفقي. اختر «أفقي» لتحصل على فيديو واحد من البداية.',
      battery: 'حماية التسجيل أثناء الألعاب الثقيلة',
      batteryDesc: 'قد يغلق أندرويد التطبيق لتوفير الطاقة. افتح إعداداته واضغط «البطارية» ثم اختر «غير مقيّد» أو «عدم التحسين».',
      batteryOk: 'لن يوقف أندرويد التسجيل لتوفير الطاقة.',
      batteryOpen: 'فتح إعدادات التطبيق',
      microphoneVolume: 'مستوى الميكروفون',
      deviceVolume: 'مستوى صوت الجهاز',
      noiseReduction: 'تقليل الضجيج',
      noiseReductionDesc: 'يخفف أصوات الخلفية في الميكروفون.',
      noiseReductionUnavailable: 'هذا الجهاز لا يوفر تقليل الضجيج.',
      showWelcome: 'عرض شاشة الترحيب مجددًا',
    },
    presets: {
      label: 'إعداد سريع',
      heavyGame: 'ألعاب ثقيلة',
      game: 'ألعاب',
      lesson: 'شرح',
      small: 'حجم صغير',
    },
    welcome: {
      title: 'أهلًا بك في Alking Screen',
      consentTitle: 'القرار لك في كل مرة',
      consentBody: 'قبل كل تسجيل يطلب النظام موافقتك. لا يُسجَّل شيء خفية، ولا يرفع التطبيق شيئًا إلى الإنترنت.',
      savedTitle: 'أين تجد الفيديوهات',
      savedBodyAndroid: 'تظهر الفيديوهات في قسم التسجيلات، وتُحفظ نسخة في المعرض بألبوم Alking Screen. يمكنك تغيير ذلك من الإعدادات.',
      savedBodyWeb: 'تبقى الفيديوهات داخل هذا المتصفح في قسم التسجيلات. نزّل ما تريد الاحتفاظ به، لأن مسح بيانات المتصفح يحذفها.',
      panelTitle: 'تحكم من أي تطبيق',
      panelBody: 'فعّل لوحة التحكم العائمة من الإعدادات لتبدأ التسجيل وتوقفه دون فتح التطبيق. تختفي أثناء التسجيل فلا تظهر في الفيديو.',
      next: 'التالي',
      done: 'ابدأ الاستخدام',
    },
    tools: {
      processing: 'جاري معالجة الفيديو. يمكنك مغادرة التطبيق.',
      listening: 'جاري التعرف على الكلام. يمكنك مغادرة التطبيق.',
      cancelled: 'أُلغيت العملية ولم يتغير شيء.',
      speedHint: 'اختر السرعة. يتغير الصوت مع الفيديو.',
      cropHint: 'اختر الشكل، ثم اسحب الإطار فوق الجزء المهم.',
      cropFreeHint: 'اسحب على الفيديو لتحديد الجزء الذي سيبقى.',
      cropFree: 'حر',
      cropSave: 'قص وحفظ',
      markText: 'نص',
      markArrow: 'سهم',
      markTextHint: 'اكتب النص، ثم اضغط على مكانه في الفيديو.',
      markArrowHint: 'اسحب على الفيديو من بداية السهم إلى رأسه.',
      markPosition: 'اللحظة في الفيديو',
      markDuration: 'مدة الظهور',
      markToEnd: 'حتى النهاية',
      markColor: 'اللون',
      markSave: 'إضافة إلى الفيديو',
      voiceHint: 'يعمل الفيديو بلا صوت بينما تتكلم. أوقفه عندما تنتهي.',
      voiceStart: 'سجّل صوتي',
      voiceStop: 'إيقاف',
      voiceRedo: 'إعادة التسجيل',
      voiceReady: 'سُجّل صوتك. ما مستوى الصوت الأصلي للفيديو؟',
      voiceMute: 'بلا صوت',
      voiceQuiet: 'منخفض',
      voiceFull: 'كما هو',
      voiceSave: 'إضافة إلى الفيديو',
    },
    errors: {
      not_supported: 'تسجيل الشاشة غير مدعوم هنا. استخدم تطبيق أندرويد أو متصفحًا على الحاسوب.',
      insecure_context: 'التسجيل يحتاج صفحة آمنة. افتح العنوان ببادئة https.',
      consent_cancelled: 'لم توافق على تسجيل الشاشة. اضغط مجددًا واختر البدء.',
      permission_denied: 'لم يسمح النظام بالتسجيل. حاول مجددًا ووافق على الطلب.',
      mic_permission_denied: 'الميكروفون غير مسموح. اسمح به لهذا التطبيق من إعدادات الهاتف.',
      encoder_error: 'تعذر تسجيل الفيديو. اختر دقة أو معدل إطارات أقل ثم حاول مجددًا.',
      storage_quota_exceeded: 'المساحة ممتلئة. احذف ما لا تحتاجه ثم حاول مجددًا.',
      low_storage: 'المساحة الحرة لا تكفي. حرّر مساحة ثم حاول مجددًا.',
      stop_in_progress: 'يجري حفظ التسجيل الآن. انتظر لحظة.',
      recording_finalize_failed: 'تعذر إكمال التسجيل. افتح قسم التسجيلات، وسيحاول التطبيق استرجاعه.',
      invalid_recording_id: 'هذا التسجيل لم يعد موجودًا. حدّث القائمة.',
      delete_failed: 'تعذر حذف التسجيل. حاول مجددًا.',
      share_failed: 'تعذرت المشاركة. جرّب تطبيقًا آخر.',
      interrupted: 'قاطع النظام التسجيل. ابدأه من جديد.',
      edit_busy: 'يوجد تسجيل أو معالجة جارية. انتظر حتى تنتهي أو ألغها.',
      edit_cancelled: 'أُلغيت العملية ولم يتغير شيء.',
      edit_failed: 'تعذرت معالجة الفيديو. بقي الأصل كما هو.',
      no_size_gain: 'الفيديو صغير أصلًا، لذلك لم يتغير شيء.',
      mic_unavailable: 'تعذر فتح الميكروفون. أغلق التطبيقات الأخرى التي تستخدمه.',
      unknown: 'حدث خطأ. حاول مجددًا.',
    },
  },
};

export function getLocaleConfig(locale: Locale): LocaleConfig {
  return LOCALES.find((item) => item.code === locale) ?? LOCALES[0];
}
