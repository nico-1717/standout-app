import type { Project } from '@/features/projects/logic';

import { dragSpan } from '../DayLine';
import {
  applyFilters,
  byMonth,
  byProject,
  byWeek,
  clock,
  countFilters,
  lengthShort,
  lengthText,
  minus5,
  NO_FILTERS,
  overlapping,
  period,
  plus5,
  projectTree,
  search,
  slices,
  toCheck,
  withEnd,
  withoutPart,
} from '../historyLogic';
import { makeWords } from '../historyText';
import type { Session } from '../logic';

const project = (uuid: string, name: string, parent: string | null = null) =>
  ({ uuid, name, parent_uuid: parent, color: '#FF9500', sort_key: uuid }) as Project;
const projects = [
  project('po', 'Polimi'),
  project('ph', 'Physics', 'po'),
  project('ex', 'Exercises', 'ph'),
  project('en', 'English'),
];
const map = new Map(projects.map((p) => [p.uuid, p]));
const TODAY = '2026-12-27'; // a Sunday

let n = 0;
const s = (
  day: string,
  from: string,
  minutes: number,
  p: string | null,
  rest: Partial<Session> = {},
): Session => {
  n += 1;
  const end = clock(+from.slice(0, 2) * 60 + +from.slice(3) + minutes);
  return {
    uuid: `s${n}`,
    mode: 0,
    start_time: `${day} ${from}:00`,
    end_time: `${day} ${end}:00`,
    status: 'archiviato',
    resume_time: null,
    duration_seconds: minutes * 60,
    planned_duration_min: minutes,
    project_uuid: p,
    is_manual: 0,
    ...rest,
  };
};

test('periods: weeks start on Monday, a custom one can be one day', () => {
  expect(period({ ...NO_FILTERS, when: 'week' }, TODAY)).toEqual(['2026-12-21', TODAY]);
  expect(period({ ...NO_FILTERS, when: 'month' }, TODAY)).toEqual(['2026-12-01', '2026-12-31']);
  expect(period({ ...NO_FILTERS, when: 'custom', from: TODAY }, TODAY)).toEqual([TODAY, TODAY]);
  expect(period({ ...NO_FILTERS, when: 'custom' }, TODAY)).toBeNull();
  expect(countFilters({ ...NO_FILTERS, when: 'week', project: 'none' })).toBe(2);
});

test('filters: a project takes its sub-projects; length; how it was measured', () => {
  const list = [
    s(TODAY, '08:00', 50, 'ex'),
    s(TODAY, '09:00', 25, 'en', { is_manual: 1 }),
    s('2026-12-26', '17:00', 71, 'ph', { mode: 1 }),
    s('2026-12-20', '17:00', 60, null),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>) =>
    applyFilters(list, { ...NO_FILTERS, ...f }, null, projects, TODAY).map((x) => list.indexOf(x));
  expect(ids({ project: 'po' })).toEqual([0, 2]);
  expect(ids({ project: 'none' })).toEqual([3]);
  expect(ids({ length: 'u30' })).toEqual([1]);
  expect(ids({ length: 'mid' })).toEqual([0, 3]);
  expect(ids({ length: 'o60' })).toEqual([2]);
  expect(ids({ how: 'hand' })).toEqual([1]);
  expect(ids({ how: 'stopwatch' })).toEqual([2]);
  expect(ids({ how: 'timer' })).toEqual([0, 3]);
  expect(ids({ when: 'week', project: 'ph' })).toEqual([0, 2]);
});

describe('the search understands sentences', () => {
  const at = (text: string) => search(text, map, TODAY);
  const days = (text: string) => {
    const d = at(text)?.date;
    return d ? [d.from, d.to] : null;
  };
  test('days, in English and in Italian', () => {
    expect(days('today')).toEqual([TODAY, TODAY]);
    expect(days('ieri')).toEqual(['2026-12-26', '2026-12-26']);
    expect(days('last week')).toEqual(['2026-12-14', '2026-12-20']);
    expect(days('mese scorso')).toEqual(['2026-11-01', '2026-11-30']);
    expect(days('last 3 days')).toEqual(['2026-12-25', TODAY]);
    expect(days('26 dec')).toEqual(['2026-12-26', '2026-12-26']);
    expect(days('dec 24')).toEqual(['2026-12-24', '2026-12-24']);
    expect(days('24/12')).toEqual(['2026-12-24', '2026-12-24']);
    expect(days('31 dicembre')).toEqual(['2025-12-31', '2025-12-31']);
    expect(days('november')).toEqual(['2026-11-01', '2026-11-30']);
    expect(days('friday')).toEqual(['2026-12-25', '2026-12-25']);
    expect(days('31 april')).not.toEqual(['2026-04-31', '2026-04-31']);
  });
  test('a project, with everything inside it', () => {
    const q = at('physics this week')!;
    expect(q.project).toMatchObject({ id: 'ph', words: 'physics' });
    expect([...q.project!.ids!]).toEqual(['ph', 'ex']);
    expect(withoutPart(q, 'date')).toBe('physics');
    expect(withoutPart(q, 'project')).toBe('this week');
    expect(at('polimi exer')!.project!.id).toBe('ex');
    expect(at('no project last week')!.project).toMatchObject({ ids: null });
    expect(at('zzz')!.project!.ids!.size).toBe(0);
    expect(at('   ')).toBeNull();
  });
  test('lengths', () => {
    expect(at('over 1h physics')).toMatchObject({ length: { min: 60 }, project: { id: 'ph' } });
    expect(at('meno di 25 min')!.length).toMatchObject({ min: 0, max: 25 });
    expect(at('oltre 1h 30m')!.length!.min).toBe(90);
  });
});

test('weeks, slices of a day and projects', () => {
  const list = [
    s(TODAY, '08:00', 50, 'ex'),
    s(TODAY, '07:00', 25, 'en'),
    s('2026-12-21', '08:00', 25, 'ph'),
    s('2026-12-20', '08:00', 25, 'gone'),
  ];
  expect(byWeek(list).map((w) => [w.monday, w.secs / 60, w.days.length])).toEqual([
    ['2026-12-21', 100, 2],
    ['2026-12-14', 25, 1],
  ]);
  expect(slices(list.slice(0, 2)).map((x) => x.project)).toEqual(['ex', 'en']);
  // Polimi › Physics › Exercises counts in Physics; a project that is no longer there is «no project», last
  expect(byProject(list, map).map((g) => [g.project, g.secs / 60])).toEqual([
    ['ph', 75],
    ['en', 25],
    [null, 25],
  ]);
});

test('to check: the last seven days, with the nearest project proposed', () => {
  const list = [
    s(TODAY, '10:00', 50, null),
    s(TODAY, '08:00', 50, 'ex'),
    s('2026-12-26', '08:00', 50, 'en', { is_manual: 2 }),
    s('2026-12-20', '08:00', 50, null),
  ];
  expect(toCheck(list, TODAY).map((x) => [list.indexOf(x.s), x.kind, x.guess])).toEqual([
    [0, 'noproject', 'ex'],
    [2, 'stopped', null],
  ]);
  // nothing before: the first one after
  expect(toCheck([list[1]!, s(TODAY, '07:00', 5, null)], TODAY)[0]!.guess).toBe('ex');
});

test('the hours move like in a calendar', () => {
  const d = { start: 14 * 60, length: 50 };
  expect(withEnd(d, 15 * 60 + 20)).toEqual({ start: 840, length: 80 });
  // an end before the start moves the whole session
  expect(withEnd(d, 13 * 60)).toEqual({ start: 730, length: 50 });
  expect(withEnd(d, 14 * 60)).toBe(d);
  expect(withEnd({ start: 23 * 60 + 30, length: 25 }, 20)).toEqual({ start: 1410, length: 50 });
  expect([3, 5, 25, 1].map(minus5)).toEqual([1, 1, 20, 1]);
  expect([1, 25, 1438].map(plus5)).toEqual([5, 30, 1439]);
  expect([0, 1500, 7200, 4500].map(lengthText)).toEqual(['0m', '25m', '2h 0m', '1h 15m']);
  expect(lengthShort(7200)).toBe('2h');
  expect(clock(1450)).toBe('00:10');
});

test('dragging: five minutes at a time, inside the day', () => {
  const from = { start: 600, length: 50 };
  expect(dragSpan(from, 'move', -58)).toEqual({ start: 540, length: 50 });
  expect(dragSpan(from, 'move', -900)).toEqual({ start: 0, length: 50 });
  expect(dragSpan(from, 'move', 2000)).toEqual({ start: 1390, length: 50 });
  expect(dragSpan(from, 'top', 12)).toEqual({ start: 610, length: 40 });
  expect(dragSpan(from, 'top', 300)).toEqual({ start: 645, length: 5 });
  expect(dragSpan(from, 'bottom', -300)).toEqual({ start: 600, length: 5 });
  expect(dragSpan(from, 'bottom', 21)).toEqual({ start: 600, length: 70 });
});

test('overlapping: the same day only, never itself', () => {
  const a = s(TODAY, '10:00', 50, 'en');
  expect(overlapping([a], TODAY, 640, 25)).toBe(a);
  expect(overlapping([a], TODAY, 650, 25)).toBeNull();
  expect(overlapping([a], '2026-12-26', 640, 25)).toBeNull();
  expect(overlapping([a], TODAY, 640, 25, a.uuid)).toBeNull();
});

test('the projects as a tree: every level has the time of what is inside it', () => {
  const list = [
    s(TODAY, '08:00', 50, 'ex'),
    s(TODAY, '07:00', 25, 'en'),
    s('2026-12-21', '08:00', 25, 'ph'),
    s('2026-12-20', '08:00', 90, 'gone'),
  ];
  type Short = [string | null, number, number, Short[]];
  const short = (nodes: ReturnType<typeof projectTree>): Short[] =>
    nodes.map((x) => [x.project, x.secs / 60, x.rows.length, short(x.children)]);
  expect(short(projectTree(list, map))).toEqual([
    ['po', 75, 0, [['ph', 75, 1, [['ex', 50, 1, []]]]]],
    ['en', 25, 1, []],
    [null, 90, 1, []],
  ]);
  // opened from Physics: Polimi is not repeated above it
  expect(short(projectTree(list.slice(0, 1), map, 'ph'))).toEqual([
    ['ph', 50, 0, [['ex', 50, 1, []]]],
  ]);
});

test('the weeks stand under the month with more study, with seven little bars', () => {
  const across = [s('2026-12-02', '08:00', 60, 'en'), s('2026-11-30', '08:00', 25, 'en')];
  expect(byWeek(across)[0]).toMatchObject({
    monday: '2026-11-30',
    month: '2026-12-01',
    bars: [1500, 0, 3600, 0, 0, 0, 0],
  });
  // the total of a month is only what was done in it
  expect([...byMonth(across)]).toEqual([
    ['2026-12-01', 3600],
    ['2026-11-01', 1500],
  ]);
  const x = makeWords(((k: string) => k) as never, 'en', TODAY, projects);
  expect(x.weekDays('2026-12-21', '2026-12-01')).toBe('21 – 27');
  expect(x.weekDays('2026-11-30', '2026-12-01')).toBe('30 Nov – 6');
  expect(x.weekDays('2026-11-30', '2026-11-01')).toBe('30 – 6 Dec');
  expect([x.monthName('2026-12-01'), x.monthName('2025-12-01')]).toEqual([
    'December',
    'December 2025',
  ]);
});
