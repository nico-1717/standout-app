import type { Goal, PlanNode } from '../engine';
import { minutesOn, parseWeek, toDoOn, toParts, weekOf } from '../repeat';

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
  week: null,
  until: null,
  skip: null,
  ...x,
});
const node = (id: string, parent: string | null = null, status = 'active'): PlanNode => ({
  id,
  parent,
  status,
  kids: [],
  due: null,
  target: null,
});
/** a Sunday */
const DAY = '2026-12-27';
const run = (
  nodes: PlanNode[],
  goals: Record<string, Goal>,
  x: {
    painted?: Record<string, string[]>;
    seconds?: Record<string, number>;
    blocks?: Record<string, number>;
  } = {},
) =>
  toDoOn(
    nodes,
    new Map(Object.entries(goals)),
    new Map(Object.entries(x.painted ?? {}).map(([k, v]) => [k, new Set(v)])),
    new Map(Object.entries(x.blocks ?? {})),
    new Map(Object.entries(x.seconds ?? {})),
    DAY,
  );
const left = (l: ReturnType<typeof run>) => l.map((r) => [r.project, r.left]);

test('a week is seven minutes, Monday first', () => {
  expect(parseWeek('25,25,25,25,25,50,0')).toEqual([25, 25, 25, 25, 25, 50, 0]);
  for (const bad of [null, '', '25', '0,0,0,0,0,0,0', 'a,b,c,d,e,f,g', '-5,1,1,1,1,1,1'])
    expect(parseWeek(bad)).toBeNull();
  expect(weekOf(goal())).toEqual(Array(7).fill(20));
  expect(weekOf(goal({ active: false }))).toBeNull();
  expect(weekOf(goal({ kind: 'exam' }))).toBeNull();
});

test('each day has its minutes, until a day, and not on the day skipped', () => {
  const g = goal({ week: [50, 0, 0, 0, 0, 0, 30], until: '2027-01-03', skip: '2026-12-28' });
  expect(minutesOn(g, DAY)).toBe(30);
  expect(minutesOn(g, '2026-12-28')).toBe(0);
  expect(minutesOn(g, '2026-12-29')).toBe(0);
  expect(minutesOn(g, '2027-01-03')).toBe(30);
  expect(minutesOn(g, '2027-01-04')).toBe(0);
});

test('only what repeats, what matters most first, and what is done at the end', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => node(id));
  const l = run(
    nodes,
    {
      a: goal({ priority: 'nice' }),
      b: goal(),
      c: goal({ priority: 'must', minutes: 5 }),
      d: goal({ kind: 'exam' }),
      e: goal({ active: false }),
      f: goal({ priority: 'must' }),
    },
    { seconds: { f: 30 * 60 } },
  );
  expect(left(l)).toEqual([
    ['c', 5],
    ['b', 20],
    ['a', 20],
    ['f', 0],
  ]);
  expect(l[3]).toMatchObject({ goal: 20, done: 20 });
});

test('an exam with its hours can repeat too, and a block of the calendar is only for today', () => {
  const l = run(
    ['a', 'b'].map((id) => node(id)),
    { a: goal({ kind: 'exam', minutes: 2700, week: [0, 0, 0, 0, 0, 0, 40] }) },
    { blocks: { b: 60, a: 25 } },
  );
  expect(l).toEqual([
    { project: 'a', goal: 40, done: 0, left: 40, week: [0, 0, 0, 0, 0, 0, 40] },
    { project: 'b', goal: 60, done: 0, left: 60, week: null },
  ]);
  // «not today»: the block the plan had put for it goes too
  expect(
    run([node('a')], { a: goal({ skip: DAY, week: Array(7).fill(25) }) }, { blocks: { a: 25 } }),
  ).toEqual([]);
});

test('the minutes of the sub-projects count, and nine tenths are enough', () => {
  const two = [node('p'), node('a', 'p')];
  expect(run(two, { p: goal() }, { seconds: { a: 8 * 60 } })).toMatchObject([
    { project: 'p', done: 8, left: 12 },
  ]);
  expect(run(two, { p: goal() }, { seconds: { a: 18 * 60 } })).toMatchObject([{ left: 0 }]);
});

test('dates, also of the parent; the highlighted days stop only the goals of before', () => {
  const two = [node('p'), node('a', 'p')];
  expect(run(two, { a: goal({ start: '2026-12-28' }) })).toEqual([]);
  expect(run(two, { a: goal({ start: DAY, deadline: DAY }) })).toHaveLength(1);
  expect(run(two, { a: goal(), p: goal({ minutes: 0, deadline: '2026-12-26' }) })).toEqual([]);
  expect(run(two, { a: goal() }, { painted: { p: ['2026-12-29'] } })).toEqual([]);
  expect(run(two, { a: goal() }, { painted: { p: [DAY] } })).toHaveLength(1);
  expect(
    run(two, { a: goal({ week: Array(7).fill(20) }) }, { painted: { p: ['2026-12-29'] } }),
  ).toHaveLength(1);
});

test('a finished project, or a parent switched off or finished, is not there', () => {
  expect(run([node('a', null, 'completed')], { a: goal() })).toEqual([]);
  expect(run([node('p', null, 'completed'), node('a', 'p')], { a: goal() })).toEqual([]);
  expect(
    run([node('p'), node('a', 'p')], { a: goal(), p: goal({ kind: 'plain', active: false }) }),
  ).toEqual([]);
});

test('the hours of a project go to its parts highlighted on that day', () => {
  const nodes = [node('polimi'), node('anno', 'polimi'), node('pes', 'anno'), node('api', 'anno')];
  const goals = new Map([['polimi', goal({ kind: 'plain', minutes: 600 })]]);
  const all = (lit: string[], shares = {}) =>
    Object.fromEntries(
      toParts(
        new Map([['polimi', 160]]),
        nodes,
        goals,
        new Map(lit.map((id) => [id, new Set([DAY])])),
        shares,
        DAY,
      ),
    );
  expect(all(['polimi'])).toEqual({ polimi: 160 });
  expect(all(['polimi', 'anno', 'pes'])).toEqual({ pes: 160 });
  expect(all(['polimi', 'anno', 'pes', 'api'])).toEqual({ pes: 80, api: 80 });
  const some = { pes: { [DAY]: 750 }, api: { [DAY]: 125 } };
  expect(all(['polimi', 'anno', 'pes', 'api'], some)).toEqual({ pes: 120, api: 20 });
  // chosen for others: in equal parts again
  expect(all(['polimi', 'anno', 'pes'], some)).toEqual({ pes: 160 });
});
