import en from '@/core/i18n/lang/en.json';
import it from '@/core/i18n/lang/it.json';

import { VoiceBrain, allowedIntents, type VoiceView } from '../brain';
import { EchoFilter, buildCommands, answerVariants } from '../commands';

const dicts = { it: it.fc as Record<string, string>, en: en.fc as Record<string, string> };

function setup(view: Partial<VoiceView> = {}) {
  let t = 1000;
  const state: VoiceView = { phase: 'question', vocab: false, expected: [], ...view };
  const echo = new EchoFilter(() => t);
  const brain = new VoiceBrain(
    buildCommands(dicts, 'en', state.vocab),
    echo,
    () => state,
    () => t,
  );
  return {
    state,
    echo,
    brain,
    wait: (ms: number) => (t += ms),
    say: (...alts: string[]) => brain.hear({ alternatives: alts, isFinal: true }),
    part: (...alts: string[]) => brain.hear({ alternatives: alts, isFinal: false }),
  };
}

describe('answer forms', () => {
  test('short forms are also accepted written out or joined', () => {
    const v = answerVariants("I'd rather stay");
    expect(v).toEqual(
      expect.arrayContaining(['i d rather stay', 'id rather stay', 'i would rather stay']),
    );
    expect(answerVariants("don't worry")).toEqual(
      expect.arrayContaining(['do not worry', 'dont worry']),
    );
    expect(answerVariants('give up')).toEqual(['give up']);
  });
});

describe('voice game brain', () => {
  test('a card: "answer" reveals, "correct" grades, "wrong" grades the other way', () => {
    const s = setup();
    expect(s.say('show the answer')).toEqual({ kind: 'reveal' });
    s.state.phase = 'answer';
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
    s.wait(3000);
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
  });

  test('works in Italian too, whatever the app language', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('corretto')).toEqual({ kind: 'grade', correct: true });
  });

  test('"repeat" works in every phase that is waiting for you', () => {
    for (const phase of ['question', 'answer', 'auto-ok', 'ck', 'boss-q', 'boss-a'] as const) {
      const s = setup({ phase });
      expect([phase, s.say('repeat')]).toEqual([phase, { kind: 'repeat' }]);
    }
  });

  test('while the game is busy nothing is accepted', () => {
    for (const phase of ['idle', 'grading', 'ck-wait'] as const) {
      const s = setup({ phase });
      expect(allowedIntents(phase, false)).toEqual([]);
      expect([phase, s.say('correct')]).toEqual([phase, null]);
    }
  });

  test('"continue" and "boss" only at the checkpoint', () => {
    const s = setup({ phase: 'ck' });
    expect(s.say('continue')).toEqual({ kind: 'continue' });
    s.wait(3000);
    expect(s.say('boss round')).toEqual({ kind: 'boss' });
    const q = setup({ phase: 'question' });
    expect(q.say('continue')).toBeNull();
    expect(q.say('boss')).toBeNull();
  });

  test('the same command twice in a row is one command, then it works again', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('correct')).not.toBeNull();
    s.wait(500);
    expect(s.say('correct')).toBeNull();
    // a vote is not repeated for a few seconds, and it works again once the person speaks again
    s.wait(2000);
    expect(s.say('correct')).toBeNull();
    s.wait(3000);
    s.brain.newSession();
    expect(s.say('correct')).not.toBeNull();
  });

  test('different commands are not blocked by the previous one', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
    s.wait(2100);
    expect(s.say('repeat')).toEqual({ kind: 'repeat' });
  });

  test('the best alternative wins, not the first one', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('blah blah blah', 'correct')).toEqual({ kind: 'grade', correct: true });
  });

  test('a very long sentence that only contains a word is not a command', () => {
    const s = setup({ phase: 'answer' });
    const long =
      'this is honestly not what I would call a correct description of the thing that we were talking about earlier this morning at all';
    expect(s.say(long)).toBeNull();
  });

  test('the voice reading the card is not the user (echo)', () => {
    const s = setup({ phase: 'question' });
    s.echo.start('Is this statement right or wrong?');
    // the echo of a word comes after the voice has said it
    s.wait(1200);
    expect(s.say('right')).toBeNull();
    expect(s.say('wrong')).toBeNull();
    s.echo.end();
    s.wait(1000);
    expect(s.say('wrong')).toBeNull(); // ancora dentro la coda dell'eco
    // …and with the answer still hidden the person's own «wrong» does nothing either
    s.wait(1000);
    expect(s.say('wrong')).toBeNull();
  });

  test('loose sounds count only where they are allowed, and not as echo', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('write')).toEqual({ kind: 'grade', correct: true }); // «right»
    // a carta chiusa (frasi) il «largo» vale solo per «risposta»
    const q = setup({ phase: 'question' });
    expect(q.say('sir')).toEqual({ kind: 'reveal' });
    expect(setup({ phase: 'question' }).say('write')).toBeNull();
    const e = setup({ phase: 'answer' });
    e.echo.start('Please write the word right here');
    expect(e.say('write')).toBeNull();
  });

  test('a command that is still being spoken (interim) goes only if it is clear and short', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('correct')).toEqual({ kind: 'grade', correct: true });
    const long = setup({ phase: 'answer' });
    expect(long.part('hmm well I think that it was correct really')).toBeNull();
    const vague = setup({ phase: 'answer' });
    expect(vague.part('corr')).toBeNull();
  });

  test('interim then final of the same word makes one grade', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('correct')).not.toBeNull();
    s.state.phase = 'answer'; // la schermata non ha ancora cambiato fase
    expect(s.say('correct')).toBeNull();
  });
});

describe('voice game brain: a vote never repeats on the next card', () => {
  test('the final text of the same vote, later, does not vote the next card', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('wrong')).toEqual({ kind: 'grade', correct: false });
    // the next card is on screen: the study deck would take a vote even before the answer
    s.state.phase = 'question';
    s.wait(2500);
    expect(s.say('wrong')).toBeNull();
    expect(s.say('wrong', 'rong')).toBeNull();
  });

  test('a loose guess, then the final with another spelling, is still one vote', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('rong')).toEqual({ kind: 'grade', correct: false });
    s.state.phase = 'question';
    s.wait(3000);
    expect(s.say('wrong')).toBeNull();
  });

  test('the words already used are taken away from a longer sentence, the new ones count', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('wrong')).toEqual({ kind: 'grade', correct: false });
    s.state.phase = 'question';
    s.wait(2100);
    expect(s.say('wrong show the answer')).toEqual({ kind: 'reveal' });
  });

  test('the other spellings of a vote that was taken do not show the next word card', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.part('wrong')).toEqual({ kind: 'grade', correct: false });
    s.state.phase = 'question';
    s.wait(300);
    // the final text arrives with its other alternatives: nothing on the new card
    expect(s.say('wrong', 'long', 'rong', 'ron')).toBeNull();
    s.wait(1000);
    expect(s.say('long', 'rong')).toBeNull();
    // the person speaks again, a while later
    s.wait(3000);
    expect(s.say('answer')).toEqual({ kind: 'reveal' });
  });

  test('right after a vote, the rest of that sentence never counts', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.part('correct')).toEqual({ kind: 'grade', correct: true });
    s.state.phase = 'question';
    s.wait(500);
    // the same sentence goes on (no final in between): still the vote's words
    expect(s.part('correct answer')).toBeNull();
  });

  test('right after a vote, a NEW sentence that is exactly a command counts at once (no waiting)', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
    s.state.phase = 'question';
    s.wait(700);
    expect(s.part('answer')).toEqual({ kind: 'reveal' });
  });

  test('right after a vote, a new sentence that only SOUNDS like a command waits', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
    s.state.phase = 'question';
    s.wait(700);
    expect(s.say('ron')).toBeNull();
    s.wait(2000);
    expect(s.say('answer')).toEqual({ kind: 'reveal' });
  });

  test('the same final sent twice is the old sentence', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
    s.state.phase = 'answer';
    s.wait(300);
    expect(s.say('wrong')).toBeNull();
  });

  test('once the listening reopens after a vote, a quick «answer» on the next card counts at once', () => {
    const s = setup({ phase: 'answer', vocab: true });
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
    s.state.phase = 'question';
    s.wait(400);
    s.brain.newSession();
    expect(s.say('answer')).toEqual({ kind: 'reveal' });
  });

  test('in a new listening session the same word counts again', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
    s.state.phase = 'answer';
    s.wait(5000);
    s.brain.newSession();
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
  });

  test('"password" is accepted for "answer" but is not suggested to the microphone', () => {
    const c = buildCommands(dicts, 'en', false);
    expect(c.hints('en-US')).toContain('answer');
    expect(c.hints('en-US')).not.toContain('password');
    expect(setup().say('password')).toEqual({ kind: 'reveal' });
  });
});

describe('voice game brain: a new sentence or the end of the last one', () => {
  test('after a pause, the new words count on their own', () => {
    const s = setup({ phase: 'question', vocab: true, expected: ['apple'] });
    expect(s.part('i think it is something like')).toBeNull();
    s.wait(1000);
    // the recognizer glued «answer» to the old sentence: after the pause it is read on its own
    expect(s.part('i think it is something like answer')).toEqual({ kind: 'reveal' });
  });

  test('without a pause the words are the same sentence', () => {
    const s = setup({ phase: 'answer' });
    expect(s.part('this is honestly not what i would call')).toBeNull();
    s.wait(200);
    expect(
      s.part('this is honestly not what i would call a proper description of the thing'),
    ).toBeNull();
  });

  test('the last words of a sentence can be the command', () => {
    const s = setup({ phase: 'question', vocab: true, expected: ['apple'] });
    expect(s.say('uhm i really do not remember it answer')).toEqual({ kind: 'reveal' });
    const t = setup({ phase: 'answer' });
    expect(t.say('yes i knew that one correct')).toEqual({ kind: 'grade', correct: true });
  });

  test('«not correct» is never a correct', () => {
    const s = setup({ phase: 'answer' });
    expect(s.say('that was not correct')).not.toEqual({ kind: 'grade', correct: true });
  });

  test('the words after the pause can be the answer too', () => {
    const s = setup({ phase: 'question', vocab: true, expected: ['apple'] });
    expect(s.part('let me think')).toBeNull();
    s.wait(1200);
    expect(s.part('let me think apple')).toEqual({ kind: 'said-answer' });
  });
});

describe('voice game brain: words (vocabulary)', () => {
  const expected = answerVariants('to give up / give in');

  test('saying the answer is its own action', () => {
    const s = setup({ vocab: true, expected });
    expect(s.say('give up')).toEqual({ kind: 'said-answer' });
  });

  test('a near answer from the recogniser still counts', () => {
    const s = setup({ vocab: true, expected });
    expect(s.say('give op')).toEqual({ kind: 'said-answer' });
  });

  test('a wrong word does nothing', () => {
    const s = setup({ vocab: true, expected });
    expect(s.say('take off')).toBeNull();
  });

  test('«correct» and «wrong» before seeing the answer do nothing, on every card and in the boss', () => {
    for (const phase of ['question', 'boss-q'] as const)
      for (const vocab of [true, false])
        for (const word of ['correct', 'wrong', 'sbagliato', 'bro', 'i got it', 'rong']) {
          const at = [phase, vocab, word];
          expect([...at, setup({ phase, vocab, expected }).say(word)]).toEqual([...at, null]);
          expect([...at, setup({ phase, vocab, expected }).part(word)]).toEqual([...at, null]);
        }
  });

  test('a «wrong» said before the answer is opened with a tap does not vote it after', () => {
    const s = setup({ phase: 'boss-q', vocab: true, expected });
    expect(s.part('wrong')).toBeNull();
    s.state.phase = 'boss-a';
    s.state.expected = [];
    expect(s.part('wrong')).toBeNull();
    // the person says it again, now that the answer is there
    expect(s.say('wrong wrong')).toEqual({ kind: 'grade', correct: false });
  });

  test('«wrong, answer» with the answer hidden shows it', () => {
    const s = setup({ phase: 'boss-q', vocab: true, expected });
    expect(s.part('wrong')).toBeNull();
    expect(s.part('wrong answer')).toEqual({ kind: 'reveal' });
  });

  test('once the answer is on screen the grade is a real grade', () => {
    const s = setup({ vocab: true, expected, phase: 'answer' });
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
  });

  test('the answer is not taken from the voice reading the question', () => {
    const s = setup({ vocab: true, expected });
    s.echo.start('Which phrasal verb means to give up?');
    expect(s.say('give up')).toBeNull();
  });

  test('the answer said in other phases is ignored', () => {
    const s = setup({ vocab: true, expected, phase: 'answer' });
    expect(s.say('give up')).toBeNull();
  });
});

describe('voice game brain: the boss round, as on the website', () => {
  test('a word boss: the right word shows it (and counts it), «answer» shows it', () => {
    const s = setup({
      phase: 'boss-q',
      vocab: true,
      expected: answerVariants('to look forward to'),
    });
    expect(s.say('look forward to')).toEqual({ kind: 'said-answer' });
    const r = setup({ phase: 'boss-q', vocab: true, expected: ['apple'] });
    expect(r.say('answer')).toEqual({ kind: 'reveal' });
  });

  test('the vote counts once the answer is shown', () => {
    const s = setup({ phase: 'boss-a', vocab: true });
    expect(s.say('correct')).toEqual({ kind: 'grade', correct: true });
  });
});

describe('voice game brain: what the microphone writes for a command', () => {
  test('«I swear» is «answer», on every card and in the boss', () => {
    for (const phase of ['question', 'boss-q'] as const)
      for (const vocab of [true, false]) {
        const s = { phase, vocab, expected: vocab ? ['apple'] : [], answer: 'apple' };
        expect(setup(s).say('I swear')).toEqual({ kind: 'reveal' });
        expect(setup(s).part('I swear')).toEqual({ kind: 'reveal' });
      }
    const long = setup({ phase: 'question', vocab: true, expected: ['apple'] });
    expect(long.say('uhm i really do not remember I swear')).toEqual({ kind: 'reveal' });
  });

  test('«bro» is «wrong» once the answer is shown', () => {
    for (const phase of ['answer', 'boss-a'] as const) {
      expect(setup({ phase }).say('bro')).toEqual({ kind: 'grade', correct: false });
      expect(setup({ phase }).say('bro bro')).toEqual({ kind: 'grade', correct: false });
      // it is not a vote inside another sentence, and never against a «correct»
      expect(setup({ phase }).say('correct bro')).toEqual({ kind: 'grade', correct: true });
      expect(setup({ phase }).say('come on bro this is easy')).toBeNull();
    }
    // the answer said right is about to be marked correct
    expect(setup({ phase: 'auto-ok', vocab: true }).say('bro')).toBeNull();
  });

  test('not when the word is in the answer of the card', () => {
    const swear = {
      vocab: true,
      expected: answerVariants('to swear an oath'),
      answer: 'to swear an oath',
    };
    expect(setup({ phase: 'question', ...swear }).say('I swear')).toBeNull();
    expect(setup({ phase: 'question', answer: 'People swear in court' }).say('I swear')).toBeNull();
    expect(setup({ phase: 'answer', answer: 'bro, mate' }).say('bro')).toBeNull();
    // the right answer is still the right answer
    const s = setup({ phase: 'question', vocab: true, expected: answerVariants('to swear') });
    expect(s.say('I swear')).toEqual({ kind: 'said-answer' });
  });

  test('they are not suggested to the microphone', () => {
    const hints = buildCommands(dicts, 'en', true).hints('en-US');
    expect(hints).not.toContain('i swear');
    expect(hints).not.toContain('bro');
  });
});

describe("voice game brain: the phone's voice in the same sentence (one long listening session)", () => {
  test("the reading and the person in one sentence: only the person's words count", () => {
    const s = setup({ phase: 'question' });
    s.echo.start('What is the capital of France?');
    expect(s.part('what is the capital')).toBeNull();
    expect(s.part('what is the capital of france answer')).toEqual({ kind: 'reveal' });
  });

  test('the reading heard a little wrong is still the reading', () => {
    const s = setup({ phase: 'answer' });
    s.echo.start('The apple is red');
    expect(s.part('the apples is read')).toBeNull();
    expect(s.part('the apples is read correct')).toEqual({ kind: 'grade', correct: true });
  });

  test("the sentence stays the phone's after the reading ends, until it closes", () => {
    const s = setup({ phase: 'answer' });
    s.echo.start('Right here');
    expect(s.part('right')).toBeNull();
    s.echo.end();
    s.wait(4000);
    // still the same sentence: its «right here» is the phone's
    expect(s.part('right here')).toBeNull();
    expect(s.say('right here')).toBeNull();
    // the next sentence is the person's
    s.wait(500);
    expect(s.say('right')).toEqual({ kind: 'grade', correct: true });
  });

  test('a word the reading said once, said again by the person, counts («say boss … or continue», then «boss»)', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start(
      'Checkpoint 2. 80 percent, 3 to review. Say boss to practise them now, or continue.',
    );
    expect(s.part('checkpoint 2 80 percent 3 to review say boss')).toBeNull();
    expect(
      s.part('checkpoint 2 80 percent 3 to review say boss to practise them now or continue'),
    ).toBeNull();
    expect(
      s.part('checkpoint 2 80 percent 3 to review say boss to practise them now or continue boss'),
    ).toEqual({ kind: 'boss' });
  });

  test('«boss» said while the voice is still reading counts at once (the voice had not said it yet)', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start(
      'Checkpoint 2. 80 percent, 3 to review. Say boss to practise them now, or continue.',
    );
    expect(s.part('checkpoint 2 80 percent')).toBeNull();
    expect(s.part('checkpoint 2 80 percent boss')).toEqual({ kind: 'boss' });
  });

  test('the phone does not hear its own voice: «boss» / «continue» said alone while it reads count at once', () => {
    // the voice has already said its «boss» (the microphone did not hear it: nothing of the reading came in)
    const s = setup({ phase: 'ck' });
    s.echo.start('3 out of 5. Say boss to try the missed ones again, or continue.');
    s.wait(1500);
    expect(s.say('boss')).toEqual({ kind: 'boss' });
    const c = setup({ phase: 'ck' });
    c.echo.start('Boss defeated! Say continue.');
    c.wait(900);
    expect(c.part('continue')).toEqual({ kind: 'continue' });
  });

  test('…but when the microphone does hear the voice, its own lone «boss» is still the echo', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start('3 out of 5. Say boss to try the missed ones again, or continue.');
    expect(s.say('3 out of 5 say')).toBeNull();
    s.wait(1500);
    expect(s.say('boss')).toBeNull();
  });

  test('the microphone heard the start of the checkpoint reading: «boss» said after the voice ends is the person', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start(
      'Checkpoint 3. 78 percent, 2 to review. Say boss to practise them now, or continue.',
    );
    // the recognizer writes the score its own way and stops there (it never hears «say boss…»)
    expect(s.say('checkpoint 3 78% two to review')).toBeNull();
    s.wait(4000);
    s.echo.end();
    s.wait(300);
    expect(s.say('boss')).toEqual({ kind: 'boss' });
  });

  test('«boss» said over the reading, in the same sentence as its echo, is the person too', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start(
      'Checkpoint 3. 78 percent, 2 to review. Say boss to practise them now, or continue.',
    );
    s.wait(1200);
    expect(s.say('checkpoint 3 78 percent boss')).toEqual({ kind: 'boss' });
    // the voice's own «say boss» is still its echo
    const e = setup({ phase: 'ck' });
    e.echo.start(
      'Checkpoint 3. 78 percent, 2 to review. Say boss to practise them now, or continue.',
    );
    e.wait(2500);
    expect(e.say('checkpoint 3 78 percent 2 to review say boss to')).toBeNull();
  });

  test('over the voice «boss» heard as «bus» or «both», «continue» as «continued», count too', () => {
    const text =
      'Checkpoint 3. 78 percent, 2 to review. Say boss to practise them now, or continue.';
    for (const [heard, kind] of [
      ['bus', 'boss'],
      ['both', 'boss'],
      ['continued', 'continue'],
    ] as const) {
      const s = setup({ phase: 'ck' });
      s.echo.start(text);
      s.wait(1200);
      expect([heard, s.part(`checkpoint 3 78 percent ${heard}`)]).toEqual([heard, { kind }]);
    }
    // the voice's own words, heard the same wrong way, are still its echo
    const e = setup({ phase: 'ck' });
    e.echo.start(text);
    e.wait(6000);
    expect(
      e.say('checkpoint 3 78 percent 2 to review say bus to practise them now or continued'),
    ).toBeNull();
  });

  test('two boss rounds that end with the same words: the second reading is not taken for the person', () => {
    const s = setup({ phase: 'ck' });
    const text = '3 out of 5. Say boss to try the missed ones again, or continue.';
    const heard = '3 out of 5 say boss to try the missed ones again or continue';
    s.echo.start(text);
    s.wait(6000);
    expect(s.say(heard)).toBeNull();
    s.echo.end();
    s.wait(20000);
    s.echo.start(text);
    s.wait(6000);
    expect(s.say(heard)).toBeNull();
    s.wait(300);
    expect(s.say('boss')).toEqual({ kind: 'boss' });
  });

  test('«continue» while the boss result is read', () => {
    const s = setup({ phase: 'ck' });
    s.echo.start('Boss defeated! Say continue.');
    expect(s.part('boss defeated')).toBeNull();
    expect(s.part('boss defeated continue')).toEqual({ kind: 'continue' });
  });

  test("also in the next sentence: the reading's «boss» was already heard", () => {
    const s = setup({ phase: 'ck' });
    s.echo.start('Say boss to practise them now, or continue.');
    expect(s.say('say boss to practise them now or continue')).toBeNull();
    s.wait(300);
    expect(s.say('boss')).toEqual({ kind: 'boss' });
  });

  test('a sound-alike command after the reading counts too («brown» for «wrong»)', () => {
    const s = setup({ phase: 'answer' });
    s.echo.start('Please write it down');
    expect(s.part('please write it down')).toBeNull();
    expect(s.part('please write it down brown')).toEqual({ kind: 'grade', correct: false });
  });

  test('the answer said over the reading of the question', () => {
    const s = setup({ vocab: true, expected: answerVariants('to give up') });
    s.echo.start('Smettere di provare');
    expect(s.part('smettere di provare give up')).toEqual({ kind: 'said-answer' });
  });
});

describe('voice game brain: the answer said right, while it is read before the automatic «correct»', () => {
  test('a sound-alike of «wrong» in the reading never marks it wrong', () => {
    const s = setup({ vocab: true, phase: 'auto-ok' });
    s.echo.start('Along the river');
    expect(s.say('a long the river strong')).toBeNull();
    s.echo.end();
    s.wait(3000);
    expect(s.say('long')).toBeNull();
    expect(s.say('brown')).toBeNull();
  });

  test('«wrong» said exactly still counts, and a sound-alike of «correct» too', () => {
    const s = setup({ vocab: true, phase: 'auto-ok' });
    expect(s.say('wrong')).toEqual({ kind: 'grade', correct: false });
    const t = setup({ vocab: true, phase: 'auto-ok' });
    expect(t.say('write')).toEqual({ kind: 'grade', correct: true });
  });
});
