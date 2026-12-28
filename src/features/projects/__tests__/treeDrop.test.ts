import { levelAt, levelShift, placeAt, samePlace, stack, under, type Spot } from '../treeDrop';

/** a list written as «name level» with marks: + open, . nothing in it, ! still */
const list = (...rows: string[]): Spot[] =>
  rows.map((r, i) => ({
    id: r[0]!,
    level: Number(r[1]),
    open: r.includes('+'),
    leaf: r.includes('.'),
    still: r.includes('!'),
    top: i * 50,
    height: 50,
  }));
/** A (open) with B and C, then D (closed, with something in it), then E */
const TREE = list('A0+', 'B1.', 'C1.', 'D0', 'E0.');

describe('under', () => {
  test('the edges of a row are the places before and after it, the middle is the row', () => {
    expect(under(TREE, 5, null)).toEqual({ gap: 0 });
    expect(under(TREE, 25, null)).toEqual({ on: 0 });
    expect(under(TREE, 45, null)).toEqual({ gap: 1 });
    expect(under(TREE, 60, null)).toEqual({ gap: 1 });
    expect(under(TREE, -30, null)).toEqual({ gap: 0 });
    expect(under(TREE, 900, null)).toEqual({ gap: 5 });
  });
  test('over the room already made nothing changes', () => {
    expect(under(TREE, 75, { at: 3, top: 60, height: 40 })).toEqual({ gap: 3 });
  });
});

describe('levelAt', () => {
  test('sideways one step needs a little less than its width', () => {
    expect([0, 23, 24, 53, 54, -23, -24, -54].map(levelShift)).toEqual([0, 0, 1, 1, 2, 0, -1, -2]);
  });
  test('between two children it is their level, whatever it was before', () => {
    expect(levelAt(TREE, 2, 0, 0)).toBe(1);
    expect(levelAt(TREE, 2, 0, -3)).toBe(1);
  });
  test('after the last child it can stay in the branch or be outside', () => {
    expect(levelAt(TREE, 3, 0, 0)).toBe(0);
    expect(levelAt(TREE, 3, 0, 1)).toBe(1);
    expect(levelAt(TREE, 3, 1, 0)).toBe(1);
    expect(levelAt(TREE, 3, 1, -1)).toBe(0);
  });
  test('inside a row with nothing in it only on purpose; never inside a closed one or a still one', () => {
    expect(levelAt(TREE, 5, 0, 0)).toBe(0);
    expect(levelAt(TREE, 5, 0, 1)).toBe(1);
    expect(levelAt(TREE, 5, 0, 4)).toBe(1);
    expect(levelAt(TREE, 4, 0, 1)).toBe(0);
    expect(levelAt(list('A0.!'), 1, 0, 1)).toBe(0);
  });
  test('at the top there is only the first level', () => {
    expect(levelAt(TREE, 0, 2, 3)).toBe(0);
  });
});

describe('placeAt', () => {
  test('says the father and the brothers next to it', () => {
    expect(placeAt(TREE, 2, 1, 'R')).toEqual({ parent: 'A', before: 'B', after: 'C' });
    expect(placeAt(TREE, 3, 1, 'R')).toEqual({ parent: 'A', before: 'C', after: null });
    expect(placeAt(TREE, 3, 0, 'R')).toEqual({ parent: 'R', before: 'A', after: 'D' });
    expect(placeAt(TREE, 0, 0, 'R')).toEqual({ parent: 'R', before: null, after: 'A' });
    expect(placeAt(TREE, 5, 1, 'R')).toEqual({ parent: 'E', before: null, after: null });
  });
  test('the other chosen ones do not count as brothers: they are coming too', () => {
    const rows = list('A0.', 'B0.!', 'C0.');
    expect(placeAt(rows, 2, 0, 'R')).toEqual({ parent: 'R', before: 'A', after: 'C' });
  });
  test('two places are the same only with the same father and brothers', () => {
    const a = { parent: 'R', before: 'A', after: null };
    expect(samePlace(a, { ...a })).toBe(true);
    expect(samePlace(a, { ...a, parent: 'A' })).toBe(false);
  });
});

test('stack: a little space before every main branch and one with the line after it', () => {
  expect(stack(TREE.map(({ level, height }) => ({ level, height })))).toEqual([
    0, 50, 100, 159, 218,
  ]);
});
