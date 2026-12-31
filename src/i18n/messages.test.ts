import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translateMessage } from './messages';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** Finds the text handed to the given calls, so a new message cannot stay untranslated. */
function messagesIn(source: string, call: RegExp): string[] {
  return [...source.matchAll(call)].map((match) => match[1]);
}

test('every message the recorder shows has a German and an Arabic translation', () => {
  const messages = [
    ...['ScreenRecordForegroundService', 'SessionControls', 'AlkingScreenRecorderPlugin'].flatMap((name) =>
      messagesIn(
        read(`native/android/${name}.kt`),
        /(?:onInterrupted|onAudioWarning|stopRecordingAndSelf|onStop|put)\((?:"message", )?"([A-Z][^"$]+[.a-z])"/g,
      ),
    ),
    ...messagesIn(read('src/recorder/useScreenRecorder.ts'), /appendEvent\(\s*'[a-z]+',\s*'([^']+)',?\s*\)/g),
    ...messagesIn(
      read('src/recorder/webScreenRecorderEngine.ts'),
      /(?:notifyInterrupted|onMicWarning)\('([^']+)'\)/g,
    ),
    'Saved recording (1280×720)',
    'Saved recording locally (1280×720)',
    'Recording started (1280×720 · 30 fps)',
    'Microphone skipped: Permission denied',
    'Failed to start recording: unexpected error',
    'Audio tracks — internal: on, mic: off',
    'Cleaned up 3 orphaned recording blob(s)',
  ];
  assert.ok(messages.length > 40, `Only found ${messages.length} messages`);
  for (const message of messages) {
    assert.notEqual(translateMessage(message, 'de'), message, `German: ${message}`);
    assert.match(translateMessage(message, 'ar'), /[\u0600-\u06ff]/, `Arabic: ${message}`);
    assert.equal(translateMessage(message, 'en'), message);
  }
});

test('changing parts are kept and unknown messages stay readable', () => {
  assert.equal(translateMessage('Recording started (1280×720 · 30 fps)', 'ar'), 'بدأ التسجيل (1280×720 · 30 fps)');
  assert.equal(
    translateMessage('Audio tracks — internal: on, mic: off', 'de'),
    'Geräteton: an, Mikrofon: aus',
  );
  assert.equal(translateMessage('Something new', 'ar'), 'Something new');
});
