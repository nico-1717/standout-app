import { BULLETS, parseDoc, TEXT_COLORS } from '@/features/flashcards/doc';
import type { Block, Run } from '@/features/flashcards/doc';
import { parseTex } from '@/features/flashcards/math/tex';
import type { Node } from '@/features/flashcards/math/tex';

/**
 * A card's text for a widget. A widget cannot draw the app's card view, but it can join pieces of text that
 * each have their own style, so the card keeps bold, italic, underline, colours, lists and formulas
 * (formulas become one line of text: x² + √(a/b)).
 */
export type RichRun = {
  t: string;
  /** bold, italic, underline */
  b?: 1;
  i?: 1;
  u?: 1;
  /** colour of the text */
  c?: string;
  /** a formula or code: drawn in another font */
  x?: 1;
};
export type RichLine = { pre: string; runs: RichRun[] };

const SUP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  x: 'ˣ',
  y: 'ʸ',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  k: 'ᵏ',
  m: 'ᵐ',
  t: 'ᵗ',
  T: 'ᵀ',
  '*': '*',
  '′': '′',
};
const SUB: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  o: 'ₒ',
  x: 'ₓ',
  h: 'ₕ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  p: 'ₚ',
  s: 'ₛ',
  t: 'ₜ',
  i: 'ᵢ',
  j: 'ⱼ',
  r: 'ᵣ',
  u: 'ᵤ',
  v: 'ᵥ',
};
const ACCENT: Record<string, string> = {
  bar: '̄',
  vec: '⃗',
  hat: '̂',
  tilde: '̃',
  dot: '̇',
  ddot: '̈',
  under: '̲',
};

/** Small raised or lowered text when every character has one, otherwise ^(…) / _(…). */
function script(s: string, map: Record<string, string>, mark: '^' | '_'): string {
  if (s === '') return '';
  const chars = [...s];
  if (chars.every((ch) => map[ch] !== undefined)) return chars.map((ch) => map[ch]).join('');
  return chars.length === 1 ? mark + s : `${mark}(${s})`;
}

const wrap = (s: string): string => ([...s].length > 1 && /[+\-−·×/= ]/.test(s) ? `(${s})` : s);

function flat(n: Node | undefined): string {
  if (!n) return '';
  switch (n.k) {
    case 'ch':
      return n.s;
    case 'sp':
      return n.w >= 0.25 ? ' ' : '';
    case 'row':
      return n.c.map(flat).join('');
    case 'frac':
      return n.bar ? `${wrap(flat(n.n))}/${wrap(flat(n.d))}` : `${flat(n.n)} ${flat(n.d)}`;
    case 'sup':
      return flat(n.b) + script(flat(n.s), SUP, '^');
    case 'sub':
      return flat(n.b) + script(flat(n.s), SUB, '_');
    case 'subsup':
      return flat(n.b) + script(flat(n.lo), SUB, '_') + script(flat(n.hi), SUP, '^');
    case 'sqrt': {
      const c = flat(n.c);
      const nth = flat(n.n);
      const root = nth === '3' ? '∛' : nth === '4' ? '∜' : nth ? script(nth, SUP, '^') + '√' : '√';
      return root + ([...c].length > 1 ? `(${c})` : c);
    }
    case 'op':
      return n.s + script(flat(n.lo), SUB, '_') + script(flat(n.hi), SUP, '^') + ' ';
    case 'delim':
      return (n.l === '.' ? '' : n.l) + flat(n.c) + (n.r === '.' ? '' : n.r);
    case 'mat':
      return `[${n.rows.map((r) => r.map(flat).join(' ')).join('; ')}]`;
    case 'acc':
      return flat(n.c) + ACCENT[n.a];
    case 'ed':
      return flat(n.c);
    case 'cur':
      return '';
    case 'box':
      return '□';
  }
}

/** A formula as one line of text. */
export function texToText(tex: string): string {
  return flat(parseTex(tex)).replace(/\s+/g, ' ').trim();
}

function runOf(r: Run, base: Partial<RichRun> = {}): RichRun {
  const m = r.m ?? {};
  const out: RichRun = { ...base, t: 'x' in r ? texToText(r.x) : r.s };
  if ('x' in r) out.x = 1;
  if (m.b) out.b = 1;
  if (m.i) out.i = 1;
  if (m.u) out.u = 1;
  const color = typeof m.c === 'string' ? TEXT_COLORS[m.c] : undefined;
  if (color) out.c = color;
  else if (m.h) out.c = TEXT_COLORS.gold;
  return out;
}

function lineOf(b: Block): RichLine {
  if (b.t === 'fx') return { pre: '', runs: [{ t: texToText(b.tex), x: 1 }] };
  if (b.t === 'li') {
    const indent = '   '.repeat(Math.max(0, b.lvl - 1));
    const mark = b.ck === undefined ? BULLETS[(b.lvl - 1) % BULLETS.length] : b.ck ? '☑' : '☐';
    const color = b.c ? TEXT_COLORS[b.c] : undefined;
    return {
      pre: `${indent}${mark} `,
      runs: b.runs.map((r) => runOf(r, color ? { c: color } : {})),
    };
  }
  if (b.code) return { pre: '', runs: b.runs.map((r) => runOf(r, { x: 1 })) };
  return { pre: b.q ? '❝ ' : '', runs: b.runs.map((r) => runOf(r)) };
}

/**
 * The card's document as styled lines, cut to `maxChars` characters and `maxLines` lines so a widget
 * stays small (the widget shows what fits). Empty lines at the start and end are dropped.
 */
export function docToRich(raw: string | null, maxChars = 360, maxLines = 14): RichLine[] {
  const lines = parseDoc(raw).blocks.map(lineOf);
  while (lines.length && lines[0]!.runs.every((r) => r.t.trim() === '')) lines.shift();
  while (lines.length && lines[lines.length - 1]!.runs.every((r) => r.t.trim() === '')) lines.pop();
  const out: RichLine[] = [];
  let left = maxChars;
  for (const line of lines.slice(0, maxLines)) {
    if (left <= 0) break;
    const runs: RichRun[] = [];
    for (const r of line.runs) {
      if (left <= 0) break;
      const t = r.t.length > left ? r.t.slice(0, Math.max(0, left - 1)).trimEnd() + '…' : r.t;
      left -= r.t.length;
      if (t !== '') runs.push({ ...r, t });
    }
    out.push({ pre: line.pre, runs });
  }
  return out;
}

/** True when the lines hold no text at all. */
export const isEmptyRich = (lines: RichLine[]): boolean =>
  lines.every((l) => l.runs.every((r) => r.t.trim() === ''));
