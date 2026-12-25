import en from '@/core/i18n/lang/en.json';
import it from '@/core/i18n/lang/it.json';
import { FakeEngine } from '@/core/speech/__tests__/fakeEngine';

import type { VoiceAction } from '../brain';
import { answerVariants, buildCommands, type Phase } from '../commands';
import type { Segment } from '../reading';
import data from '../fc_sounds.json';
import { AUTO_GRADE_MS, SILENCE_MS, VoiceSession, type SessionView } from '../session';
import { loadSounds } from '../sounds';

const dicts = { it: it.fc as Record<string, string>, en: en.fc as Record<string, string> };

function setup(over: Partial<SessionView> = {}) {
  jest.useFakeTimers();
  let t = 1000;
  const engine = new FakeEngine();
  const view: SessionView = { phase: 'question', vocab: false, expected: [], card: 'c1', ...over };
  const actions: VoiceAction[] = [];
  const spoken: { text: string; lang: string; once?: boolean; done?: () => void }[] = [];
  const states: boolean[] = [];
  const fatals: string[] = [];
  const heard: string[] = [];
  const session = new VoiceSession({
    engine,
    speak: async (text, lang, o) => {
      spoken.push({ text, lang, ...o });
    },
    stopSpeaking: jest.fn(),
    commands: buildCommands(dicts, 'en', view.vocab),
    lang: 'en-US',
    getView: () => view,
    onAction: (a) => actions.push(a),
    onSpeaking: (on) => states.push(on),
    onFatal: (w) => fatals.push(w),
    onHeard: (text) => heard.push(text),
    now: () => t,
  });
  const clock = (ms: number) => {
    t += ms;
    jest.advanceTimersByTime(ms);
  };
  return { engine, view, actions, spoken, states, fatals, heard, session, clock };
}

const seg = (text: string, lang = 'en-GB', once = true): Segment => ({ text, lang, once });
afterEach(() => jest.useRealTimers());

describe('voice session', () => {
  test('starts the microphone with the command phrases as hints', async () => {
    const s = setup();
    expect(await s.session.start()).toBe(true);
    expect(s.engine.starts[0]?.lang).toBe('en-US');
    expect(s.engine.starts[0]?.hints?.length).toBeGreaterThan(5);
    s.session.stop();
  });

  test('a word card: listens in the answer language, with the answer as the first hint (as on the website)', async () => {
    const s = setup({ vocab: true });
    await s.session.start();
    s.session.tune('de-DE', answerVariants('der Apfel'));
    s.clock(200);
    const last = s.engine.starts.at(-1)!;
    expect(last.lang).toBe('de-DE');
    expect(last.hints[0]).toBe('der apfel');
    // the commands are still suggested (in the commands' language too)
    expect(last.hints).toContain('correct');
    // back to the commands' language after the answer
    s.session.tune('en-US', []);
    s.clock(200);
    expect(s.engine.starts.at(-1)!.lang).toBe('en-US');
    s.session.stop();
  });

  test('new words for a new card wait until the card has been read: the voice is not cut', async () => {
    const s = setup({ vocab: true });
    await s.session.start();
    s.clock(200);
    const before = s.engine.starts.length;
    s.session.read([{ text: 'the next question', lang: 'it-IT', once: false }]);
    s.session.tune('de-DE', ['apfel']);
    s.clock(500);
    // still reading: the microphone was not reopened
    expect(s.engine.starts.length).toBe(before);
    s.spoken.at(-1)!.done!();
    s.clock(500);
    expect(s.engine.starts.length).toBe(before + 1);
    expect(s.engine.starts.at(-1)!.hints[0]).toBe('apfel');
    s.session.stop();
  });

  test('a new card in another language: the microphone reopens first, then the card is read', async () => {
    const s = setup({ vocab: true });
    await s.session.start();
    s.session.read([seg('the old card')]);
    s.view.card = 'c2';
    s.view.expected = ['maglione'];
    s.session.card({ lang: 'it-IT', expected: ['maglione'], script: [seg('sweater')] });
    // not read yet: the microphone is opening
    expect(s.spoken.map((x) => x.text)).toEqual(['the old card']);
    s.clock(50);
    expect(s.engine.starts.at(-1)).toMatchObject({ lang: 'it-IT' });
    expect(s.spoken.map((x) => x.text)).toEqual(['the old card', 'sweater']);
    // and it is not touched again when the reading ends
    const opened = s.engine.starts.length;
    s.spoken.at(-1)!.done!();
    s.clock(1000);
    expect(s.engine.starts).toHaveLength(opened);
    s.engine.say(['maglione']);
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    s.session.stop();
  });

  test('a long game: the microphone is renewed between cards, never while a card waits for its answer', async () => {
    const s = setup({ vocab: true });
    s.engine.longSessions = true;
    s.engine.withVolume();
    await s.session.start();
    const quiet = (ms: number) => {
      for (let i = 0; i < ms; i += 250) {
        s.engine.volume(0);
        s.clock(250);
      }
    };
    for (let n = 2; n <= 12; n++) {
      s.view.card = `c${n}`;
      const before = s.engine.starts.length;
      s.session.card({ lang: 'en-US', expected: [`word ${n}`], script: [seg(`card ${n}`)] });
      s.clock(50);
      expect(s.spoken.at(-1)!.text).toBe(`card ${n}`);
      s.spoken.at(-1)!.done!();
      const opened = s.engine.starts.length;
      expect(opened - before).toBeLessThanOrEqual(1);
      // 10 quiet seconds thinking: the microphone stays open all the time
      quiet(10_000);
      expect(s.engine.starts).toHaveLength(opened);
    }
    expect(s.engine.starts.length).toBeGreaterThan(3);
    s.session.stop();
  });

  test('a microphone slow to open does not keep the card silent for more than a second', async () => {
    const s = setup({ vocab: true });
    await s.session.start();
    s.engine.silentAbort = true;
    s.view.card = 'c2';
    s.session.card({ lang: 'it-IT', expected: [], script: [seg('sweater')] });
    s.clock(900);
    expect(s.spoken).toHaveLength(0);
    s.clock(150);
    expect(s.spoken.map((x) => x.text)).toEqual(['sweater']);
    s.session.stop();
  });

  describe('English words that sound alike', () => {
    beforeAll(() => loadSounds(data));
    const word = (w: string, over: Partial<SessionView> = {}) =>
      setup({ vocab: true, english: true, expected: answerVariants(w), ...over });

    test('one that sounds the same counts at once', async () => {
      const s = word('where');
      await s.session.start();
      s.engine.say(['were'], false);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      s.session.stop();
    });

    test('one that only comes close waits until the person has stopped', async () => {
      const s = word('shin');
      await s.session.start();
      s.engine.say(['hi'], false);
      expect(s.actions).toEqual([]);
      s.clock(SILENCE_MS - 50);
      expect(s.actions).toEqual([]);
      s.clock(100);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      // the final text of the same words does nothing more
      s.engine.say(['hi']);
      expect(s.actions).toHaveLength(1);
      s.session.stop();
    });

    test('a sentence that goes on is not taken half way', async () => {
      const s = word('shin');
      await s.session.start();
      s.engine.say(['hi'], false);
      s.clock(300);
      s.engine.say(['hi there my friend'], false);
      s.clock(2000);
      s.engine.say(['hi there my friend']);
      expect(s.actions).toEqual([]);
      s.session.stop();
    });

    test("another card's word, «right» / «wrong» and thinking aloud are not a bad answer", async () => {
      const s = word('light', { others: new Set(['late', 'light']) });
      await s.session.start();
      for (const w of ['late', 'right', 'wrong', 'um', 'no']) {
        s.engine.say([w]);
        s.clock(2000);
      }
      expect(s.actions).toEqual([]);
      s.engine.say(['lied']);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      s.session.stop();
    });

    test('«answer» is still the command', async () => {
      const s = word('dancer');
      await s.session.start();
      s.engine.say(['answer']);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      s.clock(5000);
      // no «correct» comes by itself: it was asked, not said
      expect(s.actions).toHaveLength(1);
      s.session.stop();
    });

    test("the phone's voice reading the Italian question is never the answer; the word after it is", async () => {
      const s = word('sheep');
      await s.session.start();
      s.session.read([seg('pecora', 'it-IT')]);
      s.clock(600);
      s.engine.say(['ship'], false); // the reading, badly written in English
      s.clock(SILENCE_MS + 50);
      expect(s.actions).toEqual([]);
      s.spoken[0]!.done!();
      s.clock(1000);
      s.engine.say(['ship cheap'], false);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      s.session.stop();
    });

    test('the other spellings of a finished sentence count too', async () => {
      const s = word('knee');
      await s.session.start();
      s.engine.say(['neat o', 'need']);
      expect(s.actions).toEqual([{ kind: 'reveal' }]);
      s.session.stop();
    });

    test('not in another language, and the vote before does not answer the next card', async () => {
      const it = word('where', { english: false });
      await it.session.start();
      it.engine.say(['wear']);
      expect(it.actions).toEqual([]);
      it.session.stop();
      const s = word('collar', { phase: 'answer' });
      await s.session.start();
      s.engine.say(['correct'], false);
      expect(s.actions).toHaveLength(1);
      s.view.phase = 'question';
      s.view.card = 'c2';
      s.view.expected = ['connect'];
      s.engine.say(['collect'], false);
      s.clock(SILENCE_MS + 50);
      s.session.stop();
      expect(s.actions).toHaveLength(1);
    });
  });

  test('no permission → onFatal, nothing runs', async () => {
    const s = setup();
    s.engine.granted = false;
    expect(await s.session.start()).toBe(false);
    expect(s.fatals).toEqual(['permission']);
  });

  test('what you say becomes an action; the card voice is not you', async () => {
    const s = setup({ phase: 'answer' });
    await s.session.start();
    s.session.read([seg('Is it right or wrong')]);
    // the echo comes after the voice has said the word
    s.clock(1000);
    s.engine.say(['right']);
    expect(s.actions).toEqual([]); // eco
    s.spoken[0]!.done!();
    s.clock(2000);
    s.engine.say(['correct']);
    expect(s.actions).toEqual([{ kind: 'grade', correct: true }]);
    s.session.stop();
  });

  test('readings go one after the other, and a new reading stops the old one', async () => {
    const s = setup();
    await s.session.start();
    s.session.read([seg('one'), seg('two')]);
    expect(s.spoken.map((x) => x.text)).toEqual(['one']);
    s.spoken[0]!.done!();
    expect(s.spoken.map((x) => x.text)).toEqual(['one', 'two']);
    s.session.read([seg('three')]);
    s.spoken[1]!.done!(); // la vecchia finisce dopo: non deve far partire altro
    expect(s.spoken.map((x) => x.text)).toEqual(['one', 'two', 'three']);
    s.session.stop();
  });

  test('"repeat" reads the last thing again from the start', async () => {
    const s = setup();
    await s.session.start();
    s.session.read([seg('hello there')]);
    s.spoken[0]!.done!();
    s.clock(3000);
    s.engine.say(['repeat']);
    expect(s.spoken.map((x) => x.text)).toEqual(['hello there', 'hello there']);
    expect(s.actions).toEqual([]); // ripetere non è un'azione dello schermo
    s.session.stop();
  });

  test('words: the right answer shows the card, and a moment later it is graded correct', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    // lo schermo ha cambiato fase e chiede la lettura della risposta
    s.view.phase = 'answer';
    s.session.read([seg('to give up')]);
    s.spoken[0]!.done!();
    s.clock(AUTO_GRADE_MS - 100);
    expect(s.actions).toHaveLength(1);
    s.clock(200);
    expect(s.actions).toEqual([{ kind: 'reveal' }, { kind: 'grade', correct: true }]);
    s.session.stop();
  });

  test('words: a long reading delays the grade until it is over', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    s.view.phase = 'answer';
    s.session.read([seg('to give up')]);
    s.clock(5000); // la voce sta ancora leggendo
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    s.spoken[0]!.done!();
    s.clock(1);
    expect(s.actions).toEqual([{ kind: 'reveal' }, { kind: 'grade', correct: true }]);
    s.session.stop();
  });

  test('words: saying "wrong" while the correct mark is on its way changes the grade', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    s.view.phase = 'answer';
    s.session.read([seg('to give up')]);
    s.spoken[0]!.done!();
    s.clock(500);
    s.engine.say(['wrong']);
    expect(s.actions).toEqual([{ kind: 'reveal' }, { kind: 'grade', correct: false }]);
    s.clock(10000);
    expect(s.actions).toHaveLength(2); // il «corretto» automatico non parte più
    s.session.stop();
  });

  test('words: while the right answer is read, a sound-alike of «wrong» does not turn it wrong', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    s.view.phase = 'answer';
    s.session.read([seg('a long way to give up')]);
    s.engine.say(['long']);
    s.spoken[0]!.done!();
    s.clock(500);
    s.engine.say(['strong']);
    s.clock(AUTO_GRADE_MS + 100);
    expect(s.actions).toEqual([{ kind: 'reveal' }, { kind: 'grade', correct: true }]);
    s.session.stop();
  });

  test('a sentence that goes on across cards: the new card shows (and hears) only the new words', async () => {
    const s = setup({ phase: 'answer' });
    await s.session.start();
    s.engine.say(['the house correct'], false);
    expect(s.actions).toEqual([{ kind: 'grade', correct: true }]);
    // the next card, while the same sentence is still being heard
    s.view.card = 'c2';
    s.view.phase = 'question';
    // right after the vote: the new words are a new sentence for the new card, an exact command counts at once
    s.clock(800);
    s.engine.say(['the house correct'], false);
    s.engine.say(['the House correct and now'], false);
    s.engine.say(['the House correct and now answer'], true);
    expect(s.heard.slice(1)).toEqual(['and now', 'and now answer']);
    expect(s.actions.at(-1)).toEqual({ kind: 'reveal' });
    // a new sentence starts clean
    s.engine.say(['hello']);
    expect(s.heard.at(-1)).toBe('hello');
    s.session.stop();
  });

  test('an answer that shares a word with the last one read is still the answer', async () => {
    const s = setup({ vocab: true, phase: 'answer', expected: [] });
    await s.session.start();
    s.session.read([seg('stop smoking')]);
    s.clock(900);
    s.engine.say(['stop smoking'], false);
    s.spoken[0]!.done!();
    s.clock(2500);
    s.engine.say(['stop smoking correct'], false);
    s.view.card = 'c2';
    s.view.phase = 'question';
    s.view.expected = answerVariants('gave up smoking');
    s.session.read([seg('ha smesso di fumare', 'it-IT')]);
    s.clock(1500);
    s.spoken[1]!.done!();
    s.clock(3000);
    s.engine.say(['stop smoking correct gave up smoking'], false);
    expect(s.actions.at(-1)).toEqual({ kind: 'reveal' });
    s.session.stop();
  });

  /* The answer said too soon: over the question, right as it ends, right after the vote. `prev` is the card before
     (its answer shares words with this one), `echo` what the microphone makes of the Italian question. */
  describe('the answer said early', () => {
    const early = async (o: {
      vote: string;
      late?: string[];
      reads: number;
      ends?: boolean;
      after?: number;
      echo?: string;
      boss?: boolean;
      fresh?: boolean;
    }) => {
      const s = setup({ vocab: true, phase: o.boss ? 'boss-a' : 'answer', expected: [] });
      await s.session.start();
      s.session.read([seg('give up smoking')]);
      s.clock(1000);
      let line = 'give up smoking';
      s.engine.say([line], false);
      s.spoken[0]!.done!();
      s.clock(700);
      line = `${line} ${o.vote}`;
      s.engine.say([line], !!o.fresh);
      s.view.card = 'c2';
      s.view.phase = o.boss ? 'boss-q' : 'question';
      s.view.expected = answerVariants('gave up smoking');
      s.view.answer = 'gave up smoking';
      s.session.read([seg('ha smesso di fumare', 'it-IT')]);
      s.clock(o.reads);
      if (o.ends) {
        s.spoken[1]!.done!();
        s.clock(o.after ?? 0);
      }
      // what the recognizer has by now of the old words (it may have corrected them)
      line = o.fresh ? '' : (o.late?.[0] ?? line);
      if (o.echo) line = `${line} ${o.echo}`.trim();
      const before = s.actions.length;
      for (const w of ['gave', 'up', 'smoking']) {
        line = `${line} ${w}`.trim();
        s.engine.say([line], false);
        s.clock(150);
      }
      const got = s.actions.slice(before);
      s.session.stop();
      return got;
    };
    const cases: [string, Parameters<typeof early>[0]][] = [
      ['over the question', { vote: 'correct', reads: 600 }],
      ['over the question, its echo in front', { vote: 'correct', reads: 900, echo: 'has me so' }],
      ['as the question ends', { vote: 'correct', reads: 1300, ends: true }],
      ['a moment after it', { vote: 'wrong', reads: 1300, ends: true, after: 400 }],
      [
        'with the echo of the question',
        { vote: 'wrong', reads: 1300, ends: true, echo: 'smooth so the fumare' },
      ],
      ['at once after the vote', { vote: 'correct', reads: 100 }],
      ['a new sentence after the vote', { vote: 'correct', reads: 500, fresh: true }],
      [
        'old words corrected to fewer',
        { vote: 'cor rect', late: ['give up smoking correct'], reads: 800 },
      ],
      [
        'old words corrected to more',
        { vote: 'wrong', late: ['give it up smoking wrong'], reads: 800 },
      ],
      ['in the boss, over the question', { vote: 'correct', reads: 500, boss: true }],
      ['in the boss, as it ends', { vote: 'wrong', reads: 1200, ends: true, boss: true }],
    ];
    test.each(cases)('%s', async (_name, o) => {
      expect(await early(o)).toEqual([{ kind: 'reveal' }]);
    });
  });

  test('the last words of a reading that was cut do not answer the next card', async () => {
    const s = setup({ vocab: true, phase: 'answer', expected: [] });
    await s.session.start();
    s.session.read([seg('give up'), seg('do not give up now')]);
    s.engine.say(['give'], false);
    // a tap on «correct» while the voice is reading: the next card has the same answer
    s.view.card = 'c2';
    s.view.phase = 'question';
    s.view.expected = answerVariants('give up');
    s.session.read([seg('arrendersi', 'it-IT')]);
    s.clock(300);
    s.engine.say(['give up do not give up'], false);
    expect(s.actions).toEqual([]);
    s.session.stop();
  });

  test("the bar shows the person's words, not the phone's own voice", async () => {
    const s = setup({
      vocab: true,
      phase: 'question',
      expected: answerVariants('gave up smoking'),
    });
    await s.session.start();
    s.engine.say(['Gave up smoking'], false);
    s.view.phase = 'answer';
    s.session.read([seg('gave up smoking')]);
    s.clock(800);
    s.engine.say(['Gave up smoking gave up smoking'], false);
    expect(s.heard.at(-1)).toBe('Gave up smoking');
    s.engine.say(['Gave up smoking gave up smoking wrong'], true);
    expect(s.heard.at(-1)).toBe('Gave up smoking wrong');
    // the voice still going, alone in a new sentence: nothing new to show
    const n = s.heard.length;
    s.session.read([seg('my uncle gave up')]);
    s.clock(900);
    s.engine.say(['my uncle'], false);
    expect(s.heard).toHaveLength(n);
    s.session.stop();
  });

  test('boss: the answer said right is not turned wrong by a sound-alike either', async () => {
    const s = setup({ vocab: true, phase: 'boss-q', expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    s.view.phase = 'boss-a';
    s.clock(800);
    s.engine.say(['long']);
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    s.clock(2500);
    s.engine.say(['wrong']);
    expect(s.actions.at(-1)).toEqual({ kind: 'grade', correct: false });
    s.session.stop();
  });

  test('words: if the card changes (you tapped), the automatic grade is dropped', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    s.view.phase = 'answer';
    s.session.read([seg('to give up')]);
    s.spoken[0]!.done!();
    s.view.card = 'c2';
    s.clock(AUTO_GRADE_MS + 100);
    expect(s.actions).toEqual([{ kind: 'reveal' }]);
    s.session.stop();
  });

  test('an answer with nothing to read is graded after the pause', async () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    await s.session.start();
    s.engine.say(['give up']);
    s.view.phase = 'answer';
    s.session.read([]);
    await Promise.resolve();
    s.clock(AUTO_GRADE_MS + 10);
    expect(s.actions).toEqual([{ kind: 'reveal' }, { kind: 'grade', correct: true }]);
    s.session.stop();
  });

  test('after stop nothing more happens', async () => {
    const s = setup({ phase: 'answer' });
    await s.session.start();
    s.session.stop();
    s.session.read([seg('late')]);
    expect(s.spoken).toEqual([]);
    s.engine.say(['correct']);
    expect(s.actions).toEqual([]);
  });

  test('phases are respected', async () => {
    const s = setup({ phase: 'grading' as Phase });
    await s.session.start();
    s.engine.say(['correct']);
    expect(s.actions).toEqual([]);
    s.session.stop();
  });
});
