import { Platform } from 'react-native';

type NativeModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

let loaded: NativeModule | null | undefined;

/**
 * The native microphone module, loaded the first time it is needed. If this build does not contain it (or it
 * fails to start) the voice mode is simply off: the game must never crash because of it.
 */
function native(): NativeModule | null {
  if (loaded !== undefined) return loaded;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lib: typeof import('expo-speech-recognition') = require('expo-speech-recognition');
    loaded = lib.ExpoSpeechRecognitionModule ?? null;
  } catch {
    loaded = null;
  }
  return loaded;
}

const noop = () => {};

/**
 * Il microfono che capisce le parole (`expo-speech-recognition`): usa il riconoscimento di iOS e di Android. Qui sta
 * la parte che serve a TUTTE le funzioni a voce (detta del diario, microfono del to buy, modalità vocale del gioco):
 * chiedere il permesso, ascoltare una frase alla volta e RIAPRIRE da soli l'ascolto quando si chiude — il sistema lo
 * chiude dopo pochi secondi di silenzio, e per la modalità a mani libere deve restare sempre acceso.
 *
 * Dictation listens to one sentence and reopens. The hands-free game uses one long («continuous») session on iPhone:
 * since iOS 18 every sentence comes back on its own, and nothing is lost while the microphone reopens; the session is
 * renewed before Apple's limit of a minute, between two cards.
 */

export type FatalReason = 'permission' | 'unsupported';

export interface EngineStart {
  lang: string;
  /** frasi da aspettarsi (i comandi): il riconoscitore le capisce anche dette male */
  hints: string[];
  /** risultati provvisori mentre si parla */
  interim: boolean;
  /** quante trascrizioni alternative chiedere (più occasioni di trovare «wrong» come quinta) */
  alternatives: number;
  /** 'dictation': free speech (diary, smart bar, to buy), with the phone's dictation model. 'commands': the voice mode. */
  purpose: 'dictation' | 'commands';
  /**
   * One long session instead of one per sentence (the hands-free game, on iPhone). Each sentence still arrives as its
   * own final result (iOS 18+), but the microphone never closes between them: no words lost while it reopens, and no
   * session closed after 3 seconds of silence.
   */
  continuous?: boolean;
  /** send the loudness of the microphone (`onVolume`): it shows the audio is alive, and when it is quiet */
  volume?: boolean;
}

export type EngineError =
  | 'aborted'
  | 'audio-capture'
  | 'interrupted'
  | 'bad-grammar'
  | 'language-not-supported'
  | 'network'
  | 'no-speech'
  | 'not-allowed'
  | 'service-not-allowed'
  | 'busy'
  | 'client'
  | 'speech-timeout'
  | 'too-many-requests'
  | 'unknown';

export interface EngineResult {
  /** le trascrizioni, la più probabile per prima */
  alternatives: string[];
  isFinal: boolean;
  /** which model heard it, when several listen to the same audio (iOS 26: «speech» and «dictation») */
  source?: string;
}

/** Quello che serve dal riconoscimento del telefono: separato per poterlo provare senza telefono. */
export interface SpeechEngine {
  requestPermission(): Promise<boolean>;
  available(): boolean;
  start(o: EngineStart): void;
  stop(): void;
  abort(): void;
  onResult(cb: (r: EngineResult) => void): () => void;
  onError(cb: (code: EngineError) => void): () => void;
  onStart(cb: () => void): () => void;
  onEnd(cb: () => void): () => void;
  /** the microphone is off: give the audio back to playback (full volume, loudspeaker) */
  release?(): void;
  /**
   * Change the language or the expected words WITHOUT closing the session (the audio goes on): the voice reading the
   * cards is never cut. Engines without it are closed and reopened.
   */
  update?(lang: string, hints: string[]): void;
  /** the session never ends by itself (no renewal needed) */
  keepsAlive?: boolean;
  /**
   * The engine can keep one session open across many sentences (iPhone): it must be renewed before Apple's limit of
   * about a minute, and watched (`onVolume`) in case the audio stops under it.
   */
  longSessions?: boolean;
  /** the loudness of the microphone, from -2 (silence) to 10 (very loud), a few times a second */
  onVolume?(cb: (v: number) => void): () => void;
}

/** How many listeners are on right now: while one is on, the audio stays set up for the microphone. */
let openListeners = 0;
/** The microphone changed the audio set-up since the last time it was given back to playback. */
let audioDirty = false;

function playbackSession(): void {
  try {
    const m = native();
    if (!m || typeof m.setCategoryIOS !== 'function') return;
    m.setCategoryIOS({
      category: 'playback',
      categoryOptions: ['duckOthers'],
      mode: 'spokenAudio',
    });
    m.setAudioSessionActiveIOS?.(true);
    audioDirty = false;
  } catch {
    /* not iOS, or the module is missing: nothing to give back */
  }
}

/**
 * Is a microphone on right now? While it is, nothing else may change the audio set-up (a sound effect that switches
 * the audio to «ambient», or switches it off when it ends, cuts the listening: the microphone goes deaf for seconds).
 */
export function micOpen(): boolean {
  return openListeners > 0;
}

/**
 * Before reading aloud: if the microphone was used and is now off, the audio is still set up for it (quiet, voice
 * processing, sometimes the earpiece). Give it back to playback first.
 */
export function readyForSpeech(): void {
  if (audioDirty && openListeners === 0) playbackSession();
}

/** Il riconoscimento vero del telefono. */
export const phoneEngine: SpeechEngine = {
  longSessions: Platform.OS === 'ios',
  async requestPermission() {
    try {
      const m = native();
      if (!m) return false;
      const r = await m.requestPermissionsAsync();
      return r.granted;
    } catch {
      return false;
    }
  },
  available() {
    try {
      return native()?.isRecognitionAvailable() ?? false;
    } catch {
      return false;
    }
  },
  start(o) {
    const dictation = o.purpose === 'dictation';
    audioDirty = true;
    native()?.start({
      lang: o.lang,
      interimResults: o.interim,
      maxAlternatives: o.alternatives,
      // iOS takes up to 100 of these; the first ones (the expected answer) matter most
      contextualStrings: o.hints.slice(0, 100),
      continuous: !!o.continuous && Platform.OS === 'ios',
      addsPunctuation: false,
      // free speech: the phone's dictation model, like the keyboard microphone
      iosTaskHint: dictation ? 'dictation' : 'unspecified',
      // the loudness a few times a second: the long session is watched with it (and renewed when it is quiet)
      ...(o.volume ? { volumeChangeEventOptions: { enabled: true, intervalMillis: 250 } } : {}),
      // never iOS voice processing: it makes the microphone hear worse and the speaker play quieter, and every time
      // the listening reopens it switches on again, so the voice reading the cards goes up and down. The phone's own
      // voice is recognised by the echo filter of the voice mode (as on the website).
      iosVoiceProcessingEnabled: false,
      // the library's own default is the «measurement» mode: it plays everything at full level and the volume buttons
      // do nothing, so with the microphone open for the whole game the voice reading the cards was always at the top.
      // The plain mode follows the phone's volume.
      iosCategory: {
        category: 'playAndRecord',
        categoryOptions: ['defaultToSpeaker', 'allowBluetooth'],
        mode: 'default',
      },
    });
  },
  release() {
    playbackSession();
  },
  stop() {
    try {
      native()?.stop();
    } catch {
      /* già fermo */
    }
  },
  abort() {
    try {
      native()?.abort();
    } catch {
      /* già fermo */
    }
  },
  onResult(cb) {
    const sub = native()?.addListener('result', (e) =>
      cb({ alternatives: e.results.map((r) => r.transcript), isFinal: e.isFinal }),
    );
    return sub ? () => sub.remove() : noop;
  },
  onError(cb) {
    const sub = native()?.addListener('error', (e) => cb(e.error));
    return sub ? () => sub.remove() : noop;
  },
  onStart(cb) {
    const sub = native()?.addListener('start', () => cb());
    return sub ? () => sub.remove() : noop;
  },
  onEnd(cb) {
    const sub = native()?.addListener('end', () => cb());
    return sub ? () => sub.remove() : noop;
  },
  onVolume(cb) {
    const sub = native()?.addListener('volumechange', (e) => cb(e.value));
    return sub ? () => sub.remove() : noop;
  },
};

export type ListenerState = 'off' | 'starting' | 'listening' | 'hearing';

export interface ListenerHooks {
  onResult: (r: EngineResult) => void;
  onState?: (s: ListenerState) => void;
  /** non si può andare avanti (permesso negato, lingua non supportata): l'ascolto si ferma */
  onFatal?: (why: FatalReason) => void;
  /** con `once`: la sessione è finita da sola (silenzio o fine della frase) e non si riapre */
  onEnded?: () => void;
  /** what the microphone is for (default 'commands': the hands-free game) */
  purpose?: 'dictation' | 'commands';
}

export interface ListenerTiming {
  /** pausa prima di riaprire l'ascolto dopo che si è chiuso */
  restartMs: number;
  /** pausa quando il sistema dice «occupato» o «rete» */
  retryMs: number;
  /** quanti riavvii in `stormWindowMs` sono troppi */
  stormCount: number;
  stormWindowMs: number;
  /** pausa lunga quando i riavvii sono troppi: iOS mette in penitenza chi insiste */
  stormPauseMs: number;
  /** a long (continuous) session is renewed after this long, at the first quiet moment: Apple's recognition stops by itself after about a minute */
  refreshMs: number;
  /** ...and after this long anyway, quiet or not */
  hardRefreshMs: number;
  /** between two cards a session this old is renewed already: it must not come due while a card waits for an answer */
  betweenMs: number;
  /** the pause before reopening a session closed on purpose, or after a sentence: as short as it can be */
  reopenMs: number;
  /** this long below `quietLevel` is a quiet moment (nobody speaking, nothing being read): a good time to renew */
  quietMs: number;
  quietLevel: number;
  /** not a sound from the microphone for this long, in a long session: the audio stopped under it */
  deafMs: number;
  /** ...and still nothing after this: the sounds that waited while the app was busy have arrived by now */
  deafSureMs: number;
  /** a session closed by hand that does not say it ended within this long is taken as ended */
  endWaitMs: number;
  /** the audio stopped this many times in `deathWindowMs`: one sentence at a time for `fallbackMs` */
  deathsToFallback: number;
  deathWindowMs: number;
  fallbackMs: number;
}

export const DEFAULT_TIMING: ListenerTiming = {
  restartMs: 150,
  retryMs: 1000,
  stormCount: 6,
  stormWindowMs: 5000,
  stormPauseMs: 2000,
  refreshMs: 45000,
  hardRefreshMs: 57000,
  betweenMs: 20000,
  reopenMs: 30,
  quietMs: 600,
  quietLevel: 2,
  deafMs: 2500,
  deafSureMs: 400,
  endWaitMs: 1000,
  deathsToFallback: 2,
  deathWindowMs: 90000,
  fallbackMs: 120000,
};

/**
 * L'ascolto che resta acceso: `begin()` chiede il permesso e parte; ogni volta che il sistema chiude la sessione, ne
 * apre una nuova (con una pausa, e una pausa più lunga se si riapre troppo spesso). `end()` ferma tutto.
 */
export class Listener {
  private wanted = false;
  private running = false;
  private lang = '';
  /** the language of the session open now */
  private openLang = '';
  private hints: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private refresh: ReturnType<typeof setTimeout> | null = null;
  private starts: number[] = [];
  private unsub: (() => void)[] = [];
  private state: ListenerState = 'off';
  /** non riaprire prima di questo momento (il sistema era occupato, o i riavvii erano troppi) */
  private notBefore = 0;
  private once = false;
  /** this session heard something: it ended because a sentence was done, not because the microphone failed */
  private heardSome = false;
  /* the long session (iPhone): renewed at a quiet moment, watched in case the audio stops under it */
  private hard: ReturnType<typeof setTimeout> | null = null;
  private deafTimer: ReturnType<typeof setTimeout> | null = null;
  private endWait: ReturnType<typeof setTimeout> | null = null;
  private refreshDue = false;
  private quietSince = 0;
  /** when the audio stopped under a long session (recent ones) */
  private deaths: number[] = [];
  /** the long session failed here: one sentence at a time until then */
  private longOffUntil = 0;
  /** when the session running now began */
  private openedAt = 0;
  /** closed on purpose: reopened at once */
  private quick = false;
  /** a session closed by hand was taken as ended: its late «end» must not close the next one */
  private ignoreEndUntil = 0;

  constructor(
    private readonly engine: SpeechEngine,
    private readonly hooks: ListenerHooks,
    private readonly timing: ListenerTiming = DEFAULT_TIMING,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get isOn(): boolean {
    return this.wanted;
  }

  private set(s: ListenerState): void {
    if (s === this.state) return;
    this.state = s;
    this.hooks.onState?.(s);
  }

  /** Chiede il permesso e comincia ad ascoltare. `false` = non si può (e `onFatal` ha già detto perché). */
  async begin(lang: string, hints: string[], once = false): Promise<boolean> {
    if (this.wanted) return true;
    if (!this.engine.available()) {
      this.hooks.onFatal?.('unsupported');
      return false;
    }
    if (!(await this.engine.requestPermission())) {
      this.hooks.onFatal?.('permission');
      return false;
    }
    this.lang = lang;
    this.hints = hints;
    this.once = once;
    this.wanted = true;
    openListeners++;
    this.unsub = [
      this.engine.onStart(() => {
        this.running = true;
        this.openedAt = this.now();
        this.set('listening');
        if (this.longSession()) {
          // renewed before Apple closes it, at a quiet moment (never in the middle of a sentence)
          this.clearRefresh();
          this.refreshDue = false;
          this.quietSince = 0;
          this.refresh = setTimeout(() => {
            this.refresh = null;
            this.refreshDue = true;
            this.renewIfQuiet();
          }, this.timing.refreshMs);
          this.hard = setTimeout(() => {
            this.hard = null;
            this.closeAndReopen();
          }, this.timing.hardRefreshMs);
          this.armDeaf();
        }
      }),
      ...(this.engine.onVolume ? [this.engine.onVolume((v) => this.onVolume(v))] : []),
      this.engine.onResult((r) => {
        if (!this.wanted) return;
        this.heardSome = true;
        this.set('hearing');
        this.hooks.onResult(r);
        // a long session: after a sentence it is listening again (it does not close)
        if (r.isFinal && this.continuous() && this.running && this.wanted) this.set('listening');
      }),
      this.engine.onError((code) => this.handleError(code)),
      this.engine.onEnd(() => {
        // the late end of a session already taken as ended: the one running now goes on
        if (this.ignoreEndUntil && this.now() < this.ignoreEndUntil) {
          this.ignoreEndUntil = 0;
          return;
        }
        this.ignoreEndUntil = 0;
        this.running = false;
        this.clearRefresh();
        // a session that ended after a sentence is a healthy one: it does not count towards the «too many
        // reopenings» pause (as on the website, which reopens at once). Otherwise the voice reading the card, heard
        // sentence by sentence, used up the reopenings and the microphone paused just when the person spoke.
        const soon = this.heardSome || this.quick;
        if (this.heardSome) this.starts.pop();
        this.heardSome = false;
        this.quick = false;
        if (this.wanted && this.once) {
          // una frase sola: finita quella, si smette
          this.end();
          this.hooks.onEnded?.();
        } else if (this.wanted) {
          this.set('starting');
          this.schedule(soon ? this.timing.reopenMs : this.timing.restartMs);
        }
      }),
    ];
    this.set('starting');
    this.open();
    return true;
  }

  /**
   * Cambia la lingua o le frasi attese (a new card: its answer): they count from the next session, so this one is
   * closed and reopened at once. `true` = it is being reopened.
   */
  retune(lang: string, hints: string[]): boolean {
    const langChanged = lang !== this.lang;
    const changed =
      langChanged ||
      hints.length !== this.hints.length ||
      hints.some((h, i) => h !== this.hints[i]);
    this.lang = lang;
    this.hints = hints;
    if (!changed || !this.wanted) return false;
    if (this.engine.update) {
      this.engine.update(lang, hints);
      return false;
    }
    // the phone's recognizer: a new language needs a new session at once. Not for the same language of another
    // country (the cards in en-GB, the commands in en-US): the reopen cut the first words said (the «boss» at a
    // checkpoint) and the sound playing; it is used from the next session.
    const sameLanguage = lang.slice(0, 2).toLowerCase() === this.openLang.slice(0, 2).toLowerCase();
    if (langChanged && this.running && !sameLanguage) {
      this.closeAndReopen();
      return true;
    }
    // new words (the new card's answer) never reopen the microphone: closing it between cards made the first word
    // after the card get lost. They are used from the next session (the next sentence, or the periodic renewal).
    return false;
  }

  /**
   * Between two cards nobody is speaking: the moment to renew a long session that would soon have to be. Left to the
   * first quiet moment, it closed just after a card was shown, while the person was thinking, and the first words of
   * the answer were lost (Nico, 24/12/2026). `true` = it is being reopened.
   */
  freshen(): boolean {
    if (!this.running || !this.longSession()) return false;
    if (this.now() - this.openedAt < this.timing.betweenMs) return false;
    this.closeAndReopen();
    return true;
  }

  /** A long session on the phone's recognizer (not an engine that never ends by itself). */
  private longSession(): boolean {
    return this.continuous() && !this.engine.keepsAlive;
  }

  private onVolume(v: number): void {
    if (!this.running || !this.longSession()) return;
    // a sound from the microphone: the audio is alive
    this.armDeaf();
    if (v < this.timing.quietLevel) {
      if (!this.quietSince) this.quietSince = this.now();
    } else {
      this.quietSince = 0;
    }
    this.renewIfQuiet();
  }

  private renewIfQuiet(): void {
    if (!this.refreshDue || !this.running || !this.quietSince) return;
    if (this.now() - this.quietSince < this.timing.quietMs) return;
    this.closeAndReopen();
  }

  private armDeaf(): void {
    if (!this.engine.onVolume) return;
    if (this.deafTimer) clearTimeout(this.deafTimer);
    this.deafTimer = setTimeout(() => {
      // the app itself may have been busy: the sounds waiting in the queue get their turn before it is decided
      this.deafTimer = setTimeout(() => this.deaf(), this.timing.deafSureMs);
    }, this.timing.deafMs);
  }

  /**
   * Not a sound for seconds: the audio stopped under the session. Twice in a short time: the long session does not
   * work on this phone now, so one sentence at a time (it always works, but it closes after every sentence) for a
   * while; then the long one is tried again.
   */
  private deaf(): void {
    this.deafTimer = null;
    if (!this.running || !this.longSession()) return;
    const t = this.now();
    this.deaths = [...this.deaths.filter((d) => t - d < this.timing.deathWindowMs), t];
    if (this.deaths.length >= this.timing.deathsToFallback) {
      this.longOffUntil = t + this.timing.fallbackMs;
      this.deaths = [];
    }
    this.closeAndReopen();
  }

  /** Close the session and open a new one; if it does not say it ended, take it as ended. */
  private closeAndReopen(): void {
    if (!this.running) return;
    this.refreshDue = false;
    this.clearRefresh();
    this.quick = true;
    this.engine.abort();
    if (!this.running || !this.wanted) return;
    this.endWait = setTimeout(() => {
      this.endWait = null;
      if (!this.running || !this.wanted) return;
      this.running = false;
      this.heardSome = false;
      this.quick = false;
      this.ignoreEndUntil = this.now() + 3000;
      this.set('starting');
      this.schedule(this.timing.reopenMs);
    }, this.timing.endWaitMs);
  }

  /**
   * One long session for the hands-free game (iPhone): the microphone never closes between sentences, so nothing said
   * is lost while it reopens. It once stopped hearing after the first card — the sound effects switched the audio off
   * under it (fixed: gameSounds.ts) — and now it is watched: if the audio stops again, it falls back to one sentence
   * at a time. Dictation always listens one sentence at a time.
   */
  private continuous(): boolean {
    const long =
      !!this.engine.keepsAlive || (!!this.engine.longSessions && this.now() >= this.longOffUntil);
    return long && (this.hooks.purpose ?? 'commands') === 'commands' && !this.once;
  }

  private clearRefresh(): void {
    if (this.refresh) clearTimeout(this.refresh);
    this.refresh = null;
    if (this.hard) clearTimeout(this.hard);
    this.hard = null;
    if (this.deafTimer) clearTimeout(this.deafTimer);
    this.deafTimer = null;
    if (this.endWait) clearTimeout(this.endWait);
    this.endWait = null;
  }

  end(): void {
    const was = this.wanted;
    this.wanted = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.clearRefresh();
    for (const u of this.unsub) u();
    this.unsub = [];
    if (this.running) this.engine.abort();
    this.running = false;
    this.set('off');
    if (was) {
      openListeners = Math.max(0, openListeners - 1);
      // microphone off: the speaker gets its full volume back
      this.engine.release?.();
    }
  }

  private handleError(code: EngineError): void {
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      this.fatal('permission');
    } else if (code === 'language-not-supported') {
      this.fatal('unsupported');
    } else if (code === 'busy' || code === 'network' || code === 'too-many-requests') {
      // il sistema è occupato: 'end' arriva, ma si riprova con più calma
      if (this.wanted) {
        this.notBefore = this.now() + this.timing.retryMs;
        this.schedule(this.timing.retryMs);
      }
    }
    // silenzio, interruzioni, annullamenti: normale; ci pensa 'end' a riaprire
  }

  private fatal(why: FatalReason): void {
    this.end();
    this.hooks.onFatal?.(why);
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    const wait = Math.max(ms, this.notBefore - this.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.open();
    }, wait);
  }

  private open(): void {
    if (!this.wanted || this.running) return;
    const t = this.now();
    this.starts = this.starts.filter((x) => t - x < this.timing.stormWindowMs);
    if (this.starts.length >= this.timing.stormCount) {
      // troppi riavvii di fila: una pausa lunga, per non finire in penitenza
      this.starts = [];
      this.notBefore = t + this.timing.stormPauseMs;
      this.schedule(this.timing.stormPauseMs);
      return;
    }
    this.starts.push(t);
    this.heardSome = false;
    this.openLang = this.lang;
    try {
      this.engine.start({
        lang: this.lang,
        hints: this.hints,
        interim: true,
        alternatives: 5,
        purpose: this.hooks.purpose ?? 'commands',
        continuous: this.continuous(),
        volume: this.longSession() && !!this.engine.onVolume,
      });
    } catch {
      this.notBefore = t + this.timing.retryMs;
      this.schedule(this.timing.retryMs);
    }
  }
}
