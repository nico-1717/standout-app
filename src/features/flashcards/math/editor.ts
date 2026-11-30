/**
 * L'editor visivo delle formule (come MathQuill sul sito): la formula è un albero di pezzi con un cursore dentro, non un testo
 * LaTeX da scrivere a mano. Si scrive come si scrive una formula: «/» fa una frazione, «^» un esponente, «_» un pedice; i simboli
 * (radice, lettere greche, somme, integrali…) vengono dalla barra sopra la tastiera. Il LaTeX si legge all'apertura e si
 * rifà alla fine, così la formula resta quella che il sito sa disegnare.
 *
 * Tutte le funzioni sono pure: prendono un `Model` e ne danno uno nuovo.
 */
import { commandNode, isKnownCommand, parseTex, type Node } from './tex';

export type Slot = 'n' | 'd' | 'c' | 'x';

export type MNode =
  | { k: 'c'; s: string } // un carattere: lettera, cifra, segno
  | { k: 'cmd'; n: string } // \alpha, \sum, \infty… (il nome senza barra)
  | { k: 'frac'; n: MNode[]; d: MNode[] }
  | { k: 'sup'; c: MNode[] }
  | { k: 'sub'; c: MNode[] }
  | { k: 'sqrt'; c: MNode[]; x: MNode[] | null } // x = l'indice della radice
  | { k: 'delim'; l: string; r: string; c: MNode[] } // \left( … \right)
  | { k: 'raw'; t: string }; // LaTeX che l'editor non sa modificare: si tiene com'è

/** Un passo verso il cursore: «il pezzo `i` di questa riga, nella sua parte `s`». */
export type Step = { i: number; s: Slot };
export interface Cursor {
  steps: Step[];
  pos: number;
}
export interface Model {
  root: MNode[];
  cur: Cursor;
}

type Row = MNode[];

/* ---------------------------------------------------------------- struttura */

export function slotsOf(n: MNode): Slot[] {
  switch (n.k) {
    case 'frac':
      return ['n', 'd'];
    case 'sup':
    case 'sub':
    case 'delim':
      return ['c'];
    case 'sqrt':
      return n.x ? ['x', 'c'] : ['c'];
    default:
      return [];
  }
}

function slotRow(n: MNode, s: Slot): Row {
  switch (n.k) {
    case 'frac':
      return s === 'n' ? n.n : n.d;
    case 'sup':
    case 'sub':
    case 'delim':
      return n.c;
    case 'sqrt':
      return s === 'x' ? (n.x ?? n.c) : n.c;
    default:
      return [];
  }
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function rowAt(root: Row, steps: Step[]): Row {
  let row = root;
  for (const st of steps) {
    const n = row[st.i];
    if (!n) return row;
    row = slotRow(n, st.s);
  }
  return row;
}

const isEmptyNode = (n: MNode): boolean => {
  const slots = slotsOf(n);
  return slots.length > 0 && slots.every((s) => slotRow(n, s).length === 0);
};

export const emptyModel = (): Model => ({ root: [], cur: { steps: [], pos: 0 } });

/** Il modello da un LaTeX, con il cursore alla fine. */
export function modelFromTex(tex: string): Model {
  const root = readTex(tex);
  return { root, cur: { steps: [], pos: root.length } };
}

/** Mette il cursore dopo l'ultimo pezzo della riga più esterna. */
export function toEnd(m: Model): Model {
  return { root: m.root, cur: { steps: [], pos: m.root.length } };
}

/* ---------------------------------------------------------------- scrivere */

function edit(m: Model, fn: (row: Row, cur: Cursor) => Cursor | void): Model {
  const root = clone(m.root);
  const cur = clone(m.cur);
  const row = rowAt(root, cur.steps);
  cur.pos = Math.min(cur.pos, row.length);
  const next = fn(row, cur);
  return { root, cur: next ?? cur };
}

const intoSlot = (cur: Cursor, i: number, s: Slot): Cursor => ({
  steps: [...cur.steps, { i, s }],
  pos: 0,
});

/** I segni che chiudono un «termine»: il numeratore di una frazione non li attraversa. */
const STOPPERS = new Set(['+', '-', '=', '<', '>', ',', ';', ':', '|', '(', '[', '!', '*']);
const STOP_CMDS = new Set([
  'cdot',
  'times',
  'div',
  'pm',
  'mp',
  'le',
  'leq',
  'ge',
  'geq',
  'ne',
  'neq',
  'approx',
  'equiv',
  'to',
  'rightarrow',
  'leftarrow',
  'Rightarrow',
  'Leftarrow',
  'in',
  'notin',
  'subset',
  'subseteq',
  'cup',
  'cap',
  'sim',
  'propto',
  'ldots',
  'cdots',
]);

function isTerm(n: MNode | undefined): boolean {
  if (!n) return false;
  if (n.k === 'c') return !STOPPERS.has(n.s) && n.s !== ')' && n.s !== ']';
  if (n.k === 'cmd') return !STOP_CMDS.has(n.n);
  return true;
}

export function typeChar(m: Model, ch: string): Model {
  if (ch === ' ' || ch === '\n' || ch === '\\' || ch === '{' || ch === '}') return m;
  if (ch === '/') return fraction(m);
  if (ch === '^') return script(m, 'sup');
  if (ch === '_') return script(m, 'sub');
  if (ch === '*') return command(m, 'cdot');
  if (ch === '(') return edit(m, (row, cur) => void row.splice(cur.pos++, 0, { k: 'c', s: '(' }));
  return edit(m, (row, cur) => void row.splice(cur.pos++, 0, { k: 'c', s: ch }));
}

export function typeText(m: Model, text: string): Model {
  return [...text].reduce((acc, ch) => typeChar(acc, ch), m);
}

export function command(m: Model, name: string): Model {
  return edit(m, (row, cur) => void row.splice(cur.pos++, 0, { k: 'cmd', n: name }));
}

/** Una frazione: il «termine» a sinistra del cursore diventa il numeratore e il cursore passa sotto; senza termine, è il numeratore. */
export function fraction(m: Model): Model {
  return edit(m, (row, cur) => {
    let from = cur.pos;
    let strip = false;
    const prev = row[cur.pos - 1];
    if (prev && prev.k === 'c' && prev.s === ')') {
      let depth = 0;
      let open = -1;
      for (let j = cur.pos - 1; j >= 0; j--) {
        const n = row[j]!;
        if (n.k === 'c' && n.s === ')') depth++;
        if (n.k === 'c' && n.s === '(' && --depth === 0) {
          open = j;
          break;
        }
      }
      if (open >= 0) {
        from = open;
        // (a+b)/ prende a+b senza le tonde; P(x)/ è una funzione e tiene tutto, nome compreso
        let name = open;
        while (
          name > 0 &&
          row[name - 1]!.k === 'c' &&
          /[A-Za-z]/.test((row[name - 1] as { s: string }).s)
        )
          name--;
        if (name < open) from = name;
        else strip = true;
      }
    } else {
      while (from > 0 && isTerm(row[from - 1])) from--;
    }
    const taken = row.splice(from, cur.pos - from);
    const num = strip ? taken.slice(1, -1) : taken;
    const frac: MNode = { k: 'frac', n: num, d: [] };
    row.splice(from, 0, frac);
    return intoSlot(cur, from, num.length ? 'd' : 'n');
  });
}

/** Un esponente o un pedice, con il cursore dentro. */
export function script(m: Model, kind: 'sup' | 'sub'): Model {
  return edit(m, (row, cur) => {
    row.splice(cur.pos, 0, { k: kind, c: [] });
    return intoSlot(cur, cur.pos, 'c');
  });
}

/** Una radice (con l'indice se `nth`), con il cursore dentro. */
export function sqrt(m: Model, nth = false): Model {
  return edit(m, (row, cur) => {
    row.splice(cur.pos, 0, { k: 'sqrt', c: [], x: nth ? [] : null });
    return intoSlot(cur, cur.pos, nth ? 'x' : 'c');
  });
}

/** Una coppia di parentesi che si allargano con quello che c'è dentro. */
export function brackets(m: Model, l = '(', r = ')'): Model {
  return edit(m, (row, cur) => {
    row.splice(cur.pos, 0, { k: 'delim', l, r, c: [] });
    return intoSlot(cur, cur.pos, 'c');
  });
}

/* ---------------------------------------------------------------- muoversi */

function lastSlotEnd(root: Row, steps: Step[], i: number, n: MNode): Cursor {
  const slots = slotsOf(n);
  const s = slots[slots.length - 1]!;
  const next: Step[] = [...steps, { i, s }];
  return { steps: next, pos: rowAt(root, next).length };
}

export function moveRight(m: Model): Model {
  const { root, cur } = m;
  const row = rowAt(root, cur.steps);
  const n = row[cur.pos];
  if (n) {
    const slots = slotsOf(n);
    if (slots.length) return { root, cur: intoSlot(cur, cur.pos, slots[0]!) };
    return { root, cur: { steps: cur.steps, pos: cur.pos + 1 } };
  }
  const last = cur.steps[cur.steps.length - 1];
  if (!last) return m;
  const outer = cur.steps.slice(0, -1);
  const node = rowAt(root, outer)[last.i]!;
  const slots = slotsOf(node);
  const at = slots.indexOf(last.s);
  if (at >= 0 && at < slots.length - 1) {
    return { root, cur: { steps: [...outer, { i: last.i, s: slots[at + 1]! }], pos: 0 } };
  }
  return { root, cur: { steps: outer, pos: last.i + 1 } };
}

export function moveLeft(m: Model): Model {
  const { root, cur } = m;
  const row = rowAt(root, cur.steps);
  if (cur.pos > 0) {
    const n = row[cur.pos - 1]!;
    if (slotsOf(n).length) return { root, cur: lastSlotEnd(root, cur.steps, cur.pos - 1, n) };
    return { root, cur: { steps: cur.steps, pos: cur.pos - 1 } };
  }
  const last = cur.steps[cur.steps.length - 1];
  if (!last) return m;
  const outer = cur.steps.slice(0, -1);
  const node = rowAt(root, outer)[last.i]!;
  const slots = slotsOf(node);
  const at = slots.indexOf(last.s);
  if (at > 0) {
    const steps = [...outer, { i: last.i, s: slots[at - 1]! }];
    return { root, cur: { steps, pos: rowAt(root, steps).length } };
  }
  return { root, cur: { steps: outer, pos: last.i } };
}

/** Su e giù: dentro una frazione si passa fra numeratore e denominatore (anche da un esponente che sta dentro). */
export function moveVertical(m: Model, dir: 'up' | 'down'): Model {
  const { root, cur } = m;
  for (let k = cur.steps.length - 1; k >= 0; k--) {
    const st = cur.steps[k]!;
    const outer = cur.steps.slice(0, k);
    const node = rowAt(root, outer)[st.i]!;
    if (node.k !== 'frac') continue;
    const want: Slot = dir === 'up' ? 'n' : 'd';
    if (st.s === want) continue;
    const steps = [...outer, { i: st.i, s: want }];
    const len = rowAt(root, steps).length;
    return { root, cur: { steps, pos: k === cur.steps.length - 1 ? Math.min(cur.pos, len) : len } };
  }
  return m;
}

/** Il cursore dove dice un tocco su un pezzo (vedi `viewOf`). */
export function placeAt(m: Model, cursor: Cursor): Model {
  return { root: m.root, cur: cursor };
}

/* ---------------------------------------------------------------- cancellare */

export function backspace(m: Model): Model {
  const { root, cur } = m;
  const row = rowAt(root, cur.steps);
  if (cur.pos > 0) {
    const n = row[cur.pos - 1]!;
    if (slotsOf(n).length === 0 || isEmptyNode(n)) {
      return edit(m, (r, c) => {
        r.splice(c.pos - 1, 1);
        return { steps: c.steps, pos: c.pos - 1 };
      });
    }
    // un pezzo con dentro qualcosa: ci si entra dalla fine, si cancella da lì
    return { root, cur: lastSlotEnd(root, cur.steps, cur.pos - 1, n) };
  }
  const last = cur.steps[cur.steps.length - 1];
  if (!last) return m;
  const outer = cur.steps.slice(0, -1);
  const node = rowAt(root, outer)[last.i]!;
  if (isEmptyNode(node)) return removeAt(m, outer, last.i);
  return moveLeft(m);
}

function removeAt(m: Model, outer: Step[], i: number): Model {
  const root = clone(m.root);
  rowAt(root, outer).splice(i, 1);
  return { root, cur: { steps: outer, pos: i } };
}

/* ---------------------------------------------------------------- LaTeX ↔ albero */

const escapeChar = (s: string): string => (/[%&#$]/.test(s) ? `\\${s}` : s);

function rowTex(row: Row): string {
  let out = '';
  row.forEach((n, i) => {
    out += nodeTex(n, i === 0);
    // un comando va separato dalla lettera che lo segue (\alpha x), non da altro (\alpha^{2}, \alpha\beta)
    const next = row[i + 1];
    if (n.k === 'cmd' && next && next.k === 'c' && /[A-Za-z]/.test(next.s)) out += ' ';
  });
  return out;
}

function nodeTex(n: MNode, first: boolean): string {
  switch (n.k) {
    case 'c':
      return escapeChar(n.s);
    case 'cmd':
      return `\\${n.n}`;
    case 'frac':
      return `\\frac{${rowTex(n.n)}}{${rowTex(n.d)}}`;
    case 'sup':
      return `${first ? '{}' : ''}^{${rowTex(n.c)}}`;
    case 'sub':
      return `${first ? '{}' : ''}_{${rowTex(n.c)}}`;
    case 'sqrt':
      return `\\sqrt${n.x ? `[${rowTex(n.x)}]` : ''}{${rowTex(n.c)}}`;
    case 'delim':
      return `\\left${delimTex(n.l)}${rowTex(n.c)}\\right${delimTex(n.r)}`;
    case 'raw':
      return n.t;
  }
}

const delimTex = (d: string): string => (d === '{' ? '\\{' : d === '}' ? '\\}' : d || '.');

/** Il LaTeX della formula. */
export function toTex(root: Row): string {
  return rowTex(root).replace(/\s+/g, ' ').trim();
}

/** Il testo pulito: la formula è vuota se non c'è niente da disegnare. */
export const isEmptyFormula = (root: Row): boolean => root.length === 0;

class Reader {
  i = 0;
  constructor(readonly s: string) {}
  more = (): boolean => this.i < this.s.length;
  peek = (): string => this.s[this.i] ?? '';
  skip(): void {
    while (this.more() && /\s/.test(this.peek())) this.i++;
  }
}

/** Il testo fra graffe, graffe comprese, da `{` a `}` (con quelle annidate). */
function braced(r: Reader): string {
  r.skip();
  if (r.peek() !== '{') return '';
  const start = r.i;
  let depth = 0;
  while (r.more()) {
    const c = r.s[r.i]!;
    if (c === '\\') r.i++;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      r.i++;
      return r.s.slice(start, r.i);
    }
    r.i++;
  }
  return r.s.slice(start);
}

function groupRow(r: Reader): Row {
  r.skip();
  if (r.peek() === '{') {
    const inner = braced(r).slice(1, -1);
    return readTex(inner);
  }
  const one = readOne(r);
  return one ? [one] : [];
}

function readOne(r: Reader): MNode | null {
  r.skip();
  const c = r.peek();
  if (!c) return null;
  if (c === '\\') {
    const start = r.i;
    r.i++;
    const m = /^[A-Za-z]+/.exec(r.s.slice(r.i));
    const name = m ? m[0] : (r.s[r.i] ?? '');
    r.i += name.length || 1;
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
      const n = groupRow(r);
      const d = groupRow(r);
      return { k: 'frac', n, d };
    }
    if (name === 'sqrt') {
      r.skip();
      let x: Row | null = null;
      if (r.peek() === '[') {
        const end = r.s.indexOf(']', r.i);
        const inner = r.s.slice(r.i + 1, end < 0 ? r.s.length : end);
        r.i = end < 0 ? r.s.length : end + 1;
        x = readTex(inner);
      }
      return { k: 'sqrt', c: groupRow(r), x };
    }
    if (name === 'left') {
      r.skip();
      const l = delimRead(r);
      const from = r.i;
      let depth = 1;
      let to = r.s.length;
      let k = from;
      while (k < r.s.length) {
        if (r.s.startsWith('\\left', k)) depth++;
        else if (r.s.startsWith('\\right', k) && --depth === 0) {
          to = k;
          break;
        }
        k++;
      }
      const inner = readTex(r.s.slice(from, to));
      r.i = to;
      let rr = '';
      if (r.s.startsWith('\\right', r.i)) {
        r.i += 6;
        r.skip();
        rr = delimRead(r);
      }
      return { k: 'delim', l: l === '.' ? '' : l, r: rr === '.' ? '' : rr, c: inner };
    }
    if (
      name === ',' ||
      name === ' ' ||
      name === ';' ||
      name === ':' ||
      name === '!' ||
      name === 'quad' ||
      name === 'qquad'
    ) {
      return { k: 'raw', t: r.s.slice(start, r.i) };
    }
    if (name === 'begin') {
      const env = braced(r);
      const endTag = `\\end${env}`;
      const at = r.s.indexOf(endTag, r.i);
      const stop = at < 0 ? r.s.length : at + endTag.length;
      const t = r.s.slice(start, stop);
      r.i = stop;
      return { k: 'raw', t };
    }
    if (isKnownCommand(name) && m) return { k: 'cmd', n: name };
    // un comando con un argomento (\text{…}, \vec{v}, \overline{AB}…): il pezzo intero resta com'è
    let t = r.s.slice(start, r.i);
    for (;;) {
      r.skip();
      if (r.peek() === '{') t += braced(r);
      else break;
    }
    return { k: 'raw', t };
  }
  r.i++;
  if (c === '{') {
    r.i--;
    const inner = braced(r).slice(1, -1);
    const row = readTex(inner);
    return row.length === 1 ? row[0]! : row.length === 0 ? null : { k: 'raw', t: `{${inner}}` };
  }
  return { k: 'c', s: c };
}

function delimRead(r: Reader): string {
  r.skip();
  if (r.peek() === '\\') {
    r.i++;
    const c = r.s[r.i] ?? '';
    r.i += c ? 1 : 0;
    return c === '{' || c === '}' ? c : c === '|' ? '|' : c;
  }
  const c = r.peek();
  r.i += c ? 1 : 0;
  return c;
}

/** Il LaTeX letto in pezzi che l'editor sa modificare (quello che non conosce resta com'è, in un pezzo solo). */
export function readTex(tex: string): Row {
  const r = new Reader(tex);
  const out: Row = [];
  while (r.more()) {
    r.skip();
    const c = r.peek();
    if (!c) break;
    if (c === '^' || c === '_') {
      r.i++;
      out.push({ k: c === '^' ? 'sup' : 'sub', c: groupRow(r) });
      continue;
    }
    if (c === '}') {
      r.i++;
      continue;
    }
    const before = r.i;
    const n = readOne(r);
    if (n) out.push(n);
    else if (r.i === before) r.i++;
  }
  return out;
}

/* ---------------------------------------------------------------- disegno con il cursore */

export interface EditorView {
  tree: Node;
  /** Dove va il cursore se si tocca il pezzo con quel numero. */
  hits: Map<number, Cursor>;
}

const EMPTY_BASE: Node = { k: 'sp', w: 0.1 };

/** La formula come albero da disegnare, con il cursore e i pezzi toccabili. */
export function viewOf(m: Model, withCursor = true): EditorView {
  const hits = new Map<number, Cursor>();
  let id = 0;
  const hit = (cursor: Cursor, c: Node): Node => {
    const n = ++id;
    hits.set(n, cursor);
    return { k: 'ed', id: n, c };
  };

  const same = (a: Step[], b: Step[]): boolean =>
    a.length === b.length && a.every((s, i) => s.i === b[i]!.i && s.s === b[i]!.s);

  const rowNode = (row: Row, steps: Step[]): Node => {
    const out: Node[] = [];
    const cursorHere = withCursor && same(steps, m.cur.steps);
    const mark = (at: number) => {
      if (cursorHere && m.cur.pos === at) out.push({ k: 'cur' });
    };
    mark(0);
    row.forEach((n, i) => {
      const after: Cursor = { steps, pos: i + 1 };
      if (n.k === 'sup' || n.k === 'sub') {
        const inner = rowNode(n.c, [...steps, { i, s: 'c' }]);
        // il cursore fra la base e il suo esponente non ha un posto: va dopo il pezzo con l'esponente
        const curMark = out[out.length - 1]?.k === 'cur' ? out.pop() : undefined;
        out.push(attachScript(out.pop(), n.k, inner));
        if (curMark) out.push(curMark);
      } else {
        out.push(hit(after, pieceNode(n, steps, i)));
      }
      mark(i + 1);
    });
    if (!out.length) return hit({ steps, pos: 0 }, { k: 'box' });
    return out.length === 1 ? out[0]! : { k: 'row', c: out };
  };

  /** Mette l'esponente o il pedice sul pezzo che lo precede (o su una base vuota se all'inizio). */
  const attachScript = (prev: Node | undefined, kind: 'sup' | 'sub', s: Node): Node => {
    const base = prev ?? EMPTY_BASE;
    const inner = base.k === 'ed' ? base.c : base;
    const wrap = (n: Node): Node => (base.k === 'ed' ? { k: 'ed', id: base.id, c: n } : n);
    if (inner.k === 'op') return wrap({ ...inner, [kind === 'sup' ? 'hi' : 'lo']: s });
    if (inner.k === 'sup' && kind === 'sub')
      return wrap({ k: 'subsup', b: inner.b, lo: s, hi: inner.s });
    if (inner.k === 'sub' && kind === 'sup')
      return wrap({ k: 'subsup', b: inner.b, lo: inner.s, hi: s });
    return wrap(kind === 'sup' ? { k: 'sup', b: inner, s } : { k: 'sub', b: inner, s });
  };

  const pieceNode = (n: MNode, steps: Step[], i: number): Node => {
    switch (n.k) {
      case 'c':
        return charNode(n.s);
      case 'cmd':
        return commandNode(n.n);
      case 'raw':
        return parseTex(n.t);
      case 'frac':
        return {
          k: 'frac',
          n: rowNode(n.n, [...steps, { i, s: 'n' }]),
          d: rowNode(n.d, [...steps, { i, s: 'd' }]),
          bar: true,
        };
      case 'sqrt':
        return {
          k: 'sqrt',
          c: rowNode(n.c, [...steps, { i, s: 'c' }]),
          ...(n.x ? { n: rowNode(n.x, [...steps, { i, s: 'x' }]) } : {}),
        };
      case 'delim':
        return { k: 'delim', l: n.l, r: n.r, c: rowNode(n.c, [...steps, { i, s: 'c' }]) };
      case 'sup':
      case 'sub':
        return { k: 'sp', w: 0 };
    }
  };

  return { tree: rowNode(m.root, []), hits };
}

function charNode(s: string): Node {
  if (/[A-Za-z]/.test(s)) return { k: 'ch', s, v: 'it' };
  if (s === '-') return { k: 'ch', s: '−', v: 'rm' };
  return { k: 'ch', s, v: 'rm' };
}
