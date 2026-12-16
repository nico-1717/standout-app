import { deckPdfHtml, docHtml, type PdfCard, type PdfLook, type PdfShow } from '../deckPdf';

const look: PdfLook = {
  scheme: 'dark',
  bg: '#000000',
  surface: '#1C1C1E',
  surface2: '#2C2C2E',
  text: '#FFFFFF',
  text2: '#EBEBF5',
  text3: '#8E8E93',
  hairline: 'rgba(255,255,255,.15)',
  hairline2: 'rgba(255,255,255,.3)',
  green: '#30D158',
  purple: '#BF5AF2',
  radiusCard: 22,
  marks: { green: '#30D158' },
};
const words = {
  category: 'Category',
  cards: (n: number) => `${n} cards`,
  notesTitle: 'Deck notes',
  learnt: 'Learned',
  title: 'Title',
  subcard: 'Sub-card',
  subCount: (n: number) => `${n} sub-cards`,
  examples: (n: number) => `Examples (${n})`,
  meaning: 'Meaning',
  level: (l: string) => `L:${l}`,
  footer: 'Exported from Standout',
};
const all: PdfShow = {
  answer: true,
  examples: true,
  subcards: true,
  level: true,
  notes: true,
  images: true,
  marks: true,
  deckNote: true,
};
const card = (over: Partial<PdfCard> = {}): PdfCard => ({
  uuid: 'c1',
  kind: 'word',
  learnt: false,
  fav: true,
  level: 'facile',
  subCount: 0,
  question: 'expect to finish',
  answer: 'prevedo di finire',
  questionImage: null,
  answerImage: null,
  meaning: 'to think it will happen',
  notes: "never 'expect of'",
  examples: [{ uuid: 'e1', text: 'I expect to finish by Friday.', gap: null, image: null }],
  kids: [],
  ...over,
});
const deck = (cards: PdfCard[], lang = true) => ({
  name: 'After <the> verb',
  color: '#FF9500',
  iconSvg: '<path d="M1 1"/>',
  notes: 'Ask these questions in order.',
  lang: lang
    ? {
        learn: { name: 'English', flagSvg: '<svg/>' },
        known: { name: 'Italian', flagSvg: '<svg/>' },
      }
    : null,
  sides: { q: 'Question', a: 'Answer' },
  cards,
});
const rows = (html: string) => html.match(/<tr class="row">/g)?.length ?? 0;

describe('deck PDF page', () => {
  test('a word card as in the deck: flags, word, translation, meaning, notes, examples with the word in evidence', () => {
    const html = deckPdfHtml(deck([card()]), look, words, all);
    expect(html).toContain('After &lt;the&gt; verb');
    expect(html).toContain('1 cards');
    expect(html).toContain('Ask these questions in order.');
    expect(html).toContain('<div class="word">expect to finish</div>');
    expect(html).toContain('prevedo di finire');
    expect(html).toContain('to think it will happen');
    expect(html).toContain("never 'expect of'");
    expect(html).toContain('<span class="hid">expect to finish</span>');
    expect(html).toContain('L:facile');
    // the hero + the deck notes + one card + the footer: every card is a row that is never cut
    expect(rows(html)).toBe(4);
    expect(html).toContain('break-inside: avoid');
  });

  test('what to show: answer, examples, notes, level and the marks can be left out', () => {
    const html = deckPdfHtml(deck([card()]), look, words, {
      ...all,
      answer: false,
      examples: false,
      notes: false,
      level: false,
      marks: false,
    });
    expect(html).not.toContain('prevedo di finire');
    expect(html).not.toContain('class="hid"');
    expect(html).not.toContain('to think it will happen');
    expect(html).not.toContain('L:facile');
    expect(html).not.toContain('🧐');
  });

  test('the deck notes can be left out', () => {
    const html = deckPdfHtml(deck([card()]), look, words, { ...all, deckNote: false });
    expect(html).not.toContain('Ask these questions in order.');
    expect(html).not.toContain('Deck notes');
    // the hero + one card + the footer
    expect(rows(html)).toBe(3);
  });

  test('a study card with its sub-cards: each sub-card a row of its own; sub-cards can be left out', () => {
    const kid = card({
      uuid: 'k1',
      kind: 'study',
      question: 'Sub Q',
      answer: 'Sub A',
      examples: [],
    });
    const parent = card({
      kind: 'study',
      question: 'Main Q',
      answer: 'Main A',
      subCount: 1,
      kids: [kid],
    });
    const withKids = deckPdfHtml(deck([parent], false), look, words, all);
    expect(withKids).toContain('Main Q');
    expect(withKids).toContain('↳ Sub-card');
    expect(withKids).toContain('1 sub-cards');
    expect(rows(withKids)).toBe(5);
    const without = deckPdfHtml(deck([parent], false), look, words, { ...all, subcards: false });
    expect(without).not.toContain('Sub Q');
    expect(rows(without)).toBe(4);
  });

  test('pictures only when asked', () => {
    const c = card({ kind: 'study', questionImage: 'https://x/media/flashcard_images/a.jpg' });
    expect(deckPdfHtml(deck([c], false), look, words, all)).toContain(
      'src="https://x/media/flashcard_images/a.jpg"',
    );
    expect(deckPdfHtml(deck([c], false), look, words, { ...all, images: false })).not.toContain(
      '<img',
    );
  });

  test('rich text: bold and colour marks, lists, code; the text is escaped', () => {
    const raw = JSON.stringify({
      v: 2,
      blocks: [
        { t: 'p', runs: [{ s: 'a <b> ' }, { s: 'green', m: { b: 1, c: 'green' } }] },
        { t: 'li', lvl: 1, runs: [{ s: 'point' }] },
        { t: 'p', code: 'js', runs: [{ s: 'const x = 1;' }] },
      ],
    });
    const html = docHtml(look, raw, 16, 500);
    expect(html).toContain('a &lt;b&gt; ');
    expect(html).toContain('font-weight:700;color:#30D158');
    expect(html).toContain('class="bullet"');
    expect(html).toContain('class="code"');
  });
});
