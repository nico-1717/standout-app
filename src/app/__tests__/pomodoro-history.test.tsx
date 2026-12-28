import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { addDays, monday, monthStart } from '@/features/pomodoro/historyLogic';
import { historyPrefs } from '@/features/pomodoro/historyPrefs';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { localToday } from '@/features/tasks/groups';

import PomodoroHistory from '../pomodoro-history';

let mockServices: unknown;
let mockVersion = 0;
const mockChanged = jest.fn(() => {
  mockVersion += 1;
  mockDraw.forEach((set) => set(mockVersion));
});

const mockWritten: { name: string; data: unknown }[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string;
    name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
      this.uri = `file:///cache/${name}`;
    }
    exists = true;
    create() {}
    write(data: unknown) {
      mockWritten.push({ name: this.name, data });
    }
    delete() {}
  },
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));

let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush, dismissTo: mockDismissTo }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// as in the app: what is written draws the page again
const mockDraw = new Set<(v: number) => void>();
jest.mock('@/core/app/AppProvider', () => {
  const { useEffect, useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useApp: () => {
      const [version, set] = useState(0);
      useEffect(() => {
        mockDraw.add(set);
        return () => void mockDraw.delete(set);
      }, []);
      return { services: mockServices, version, changed: mockChanged };
    },
  };
});

function setup() {
  mockVersion = 0;
  mockParams = {};
  const db = memoryDb();
  migrate(db);
  const pomodoro = new PomodoroRepo(db, 7);
  const projects = new ProjectsRepo(db);
  mockServices = { db, pomodoro, projects };
  return { db, pomodoro, projects };
}
const renderIt = () =>
  render(
    <ThemeProvider>
      <PomodoroHistory />
    </ThemeProvider>,
  );

const row = (id: string) => screen.getByTestId(`hist-row-${id}`);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const today = localToday();
const ago = (n: number) => addDays(today, -n);

describe('Pomodoro history', () => {
  beforeEach(() => jest.clearAllMocks());

  test('the list goes by weeks: this one open, the older ones closed with their total', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Polimi' })!;
    const k = projects.create({ name: 'Physics', parent: a })!;
    const now = pomodoro.addManual({ day: today, from: '09:00', to: '09:30', projectUuid: k })!;
    const old = pomodoro.addManual({ day: ago(14), from: '09:00', to: '10:10', projectUuid: a })!;
    await renderIt();
    expect(screen.getByTestId('hist-title')).toHaveTextContent('All pomodoros');
    expect(row(now)).toHaveTextContent('PhysicsPolimi30m09:00 – 09:30');
    const week = monday(ago(14));
    expect(screen.queryByTestId(`hist-row-${old}`)).toBeNull();
    expect(screen.getByTestId(`hist-week-total-${week}`)).toHaveTextContent('1h 10m');
    await press(`hist-week-${week}`);
    expect(row(old)).toBeTruthy();
  });

  test('day, week, month and projects; the last view is remembered', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'Polimi' })!;
    const k = projects.create({ name: 'Physics', parent: a })!;
    const e = projects.create({ name: 'Exercises', parent: k })!;
    const id = pomodoro.addManual({ day: today, from: '09:00', to: '09:30', projectUuid: e })!;
    pomodoro.addManual({ day: ago(60), from: '09:00', to: '09:30', projectUuid: k });
    const first = await renderIt();
    await press('hist-view-day');
    expect(screen.getByTestId(`hist-block-${id}`)).toHaveTextContent(
      /Exercises30m · 09:00 – 09:30/,
    );
    expect(screen.getByTestId('day-total')).toHaveTextContent('30m');
    await press('day-prev');
    expect(screen.queryByTestId(`hist-block-${id}`)).toBeNull();
    await press('day-next');
    // the days go back at least a year
    const days = screen.getByTestId('day-strip').props.data as string[];
    expect(days[0]! <= ago(364)).toBe(true);
    expect(days).toContain(today);
    await press('hist-view-week');
    expect(screen.getByTestId('week-total')).toHaveTextContent('30m');
    await press('week-prev');
    expect(screen.getByTestId('week-total')).toHaveTextContent('0m');
    await press('hist-view-month');
    await press('hist-view-projects');
    // Polimi › Physics › Exercises: each inside the other, down to the session
    expect(screen.getByTestId(`group-${a}`)).toHaveTextContent('Polimi30m');
    expect(screen.getByTestId(`group-${k}`)).toHaveTextContent('Physics30m');
    expect(row(id)).toHaveTextContent(/09:00 – 09:3030m$/);
    await press(`group-${k}`);
    expect(screen.queryByTestId(`group-${e}`)).toBeNull();
    await press(`group-${k}`);
    expect(screen.getByTestId(`group-${e}`)).toHaveTextContent('Exercises30m');
    await press('projects-span');
    await press('span-all');
    expect(screen.getByTestId(`group-${k}`)).toHaveTextContent('Physics1h 0m');
    await first.unmount();
    await renderIt();
    expect(screen.getByTestId('projects-span')).toBeTruthy();
  });

  test('the search understands a project and a day; each can be taken away', async () => {
    const { pomodoro, projects } = setup();
    const k = projects.create({ name: 'Physics' })!;
    const a = pomodoro.addManual({ day: today, from: '09:00', to: '09:30', projectUuid: k })!;
    const b = pomodoro.addManual({ day: ago(30), from: '09:00', to: '09:30', projectUuid: k })!;
    const c = pomodoro.addManual({ day: today, from: '11:00', to: '11:30' })!;
    await renderIt();
    await fireEvent.changeText(screen.getByTestId('hist-search'), 'physics today');
    expect(screen.getByTestId('found-count')).toHaveTextContent('1 session');
    expect(row(a)).toBeTruthy();
    expect(screen.queryByTestId(`hist-row-${c}`)).toBeNull();
    await press('chip-q-date');
    expect(screen.getByTestId('hist-search').props.value).toBe('physics');
    expect(row(b)).toBeTruthy();
    await press('hist-search-clear');
    expect(row(c)).toBeTruthy();
  });

  test('the filter counts while one chooses; a view can be saved, used and deleted', async () => {
    const { db, pomodoro, projects } = setup();
    const k = projects.create({ name: 'Physics' })!;
    const a = pomodoro.addManual({ day: today, from: '09:00', to: '09:20', projectUuid: k })!;
    const b = pomodoro.addManual({ day: today, from: '10:00', to: '11:20', projectUuid: k })!;
    const c = pomodoro.addManual({ day: today, from: '12:00', to: '12:20' })!;
    await renderIt();
    await press('hist-filter');
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('3 sessions · 2h 0m');
    expect(screen.getByTestId(`filter-project-${k}`)).toHaveTextContent('Physics2');
    await press(`filter-project-${k}`);
    await press('length-u30');
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('1 session · 20m');
    await press('filter-views');
    await fireEvent.changeText(screen.getByTestId('view-name'), 'Short physics');
    await press('view-save');
    expect(historyPrefs.saved(db)).toHaveLength(1);
    await press('views-done');
    await press('filter-done');
    expect(screen.getByTestId('hist-filter-count')).toHaveTextContent('2');
    expect(row(a)).toBeTruthy();
    expect(screen.queryByTestId(`hist-row-${b}`)).toBeNull();
    await press('hist-reset');
    expect(row(c)).toBeTruthy();
    await press('hist-filter');
    await press('filter-views');
    await press('view-Short physics');
    await press('views-edit');
    await press('view-Short physics');
    expect(historyPrefs.saved(db)).toEqual([]);
    await press('views-done');
    // the filters it put on are still on
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('1 session · 20m');
    await press('filter-reset');
    await press('when-custom');
    await press(`cal-${monthStart(today)}`);
    await press(`cal-${today}`);
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('3 sessions · 2h 0m');
  });

  test('to check: the project proposed, another one, and the session the app had to stop', async () => {
    const { db, pomodoro, projects } = setup();
    const k = projects.create({ name: 'Physics' })!;
    const e = projects.create({ name: 'English' })!;
    pomodoro.addManual({ day: today, from: '08:00', to: '08:30', projectUuid: k });
    const a = pomodoro.addManual({ day: today, from: '09:00', to: '09:30' })!;
    const b = pomodoro.addManual({ day: today, from: '10:00', to: '10:30' })!;
    const c = pomodoro.addManual({ day: today, from: '11:00', to: '11:50', projectUuid: e })!;
    db.run('UPDATE pomodoro_sessions SET is_manual = 2 WHERE uuid = ?', [c]);
    await renderIt();
    expect(screen.getByTestId('hist-check')).toHaveTextContent('3 to check');
    await press('hist-check');
    expect(screen.getByTestId(`check-guess-${a}`)).toHaveTextContent('It was Physics');
    await press(`check-guess-${a}`);
    expect(pomodoro.get(a)!.project_uuid).toBe(k);
    await press(`check-other-${b}`);
    await press(`project-pick-${e}`);
    expect(pomodoro.get(b)!.project_uuid).toBe(e);
    await press(`check-ok-${c}`);
    expect(pomodoro.get(c)!.is_manual).toBe(1);
    expect(screen.queryByTestId('hist-check')).toBeNull();
  });

  const setTime = (h: number, m: number) =>
    fireEvent(screen.getByTestId('draft-wheel'), 'valueChange', {}, new Date(2030, 0, 1, h, m));

  test('a new session is ready: the last 25 minutes; a project, then Add', async () => {
    const { pomodoro, projects } = setup();
    const proj = projects.create({ name: 'Physics' })!;
    await renderIt();
    await press('hist-add');
    expect(screen.getByTestId('draft-length')).toHaveTextContent('25m');
    expect(screen.getByTestId('draft-project-note')).toHaveTextContent('No project');
    expect(screen.queryByTestId('draft-reset')).toBeNull();
    await press('draft-project-more');
    await press(`project-pick-${proj}`);
    await press('draft-save');
    const [s] = pomodoro.history({});
    expect(s).toMatchObject({ duration_seconds: 1500, project_uuid: proj, is_manual: 1, mode: 0 });
    expect(screen.queryByTestId('session-sheet')).toBeNull();
  });

  test('added from a project, from the filter or from the timer: the project is already chosen', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Physics' })!;
    const b = projects.create({ name: 'English' })!;
    const chosen = (id: string) =>
      screen.getByTestId(`pill-${id}`).props.accessibilityState.selected as boolean;
    mockParams = { project: a };
    const fromProject = await renderIt();
    expect(screen.getByTestId('hist-title')).toHaveTextContent('Pomodoros · Physics');
    await press('hist-add');
    expect(chosen(a)).toBe(true);
    await fromProject.unmount();

    mockParams = { timer: a };
    await renderIt();
    await press('hist-add');
    expect(chosen(a)).toBe(true);
    expect(screen.getByTestId('draft-project-note')).toHaveTextContent('from the timer');
    await press('draft-cancel');
    await press('hist-filter');
    await press('filter-project-more');
    await press(`project-pick-${b}`);
    await press('filter-done');
    await press('hist-add');
    expect(chosen(b)).toBe(true);
  });

  test('the same hours on many days; the ones that overlap can be skipped', async () => {
    const { pomodoro } = setup();
    // in the middle of the month, whatever day the tests run
    const m = addDays(monthStart(today), -20).slice(0, 8);
    pomodoro.addManual({ day: `${m}12`, from: '09:10', to: '09:40' });
    await renderIt();
    await press('hist-add');
    await press('draft-start');
    await setTime(9, 0);
    await press('draft-many');
    await press('month-prev');
    await press(`cal-${m}11`);
    await press(`cal-${m}12`);
    await press(`cal-${m}13`);
    expect(screen.getByTestId('draft-save')).toHaveTextContent('Add 4');
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('4 sessions · 1h 40m');
    await press(`skip-${m}12`);
    await press('draft-save');
    expect(pomodoro.history({}).map((s) => s.start_time)).toEqual([
      // the day offered: just after midnight it is still yesterday
      expect.stringMatching(/ 09:00:00$/),
      `${m}13 09:00:00`,
      `${m}12 09:10:00`,
      `${m}11 09:00:00`,
    ]);
  });

  test('a correction saves by itself; Reset puts back everything, measured seconds included', async () => {
    const { db, pomodoro, projects } = setup();
    const proj = projects.create({ name: 'Physics' })!;
    const id = pomodoro.addManual({ day: ago(1), from: '14:00', to: '14:50' })!;
    // as the timer writes it
    db.run(
      `UPDATE pomodoro_sessions SET start_time = ?, end_time = ?,
         duration_seconds = 3002, planned_duration_min = 50, status = 'completato', is_manual = 0 WHERE uuid = ?`,
      [`${ago(1)} 14:00:12`, `${ago(1)} 14:50:14`, id],
    );
    const before = pomodoro.get(id)!;
    mockParams = { edit: id };
    await renderIt();
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent('Saves by itself');
    expect(screen.getByTestId('draft-reset').props.accessibilityState.disabled).toBe(true);

    // only the project: the measured times stay, and it does not become «manual»
    await press('draft-project-more');
    await press(`project-pick-${proj}`);
    expect(pomodoro.get(id)).toMatchObject({ ...before, project_uuid: proj });
    expect(screen.getByTestId('sheet-sub')).toHaveTextContent(/^Saved at \d\d:\d\d:\d\d$/);

    // a new start moves the end, a new end changes the length
    await press('draft-start');
    await setTime(13, 0);
    expect(pomodoro.get(id)).toMatchObject({
      start_time: `${ago(1)} 13:00:00`,
      end_time: `${ago(1)} 13:50:00`,
      is_manual: 1,
    });
    await press('draft-end');
    await setTime(14, 15);
    expect(pomodoro.get(id)!.duration_seconds).toBe(75 * 60);
    await press('draft-minus');
    expect(pomodoro.get(id)!.duration_seconds).toBe(70 * 60);
    await press('draft-day-next');
    expect(pomodoro.get(id)!.start_time).toBe(`${today} 13:00:00`);
    expect(screen.getByTestId('draft-day-next').props.accessibilityState.disabled).toBe(true);

    await press('draft-reset');
    expect(pomodoro.get(id)).toMatchObject({ ...before });
    expect(screen.getByTestId('draft-reset').props.accessibilityState.disabled).toBe(true);
    await press('draft-done');
    expect(screen.queryByTestId('session-sheet')).toBeNull();
  });

  test('on the day: dragging moves it in steps of five minutes and writes only when it is left', async () => {
    const { pomodoro } = setup();
    const id = pomodoro.addManual({ day: today, from: '14:00', to: '14:50' })!;
    mockParams = { edit: id };
    await renderIt();
    await press('draft-tab-day');
    let clock = 1;
    const touch = (y: number, active = true) => {
      clock += 1;
      const one = { pageX: 9, pageY: y, identifier: 0, timestamp: clock };
      return {
        nativeEvent: { touches: active ? [one] : [], changedTouches: [one], pageX: 9, pageY: y },
        touchHistory: {
          touchBank: [
            {
              touchActive: active,
              startPageX: 9,
              startPageY: 300,
              startTimeStamp: 1,
              currentPageX: 9,
              currentPageY: y,
              currentTimeStamp: clock,
              previousPageX: 9,
              previousPageY: 300,
              previousTimeStamp: clock - 1,
            },
          ],
          numberActiveTouches: active ? 1 : 0,
          indexOfSingleActiveTouch: active ? 0 : -1,
          mostRecentTimeStamp: clock,
        },
      } as never;
    };
    const drag = async (testID: string, dy: number) => {
      const get = () => screen.getByTestId(testID).props as Record<string, (e: never) => unknown>;
      await act(async () => {
        get().onResponderGrant!(touch(300));
      });
      await act(async () => {
        get().onResponderMove!(touch(300 + dy));
      });
      const middle = pomodoro.get(id)!.start_time;
      await act(async () => {
        get().onResponderRelease!(touch(300 + dy, false));
      });
      return middle;
    };
    expect(await drag('line-block', -66)).toBe(`${today} 14:00:00`);
    expect(pomodoro.get(id)!.start_time).toBe(`${today} 13:00:00`);
    await drag('line-bottom', 11);
    expect(pomodoro.get(id)!.duration_seconds).toBe(3600);
    expect(screen.getByTestId('line-hours')).toHaveTextContent('13:00 – 14:00');
  });

  test('deleting from the correction asks once', async () => {
    const { pomodoro } = setup();
    const id = pomodoro.addManual({ day: today, from: '09:00', to: '09:30' })!;
    await renderIt();
    await fireEvent.press(row(id));
    await press('draft-delete');
    expect(pomodoro.get(id)).not.toBeNull();
    await press('confirm-yes');
    expect(pomodoro.get(id)).toBeNull();
    expect(screen.queryByTestId('hist-sheet')).toBeNull();
  });

  test('several together: project, day, start and length; Reset; delete', async () => {
    const { pomodoro, projects } = setup();
    const proj = projects.create({ name: 'Chem' })!;
    const a = pomodoro.addManual({ day: today, from: '08:00', to: '08:30' })!;
    const b = pomodoro.addManual({ day: today, from: '10:00', to: '10:30' })!;
    const was = [pomodoro.get(a), pomodoro.get(b)];
    await renderIt();
    await press('hist-menu');
    await press('hist-select');
    expect(screen.getByTestId('pick-edit').props.accessibilityState.disabled).toBe(true);
    await press('pick-all');
    expect(screen.getByTestId('pick-count')).toHaveTextContent('2 selected');
    await press('pick-edit');
    await press('many-project');
    await press(`project-pick-${proj}`);
    await press('many-shift-plus');
    await press('many-stretch-minus');
    await press('many-date');
    await press(`cal-${monthStart(today)}`);
    const first = monthStart(today);
    expect(pomodoro.get(b)).toMatchObject({
      start_time: `${first} 10:05:00`,
      duration_seconds: 1500,
      project_uuid: proj,
    });
    expect(screen.getByTestId(`many-now-${a}`)).toHaveTextContent(/Chem08:05 – 08:30$/);
    await press('many-reset');
    expect([pomodoro.get(a), pomodoro.get(b)]).toEqual(was);
    await press('many-delete');
    await press('confirm-no');
    expect(pomodoro.get(a)).not.toBeNull();
    await press('pick-delete');
    await press('confirm-yes');
    expect(pomodoro.history({})).toEqual([]);
    expect(screen.getByTestId('hist-title')).toBeTruthy();
  });

  test('only one selected: «Edit» is its correction', async () => {
    const { pomodoro } = setup();
    const id = pomodoro.addManual({ day: today, from: '09:00', to: '09:30' })!;
    await renderIt();
    await press('hist-menu');
    await press('hist-select');
    await fireEvent.press(row(id));
    await press('pick-edit');
    expect(screen.getByTestId('draft-done')).toBeTruthy();
  });

  test('opened from a project: only it and its sub-projects, and a button that starts a pomodoro', async () => {
    const { pomodoro, projects } = setup();
    const a = projects.create({ name: 'A' })!;
    const k = projects.create({ name: 'K', parent: a })!;
    const o = projects.create({ name: 'X' })!;
    const add = (from: string, p: string) =>
      pomodoro.addManual({ day: today, from: `${from}:00`, to: `${from}:30`, projectUuid: p })!;
    const [sa, sk, so] = [add('08', a), add('09', k), add('10', o)];
    mockParams = { project: a };
    await renderIt();
    expect(row(sa!)).toBeTruthy();
    expect(row(sk!)).toBeTruthy();
    expect(screen.queryByTestId(`hist-row-${so}`)).toBeNull();
    expect(screen.queryByTestId('hist-did')).toBeNull();
    // the button is there in every view
    for (const v of ['day', 'week', 'month', 'projects', 'list']) {
      await press(`hist-view-${v}`);
      expect(screen.getByTestId('hist-go')).toBeTruthy();
    }
    await press('hist-go');
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/pomodoro',
      params: { project: a, auto: '1' },
    });
  });

  test('with minutes still to do today it starts that long, or they are written as already done', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'A' })!;
    mockParams = { project: a, min: '90' };
    await renderIt();
    expect(screen.getByTestId('hist-go')).toHaveTextContent('Start a pomodoro, 1h 30m');
    await press('hist-go');
    expect(mockDismissTo).toHaveBeenLastCalledWith({
      pathname: '/pomodoro',
      params: { project: a, min: '90', auto: '1' },
    });
    await press('hist-did');
    expect(screen.getAllByText(/1h 30m/).length).toBeGreaterThan(1);
  });

  test('without a project there is no start button, and an empty history says so', async () => {
    setup();
    await renderIt();
    expect(screen.queryByTestId('hist-go')).toBeNull();
    expect(screen.getByTestId('hist-empty')).toBeTruthy();
  });

  test('import opens its page; export asks for the format and shares the whole history', async () => {
    const { pomodoro } = setup();
    pomodoro.addManual({ day: today, from: '09:00', to: '09:30' });
    mockWritten.length = 0;
    await renderIt();
    await press('hist-menu');
    await press('hist-import');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/pomodoro-import'));
    await press('hist-menu');
    await press('hist-export');
    await press('export-xlsx');
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(mockWritten[0]!.name).toMatch(/^Pomodoro_record_\d{8}\.xlsx$/);
    await press('hist-menu');
    await press('hist-export');
    await press('export-csv');
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(2));
    expect(mockWritten[1]!.name).toMatch(/\.csv$/);
    expect(String(mockWritten[1]!.data)).toContain('Date,StartTime,EndTime,Type,Title');
  });
});
