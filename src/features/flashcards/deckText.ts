/**
 * A deck as a plain text file: every card with all its information (question and answer, or the word and its
 * translation with meaning and notes; the examples; the sub-cards; the level; learnt and favourite), with the same
 * choices as the PDF. Pure: it only builds the text; `exportDeckText` writes and shares the file.
 */
import { blockText, bulletFor, parseDoc, type Block } from './doc';
import type { PdfCard, PdfDeck, PdfShow, PdfWords } from './deckPdf';

/** The words of the text file that the PDF does not need. */
export interface TextWords extends PdfWords {
  /** «Notes», for the notes of a word */
  notes: string;
  /** «Favourite» */
  favourite: string;
}

const RULE = '────────────────────────────────';

/** One block of rich text as a line: lists with their bullet, checklists with a box, code and formulas as they are. */
function blockLine(b: Block): string {
  if (b.t === 'fx') return String(b.tex || '');
  const text = blockText(b);
  if (b.t === 'li') {
    const pad = '  '.repeat(Math.max(0, (b.lvl || 1) - 1));
    const mark = b.ck === undefined ? bulletFor(b.lvl) : b.ck ? '☑' : '☐';
    return `${pad}${mark} ${text}`;
  }
  return text;
}

/** Rich text (or plain) → lines, without the empty ones at the start and the end. */
export function docLines(raw: string | null | undefined): string[] {
  const lines = parseDoc(raw).blocks.map(blockLine);
  while (lines.length && !lines[0]!.trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  return lines;
}

/** `label: text`, the following lines under it, each with `indent`. */
function field(indent: string, label: string, lines: string[]): string[] {
  if (!lines.length) return [];
  if (lines.length === 1) return [`${indent}${label}: ${lines[0]}`];
  return [`${indent}${label}:`, ...lines.map((l) => `${indent}  ${l}`)];
}

function cardLines(
  c: PdfCard,
  num: string,
  deck: PdfDeck,
  words: TextWords,
  show: PdfShow,
  indent: string,
): string[] {
  const out: string[] = [];
  const pad = `${indent}${' '.repeat(num.length + 1)}`;
  const tags: string[] = [];
  if (show.level && c.level && c.kind !== 'title') tags.push(words.level(c.level));
  if (show.marks && c.learnt) tags.push(`✓ ${words.learnt}`);
  if (show.marks && c.fav) tags.push(`★ ${words.favourite}`);

  if (c.kind === 'word' && deck.lang) {
    out.push(`${indent}${num} ${docLines(c.question).join(' ').trim() || '—'}`);
    if (show.answer) {
      out.push(...field(pad, deck.lang.known.name, docLines(c.answer)));
      if (show.notes) {
        out.push(...field(pad, words.meaning, docLines(c.meaning)));
        out.push(...field(pad, words.notes, docLines(c.notes)));
      }
    }
  } else {
    const q = docLines(c.question);
    const head = c.kind === 'title' ? `${words.title}: ` : '';
    out.push(`${indent}${num} ${head}${q[0] ?? '—'}`);
    for (const l of q.slice(1)) out.push(`${pad}${l}`);
    if (show.answer && c.kind !== 'title')
      out.push(...field(pad, deck.sides.a, docLines(c.answer)));
  }
  if (tags.length) out.push(`${pad}${tags.join(' · ')}`);

  const ex = show.examples ? c.examples.map((e) => docLines(e.text)).filter((l) => l.length) : [];
  if (ex.length) {
    out.push(`${pad}${words.examples(ex.length)}:`);
    for (const l of ex) {
      out.push(`${pad}  - ${l[0]}`);
      for (const more of l.slice(1)) out.push(`${pad}    ${more}`);
    }
  }
  if (show.subcards && c.kids.length) {
    c.kids.forEach((k, i) => {
      out.push(...cardLines(k, `${num}${i + 1}.`, deck, words, show, pad));
    });
  }
  return out;
}

/** The whole file. */
export function deckText(deck: PdfDeck, words: TextWords, show: PdfShow): string {
  const out: string[] = [deck.name, `${words.category} · ${words.cards(deck.cards.length)}`];
  if (deck.lang) out.push(`${deck.lang.learn.name} → ${deck.lang.known.name}`);
  out.push(words.footer);
  const notes = show.deckNote ? docLines(deck.notes) : [];
  if (notes.length) out.push('', words.notesTitle.toUpperCase(), ...notes);
  out.push('', RULE);
  deck.cards.forEach((c, i) => {
    out.push('', ...cardLines(c, `${i + 1}.`, deck, words, show, ''));
  });
  return out.join('\n') + '\n';
}
