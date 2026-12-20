/**
 * The engine of «Generate with AI» for study cards, without the screen (the website's fc_ai_client.js): reading a
 * document into pages of text, cleaning it, choosing a page range, and cutting the windows of text around each
 * concept, so that the full document travels only once (to find the concepts) and each batch of cards gets only its
 * own excerpt.
 */
import { unzip } from '@/core/files/inflate';
import { readXlsx } from '@/core/files/xlsx';

import { pdfPages } from './pdfText';

/** Like FC_AI_MAX_TESTO on the server: more than this goes as a page range. */
export const AI_MAX_CHARS = 40000;

export type Extracted = {
  kind: 'text' | 'docx' | 'xlsx' | 'pdf';
  pages: string[];
  chars: number;
  hasText: boolean;
};

const xmlText = (xml: string): string =>
  xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Every character taken out here is one not paid for (fc_ai_client.js pulisci). */
export function cleanText(t: string): string {
  return String(t || '')
    .replace(/\r\n?/g, '\n')
    .replace(/([a-zà-ù])-\n([a-zà-ù])/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Reads a file into pages of text. Throws 'old_format' for .doc/.xls/.ppt. */
export function readDocument(name: string, bytes: Uint8Array): Extracted {
  const n = name.toLowerCase();
  let kind: Extracted['kind'] = 'text';
  let pages: string[];
  if (/\.(doc|xls|ppt|pptx|odt)$/.test(n)) throw new Error('old_format');
  if (/\.docx$/.test(n)) {
    kind = 'docx';
    const doc = unzip(bytes).get('word/document.xml');
    if (!doc) throw new Error('docx');
    pages = [xmlText(new TextDecoder().decode(doc))];
  } else if (/\.(xlsx|xlsm)$/.test(n)) {
    kind = 'xlsx';
    pages = readXlsx(bytes).map((s) =>
      s.rows.map((r) => r.join('\t').replace(/\t+$/, '')).join('\n'),
    );
    if (!pages.length) pages = [''];
  } else if (/\.pdf$/.test(n)) {
    kind = 'pdf';
    pages = pdfPages(bytes);
  } else pages = [new TextDecoder().decode(bytes)];
  pages = pages.map(cleanText);
  const chars = pages.reduce((t, p) => t + p.length, 0);
  // a PDF of scans only has no text: say it now, before any call
  return { kind, pages, chars, hasText: chars > 200 };
}

/** Lines repeated on almost every page are headers and footers: they teach nothing. */
function dropRecurring(pages: readonly string[]): string[] {
  if (pages.length < 4) return [...pages];
  const count = new Map<string, number>();
  for (const p of pages) {
    const lines = p.split('\n');
    for (const l of [lines[0], lines[lines.length - 1]]) {
      const r = (l ?? '').trim();
      if (r.length > 2 && r.length < 90) count.set(r, (count.get(r) ?? 0) + 1);
    }
  }
  const limit = Math.max(3, Math.floor(pages.length * 0.6));
  const drop = new Set([...count].filter(([, c]) => c >= limit).map(([r]) => r));
  if (!drop.size) return [...pages];
  return pages.map((p) =>
    p
      .split('\n')
      .filter((r) => {
        const t = r.trim();
        return !drop.has(t) && !/^[-–\s]*\d{1,4}[-–\s]*$/.test(t);
      })
      .join('\n'),
  );
}

/** The text of a page range (from 1, both ends included). */
export function pageRange(e: Extracted, from: number, to: number): string {
  const pages = dropRecurring(e.pages);
  const a = Math.max(1, Math.floor(from));
  const b = Math.min(pages.length, Math.floor(to));
  return pages.slice(a - 1, b).join('\n\n');
}

/** How far one can go from `from` without passing `max` characters. */
export function lastPossiblePage(e: Extracted, from: number, max = AI_MAX_CHARS): number {
  let tot = 0;
  for (let i = from - 1; i < e.pages.length; i++) {
    tot += (e.pages[i]?.length ?? 0) + 2;
    if (tot > max) return Math.max(from, i);
  }
  return e.pages.length;
}

/* ------------------------------------------------------------------ anchors and excerpts */

const ACCENTS: Record<string, string> = {
  à: 'a',
  á: 'a',
  â: 'a',
  ä: 'a',
  è: 'e',
  é: 'e',
  ê: 'e',
  ë: 'e',
  ì: 'i',
  í: 'i',
  î: 'i',
  ï: 'i',
  ò: 'o',
  ó: 'o',
  ô: 'o',
  ö: 'o',
  ù: 'u',
  ú: 'u',
  û: 'u',
  ü: 'u',
  ç: 'c',
  ñ: 'n',
};
const flat = (c: string): string => ACCENTS[c] ?? c;

function normalize(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = flat(ch.toLowerCase());
    out += /[a-z0-9]/.test(c) ? c : ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

export type TextIndex = { text: string; norm: string; map: number[] };

/** The search index of a text: its normalised form and where each position is in the original. */
export function textIndex(text: string): TextIndex {
  let norm = '';
  const map: number[] = [];
  let space = true;
  for (let i = 0; i < text.length; i++) {
    const c = flat(text[i]!.toLowerCase());
    if (/[a-z0-9]/.test(c)) {
      norm += c;
      map.push(i);
      space = false;
    } else if (!space) {
      norm += ' ';
      map.push(i);
      space = true;
    }
  }
  return { text, norm, map };
}

/** Where the anchor is in the text, or -1 (exact, then normalised, then its first three words). */
export function findAnchor(idx: TextIndex, anchor: string): number {
  if (!anchor) return -1;
  const direct = idx.text.indexOf(anchor);
  if (direct !== -1) return direct;
  const n = normalize(anchor);
  let p = idx.norm.indexOf(n);
  if (p === -1 && n.split(' ').length > 3) p = idx.norm.indexOf(n.split(' ').slice(0, 3).join(' '));
  return p === -1 ? -1 : (idx.map[p] ?? -1);
}

export type Concept = {
  /** title */
  t: string;
  /** anchor: a short quote of the text where it is */
  a: string;
  /** the father concept (its place in the list), or null */
  p: number | null;
  /** an example is wanted */
  e: 0 | 1;
  /** taken out by the person (struck through) */
  off?: boolean;
};

/** The windows of text around the anchors of these concepts, joined when they overlap. */
export function excerptFor(idx: TextIndex, concepts: readonly Concept[], radius = 450): string {
  const windows: [number, number][] = [];
  for (const c of concepts) {
    const p = findAnchor(idx, c.a);
    if (p === -1) continue;
    windows.push([Math.max(0, p - Math.round(radius / 3)), Math.min(idx.text.length, p + radius)]);
  }
  if (!windows.length) return '';
  windows.sort((x, y) => x[0] - y[0]);
  const joined: [number, number][] = [windows[0]!];
  for (let i = 1; i < windows.length; i++) {
    const u = joined[joined.length - 1]!;
    const w = windows[i]!;
    if (w[0] <= u[1] + 120) u[1] = Math.max(u[1], w[1]);
    else joined.push(w);
  }
  return joined.map((f) => idx.text.slice(f[0], f[1]).trim()).join('\n[...]\n');
}

/**
 * «Fewer concepts»: the merges the AI proposes, applied here (the concepts not merged stay exactly as the person may
 * have corrected them). `groups` = positions to merge, `titles` = the title of each merged group.
 */
export function applyMerges(
  list: readonly Concept[],
  groups: readonly number[][],
  titles: readonly string[],
): Concept[] {
  const head = new Map<number, number>();
  const title = new Map<number, string>();
  groups.forEach((g, k) => {
    if (!g.length) return;
    const h = Math.min(...g);
    for (const i of g) head.set(i, h);
    if (titles[k]) title.set(h, titles[k]!);
  });
  const out: Concept[] = [];
  const where = new Map<number, number>();
  list.forEach((c, i) => {
    const h = head.get(i);
    if (h === undefined || h === i) {
      where.set(i, out.length);
      out.push(h === i ? { ...c, t: title.get(i) ?? c.t } : c);
    }
  });
  // the fathers move with the list (a father merged into another: the one it went into)
  return out.map((c) => {
    if (c.p === null) return c;
    const to = where.get(head.get(c.p) ?? c.p);
    return { ...c, p: to === undefined || to === out.indexOf(c) ? null : to };
  });
}

/** «More concepts»: the additions go after the concept they follow (`d`), inserted from the end. */
export function applyAdditions(
  list: readonly Concept[],
  added: readonly { t: string; a?: string; d: number }[],
): Concept[] {
  const tagged = list.map((c, i) => ({ c, old: i }));
  const out: { c: Concept; old: number }[] = [...tagged];
  [...added]
    .sort((x, y) => y.d - x.d)
    .forEach((x) =>
      out.splice(x.d + 1, 0, { c: { t: x.t, a: x.a ?? '', p: null, e: 0 }, old: -1 }),
    );
  const where = new Map<number, number>();
  out.forEach((x, i) => x.old >= 0 && where.set(x.old, i));
  return out.map(({ c }) => (c.p === null ? c : { ...c, p: where.get(c.p) ?? null }));
}
