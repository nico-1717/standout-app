import type { PdfCard, PdfShow } from '../deckPdf';
import { deckText, docLines } from '../deckText';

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
  notes: 'Notes',
  favourite: 'Favourite',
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
  learnt: true,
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
  name: 'After the verb',
  color: '#FF9500',
  iconSvg: '',
  notes: 'Ask these questions in order.',
  lang: lang
    ? { learn: { name: 'English', flagSvg: '' }, known: { name: 'Italian', flagSvg: '' } }
    : null,
  sides: { q: 'Question', a: 'Answer' },
  cards,
});

describe('deck as a text file', () => {
  test('a word card with all its information', () => {
    const txt = deckText(deck([card()]), words, all);
    expect(txt).toBe(
      [
        'After the verb',
        'Category · 1 cards',
        'English → Italian',
        'Exported from Standout',
        '',
        'DECK NOTES',
        'Ask these questions in order.',
        '',
        '────────────────────────────────',
        '',
        '1. expect to finish',
        '   Italian: prevedo di finire',
        '   Meaning: to think it will happen',
        "   Notes: never 'expect of'",
        '   L:facile · ✓ Learned · ★ Favourite',
        '   Examples (1):',
        '     - I expect to finish by Friday.',
        '',
      ].join('\n'),
    );
  });

  test('the choices leave things out, like in the PDF', () => {
    const txt = deckText(deck([card()]), words, {
      ...all,
      deckNote: false,
      notes: false,
      level: false,
      marks: false,
      examples: false,
    });
    expect(txt).not.toContain('Ask these questions');
    expect(txt).not.toContain('Meaning');
    expect(txt).not.toContain('L:facile');
    expect(txt).not.toContain('Favourite');
    expect(txt).not.toContain('Friday');
    expect(txt).toContain('Italian: prevedo di finire');
    expect(deckText(deck([card()]), words, { ...all, answer: false })).not.toContain('prevedo');
  });

  test('a study card: rich text as lines, sub-cards numbered under their card', () => {
    const rich = JSON.stringify({
      v: 2,
      blocks: [
        { t: 'p', runs: [{ s: 'Two kinds:' }] },
        { t: 'li', lvl: 1, runs: [{ s: 'acids' }] },
        { t: 'li', lvl: 2, runs: [{ s: 'strong' }] },
      ],
    });
    const kid = card({
      uuid: 'k1',
      kind: 'study',
      question: 'Sub Q',
      answer: 'Sub A',
      examples: [],
      fav: false,
      learnt: false,
      level: 'difficile',
    });
    const parent = card({
      kind: 'study',
      question: 'Main Q',
      answer: rich,
      subCount: 1,
      kids: [kid],
      examples: [],
      fav: false,
      learnt: false,
    });
    const txt = deckText(deck([parent], false), words, all);
    expect(txt).toContain(
      [
        '1. Main Q',
        '   Answer:',
        '     Two kinds:',
        '     • acids',
        '       ◦ strong',
        '   L:facile',
        '   1.1. Sub Q',
        '        Answer: Sub A',
        '        L:difficile',
      ].join('\n'),
    );
    expect(txt).not.toContain('→');
    expect(deckText(deck([parent], false), words, { ...all, subcards: false })).not.toContain(
      'Sub Q',
    );
  });

  test('plain lines from rich text: checklists and empty edges', () => {
    const doc = JSON.stringify({
      v: 2,
      blocks: [
        { t: 'p', runs: [] },
        { t: 'li', lvl: 1, ck: 1, runs: [{ s: 'done' }] },
        { t: 'li', lvl: 1, ck: 0, runs: [{ s: 'to do' }] },
        { t: 'p', runs: [] },
      ],
    });
    expect(docLines(doc)).toEqual(['☑ done', '☐ to do']);
    expect(docLines('plain')).toEqual(['plain']);
    expect(docLines(null)).toEqual([]);
  });
});
