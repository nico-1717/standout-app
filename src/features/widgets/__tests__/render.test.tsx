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
      if (k === 'shapes') return { capsule: () => ({}) };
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
  createLiveActivity: () => ({ start: jest.fn() }),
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
    { shapes: { capsule: () => ({}) } },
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
  const cards = [
    { id: 'c1', deck: 'd1', q: 'Q1', a: 'A1' },
    { id: 'c2', deck: 'd1', q: 'Q2', a: 'A2' },
    { id: 'c3', deck: 'd2', q: 'Q3', a: '' },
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
  run('Flashcards', { decks: [], deckId: '', cards: [], index: 0, showAnswer: false });
  run('Projects', {
    activeCount: 2,
    rows: [{ id: 'p', name: 'Alpha', color: '#0f0', seconds: 5400 }],
  });
  run('Projects', { activeCount: 0, rows: [] });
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
    rows: [{ id: 't', title: 'x', time: '', late: false }],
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
  });
  // taps return only changes to the stored data
  const taps = act('Flashcards', fc);
  expect(taps).toContainEqual({ deckId: 'd1', index: 0, showAnswer: false });
  expect(taps).toContainEqual({ deckId: 'd2', index: 0, showAnswer: false });
  expect(taps).toContainEqual({ showAnswer: true });
  expect(taps).toContainEqual({ index: 1, showAnswer: false });
  expect(act('Flashcards', { ...fc, index: 1 })).toContainEqual({ index: 0, showAnswer: false });
});
