/**
 * Il «cervello» della partita a voce: riceve quello che il microfono ha sentito e decide COSA fare (rivela, vota,
 * continua…). Non parla, non ascolta, non tocca lo schermo: la schermata esegue l'azione. Così si prova con frasi finte.
 * Porta di `fc_voice_mode.php` (gestione dei risultati, eco, doppioni).
 */
import type { EngineResult } from '@/core/speech/recognizer';

import { eLaRisposta, type Ascolto } from './sounds';

import {
  EchoFilter,
  stripReading,
  NEGATIONS,
  normAnswer,
  normalize,
  saidTheAnswer,
  type CommandSet,
  type Intent,
  type Match,
  type Phase,
} from './commands';

export type VoiceAction =
  | { kind: 'repeat' }
  | { kind: 'reveal' }
  | { kind: 'grade'; correct: boolean }
  | { kind: 'continue' }
  | { kind: 'boss' }
  /** parole: ha detto la risposta giusta → mostrarla, leggerla, poi dare «corretto» */
  | { kind: 'said-answer' };

export interface VoiceView {
  phase: Phase;
  /** carta di parole: cambia come si interpreta quello che si dice */
  vocab: boolean;
  /** le forme accettate della risposta (parole, domanda in corso) */
  expected: readonly string[];
  /** the text of the card's answer: its own words («swear», «bro») are never taken for a command */
  answer?: string;
  /** the answer is an English word: a word that sounds like it is the answer too («were» for «where») */
  english?: boolean;
  /** the other words of the course: said, they are themselves and not a bad «shin» («chin») */
  others?: ReadonlySet<string>;
  /** the answer was said right and an automatic «correct» is coming (on a card it is the phase 'auto-ok') */
  autoVote?: boolean;
}

/** Lo stesso comando due volte di fila entro questo tempo è lo stesso comando (interim + final). */
export const DEDUPE_MS = 1800;
/**
 * After a vote, the same vote is not valid again for this long: the recognizer often sends the same words twice
 * (a quick guess, then the final text), and the second one must not vote the NEXT card.
 */
export const GRADE_DEDUPE_MS = 4000;
/**
 * Right after a vote the next card is being read: nothing said for this long counts, in the SAME listening session.
 * What the recognizer still sends (the end of the vote, its other spellings) would otherwise show or vote the next
 * card without the person saying a word. A new session cannot hold the old words: there everything counts at once
 * (otherwise a quick «answer» on the next card was lost and had to be said again).
 */
export const GRADE_SETTLE_MS = 2000;
/**
 * A pause this long between two results, while the text keeps growing, starts a NEW sentence: what comes after it is
 * also read on its own («hmm I think it's… [pause] answer» → «answer»).
 */
export const SENTENCE_PAUSE_MS = 800;
/** a command heard word for word (not just a similar sound) */
const EXACT_SCORE = 0.97;
/** The last words of a sentence can be a command on their own («I really don't remember, answer»). */
export const TAIL_MAX_WORDS = 4;

/** Un comando ancora «a metà» (interim) parte subito solo se è netto e corto. */
export const INTERIM_SCORE = 0.97;
export const INTERIM_LOOSE_SCORE = 0.99;
export const INTERIM_MAX_WORDS = 3;

/** Quali comandi hanno senso in ogni fase. */
export function allowedIntents(phase: Phase, vocab: boolean): readonly Intent[] {
  switch (phase) {
    case 'question':
    case 'boss-q':
      // before the answer is shown «correct» and «wrong» do nothing at all, in the boss too (Nico, 22/12/2026): a card
      // cannot be voted without having seen its answer
      return ['ripeti', 'risposta'];
    case 'answer':
    case 'auto-ok':
      return ['ripeti', 'corretto', 'errato'];
    case 'ck':
      return ['ripeti', 'continua', 'boss'];
    case 'boss-a':
      return ['ripeti', 'corretto', 'errato'];
    default:
      // idle, grading, ck-wait: si sta già facendo qualcosa
      return [];
  }
}

function toAction(intent: Intent): VoiceAction {
  switch (intent) {
    case 'ripeti':
      return { kind: 'repeat' };
    case 'risposta':
      return { kind: 'reveal' };
    case 'continua':
      return { kind: 'continue' };
    case 'boss':
      return { kind: 'boss' };
    case 'corretto':
    case 'errato':
      return { kind: 'grade', correct: intent === 'corretto' };
  }
}

const keyOf = (a: VoiceAction): string => (a.kind === 'grade' ? `grade:${a.correct}` : a.kind);

/** The words of `text` after those of `before` (counted: the recognizer may still fix a letter of the old ones). */
const afterText = (text: string, before: string): string =>
  normalize(text).split(' ').slice(before.split(' ').length).join(' ');

export class VoiceBrain {
  private lastKey = '';
  private lastAt = 0;
  /** the words already used for a command in this listening session: they come back in later results */
  private spent: string[] = [];
  private settledUntil = 0;
  /**
   * Per model (iOS 26 has two listening to the same audio): the text heard last, when it last changed (a long gap
   * before new words means a new sentence), and the text said before the pause.
   */
  private follow = new Map<string, { prevText: string; prevChange: number; base: string }>();
  /**
   * The last result closed a sentence (final). In a long session the next result is a NEW sentence: the old words, and
   * the wait after a vote, are over (unless the same final arrives twice).
   */
  private sentenceDone = false;
  private lastFinal = { text: '', at: 0 };
  /** the words now heard are a new sentence, begun after the last one closed (not the end of the old one) */
  private newSentence = false;
  /**
   * The reading that the phone was doing while this sentence was being heard: its words in the sentence are the
   * phone's voice, not the person (kept to the end of the sentence, which can close well after the reading).
   */
  private taint = '';
  /** the words of the reading that the sentences before already took (each is taken once) */
  private echoUsed: { reading: string; serial: number; used: boolean[] } = {
    reading: '',
    serial: 0,
    used: [],
  };
  /**
   * What was heard of this sentence while the answer was still hidden. If the answer is then opened (with a tap) the
   * recognizer sends those words again: a «wrong» said before seeing the answer must not vote it after.
   */
  private early: string[] = [];
  /** the words heard up to the end of the reading: what comes after them is the person's alone */
  private upToReading = '';
  /** what was said and not understood yet: if nothing else comes, the person has finished (see `silence`) */
  private waiting: { said: string; spent: string[]; expected: string } | null = null;
  /** the vote that started the wait: its words, said again in that time, are the recognizer repeating it */
  private settleIntent: Intent | null = null;

  constructor(
    private readonly commands: CommandSet,
    private readonly echo: EchoFilter,
    private readonly view: () => VoiceView,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Cosa fare con quello che ho sentito. `null` = niente (non era un comando, era l'eco, era un doppione). */
  hear(raw: EngineResult): VoiceAction | null {
    this.waiting = null;
    const first = normalize(raw.alternatives[0] ?? '');
    if (this.sentenceDone && first) {
      this.sentenceDone = false;
      // the same closed sentence sent again: still the old words
      if (first === this.lastFinal.text && this.now() - this.lastFinal.at < DEDUPE_MS) {
        if (raw.isFinal) this.sentenceDone = true;
        return null;
      }
      // a new sentence: the old words are gone (the wait after a vote stays, but see `act`)
      this.spent = [];
      this.early = [];
      this.follow.clear();
      this.newSentence = true;
      this.taint = '';
      this.upToReading = '';
    }
    const reading = this.echo.reading();
    if (reading && first) this.taint = reading;
    if (this.echo.sounding()) this.upToReading = first;
    if (raw.isFinal && first) {
      this.sentenceDone = true;
      this.lastFinal = { text: first, at: this.now() };
    }
    return this.act(raw);
  }

  private act(heard: EngineResult): VoiceAction | null {
    const view = this.view();
    const allowed = allowedIntents(view.phase, view.vocab);
    if (!allowed.length) return null;
    // over the voice that reads the checkpoint, «boss» often arrives as «bus» or «both»
    const raw =
      view.phase === 'ck'
        ? { ...heard, alternatives: heard.alternatives.map(this.commands.checkpointWords) }
        : heard;
    const hidden = view.phase === 'question' || view.phase === 'boss-q';
    if (!hidden && this.early.length) {
      this.spent = this.early;
      this.early = [];
    }
    const rest = this.track(raw);
    // the last words of the reading cut by the new card, still on their way: they are nobody's answer
    if (hidden && this.echo.isLeftover(this.unspent(raw)?.alternatives[0] ?? '')) {
      this.spent = raw.alternatives.map(normalize).filter(Boolean);
      return null;
    }
    let action: VoiceAction | null = this.saidOutLoud(raw, view);
    if (action) {
      // the answer, said by the person: nothing else to understand
    } else if (this.taint) {
      // the phone's voice is in this sentence: only the person's own words, and only when they are exact
      const settling = this.now() < this.settledUntil;
      if (settling && !this.newSentence) return null;
      const r = settling ? raw : this.unspent(raw);
      if (!r) return null;
      action = this.ownWords(r, view, allowed, settling);
    } else if (this.now() < this.settledUntil) {
      // right after a vote: the rest of that sentence never counts; a NEW sentence counts at once, but only when its
      // words are exactly a command (or the expected answer) — never a sound like the old vote
      if (!this.newSentence) return null;
      action = this.strict(raw, view, allowed);
    } else {
      const r = this.unspent(raw);
      if (!r) return null;
      action = this.decide(r, rest, view, allowed);
    }
    if (!action && hidden) this.early = raw.alternatives.map(normalize).filter(Boolean);
    if (!action || !this.fresh(action)) return null;
    this.early = [];
    this.spent = raw.alternatives.map(normalize).filter(Boolean);
    if (action.kind === 'grade') {
      this.settledUntil = this.now() + GRADE_SETTLE_MS;
      this.settleIntent = action.correct ? 'corretto' : 'errato';
      this.newSentence = false;
    }
    return action;
  }

  /**
   * The expected answer in the new words of the person. While the answer is hidden the phone reads only the question, so
   * these words are the person's as they are: taking «the words of the reading» out of them first lost the answer when
   * it shares a word with something read. Not when the reading says the answer itself.
   */
  private saidOutLoud(raw: EngineResult, view: VoiceView): VoiceAction | null {
    if (view.phase !== 'question' && view.phase !== 'boss-q') return null;
    const said = this.unspent(raw)?.alternatives[0] ?? '';
    if (!said.trim()) return null;
    if (this.taint && saidTheAnswer(this.taint, view.expected)) return null;
    // an exact command that is also close to the answer stays the command («right» and «wrong» are not one yet: they
    // do nothing before the answer is shown, unless the answer sounds just like them, «write»)
    const command = this.commands.exact(said, view.phase);
    if (command && allowedIntents(view.phase, view.vocab).includes(command)) return null;
    if (!command) {
      const written = this.said([said], view);
      if (written) return written;
    }
    return this.soundsRight(raw, said, view, !!command);
  }

  /**
   * English has many words that sound alike, and the recognizer writes one for the other. While the sentence can still
   * go on, only what sounds the same counts; when it is finished, also what comes close. In the words of the phone's
   * voice (it reads the question in another language, written here as English at random) only an identical sound.
   */
  private soundsRight(
    raw: EngineResult,
    said: string,
    view: VoiceView,
    command: boolean,
  ): VoiceAction | null {
    if (!view.vocab || !view.english || !view.expected.length) return null;
    const right = (text: string, how: Ascolto): boolean =>
      eLaRisposta(normAnswer(text), view.expected, how, view.others);
    if (command) return right(said, 'stretto') ? { kind: 'said-answer' } : null;
    // what is left of the sentence of an old vote is not an answer to this card
    if (this.now() < this.settledUntil && !this.newSentence)
      return right(said, 'stretto') ? { kind: 'said-answer' } : null;
    if (this.taint && right(said, 'stretto')) return { kind: 'said-answer' };
    // after the reading: only the words that came after it
    const own = this.taint
      ? this.echo.sounding()
        ? ''
        : this.upToReading
          ? afterText(said, this.upToReading)
          : said
      : said;
    if (!own) return null;
    if (right(own, raw.isFinal ? 'finita' : 'subito')) return { kind: 'said-answer' };
    // a finished sentence comes with its other spellings: one of them may be the word
    if (raw.isFinal && !this.taint && !this.spent.length)
      for (const other of raw.alternatives.slice(1))
        if (!this.commands.exact(other, view.phase) && right(other, 'finita'))
          return { kind: 'said-answer' };
    if (!raw.isFinal)
      this.waiting = {
        said: own,
        spent: raw.alternatives.map(normalize).filter(Boolean),
        expected: view.expected.join('|'),
      };
    return null;
  }

  /**
   * Nothing new for a moment after some words: the person has finished, even if the recognizer has not said so yet
   * (its final text comes late). Now what comes close to the answer counts.
   */
  silence(): VoiceAction | null {
    const w = this.waiting;
    this.waiting = null;
    if (!w) return null;
    const view = this.view();
    if (view.phase !== 'question' && view.phase !== 'boss-q') return null;
    if (view.expected.join('|') !== w.expected) return null;
    if (!eLaRisposta(normAnswer(w.said), view.expected, 'finita', view.others)) return null;
    const action: VoiceAction = { kind: 'said-answer' };
    if (!this.fresh(action)) return null;
    this.early = [];
    this.spent = w.spent;
    return action;
  }

  /** Only what is exactly a command, or exactly the expected answer (the first transcript, not the echo). */
  private strict(r: EngineResult, view: VoiceView, allowed: readonly Intent[]): VoiceAction | null {
    const first = r.alternatives[0] ?? '';
    if (!first.trim() || this.echo.isEcho(first)) return null;
    // the whole sentence, or its last words («… and now answer»), exactly a command
    const words = normalize(first).split(' ').filter(Boolean);
    for (let k = words.length; k >= 1; k--) {
      if (k < words.length && k > TAIL_MAX_WORDS) continue;
      const before = words[words.length - k - 1];
      if (before && NEGATIONS.has(before)) continue;
      const intent = this.commands.exact(words.slice(-k).join(' '), view.phase);
      if (!intent) continue;
      // the vote just taken, again: the recognizer repeating it (also as «ron» for «wrong»), not a new command
      if (intent === this.settleIntent) return null;
      if (allowed.includes(intent)) return toAction(intent);
    }
    const said = this.said([first], view);
    if (said) return said;
    const alike = this.alike(first, view, allowed);
    return alike && alike !== this.settleIntent ? toAction(alike) : null;
  }

  /** The words of the card's answer: said, they are the answer and not a command that sounds like them. */
  private inAnswer(words: readonly string[], view: VoiceView): boolean {
    const own = ` ${[view.answer ?? '', ...view.expected].map(normalize).join(' ')} `;
    return words.some((w) => own.includes(` ${w} `));
  }

  /** «I swear» is «answer» and «bro» is «wrong», when it is all that was said and it is not in the card's answer. */
  private alike(text: string, view: VoiceView, allowed: readonly Intent[]): Intent | null {
    const m = this.commands.misheard(text);
    if (!m || !allowed.includes(m.intent) || this.inAnswer(m.words, view)) return null;
    // the answer was said right and its «correct» is coming: only a real «wrong» turns it round
    if (m.intent === 'errato' && (view.phase === 'auto-ok' || view.autoVote)) return null;
    return m.intent;
  }

  /** The loose match of a text, unless its sound-alike is a real word of the card's answer. */
  private loose(
    text: string,
    intents: readonly Intent[],
    view: VoiceView,
    allowed: readonly Intent[],
  ): Match | null {
    const m = this.commands.misheard(text);
    if (m && this.inAnswer(m.words, view)) return null;
    return this.commands.matchLoose(
      text,
      intents.filter((i) => allowed.includes(i)),
    );
  }

  /**
   * A sentence with the reading in it: take the reading's words out, then read what is left like any sentence
   * (sound-alike commands too: «brown» for «wrong»). Right after a vote only exact commands, never the same vote.
   */
  private ownWords(
    r: EngineResult,
    view: VoiceView,
    allowed: readonly Intent[],
    settling: boolean,
  ): VoiceAction | null {
    // (the same sentence read a second time — two boss rounds that end alike — is a new reading: nothing taken yet)
    const live = this.echo.reading() === this.taint;
    const before =
      this.echoUsed.reading === this.taint && (!live || this.echoUsed.serial === this.echo.serial)
        ? this.echoUsed.used
        : [];
    // At a checkpoint / the end of a boss round the reading says the commands itself («say boss … or continue»).
    // When nothing of this reading has come in (the phone does not hear its own voice), a sentence that is exactly
    // «boss» or «continue» is the person, said over the voice: it counts at once, as Nico asked.
    if (view.phase === 'ck' && !before.some(Boolean)) {
      const whole = normalize(r.alternatives[0] ?? '');
      const intent = whole ? this.commands.exact(whole, view.phase) : null;
      if (intent && allowed.includes(intent) && !(settling && intent === this.settleIntent))
        return toAction(intent);
    }
    // the reading being read now: only the words the voice has reached; an earlier one: all of it was said
    const spoken = live ? this.echo.spokenWords() : Infinity;
    // at a checkpoint the reading says «boss» and «continue» too: alone, those are the person's (Nico, 20/12/2026)
    const guarded =
      view.phase === 'ck' ? (w: string) => this.commands.exact(w, view.phase) !== null : undefined;
    const strip = stripReading(r.alternatives[0] ?? '', this.taint, before, spoken, guarded);
    // a sentence that ended keeps the reading's words it took: the next sentence cannot take them again
    if (r.isFinal)
      this.echoUsed = { reading: this.taint, serial: this.echo.serial, used: strip.used };
    const mine = strip.text;
    if (!mine) return null;
    const words = mine.split(' ');
    for (let k = Math.min(TAIL_MAX_WORDS, words.length); k >= 1; k--) {
      const before = words[words.length - k - 1];
      if (before && NEGATIONS.has(before)) continue;
      const intent = this.commands.exact(words.slice(-k).join(' '), view.phase);
      if (!intent || !allowed.includes(intent)) continue;
      if (settling && intent === this.settleIntent) return null;
      return toAction(intent);
    }
    if (settling) return this.said([mine], view);
    // the last words as a sentence of their own (what the person said after the reading), then all that is left
    const tailAlone = words.slice(-TAIL_MAX_WORDS).join(' ');
    for (const text of tailAlone === mine ? [mine] : [tailAlone, mine]) {
      const alone = { ...r, alternatives: [text] };
      const a = r.isFinal ? this.final(alone, view, allowed) : this.interim(alone, view, allowed);
      if (a) return a;
    }
    return null;
  }

  /**
   * The card changed in the middle of a sentence: the rest of it (the session gives only the new words) is like a
   * new sentence for the new card: an exact command counts at once, even right after a vote. What was read for the old
   * card is over too: a word of this answer that is also in the last one («give up» → «gave up smoking») is the person.
   */
  newCard(): void {
    this.waiting = null;
    this.upToReading = '';
    this.taint = '';
    this.echoUsed = { reading: '', serial: 0, used: [] };
    this.spent = [];
    this.early = [];
    this.follow.clear();
    this.newSentence = true;
  }

  /** A new listening session starts: what was said before is gone from the transcript. */
  newSession(): void {
    this.spent = [];
    this.early = [];
    this.follow.clear();
    this.settledUntil = 0;
    this.sentenceDone = false;
    this.newSentence = false;
    this.taint = '';
    this.upToReading = '';
    this.waiting = null;
  }

  /**
   * Two ways to read what was heard: as the end of the sentence already started, or (after a pause, or in its last
   * words) as a new sentence. The newest words win: they are what the person wants now.
   */
  private decide(
    r: EngineResult,
    rest: string,
    view: VoiceView,
    allowed: readonly Intent[],
  ): VoiceAction | null {
    const first = normalize(r.alternatives[0] ?? '');
    // 1. the words after a pause, as a sentence of their own
    if (rest && rest !== first) {
      const alone = { ...r, alternatives: [rest] };
      const a = r.isFinal ? this.final(alone, view, allowed) : this.interim(alone, view, allowed);
      if (a) return a;
    }
    // 2. the last words, when they are exactly a command
    const tail = this.tail(r.alternatives, view, allowed);
    if (tail) return tail;
    // 3. the whole sentence
    return r.isFinal ? this.final(r, view, allowed) : this.interim(r, view, allowed);
  }

  /** Follows the text as it grows; returns the words said after a pause (or '' if there was none). */
  private track(raw: EngineResult): string {
    const t = normalize(raw.alternatives[0] ?? '');
    const now = this.now();
    if (!t) return '';
    const key = raw.source ?? '';
    const f = this.follow.get(key) ?? { prevText: '', prevChange: now, base: '' };
    this.follow.set(key, f);
    if (f.base && !t.startsWith(`${f.base} `)) f.base = '';
    if (
      f.prevText &&
      t !== f.prevText &&
      t.startsWith(`${f.prevText} `) &&
      now - f.prevChange >= SENTENCE_PAUSE_MS
    ) {
      f.base = f.prevText;
    }
    if (t !== f.prevText) {
      f.prevText = t;
      f.prevChange = now;
    }
    return f.base ? t.slice(f.base.length).trim() : '';
  }

  /** The last 1–4 words of a sentence that are exactly a command (and not «not correct»). */
  private tail(
    alts: readonly string[],
    view: VoiceView,
    allowed: readonly Intent[],
  ): VoiceAction | null {
    for (const alt of alts.slice(0, 3)) {
      if (!alt.trim() || this.echo.isEcho(alt)) continue;
      const words = normalize(alt).split(' ').filter(Boolean);
      if (words.length < 2) continue;
      for (let k = Math.min(TAIL_MAX_WORDS, words.length - 1); k >= 1; k--) {
        const before = words[words.length - k - 1];
        if (before && NEGATIONS.has(before)) continue;
        const piece = words.slice(-k).join(' ');
        if (this.echo.isEcho(piece)) continue;
        const intent = this.commands.exact(piece, view.phase);
        if (intent && allowed.includes(intent)) return toAction(intent);
        // «… I swear» at the end is «answer»; «… bro» at the end is not a vote («correct, bro»)
        const alike = k > 1 ? this.alike(piece, view, allowed) : null;
        if (alike === 'risposta') return toAction(alike);
      }
    }
    return null;
  }

  /**
   * The recognizer keeps the words of a command in its next results (the quick guess, then the final text, or the
   * whole sentence so far). Take away what was already used, so it cannot act twice, on the next card too.
   * `null` = nothing new was said.
   */
  private unspent(r: EngineResult): EngineResult | null {
    if (!this.spent.length) return r;
    const first = normalize(r.alternatives[0] ?? '');
    if (!first) return r;
    const used = this.spent.find((s) => first === s || first.startsWith(`${s} `));
    if (!used) {
      // the main text is not the old one at all: someone is speaking again
      this.spent = [];
      return r;
    }
    // the other alternatives are other spellings of the same old words: they must not count either
    const rest = first.slice(used.length).trim();
    return rest ? { ...r, alternatives: [rest] } : null;
  }

  /** Dopo un comando, lo stesso per un attimo non vale: la schermata cambia fase e il riconoscitore ripete. */
  private fresh(a: VoiceAction): boolean {
    const t = this.now();
    const key = keyOf(a);
    const window = a.kind === 'grade' ? GRADE_DEDUPE_MS : DEDUPE_MS;
    if (key === this.lastKey && t - this.lastAt < window) return false;
    this.lastKey = key;
    this.lastAt = t;
    return true;
  }

  private commandOf(m: Match | null, allowed: readonly Intent[], view: VoiceView) {
    if (!m || !allowed.includes(m.intent)) return null;
    // the answer was said right and is being read before the automatic «correct»: only an exact «wrong» turns it
    // round («long», «rung», «brown» are words of the reading heard a little wrong)
    if (
      (view.phase === 'auto-ok' || view.autoVote) &&
      m.intent === 'errato' &&
      (m.loose || m.score < EXACT_SCORE)
    )
      return null;
    return toAction(m.intent);
  }

  private said(alts: readonly string[], view: VoiceView): VoiceAction | null {
    // the word to guess: on a card, and in front of the boss (as on the website)
    if (!view.vocab || (view.phase !== 'question' && view.phase !== 'boss-q')) return null;
    if (!view.expected.length) return null;
    return alts.some((a) => saidTheAnswer(a, view.expected)) ? { kind: 'said-answer' } : null;
  }

  private final(r: EngineResult, view: VoiceView, allowed: readonly Intent[]): VoiceAction | null {
    const heard = r.alternatives.filter((a) => a.trim() && !this.echo.isEcho(a));
    if (!heard.length) return null;
    let best: Match | null = null;
    for (const a of heard) {
      const m = this.commands.match(a, view.phase);
      if (m && allowed.includes(m.intent) && (!best || m.weighted > best.weighted)) best = m;
    }
    const said = this.said(heard, view);
    // the expected answer said exactly beats a command that only sounds like it («run» ≈ «wrong»)
    if (said && (!best || best.score < EXACT_SCORE)) return said;
    const command = this.commandOf(best, allowed, view);
    if (command) return command;
    if (said) return said;
    const alike = this.alike(heard[0]!, view, allowed);
    if (alike) return toAction(alike);
    // niente di netto: l'ascolto «largo» (suoni vicini), ma mai su quello che è solo la voce che legge
    const loose = this.commands.looseIntents(view.phase).filter((i) => allowed.includes(i));
    if (!loose.length) return null;
    for (const a of heard) {
      if (this.echo.isWideEcho(a)) continue;
      const m = this.loose(a, loose, view, allowed);
      const action = this.commandOf(m, allowed, view);
      if (action) return action;
    }
    return null;
  }

  private interim(
    r: EngineResult,
    view: VoiceView,
    allowed: readonly Intent[],
  ): VoiceAction | null {
    const first = r.alternatives[0];
    if (!first || !first.trim() || this.echo.isEcho(first)) return null;
    const words = normalize(first).split(' ').filter(Boolean).length;
    if (words <= INTERIM_MAX_WORDS) {
      const m = this.commands.match(first, view.phase);
      const said = this.said([first], view);
      if (said && (!m || m.score < EXACT_SCORE)) return said;
      if (m && m.score >= INTERIM_SCORE) {
        const action = this.commandOf(m, allowed, view);
        if (action) return action;
      }
    }
    const said = this.said([first], view);
    if (said) return said;
    const alike = this.alike(first, view, allowed);
    if (alike) return toAction(alike);
    const loose = this.commands.looseIntents(view.phase).filter((i) => allowed.includes(i));
    if (loose.length && !this.echo.isWideEcho(first)) {
      const m = this.loose(first, loose, view, allowed);
      if (m && m.score >= INTERIM_LOOSE_SCORE) return this.commandOf(m, allowed, view);
    }
    return null;
  }
}
