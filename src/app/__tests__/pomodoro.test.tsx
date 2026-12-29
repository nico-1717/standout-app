import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { DEFAULT_POMODORO_SETTINGS, type PomodoroSettings } from '@/features/pomodoro/settings';
import { PlanRepo } from '@/features/plan/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { TasksRepo } from '@/features/tasks/repo';
import { upsertRow } from '@/core/sync/rows';
import { elapsedSeconds, stamp } from '@/features/pomodoro/logic';

import PomodoroScreen, { ErrorBoundary as PomodoroBoundary } from '../(tabs)/pomodoro';

let mockServices: unknown;
let mockVersion = 0;
let mockSettings: PomodoroSettings = DEFAULT_POMODORO_SETTINGS;
const mockBack = jest.fn();
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});
const mockUpdate = jest.fn((patch: Partial<PomodoroSettings>) => {
  mockSettings = { ...mockSettings, ...patch };
  mockVersion += 1;
});

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn(), setParams: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(cb, [cb]);
  },
}));
jest.mock('expo-updates', () => ({
  updateId: 'test-update',
  runtimeVersion: '1',
  channel: 'main',
  isEmbeddedLaunch: false,
  createdAt: new Date('2026-11-17T20:00:00Z'),
}));
// the real one clears with the true timers what it has set with the fake ones, and Node never comes back
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/features/reminders/notifier', () => ({ askPermission: jest.fn(async () => true) }));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    authState: { status: 'signedIn', user: { username: 'nico' } },
    services: mockServices,
    version: mockVersion,
    changed: mockChanged,
    pomodoroSettings: mockSettings,
    updatePomodoroSettings: mockUpdate,
  }),
}));

function setup() {
  mockVersion = 0;
  mockParams = {};
  mockSettings = DEFAULT_POMODORO_SETTINGS;
  const db = memoryDb();
  migrate(db);
  const pomodoro = new PomodoroRepo(db, 7);
  const projects = new ProjectsRepo(db);
  const tasks = new TasksRepo(db);
  mockServices = { db, pomodoro, projects, tasks };
  return { db, pomodoro, projects, tasks };
}
const renderIt = () =>
  render(
    <ThemeProvider>
      <PomodoroScreen />
    </ThemeProvider>,
  );

describe('Pomodoro screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ doNotFake: ['Date'] });
  });
  afterEach(() => jest.useRealTimers());

  test('stopping a session and taking a break shows the break page', async () => {
    const { pomodoro, db } = setup();
    const id = pomodoro.start({ mode: 0, plannedMin: 25 })!;
    db.run('UPDATE pomodoro_sessions SET start_time = ? WHERE uuid = ?', [
      stamp(new Date(Date.now() - 10 * 60 * 1000)),
      id,
    ]);
    await render(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-break'));
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ current_break: expect.anything() }),
    );
  });

  test('a completed pomodoro is closed once a break is open, so it does not come back after the break', async () => {
    const { db, pomodoro } = setup();
    const id = pomodoro.start({ mode: 0, plannedMin: 25 })!;
    db.run('UPDATE pomodoro_sessions SET start_time = ? WHERE uuid = ?', [
      stamp(new Date(Date.now() - 30 * 60 * 1000)),
      id,
    ]);
    expect(pomodoro.complete(id)).toBe(true);
    mockSettings = {
      ...DEFAULT_POMODORO_SETTINGS,
      current_break: {
        start_time: stamp(new Date()),
        planned_duration_min: 10,
        project_uuid: null,
      },
    };
    await render(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    expect(pomodoro.lastCompleted()).toBeNull();
    expect(pomodoro.get(id)?.status).toBe('archiviato');
    expect(mockChanged).toHaveBeenCalled();
  });

  test('the Pomodoro route shows its own error screen instead of closing the app', async () => {
    await render(<PomodoroBoundary error={new Error('x')} retry={() => undefined} />);
    expect(screen.getByTestId('screen-error')).toBeTruthy();
  });

  test('coming from the Plan with min and auto, a timer of that length starts by itself, once', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Podcast' })!;
    mockParams = { project: a, min: '10', auto: '1' };
    await renderIt();
    const s = pomodoro.active();
    expect(s).toMatchObject({ project_uuid: a, planned_duration_min: 10, mode: 0 });
    expect(mockUpdate).toHaveBeenCalledWith({ last_mode: 0, last_pomodoro_duration_min: 10 });
  });

  test('from the Start focus widget: the focus starts at once on the project chosen there', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Thesis' })!;
    mockParams = { project: a, auto: 'now' };
    await renderIt();
    expect(pomodoro.active()).toMatchObject({ project_uuid: a });
  });

  test('from a project block of the Planner: a countdown, also after using the stopwatch', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Thesis' })!;
    mockSettings = { ...mockSettings, last_mode: 1 };
    mockParams = { project: a, auto: 'pomo' };
    await renderIt();
    expect(pomodoro.active()).toMatchObject({ project_uuid: a, mode: 0 });
  });

  test('from the widget with a focus already running: nothing new starts', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Thesis' })!;
    const running = pomodoro.start({ mode: 1 })!;
    mockParams = { project: a, auto: 'now' };
    await renderIt();
    expect(pomodoro.active()?.uuid).toBe(running);
    expect(pomodoro.active()?.project_uuid).toBeNull();
  });

  test('a finished pomodoro shows the extra time counting up, and tapping it adds it to the session', async () => {
    const { db, pomodoro } = setup();
    const id = pomodoro.start({ mode: 0, plannedMin: 25 })!;
    // iniziato 30 minuti fa: il tempo previsto è finito da 5 minuti
    db.run('UPDATE pomodoro_sessions SET start_time = ? WHERE uuid = ?', [
      stamp(new Date(Date.now() - 30 * 60 * 1000)),
      id,
    ]);
    expect(pomodoro.complete(id)).toBe(true);
    await renderIt();
    const chip = screen.getByTestId('done-overtime');
    expect(screen.getByTestId('done-extra')).toHaveTextContent(/^\+ 0[45]:\d\d$/);
    const before = pomodoro.lastCompleted()!.duration_seconds ?? 0;
    expect(before).toBe(25 * 60);
    await fireEvent.press(chip);
    const after = pomodoro.lastCompleted()!.duration_seconds ?? 0;
    expect(after).toBeGreaterThanOrEqual(before + 4 * 60);
    expect(mockChanged).toHaveBeenCalled();
  });

  test('coming from the Plan with only min, the length is set but nothing starts', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Analisi' })!;
    mockParams = { project: a, min: '40' };
    await renderIt();
    expect(pomodoro.active()).toBeNull();
    expect(screen.getByTestId('pomodoro-start')).toBeTruthy();
  });

  test('starts a 50 minute pomodoro on a project, remembers the choice, pauses and resumes', async () => {
    const { pomodoro, projects } = setup();
    const proj = projects.create({ name: 'Maths' })!;
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-dial'));
    await fireEvent.press(screen.getByTestId('dur-pomodoro-50'));
    await fireEvent.press(screen.getByTestId('dur-confirm'));
    await fireEvent.press(screen.getByTestId('pick-project'));
    await fireEvent.press(screen.getByTestId(`project-pick-${proj}`));
    await fireEvent.press(screen.getByTestId('pomodoro-start'));
    const s = pomodoro.active()!;
    expect(s).toMatchObject({ mode: 0, planned_duration_min: 50, project_uuid: proj });
    expect(mockUpdate).toHaveBeenCalledWith({ last_mode: 0, last_pomodoro_duration_min: 50 });
    await view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('pomodoro-clock').props.children).toMatch(/^(49:5\d|50:00)$/);
    await fireEvent.press(screen.getByTestId('pomodoro-pause'));
    expect(pomodoro.active()!.status).toBe('pausa');
    await view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('pomodoro-resume'));
    expect(pomodoro.active()!.status).toBeNull();
  });

  test('the clock keeps moving by itself while a timer runs (no taps, no re-render from outside)', async () => {
    jest.useRealTimers();
    jest.useFakeTimers();
    const { pomodoro } = setup();
    pomodoro.start({ mode: 0, plannedMin: 25 });
    await renderIt();
    const first = String(screen.getByTestId('pomodoro-clock').props.children);
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    const later = String(screen.getByTestId('pomodoro-clock').props.children);
    expect(later).not.toBe(first);
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(String(screen.getByTestId('pomodoro-clock').props.children)).toMatch(/^2[34]:\d\d$/);
  });

  test('opening it from a project starts on that project', async () => {
    const { pomodoro, projects } = setup();
    const proj = projects.create({ name: 'Maths' })!;
    mockParams = { project: proj };
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-start'));
    expect(pomodoro.active()).toMatchObject({ project_uuid: proj });
  });

  test('a stopwatch can start with no project', async () => {
    const { pomodoro } = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('mode-1'));
    await fireEvent.press(screen.getByTestId('pomodoro-start'));
    expect(pomodoro.active()).toMatchObject({ mode: 1, planned_duration_min: null });
    expect(mockUpdate).toHaveBeenCalledWith({ last_mode: 1 });
  });

  const openSession = (
    db: ReturnType<typeof setup>['db'],
    uuid: string,
    minutesAgo: number,
    extra: Record<string, unknown> = {},
  ) =>
    upsertRow(db, 'pomodoro_sessions', {
      uuid,
      mode: 1,
      start_time: stamp(new Date(Date.now() - minutesAgo * 60000)),
      end_time: null,
      status: null,
      resume_time: null,
      duration_seconds: 0,
      planned_duration_min: null,
      project_uuid: null,
      is_manual: 0,
      updated_at: null,
      ...extra,
    });

  test('stopping under a minute throws the session away at once, with a toast', async () => {
    const { pomodoro } = setup();
    const id = pomodoro.start({ mode: 1 })!;
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    expect(screen.queryByTestId('stop-choice')).toBeNull();
    expect(pomodoro.get(id)).toBeNull();
    expect(screen.getByTestId('pomodoro-toast')).toHaveTextContent(/discarded/i);
  });

  test('the stop choice is a popup: tapping outside keeps the timer running', async () => {
    const { db, pomodoro } = setup();
    openSession(db, 's1', 30);
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    expect(screen.getByTestId('stop-choice')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stop-choice-veil'));
    expect(screen.queryByTestId('stop-choice')).toBeNull();
    expect(pomodoro.get('s1')!.end_time).toBeNull();
  });

  test('a session under five minutes asks "save it?" after the choice: save keeps it, discard removes it', async () => {
    const { db, pomodoro } = setup();
    openSession(db, 's1', 2);
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-end'));
    expect(screen.getByTestId('short-choice')).toBeTruthy();
    expect(pomodoro.get('s1')!.end_time).toBeNull(); // ancora aperta finché non si decide
    await fireEvent.press(screen.getByTestId('short-choice-save'));
    expect(pomodoro.get('s1')).toMatchObject({ status: 'interrotto' });
    expect(screen.getByTestId('pomodoro-toast')).toHaveTextContent(/saved/i);

    openSession(db, 's2', 2);
    mockVersion += 1;
    await view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-end'));
    await fireEvent.press(screen.getByTestId('short-choice-discard'));
    expect(pomodoro.get('s2')).toBeNull();
  });

  test('discarding asks once more; cancel goes back to the running timer', async () => {
    const { db, pomodoro } = setup();
    openSession(db, 's1', 30);
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-discard'));
    expect(screen.getByTestId('discard-choice')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('discard-choice-cancel'));
    expect(pomodoro.get('s1')!.end_time).toBeNull();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-discard'));
    await fireEvent.press(screen.getByTestId('discard-choice-yes'));
    expect(pomodoro.get('s1')).toBeNull();
    expect(screen.getByTestId('pomodoro-toast')).toHaveTextContent(/discarded/i);
  });

  test('a long session stops straight into a break', async () => {
    const { db, pomodoro } = setup();
    openSession(db, 's1', 30);
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-stop'));
    await fireEvent.press(screen.getByTestId('stop-choice-break'));
    expect(pomodoro.get('s1')).toMatchObject({ status: 'interrotto' });
    expect(mockSettings.current_break).toMatchObject({ planned_duration_min: 5 });
  });

  test('a finished pomodoro offers a break, more time, or to close it', async () => {
    const { db, pomodoro } = setup();
    upsertRow(db, 'pomodoro_sessions', {
      uuid: 's2',
      mode: 0,
      start_time: '2030-01-01 10:00:00',
      end_time: '2030-01-01 10:25:00',
      status: 'completato',
      resume_time: null,
      duration_seconds: 1500,
      planned_duration_min: 25,
      project_uuid: null,
      is_manual: 0,
      updated_at: null,
    });
    await renderIt();
    expect(screen.getByTestId('done-length')).toHaveTextContent('25m');
    await fireEvent.press(screen.getByTestId('done-close'));
    expect(pomodoro.get('s2')!.status).toBe('archiviato');
  });

  test('the tasks note: write tasks, tick them, and choose what to do when the pomodoro ends', async () => {
    const { db, projects, tasks } = setup();
    const a = projects.create({ name: 'Thesis' })!;
    const old = tasks.create({ title: 'Old task of the project', project_uuid: a });
    mockParams = { project: a };
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomo-note-toggle'));
    expect(screen.getByText('Old task of the project')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('pomo-note-new'), 'Call Anna');
    await fireEvent.press(screen.getByTestId('pomo-note-add'));
    const fresh = tasks.ofProject(a).find((x) => x.title === 'Call Anna')!;
    expect(fresh.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fresh.due_time).toMatch(/^\d{2}:\d{2}$/);
    await fireEvent.press(screen.getByTestId(`pomo-note-${fresh.uuid}`));
    expect(tasks.get(fresh.uuid)!.is_done).toBe(1);

    // il pomodoro finisce: si chiede cosa fare; «elimina le spuntate» toglie solo quella
    upsertRow(db, 'pomodoro_sessions', {
      uuid: 's9',
      mode: 0,
      start_time: '2030-01-01 10:00:00',
      end_time: '2030-01-01 10:25:00',
      status: 'completato',
      resume_time: null,
      duration_seconds: 1500,
      planned_duration_min: 25,
      project_uuid: a,
      is_manual: 0,
      updated_at: null,
    });
    mockChanged();
    await view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('pomo-note-ask')).toBeTruthy();
    expect(screen.getByText(/1 of 2 ticked/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('pomo-note-del-done'));
    expect(tasks.get(fresh.uuid)).toBeNull();
    expect(tasks.get(old)).not.toBeNull();
    expect(screen.queryByTestId('pomo-note-ask')).toBeNull();
  });

  test('without a project the note starts empty and "keep them all" keeps the tasks', async () => {
    const { db, tasks } = setup();
    tasks.create({ title: 'Left from another day' });
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomo-note-toggle'));
    expect(screen.queryByText('Left from another day')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('pomo-note-new'), 'Only this session');
    await fireEvent.press(screen.getByTestId('pomo-note-add'));
    expect(screen.getByText('Only this session')).toBeTruthy();
    expect(tasks.list().find((x) => x.title === 'Only this session')!.project_uuid).toBeNull();
    // titolo vuoto: niente
    await fireEvent.press(screen.getByTestId('pomo-note-add'));
    expect(tasks.list()).toHaveLength(2);

    upsertRow(db, 'pomodoro_sessions', {
      uuid: 's8',
      mode: 0,
      start_time: '2030-01-01 10:00:00',
      end_time: '2030-01-01 10:25:00',
      status: 'completato',
      resume_time: null,
      duration_seconds: 1500,
      planned_duration_min: 25,
      project_uuid: null,
      is_manual: 0,
      updated_at: null,
    });
    mockChanged();
    await view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('pomo-note-keep'));
    expect(screen.queryByTestId('pomo-note-ask')).toBeNull();
    expect(tasks.list()).toHaveLength(2);
  });

  test('a break counts down and can be ended', async () => {
    setup();
    mockSettings = {
      ...DEFAULT_POMODORO_SETTINGS,
      current_break: {
        start_time: stamp(new Date(Date.now() - 60000)),
        planned_duration_min: 5,
        project_uuid: null,
      },
    };
    await renderIt();
    expect(screen.getByTestId('pomodoro-clock').props.children).toMatch(/^0[34]:\d\d$/);
    await fireEvent.press(screen.getByTestId('break-end'));
    expect(mockUpdate).toHaveBeenCalledWith({ current_break: null });
  });

  test('a break with an unreadable start time counts as over and never shows a NaN', async () => {
    setup();
    mockSettings = {
      ...DEFAULT_POMODORO_SETTINGS,
      current_break: { start_time: 'oggi', planned_duration_min: 5, project_uuid: null },
    };
    await renderIt();
    expect(screen.getByTestId('pomodoro-clock').props.children).toBe('00:00');
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  test('a break shows the drawing and one short tip; when it is over the tip goes away', async () => {
    setup();
    mockSettings = {
      ...DEFAULT_POMODORO_SETTINGS,
      current_break: {
        start_time: stamp(new Date(Date.now() - 60000)),
        planned_duration_min: 5,
        project_uuid: null,
      },
    };
    await renderIt();
    expect(screen.getByTestId('break-scene')).toBeTruthy();
    expect(screen.getByTestId('break-tip').props.children).toEqual(expect.any(String));
    expect(screen.getByTestId('break-tip').props.children).not.toMatch(/pausa_consiglio/);
  });

  test('a finished break has no tip', async () => {
    setup();
    mockSettings = {
      ...DEFAULT_POMODORO_SETTINGS,
      current_break: {
        start_time: stamp(new Date(Date.now() - 10 * 60000)),
        planned_duration_min: 5,
        project_uuid: null,
      },
    };
    await renderIt();
    expect(screen.queryByTestId('break-tip')).toBeNull();
    expect(screen.getByTestId('break-scene')).toBeTruthy();
  });

  const again = (view: Awaited<ReturnType<typeof renderIt>>) =>
    view.rerender(
      <ThemeProvider>
        <PomodoroScreen />
      </ThemeProvider>,
    );
  /** a tap on the ring at that minute of the turn */
  const turnTo = async (minute: number) => {
    const a = (minute / 60) * 2 * Math.PI;
    const [x, y] = [125 + 111 * Math.sin(a), 125 - 111 * Math.cos(a)];
    const e = {
      nativeEvent: {
        locationX: x,
        locationY: y,
        pageX: x,
        pageY: y,
        touches: [],
        changedTouches: [],
      },
      touchHistory: {
        touchBank: [
          {
            touchActive: true,
            startPageX: x,
            startPageY: y,
            startTimeStamp: 0,
            currentPageX: x,
            currentPageY: y,
            currentTimeStamp: 1,
            previousPageX: x,
            previousPageY: y,
            previousTimeStamp: 0,
          },
        ],
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 0,
        mostRecentTimeStamp: 1,
      },
    };
    const ring = screen.getByTestId('turn-ring');
    expect(ring.props.onStartShouldSetResponder(e)).toBe(true);
    await act(async () => ring.props.onResponderGrant(e));
    await act(async () => ring.props.onResponderRelease(e));
  };

  test('a new length is set with the ring; held down, a length changes or goes away, built-in ones too', async () => {
    const { pomodoro } = setup();
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-dial'));
    await fireEvent.press(screen.getByTestId('dur-add-pomodoro'));
    await turnTo(40);
    expect(screen.getByTestId('turn-value')).toHaveTextContent('40m');
    await fireEvent.press(screen.getByTestId('ring-save'));
    expect(pomodoro.presets('pomodoro')).toEqual([25, 40, 50]);
    await again(view);
    expect(screen.getByTestId('dur-pomodoro-40').props.accessibilityState.selected).toBe(true);
    // 25 becomes 35
    await fireEvent(screen.getByTestId('dur-pomodoro-25'), 'longPress');
    await turnTo(35);
    await fireEvent.press(screen.getByTestId('ring-save'));
    expect(mockSettings.prefs.hideF).toEqual([25]);
    await again(view);
    expect(screen.queryByTestId('dur-pomodoro-25')).toBeNull();
    expect(screen.getByTestId('dur-pomodoro-35')).toBeTruthy();
    await fireEvent(screen.getByTestId('dur-pomodoro-40'), 'longPress');
    await fireEvent.press(screen.getByTestId('ring-remove'));
    expect(pomodoro.presets('pomodoro')).toEqual([25, 35, 50]);
  });

  test('«always» keeps the lengths for that project, and leaves the usual ones as they were', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'LeetCode' })!;
    mockParams = { project: a };
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-dial'));
    await fireEvent.press(screen.getByTestId('dur-pomodoro-50'));
    await fireEvent.press(screen.getByTestId('dur-pausa-10'));
    await fireEvent.press(screen.getByTestId('dur-always'));
    await fireEvent.press(screen.getByTestId('dur-confirm'));
    expect(mockSettings.prefs.len).toEqual({ [a]: [50, 10] });
    expect(mockSettings.last_pomodoro_duration_min).toBe(25);
    await again(view);
    expect(screen.getByTestId('pomodoro-clock')).toHaveTextContent('50:00');
    await fireEvent.press(screen.getByTestId('pomodoro-start'));
    expect(pomodoro.active()).toMatchObject({ planned_duration_min: 50 });
    expect(mockSettings.last_pomodoro_duration_min).toBe(25);
  });

  test('«until»: the timer is as long as needed, only this time', async () => {
    const { pomodoro } = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-dial'));
    await fireEvent.press(screen.getByTestId('dur-until-1'));
    await fireEvent.press(screen.getByTestId('dur-confirm'));
    expect(screen.getByTestId('pomodoro-sub')).toHaveTextContent(/^until \d\d:(00|15|30|45)$/);
    await fireEvent.press(screen.getByTestId('pomodoro-start'));
    const s = pomodoro.active()!;
    expect(s.planned_duration_min).toBeGreaterThanOrEqual(24);
    expect(s.planned_duration_min).toBeLessThanOrEqual(41);
    expect(mockSettings.last_pomodoro_duration_min).toBe(25);
  });

  test('«I started earlier»: the timer has already run for that long', async () => {
    const { pomodoro } = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-early'));
    await fireEvent.press(screen.getByTestId('early-more'));
    expect(screen.getByTestId('early-ago')).toHaveTextContent('15m ago');
    await fireEvent.press(screen.getByTestId('early-start'));
    const s = pomodoro.active()!;
    expect(Math.round(elapsedSeconds(s, Date.now()) / 60)).toBe(15);
  });

  test('the projects studied last start with one tap, each with its own length', async () => {
    const { db, pomodoro, projects } = setup();
    const a = projects.create({ name: 'LeetCode' })!;
    const b = projects.create({ name: 'English' })!;
    for (const [uuid, p, min, h] of [
      ['r1', a, 50, '08'],
      ['r2', b, 25, '09'],
    ] as const)
      upsertRow(db, 'pomodoro_sessions', {
        uuid,
        mode: 0,
        start_time: `2026-01-05 ${h}:00:00`,
        end_time: `2026-01-05 ${h}:50:00`,
        status: 'archiviato',
        resume_time: null,
        duration_seconds: min * 60,
        planned_duration_min: min,
        project_uuid: p,
        is_manual: 0,
        updated_at: null,
      });
    await renderIt();
    expect(screen.getByTestId(`todo-${b}`)).toHaveTextContent(/English/);
    await fireEvent.press(screen.getByTestId(`todo-start-${a}`));
    expect(pomodoro.active()).toMatchObject({ project_uuid: a, planned_duration_min: 50 });
    expect(mockSettings.last_pomodoro_duration_min).toBe(25);
  });

  test('to do today: what repeats and the calendar, with what is already done', async () => {
    const { db, projects, pomodoro } = setup();
    const english = projects.create({ name: 'English' })!;
    const listening = projects.create({ name: 'listening', parent: english })!;
    const notes = projects.create({ name: 'Notes' })!;
    const old = projects.create({ name: 'LeetCode' })!;
    const plan = new PlanRepo(db, 7);
    Object.assign(mockServices as object, { plan });
    const today = stamp(new Date()).slice(0, 10);
    const session = (uuid: string, project: string, day: string, min: number) =>
      upsertRow(db, 'pomodoro_sessions', {
        uuid,
        mode: 0,
        start_time: `${day} 00:00:01`,
        end_time: `${day} 00:30:00`,
        status: 'archiviato',
        resume_time: null,
        duration_seconds: min * 60,
        planned_duration_min: 50,
        project_uuid: project,
        is_manual: 0,
        updated_at: null,
      });
    session('s1', old, '2026-01-05', 50);
    // nothing to do: the projects studied last
    const view = await renderIt();
    expect(screen.getByTestId('todo-title')).toHaveTextContent('Go on with');
    expect(screen.getByLabelText('Start LeetCode, 50m')).toBeTruthy();
    plan.saveRepeat(listening, Array(7).fill(20), null, null);
    plan.dayMinutes(notes, today, 40);
    session('s2', listening, today, 8);
    mockVersion += 1;
    await again(view);
    expect(screen.getByTestId('todo-title')).toHaveTextContent('To do today');
    expect(screen.queryByTestId(`todo-${old}`)).toBeNull();
    expect(screen.getByTestId(`todo-${listening}`)).toHaveTextContent(
      'listeningevery day, 8 of 20 min12m',
    );
    expect(screen.getByTestId(`todo-${notes}`)).toHaveTextContent('Noteson the calendar40m');
    // the block of the calendar, only for today
    await fireEvent.press(screen.getByTestId(`todo-${notes}`));
    await fireEvent.press(screen.getByTestId('today-more'));
    await fireEvent.press(screen.getByTestId('today-done'));
    expect(plan.toDo(today).find((d) => d.project === notes)).toMatchObject({ goal: 45 });
    await fireEvent.press(screen.getByTestId(`todo-start-${listening}`));
    expect(pomodoro.active()).toMatchObject({ project_uuid: listening, planned_duration_min: 12 });
    expect(mockSettings.last_pomodoro_duration_min).toBe(25);
    db.run('DELETE FROM pomodoro_sessions WHERE end_time IS NULL');
    session('s2', listening, today, 18);
    mockVersion += 1;
    await again(view);
    expect(screen.getByTestId(`todo-done-${listening}`)).toBeTruthy();
    expect(screen.queryByTestId(`todo-start-${listening}`)).toBeNull();
  });

  test('what repeats: add a project on some days, change it, skip today, stop it', async () => {
    const { db, projects } = setup();
    const english = projects.create({ name: 'English' })!;
    const listening = projects.create({ name: 'listening', parent: english })!;
    const plan = new PlanRepo(db, 7);
    Object.assign(mockServices as object, { plan });
    const today = stamp(new Date()).slice(0, 10);
    const weekday = (new Date().getDay() + 6) % 7;
    const other = (weekday + 1) % 7;
    const act_ = (id: string, actionName: string) =>
      fireEvent(screen.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName } });
    const view = await renderIt();
    const refresh = async () => {
      mockVersion += 1;
      await again(view);
    };
    await fireEvent.press(screen.getByTestId('todo-add'));
    expect(screen.queryByTestId(`which-${listening}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`which-open-${english}`));
    await fireEvent.press(screen.getByTestId(`which-${listening}`));
    expect(screen.getByTestId('glass-sub')).toHaveTextContent('English. Tap a day, or drag it up');
    expect(screen.getByTestId('days-sentence')).toHaveTextContent('Choose a day');
    await act_('week-day-0', 'activate');
    await act_('week-day-0', 'increment');
    expect(screen.getByTestId('days-sentence')).toHaveTextContent('Every Monday, 30m');
    await fireEvent.press(screen.getByTestId('days-same'));
    expect(screen.getByTestId('days-sentence')).toHaveTextContent('Every day, 30m');
    await act_(`week-day-${other}`, 'activate');
    await fireEvent.press(screen.getByTestId('days-add'));
    const week = Array(7).fill(30);
    week[other] = 0;
    expect(plan.repeats()).toEqual([{ project: listening, week, until: null, skip: null }]);
    await refresh();

    // the goal of today, saved touching outside
    await fireEvent.press(screen.getByTestId(`todo-${listening}`));
    await act_(`week-day-${weekday}`, 'increment');
    await fireEvent.press(screen.getByTestId('repeat-until'));
    await fireEvent.press(screen.getByTestId('until-month'));
    await fireEvent.press(screen.getByTestId('glass-out'));
    expect(plan.toDo(today)[0]).toMatchObject({ goal: 35 });
    expect(plan.repeats()[0]!.until! > today).toBe(true);
    await refresh();

    await fireEvent.press(screen.getByTestId(`todo-${listening}`));
    await fireEvent.press(screen.getByTestId('repeat-skip'));
    expect(plan.toDo(today)).toEqual([]);
    await refresh();

    // from the list every window goes back to the list
    await fireEvent.press(screen.getByTestId('todo-title'));
    await fireEvent.press(screen.getByTestId(`repeat-${listening}`));
    await fireEvent.press(screen.getByTestId('repeat-skip'));
    await fireEvent.press(screen.getByTestId('repeat-done'));
    expect(plan.toDo(today)).toHaveLength(1);
    await fireEvent.press(screen.getByTestId(`repeat-${listening}`));
    await fireEvent.press(screen.getByTestId('repeat-stop'));
    expect(plan.repeats()).toEqual([]);
    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
  });

  test('a forgotten pause asks how it went', async () => {
    const { db, pomodoro } = setup();
    openSession(db, 's1', 42, {
      mode: 0,
      planned_duration_min: 50,
      status: 'pausa',
      duration_seconds: 600,
      resume_time: stamp(new Date(Date.now() - 32 * 60000)),
    });
    const view = await renderIt();
    expect(screen.getByTestId('pomodoro-forgotten')).toHaveTextContent(/Paused for 32m/);
    expect(screen.queryByTestId('pomodoro-stop')).toBeNull();
    await fireEvent.press(screen.getByTestId('forgotten-count'));
    expect(pomodoro.get('s1')).toMatchObject({ status: null });
    expect(Math.round(pomodoro.get('s1')!.duration_seconds / 60)).toBe(42);
    db.run(
      "UPDATE pomodoro_sessions SET status = 'pausa', duration_seconds = 600, resume_time = ? WHERE uuid = 's1'",
      [stamp(new Date(Date.now() - 32 * 60000))],
    );
    mockVersion += 1;
    await again(view);
    await fireEvent.press(screen.getByTestId('forgotten-end'));
    expect(pomodoro.get('s1')).toMatchObject({ status: 'interrotto', duration_seconds: 600 });
  });

  test('goal and reminders are kept', async () => {
    setup();
    const view = await renderIt();
    await fireEvent.press(screen.getByTestId('pomodoro-goal'));
    await fireEvent.press(screen.getByTestId('goal-more'));
    await again(view);
    expect(screen.getByTestId('goal-value')).toHaveTextContent('2h 30m');
    await fireEvent.press(screen.getByTestId('goal-nStill'));
    expect(mockSettings.prefs).toMatchObject({ goal: 150, nStill: false });
  });

  test('the project sheet searches, and creates a project on the fly and links it', async () => {
    const { projects } = setup();
    projects.create({ name: 'Maths' });
    await renderIt();
    await fireEvent.press(screen.getByTestId('pick-project'));
    await fireEvent.changeText(screen.getByTestId('project-search'), 'zzz');
    await fireEvent.press(screen.getByTestId('project-new'));
    await fireEvent.press(screen.getByTestId('project-new-save'));
    const made = projects.all().find((x) => x.name === 'zzz');
    expect(made).toBeTruthy();
    expect(mockChanged).toHaveBeenCalled();
  });

  test('three views while it runs: ring, hourglass without the time, big time', async () => {
    const { pomodoro } = setup();
    pomodoro.start({ mode: 0, plannedMin: 25 });
    const view = await renderIt();
    expect(screen.getByTestId('pomodoro-ring')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('pomodoro-view'));
    expect(mockUpdate).toHaveBeenLastCalledWith({ last_display_style: 'clessidra' });
    await again(view);
    expect(screen.getByTestId('hourglass')).toBeTruthy();
    expect(screen.queryByTestId('pomodoro-clock')).toBeNull();
    expect(screen.queryByText(/until/)).toBeNull();
    await fireEvent.press(screen.getByTestId('pomodoro-view'));
    await again(view);
    expect(screen.queryByTestId('hourglass')).toBeNull();
    expect(screen.getByTestId('pomodoro-clock')).toHaveTextContent(/^2[45]:\d\d$/);
    // the buttons go away by themselves, a tap brings them back
    await act(async () => {
      jest.advanceTimersByTime(6000);
    });
    await act(async () => undefined);
    await fireEvent.press(screen.getByTestId('pomodoro-wake'));
    expect(screen.queryByTestId('pomodoro-wake')).toBeNull();
    await fireEvent.press(screen.getByTestId('pomodoro-view'));
    expect(mockUpdate).toHaveBeenLastCalledWith({ last_display_style: 'cerchio' });
  });
});
