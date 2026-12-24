/**
 * I livelli di una carta di studio, dalla storia delle sue risposte. Gemella di lib/fc/fc_vocab_gioco.php
 * (fcv_livello e le sue parti) e di livello() in fc_game_juice.js: se cambiano là, cambia anche qui (il test
 * confronta con i valori calcolati dal sito).
 *
 * La storia è una stringa, dalla risposta più vecchia alla più recente: 'C'/'W' = giusta/sbagliata in una partita
 * normale, 'c'/'w' = in un ripasso degli errori (conta meno). Si guardano le ultime 30 risposte.
 *
 * Il PESO di una giusta (16/12/2026, chiesto da Nico): il primo tentativo (la partita) x1, il secondo (ripasso 1) x0.5,
 * il terzo (ripasso 2) x0.25 e così via: la lettera dice a che tentativo ('C' partita, 'c' ripasso 1, 'd' ripasso 2 …
 * 'h' dal ripasso 6). Una sbagliata pesa sempre x1: 'W' nella partita, 'w' in qualunque ripasso. Le giuste di fila in
 * fondo, sommate col peso, fanno in_ripresa (1), quasi (2) e la_sai (3).
 */
/** Every level, in the order they are shown (bars, menus). */
export const LEVELS = [
  'difficilissima',
  'difficile',
  'insidiosa',
  'da_imparare',
  'nuova',
  'in_ripresa',
  'sembra_facile',
  'facile',
  'quasi',
  'la_sai',
] as const;
export type Level = (typeof LEVELS)[number];

export const HISTORY_LENGTH = 30;

/**
 * From the worst to the best (FCV_RANGHI on the website). «To learn» (never answered right) is BELOW «tricky» (answered
 * right at least once): to learn → tricky is a step up.
 */
const RANKS: readonly string[] = [
  'difficilissima',
  'difficile',
  'da_imparare',
  'insidiosa',
  'nuova',
  'in_ripresa',
  'sembra_facile',
  'facile',
  'quasi',
  'la_sai',
] satisfies Level[];

/** Dal peggiore (0) al migliore (9): per ordinare e per dire se si sale o si scende. */
export const levelRank = (l: string): number => {
  const i = RANKS.indexOf(l);
  return i === -1 ? 4 : i;
};

/** Le carte da ripassare: «solo le difficili», il badge «da ripassare». */
export const needsReview = (l: string): boolean =>
  l === 'difficilissima' || l === 'difficile' || l === 'da_imparare';

/** Le lettere giuste, dal tentativo 1 (la partita) in poi: l'indice è a che ripasso si è. */
export const RIGHT_LETTERS = 'Ccdefgh';
/** Fin dove si risale la catena dei ripassi (oltre: 'h'). */
export const MAX_REVIEW_DEPTH = 6;

/** La lettera di una risposta nella storia. `depth` = a che ripasso (0 la partita; true/false = ripasso 1 / partita). */
export const answerLetter = (correct: boolean, depth: number | boolean): string => {
  const d = Math.max(0, Math.min(MAX_REVIEW_DEPTH, Number(depth)));
  if (!correct) return d > 0 ? 'w' : 'W';
  return RIGHT_LETTERS.charAt(d);
};

/** Quanto pesa una lettera giusta (0 una sbagliata). */
export const letterWeight = (l: string): number => {
  const i = RIGHT_LETTERS.indexOf(l);
  return i < 0 || l === '' ? 0 : 1 / (1 << i);
};

/** Le giuste di fila alla fine della storia, sommate col loro peso. */
export function weightedRun(s: string): number {
  let t = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    const w = letterWeight(s.charAt(i));
    if (w <= 0) break;
    t += w;
  }
  return t;
}

/**
 * SQL (SQLite): a che ripasso è la partita `g` (0 = la partita), risalendo le madri. `join` va dopo il JOIN di `g`,
 * `depth` è l'espressione.
 */
export function reviewDepthSql(g: string): { join: string; depth: string } {
  let join = '';
  const parts = [`(${g}.parent_uuid IS NOT NULL)`];
  let prev = g;
  for (let i = 1; i < MAX_REVIEW_DEPTH; i++) {
    const a = `${g}_m${i}`;
    join += ` LEFT JOIN fc_games ${a} ON ${a}.uuid = ${prev}.parent_uuid`;
    parts.push(`(${a}.parent_uuid IS NOT NULL)`);
    prev = a;
  }
  return { join, depth: `(${parts.join(' + ')})` };
}

const count = (s: string, ch: string): number => s.split(ch).length - 1;

/** Il livello di una storia già tagliata: `s` = risposte, `n` = quante in tutto, `rec` = era difficile, `err` = mai sbagliata? */
export function levelOfPrefix(s: string, n: number, rec: boolean, err?: boolean): Level {
  if (n <= 0 || s === '') return 'nuova';
  const all = s.toUpperCase();
  const wrongEver = err ?? all.includes('W');
  const normal = s.replace(/[a-z]/g, ''); // solo le partite normali
  // mai sbagliata: con una risposta sola «sembra facile», da due in poi «facile»
  if (!wrongEver) return n >= 2 ? 'facile' : 'sembra_facile';
  if (n <= 2 && !/[Ccdefgh]/.test(s)) return 'da_imparare';
  // le giuste di fila in fondo, ognuna col suo peso: 3 = la sai
  const run = weightedRun(s);
  if (run >= 3) return 'la_sai';
  const window = (): Level => {
    // il ripasso sbagliato conta se è fra le ultime cinque risposte
    if (count(normal.slice(-5), 'W') >= 2)
      return s.slice(-5).includes('w') ? 'difficilissima' : 'difficile';
    return 'insidiosa';
  };
  if (rec) {
    const serie = Math.floor(run);
    if (serie === 1) return 'in_ripresa';
    if (serie >= 2) return 'quasi'; // un peso di tre è già «la sai», presa sopra
    const f = window();
    return levelRank(f) < levelRank('difficile') ? f : 'difficile';
  }
  return window();
}

export interface LevelStep {
  s: string;
  n: number;
  rec: boolean;
  err: boolean;
  liv: Level;
}

/** Il punto di partenza di una carta mai giocata. */
export const START_STEP: LevelStep = { s: '', n: 0, rec: false, err: false, liv: 'nuova' };

/** Un passo: lo stato dopo una risposta in più ('C', 'W', 'c', 'w'). */
export function advance(st: LevelStep, r: string): LevelStep {
  const s = (st.s + r).slice(-HISTORY_LENGTH);
  const n = st.n + 1;
  const err = st.err || r.toUpperCase() === 'W';
  const liv = levelOfPrefix(s, n, st.rec, err);
  let rec = st.rec;
  if (liv === 'difficile' || liv === 'difficilissima') rec = true;
  else if (liv === 'la_sai') rec = false;
  return { s, n, rec, err, liv };
}

/** Il livello da una storia (`recent`) e dal numero di risposte di sempre (`total`). */
export function levelFromHistory(recent: string, total: number, wrongBefore = false): Level {
  if (total <= 0 || recent === '') return 'nuova';
  let st: LevelStep = {
    s: '',
    n: Math.max(0, total - recent.length),
    rec: false,
    err: wrongBefore,
    liv: 'nuova',
  };
  for (const ch of recent) st = advance(st, ch);
  return st.liv;
}

/** Come sopra, ma da giuste (`c`), sbagliate (`w`) e storia recente. */
export function levelOf(c: number, w: number, recent: string): Level {
  // se le sbagliate di sempre sono più di quelle visibili nelle ultime risposte, una è più vecchia
  const wrongBefore = w > count(recent.toUpperCase(), 'W');
  return levelFromHistory(recent, c + w, wrongBefore);
}

/** «La sai» per i conteggi (carte che sai, padroneggiate): il livello la_sai, e una carta «facile» dalla terza risposta. */
export const isKnown = (level: string, n: number): boolean =>
  level === 'la_sai' || (level === 'facile' && n >= 3);

/** Il colore di ogni livello (quelli delle etichette della pagina «nuova partita» del sito). */
export const LEVEL_COLORS: Record<Level, string> = {
  nuova: '#32ADE6',
  da_imparare: '#5E5CE6',
  sembra_facile: '#00C7BE',
  facile: '#2FD39B',
  insidiosa: '#FF9500',
  difficile: '#FF3B30',
  difficilissima: '#C9003B',
  in_ripresa: '#AF52DE',
  quasi: '#34C759',
  la_sai: '#E0A800',
};

/** L'ordine in cui si offrono i livelli nella scelta della partita. */
export const LEVEL_CHOICES: Level[] = [
  'nuova',
  'da_imparare',
  'insidiosa',
  'difficile',
  'difficilissima',
  'in_ripresa',
  'quasi',
  'sembra_facile',
  'facile',
  'la_sai',
];
