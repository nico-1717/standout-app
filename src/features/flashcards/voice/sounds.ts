/**
 * The SOUNDS of English words, for the voice game (port of the website's fc_sounds.js: a change here goes there too, and
 * `sounds.test.ts` holds the website's own answers).
 *
 * The microphone often writes another word that sounds the same or almost: «were» or «wear» for «where», «chin», «she»,
 * «hi» or «ee» for «shin». The word heard and the word expected are compared as they are said, not as they are written.
 * The pronunciations are in fc_sounds.json, copied from the website by `npm run i18n:sync`.
 */

/** «subito» = the sentence may go on; «finita» = the person stopped; «stretto» = the voice reading the card is in it. */
export type Ascolto = 'subito' | 'finita' | 'stretto';

/* quanto costa sentire un suono al posto di un altro: 0 = uguali, 1 = niente a che vedere */
const VICINI: Record<string, number> = {
  /* vocali */
  ac: 0.1,
  Ii: 0.15,
  Uu: 0.15,
  '^a': 0.15,
  'E@': 0.2,
  '^@': 0.25,
  '^E': 0.3,
  '^I': 0.3,
  '^U': 0.25,
  '^c': 0.3,
  oc: 0.2,
  'o^': 0.35,
  oa: 0.35,
  ou: 0.4,
  oU: 0.4,
  eE: 0.25,
  eI: 0.35,
  'e@': 0.3,
  ei: 0.4,
  Ya: 0.3,
  YI: 0.45,
  Yi: 0.5,
  Ye: 0.35,
  'Y^': 0.4,
  Wa: 0.3,
  Wo: 0.35,
  'W^': 0.35,
  Wc: 0.35,
  Oc: 0.3,
  Oo: 0.35,
  OY: 0.4,
  EI: 0.25,
  Ei: 0.4,
  '@a': 0.25,
  '@I': 0.45,
  cU: 0.35,
  cu: 0.45,
  '^u': 0.45,
  '^i': 0.45,
  '^e': 0.45,
  /* consonanti: la stessa con e senza voce */
  bp: 0.2,
  dt: 0.2,
  gk: 0.2,
  vf: 0.2,
  zs: 0.15,
  DT: 0.15,
  ZS: 0.2,
  JC: 0.2,
  /* consonanti che si scambiano (anche per chi parla con l'accento italiano) */
  Tt: 0.3,
  Td: 0.4,
  Tf: 0.25,
  Ts: 0.3,
  TS: 0.4,
  Dd: 0.2,
  Dv: 0.3,
  Dz: 0.3,
  Dt: 0.35,
  vw: 0.3,
  vb: 0.3,
  fp: 0.4,
  sS: 0.3,
  zZ: 0.3,
  zJ: 0.4,
  SC: 0.25,
  ZJ: 0.2,
  SJ: 0.35,
  Ct: 0.4,
  Jd: 0.4,
  Cs: 0.45,
  Jy: 0.35,
  mn: 0.25,
  nN: 0.15,
  mN: 0.35,
  lr: 0.4,
  rw: 0.35,
  lw: 0.4,
  ln: 0.5,
  hS: 0.5,
  hf: 0.4,
  hs: 0.5,
  hT: 0.45,
  hk: 0.5,
  kt: 0.4,
  pt: 0.45,
  pk: 0.45,
  bd: 0.4,
  bg: 0.45,
  dg: 0.4,
  nd: 0.5,
  mb: 0.5,
  gJ: 0.5,
  kC: 0.5,
  st: 0.5,
  sf: 0.45,
  /* tra le due */
  yi: 0.3,
  yI: 0.35,
  wu: 0.3,
  wU: 0.35,
  'r^': 0.3,
  lo: 0.4,
  lU: 0.4,
  'l^': 0.45,
};
const COSTO: Record<string, number> = {};
for (const [k, v] of Object.entries(VICINI)) {
  COSTO[k] = v;
  COSTO[k[1]! + k[0]!] = v;
}
const VOCALI = 'a@^cWYEeIioOUu';
function vocale(c: string): boolean {
  return VOCALI.indexOf(c) !== -1;
}
function cambia(a: string, b: string): number {
  if (a === b) return 0;
  const c = COSTO[a + b];
  if (c !== undefined) return c;
  return vocale(a) !== vocale(b) ? 1.2 : vocale(a) ? 0.7 : 1;
}
/* quanto costa un suono perso (o in piu'): l'acca, la r dopo una vocale e la fine della parola si perdono spesso */
function manca(s: string, i: number): number {
  const c = s[i]!,
    fine = i === s.length - 1;
  if (c === 'h') return 0.3;
  if (c === 'r' && i > 0 && vocale(s[i - 1]!)) return 0.15;
  if (c === '^') return 0.35;
  if (c === 'y' || c === 'w') return 0.35;
  if (vocale(c)) return 0.8;
  if (fine) return c === 't' || c === 'd' ? 0.3 : 0.5;
  if ((c === 't' || c === 'd') && !vocale(s[i + 1] || '')) return 0.35;
  return 0.8;
}
/* 0 = suonano uguali; diviso per la lunghezza, cosi' un suono sbagliato conta meno in una parola lunga */
function distanza(a: string, b: string): number {
  const n = a.length,
    m = b.length;
  if (!n || !m) return 1;
  const riga = [0];
  for (let j = 1; j <= m; j++) riga[j] = riga[j - 1]! + manca(b, j - 1);
  for (let i = 1; i <= n; i++) {
    let prima = riga[0]!;
    riga[0] = prima + manca(a, i - 1);
    for (let j = 1; j <= m; j++) {
      const su = riga[j]!;
      riga[j] = Math.min(
        su + manca(a, i - 1),
        riga[j - 1]! + manca(b, j - 1),
        prima + cambia(a[i - 1]!, b[j - 1]!),
      );
      prima = su;
    }
  }
  return Math.min(1, (riga[m]! * 2) / (n + m));
}

/* ---------- da una parola ai suoi suoni ---------- */
let DIZ: Map<string, string> | null = null;
const NOTE = new Map<string, string[]>();
export const soundsReady = (): boolean => DIZ !== null;
export function loadSounds(dati: { words: string }): void {
  const d = new Map<string, string>();
  NOTE.clear();
  const p = dati.words.split(' ');
  for (let i = 0; i + 1 < p.length; i += 2) d.set(p[i]!, p[i + 1]!);
  DIZ = d;
}
const NUMERI: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '11': 'eleven',
  '12': 'twelve',
  '13': 'thirteen',
  '14': 'fourteen',
  '15': 'fifteen',
  '16': 'sixteen',
  '17': 'seventeen',
  '18': 'eighteen',
  '19': 'nineteen',
  '20': 'twenty',
  '30': 'thirty',
  '40': 'forty',
  '50': 'fifty',
  '60': 'sixty',
  '70': 'seventy',
  '80': 'eighty',
  '90': 'ninety',
};
/* le regole di lettura, in ordine: [lettere, suoni]; per le parole fuori dal dizionario */
const REGOLE: [string, string][] = [
  ['tion', 'S^n'],
  ['sion', 'Z^n'],
  ['ture', 'CR'],
  ['ough', 'o'],
  ['augh', 'c'],
  ['eigh', 'e'],
  ['igh', 'Y'],
  ['tch', 'C'],
  ['dge', 'J'],
  ['sch', 'sk'],
  ['oor', 'cr'],
  ['ear', 'ir'],
  ['eer', 'ir'],
  ['air', 'Er'],
  ['are', 'Er'],
  ['ere', 'ir'],
  ['ire', 'Yr'],
  ['ore', 'cr'],
  ['ure', 'yur'],
  ['our', 'Wr'],
  ['ch', 'C'],
  ['sh', 'S'],
  ['th', 'T'],
  ['ph', 'f'],
  ['wh', 'w'],
  ['ck', 'k'],
  ['ng', 'N'],
  ['qu', 'kw'],
  ['kn', 'n'],
  ['wr', 'r'],
  ['gh', 'g'],
  ['ee', 'i'],
  ['ea', 'i'],
  ['ie', 'i'],
  ['ei', 'i'],
  ['ey', 'i'],
  ['oo', 'u'],
  ['oa', 'o'],
  ['ou', 'W'],
  ['ow', 'o'],
  ['oi', 'O'],
  ['oy', 'O'],
  ['ai', 'e'],
  ['ay', 'e'],
  ['au', 'c'],
  ['aw', 'c'],
  ['ue', 'u'],
  ['ui', 'u'],
  ['ew', 'u'],
  ['er', 'R'],
  ['ir', 'R'],
  ['ur', 'R'],
  ['ar', 'ar'],
  ['or', 'cr'],
  ['ce', 'sE'],
  ['ci', 'sI'],
  ['cy', 'si'],
  ['ge', 'JE'],
  ['x', 'ks'],
  ['a', '@'],
  ['b', 'b'],
  ['c', 'k'],
  ['d', 'd'],
  ['e', 'E'],
  ['f', 'f'],
  ['g', 'g'],
  ['h', 'h'],
  ['i', 'I'],
  ['j', 'J'],
  ['k', 'k'],
  ['l', 'l'],
  ['m', 'm'],
  ['n', 'n'],
  ['o', 'a'],
  ['p', 'p'],
  ['q', 'k'],
  ['r', 'r'],
  ['s', 's'],
  ['t', 't'],
  ['u', '^'],
  ['v', 'v'],
  ['w', 'w'],
  ['y', 'i'],
  ['z', 'z'],
];
const LUNGHE: Record<string, string> = { a: 'e', e: 'i', i: 'Y', o: 'o', u: 'u' };
function leggi(parola: string): string {
  let w = parola;
  /* «shone»: la e in fondo non si dice e allunga la vocale prima */
  const m = /^(.*[^aeiou])?([aeiou])([^aeiouwxyr])e$/.exec(w);
  if (m)
    return (
      (m[1] ? leggi(m[1]) : '') +
      LUNGHE[m[2]!]! +
      (m[3] === 'c' ? 's' : m[3] === 'g' ? 'J' : leggi(m[3]!))
    );
  let out = '',
    i = 0;
  w = w.replace(/([^aeiou])\1/g, '$1');
  if (w.length > 3) w = w.replace(/([^aeiou])e$/, '$1');
  while (i < w.length) {
    const r = REGOLE.find(([lettere]) => w.startsWith(lettere, i));
    out += r ? r[1] : '';
    i += r ? r[0].length : 1;
  }
  return out;
}
function suoniParola(parola: string): string[] {
  const w = NUMERI[parola] || parola.normalize('NFD').replace(/[^a-z]/g, '');
  if (!w) return [];
  const nota = NOTE.get(w);
  if (nota) return nota;
  const diz = DIZ ?? new Map<string, string>();
  let v: string[] | null = diz.get(w)?.split(',') ?? null;
  /* una parola conosciuta con la sua desinenza, o due parole attaccate («sweatshirt») */
  const base = /^(.{3,})(s|ed|ing|ly)$/.exec(w);
  const radice = base ? diz.get(base[1]!) : undefined;
  if (!v && base && radice) {
    v = radice.split(',').map((x) => {
      if (base[2] === 'ing') return x + 'IN';
      if (base[2] === 'ly') return x + 'li';
      const s = base[2] === 's';
      return x + ((s ? /[sSzZCJ]$/ : /[td]$/).test(x) ? 'I' : '') + (s ? 'z' : 'd');
    });
  }
  for (let i = w.length - 3; !v && i >= 3; i--) {
    const a = diz.get(w.slice(0, i)),
      b = diz.get(w.slice(i));
    if (a && b) v = [a.split(',')[0]! + b.split(',')[0]!];
  }
  if (!v) v = [leggi(w)];
  const tutte = v.map((x) => x.replace(/R/g, '^r')).filter((x, k, t) => x && t.indexOf(x) === k);
  NOTE.set(w, tutte);
  return tutte;
}
/* tutte le letture di una frase (poche: al massimo 8) */
export function suoni(frase: string): string[] {
  let out = [''];
  for (const p of frase.split(' ')) {
    const v = suoniParola(p);
    if (v.length) out = out.flatMap((x) => v.map((y) => x + y)).slice(0, 8);
  }
  return out.filter(Boolean);
}
export function vicinanza(a: string, b: string): number {
  let m = 1;
  const y = suoni(b);
  for (const p of suoni(a)) for (const q of y) m = Math.min(m, distanza(p, q));
  return m;
}

/* ---------- la parola sentita e' la risposta? ---------- */
const UGUALE = 0.02,
  STESSO = 0.12,
  QUASI = 0.28,
  QUASI_LUNGA = 0.25;
/* parole che si dicono pensando: da sole non sono mai una risposta sentita male */
const PENSANDO =
  ' a an and the i uh um ah oh eh er hmm hm mm mhm no not yes yeah yep nope ok okay well so what wait sorry it is my to of but or if god damn please ';
const sillabe = (s: string): number => [...s].filter(vocale).length;

const stesseSillabe = (a: string, b: string): boolean =>
  sillabe(suoni(a)[0] ?? '') === sillabe(suoni(b)[0] ?? '');

/* di una parola corta a volte il microfono prende solo un pezzo: «hi» o «ee» per «shin». Un pezzo di uno o due
   suoni vale se la vocale e' vicina e la consonante, se c'e', assomiglia a quella che sta dalla stessa parte. */
function frammento(pezzo: string, att: string): boolean {
  return suoni(pezzo).some((p) => {
    if (p.length > 2 || sillabe(p) !== 1) return false;
    return suoni(att).some((a) => {
      if (sillabe(a) !== 1) return false;
      const v = [...a].findIndex(vocale),
        w = [...p].findIndex(vocale);
      if (cambia(p[w]!, a[v]!) > 0.45) return false;
      if (p.length === 1) return true;
      const c = p[1 - w]!,
        lato = w === 1 ? a.slice(0, v) : a.slice(v + 1);
      return [...lato].some((x) => cambia(c, x) <= 0.5);
    });
  });
}

/* sentito, attese: gia' normalizzati (minuscole, senza punteggiatura).
   modo «subito»: la frase puo' ancora continuare, quindi vale solo chi suona uguale;
   modo «finita»: la persona ha smesso di parlare, quindi vale anche chi ci va vicino.
   modo «stretto»: solo chi suona identico (c'e' di mezzo la voce che legge).
   altre: le parole delle altre carte. Dette quelle, si voleva dire quelle: contano solo se suonano identiche. */
export function eLaRisposta(
  sentito: string,
  attese: readonly string[],
  modo: Ascolto,
  altre?: ReadonlySet<string>,
): boolean {
  if (!DIZ || !sentito) return false;
  const parole = sentito.split(' ').filter(Boolean);
  for (const att of attese) {
    const n = att.split(' ').length;
    const corta = Math.min(99, ...suoni(att).map((s) => s.length)) <= 4;
    for (let l = Math.max(1, n - 1); l <= n + 1; l++) {
      for (let i = 0; i + l <= parole.length; i++) {
        const pezzo = parole.slice(i, i + l).join(' ');
        const d = vicinanza(pezzo, att);
        if (d <= UGUALE) return true;
        if (modo === 'stretto' || altre?.has(pezzo)) continue;
        if (l === 1 && PENSANDO.indexOf(' ' + pezzo + ' ') !== -1) continue;
        /* in una frase lunga una parola corta che ci somiglia c'e' quasi sempre: li' vale solo l'identica */
        const tutta = parole.length <= l + (corta ? 0 : 1);
        if (d <= STESSO && (tutta || !corta)) return true;
        if (modo !== 'finita' || !tutta) continue;
        if (d <= (corta ? QUASI : QUASI_LUNGA) && (!corta || stesseSillabe(pezzo, att)))
          return true;
        if (corta && n === 1 && l === 1 && frammento(pezzo, att)) return true;
      }
    }
  }
  return false;
}
