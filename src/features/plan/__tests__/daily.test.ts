import { dailyTasks } from '../daily';
import type { Goal, PlanNode } from '../engine';

const goal = (x: Partial<Goal> = {}): Goal => ({
  active: true,
  minutes: 20,
  locked: false,
  kind: 'daily',
  priority: 'should',
  start: null,
  deadline: null,
  since: null,
  items: null,
  unitMinutes: null,
  ...x,
});
const node = (id: string, parent: string | null = null, status = 'active'): PlanNode => ({
  id,
  parent,
  status,
  kids: [],
});
const DAY = '2026-12-27';
const run = (
  nodes: PlanNode[],
  goals: Record<string, Goal>,
  x: { painted?: Record<string, string[]>; seconds?: Record<string, number> } = {},
) =>
  dailyTasks(
    nodes,
    new Map(Object.entries(goals)),
    new Map(Object.entries(x.painted ?? {}).map(([k, v]) => [k, new Set(v)])),
    new Map(Object.entries(x.seconds ?? {})),
    DAY,
  );

test('only the daily goals, what matters most first', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => node(id));
  expect(
    run(nodes, {
      a: goal({ priority: 'nice' }),
      b: goal(),
      c: goal({ priority: 'must', minutes: 5 }),
      d: goal({ kind: 'exam' }),
      e: goal({ active: false }),
    }),
  ).toEqual([
    { project: 'c', minutes: 5 },
    { project: 'b', minutes: 20 },
    { project: 'a', minutes: 20 },
  ]);
});

test('the minutes already done today are taken off, and nine tenths are enough', () => {
  const one = [node('a')];
  expect(run(one, { a: goal() }, { seconds: { a: 8 * 60 } })).toEqual([
    { project: 'a', minutes: 12 },
  ]);
  expect(run(one, { a: goal() }, { seconds: { a: 18 * 60 } })).toEqual([]);
});

test('dates, also of the parent, and highlighted days', () => {
  const two = [node('p'), node('a', 'p')];
  expect(run(two, { a: goal({ start: '2026-12-28' }) })).toEqual([]);
  expect(run(two, { a: goal({ start: DAY, deadline: DAY }) })).toHaveLength(1);
  expect(run(two, { a: goal(), p: goal({ minutes: 0, deadline: '2026-12-26' }) })).toEqual([]);
  expect(run(two, { a: goal() }, { painted: { p: ['2026-12-29'] } })).toEqual([]);
  expect(run(two, { a: goal() }, { painted: { p: [DAY] } })).toHaveLength(1);
});

test('a finished project, or a parent switched off or finished, is not proposed', () => {
  expect(run([node('a', null, 'completed')], { a: goal() })).toEqual([]);
  expect(run([node('p', null, 'completed'), node('a', 'p')], { a: goal() })).toEqual([]);
  expect(
    run([node('p'), node('a', 'p')], { a: goal(), p: goal({ kind: 'plain', active: false }) }),
  ).toEqual([]);
});
