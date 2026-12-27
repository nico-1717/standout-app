const sources: Record<string, string> = {};
const names = new Set<string>();
const proxy = new Proxy(
  {},
  {
    has: (_o, k: string) =>
      typeof k === 'string' && !(k in globalThis) && k !== 'props' && k !== 'environment',
    get: (_o, k: string) => {
      if (typeof k !== 'string') return undefined;
      if (k === '_jsx' || k === '_jsxs') return (t: (p: unknown) => unknown, p: unknown) => t(p);
      if (k === '_Fragment') return (p: unknown) => ({ t: 'Fragment', p });
      names.add(k);
      if (/^[A-Z]/.test(k)) return (p: unknown) => ({ t: k, p });
      if (k === 'shapes')
        return { capsule: () => ({}), circle: () => ({}), roundedRectangle: () => ({}) };
      return (...a: unknown[]) => ({ n: k, a });
    },
  },
);
const captured = new Proxy({} as Record<string, (p: unknown, e: unknown) => unknown>, {
  get: (_o, name: string) =>
    new Function('G', 'with (G) { return (' + sources[name] + '); }')(proxy),
});
jest.mock('expo-widgets', () => ({
  createWidget: (name: string, fn: string) => {
    sources[name] = fn;
    return { updateSnapshot: jest.fn(), getTimeline: jest.fn(async () => []) };
  },
  createLiveActivity: (name: string, fn: string) => {
    sources[name] = fn;
    return { start: jest.fn(), getInstances: () => [] };
  },
}));
jest.mock('@expo/ui/swift-ui', () => {
  const el = (t: string) => (p: unknown) => ({ t, p });
  return new Proxy({}, { get: (_o, k: string) => el(k) });
});
jest.mock('@expo/ui/swift-ui/modifiers', () => {
  const m =
    (n: string) =>
    (...a: unknown[]) => ({ n, a });
  return new Proxy(
    { shapes: { capsule: () => ({}), roundedRectangle: () => ({}) } },
    { get: (o: Record<string, unknown>, k: string) => o[k] ?? m(k) },
  );
});

// eslint-disable-next-line import/first -- the mocks above must exist before the widgets load
import '../widgets';

const FAMILIES = [
  'systemSmall',
  'systemMedium',
  'systemLarge',
  'accessoryCircular',
  'accessoryRectangular',
  'accessoryInline',
];
const run = (name: string, props: unknown) => {
  for (const f of FAMILIES)
    for (const c of ['light', 'dark'])
      expect(
        () =>
          ((globalThis as { __x?: number }).__x = JSON.stringify(
            captured[name]!(props, { colorScheme: c, widgetFamily: f }),
          ).length),
      ).not.toThrow();
};
const act = (name: string, props: object) => {
  // find every Button onPress by walking the tree
  const out: unknown[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as { t?: string; p?: { onPress?: () => unknown; children?: unknown } };
    if (o.t === 'Button' && o.p?.onPress) out.push(o.p.onPress());
    const ch = o.p?.children;
    (Array.isArray(ch) ? ch : [ch]).forEach(walk);
  };
  walk(captured[name]!(props, { colorScheme: 'light', widgetFamily: 'systemLarge' }));
  return out;
};

it('draws every layout without crashing', () => {
  const line = (t: string) => [
    {
      pre: '• ',
      runs: [
        { t, b: 1 },
        { t: ' x²', x: 1, i: 1, u: 1, c: '#f00' },
      ],
    },
  ];
  const cards = [
    { id: 'c1', deck: 'd1', q: line('Q1'), a: line('A1') },
    { id: 'c2', deck: 'd1', q: line('Q2'), a: line('A2') },
    { id: 'c3', deck: 'd2', q: line('Q3'), a: [] },
  ];
  const fc = {
    decks: [
      { id: 'd1', name: 'History', color: '#f00' },
      { id: 'd2', name: 'Maths', color: '#00f' },
    ],
    deckId: 'd1',
    cards,
    index: 0,
    showAnswer: false,
  };
  run('Flashcards', fc);
  run('Flashcards', { ...fc, showAnswer: true });
  run('Flashcards', { ...fc, deckId: 'd2', showAnswer: true });
  run('Flashcards', { decks: [], deckId: '', cards: [], index: 0, showAnswer: false });
  const projects = {
    planned: true,
    groups: [
      {
        id: 'p',
        name: 'Alpha',
        color: '#0f0',
        minutes: 90,
        doneMinutes: 30,
        subs: [
          { id: 's1', name: 'One', done: false },
          { id: 's2', name: 'Two', done: true },
        ],
      },
      { id: 'q', name: 'Beta', color: '#00f', minutes: 0, doneMinutes: 0, subs: [] },
    ],
    pending: [],
  };
  run('Projects', projects);
  run('Projects', { planned: false, groups: [], pending: [] });
  const pills = {
    takenCount: 1,
    totalCount: 2,
    rows: [
      { id: 'a', name: 'Vitamin D', time: '08:00', status: 'pending', late: true },
      { id: 'b', name: 'Iron', time: '20:00', status: 'pending', late: false },
      { id: 'c', name: 'Zinc', time: '07:00', status: 'taken', late: false },
      { id: 'd', name: 'B12', time: '07:00', status: 'skipped', late: false },
    ],
    pending: [],
  };
  run('PillsToday', pills);
  run('PillsToday', { takenCount: 0, totalCount: 0, rows: [], pending: [] });
  const habits = {
    total: 3,
    done: 1,
    rows: [
      { id: 'h1', name: 'Water', icon: '💧', color: '#0af', state: 2 },
      { id: 'h2', name: 'Read', icon: '📖', color: '#fa0', state: 0 },
      { id: 'h3', name: 'Run', icon: '', color: '#f0a', state: 1 },
    ],
    week: [],
    weekLabels: [],
    todayIndex: 0,
    pending: [],
  };
  run('HabitsList', habits);
  const focus = {
    todaySeconds: 3600,
    days: Array.from({ length: 7 }, (_, i) => ({ label: 'M', seconds: i * 600, today: i === 6 })),
    running: false,
    projects: [{ id: 'p1', name: 'Thesis', color: '#f0f' }],
  };
  run('PomodoroStart', focus);
  run('PomodoroStart', { ...focus, projects: [] });
  run('QuickNote', { body: 'hello' });
  run('QuickNote', { body: '' });
  run('HabitsRing', {
    total: 3,
    done: 1,
    rows: [],
    week: [],
    weekLabels: [],
    todayIndex: 0,
    pending: [],
  });
  run('TodoList', {
    dueCount: 1,
    openCount: 2,
    rows: [
      { id: 't', title: 'x', time: '10:00', late: true, done: false },
      { id: 'u', title: 'y', time: '', late: false, done: true },
    ],
    pending: [],
  });
  run('TodoList', { dueCount: 0, openCount: 0, rows: [], pending: [] });
  run('CalendarNext', {
    today: '2026-12-01',
    year: 2026,
    month: 12,
    monthLabel: 'December',
    weekdayLabels: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    weeks: [],
    next: [
      {
        id: 'e',
        title: 'Dentist',
        date: '2026-12-02',
        start: '10:00',
        end: '11:00',
        color: '#f00',
      },
    ],
  });
  run('CalendarNext', {
    today: '',
    year: 2026,
    month: 1,
    monthLabel: '',
    weekdayLabels: [],
    weeks: [],
    next: [],
  });
  run('FocusWeek', {
    todaySeconds: 3600,
    days: Array.from({ length: 7 }, (_, i) => ({ label: 'M', seconds: i * 600, today: i === 6 })),
    running: false,
    projects: [],
  });
  // taps return only changes to the stored data
  const taps = act('Flashcards', fc);
  expect(taps).toContainEqual({ deckId: 'd1', index: 0, showAnswer: false });
  expect(taps).toContainEqual({ deckId: 'd2', index: 0, showAnswer: false });
  expect(taps).toContainEqual({ showAnswer: true });
  expect(taps).toContainEqual({ index: 1, showAnswer: false });
  expect(act('Flashcards', { ...fc, index: 1 })).toContainEqual({ index: 0, showAnswer: false });

  // to do: a tap crosses the task out and keeps it; a second tap brings it back
  const todo = {
    dueCount: 1,
    openCount: 1,
    rows: [
      { id: 't', title: 'x', time: '10:00', late: true, done: false },
      { id: 'u', title: 'y', time: '', late: false, done: true },
    ],
    pending: [],
  };
  const [tick, untick] = act('TodoList', todo) as {
    rows: { done: boolean }[];
    openCount: number;
    pending: unknown[];
  }[];
  expect(tick!.rows.map((r) => r.done)).toEqual([true, true]);
  expect(tick!.openCount).toBe(0);
  expect(tick!.pending).toEqual([{ id: 't', done: true }]);
  expect(untick!.rows.map((r) => r.done)).toEqual([false, false]);
  expect(untick!.pending).toEqual([{ id: 'u', done: false }]);

  // pills: skip and take, with the time of the tap
  const pillTaps = act('PillsToday', pills) as {
    rows: { id: string; status: string }[];
    takenCount: number;
    pending: { id: string; status: string; at: number }[];
  }[];
  const taken = pillTaps.find((x) => x.pending[0]!.id === 'b' && x.pending[0]!.status === 'taken')!;
  expect(taken.takenCount).toBe(2);
  expect(taken.pending[0]!.at).toBeGreaterThan(0);
  const lateTaken = pillTaps.find(
    (x) => x.pending[0]!.id === 'a' && x.pending[0]!.status === 'taken',
  )!;
  expect(lateTaken.takenCount).toBe(1); // a late dose of another day does not change today's count
  const undo = pillTaps.find((x) => x.pending[0]!.id === 'c')!;
  expect(undo.pending[0]!.status).toBe('pending');
  expect(undo.takenCount).toBe(0);

  // projects: ticking a sub-project
  const subTaps = act('Projects', projects) as {
    groups: { subs: { id: string; done: boolean }[] }[];
    pending: unknown[];
  }[];
  expect(subTaps[0]!.groups[0]!.subs).toEqual([
    { id: 's1', name: 'One', done: true },
    { id: 's2', name: 'Two', done: true },
  ]);
  expect(subTaps[0]!.pending).toEqual([{ id: 's1', done: true }]);

  // habits: a tap on the row does the habit once more, the little ✕ takes one away
  // (buttons: Water row, Water ✕, Read row, Run row)
  const habitTaps = act('HabitsList', habits) as { done: number; pending: unknown[] }[];
  expect(habitTaps).toHaveLength(4);
  expect(habitTaps[0]!.pending).toEqual([{ id: 'h1', done: true, count: 2 }]);
  expect(habitTaps[1]!.done).toBe(0);
  expect(habitTaps[1]!.pending).toEqual([{ id: 'h1', done: false, count: 0 }]);
  expect(habitTaps[2]!.done).toBe(2);
  expect(habitTaps[2]!.pending).toEqual([{ id: 'h2', done: true, count: 1 }]);
  // a habit to avoid: a tap marks the slip, the ✕ takes it back
  const quitTaps = act('HabitsList', {
    ...habits,
    rows: [{ id: 'q1', name: 'Sugar', icon: '', color: '#f00', state: 2, quit: true }],
  }) as { pending: unknown[] }[];
  expect(quitTaps).toHaveLength(1);
  expect(quitTaps[0]!.pending).toEqual([{ id: 'q1', done: false }]);
  const slipTaps = act('HabitsList', {
    ...habits,
    rows: [{ id: 'q1', name: 'Sugar', icon: '', color: '#f00', state: 0, quit: true }],
  }) as { pending: unknown[] }[];
  expect(slipTaps).toHaveLength(2);
  expect(slipTaps[1]!.pending).toEqual([{ id: 'q1', done: true }]);
});

describe('the Live Activity of the Pomodoro', () => {
  const words = { add: 'Add', pause: 'Break 5m', start: 'Start now', ready: 'Ready?' };
  const base = {
    kind: 'focus',
    paused: false,
    about: 's1',
    name: 'LeetCode',
    color: '#ff9500',
    note: 'until 09:25',
    doneNote: '25 min done',
    clockText: '20:00',
    startMs: 0,
    anchorMs: 1_500_000,
    tip: '',
    words,
  };
  /** the buttons drawn in a part of the activity */
  const targets = (props: object, isStale = false, part = 'banner') => {
    const out: string[] = [];
    const visit = (n: unknown): void => {
      if (Array.isArray(n)) n.forEach(visit);
      else if (n && typeof n === 'object') {
        const o = n as { t?: unknown; p?: Record<string, unknown> };
        if (o.p) {
          if (o.t === 'Button') out.push(String(o.p.target));
          visit(o.p.children);
        }
      }
    };
    const all = captured['PomodoroActivity']!(props, { colorScheme: 'dark', isStale });
    visit((all as Record<string, unknown>)[part]);
    return out;
  };
  it('running: pause and stop; in pause: go on and stop', () => {
    expect(targets(base)).toEqual(['pause:s1', 'stop:s1']);
    expect(targets(base, false, 'expandedTrailing')).toEqual(['pause:s1', 'stop:s1']);
    expect(targets({ ...base, paused: true })).toEqual(['resume:s1', 'stop:s1']);
    expect(targets({ ...base, kind: 'stopwatch' })).toEqual(['pause:s1', 'stop:s1']);
  });
  it('finished, also with the app closed: add the time or take a break', () => {
    expect(targets({ ...base, kind: 'done' })).toEqual(['add:s1', 'break:s1']);
    expect(targets(base, true)).toEqual(['add:s1', 'break:s1']);
    expect(targets(base, true, 'expandedBottom')).toEqual(['add:s1', 'break:s1']);
  });
  it('break: start now, before and after its end', () => {
    const brk = { ...base, kind: 'break', about: '2026-11-18 09:00:00', tip: 'Drink' };
    for (const stale of [false, true])
      expect(targets(brk, stale)).toEqual(['start:2026-11-18 09:00:00']);
    const s = JSON.stringify(captured['PomodoroActivity']!(brk, { isStale: true }));
    expect(s).toContain('Ready?');
  });
});
