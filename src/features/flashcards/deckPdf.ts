/**
 * A deck as a PDF page, drawn like the deck view of the app (fc-deck): the coloured banner, the deck notes, then every
 * card as on screen (top row with 🧐/✓, star, level; question and answer, or the word with its flags; the examples;
 * the sub-cards under their card). Pure: it only builds the HTML; `exportDeckPdf` turns it into a file.
 *
 * Pages: every card stays WHOLE on one page (`break-inside: avoid`). The cards are rows of one table, so the page
 * margins (the thead and tfoot rows, repeated on every page) have the page's colour too, also in dark.
 */
import { CODE_BG, CODE_FG, CODE_HEAD_FG, TOKEN_COLORS } from './highlight';
import { codeGroups, codeSegments, type CodeSeg } from './codeBlocks';
import { bulletFor, parseDoc, TEXT_COLORS, type Block, type Marks, type Run } from './doc';
import { LEVEL_COLORS, type Level } from './levels';
import { gapParts } from '@/features/languages/gap';

/** The colours the page is drawn with (the app's theme, or its light version for «white paper»). */
export interface PdfLook {
  scheme: 'light' | 'dark';
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  text2: string;
  text3: string;
  hairline: string;
  hairline2: string;
  green: string;
  purple: string;
  radiusCard: number;
  /** the colours of the text marks (red, blue…) as the theme has them */
  marks: Record<string, string>;
}

export interface PdfExample {
  uuid: string;
  /** study: the rich text (doc); words: the plain sentence */
  text: string | null;
  /** words: the part hidden in the game */
  gap?: string | null;
  image: string | null;
}

export interface PdfCard {
  uuid: string;
  kind: 'study' | 'word' | 'title';
  learnt: boolean;
  fav: boolean;
  level: Level | null;
  /** how many sub-cards it has (a parent card) */
  subCount: number;
  question: string | null;
  answer: string | null;
  /** full addresses of the pictures */
  questionImage: string | null;
  answerImage: string | null;
  /** words only */
  meaning?: string | null;
  notes?: string | null;
  examples: PdfExample[];
  kids: PdfCard[];
}

export interface PdfShow {
  answer: boolean;
  examples: boolean;
  subcards: boolean;
  level: boolean;
  /** words: the meaning and the notes */
  notes: boolean;
  images: boolean;
  /** the 🧐 / ✓ and the star at the top of each card */
  marks: boolean;
  /** the deck notes, under the banner */
  deckNote: boolean;
}

export interface PdfDeck {
  name: string;
  color: string;
  /** the deck's icon, the inside of a 24×24 svg */
  iconSvg: string;
  /** the deck notes (plain text), or '' */
  notes: string;
  /** a language course: the two languages */
  lang: {
    learn: { name: string; flagSvg: string };
    known: { name: string; flagSvg: string };
  } | null;
  /** the labels of the two sides on a study card («Question», «Answer») */
  sides: { q: string; a: string };
  cards: PdfCard[];
}

/** The words on the page, already translated. */
export interface PdfWords {
  category: string;
  cards: (n: number) => string;
  notesTitle: string;
  learnt: string;
  title: string;
  subcard: string;
  subCount: (n: number) => string;
  examples: (n: number) => string;
  meaning: string;
  level: (l: Level) => string;
  /** the line at the foot of the first page («Exported from Standout · 16/12/2026») */
  footer: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** `#rrggbb` + alpha → rgba() (anything else is returned as it is). */
function rgba(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Lighter (+) or darker (−) by `pct` percent, like `shade` of the deck colours. */
function shade(hex: string, pct: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const f = (c: number) =>
    Math.round(pct >= 0 ? c + ((255 - c) * pct) / 100 : c * (1 + pct / 100))
      .toString(16)
      .padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

// ---------------------------------------------------------------------------------------------------------------
// the rich text of a card (DocView, in HTML)

function markColor(look: PdfLook, key: string): string {
  return look.marks[key] ?? TEXT_COLORS[key] ?? look.text;
}

function markCss(look: PdfLook, m: Marks | undefined): string {
  if (!m) return '';
  const hl = typeof m.h === 'string' ? markColor(look, m.h) : '#FFD60A';
  return [
    m.b ? 'font-weight:700' : '',
    m.i ? 'font-style:italic' : '',
    m.u ? 'text-decoration:underline' : '',
    typeof m.c === 'string' ? `color:${markColor(look, m.c)}` : '',
    m.h ? `background:${hl}${look.scheme === 'dark' ? '66' : '59'}` : '',
  ]
    .filter(Boolean)
    .join(';');
}

function runsHtml(look: PdfLook, runs: Run[]): string {
  return runs
    .map((r) => {
      if ('x' in r && typeof r.x === 'string') {
        // a formula: its LaTeX, in the serif italic of maths
        return `<span class="fx" style="${markCss(look, r.m)}">${esc(r.x)}</span>`;
      }
      const t = r as { s: string; m?: Marks };
      const css = markCss(look, t.m);
      const text = esc(t.s);
      return css ? `<span style="${css}">${text}</span>` : text;
    })
    .join('');
}

function codeSegCss(look: PdfLook, seg: CodeSeg): string {
  const m = seg.m;
  const out = [`color:${seg.tk ? TOKEN_COLORS[seg.tk] : CODE_FG}`];
  if (seg.tk === 'c') out.push('font-style:italic');
  if (m) {
    if (m.b) out.push('font-weight:900;color:#fff;background:rgba(255,255,255,.16)');
    if (m.i) out.push('font-style:italic');
    if (m.u) out.push('text-decoration:underline');
    if (typeof m.c === 'string') out.push(`color:${markColor(look, m.c)}`);
    if (m.h)
      out.push(
        `background:${typeof m.h === 'string' ? `${markColor(look, m.h)}73` : 'rgba(255,224,102,.38)'}`,
      );
  }
  return out.join(';');
}

const isCode = (b: Block): boolean => b.t === 'p' && !!b.code;

/** A card's text (question, answer, study example) as the app draws it: marks, lists, quotes, code, formulas. */
export function docHtml(
  look: PdfLook,
  raw: string | null | undefined,
  size: number,
  weight: number,
): string {
  const blocks = parseDoc(raw).blocks;
  const groups = codeGroups(blocks);
  const line = Math.round(size * 1.4);
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (isCode(b)) {
      const group = groups.byStart.get(i);
      let j = i;
      while (j + 1 < blocks.length && isCode(blocks[j + 1]!)) j++;
      const lines = blocks.slice(i, j + 1);
      const fs = size - 2;
      out.push(
        `<div class="code"><div class="code-h" style="color:${CODE_HEAD_FG}">${esc(group?.label ?? 'Code')}</div>` +
          lines
            .map((l, k) => {
              const segs = group && l.t === 'p' ? codeSegments(l.runs, group.lines[k] ?? []) : [];
              const hl = l.t === 'p' && l.hl ? ' code-hl' : '';
              const body = segs.length
                ? segs
                    .map((sg) => `<span style="${codeSegCss(look, sg)}">${esc(sg.s)}</span>`)
                    .join('')
                : '&nbsp;';
              return `<div class="code-l${hl}" style="font-size:${fs}px;line-height:${Math.round(fs * 1.55)}px">${body}</div>`;
            })
            .join('') +
          '</div>',
      );
      i = j;
      continue;
    }
    if (b.t === 'fx') {
      const indent = Math.max(0, (b.lvl ?? 0) - 1) * 18 + (b.lvl ? 18 : 0);
      const color = typeof b.m?.c === 'string' ? markColor(look, b.m.c) : look.text;
      out.push(
        `<div class="fx-block" style="padding-left:${indent}px;color:${color};font-size:${size + 2}px">${esc(b.tex)}</div>`,
      );
      continue;
    }
    if (b.t === 'li') {
      const bullet = b.ck === undefined ? bulletFor(b.lvl) : b.ck === 1 ? '☑' : '☐';
      const bc = b.c ? markColor(look, b.c) : look.text;
      out.push(
        `<div class="li" style="padding-left:${(b.lvl - 1) * 18}px;font-size:${size}px;line-height:${line}px;font-weight:${weight}">` +
          `<span class="bullet" style="color:${bc}">${esc(bullet)}</span>` +
          `<span class="li-t"${b.ck === 1 ? ` style="color:${look.text2}"` : ''}>${b.runs.length ? runsHtml(look, b.runs) : '&nbsp;'}</span></div>`,
      );
      continue;
    }
    const quote = b.q
      ? ` style="border-left:3px solid ${look.hairline2};padding-left:10px;margin:3px 0;color:${look.text2};font-style:italic"`
      : '';
    out.push(
      `<div class="p" style="padding-left:${(b.lvl ?? 0) * 18}px;font-size:${size}px;line-height:${line}px;font-weight:${weight}"><div${quote}>${b.runs.length ? runsHtml(look, b.runs) : '&nbsp;'}</div></div>`,
    );
  }
  return out.join('');
}

const plainOf = (raw: string | null | undefined): string =>
  parseDoc(raw)
    .blocks.map((b) =>
      b.t === 'fx' ? b.tex : b.runs.map((r) => ('x' in r ? r.x : (r as { s: string }).s)).join(''),
    )
    .join('\n')
    .trim();

// ---------------------------------------------------------------------------------------------------------------
// the pieces of a card

function levelPill(level: Level, label: string): string {
  const c = LEVEL_COLORS[level];
  const gold = level === 'la_sai';
  const bg = gold ? 'linear-gradient(135deg,#FFE066,#FFC300 55%,#FF9F0A)' : rgba(c, 0.15);
  const fg = gold ? '#1C1C1E' : c;
  return `<span class="pill" style="background:${bg};color:${fg}"><i style="background:${fg}"></i>${esc(label)}</span>`;
}

function sideHtml(
  look: PdfLook,
  label: string,
  raw: string | null,
  image: string | null,
  question: boolean,
  show: PdfShow,
): string {
  const hasText = plainOf(raw).length > 0;
  const img = show.images ? image : null;
  const split = hasText && !!img;
  const size = split ? 15.5 : 16.5;
  const text = hasText
    ? `<div class="side-t">${docHtml(look, raw, size, question ? 700 : 500)}</div>`
    : '';
  const pic = img ? `<img class="${split ? 'pic-s' : 'pic-l'}" src="${esc(img)}" />` : '';
  return (
    `<div class="side"><div class="lab"><span>${esc(label)}</span><b></b></div>` +
    (hasText || img
      ? `<div class="${split ? 'split' : ''}">${text}${pic}</div>`
      : `<div style="color:${look.text3};font-size:14px">—</div>`) +
    '</div>'
  );
}

function studyExamples(look: PdfLook, ex: PdfExample[], words: PdfWords, show: PdfShow): string {
  const list = ex.filter((e) => plainOf(e.text) || (show.images && e.image));
  if (!list.length) return '';
  return (
    `<div class="side"><div class="lab ex-lab"><span>${esc(words.examples(list.length))}</span><b></b></div>` +
    `<div class="ex-box">` +
    list
      .map(
        (e, i) =>
          `<div class="ex-item${i ? ' ex-sep' : ''}">${plainOf(e.text) ? docHtml(look, e.text, 14.5, 500) : ''}` +
          (show.images && e.image ? `<img class="pic-ex" src="${esc(e.image)}" />` : '') +
          '</div>',
      )
      .join('') +
    '</div></div>'
  );
}

function flagLabel(look: PdfLook, flagSvg: string, name: string): string {
  return `<div class="lang"><span class="flag">${flagSvg}</span><span class="lang-n">${esc(name)}</span><b></b></div>`;
}

function wordBody(
  look: PdfLook,
  c: PdfCard,
  deck: PdfDeck,
  words: PdfWords,
  show: PdfShow,
): string {
  const lang = deck.lang!;
  const word = (c.question ?? '').trim();
  const img = show.images ? c.questionImage : null;
  const meaning = show.notes ? (c.meaning ?? '').trim() : '';
  const notes = show.notes ? (c.notes ?? '').trim() : '';
  const ex = show.examples
    ? c.examples.filter((e) => (e.text ?? '').trim() || (show.images && e.image))
    : [];
  let out =
    `<div class="w-side">${flagLabel(look, lang.learn.flagSvg, lang.learn.name)}` +
    `<div class="w-row"><div class="word">${esc(word)}</div>${img ? `<img class="pic-s" src="${esc(img)}" />` : ''}</div></div>`;
  if (show.answer) {
    out +=
      `<div class="w-side">${flagLabel(look, lang.known.flagSvg, lang.known.name)}` +
      `<div class="transl">${esc((c.answer ?? '').trim() || '—')}</div>` +
      (meaning
        ? `<div class="meaning"><span class="m-lab">${esc(words.meaning.toUpperCase())}&nbsp;&nbsp;</span>${esc(meaning)}</div>`
        : '') +
      (notes ? noteSlip(notes) : '') +
      '</div>';
  }
  if (ex.length) {
    out +=
      `<div class="w-ex"><div class="lab w-ex-lab"><span>${esc(words.examples(ex.length).toUpperCase())}</span><b></b></div>` +
      ex
        .map((e) => {
          const text = (e.text ?? '').trim();
          const parts = text ? gapParts(text, word, e.gap ?? null) : [];
          return (
            `<div class="w-ex-item">` +
            (text
              ? `<div class="w-ex-t">${parts.map((x) => (x.hidden ? `<span class="hid">${esc(x.text)}</span>` : esc(x.text))).join('')}</div>`
              : '') +
            (show.images && e.image ? `<img class="pic-ex" src="${esc(e.image)}" />` : '') +
            '</div>'
          );
        })
        .join('') +
      '</div>';
  }
  return out;
}

const NOTE_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#B38600" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>';

function noteSlip(text: string): string {
  return `<div class="slip">${NOTE_ICON}<span>${esc(text)}</span></div>`;
}

const CHECK =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const STAR = (fill: string, stroke: string) =>
  `<svg viewBox="0 0 24 24" width="19" height="19" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"><path d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2 6.6 20.1l1-6.1L3.2 9.7l6.1-.9Z"/></svg>`;

function cardHtml(
  look: PdfLook,
  c: PdfCard,
  child: boolean,
  deck: PdfDeck,
  words: PdfWords,
  show: PdfShow,
): string {
  const title = c.kind === 'title';
  const bg = c.learnt
    ? rgba(look.green, look.scheme === 'dark' ? 0.14 : 0.1)
    : title
      ? rgba(deck.color, 0.06)
      : look.surface;
  const top: string[] = [];
  if (child)
    top.push(
      `<span class="child-tag" style="color:${rgba(deck.color, 0.9)}">↳ ${esc(words.subcard)}</span>`,
    );
  if (show.marks) {
    top.push(
      c.learnt
        ? `<span class="mk" style="color:${look.green}">${CHECK}</span>`
        : '<span class="mk emoji">🧐</span>',
    );
    top.push(
      `<span class="mk">${c.fav ? STAR('#FFB800', '#FFB800') : STAR('none', rgba(look.text3, 0.7))}</span>`,
    );
  }
  if (c.learnt)
    top.push(`<span class="learnt" style="color:${look.green}">${esc(words.learnt)}</span>`);
  top.push('<span class="grow"></span>');
  if (c.subCount > 0 && !title)
    top.push(`<span class="nsub">${esc(words.subCount(c.subCount))}</span>`);
  if (show.level && c.level) top.push(levelPill(c.level, words.level(c.level)));

  let body: string;
  if (title) {
    body =
      `<div class="title-box" style="border-left-color:${deck.color}"><div class="title-lab" style="color:${deck.color}">${esc(words.title)}</div>` +
      docHtml(look, c.question, 16.5, 800) +
      `<div class="nsub">${esc(words.subCount(c.subCount))}</div></div>`;
  } else if (c.kind === 'word' && deck.lang) {
    body = wordBody(look, c, deck, words, show);
  } else {
    body =
      sideHtml(look, deck.sides.q, c.question, c.questionImage, true, show) +
      (show.answer ? sideHtml(look, deck.sides.a, c.answer, c.answerImage, false, show) : '') +
      (show.examples ? studyExamples(look, c.examples, words, show) : '');
  }
  const style = child
    ? `background:${bg};padding-left:17px`
    : `background:${bg};border-left:4px solid ${deck.color}`;
  return (
    `<div class="card${child ? ' child' : ''}" style="${style}">` +
    (child ? `<div class="dash" style="border-left-color:${rgba(deck.color, 0.75)}"></div>` : '') +
    `<div class="top">${top.join('')}</div>${body}</div>`
  );
}

// ---------------------------------------------------------------------------------------------------------------

/** The whole page. One row per card (and its sub-cards): a card is never cut between two pages. */
export function deckPdfHtml(deck: PdfDeck, look: PdfLook, words: PdfWords, show: PdfShow): string {
  const tone = { light: shade(deck.color, 14), color: deck.color, dark: shade(deck.color, -18) };
  const notes = show.deckNote ? deck.notes.trim() : '';
  const rows: string[] = [];
  rows.push(
    `<div class="hero" style="background:linear-gradient(135deg,${tone.light},${tone.color} 55%,${tone.dark})">` +
      `<div class="hero-ic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${deck.iconSvg}</svg></div>` +
      `<div class="hero-t"><div class="hero-k">${esc(words.category)}</div><div class="hero-n">${esc(deck.name)}</div></div>` +
      `<div class="hero-c">${esc(words.cards(deck.cards.length))}</div></div>`,
  );
  if (notes) {
    rows.push(
      `<div class="dnote"><div class="dnote-h"><span class="dnote-ic">${NOTE_ICON}</span><span>${esc(words.notesTitle)}</span></div>` +
        `<div class="dnote-t">${esc(notes)}</div></div>`,
    );
  }
  for (const c of deck.cards) {
    rows.push(cardHtml(look, c, false, deck, words, show));
    // each sub-card is a row of its own (whole on its page), under its card with the dashed line
    for (const k of show.subcards ? c.kids : []) {
      rows.push(
        `<div class="kids"><div class="kids-bar" style="border-left-color:${rgba(deck.color, 0.45)}"></div>` +
          cardHtml(look, k, true, deck, words, show) +
          '</div>',
      );
    }
  }
  rows.push(`<div class="foot">${esc(words.footer)}</div>`);

  const css = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: ${look.bg}; color: ${look.text};
  font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif; -webkit-text-size-adjust: 100%; }
table.pages { width: 100%; border-collapse: collapse; background: ${look.bg}; }
table.pages td { padding: 0 26px; vertical-align: top; }
thead td, tfoot td { height: 26px; }
tr.row { break-inside: avoid; page-break-inside: avoid; }
tr.row > td { padding-bottom: 10px; }
.row-in { break-inside: avoid; page-break-inside: avoid; }
.hero { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-radius: 16px; color: #fff; }
.hero-ic { width: 34px; height: 34px; border-radius: 10px; background: rgba(255,255,255,.22); display: flex; align-items: center; justify-content: center; flex: none; }
.hero-t { flex: 1; min-width: 0; }
.hero-k { color: rgba(255,255,255,.78); font-size: 10px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; }
.hero-n { font-size: 16px; font-weight: 800; letter-spacing: -0.2px; }
.hero-c { font-size: 12.5px; font-weight: 800; padding: 5px 11px; border-radius: 99px; background: rgba(255,255,255,.22); white-space: nowrap; }
.dnote { padding: 12px 14px 13px; border-radius: 16px; background: ${look.scheme === 'dark' ? mixOver(look.bg, '#FFD60A', 0.1) : '#FFF8DB'}; border: 0.75px solid rgba(224,168,0,.32); }
.dnote-h { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; color: #B38600; font-size: 12px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; }
.dnote-ic { width: 26px; height: 26px; border-radius: 8px; background: rgba(224,168,0,.2); display: flex; align-items: center; justify-content: center; }
.dnote-t { font-size: 14.5px; line-height: 21px; white-space: pre-wrap; overflow-wrap: anywhere; }
.card { position: relative; border-radius: ${look.radiusCard}px; border: 0.5px solid ${look.hairline}; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;
  ${look.scheme === 'dark' ? '' : 'box-shadow: 0 1px 3px rgba(0,0,0,.08);'} }
.card.child { border-left-width: 0.5px; }
.dash { position: absolute; left: 8px; top: 12px; bottom: 12px; border-left: 3px dashed; }
.kids { position: relative; margin: -2px 0 0 20px; padding-left: 14px; }
.kids-bar { top: -10px !important; }
.kids-bar { position: absolute; left: 0; top: 0; bottom: 0; border-left: 2px dashed; }
.top { display: flex; align-items: center; gap: 8px; min-height: 28px; }
.mk { width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; }
.emoji { font-size: 21px; }
.learnt { font-size: 12px; font-weight: 800; }
.grow { flex: 1; }
.nsub { color: ${look.text3}; font-size: 11.5px; font-weight: 700; }
.child-tag { font-size: 11.5px; font-weight: 800; }
.pill { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px 0 7px; border-radius: 11px; font-size: 10.5px; font-weight: 800; letter-spacing: .6px; text-transform: uppercase; }
.pill i { width: 7px; height: 7px; border-radius: 4px; display: inline-block; }
.side { display: flex; flex-direction: column; gap: 6px; }
.lab { display: flex; align-items: center; gap: 6px; color: ${look.text3}; font-size: 10.5px; font-weight: 800; letter-spacing: 1.1px; text-transform: uppercase; }
.lab b, .lang b { flex: 1; height: 0; border-top: 0.5px solid ${look.hairline}; }
.split { display: flex; align-items: flex-start; gap: 12px; }
.split .side-t { flex: 1; min-width: 0; }
.side-t { overflow-wrap: anywhere; }
img { display: block; }
.pic-s { width: 76px; height: 76px; border-radius: 12px; object-fit: cover; flex: none; }
.pic-l { width: 100%; height: 230px; border-radius: 12px; object-fit: cover; }
.pic-ex { width: 100%; max-height: 220px; border-radius: 12px; object-fit: cover; margin-top: 8px; }
.p { margin: 1px 0; }
.li { display: flex; margin: 1px 0; }
.bullet { width: 20px; flex: none; }
.li-t { flex: 1; }
.fx { font-family: "Times New Roman", Georgia, serif; font-style: italic; }
.fx-block { font-family: "Times New Roman", Georgia, serif; font-style: italic; margin: 4px 0; }
.code { background: ${CODE_BG}; border-radius: 12px; overflow: hidden; margin: 6px 0; padding-bottom: 10px; }
.code-h { background: rgba(255,255,255,.07); font-size: 11.5px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; padding: 7px 14px; margin-bottom: 6px; }
.code-l { color: ${CODE_FG}; font-family: Menlo, monospace; padding: 0 14px; white-space: pre-wrap; }
.code-hl { background: rgba(255,214,10,.16); border-left: 3px solid #FFD60A; padding-left: 11px; }
.ex-lab { color: ${rgba(look.purple, 0.75)}; }
.ex-box { border: 1.5px solid ${rgba(look.purple, 0.45)}; border-radius: 14px; background: ${rgba(look.purple, 0.05)}; padding: 12px 14px; }
.ex-sep { border-top: 0.5px solid ${look.hairline}; margin-top: 10px; padding-top: 10px; }
.w-side { display: flex; flex-direction: column; gap: 6px; }
.lang { display: flex; align-items: center; gap: 7px; min-height: 24px; }
.flag { width: 16px; height: 16px; border-radius: 8px; overflow: hidden; display: inline-block; background: rgba(127,127,127,.25); flex: none; }
.flag svg { width: 16px; height: 16px; display: block; }
.lang-n { color: ${look.text2}; font-size: 12.5px; font-weight: 700; }
.w-row { display: flex; align-items: flex-start; gap: 12px; }
.word { flex: 1; font-size: 21px; font-weight: 800; letter-spacing: -0.3px; }
.transl { font-size: 17px; }
.meaning { margin-top: 4px; padding: 8px 11px; border-radius: 11px; background: ${look.surface2}; color: ${look.text2}; font-size: 14px; line-height: 19px; font-style: italic; }
.m-lab { color: ${look.text3}; font-style: normal; font-size: 10.5px; font-weight: 800; letter-spacing: .9px; }
.slip { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border-radius: 11px; background: rgba(255,214,10,.14); border: 0.75px solid rgba(224,168,0,.28); font-size: 13.5px; line-height: 19px; }
.slip svg { flex: none; margin-top: 2px; }
.w-ex { display: flex; flex-direction: column; gap: 8px; }
.w-ex-lab { color: #AF52DE; font-size: 11.5px; letter-spacing: 1.6px; }
.w-ex-item { padding: 10px 14px; border-radius: 16px; border: 1.5px solid ${rgba('#AF52DE', 0.55)}; background: ${rgba('#AF52DE', look.scheme === 'dark' ? 0.1 : 0.06)}; }
.w-ex-t { font-size: 16.5px; line-height: 23px; }
.hid { color: #FF9F0A; font-weight: 800; }
.title-box { display: flex; flex-direction: column; gap: 5px; padding: 4px 0 4px 12px; border-left: 3px solid; }
.title-lab { opacity: .75; font-size: 10px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; }
.foot { text-align: center; color: ${look.text3}; font-size: 10px; padding-top: 6px; }
`;

  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${esc(deck.name)}</title><style>${css}</style></head><body>` +
    '<table class="pages"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody>' +
    rows.map((r) => `<tr class="row"><td><div class="row-in">${r}</div></td></tr>`).join('') +
    '</tbody></table></body></html>'
  );
}

/** `a` with `w` of `b` over it, solid (#rrggbb only). */
function mixOver(a: string, b: string, w: number): string {
  const p = (h: string) => {
    const m = /^#([0-9a-f]{6})$/i.exec(h);
    if (!m) return null;
    const n = parseInt(m[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const x = p(a);
  const y = p(b);
  if (!x || !y) return a;
  return `#${x
    .map((v, i) =>
      Math.round(v * (1 - w) + y[i]! * w)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
