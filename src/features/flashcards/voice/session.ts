/**
 * Una sessione di partita a voce: tiene acceso il microfono (`Listener`), manda quello che sente al cervello
 * (`VoiceBrain`), legge le carte con la voce del telefono e segna come «eco» tutto quello che legge. Non conosce lo
 * schermo: gli dice cosa fare con `onAction` e riceve la fase di gioco con `getView`. Porta di `fc_voice_mode.php`.
 */
import {
  Listener,
  type EngineResult,
  type FatalReason,
  type ListenerState,
  type SpeechEngine,
} from '@/core/speech/recognizer';

import { VoiceBrain, type VoiceAction, type VoiceView } from './brain';
import { EchoFilter, normalize, stripReading, type CommandSet } from './commands';
import type { Segment } from './reading';

/** Nelle parole, dopo che si è sentita la risposta giusta: almeno questo tempo prima di segnarla corretta. */
export const AUTO_GRADE_MS = 1800;

export interface SessionView extends VoiceView {
  /** la carta in gioco: se cambia, la risposta «in arrivo» non vale più */
  card: string;
}

export interface SessionDeps {
  engine: SpeechEngine;
  speak: (
    text: string,
    lang: string,
    opts: { once?: boolean; done?: () => void; chain?: boolean },
  ) => Promise<void> | void;
  stopSpeaking: () => void;
  commands: CommandSet;
  /** lingua dei comandi («it-IT», «en-US», «en-GB») */
  lang: string;
  getView: () => SessionView;
  onAction: (a: VoiceAction) => void;
  onState?: (s: ListenerState) => void;
  /** l'ultima frase sentita (per mostrarla) */
  onHeard?: (text: string, final: boolean) => void;
  onSpeaking?: (on: boolean) => void;
  onFatal?: (why: FatalReason) => void;
  now?: () => number;
}

/** the longest wait for the end of a reading before the microphone takes the new card's words anyway */
export const MAX_TUNE_WAIT_MS = 8000;
/** no new words for this long: the person has finished speaking */
export const SILENCE_MS = 650;
/** the longest a new card waits to be read while the microphone reopens */
export const MAX_OPEN_WAIT_MS = 1000;

export class VoiceSession {
  private readonly echo: EchoFilter;
  private readonly brain: VoiceBrain;
  private readonly listener: Listener;
  private readonly now: () => number;
  /** cambia a ogni lettura nuova: quelle vecchie si fermano */
  private token = 0;
  /** the reading in progress (its token), or 0: while the card is read, the microphone is not reopened */
  private reading = 0;
  /** new words to listen for, waiting for the reading to end (or for this timer) */
  private pendingTune = false;
  private tuneTimer: ReturnType<typeof setTimeout> | null = null;
  private last: Segment[] = [];
  /** a new card's reading, waiting for the microphone that is reopening */
  private gate: (() => void) | null = null;
  private gateTimer: ReturnType<typeof setTimeout> | null = null;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  /** c'è una risposta giusta sentita e un «corretto» in arrivo */
  private auto: { card: string; since: number } | null = null;
  private autoTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private listenerState: ListenerState = 'off';
  /** where the microphone listens now: the language, and the words to expect (the answer first) */
  private tuned: { lang: string; hints: string[] };

  constructor(private readonly d: SessionDeps) {
    this.now = d.now ?? (() => Date.now());
    this.tuned = { lang: d.lang, hints: d.commands.hints(d.lang) };
    this.echo = new EchoFilter(this.now);
    this.brain = new VoiceBrain(
      d.commands,
      this.echo,
      () => {
        const v = d.getView();
        // la risposta è stata sentita: si aspetta il «corretto» automatico
        if (!this.auto) return v;
        if (v.phase === 'answer') return { ...v, phase: 'auto-ok', autoVote: true };
        // in the boss too: the answer said right is shown and read, and the «correct» comes by itself
        return v.phase === 'boss-a' ? { ...v, autoVote: true } : v;
      },
      this.now,
    );
    this.listener = new Listener(
      d.engine,
      {
        onResult: (raw) => {
          this.clearSilence();
          // in one long listening session a sentence can go on across cards: what was heard before the card changed
          // belongs to the old card (on screen and for the commands)
          const r = this.onlyThisCard(raw);
          if (!r) return;
          const first = r.alternatives[0];
          // anche le parole a metà frase: si vede subito cosa sta capendo
          const mine = first ? this.withoutReading(first, r.isFinal) : '';
          if (mine) d.onHeard?.(mine, r.isFinal);
          const action = this.brain.hear(r);
          if (action) this.run(action);
          else if (!r.isFinal)
            this.silenceTimer = setTimeout(() => {
              const late = this.stopped ? null : this.brain.silence();
              if (late) this.run(late);
            }, SILENCE_MS);
        },
        onState: (s) => {
          // a NEW session (not just the end of a sentence in a long one): the old words are gone
          if (s === 'listening' && this.listenerState === 'starting') {
            this.brain.newSession();
            this.sentence = { text: '', done: true, card: this.sentence.card, before: '' };
            this.words = 0;
            this.readings = this.echo.reading()
              ? this.readings.slice(-1).map((x) => ({ ...x, from: 0 }))
              : [];
          }
          this.listenerState = s;
          d.onState?.(s);
          if (s === 'listening') this.openGate();
        },
        onFatal: (why) => {
          this.halt();
          d.onFatal?.(why);
        },
      },
      undefined,
      this.now,
    );
  }

  /** The sentence being heard: its text so far, whether it ended, and its part heard before this card. */
  private sentence = { text: '', done: true, card: '', before: '' };

  private onlyThisCard(r: EngineResult): EngineResult | null {
    const first = r.alternatives[0] ?? '';
    const card = this.d.getView().card;
    const s = this.sentence;
    if (s.done) {
      // a new sentence: nothing before it
      this.sentence = { text: first, done: r.isFinal, card, before: '' };
      return r;
    }
    if (card !== s.card) {
      // the card changed in the middle of this sentence: what it had so far stays with the old card
      s.before = s.text;
      s.card = card;
      this.brain.newCard();
      // the words are counted again from this card: only the reading of this card can be in them
      this.readings = this.readings.slice(-1).map((x) => ({ ...x, from: 0 }));
      this.words = 0;
    }
    s.text = first;
    s.done = r.isFinal;
    if (!s.before) return r;
    const alternatives = r.alternatives
      .map((a) => afterWords(a, s.before))
      .filter((a): a is string => !!a);
    return alternatives.length ? { ...r, alternatives } : null;
  }

  /**
   * The readings that began during the sentence being heard, and after how many of its words. Their words, picked up by
   * the microphone, are the phone's voice: they are not shown as if the person had said them.
   */
  private readings: { from: number; text: string; used: boolean[] }[] = [];
  private words = 0;

  /** What was heard, without the words of the phone's own voice; '' when it was all the phone. */
  private withoutReading(text: string, isFinal: boolean): string {
    const words = text.trim().split(/\s+/).filter(Boolean);
    this.words = isFinal ? 0 : words.length;
    const out = words.slice(0, this.readings[0]?.from ?? words.length);
    this.readings.forEach((r, i) => {
      const said = words.slice(r.from, this.readings[i + 1]?.from ?? words.length);
      if (!said.length) return;
      const strip = stripReading(said.join(' '), r.text, r.used);
      // the words as they were heard (stripReading gives them without capitals and accents)
      const left = strip.text.split(' ').filter(Boolean);
      for (const w of said) {
        if (!left.length) break;
        if (normalize(w) === left[0]) {
          out.push(w);
          left.shift();
        } else if (left.join(' ').startsWith(`${normalize(w)} `)) {
          // «I'd» is two words once written plainly
          out.push(w);
          left.splice(0, normalize(w).split(' ').length);
        }
      }
      if (isFinal) r.used = strip.used;
    });
    // the sentence ended: only a reading still going (or just ended) can be in the next one
    if (isFinal)
      this.readings = this.echo.reading()
        ? this.readings.slice(-1).map((r) => ({ ...r, from: 0 }))
        : [];
    return out.join(' ');
  }

  /** Chiede il permesso e accende il microfono. `false` = non si può (`onFatal` ha già detto perché). */
  async start(): Promise<boolean> {
    const ok = await this.listener.begin(this.tuned.lang, this.tuned.hints);
    // the card may have changed while the permission was asked
    if (ok) this.listener.retune(this.tuned.lang, this.tuned.hints);
    return ok;
  }

  /**
   * Where to listen now (as on the website): on a word card the microphone listens in the language of the ANSWER, and
   * is told the expected answer first — that is where the transcript must be precise. Otherwise the commands' language.
   */
  tune(lang: string, expected: readonly string[], context: readonly string[] = []): void {
    this.aim(lang, expected, context);
    if (this.stopped) return;
    // reopening the microphone while the card is being read makes iPhone's voice stumble: wait for the end of it
    if (this.reading === this.token && this.reading !== 0) {
      this.pendingTune = true;
      if (!this.tuneTimer) this.tuneTimer = setTimeout(() => this.applyTune(), MAX_TUNE_WAIT_MS);
      return;
    }
    this.applyTune();
  }

  /**
   * A new card is on screen. If the microphone has to be reopened (another language, or it is time to renew it) it is
   * done NOW, before the card is read: the phone's voice is not cut, and when the person speaks it is listening.
   */
  card(o: {
    lang: string;
    expected: readonly string[];
    context?: readonly string[];
    script: readonly Segment[];
  }): void {
    this.aim(o.lang, o.expected, o.context ?? []);
    if (this.stopped) return;
    this.closeGate();
    // the reading of the old card is over
    const mine = ++this.token;
    this.reading = 0;
    this.d.stopSpeaking();
    const reopening = this.applyTune() || this.listener.freshen();
    if (!reopening) {
      this.read(o.script);
      return;
    }
    this.d.onSpeaking?.(false);
    this.last = [...o.script];
    this.gate = () => {
      if (mine === this.token) this.read(o.script);
    };
    this.gateTimer = setTimeout(() => this.openGate(), MAX_OPEN_WAIT_MS);
  }

  private clearSilence(): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
  }

  private openGate(): void {
    const go = this.gate;
    this.closeGate();
    go?.();
  }

  private closeGate(): void {
    this.gate = null;
    if (this.gateTimer) clearTimeout(this.gateTimer);
    this.gateTimer = null;
  }

  /** The language and the words to listen for, from now on. */
  private aim(lang: string, expected: readonly string[], context: readonly string[]): void {
    const answer = expected.filter((v) => v.split(' ').length <= 4).slice(0, 20);
    const commands = this.d.commands.hints(lang);
    // the card's example sentences: the answer heard inside its own sentence is written right more often
    const sentences = context.filter((c) => c && c.split(' ').length <= 14).slice(0, 3);
    const hints = [
      ...answer,
      ...sentences,
      ...commands,
      ...(lang === this.d.lang ? [] : this.d.commands.hints(this.d.lang)),
    ]
      .filter((h, i, a) => a.indexOf(h) === i)
      .slice(0, 100);
    this.tuned = { lang, hints };
  }

  /** `true` = the microphone is being reopened. */
  private applyTune(): boolean {
    this.pendingTune = false;
    if (this.tuneTimer) clearTimeout(this.tuneTimer);
    this.tuneTimer = null;
    return !this.stopped && this.listener.retune(this.tuned.lang, this.tuned.hints);
  }

  stop(): void {
    if (this.stopped) return;
    this.halt();
    this.listener.end();
  }

  private halt(): void {
    this.stopped = true;
    this.closeGate();
    this.clearSilence();
    if (this.tuneTimer) clearTimeout(this.tuneTimer);
    this.tuneTimer = null;
    this.token++;
    this.cancelAuto();
    this.d.stopSpeaking();
    this.d.onSpeaking?.(false);
  }

  /** Legge queste voci una dopo l'altra (una lettura nuova ferma quella in corso). */
  read(segments: readonly Segment[]): void {
    if (this.stopped) return;
    this.last = [...segments];
    const mine = ++this.token;
    const voci = this.last.filter((s) => s.text.trim());
    this.d.stopSpeaking();
    if (!voci.length) {
      this.d.onSpeaking?.(false);
      this.echo.start('');
      this.echo.end();
      // niente da dire: per la risposta in arrivo vale come «letto»
      queueMicrotask(() => this.finished(mine));
      return;
    }
    // a segment that is not «once» is said twice (normal, then slower): its words come twice
    this.echo.start(voci.map((v) => (v.once === false ? `${v.text} ${v.text}` : v.text)).join(' '));
    this.readings.push({ from: this.words, text: this.echo.reading(), used: [] });
    this.d.onSpeaking?.(true);
    this.reading = mine;
    let i = 0;
    const next = (): void => {
      if (mine !== this.token) return;
      const v = voci[i++];
      if (!v) {
        this.echo.end();
        this.d.onSpeaking?.(false);
        this.reading = 0;
        if (this.pendingTune) this.applyTune();
        this.finished(mine);
        return;
      }
      void this.d.speak(v.text, v.lang, { once: v.once, chain: i > 1, done: next });
    };
    next();
  }

  /** «Ripeti»: rilegge dall'inizio quello che si stava leggendo. */
  repeat(): void {
    this.read(this.last);
  }

  /** La carta è cambiata (o si è votato a mano): la risposta giusta sentita prima non vale più. */
  cancelAuto(): void {
    this.auto = null;
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
  }

  private run(a: VoiceAction): void {
    if (a.kind === 'repeat') {
      this.repeat();
      return;
    }
    if (a.kind === 'said-answer') {
      const v = this.d.getView();
      this.auto = { card: v.card, since: this.now() };
      // la lettura della domanda non conta più: quella che interessa è la risposta, che arriva col cambio di fase
      this.token++;
      this.reading = 0;
      this.d.stopSpeaking();
      if (this.pendingTune) this.applyTune();
      this.d.onAction({ kind: 'reveal' });
      return;
    }
    if (a.kind === 'grade') this.cancelAuto();
    this.d.onAction(a);
  }

  /** Una lettura è arrivata in fondo. */
  private finished(mine: number): void {
    if (mine !== this.token || !this.auto || this.autoTimer) return;
    const auto = this.auto;
    const wait = Math.max(0, AUTO_GRADE_MS - (this.now() - auto.since));
    this.autoTimer = setTimeout(() => {
      this.autoTimer = null;
      const stillThere = this.auto === auto && this.d.getView().card === auto.card;
      this.auto = null;
      if (stillThere && !this.stopped) this.d.onAction({ kind: 'grade', correct: true });
    }, wait);
  }
}

/**
 * `text` without its first words when they are `before` (what was already heard of this sentence); '' when there is
 * nothing after them. Counted in words: the recognizer may fix a word it had already given (case, a letter). When it
 * joined or split the old words («cor rect» → «correct») the count moves: then the cut is after the last old word,
 * found one or two places away, or the first word of a quick answer would go with them.
 */
export function afterWords(text: string, before: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const old = before.trim().split(/\s+/).filter(Boolean);
  if (!old.length) return text;
  const last = normalize(old[old.length - 1]!);
  const isLast = (n: number): boolean => {
    const w = normalize(words[n - 1] ?? '');
    // whole, or joined with the word before it
    return !!w && (w === last || w === normalize(old.slice(-2).join('')));
  };
  const n = old.length;
  const cut = [n, n - 1, n + 1, n - 2, n + 2].find((k) => k > 0 && isLast(k)) ?? n;
  return words.slice(cut).join(' ');
}
