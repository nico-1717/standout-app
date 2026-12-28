import { reorderPlan, shiftFor, ownerAt, type PlanInput, type RowBox } from '../dragLogic';

// A (0-60), B (60-120) with a child B1 (120-180), C (180-240): all top level except B1
const boxes: RowBox[] = [
  { id: 'A', parent: null, top: 0, height: 60 },
  { id: 'B', parent: null, top: 60, height: 60 },
  { id: 'B1', parent: 'B', top: 120, height: 60 },
  { id: 'C', parent: null, top: 180, height: 60 },
];
const base = (over: Partial<PlanInput>): PlanInput => ({
  boxes,
  drag: 'A',
  parent: null,
  y: 0,
  canReorder: true,
  ...over,
});

describe('reorderPlan', () => {
  test('before the first brother whose middle is under the finger, or after them all', () => {
    expect(reorderPlan(base({ y: 62 }))).toEqual({ kind: 'slot', index: 0 });
    expect(reorderPlan(base({ y: 150 }))).toEqual({ kind: 'slot', index: 1 });
    expect(reorderPlan(base({ y: 238 }))).toEqual({ kind: 'slot', index: 2 });
  });
  test('with a sorted (not manual) order nothing is reordered', () => {
    expect(reorderPlan(base({ y: 238, canReorder: false }))).toEqual({ kind: 'none' });
  });
});

describe('shiftFor', () => {
  const blocks = [
    { id: 'A', top: 0, height: 60 },
    { id: 'B', top: 60, height: 120 },
    { id: 'C', top: 180, height: 60 },
  ];
  test('moving A after C slides B and C up by the height of A', () => {
    const m = shiftFor({ blocks, drag: 'A', index: 2 });
    expect(m.get('B')).toBe(-60);
    expect(m.get('C')).toBe(-60);
  });
  test('moving C to the top slides A and B down by the height of C', () => {
    const m = shiftFor({ blocks, drag: 'C', index: 0 });
    expect(m.get('A')).toBe(60);
    expect(m.get('B')).toBe(60);
  });
  test('staying in place moves nobody', () => {
    const m = shiftFor({ blocks, drag: 'B', index: 1 });
    expect([...m.values()].every((v) => v === 0)).toBe(true);
  });
});

test('ownerAt finds the sibling a deep row belongs to', () => {
  const parentOf = new Map<string, string | null>([
    ['A', null],
    ['B', null],
    ['B1', 'B'],
    ['B2', 'B1'],
  ]);
  expect(ownerAt('B2', parentOf, null)).toBe('B');
  expect(ownerAt('B', parentOf, null)).toBe('B');
  expect(ownerAt('B2', parentOf, 'B')).toBe('B1');
  expect(ownerAt('A', parentOf, 'B')).toBeNull();
});
