/**
 * Il cervello della modalità vocale (porta di `fc_voice_mode.php`, sezioni «comandi» ed «eco»): dato quello che il
 * microfono ha trascritto, dice QUALE comando è (ripeti, risposta, corretto, errato, continua, boss) o che non è un
 * comando. Niente schermo e niente microfono qui dentro: solo testo, quindi si prova con i casi del sito.
 *
 * Le frasi dei comandi sono quelle del dizionario (`fc.cmd_*`), di TUTTE le lingue: chi ha l'app in inglese ma pensa in
 * italiano dice «corretto» senza accorgersene.
 */

export type Intent = 'ripeti' | 'risposta' | 'corretto' | 'errato' | 'continua' | 'boss';

/** Le voci del dizionario `fc` che servono, per lingua (it, en): sono le stesse stringhe del sito. */
export type CommandDict = Record<string, string>;
export type CommandDicts = Record<string, CommandDict>;

/** Dove si trova il gioco adesso: decide quali comandi ha senso accettare "alla larga". */
export type Phase =
  'idle' | 'question' | 'answer' | 'auto-ok' | 'grading' | 'ck' | 'ck-wait' | 'boss-q' | 'boss-a';

export interface Match {
  intent: Intent;
  /** somiglianza grezza, 0–1 */
  score: number;
  /** punteggio dopo la penalità di lunghezza */
  weighted: number;
  /** trovato con il riconoscimento «largo» (suoni vicini) */
  loose?: boolean;
}

/** «not correct», «non corretto»: a command right after these words is not that command. */
export const NEGATIONS: ReadonlySet<string> = new Set([
  'not',
  'no',
  'non',
  'never',
  'isn',
  't',
  'nicht',
  'pas',
  'nunca',
]);

/** Soglie di riconoscimento (tarabili qui in un punto solo, come sul sito). */
export const MATCH_SIM_MIN = 0.72;
export const MATCH_WEIGHTED_MIN = 0.6;

export function normalize(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const list = (s: string | undefined): string[] =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export function levenshtein(a: string, b: string): number {
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  const dp = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) dp[j] = j;
  for (let i = 1; i <= al; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= bl; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[bl]!;
}

export function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

const scheletro = (s: string): string => s.replace(/[aeiouy\s]/g, '');

/** Il punteggio di una parola contro una frase: 1 = identiche. Le parole cortissime (≤3 lettere) devono essere uguali. */
function punteggioLargo(c: string, p: string): number {
  if (c === p) return 1;
  if (c.length <= 3 || p.length <= 3) return 0;
  let s = similarity(c, p);
  const sc = scheletro(c);
  const sp = scheletro(p);
  if (sc.length >= 3 && sp.length >= 3) s = Math.max(s, similarity(sc, sp) * 0.9);
  return s;
}

/** Come `normalize` ma senza buttare le lettere non latine (giapponese, russo, accentate…): per le risposte. */
export function normAnswer(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** English short forms, written out: the recognizer writes «I would» or «id» as often as «I'd». */
const CONTRACTIONS: [RegExp, string][] = [
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bshan't\b/g, 'shall not'],
  [/n't\b/g, ' not'],
  [/'re\b/g, ' are'],
  [/'ve\b/g, ' have'],
  [/'ll\b/g, ' will'],
  [/'d\b/g, ' would'],
  [/'m\b/g, ' am'],
  [/'s\b/g, ' is'],
];

/** Le forme in cui si può dire una risposta: «to give up / give in» → ["to give up", "give up", "give in"]. */
export function answerVariants(raw: string): string[] {
  const out: string[] = [];
  String(raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s*[/;|]\s*|\s*,\s*|\s+or\s+/i)
    .forEach((piece) => {
      const n = normAnswer(piece);
      if (!n) return;
      const forms = [n];
      // «I'd rather»: also «id rather» and «I would rather» (what the recognizer may write)
      const low = piece.toLowerCase().replace(/[’‘`]/g, "'");
      if (low.includes("'")) {
        forms.push(normAnswer(low.replace(/'/g, '')));
        let full = low;
        for (const [re, to] of CONTRACTIONS) full = full.replace(re, to);
        forms.push(normAnswer(full));
      }
      for (const f of forms) {
        if (!f) continue;
        out.push(f);
        // l'articolo o il «to» davanti non lo dice nessuno
        const senza = f.replace(/^(to|the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+/, '');
        if (senza && senza !== f) out.push(senza);
      }
    });
  return out.filter((v, i) => v.length >= 2 && out.indexOf(v) === i);
}

/**
 * La frase detta contiene la risposta attesa? Parole corte solo esatte, le altre con un po' di tolleranza (il
 * riconoscitore scrive «gif up» per «give up»); si guardano anche finestre di parole dentro una frase più lunga.
 */
export function saidTheAnswer(transcript: string, expected: readonly string[]): boolean {
  const t = normAnswer(transcript);
  if (!t || !expected.length) return false;
  const words = t.split(' ');
  for (const v of expected) {
    const n = v.split(' ').length;
    const threshold = v.length <= 4 ? 1 : 0.84;
    for (let i = 0; i + n <= words.length; i++) {
      if (similarity(words.slice(i, i + n).join(' '), v) >= threshold) return true;
    }
    if (n === 1 && v.length > 4 && similarity(t, v) >= threshold) return true;
  }
  return false;
}

/**
 * ECO: il microfono sente anche la voce che legge la carta. Quello che coincide con il testo che si sta leggendo (o
 * che si è appena letto) non è l'utente: senza questo, una carta con «right» dentro si votava da sola.
 */
export class EchoFilter {
  private text = '';
  /** 0 = sta leggendo adesso */
  private until = 0;
  private startedAt = 0;
  /** one more at every reading: the same words read again are another reading */
  serial = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The voice is reading, or stopped so little ago that its last words are still coming. */
  sounding(): boolean {
    return !!this.text && (!this.until || this.now() < this.until - ECHO_TAIL_MS + LAST_WORDS_MS);
  }

  /** the reading that was cut (or had just ended) when this one began: its last words can still arrive for a moment */
  private cut = '';

  /** Si inizia a leggere questo testo. */
  start(spoken: string): void {
    const justEnded = !this.until || this.now() < this.until - ECHO_TAIL_MS + CUT_MS;
    this.cut = justEnded ? this.text : '';
    this.text = normalize(
      String(spoken || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[$\\{}_^]/g, ' '),
    );
    this.until = 0;
    this.serial++;
    this.startedAt = this.now();
  }

  /**
   * How many words of the reading the voice has said by now (an estimate, a little ahead: 3.5 words a second, a bit
   * faster than the phone's voice). Ended: all of them. A word the voice has not reached yet cannot be its echo.
   */
  spokenWords(): number {
    if (!this.text) return 0;
    if (this.until) return Number.POSITIVE_INFINITY;
    return ((this.now() - this.startedAt) * 3.5) / 1000;
  }

  /** La lettura è finita: l'eco dura ancora un attimo. */
  end(): void {
    this.until = this.now() + ECHO_TAIL_MS;
  }

  private live(): boolean {
    return !!this.text && !(this.until && this.now() > this.until);
  }

  /** Quello che ho sentito è un pezzo del testo letto? */
  isEcho(heard: string): boolean {
    if (!this.live()) return false;
    const t = normalize(heard);
    return t.length > 0 && ` ${this.text} `.includes(` ${t} `);
  }

  /** Is this a piece of the reading before this one, still on its way from the recognizer? */
  isLeftover(heard: string): boolean {
    if (!this.cut || this.now() - this.startedAt > ECHO_TAIL_MS) return false;
    const t = normalize(heard);
    return t.length > 0 && ` ${this.cut} `.includes(` ${t} `);
  }

  /** The text being read (or just read), while its echo can still arrive; '' when there is none. */
  reading(): string {
    return this.live() ? this.text : '';
  }

  /** Più larga: tutte le parole sentite sono parole della lettura in corso. */
  isWideEcho(heard: string): boolean {
    if (!this.live()) return false;
    const reading = ` ${this.text} `;
    const words = normalize(heard).split(' ').filter(Boolean);
    return words.length > 0 && words.every((w) => reading.includes(` ${w} `));
  }
}

export interface CommandSet {
  /** il miglior comando per una trascrizione; `null` se non è un comando netto */
  match: (transcript: string, phase: Phase) => Match | null;
  /** riconoscimento largo: solo tra i comandi `allowed`, con le «quasi giuste» */
  matchLoose: (transcript: string, allowed: readonly Intent[]) => Match | null;
  /** quali comandi si accettano "alla larga" in questa fase */
  looseIntents: (phase: Phase) => Intent[];
  /** the command whose phrase is exactly this text (no fuzzy matching): for the last words of a sentence */
  exact: (text: string, phase: Phase) => Intent | null;
  /** le frasi corte della lingua, da suggerire al microfono */
  hints: (lang: string) => string[];
  /**
   * What the recognizer often writes instead of a command («I swear» for «answer», «bro» for «wrong»), when it is all
   * that was said. `words`: who uses it checks that they are not in the card's answer, where they are real words.
   */
  misheard: (text: string) => { intent: Intent; words: string[] } | null;
  /** at a checkpoint: the words that sound like «boss» and «continue» («bus», «both»), written as the command */
  checkpointWords: (text: string) => string;
  fillers: string[];
}

const CHECKPOINT_ONLY: readonly Intent[] = ['continua', 'boss'];
const inSheet = (p: Phase): boolean => p.startsWith('ck') || p.startsWith('boss');

/**
 * Costruisce i comandi dai dizionari. `siteLang` dice quale lingua passa per prima; `vocab` toglie i comandi che nelle
 * parole non fanno niente (comandi che non possono fare niente sono solo occasioni per capire male una frase).
 */
export function buildCommands(dicts: CommandDicts, siteLang: string, vocab: boolean): CommandSet {
  const langs = Object.keys(dicts).sort(
    (a, b) => (a === siteLang ? -1 : 0) - (b === siteLang ? -1 : 0),
  );
  const intents: Intent[] = ['ripeti', 'risposta', 'corretto', 'errato', 'continua', 'boss'];

  let fillers: string[] = [];
  for (const l of langs) fillers = fillers.concat(list(dicts[l]?.vg_fillers));
  fillers = fillers.map(normalize).filter(Boolean);
  // le frasi più lunghe per prime: «thanks a lot» va tolto prima di «thanks»
  fillers.sort((a, b) => b.length - a.length);
  const stripFillers = (s: string): string => {
    let out = ` ${s} `;
    for (const f of fillers) out = out.split(` ${f} `).join(' ');
    return out.replace(/\s+/g, ' ').trim();
  };

  const index = intents.map((intent) => {
    let phrases: string[] = [];
    for (const l of langs) phrases = phrases.concat(list(dicts[l]?.[`cmd_${intent}`]));
    phrases = phrases.filter((f, i) => phrases.indexOf(f) === i);
    return {
      intent,
      phrases: phrases.map((p) => {
        const n = normalize(p);
        return { text: n, words: n.split(' ').length };
      }),
    };
  });

  const near: Partial<Record<Intent, string[]>> = {};
  for (const intent of ['risposta', 'corretto', 'errato'] as const) {
    let l = index.find((e) => e.intent === intent)!.phrases.map((p) => p.text);
    for (const lang of langs) l = l.concat(list(dicts[lang]?.[`cmd_vicini_${intent}`]));
    near[intent] = l.map(normalize).filter((f, i, a) => f && a.indexOf(f) === i);
  }

  const match: CommandSet['match'] = (transcript, phase) => {
    const cleaned = stripFillers(normalize(transcript));
    if (!cleaned) return null;
    const uCount = cleaned.split(' ').filter(Boolean).length;
    let best: Match | null = null;
    for (const entry of index) {
      // «continua» e «boss» esistono solo davanti al checkpoint: fuori di lì «continue» potrebbe essere la risposta
      if (CHECKPOINT_ONLY.includes(entry.intent) && !inSheet(phase)) continue;
      for (const ph of entry.phrases) {
        let score = similarity(cleaned, ph.text);
        if (uCount >= ph.words) {
          const at = ` ${cleaned} `.indexOf(` ${ph.text} `);
          // the phrase is inside the sentence, and not after «not» («that was not correct»)
          const before = at > 0 ? cleaned.slice(0, at).trim().split(' ').pop() : '';
          if (at >= 0 && !(before && NEGATIONS.has(before))) score = Math.max(score, 0.97);
        }
        const lenRatio = Math.min(1, (ph.words + 2) / Math.max(uCount, 1));
        const weighted = score * (0.55 + 0.45 * lenRatio);
        if (!best || weighted > best.weighted) best = { intent: entry.intent, score, weighted };
      }
    }
    return best && best.score >= MATCH_SIM_MIN && best.weighted >= MATCH_WEIGHTED_MIN ? best : null;
  };

  const matchLoose: CommandSet['matchLoose'] = (transcript, allowed) => {
    const clean = stripFillers(normalize(transcript));
    if (!clean || !allowed.length) return null;
    const words = clean.split(' ').filter(Boolean);
    if (words.length > 4) return null; // una frase lunga non è un comando
    const cand = [clean];
    words.forEach((w, i) => {
      // «not correct»: the word after a negation is not the command
      const negated = i > 0 && NEGATIONS.has(words[i - 1]!);
      if (w.length >= 2 && !negated && !cand.includes(w)) cand.push(w);
    });
    if (words.length > 1) cand.push(words.join('')); // «core ect» → «coreect»
    const scored = allowed.map((intent) => {
      let m = 0;
      for (const c of cand)
        for (const p of near[intent] ?? []) m = Math.max(m, punteggioLargo(c, p));
      return { intent, score: m };
    });
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0];
    if (!top || top.score < MATCH_SIM_MIN) return null;
    // due comandi opposti (giusto / sbagliato) con quasi lo stesso punteggio: meglio non votare che votare al contrario
    if (scored[1] && top.score - scored[1].score < 0.05) return null;
    return { intent: top.intent, score: top.score, weighted: top.score, loose: true };
  };

  const looseIntents: CommandSet['looseIntents'] = (phase) => {
    switch (phase) {
      case 'question':
        // nelle parole quello che si dice è la parola da indovinare, non «risposta»
        return vocab ? [] : ['risposta'];
      case 'boss-q':
        return vocab ? [] : ['risposta'];
      case 'boss-a':
      case 'answer':
        return ['corretto', 'errato'];
      case 'auto-ok':
        // the answer was said right and is being read before the automatic «correct»: a word of that reading heard a
        // little wrong («long», «run») must never turn it into «wrong». «Wrong» said exactly still counts.
        return ['corretto'];
      default:
        return [];
    }
  };

  // words the recognizer writes when it mishears a command: they are accepted, but never suggested to the microphone
  const MISHEARD = new Set(['password', 'pass word', 'passwords', 'passport']);
  const hints: CommandSet['hints'] = (lang) => {
    const l = lang.slice(0, 2);
    const out: string[] = [];
    for (const i of intents) {
      for (const f of list(dicts[l]?.[`cmd_${i}`])) {
        if (MISHEARD.has(f)) continue;
        if (f.split(' ').length <= 3 && out.length < 80) out.push(f);
      }
    }
    return out;
  };

  const exact: CommandSet['exact'] = (text, phase) => {
    const clean = stripFillers(normalize(text));
    if (!clean) return null;
    for (const entry of index) {
      if (CHECKPOINT_ONLY.includes(entry.intent) && !inSheet(phase)) continue;
      if (entry.phrases.some((p) => p.text === clean)) return entry.intent;
    }
    return null;
  };

  const heardAs = (['risposta', 'errato'] as const).map((intent) => ({
    intent,
    phrases: langs.flatMap((l) => list(dicts[l]?.[`cmd_sentito_${intent}`])).map(normalize),
  }));
  const misheard: CommandSet['misheard'] = (text) => {
    const words = stripFillers(normalize(text)).split(' ').filter(Boolean);
    // said twice («bro bro») is the same word
    const half = words.length / 2;
    const twice =
      words.length % 2 === 0 && words.slice(0, half).join(' ') === words.slice(half).join(' ');
    const clean = (twice ? words.slice(0, half) : words).join(' ');
    const hit = clean ? heardAs.find((h) => h.phrases.includes(clean)) : undefined;
    // «i» says nothing about the card: the word that matters is «swear»
    return hit ? { intent: hit.intent, words: clean.split(' ').filter((w) => w.length > 2) } : null;
  };

  const nearCheckpoint = new Map<string, string>();
  for (const l of langs) {
    for (const w of list(dicts[l]?.cmd_vicini_boss)) nearCheckpoint.set(normalize(w), 'boss');
    for (const w of list(dicts[l]?.cmd_vicini_continua))
      nearCheckpoint.set(normalize(w), 'continue');
  }
  const checkpointWords: CommandSet['checkpointWords'] = (text) =>
    normalize(text)
      .split(' ')
      .map((w) => nearCheckpoint.get(w) ?? w)
      .join(' ');

  return {
    match,
    matchLoose,
    looseIntents,
    exact,
    hints,
    misheard,
    checkpointWords,
    fillers,
  };
}

/**
 * What is left of a transcript once the words of the reading are taken out. In a long listening session the
 * phone's own voice and the person's words land in the SAME sentence («house the answer»): only the person's part
 * counts. A word counts as the reading's also when the recognizer heard it a little wrong («hause» for «house»).
 *
 * Each word of the reading is taken out ONCE (`used` says which ones the sentences before already took): «… say boss
 * to practise them, or continue» heard, and then the person's «boss» stays (the reading said it once, and it is
 * already used). In order: a word the voice has not reached yet is not taken.
 */
export function stripReading(
  heard: string,
  reading: string,
  used: readonly boolean[] = [],
  /** how many words the voice has said by now (`EchoFilter.spokenWords`); all of them when not given */
  spoken = Number.POSITIVE_INFINITY,
  /**
   * Words of the reading that are also a command the person says (at a checkpoint: «boss», «continue»). One of them
   * is the voice's only when it comes with the reading's word before or after it («say boss»); alone it is the person.
   */
  guarded: (word: string) => boolean = () => false,
): { text: string; used: boolean[] } {
  const said = normalize(reading).split(' ').filter(Boolean);
  const words = normalize(heard).split(' ').filter(Boolean);
  const took = said.map((_, k) => !!used[k]);
  const same = (w: string, r: string) =>
    w === r || (w.length >= 4 && r.length >= 4 && similarity(w, r) >= ECHO_WORD_SIMILARITY);
  const out: string[] = [];
  // where the reading is: after the last word it took (in an earlier sentence too)
  let at = took.lastIndexOf(true) + 1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    let j = -1;
    // the reading going on: its next words up to where the voice is now (+2), at least the very next one (the
    // recognizer may drop a word or two)
    const reach = Math.min(said.length, Math.max(at + 1, Math.floor(spoken) + ECHO_MARGIN));
    for (let k = at; k < reach && j < 0; k++) if (!took[k] && same(w, said[k]!)) j = k;
    // further on only when the next word heard goes on with the reading there: a lone «boss» said by the person
    // while the voice is still at «Checkpoint 3…» is the person's, not the «boss» the voice will say later
    for (let k = reach; k < said.length - 1 && j < 0; k++)
      if (
        !took[k] &&
        same(w, said[k]!) &&
        i + 1 < words.length &&
        same(words[i + 1]!, said[k + 1]!)
      )
        j = k;
    if (j >= 0 && guarded(said[j]!)) {
      // the word before it in this sentence, or (while the voice is still reading) at the end of the sentence before
      const withPrev =
        j > 0 &&
        (i > 0
          ? same(words[i - 1]!, said[j - 1]!)
          : took[j - 1] === true && Number.isFinite(spoken));
      const withNext =
        i + 1 < words.length && j + 1 < said.length && same(words[i + 1]!, said[j + 1]!);
      if (!withPrev && !withNext) j = -1;
    }
    if (j >= 0) {
      took[j] = true;
      at = j + 1;
    } else out.push(w);
  }
  return { text: out.join(' '), used: took };
}

/** how long the echo of a reading can still arrive after it ended */
const ECHO_TAIL_MS = 1500;
/** a reading that ended less than this before the next one: its last words may not have been heard yet */
const CUT_MS = 500;
/** the recognizer writes the last words of a reading about this long after they are said */
const LAST_WORDS_MS = 700;
const ECHO_MARGIN = 2;

const ECHO_WORD_SIMILARITY = 0.75;
