import type { RecorderLifecycleEvent } from '../recorder/types';
import type { Locale, TranslationDictionary } from './translations';

/**
 * Session messages are written in English by the recorder, the browser engine and the Android
 * service. This table shows them in the user's language; an unknown message stays as it is.
 */
const MESSAGES: Record<string, { de: string; ar: string }> = {
  'Screen recorder engine initialized': { de: 'Aufnahme bereit', ar: 'المسجّل جاهز' },
  'Requesting native system recording consent': {
    de: 'Android fragt nach der Freigabe',
    ar: 'أندرويد يطلب موافقتك على التسجيل',
  },
  'Requesting screen capture consent': {
    de: 'Der Browser fragt nach der Freigabe',
    ar: 'المتصفح يطلب موافقتك على التسجيل',
  },
  'Stopping screen recording': { de: 'Aufnahme wird beendet', ar: 'جاري إنهاء التسجيل' },
  'Recording paused': { de: 'Aufnahme pausiert', ar: 'توقف التسجيل مؤقتًا' },
  'Recording resumed': { de: 'Aufnahme fortgesetzt', ar: 'استؤنف التسجيل' },
  'Countdown cancelled': { de: 'Countdown abgebrochen', ar: 'أُلغي العد التنازلي' },
  'Moved recording to the trash': {
    de: 'Aufnahme in den Papierkorb verschoben',
    ar: 'نُقل التسجيل إلى سلة المحذوفات',
  },
  'Saved recording to the gallery': {
    de: 'Aufnahme in der Galerie gespeichert',
    ar: 'حُفظ التسجيل في المعرض',
  },
  'Could not save to the gallery; the recording is still in the app.': {
    de: 'Speichern in der Galerie fehlgeschlagen; die Aufnahme ist noch in der App.',
    ar: 'تعذر الحفظ في المعرض، والتسجيل ما زال داخل التطبيق.',
  },
  'Low storage warning from native recorder.': {
    de: 'Der Speicher ist fast voll.',
    ar: 'مساحة التخزين أوشكت على الامتلاء.',
  },
  'Low storage — recording finalized safely.': {
    de: 'Der Speicher ist fast voll. Die Aufnahme wurde beendet und gespeichert.',
    ar: 'امتلأت المساحة تقريبًا، فأُنهي التسجيل وحُفظ.',
  },
  'Insufficient storage space to start screen recording.': {
    de: 'Zu wenig Speicher für eine Aufnahme.',
    ar: 'المساحة لا تكفي لبدء التسجيل.',
  },
  'Maximum recording duration reached.': {
    de: 'Die eingestellte Höchstdauer ist erreicht. Die Aufnahme wurde gespeichert.',
    ar: 'بلغ التسجيل المدة القصوى التي حددتها، وحُفظ.',
  },
  'Maximum recording size reached.': {
    de: 'Die größte Dateigröße ist erreicht. Die Aufnahme wurde gespeichert.',
    ar: 'بلغ التسجيل أكبر حجم ممكن، وحُفظ.',
  },
  'Stopped by shaking the device.': { de: 'Durch Schütteln gestoppt.', ar: 'توقف التسجيل بهز الهاتف.' },
  'Stopped because the screen was locked.': {
    de: 'Gestoppt, weil der Bildschirm gesperrt wurde.',
    ar: 'توقف التسجيل لأن الشاشة قُفلت.',
  },
  'Stopped by Android system controls.': {
    de: 'Über Android gestoppt.',
    ar: 'أوقف أندرويد التسجيل.',
  },
  'Recording service was stopped by the system.': {
    de: 'Android hat die Aufnahme beendet.',
    ar: 'أنهى أندرويد التسجيل.',
  },
  'Encoder error during recording.': {
    de: 'Der Video-Encoder ist ausgefallen. Der Teil bis dahin wurde behalten.',
    ar: 'تعطل ترميز الفيديو، واحتُفظ بما سُجّل قبل ذلك.',
  },
  'Failed to initialize screen video encoder.': {
    de: 'Der Video-Encoder ließ sich nicht starten.',
    ar: 'تعذر تشغيل ترميز الفيديو.',
  },
  'Missing MediaProjection consent data.': {
    de: 'Die Freigabe ist nicht angekommen.',
    ar: 'لم تصل الموافقة على التسجيل.',
  },
  'System denied MediaProjection session.': {
    de: 'Android hat die Aufnahme nicht erlaubt.',
    ar: 'لم يسمح أندرويد بالتسجيل.',
  },
  'Audio permission denied; continuing with video only.': {
    de: 'Kein Zugriff auf den Ton; es wird nur Video aufgenommen.',
    ar: 'لم يُسمح بالصوت، فيستمر التسجيل بلا صوت.',
  },
  'Microphone permission missing — continuing with video only.': {
    de: 'Mikrofonfreigabe fehlt; es wird nur Video aufgenommen.',
    ar: 'إذن الميكروفون غير ممنوح، فيستمر التسجيل بلا صوت.',
  },
  'Microphone foreground capture blocked by system — continuing with video only.': {
    de: 'Android blockiert das Mikrofon; es wird nur Video aufgenommen.',
    ar: 'منع أندرويد الميكروفون، فيستمر التسجيل بلا صوت.',
  },
  'Microphone unavailable — continuing with video only.': {
    de: 'Mikrofon nicht verfügbar; es wird nur Video aufgenommen.',
    ar: 'الميكروفون غير متاح، فيستمر التسجيل بلا صوت.',
  },
  'Microphone unavailable — recording device audio only.': {
    de: 'Mikrofon nicht verfügbar; nur der Geräteton wird aufgenommen.',
    ar: 'الميكروفون غير متاح، فيُسجَّل صوت الجهاز فقط.',
  },
  'Device audio unavailable — continuing without it.': {
    de: 'Geräteton nicht verfügbar; die Aufnahme läuft ohne ihn.',
    ar: 'صوت الجهاز غير متاح، فيستمر التسجيل من دونه.',
  },
  'This phone cannot record at the chosen quality, so a lower one is used.': {
    de: 'Dieses Handy schafft die gewählte Qualität nicht; es wird eine niedrigere verwendet.',
    ar: 'هاتفك لا يدعم الجودة المختارة، فاستُخدمت جودة أقل.',
  },
  'The phone was overloaded, so the video quality was lowered.': {
    de: 'Das Handy war überlastet, daher wurde die Videoqualität gesenkt.',
    ar: 'كان الهاتف تحت ضغط، فخُفضت جودة الفيديو.',
  },
  'Another app is using the microphone, so your voice is not recorded.': {
    de: 'Eine andere App nutzt das Mikrofon, deine Stimme wird nicht aufgenommen.',
    ar: 'تطبيق آخر يستخدم الميكروفون، فصوتك لا يُسجَّل.',
  },
  'Notification permission denied; recording status notification may be hidden.': {
    de: 'Benachrichtigungen sind aus; die Anzeige zur Aufnahme fehlt eventuell.',
    ar: 'الإشعارات غير مسموحة، فقد لا يظهر إشعار التسجيل.',
  },
  'Unable to pause recording on this device.': {
    de: 'Pausieren ist auf diesem Gerät nicht möglich.',
    ar: 'تعذر الإيقاف المؤقت على هذا الجهاز.',
  },
  'Unable to resume recording on this device.': {
    de: 'Fortsetzen ist auf diesem Gerät nicht möglich.',
    ar: 'تعذر استئناف التسجيل على هذا الجهاز.',
  },
  'A recording session is already active.': {
    de: 'Es läuft bereits eine Aufnahme.',
    ar: 'يوجد تسجيل جارٍ بالفعل.',
  },
  'Screen sharing ended by the browser or operating system.': {
    de: 'Die Bildschirmfreigabe wurde beendet. Die Aufnahme wird gespeichert.',
    ar: 'انتهت مشاركة الشاشة، ويجري حفظ التسجيل.',
  },
  'The video encoder failed; recording stopped.': {
    de: 'Der Video-Encoder ist ausgefallen. Die Aufnahme wurde beendet.',
    ar: 'تعطل ترميز الفيديو، فتوقف التسجيل.',
  },
  'Recording was stopped by the browser.': {
    de: 'Der Browser hat die Aufnahme beendet.',
    ar: 'أوقف المتصفح التسجيل.',
  },
  'Audio mixing unavailable; continuing without microphone.': {
    de: 'Der Ton lässt sich nicht mischen; die Aufnahme läuft ohne Mikrofon.',
    ar: 'تعذر دمج الصوتين، فيستمر التسجيل بلا ميكروفون.',
  },
  'Microphone permission denied; recording without microphone.': {
    de: 'Mikrofon nicht erlaubt; die Aufnahme läuft ohne Mikrofon.',
    ar: 'لم يُسمح بالميكروفون، فيستمر التسجيل من دونه.',
  },
};

/** Messages with a changing part, which is kept. */
const PATTERNS: { match: RegExp; de: string; ar: string }[] = [
  { match: /^Saved recording(?: locally)? \((.+)\)$/, de: 'Aufnahme gespeichert ($1)', ar: 'حُفظ التسجيل ($1)' },
  { match: /^Recording started \((.+)\)$/, de: 'Aufnahme gestartet ($1)', ar: 'بدأ التسجيل ($1)' },
  {
    match: /^Cleaned up (\d+) orphaned recording blob\(s\)$/,
    de: '$1 verwaiste Dateien entfernt',
    ar: 'حُذفت بقايا ملفات غير مكتملة: $1',
  },
  {
    match: /^Microphone skipped: .+$/,
    de: 'Mikrofon nicht verfügbar; die Aufnahme läuft ohne Mikrofon.',
    ar: 'الميكروفون غير متاح، فيستمر التسجيل من دونه.',
  },
  {
    match: /^Failed to start recording: .+$/,
    de: 'Die Aufnahme ließ sich nicht starten.',
    ar: 'تعذر بدء التسجيل.',
  },
];

const ON_OFF = { de: { on: 'an', off: 'aus' }, ar: { on: 'مفعّل', off: 'متوقف' } } as const;

export function translateMessage(message: string, locale: Locale): string {
  if (locale === 'en') return message;
  const known = MESSAGES[message];
  if (known) return known[locale];
  const audio = /^Audio tracks — internal: (on|off), mic: (on|off)$/.exec(message);
  if (audio) {
    const label = ON_OFF[locale];
    const [internal, mic] = [label[audio[1] as 'on' | 'off'], label[audio[2] as 'on' | 'off']];
    return locale === 'ar'
      ? `صوت الجهاز: ${internal}، الميكروفون: ${mic}`
      : `Geräteton: ${internal}, Mikrofon: ${mic}`;
  }
  for (const pattern of PATTERNS) {
    if (pattern.match.test(message)) return message.replace(pattern.match, pattern[locale]);
  }
  return message;
}

/** Errors carry a code with advice on what to do; everything else is translated as text. */
export function describeEvent(
  event: RecorderLifecycleEvent,
  t: TranslationDictionary,
  locale: Locale,
): string {
  return event.code ? t.errors[event.code] : translateMessage(event.message, locale);
}
