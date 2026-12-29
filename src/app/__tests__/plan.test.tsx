import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import type { ReactElement } from 'react';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { PlanRepo } from '@/features/plan/repo';
import { NO_TIMES } from '@/features/plan/time';
import { PlannerRepo } from '@/features/planner/repo';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectOptionsStore } from '@/features/projects/options';
import { ProjectsRepo } from '@/features/projects/repo';

import PlanRedirect from '../plan';
import ProjectsScreen from '../(tabs)/projects';

const TODAY = new Date(2030, 2, 4, 10, 0, 0); // Monday 4 March 2030

let mockServices: unknown;
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockRedirect = jest.fn();
/** the gestures as they are made: the last one is what is on the screen now */
const mockPans: Record<string, (e: unknown) => void>[] = [];

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: unknown }) => children,
  GestureDetector: ({ children }: { children: unknown }) => children,
  usePanGesture: (c: Record<string, (e: unknown) => void>) => {
    if (c.minDistance !== undefined) mockPans.push(c);
    return {};
  },
  usePinchGesture: () => ({}),
}));
jest.mock('@/core/app/AppProvider', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  let version = 0;
  const all = new Set<() => void>();
  const changed = () => {
    version += 1;
    all.forEach((f) => f());
  };
  return {
    useApp: () => ({
      services: mockServices,
      version: React.useSyncExternalStore(
        (f) => (all.add(f), () => void all.delete(f)),
        () => version,
      ),
      changed,
      pomodoroSettings: { last_pomodoro_duration_min: 25 },
      authState: { status: 'signedIn', user: { username: 'nico' } },
    }),
  };
});

function setup() {
  mockParams = {};
  mockPush.mockClear();
  mockRedirect.mockClear();
  mockPans.length = 0;
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const iso = () => '2030-03-04T09:00:00Z';
  const projects = new ProjectsRepo(db, iso, ids);
  const plan = new PlanRepo(db, 7, () => TODAY, iso, ids);
  plan.saveTimes({ ...NO_TIMES, a: [120, 120, 120, 120, 120, 60, 0] });
  const flashcards = new FlashcardsRepo(db);
  const planner = new PlannerRepo(db);
  mockServices = {
    db,
    projects,
    plan,
    planner,
    flashcards,
    pomodoro: new PomodoroRepo(db, 7),
    projectOptions: new ProjectOptionsStore(db),
  };
  return { db, projects, plan, flashcards, planner };
}
const tree = (el: ReactElement) => <ThemeProvider>{el}</ThemeProvider>;
const press = async (id: string) => fireEvent.press(screen.getByTestId(id));

/** March 2030 on the test's screen, 750 wide: the month starts on a Friday, the rows are as high as they can be. */
const W = 710;
const place = (day: number) => {
  const at = day - 1 + 4;
  return { x: ((at % 7) + 0.5) * (W / 7), y: (Math.floor(at / 7) + 0.5) * 62 };
};
const stroke = async (from: number, to = from) => {
  const pan = mockPans[mockPans.length - 1]!;
  await act(async () => {
    pan.onBegin!(place(from));
    if (to !== from) pan.onUpdate!(place(to));
  });
  await act(async () => pan.onFinalize!({}));
};
const tapDay = async (day: number) => {
  const { x, y } = place(day);
  await fireEvent.press(screen.getByTestId('cal-grid'), {
    nativeEvent: { locationX: x, locationY: y },
  });
};
const day = (n: number) => `2030-03-${String(n).padStart(2, '0')}`;
/** the minutes written on its days */
const total = (id: string) =>
  (mockServices as { db: ReturnType<typeof memoryDb> }).db.all<{ n: number | null }>(
    'SELECT SUM(minutes) AS n FROM plan_days WHERE project_uuid = ?',
    [id],
  )[0]!.n ?? 0;

describe('the calendar of the projects', () => {
  test('a pen highlights days and takes all their time; again on a day takes it away', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    plan.ink([{ id: p, minutes: 300 }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    expect(screen.getByTestId('cal-month')).toHaveTextContent(/^March/);
    // no text under the pens: the space is for the months
    expect(screen.queryByText('Tap a pen to pick it up, or a day to look at it.')).toBeNull();

    await press(`cal-pen-${p}`);
    expect(screen.getByTestId('cal-said')).toHaveTextContent(/Fisica\s+5h/);
    await stroke(5, 8);
    expect(plan.painted(day(1)).get(p)).toEqual(new Set([day(5), day(6), day(7), day(8)]));
    // Tuesday to Friday, two hours each: not the 5 hours given by hand
    expect(total(p)).toBe(480);
    await stroke(8);
    expect(plan.painted(day(1)).get(p)!.has(day(8))).toBe(false);
    expect(total(p)).toBe(360);

    // one step back, then another
    await press('cal-undo');
    expect(plan.painted(day(1)).get(p)!.size).toBe(4);
    await press('cal-undo');
    expect(plan.painted(day(1)).has(p)).toBe(false);
    expect(screen.getByTestId('cal-undo').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  test('a sub-project highlights its father too, and the eraser on the father clears both', async () => {
    const { projects, plan } = setup();
    const a = projects.create({ name: 'Polimi' })!;
    const b = projects.create({ name: 'Reti', parent: a })!;
    const other = projects.create({ name: 'English' })!;
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    expect(screen.queryByTestId(`cal-pen-${b}`)).toBeNull();
    await press(`cal-pen-${a}`);
    // its parts come out, the brothers stay
    await press(`cal-pen-${b}`);
    await stroke(12, 13);
    const both = new Set([day(12), day(13)]);
    expect(plan.painted(day(1)).get(b)).toEqual(both);
    expect(plan.painted(day(1)).get(a)).toEqual(both);
    // back to the father
    await press(`cal-pen-${a}`);
    expect(screen.getByTestId(`cal-pen-${other}`)).toBeTruthy();
    await press('cal-pen-*eraser');
    await stroke(12);
    expect(plan.painted(day(1)).get(b)).toEqual(new Set([day(13)]));
    expect(plan.painted(day(1)).get(a)).toEqual(new Set([day(13)]));
  });

  test('the eraser on days that only repeat says where they are changed', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Podcast' })!;
    plan.saveRepeat(p, Array(7).fill(20), null, null);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-pen-*eraser');
    await stroke(12);
    expect(screen.getByText(/^Podcast repeats/)).toBeTruthy();
    expect(plan.repeats()).toHaveLength(1);
    // it has its time already: how much, not «give it some hours»
    await press(`cal-pen-${p}`);
    expect(screen.getByText('20m every day')).toBeTruthy();
  });

  test('with nothing in hand a tap opens the day: its minutes, a day off, another project', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    const q = projects.create({ name: 'Reti' })!;
    plan.ink([{ id: p, minutes: 240 }]);
    plan.mark([{ id: p, add: [day(5), day(6), day(7)], remove: [] }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    // opening it has given it all the time of its days
    expect(total(p)).toBe(360);
    await tapDay(5);
    expect(screen.getByText('Tuesday 5')).toBeTruthy();
    expect(plan.manual(day(4)).size).toBe(0);
    // the day is full: there is no more to take, but some can be given back
    await press(`cal-min-${p}-more`);
    expect(total(p)).toBe(360);
    await press(`cal-min-${p}-less`);
    expect(plan.manual(day(4)).size).toBe(0);
    expect(total(p)).toBeLessThan(360);
    expect(total(p)).toBeGreaterThan(300);

    await press('cal-day-add');
    // the same selector as everywhere
    await press(`project-pick-${q}`);
    expect(plan.painted(day(1)).get(q)).toEqual(new Set([day(5)]));

    await fireEvent(screen.getByTestId('cal-day-off'), 'valueChange', true);
    expect(plan.settings().overrides[day(5)]).toBe(0);
    await fireEvent(screen.getByTestId('cal-day-off'), 'valueChange', false);
    expect(plan.settings().overrides).toEqual({});
  });

  test('the months scroll: the name at the top follows them, with the overview and the timeline', async () => {
    const { projects } = setup();
    projects.create({ name: 'Fisica' });
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    const scroll = (y: number) =>
      act(async () => {
        fireEvent.scroll(screen.getByTestId('proj-page'), {
          nativeEvent: {
            contentOffset: { x: 0, y },
            contentSize: { width: 750, height: 20000 },
            layoutMeasurement: { width: 750, height: 1250 },
          },
        });
      });
    const names = () => screen.getAllByTestId(/^cal-name-/).map((x) => String(x.props.children[0]));
    expect(names()).toEqual(['April', 'May', 'June', 'July']);
    // the copy that stays at the top is not there while the page is still
    expect(screen.getByTestId('cal-top', { includeHiddenElements: true }).props.pointerEvents).toBe(
      'none',
    );
    await scroll(620);
    expect(screen.getByTestId('cal-top').props.pointerEvents).toBe('auto');
    expect(screen.getByTestId('cal-top-month')).toHaveTextContent(/^April/);
    expect(names()).toContain('August');
    expect(names()).not.toContain('December');
    // always at hand, also at the top
    await press('cal-top-open-overview');
    expect(screen.getByTestId('cal-overview')).toBeTruthy();
  });

  test('two fingers scroll: what the first had highlighted is as before', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press(`cal-pen-${p}`);
    const pan = mockPans[mockPans.length - 1]!;
    await act(async () => {
      pan.onBegin!(place(12));
      pan.onUpdate!({ ...place(13), absoluteY: 400, numberOfPointers: 1 });
      pan.onUpdate!({ ...place(13), absoluteY: 400, numberOfPointers: 2 });
      pan.onUpdate!({ ...place(20), absoluteY: 340, numberOfPointers: 2 });
    });
    await act(async () => pan.onFinalize!({ velocityY: 0 }));
    expect(plan.painted(day(1)).has(p)).toBe(false);
    // the next stroke is a stroke again
    await stroke(12, 13);
    expect(plan.painted(day(1)).get(p)).toEqual(new Set([day(12), day(13)]));
  });

  test('the rest pen: days with no hours, that the other pens skip and the eraser gives back', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    plan.ink([{ id: p, minutes: 240 }]);
    plan.mark([{ id: p, add: [day(5), day(6), day(7), day(8)], remove: [] }]);
    const rests = () => Object.keys(plan.settings().overrides).sort();
    const with0 = (n: number) => plan.toDo(day(n))[0]?.goal;
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-pen-*rest');
    expect(screen.getByTestId('cal-hint')).toHaveTextContent(/^Drag over the days you want free/);
    await stroke(6, 7);
    expect(rests()).toEqual([day(6), day(7)]);
    expect(with0(6)).toBeUndefined();
    expect(with0(5)).toBe(120);
    expect(total(p)).toBe(240);
    // a tap takes one away, and it can be undone
    await stroke(6);
    expect(rests()).toEqual([day(7)]);
    await press('cal-undo');
    expect(rests()).toEqual([day(6), day(7)]);

    // the other way, from the bubble over the pen: only what repeats rests
    await press('cal-rest-of');
    await press('cal-rest-repeats');
    expect(screen.queryByTestId('cal-rest-bubble')).toBeNull();
    await stroke(9, 10);
    expect(plan.settings().times.r).toEqual([day(9), day(10)]);
    await stroke(7);
    // a day rests in one way only, and one undo puts both back
    expect([rests(), plan.settings().times.r]).toEqual([[day(6)], [day(7), day(9), day(10)]]);
    await press('cal-undo');
    expect([rests(), plan.settings().times.r]).toEqual([
      [day(6), day(7)],
      [day(9), day(10)],
    ]);
    await press('cal-rest-of');
    await press('cal-rest-all');

    // the day says it, and asks nothing
    await press('cal-pen-*rest');
    await tapDay(6);
    expect(screen.getByText('Nothing is asked on this day.')).toBeTruthy();
    expect(screen.queryByTestId('cal-day-add')).toBeNull();
    expect(screen.queryByTestId(`cal-min-${p}-more`)).toBeNull();
    expect(screen.getByTestId('cal-day-off').props.value).toBe(true);
    await fireEvent.press(screen.getByText('Done'));

    // a pen skips them: on one alone it says why
    await press(`cal-pen-${p}`);
    await stroke(6);
    expect(screen.getByText('It is a rest day')).toBeTruthy();
    expect(plan.painted(day(1)).get(p)!.size).toBe(4);
    await stroke(12, 13);
    expect(plan.painted(day(1)).get(p)!.size).toBe(6);

    // the eraser takes the rest away, and what was under it is back
    await press('cal-pen-*eraser');
    await stroke(6, 7);
    expect(rests()).toEqual([]);
    expect(plan.painted(day(1)).get(p)!.has(day(6))).toBe(true);
    expect(with0(6)).toBeGreaterThan(0);
  });

  test('the date pen: a tap on a day writes an important date in the planner', async () => {
    const { planner, projects } = setup();
    projects.create({ name: 'Fisica' });
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-pen-*date');
    await tapDay(20);
    expect(screen.getByText('20 March')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('cal-date-title'), 'Exam');
    await press('cal-sheet-done');
    const [e] = planner.eventsInRange(day(20), day(20));
    expect(e).toMatchObject({ title: 'Exam', importance: 'highest' });
    // it is written on its flag, and on the timeline too
    expect(screen.getByTestId('cal-title-alone')).toHaveTextContent('Exam');
    await press('cal-open-timeline');
    expect(screen.getAllByText('Exam')).toHaveLength(2);
  });

  test('a day that has dates shows them under the date pen; one is linked with the selector, and stays linked', async () => {
    const { planner, projects } = setup();
    const p = projects.create({ name: 'Comunicazioni', color: '#0A84FF' })!;
    const other = projects.create({ name: 'Fisica' })!;
    projects.update(other, { due_date: day(20) });
    const id = planner.create({
      title: "Comunicazioni's EXAM",
      date: day(20),
      allDay: true,
      importance: 'highest',
    });
    const stored = () => planner.eventsInRange(day(20), day(20)).map((e) => e.title);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    // not of a project yet: the flag on the calendar is empty
    expect(screen.getAllByTestId('cal-title-alone')).toHaveLength(1);
    await press('cal-pen-*date');
    await tapDay(20);
    expect(screen.getByText("Comunicazioni's EXAM")).toBeTruthy();
    expect(screen.getByText('Link a project')).toBeTruthy();
    expect(screen.getByTestId(`cal-event-due-${other}`)).toBeTruthy();
    expect(screen.queryByTestId('cal-date-project')).toBeNull();

    await press(`cal-event-${id}`);
    expect(screen.getByTestId('cal-date-project')).toHaveTextContent(/^No project yet/);
    await press('cal-date-project');
    // the one its name says comes first
    expect(screen.getByText('It sounds like')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Comunicazioni')[0]!);
    expect(screen.getByTestId('cal-date-project')).toHaveTextContent(/^Comunicazioni/);
    await press('cal-sheet-done');
    // back on the day, with the date in its place and a new one to write
    expect(screen.queryByText('Link a project')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('cal-date-title'), 'Hand in the lab');
    await press('cal-sheet-done');
    expect(screen.getByTestId('cal-title-alone')).toHaveTextContent('Hand in the lab');
    expect(stored().sort()).toEqual(["Comunicazioni's EXAM", 'Hand in the lab']);
    const linked = planner.eventsInRange(day(20), day(20)).find((e) => e.uuid === id);
    expect(linked).toMatchObject({ projectUuid: p, importance: 'highest' });
  });

  test('the dates are in one list, and the two flags are the filter', async () => {
    const { planner, projects } = setup();
    const p = projects.create({ name: 'Reti' })!;
    projects.update(p, { due_date: day(12), target_date: day(8) });
    planner.create({ title: 'Exam', date: day(20), allDay: true, importance: 'highest' });
    planner.create({ title: 'Dentist', date: day(6), allDay: true, importance: 'high' });
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-open-timeline');
    const seen = () =>
      screen.getAllByTestId(/^cal-dated-/).map((x) => /Dentist|Exam|Reti/.exec(text(x))![0]);
    const text = (x: ReturnType<typeof screen.getByTestId>): string =>
      x.children.map((k) => (typeof k === 'string' ? k : text(k))).join(' ');
    expect(seen()).toEqual(['Dentist', 'Reti', 'Reti', 'Exam']);
    await press('cal-timeline-high');
    expect(seen()).toEqual(['Dentist', 'Reti']);
    // turning off the last one shows the other
    await press('cal-timeline-low');
    expect(seen()).toEqual(['Reti', 'Exam']);
    await press('cal-timeline-low');
    expect(seen()).toHaveLength(4);
    await press(`cal-dated-target-${p}`);
    expect(screen.getByTestId('cal-deadline')).toBeTruthy();
  });

  test('the week has the flags of its dates: one opens its date, more open the day', async () => {
    const { planner, projects } = setup();
    const p = projects.create({ name: 'Reti' })!;
    projects.update(p, { due_date: day(13), target_date: day(15) });
    planner.create({ title: 'Exam', date: day(11), allDay: true, importance: 'highest' });
    planner.create({ title: 'Dentist', date: day(13), allDay: true, importance: 'high' });
    planner.create({ title: 'Far', date: day(20), allDay: true, importance: 'high' });
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-open-timeline');
    await press('cal-timeline-week');
    // this week has none: it is as it was
    expect(screen.queryByTestId('cal-week-flags')).toBeNull();
    await press('cal-week-after');
    expect(screen.getAllByTestId(/^cal-week-flag-/).map((x) => x.props.testID)).toEqual([
      'cal-week-flag-0',
      'cal-week-flag-2',
      'cal-week-flag-4',
    ]);
    expect(screen.getByTestId('cal-week-flag-0')).toHaveTextContent('Exam');
    // the deadline comes before an important date
    expect(screen.getByTestId('cal-week-flag-2')).toHaveTextContent('Reti');
    await press('cal-week-flag-0');
    expect(screen.getByTestId('cal-date-title').props.value).toBe('Exam');
    await press('cal-sheet-done');
    // back on the same week
    await press('cal-week-flag-4');
    expect(screen.getByTestId('cal-deadline')).toBeTruthy();
  });

  test('the overview says how the plan is followed, with or without what was not planned', async () => {
    const { db, projects } = setup();
    const p = projects.create({ name: 'Reti' })!;
    const app = projects.create({ name: 'Standout' })!;
    mockParams = { view: 'cal' };
    const view = await render(tree(<ProjectsScreen />));
    await press('cal-open-overview');
    expect(screen.queryByTestId('cal-follow-said')).toBeNull();
    expect(screen.getByTestId('cal-follow')).toHaveTextContent(/first planned day/);
    await act(async () => view.unmount());
    const day = '2030-03-03';
    db.run(
      `INSERT INTO plan_days (uuid, project_uuid, day, kind, minutes, source) VALUES ('p', ?, ?, 'study', 100, 'auto')`,
      [p, day],
    );
    for (const [id, minutes] of [
      [p, 75],
      [app, 40],
    ] as const)
      db.run(
        `INSERT INTO pomodoro_sessions (uuid, project_uuid, mode, status, start_time, end_time, duration_seconds)
         VALUES (?, ?, 0, 'completato', ?, ?, ?)`,
        [`s-${id}`, id, `${day} 08:00:00`, `${day} 09:00:00`, minutes * 60],
      );
    await render(tree(<ProjectsScreen />));
    await press('cal-open-overview');
    expect(screen.getByTestId('cal-follow-said')).toHaveTextContent('You did 75% of your plan');
    expect(screen.getByTestId('cal-follow-days')).toHaveTextContent('You were under every day.');
    expect(screen.getByTestId('cal-follow-verdict')).toHaveTextContent(
      'You ask a bit too much of yourself. You plan 1h 40m a day and you do 1h 15m.',
    );
    expect(screen.getByTestId('cal-follow-out')).toHaveTextContent(
      'Standout, 40m: not in the graph',
    );
    await act(async () => {
      fireEvent(screen.getByTestId('cal-follow-only'), 'valueChange', false);
    });
    expect(screen.getByTestId('cal-follow-out')).toHaveTextContent(
      'Standout, 40m: in the graph too',
    );
    await press('cal-follow-90');
    expect(screen.getByTestId('cal-follow-said')).toHaveTextContent(
      'You usually do 75% of your plan',
    );
  });

  test('the weeks scroll sideways, and the arrows take the row with them', async () => {
    setup();
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-open-timeline');
    await press('cal-timeline-week');
    const row = () => screen.getByTestId('cal-weeks');
    const start = row().props.contentOffset.x as number;
    const wide = start / 60;
    const scroll = (weeks: number, width = wide) =>
      act(async () => {
        fireEvent.scroll(row(), {
          nativeEvent: {
            contentOffset: { x: weeks * wide, y: 0 },
            contentSize: { width: 221 * wide, height: 200 },
            layoutMeasurement: { width, height: 200 },
          },
        });
      });
    expect(screen.getByText('4 to 10 March')).toBeTruthy();
    await scroll(60.4);
    expect(screen.getByText('4 to 10 March')).toBeTruthy();
    await scroll(60.6);
    expect(screen.getByText('11 to 17 March')).toBeTruthy();
    await scroll(59);
    expect(screen.getByText('25 February to 3 March')).toBeTruthy();
    // while an arrow moves the row, the weeks it goes through do not count
    await press('cal-week-after');
    await press('cal-week-after');
    await scroll(59.2);
    expect(screen.getByText('11 to 17 March')).toBeTruthy();
    await scroll(61);
    await scroll(62);
    expect(screen.getByText('18 to 24 March')).toBeTruthy();
    // hidden under another window it has no size: it stays on its week
    await scroll(0, 0);
    expect(screen.getByText('18 to 24 March')).toBeTruthy();
  });

  test('more months at once, and from the year back to the month one was looking at', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    plan.mark([{ id: p, add: [day(5)], remove: [] }]);
    mockParams = { view: 'cal' };
    const view = await render(tree(<ProjectsScreen />));
    expect(screen.getByTestId('cal-month')).toHaveTextContent(/^March/);
    await press('cal-months-2');
    expect(screen.getByTestId('cal-month')).toHaveTextContent('Mar, Apr');
    await press('cal-months-4');
    expect(screen.getByTestId('cal-month')).toHaveTextContent('Mar to Jun');
    await press('cal-months-12');
    expect(screen.getByTestId('cal-month')).toHaveTextContent('2030');
    await press('cal-months-1');
    expect(screen.getByTestId('cal-month')).toHaveTextContent(/^March/);
    await press('cal-months-12');
    // a tap on a month opens it: the second of the first line
    await fireEvent.press(screen.getByTestId('cal-grid'), {
      nativeEvent: { locationX: W * 0.4, locationY: 40 },
    });
    expect(screen.getByTestId('cal-month')).toHaveTextContent(/^February/);
    // how many months are seen is remembered
    await press('cal-months-2');
    await view.unmount();
    await render(tree(<ProjectsScreen />));
    expect(screen.getByTestId('cal-month')).toHaveTextContent('Mar, Apr');
  });

  test('today: what is left, and the start of a focus with its minutes', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Podcast' })!;
    plan.saveRepeat(p, Array(7).fill(20), null, null);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    expect(screen.getByTestId('cal-recap')).toHaveTextContent(/20m left.*Podcast, 20m/);
    await press('cal-recap');
    await press(`cal-today-go-${p}`);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/pomodoro',
      params: { project: p, min: '20', auto: '1' },
    });
    // the window goes away with it
    expect(screen.queryByTestId('cal-today')).toBeNull();
  });

  test('the free hours: a day on its own, and more days together', async () => {
    const { plan, planner } = setup();
    planner.create({ title: 'Exam', date: day(14), allDay: true, importance: 'highest' });
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    // from today (Monday 4) on: 20 working days of 2h (the exam takes one), 4 Saturdays of 1h
    expect(screen.getByTestId('cal-free')).toHaveTextContent('42h free');
    await press('cal-free');
    const free = () => plan.settings().overrides;
    /** the last gesture made with the glasses on the screen */
    const pan = () => mockPans.findLast((p) => String(p.onBegin).includes('menu'))!;
    const H = 71;
    const at = (d: number, up = 0) => {
      const i = d - 1 + 4;
      return { x: ((i % 7) + 0.5) * (580 / 7), y: (Math.floor(i / 7) + 0.5) * (H + 11) - up };
    };
    const move = async (from: { x: number; y: number }, ...to: { x: number; y: number }[]) => {
      await act(async () => pan().onBegin!(from));
      for (const p of to) await act(async () => pan().onUpdate!(p));
      if (to.length) expect(screen.queryByTestId('cal-free-bubble')).toBeTruthy();
      await act(async () => pan().onFinalize!({}));
    };
    // up by two hours: 6h are the whole glass
    await move(at(6), at(6, 8), at(6, 8 + (H * 2) / 6));
    expect(free()).toEqual({ [day(6)]: 240 });
    // the finger goes over the next days, and up to another line: only the day it started from changes
    await move(at(7), at(7, 8), at(8, 40), at(1, 8 + (H * 2) / 6), at(8, 8 + (H * 2) / 6));
    expect(free()).toEqual({ [day(6)]: 240, [day(7)]: 240 });
    expect(screen.getByTestId('cal-free-total')).toHaveTextContent('46h free');

    // a tap: back to the usual, a rest day
    await move(at(6));
    expect(screen.getByTestId('cal-free-back')).toHaveTextContent('Back to 2h');
    await press('cal-free-back');
    expect(free()).toEqual({ [day(7)]: 240 });
    await move(at(6));
    expect(screen.queryByTestId('cal-free-back')).toBeNull();
    await press('cal-free-rest');
    expect(free()).toEqual({ [day(6)]: 0, [day(7)]: 240 });

    // more days: from the menu, with a tap, and a whole column; the buttons and the finger move them all
    await move(at(12));
    await press('cal-free-more');
    await move(at(13));
    expect(screen.getByTestId('cal-free-picked')).toHaveTextContent('2 days4h');
    await press('cal-free-plus');
    expect(free()).toMatchObject({ [day(12)]: 150, [day(13)]: 150 });
    await move(at(12), at(12, 8), at(12, 8 + H / 6));
    expect(free()).toMatchObject({ [day(12)]: 210, [day(13)]: 210, [day(7)]: 240 });
    await press('cal-free-column-4');
    expect(screen.getByTestId('cal-free-picked')).toHaveTextContent(/^6 days/);
    await press('cal-free-off');
    expect(free()).toMatchObject({ [day(8)]: 0, [day(12)]: 0, [day(29)]: 0 });
    await press('cal-free-usual');
    expect(free()).toEqual({ [day(6)]: 0, [day(7)]: 240 });
    await press('cal-free-stop');
    await press('cal-sheet-done');
    await press('cal-undo');
    expect(free()).toMatchObject({ [day(12)]: 0 });
  });

  test('a tap on the pen in hand puts it away: nothing stays chosen, and the pens stay where they are', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Polimi' })!;
    const b = projects.create({ name: 'Fisica', parent: a })!;
    const c = projects.create({ name: 'Theory', parent: b })!;
    const d = projects.create({ name: 'Exercises', parent: b })!;
    const alone = projects.create({ name: 'English' })!;
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    const said = () => screen.getByTestId('cal-said').props.children;
    const before = JSON.stringify(said());
    await press(`cal-pen-${a}`);
    expect(screen.getByTestId(`cal-pen-${b}`)).toBeTruthy();
    const taken = (id: string) =>
      screen.getByTestId(`cal-pen-${id}`).props.accessibilityState.selected;
    await press(`cal-pen-${b}`);
    await press(`cal-pen-${c}`);
    expect(taken(c)).toBe(true);
    await press(`cal-pen-${c}`);
    // nothing is taken, and its brother is still there
    expect(taken(c)).toBe(false);
    expect(screen.getByTestId(`cal-pen-${d}`)).toBeTruthy();
    expect(screen.queryByTestId(`cal-pen-${alone}`)).toBeNull();
    expect(JSON.stringify(said())).toBe(before);
    // the eraser too, also when it was for one project
    await press(`cal-pen-${c}`);
    await press('cal-pen-*eraser');
    await press('cal-pen-*eraser');
    expect(screen.getByTestId(`cal-pen-${d}`)).toBeTruthy();
    expect(JSON.stringify(said())).toBe(before);
    // back up, one at a time
    await press(`cal-pen-${b}`);
    await press(`cal-pen-${a}`);
    await press('cal-pen-*all');
    expect(screen.queryByTestId(`cal-pen-${b}`)).toBeNull();
    // one of the first level without parts goes back among the others
    await press(`cal-pen-${alone}`);
    await press(`cal-pen-${alone}`);
    expect(screen.queryByTestId('cal-pen-*all')).toBeNull();
  });

  test('the ink: a pen is filled, the time of a week is changed, until when', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    plan.ink([{ id: p, minutes: 120 }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-bottle');
    await fireEvent(screen.getByTestId(`cal-ink-${p}`), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(plan.goals().get(p)!.minutes).toBe(180);

    await press('cal-ink-time');
    await press('cal-free-week');
    await fireEvent(screen.getByTestId('cal-week-0'), 'accessibilityAction', {
      nativeEvent: { actionName: 'decrement' },
    });
    expect(plan.settings().times.a![0]).toBe(105);
    await press('cal-week-mode-m');
    await fireEvent(screen.getByTestId('cal-week-1'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(plan.settings().times.m['2030-03']).toEqual([105, 135, 120, 120, 120, 60, 0]);
    await press('cal-week-usual');
    expect(plan.settings().times.m).toEqual({});
    await press('cal-week-out');
  });

  test('inside a project: a pen is full with its days, and takes more from a day or from the days picked', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Anno' })!;
    const pes = projects.create({ name: 'PeS', parent: p })!;
    const api = projects.create({ name: 'API', parent: p })!;
    const both = (l: string[]) =>
      plan.mark([
        { id: p, add: l, remove: [] },
        { id: l.includes(day(5)) ? pes : api, add: l, remove: [] },
      ]);
    both([day(5), day(7)]);
    both([day(6), day(8)]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    const act_ = (id: string, actionName: string) =>
      fireEvent(screen.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName } });
    const holds = (id: string) => screen.getByTestId(`cal-ink-${id}`).props.accessibilityValue.text;
    await press('cal-bottle');
    await press(`cal-ink-${p}`);
    expect([holds(pes), holds(api)]).toEqual(['4h', '4h']);

    // full: nothing moves, and it says so
    await act_(`cal-ink-${api}`, 'increment');
    expect(holds(api)).toBe('4h');
    expect(screen.getByTestId('cal-share-said')).toHaveTextContent(/API.*4h/);
    expect(screen.getByTestId(`cal-ink-limit-${api}`)).toBeTruthy();

    // a day picked, then the pen
    await press('cal-day-glass-5');
    await act_(`cal-ink-${api}`, 'increment');
    expect([holds(pes), holds(api)]).toEqual(['3h', '5h']);
    expect(plan.painted(day(5)).get(api)!.has(day(5))).toBe(true);
    // a quarter of an hour more to the one at the bottom, inside the day
    await act_('cal-day-glass-5', 'increment');
    expect(screen.getByTestId('cal-share-said')).toHaveTextContent(/1h 15m PeS, 45m API/);
    await press('cal-ink-undo');
    await press('cal-ink-undo');
    expect([holds(pes), holds(api)]).toEqual(['4h', '4h']);
    expect(plan.painted(day(5)).get(api)!.has(day(5))).toBe(false);
    expect(plan.settings().times.s).toEqual({});
  });

  test('the clock near the tank: the time of every day, and it stays', async () => {
    const { projects } = setup();
    projects.create({ name: 'Fisica' });
    mockParams = { view: 'cal' };
    const first = await render(tree(<ProjectsScreen />));
    const on = () => screen.getByTestId('cal-time').props.accessibilityState.selected;
    expect(on()).toBe(false);
    expect(screen.queryAllByTestId(/^cal-hour-/)).toHaveLength(0);
    await press('cal-time');
    expect(on()).toBe(true);
    expect(screen.queryAllByTestId(/^cal-hour-/).length).toBeGreaterThan(20);
    await first.unmount();
    await render(tree(<ProjectsScreen />));
    expect(on()).toBe(true);
    await press('cal-time');
    expect(screen.queryAllByTestId(/^cal-hour-/)).toHaveLength(0);
  });

  test('undo in the free hours: only what was changed in there, the usual week too', async () => {
    const { projects, plan } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    plan.ink([{ id: p, minutes: 120 }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    const off = (id: string) => screen.getByTestId(id).props.accessibilityState.disabled;
    const act_ = (id: string, actionName: string) =>
      fireEvent(screen.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName } });
    // a change of the ink is not undone from the free hours
    await press('cal-bottle');
    expect(off('cal-ink-undo')).toBe(true);
    await act_(`cal-ink-${p}`, 'increment');
    expect(off('cal-ink-undo')).toBe(false);
    await press('cal-ink-time');
    expect(off('cal-free-undo')).toBe(true);

    await press('cal-free-week');
    await act_('cal-week-0', 'decrement');
    expect(plan.settings().times.a![0]).toBe(105);
    await press('cal-week-out');
    await act_('cal-glass-5', 'increment');
    expect(Object.keys(plan.settings().overrides)).toHaveLength(1);
    await press('cal-free-undo');
    expect(Object.keys(plan.settings().overrides)).toHaveLength(0);
    expect(off('cal-free-undo')).toBe(false);
    await press('cal-free-undo');
    expect(plan.settings().times.a![0]).toBe(120);
    // what is left is of the ink
    expect(off('cal-free-undo')).toBe(true);
    expect(plan.goals().get(p)!.minutes).toBe(180);
  });

  test('«for me»: the days it would highlight, kept with one tap and undone with another', async () => {
    const { projects, plan, db } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    db.run('UPDATE projects SET due_date = ? WHERE uuid = ?', [day(20), p]);
    plan.ink([{ id: p, minutes: 600 }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-pen-*me');
    expect(plan.painted(day(1)).size).toBe(0);
    await press('cal-forme-keep');
    expect(plan.painted(day(1)).get(p)!.size).toBeGreaterThanOrEqual(5);
    expect(total(p)).toBeGreaterThanOrEqual(600);
    await press('cal-undo');
    expect(plan.painted(day(1)).size).toBe(0);
  });

  test('«for me» when it does not fit: how much is short and what can be done', async () => {
    const { projects, plan, db } = setup();
    const p = projects.create({ name: 'Fisica' })!;
    db.run('UPDATE projects SET due_date = ? WHERE uuid = ?', [day(8), p]);
    plan.ink([{ id: p, minutes: 6000 }]);
    mockParams = { view: 'cal' };
    await render(tree(<ProjectsScreen />));
    await press('cal-pen-*me');
    expect(screen.getByText(/short/)).toBeTruthy();
    await press('cal-forme-time');
    expect(screen.getByTestId('cal-free-window')).toBeTruthy();
  });

  test('inside a project: its pen is already the first, and only its things are there', async () => {
    const { projects, plan } = setup();
    const a = projects.create({ name: 'Polimi' })!;
    const b = projects.create({ name: 'Reti', parent: a })!;
    const other = projects.create({ name: 'English' })!;
    plan.ink([
      { id: a, minutes: 600 },
      { id: b, minutes: 300 },
      { id: other, minutes: 300 },
    ]);
    mockParams = { id: a, pp: 'cal' };
    await render(tree(<ProjectsScreen />));
    expect(screen.getByTestId(`cal-pen-${a}`)).toBeTruthy();
    expect(screen.getByTestId(`cal-pen-${b}`)).toBeTruthy();
    expect(screen.queryByTestId(`cal-pen-${other}`)).toBeNull();
    expect(screen.queryByTestId('cal-recap')).toBeNull();
    expect(screen.getByTestId('cal-said')).toHaveTextContent(/Polimi\s+10h/);
    await press('cal-open-overview');
    expect(screen.getByTestId(`cal-overview-${a}`)).toBeTruthy();
    expect(screen.queryByTestId(`cal-overview-${other}`)).toBeNull();
  });

  test('the old address of the plan opens the calendar', async () => {
    setup();
    await render(<PlanRedirect />);
    expect(mockRedirect).toHaveBeenLastCalledWith({
      pathname: '/projects',
      params: { view: 'cal' },
    });
    mockParams = { project: 'p1' };
    await render(<PlanRedirect />);
    expect(mockRedirect).toHaveBeenLastCalledWith({
      pathname: '/projects',
      params: { id: 'p1', pp: 'cal' },
    });
  });
});

describe('project linked deck', () => {
  test('pick a subject for the project, see it; one of another project comes only after a question', async () => {
    const { projects, flashcards } = setup();
    const a = projects.create({ name: 'Fisica' })!;
    const b = projects.create({ name: 'Chimica' })!;
    const deck = flashcards.createDeck({ name: 'Physics' })!;
    flashcards.linkDeck(b, deck);
    mockParams = { id: a };
    await render(tree(<ProjectsScreen />));
    await fireEvent.press(screen.getByTestId('proj-menu'));
    expect(screen.getByTestId('menu-deck')).toHaveTextContent('Missing link');
    await fireEvent.press(screen.getByTestId('menu-deck'));
    // the menu goes away, then the choice opens
    await act(async () => void (await new Promise((r) => setTimeout(r, 160))));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByText('Physics'));
    expect(alert.mock.calls[0]![0]).toBe('“Physics” is linked to “Chimica”');
    alert.mockRestore();
    expect(flashcards.linkedDeck(a)).toBeNull();
    flashcards.linkDeck(b, null);
    await fireEvent.press(screen.getByText('Physics'));
    expect(flashcards.linkedDeck(a)).toBe(deck);
  });
});
