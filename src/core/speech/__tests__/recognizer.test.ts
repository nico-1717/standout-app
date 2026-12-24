import {
  DEFAULT_TIMING,
  Listener,
  type EngineResult,
  type FatalReason,
  type ListenerState,
} from '../recognizer';
import { FakeEngine } from './fakeEngine';

// il riconoscimento del telefono non c'è nei test: il modulo nativo è finto
jest.mock('expo-speech-recognition', () => ({ ExpoSpeechRecognitionModule: {} }));

function setup() {
  const engine = new FakeEngine();
  const heard: EngineResult[] = [];
  const states: ListenerState[] = [];
  const fatals: FatalReason[] = [];
  const l = new Listener(engine, {
    onResult: (r) => heard.push(r),
    onState: (s) => states.push(s),
    onFatal: (w) => fatals.push(w),
  });
  return { engine, heard, states, fatals, l };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('Listener', () => {
  test('asks for the permission, starts with the language, the hints and 5 alternatives', async () => {
    const { engine, l, states } = setup();
    expect(await l.begin('it-IT', ['ripeti'])).toBe(true);
    expect(engine.starts).toEqual([
      {
        lang: 'it-IT',
        hints: ['ripeti'],
        interim: true,
        alternatives: 5,
        purpose: 'commands',
        continuous: false,
        volume: false,
      },
    ]);
    expect(states).toEqual(['starting', 'listening']);
  });

  test('no permission or no recognition on the phone: it does not start and says why', async () => {
    const a = setup();
    a.engine.granted = false;
    expect(await a.l.begin('it-IT', [])).toBe(false);
    expect(a.fatals).toEqual(['permission']);
    expect(a.engine.starts).toHaveLength(0);
    const b = setup();
    b.engine.isAvailable = false;
    expect(await b.l.begin('it-IT', [])).toBe(false);
    expect(b.fatals).toEqual(['unsupported']);
  });

  test('passes on what it hears, and reopens by itself when the system closes the session', async () => {
    const { engine, l, heard, states } = setup();
    await l.begin('en-US', []);
    engine.say(['wrong', 'ron'], false);
    engine.say(['wrong', 'ron'], true);
    expect(heard.map((h) => [h.alternatives[0], h.isFinal])).toEqual([
      ['wrong', false],
      ['wrong', true],
    ]);
    expect(states).toContain('hearing');
    engine.finish();
    expect(engine.starts).toHaveLength(1);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
  });

  test('silence and aborts are normal; "busy" and "network" retry with more calm', async () => {
    const { engine, l, fatals } = setup();
    await l.begin('en-US', []);
    engine.fail('no-speech');
    engine.finish();
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
    engine.fail('busy');
    engine.finish();
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2); // il «busy» aspetta di più
    jest.advanceTimersByTime(DEFAULT_TIMING.retryMs);
    expect(engine.starts).toHaveLength(3);
    expect(fatals).toEqual([]);
  });

  test('permission taken away or language not supported: stops for good', async () => {
    const { engine, l, fatals, states } = setup();
    await l.begin('en-US', []);
    engine.fail('not-allowed');
    expect(fatals).toEqual(['permission']);
    expect(l.isOn).toBe(false);
    expect(states.at(-1)).toBe('off');
    engine.finish();
    jest.advanceTimersByTime(10_000);
    expect(engine.starts).toHaveLength(1); // niente riavvio
    const b = setup();
    await b.l.begin('xx-XX', []);
    b.engine.fail('language-not-supported');
    expect(b.fatals).toEqual(['unsupported']);
  });

  test('too many reopenings in a row: a long pause instead of a storm', async () => {
    const { engine, l } = setup();
    await l.begin('en-US', []);
    for (let i = 0; i < 12; i++) {
      engine.finish();
      jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    }
    expect(engine.starts.length).toBeLessThan(8);
    jest.advanceTimersByTime(DEFAULT_TIMING.stormPauseMs + 10);
    expect(engine.starts.length).toBeGreaterThan(6);
  });

  test('sessions that end after a sentence never cause the long pause: the microphone reopens at once', async () => {
    const { engine, l } = setup();
    await l.begin('en-US', []);
    for (let i = 0; i < 12; i++) {
      engine.say(['the card being read aloud']);
      engine.finish();
      jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    }
    expect(engine.starts).toHaveLength(13);
  });

  test('end() stops everything and ignores what comes later', async () => {
    const { engine, l, heard } = setup();
    await l.begin('en-US', []);
    l.end();
    expect(engine.aborts).toBe(1);
    engine.say(['right']);
    engine.finish();
    jest.advanceTimersByTime(5000);
    expect(heard).toEqual([]);
    expect(engine.starts).toHaveLength(1);
  });

  test('retune: a new language closes the session so the next one uses it', async () => {
    const { engine, l } = setup();
    await l.begin('it-IT', ['ripeti']);
    l.retune('en-US', ['repeat']);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts.at(-1)).toMatchObject({ lang: 'en-US', hints: ['repeat'] });
  });

  test('retune: new words wait for the next session; only a new language reopens it at once', async () => {
    const { engine, l } = setup();
    await l.begin('en-GB', ['give up', 'correct']);
    l.retune('en-GB', ['apple', 'correct']);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(1);
    // the session ends by itself (a sentence, a silence): the next one has the new words
    engine.finish();
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
    expect(engine.starts.at(-1)!.hints[0]).toBe('apple');
    l.retune('de-DE', ['apfel']);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(3);
    expect(engine.starts.at(-1)!.lang).toBe('de-DE');
  });

  test('an always-on engine changes the words without closing: the voice reading the card is never cut', async () => {
    const engine = new FakeEngine();
    const updates: [string, string[]][] = [];
    engine.update = (lang: string, hints: string[]) => updates.push([lang, hints]);
    engine.keepsAlive = true;
    const l = new Listener(engine, { onResult: () => undefined });
    await l.begin('en-GB', ['apple']);
    l.retune('en-GB', ['pear']);
    l.retune('it-IT', ['corretto']);
    jest.advanceTimersByTime(DEFAULT_TIMING.refreshMs * 2);
    expect(updates).toEqual([
      ['en-GB', ['pear']],
      ['it-IT', ['corretto']],
    ]);
    // never closed and reopened, not even after a minute
    expect(engine.aborts).toBe(0);
    expect(engine.starts).toHaveLength(1);
    l.end();
  });

  test('the phone recognizer listens one sentence at a time (the long session went deaf on iPhone)', async () => {
    const { engine, l } = setup();
    await l.begin('it-IT', []);
    expect(engine.starts[0]!.continuous).toBe(false);
    l.end();
  });

  test('the game listens for commands with the echo removed; dictation uses the dictation model', async () => {
    const { engine, l } = setup();
    await l.begin('it-IT', []);
    expect(engine.starts[0]!.purpose).toBe('commands');
    l.end();
    const e2 = new FakeEngine();
    const d = new Listener(e2, { onResult: () => undefined, purpose: 'dictation' });
    await d.begin('en-US', [], true);
    expect(e2.starts[0]!.purpose).toBe('dictation');
    d.end();
  });

  test('when the microphone goes off, the audio goes back to the speaker (once)', async () => {
    const { engine, l } = setup();
    await l.begin('it-IT', []);
    expect(engine.releases).toBe(0);
    l.end();
    l.end();
    expect(engine.releases).toBe(1);
  });
});

describe('Listener: one long session on iPhone, watched', () => {
  function long() {
    const engine = new FakeEngine().withVolume();
    engine.longSessions = true;
    const heard: EngineResult[] = [];
    const states: ListenerState[] = [];
    const l = new Listener(engine, {
      onResult: (r) => heard.push(r),
      onState: (s) => states.push(s),
    });
    /** the microphone sends its loudness every 250 ms for `ms` */
    const sound = (v: number, ms: number) => {
      for (let t = 0; t < ms; t += 250) {
        engine.volume(v);
        jest.advanceTimersByTime(250);
      }
    };
    return { engine, heard, states, l, sound };
  }

  test('the game keeps one session across sentences: nothing reopens between them', async () => {
    const { engine, heard, l, sound } = long();
    await l.begin('en-GB', ['answer']);
    expect(engine.starts[0]).toMatchObject({ continuous: true, volume: true });
    engine.say(['answer']);
    sound(0, 1000);
    engine.say(['correct']);
    sound(0, 1000);
    expect(heard.map((h) => h.alternatives[0])).toEqual(['answer', 'correct']);
    expect(engine.starts).toHaveLength(1);
    expect(engine.aborts).toBe(0);
  });

  test('renewed before Apple closes it, but only at a quiet moment', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', []);
    sound(0, DEFAULT_TIMING.refreshMs - 500);
    sound(6, 3000); // someone is speaking when it is due: it waits
    expect(engine.aborts).toBe(0);
    sound(0, DEFAULT_TIMING.quietMs + 250);
    expect(engine.aborts).toBe(1);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
  });

  test('renewed anyway at the hard limit', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', []);
    sound(6, DEFAULT_TIMING.hardRefreshMs + 250);
    expect(engine.aborts).toBe(1);
  });

  test('a new card never closes the microphone: its words are used from the next renewal', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', ['house']);
    sound(6, 1000);
    l.retune('en-GB', ['bread']);
    sound(0, 5000);
    expect(engine.aborts).toBe(0);
    sound(0, DEFAULT_TIMING.refreshMs);
    expect(engine.aborts).toBe(1);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts[1]).toMatchObject({ hints: ['bread'], continuous: true });
  });

  test('the same language of another country (cards en-GB, commands en-US) does not reopen it', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', []);
    sound(6, 1000);
    l.retune('en-US', ['continue']);
    sound(0, 3000);
    expect(engine.aborts).toBe(0);
    // another language does
    l.retune('it-IT', ['continua']);
    jest.advanceTimersByTime(DEFAULT_TIMING.endWaitMs + DEFAULT_TIMING.restartMs + 2);
    expect(engine.aborts).toBe(1);
    expect(engine.starts.at(-1)).toMatchObject({ lang: 'it-IT' });
  });

  test('the audio stops under it: reopened; twice: back to one sentence at a time', async () => {
    const { engine, l } = long();
    await l.begin('en-GB', []);
    // not a sound from the microphone
    jest.advanceTimersByTime(DEFAULT_TIMING.deafMs + DEFAULT_TIMING.deafSureMs + 1);
    expect(engine.aborts).toBe(1);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
    expect(engine.starts[1]).toMatchObject({ continuous: true });
    jest.advanceTimersByTime(DEFAULT_TIMING.deafMs + DEFAULT_TIMING.deafSureMs + 1);
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts[2]).toMatchObject({ continuous: false, volume: false });
  });

  test('one sentence at a time only for a while: then the long session is tried again', async () => {
    const { engine, l } = long();
    await l.begin('en-GB', []);
    const deaf = DEFAULT_TIMING.deafMs + DEFAULT_TIMING.deafSureMs + DEFAULT_TIMING.restartMs + 2;
    jest.advanceTimersByTime(deaf * 2);
    expect(engine.starts.at(-1)).toMatchObject({ continuous: false });
    jest.advanceTimersByTime(DEFAULT_TIMING.fallbackMs);
    engine.finish();
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts.at(-1)).toMatchObject({ continuous: true });
  });

  test('sounds that arrive late because the app was busy: the microphone is not taken for dead', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', []);
    jest.advanceTimersByTime(DEFAULT_TIMING.deafMs + 50);
    sound(0, 1000);
    expect(engine.aborts).toBe(0);
    expect(engine.starts).toHaveLength(1);
  });

  test('between two cards an old session is renewed at once; a young one is left alone', async () => {
    const { engine, l, sound } = long();
    await l.begin('en-GB', []);
    sound(0, DEFAULT_TIMING.betweenMs - 500);
    expect(l.freshen()).toBe(false);
    sound(0, 1000);
    expect(l.freshen()).toBe(true);
    jest.advanceTimersByTime(DEFAULT_TIMING.reopenMs + 1);
    expect(engine.starts).toHaveLength(2);
    expect(l.freshen()).toBe(false);
  });

  test('a close that never says «end» is taken as ended; its late «end» does not close the new one', async () => {
    const { engine, l, states, sound } = long();
    await l.begin('en-GB', []);
    engine.silentAbort = true;
    sound(6, DEFAULT_TIMING.hardRefreshMs + 250);
    expect(engine.aborts).toBe(1);
    jest.advanceTimersByTime(DEFAULT_TIMING.endWaitMs + DEFAULT_TIMING.restartMs + 2);
    expect(engine.starts).toHaveLength(2);
    // the old session's end, late
    engine.silentAbort = false;
    engine.finish();
    jest.advanceTimersByTime(DEFAULT_TIMING.restartMs + 1);
    expect(engine.starts).toHaveLength(2);
    expect(states[states.length - 1]).toBe('listening');
  });

  test('dictation still listens one sentence at a time', async () => {
    const engine = new FakeEngine().withVolume();
    engine.longSessions = true;
    const l = new Listener(engine, { onResult: () => undefined, purpose: 'dictation' });
    await l.begin('en-GB', []);
    expect(engine.starts[0]).toMatchObject({ continuous: false, volume: false });
  });
});
