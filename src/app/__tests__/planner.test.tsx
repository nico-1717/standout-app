import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Alert, Keyboard } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import type { SqlDb } from '@/core/db/sqldb';
import { migrate } from '@/core/db/migrations';
import i18n from '@/core/i18n';
import { setState } from '@/core/sync/engine';
import { upsertRow } from '@/core/sync/rows';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { addDaysIso, addMonths, mondayOf } from '@/features/planner/dates';
import { weekPhraseId } from '@/features/planner/phrases';
import { PlannerRepo } from '@/features/planner/repo';
import { SmartPendingStore } from '@/features/planner/smartPending';
import { localToday } from '@/features/tasks/groups';

import PlannerScreen from '../(tabs)/planner';

let mockStyle: 'standard' | 'paper' = 'standard';
let mockServices: unknown;
let mockVersion = 0;
let mockZoom = 'm30';
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});

const mockPush = jest.fn();
const mockSetParams = jest.fn();
let mockRouteParams: { smart?: string; new?: string } = {};
const mockUpdateSettings = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), setParams: mockSetParams }),
  useLocalSearchParams: () => mockRouteParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: mockVersion,
    changed: mockChanged,
    updatePlannerSettings: mockUpdateSettings,
    uiStyle: mockStyle,
    authState: { status: 'signedIn', user: { id: 7 } },
    plannerSettings: {
      ...jest.requireActual('@/features/planner/settings').DEFAULT_PLANNER_SETTINGS,
      first_week_start: null,
      first_week_number: 1,
      zoom: mockZoom,
    },
  }),
}));

const TODAY = localToday();
const minutesBetween = (a: string, b: string) => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return m(b) - m(a);
};
const habit = {
  uuid: 'h1',
  name: 'Read',
  icon: '📖',
  color: '#3366CC',
  kind: 'build',
  frequency_type: 'daily',
  weekdays: '1111111',
  times_per_week: 7,
  start_date: '2000-01-01',
  end_date: null,
  planner_minutes: 45,
  is_archived: 0,
};
const project = { uuid: 'p1', name: 'Thesis', color: '#aa5500', is_favorite: 1 };

/** la sezione da cui si parte: di suo il planner, che è la giornata */
function setup(section: 'calendar' | 'planner' | 'projects' = 'planner') {
  const db = memoryDb();
  migrate(db);
  setState(db, 'planner_section', section);
  const repo = new PlannerRepo(db);
  upsertRow(db, 'planner_calendars', {
    uuid: 'cal-main',
    name: 'Main',
    color: null,
    is_visible: true,
    is_default: true,
    role: null,
    keywords: '',
    def_repeat: 'none',
    def_notify: 'none',
    sort_key: 'a0',
    created_at: null,
    updated_at: null,
  });
  mockServices = {
    db,
    planner: repo,
    habits: { list: () => [habit], logsBetween: () => [] },
    projects: { all: () => [project] },
  };
  return repo;
}
const pickView = async (v: 'day' | 'days' | 'week' | 'month') => {
  await fireEvent.press(screen.getByTestId('planner-view'));
  await fireEvent.press(screen.getByTestId(`mode-${v}`));
};
/** Apre il calendarietto e va a un giorno (`planner-mini` → `mini-<data>`). */
const goTo = async (iso: string) => {
  await fireEvent.press(screen.getByTestId('planner-mini'));
  await fireEvent.press(screen.getByTestId(`mini-${iso}`));
};
const renderIt = () =>
  render(
    <ThemeProvider>
      <PlannerScreen />
    </ThemeProvider>,
  );

describe.each(['standard', 'paper'] as const)('Planner day screen (%s)', (style) => {
  beforeEach(() => {
    mockStyle = style;
    mockVersion = 0;
    mockZoom = 'm30';
    mockUpdateSettings.mockClear();
    mockChanged.mockClear();
    mockSetParams.mockClear();
    mockRouteParams = {};
    jest.restoreAllMocks();
  });

  test('the month picture is drawn behind the header in the paper style only', async () => {
    setup();
    await renderIt();
    const scene = screen.queryByTestId('month-scene', { includeHiddenElements: true });
    if (style === 'paper') expect(scene).toBeTruthy();
    else expect(scene).toBeNull();
  });

  test('an empty day says so, and shows today in the title', async () => {
    setup();
    await renderIt();
    expect(screen.getByTestId('day-empty')).toBeTruthy();
    expect(screen.getByTestId('day-title')).toHaveTextContent(String(Number(TODAY.slice(8))));
  });

  test("shows the week's affirmation on top and the motivational quote at the bottom", async () => {
    setup();
    await renderIt();
    const monday = mondayOf(TODAY);
    const aff = i18n.t(`planner.fr_${weekPhraseId('affirmations', monday, 7)}`);
    const quote = i18n.t(`planner.fr_${weekPhraseId('quotes', monday, 7)}`);
    expect(aff).not.toMatch(/^<</);
    expect(screen.getByTestId('week-affirmation')).toHaveTextContent(aff);
    expect(screen.getByTestId('week-quote')).toHaveTextContent(quote);
  });

  test('shows the events of the day, with the all-day ones in the band', async () => {
    const repo = setup();
    repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    repo.create({ title: 'Holiday', date: TODAY, allDay: true });
    const id = repo.rows().find((r) => r.title === 'Dentist')!.uuid;
    await renderIt();
    expect(screen.getByTestId(`ev-${id}@${TODAY}`)).toBeTruthy();
    expect(screen.getByText('Holiday')).toBeTruthy();
    expect(screen.queryByTestId('day-empty')).toBeNull();
  });

  test("a project's block has a button that starts its pomodoro; the others have none", async () => {
    const repo = setup();
    const study = repo.create({
      title: 'Thesis',
      date: TODAY,
      start: '10:00',
      end: '11:30',
      projectUuid: 'p1',
    });
    const short = repo.create({
      title: 'Thesis',
      date: TODAY,
      start: '12:00',
      end: '12:15',
      projectUuid: 'p1',
    });
    const other = repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    await renderIt();
    expect(screen.queryByTestId(`ev-pomo-${other}@${TODAY}`)).toBeNull();
    // also on a quarter of an hour
    expect(screen.getByTestId(`ev-pomo-${short}@${TODAY}`)).toBeTruthy();
    mockPush.mockClear();
    await fireEvent.press(screen.getByTestId(`ev-pomo-${study}@${TODAY}`));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/pomodoro',
      params: { project: 'p1', auto: 'pomo' },
    });
    // while selecting, a tap picks the block: no button
    await fireEvent(screen.getByTestId(`ev-${other}@${TODAY}`), 'longPress');
    await fireEvent(screen.getByTestId(`ev-${other}@${TODAY}`), 'pressOut');
    // holding becomes a selection only after the finger has been lifted without moving
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByTestId('select-bar')).toBeTruthy();
    expect(screen.queryByTestId(`ev-pomo-${study}@${TODAY}`)).toBeNull();
  });

  test('search: finds an event on another day, tapping it jumps there', async () => {
    const repo = setup();
    const far = new Date(Date.now() + 9 * 86_400_000);
    const farIso = `${far.getFullYear()}-${String(far.getMonth() + 1).padStart(2, '0')}-${String(far.getDate()).padStart(2, '0')}`;
    const id = repo.create({ title: 'Dentist', date: farIso, start: '15:00', end: '16:00' });
    await renderIt();
    expect(screen.queryByTestId(`ev-${id}@${farIso}`)).toBeNull(); // oggi non c'è nulla
    await fireEvent.press(screen.getByTestId('planner-search'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'x');
    expect(screen.queryByTestId('search-empty')).toBeNull(); // meno di 2 lettere: ancora niente
    await fireEvent.changeText(screen.getByTestId('search-input'), 'zzz');
    expect(screen.getByTestId('search-empty')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('search-input'), 'dent');
    await fireEvent.press(screen.getByTestId(`search-hit-${id}`));
    expect(screen.getByTestId(`ev-${id}@${farIso}`)).toBeTruthy();
  });

  test('+ opens the sheet, saving creates the event', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('planner-add'));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Coffee with Anna');
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(repo.rows().map((r) => r.title)).toEqual(['Coffee with Anna']);
    expect(mockChanged).toHaveBeenCalled();
  });

  test('tapping an event opens it, a change is saved', async () => {
    const repo = setup();
    const id = repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    await renderIt();
    await fireEvent.press(screen.getByTestId(`ev-${id}@${TODAY}`));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Dentist (new time)');
    await fireEvent.press(screen.getByTestId('imp-high'));
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(repo.row(id)).toMatchObject({ title: 'Dentist (new time)', importance: 'high' });
  });

  test('a long press holds an event (the page stops scrolling); letting go without moving changes nothing', async () => {
    const repo = setup();
    const id = repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    await renderIt();
    const block = screen.getByTestId(`ev-${id}@${TODAY}`);
    expect(screen.getByTestId('day-scroll').props.scrollEnabled).toBe(true);
    await fireEvent(block, 'longPress');
    expect(screen.getByTestId('day-scroll').props.scrollEnabled).toBe(false);
    await fireEvent(block, 'pressOut');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByTestId('day-scroll').props.scrollEnabled).toBe(true);
    expect(repo.row(id)).toMatchObject({ start_time: '15:00', end_time: '16:00' });
  });

  test('a task has a box: ticking it marks it done', async () => {
    const repo = setup();
    const id = repo.create({
      title: 'Send form',
      date: TODAY,
      type: 'task',
      start: '11:00',
      end: '11:30',
    });
    await renderIt();
    await fireEvent.press(screen.getByTestId(`box-${id}@${TODAY}`));
    expect(repo.row(id)!.is_completed).toBe(1);
  });

  test('deleting asks first', async () => {
    const repo = setup();
    const id = repo.create({ title: 'Gone', date: TODAY });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderIt();
    await fireEvent.press(screen.getByTestId(`ev-${id}@${TODAY}`));
    await fireEvent.press(screen.getByTestId('sheet-delete'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(repo.row(id)).not.toBeNull();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    expect(repo.row(id)).toBeNull();
  });

  test('editing one time of a series asks which, and "just this one" makes an exception', async () => {
    const repo = setup();
    repo.create({ title: 'Gym', date: TODAY, repeat: 'weekly' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderIt();
    const master = repo.rows()[0]!.uuid;
    await fireEvent.press(screen.getByTestId(`ev-${master}@${TODAY}`));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Gym (today)');
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(alert).toHaveBeenCalledTimes(1);
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.text === 'Just this one')!.onPress!());
    expect(repo.rows()).toHaveLength(2);
    expect(repo.row(master)!.title).toBe('Gym');
  });

  test('the month calendar moves between days and the date tile comes back to today', async () => {
    setup();
    await renderIt();
    const other = addDaysIso(TODAY, 1);
    await goTo(other);
    expect(screen.queryByTestId('month-popup')).toBeNull();
    expect(screen.getByTestId('day-title')).toHaveTextContent(String(Number(other.slice(8))));
    await fireEvent.press(screen.getByTestId('planner-today'));
    expect(screen.getByTestId('day-title')).toHaveTextContent(String(Number(TODAY.slice(8))));
  });
  test('week and month views list the events and open the day on tap', async () => {
    const repo = setup('calendar');
    repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    await renderIt();
    await pickView('week');
    expect(screen.getByTestId('week-view')).toBeTruthy();
    expect(screen.getByText('Dentist')).toBeTruthy();
    await pickView('month');
    expect(screen.getByTestId('month-view')).toBeTruthy();
    expect(screen.getByText('Dentist')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`month-day-${TODAY}`));
    expect(screen.getByTestId('day-scroll')).toBeTruthy();
  });

  test('week: tapping a day header opens that day, tapping a column opens a new event', async () => {
    setup('calendar');
    await renderIt();
    await pickView('week');
    const tomorrow = addDaysIso(TODAY, 1);
    await fireEvent.press(screen.getByTestId(`week-head-${tomorrow}`));
    expect(screen.getByTestId('day-title')).toHaveTextContent(String(Number(tomorrow.slice(8))));
    expect(screen.getByTestId('day-scroll')).toBeTruthy();
    await pickView('week');
    await fireEvent.press(screen.getByTestId(`week-col-${TODAY}`));
    expect(screen.getByTestId('sheet-title')).toBeTruthy();
  });

  test('month: the pull handle lists the next events, a day name goes to that day, the chips jump to a month', async () => {
    const repo = setup('calendar');
    const later = addDaysIso(TODAY, 2);
    repo.create({ title: 'Dentist', date: later, start: '15:00', end: '16:00' });
    await renderIt();
    await pickView('month');
    await fireEvent.press(screen.getByTestId('month-pull'));
    expect(screen.getByTestId('month-agenda')).toBeTruthy();
    expect(screen.getByTestId(`agenda-go-${later}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('agenda-close'));
    expect(screen.queryByTestId('month-agenda')).toBeNull();
    await fireEvent.press(screen.getByTestId('month-pull'));
    await fireEvent.press(screen.getByTestId(`agenda-go-${later}`));
    expect(screen.getByTestId('day-title')).toHaveTextContent(String(Number(later.slice(8))));
    await pickView('month');
    await fireEvent.press(screen.getByTestId(`month-name-${TODAY.slice(0, 7)}`));
    const next = addMonths(TODAY, 1).slice(0, 7);
    await fireEvent.press(screen.getByTestId(`month-chip-${next}`));
    expect(screen.queryByTestId('months-bar')).toBeNull();
    expect(screen.getByTestId(`month-day-${next}-15`)).toBeTruthy();
  });

  test('picking a day of another week in week view shows that week', async () => {
    setup('calendar');
    await renderIt();
    await pickView('week');
    const week = Array.from({ length: 7 }, (_, i) => addDaysIso(mondayOf(TODAY), i));
    await fireEvent.press(screen.getByTestId('planner-mini'));
    const cell = screen
      .getAllByTestId(/^mini-\d{4}-/)
      .find((c) => !week.includes(String(c.props.testID).slice(5)))!;
    await fireEvent.press(cell);
    expect(screen.getByTestId('week-view')).toBeTruthy();
    expect(screen.queryByTestId(`week-head-${TODAY}`)).toBeNull();
  });

  test('priorities: add one, tick it, and it stays after a refresh', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('priority-add'));
    await fireEvent.press(screen.getByTestId('priority-empty'));
    await fireEvent.changeText(screen.getByTestId('priority-new'), 'Study maths');
    await fireEvent(screen.getByTestId('priority-new'), 'submitEditing');
    expect(repo.priorities(TODAY).map((p) => p.content)).toEqual(['Study maths']);
    await fireEvent.press(screen.getByTestId('priority-close'));
    await screen.rerender(
      <ThemeProvider>
        <PlannerScreen />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('priority-1')).toHaveTextContent('Study maths');
    await fireEvent.press(screen.getByTestId('priority-box-1'));
    expect(repo.priorities(TODAY)[0]!.is_done).toBe(1);
  });

  test('the side buttons open routines, the arrow hides them, the avatar opens the account', async () => {
    setup();
    mockPush.mockClear();
    mockUpdateSettings.mockClear();
    await renderIt();
    await fireEvent.press(screen.getByTestId('fab-routine'));
    expect(screen.getByTestId('routine-tray')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fab-routine'));
    expect(screen.queryByTestId('routine-tray')).toBeNull();
    await fireEvent.press(screen.getByTestId('planner-avatar'));
    expect(mockPush).toHaveBeenLastCalledWith('/account');
    await fireEvent.press(screen.getByTestId('fab-toggle'));
    expect(mockUpdateSettings).toHaveBeenCalledWith({ fabs_open: false });
  });

  test('arming a habit: pick it, tap the grid, it lands there (with its own length) and the chip goes', async () => {
    const repo = setup();
    await renderIt();
    expect(screen.queryByTestId('armed-chip')).toBeNull();
    await fireEvent.press(screen.getByTestId('planner-ring'));
    await fireEvent.press(screen.getByTestId('quick-habit-h1'));
    expect(screen.getByTestId('armed-chip')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 600 } });
    const ev = repo.eventsInRange(TODAY, TODAY).find((e) => e.title === 'Read')!;
    expect(ev).toBeTruthy();
    expect(ev.habitUuid).toBe('h1');
    expect(minutesBetween(ev.start!, ev.end!)).toBe(45);
    expect(screen.queryByTestId('armed-chip')).toBeNull();
    expect(screen.queryByTestId('event-sheet')).toBeNull();
  });

  test('the projects button lists the favourites; tapping the chip disarms, tapping the grid places it', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('fab-projects'));
    await fireEvent.press(screen.getByTestId('day-project-p1'));
    expect(screen.queryByTestId('day-project-p1')).toBeNull();
    await fireEvent.press(screen.getByTestId('armed-chip'));
    expect(screen.queryByTestId('armed-chip')).toBeNull();
    await fireEvent.press(screen.getByTestId('fab-projects'));
    await fireEvent.press(screen.getByTestId('day-project-p1'));
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 600 } });
    const placed = repo.eventsInRange(TODAY, TODAY).find((e) => e.title === 'Thesis')!;
    expect(placed.projectUuid).toBe('p1');
    // è del planner: nel calendario non si vede
    expect(repo.isPlannerEvent(placed)).toBe(true);
    expect(repo.visibleEventsInRange(TODAY, TODAY, 'calendar')).toEqual([]);
  });

  test('a project with hours today asks only for what is left, and the block is that long', async () => {
    const repo = setup();
    (mockServices as { plan: unknown }).plan = {
      toDo: () => [{ project: 'p1', goal: 150, done: 0 }],
    };
    repo.create({ title: 'Thesis', date: TODAY, start: '08:00', end: '09:00', projectUuid: 'p1' });
    await renderIt();
    expect(screen.getByTestId('fab-projects-left')).toHaveTextContent('1');
    await fireEvent.press(screen.getByTestId('fab-projects'));
    expect(screen.getByTestId('day-project-p1')).toHaveTextContent(/1 h 30 left of 2 h 30/);
    await fireEvent.press(screen.getByTestId('day-project-p1'));
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 1800 } });
    const all = repo.eventsInRange(TODAY, TODAY).filter((e) => e.projectUuid === 'p1');
    expect(all.map((e) => minutesBetween(e.start!, e.end!)).sort((a, b) => a - b)).toEqual([
      60, 90,
    ]);
  });

  test('arming a category: the next tap opens a new event with that category, and it stays armed', async () => {
    const repo = setup();
    const health = repo.addCategory('Health', '#C77D7D');
    await renderIt();
    await fireEvent.press(screen.getByTestId('fab-category'));
    await fireEvent.press(screen.getByTestId(`arm-cat-${health}`));
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 600 } });
    expect(screen.getByTestId('sheet-title')).toBeTruthy();
    expect(screen.getByTestId('cat')).toHaveTextContent(/Health/);
    expect(screen.getByTestId(`arm-cat-${health}`)).toBeSelected();
    await fireEvent.press(screen.getByTestId('sheet-cancel'));
    // «Done» closes the half sheet and the next tap has no category
    await fireEvent.press(screen.getByTestId('category-tray-done'));
    expect(screen.queryByTestId('category-tray')).toBeNull();
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 600 } });
    expect(screen.getByTestId('cat')).toHaveTextContent('None');
  });

  test('earlier or later: the clock opens the selection, only the events you tap move, by the chosen time', async () => {
    const repo = setup();
    const tomorrow = addDaysIso(TODAY, 1);
    const lab = repo.create({ title: 'Lab', date: tomorrow, start: '15:00', end: '16:00' });
    const gym = repo.create({ title: 'Gym', date: tomorrow, start: '18:00', end: '19:00' });
    await renderIt();
    await goTo(tomorrow);
    await fireEvent.press(screen.getByTestId('fab-shift'));
    expect(screen.getByTestId('select-count')).toHaveTextContent('Tap the events');
    // tapping selects instead of opening the event
    await fireEvent.press(screen.getByTestId(`ev-${lab}@${tomorrow}`));
    expect(screen.queryByTestId('sheet-title')).toBeNull();
    await fireEvent.press(screen.getByTestId('select-step'));
    await fireEvent.press(screen.getByTestId('select-step-30'));
    await fireEvent.press(screen.getByTestId('select-earlier'));
    // si vede già al suo posto nuovo, ma non è ancora salvato
    expect(screen.getByText('14:30 – 15:30')).toBeTruthy();
    expect(repo.row(lab)!.start_time).toBe('15:00');
    await fireEvent.press(screen.getByTestId('select-done'));
    expect(repo.row(lab)).toMatchObject({ start_time: '14:30', end_time: '15:30' });
    expect(repo.row(gym)!.start_time).toBe('18:00');
    expect(screen.queryByTestId('select-bar')).toBeNull();
  });

  test('holding an event and letting go selects it; the others are added with a tap', async () => {
    const repo = setup();
    const a = repo.create({ title: 'Lab', date: TODAY, start: '15:00', end: '16:00' });
    const b = repo.create({ title: 'Gym', date: TODAY, start: '18:00', end: '19:00' });
    repo.create({ title: 'Breakfast', date: TODAY, start: '08:00', end: '08:30' });
    await renderIt();
    const block = screen.getByTestId(`ev-${a}@${TODAY}`);
    await fireEvent(block, 'longPress');
    await fireEvent(block, 'pressOut');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByTestId('select-count')).toHaveTextContent('1 selected');
    // «tutti dopo le 15» prende anche la palestra, non la colazione
    expect(screen.getByTestId('select-all')).toHaveTextContent('All after 15:00');
    await fireEvent.press(screen.getByTestId('select-all'));
    expect(screen.getByTestId('select-count')).toHaveTextContent('2 selected');
    await fireEvent.press(screen.getByTestId('select-days'));
    await fireEvent.press(screen.getByTestId('select-next'));
    const next = addDaysIso(TODAY, 1);
    expect([repo.row(a)!.event_date, repo.row(b)!.event_date]).toEqual([next, next]);
    expect(screen.queryByTestId('select-bar')).toBeNull();
  });

  test('press and hold with an armed habit: a ghost block appears, and on release the habit lands there', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('planner-ring'));
    await fireEvent.press(screen.getByTestId('quick-habit-h1'));
    const grid = screen.getByTestId('grid-empty');
    await fireEvent(grid, 'longPress', { nativeEvent: { locationY: 600 } });
    expect(screen.getByTestId('place-ghost')).toHaveTextContent(/Read/);
    await fireEvent(grid, 'pressOut');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(screen.queryByTestId('place-ghost')).toBeNull();
    const ev = repo.eventsInRange(TODAY, TODAY).find((e) => e.title === 'Read')!;
    expect(ev.habitUuid).toBe('h1');
    expect(minutesBetween(ev.start!, ev.end!)).toBe(45);
    expect(screen.queryByTestId('armed-chip')).toBeNull();
  });

  test('press and hold with nothing armed: on release the new-event sheet opens at that time', async () => {
    setup();
    await renderIt();
    const grid = screen.getByTestId('grid-empty');
    await fireEvent(grid, 'longPress', { nativeEvent: { locationY: 600 } });
    await fireEvent(grid, 'pressOut');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(screen.getByTestId('sheet-title')).toBeTruthy();
  });

  const morning = (repo: PlannerRepo) =>
    repo.saveRoutine({
      name: 'Morning',
      color: '#C6B6A6',
      items: [
        { name: 'Shower', minutes: 10 },
        { name: 'Breakfast', minutes: 20 },
      ],
    })!;
  const again = () =>
    screen.rerender(
      <ThemeProvider>
        <PlannerScreen />
      </ThemeProvider>,
    );

  test('a routine goes straight into the day: choose it, tap the hour; tapped again it is edited', async () => {
    const repo = setup();
    const id = morning(repo);
    await renderIt();
    await fireEvent.press(screen.getByTestId('fab-routine'));
    await fireEvent.press(screen.getByTestId(`routine-pick-${id}`));
    expect(screen.getByTestId('routine-tray-title')).toHaveTextContent('Tap the hour');
    expect(screen.queryByTestId('armed-chip')).toBeNull();
    await fireEvent.press(screen.getByTestId(`routine-pick-${id}`));
    expect(screen.getByTestId('routine-name')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('routine-cancel'));
    await fireEvent.press(screen.getByTestId('grid-empty'), { nativeEvent: { locationY: 600 } });
    const placed = repo.eventsInRange(TODAY, TODAY);
    expect(placed.map((e) => e.title)).toEqual(['Shower', 'Breakfast']);
    expect(screen.getByTestId('routine-tray-title')).toHaveTextContent(
      `Morning is at ${placed[0]!.start}`,
    );
    // un secondo tocco distratto non ne mette un'altra
    expect(screen.getByTestId(`routine-pick-${id}`)).not.toBeSelected();
  });

  test('a closed routine is one block in the day; tapping it moves, opens or deletes all of it', async () => {
    const repo = setup();
    repo.insertRoutine(morning(repo), TODAY, '07:00');
    const group = repo.rows()[0]!.routine_group!;
    await renderIt();
    expect(screen.queryByText('Shower')).toBeNull();
    await fireEvent.press(screen.getByTestId(`ev-routine-${group}`));
    expect(screen.getByTestId('routine-end')).toHaveTextContent('07:30');
    await fireEvent.press(screen.getByTestId('routine-block-steps'));
    await again();
    // aperta: i passaggi stanno nell'orario, e la riga in alto la richiude o la toglie
    expect(screen.getByText('Shower')).toBeTruthy();
    expect(screen.getByTestId(`routine-${group}`)).toBeTruthy();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await fireEvent.press(screen.getByTestId(`routine-del-${group}`));
    expect(alert).toHaveBeenCalled();
    expect(repo.rows()).toHaveLength(0);
  });

  test('in the selection a closed routine counts as one thing and moves with all its steps', async () => {
    const repo = setup();
    repo.insertRoutine(morning(repo), TODAY, '07:00');
    const group = repo.rows()[0]!.routine_group!;
    await renderIt();
    await fireEvent.press(screen.getByTestId('fab-shift'));
    await fireEvent.press(screen.getByTestId(`ev-routine-${group}`));
    expect(screen.getByTestId('select-count')).toHaveTextContent('1 selected');
    await fireEvent.press(screen.getByTestId('select-later'));
    await fireEvent.press(screen.getByTestId('select-done'));
    const [a, b] = repo.eventsInRange(TODAY, TODAY);
    expect(minutesBetween(a!.start, b!.end)).toBe(30);
    expect(a!.start > '07:00').toBe(true);
  });
  test('opened from the calendar widget: today, the day view and the smart bar, the link used once', async () => {
    setup();
    mockRouteParams = { smart: 'type' };
    await renderIt();
    expect(screen.getByTestId('day-bar')).toBeTruthy();
    expect(screen.getByTestId('smart-input')).toBeTruthy();
    expect(mockSetParams).toHaveBeenCalledWith({ smart: undefined });
  });
  test('opened from the calendar widget +: the new event popup for today, the link used once', async () => {
    setup();
    mockRouteParams = { new: '1' };
    await renderIt();
    expect(screen.getByTestId('sheet-title')).toBeTruthy();
    expect(mockSetParams).toHaveBeenCalledWith({ new: undefined });
  });
  test('smart bar: a phrase becomes an event on the right day, and says what it understood', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.changeText(screen.getByTestId('smart-input'), 'dentista oggi 15');
    await fireEvent.press(screen.getByTestId('smart-go'));
    const rows = repo.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: 'Dentista',
      event_date: TODAY,
      start_time: '15:00',
      end_time: '16:00',
    });
    expect(screen.getByTestId('smart-report')).toBeTruthy();
  });

  test('smart bar: a bare number asks day or time, closes the keyboard, and creates only after the answer', async () => {
    const repo = setup();
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await renderIt();
    await fireEvent.changeText(screen.getByTestId('smart-input'), '19 shower');
    await fireEvent.press(screen.getByTestId('smart-go'));
    expect(dismiss).toHaveBeenCalled();
    expect(repo.rows()).toHaveLength(0);
    expect(screen.getByTestId('smart-ask-title')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('smart-ask-time'));
    expect(repo.rows()[0]).toMatchObject({
      title: 'Shower',
      event_date: TODAY,
      start_time: '19:00',
    });
    expect(screen.queryByTestId('smart-ask-title')).toBeNull();
    dismiss.mockRestore();
  });

  test('smart bar: an unanswered question waits in the queue and comes back when the planner opens', async () => {
    const repo = setup();
    // the app was closed before the answer: the phrase is still in the saved queue
    new SmartPendingStore((mockServices as { db: SqlDb }).db).add('19 shower', TODAY);
    await renderIt();
    expect(screen.getByTestId('smart-ask-title')).toBeTruthy();
    expect(repo.rows()).toHaveLength(0);
    // "later" hides it for now but keeps the phrase
    await fireEvent.press(screen.getByTestId('smart-ask-later'));
    expect(screen.queryByTestId('smart-ask-title')).toBeNull();
    expect(new SmartPendingStore((mockServices as { db: SqlDb }).db).list()).toHaveLength(1);
  });

  test('smart bar: answering "date" makes an all-day event on the next such day', async () => {
    const repo = setup();
    new SmartPendingStore((mockServices as { db: SqlDb }).db).add('19 shower', TODAY);
    await renderIt();
    await fireEvent.press(screen.getByTestId('smart-ask-date'));
    expect(repo.rows()[0]).toMatchObject({ title: 'Shower', is_all_day: 1 });
    expect(new SmartPendingStore((mockServices as { db: SqlDb }).db).list()).toHaveLength(0);
  });

  test('smart bar: the report names the day once', async () => {
    setup();
    await renderIt();
    await fireEvent.changeText(screen.getByTestId('smart-input'), 'dentista oggi 15');
    await fireEvent.press(screen.getByTestId('smart-go'));
    // the report names today's month (not a fixed one: this test must pass in every month)
    const month = new Date().toLocaleString('en', { month: 'long' });
    const line = within(screen.getByTestId('smart-report')).getByText(new RegExp(month, 'i')).props
      .children;
    const text = [line].flat().join('');
    expect(text.match(new RegExp(month, 'gi'))).toHaveLength(1);
  });

  test('smart bar: a phrase with no title creates nothing and keeps the text', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.changeText(screen.getByTestId('smart-input'), 'domani alle 15');
    await fireEvent.press(screen.getByTestId('smart-go'));
    expect(repo.rows()).toHaveLength(0);
    expect(screen.getByTestId('smart-unclear')).toBeTruthy();
    expect(screen.getByTestId('smart-input').props.value).toBe('domani alle 15');
  });

  test('each snap writes its own times; the dial is hidden in the hour views', async () => {
    setup();
    mockZoom = 'h1';
    await renderIt();
    expect(screen.getByText('05:00')).toBeTruthy();
    expect(screen.queryByText('05:30')).toBeNull();
    expect(screen.queryByTestId('zoom-dial')).toBeNull();
  });

  test('a finer snap adds the times in between', async () => {
    setup();
    mockZoom = 'm15';
    await renderIt();
    expect(screen.getByText('05:15')).toBeTruthy();
    expect(screen.getByText('05:45')).toBeTruthy();
  });

  test('list view: the day is a list (all-day included), the dial stays in view and picks a snap', async () => {
    const repo = setup();
    repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    repo.create({ title: 'Holiday', date: TODAY, allDay: true });
    mockZoom = 'agenda';
    await renderIt();
    expect(screen.getByTestId('agenda-list')).toBeTruthy();
    expect(screen.getByText('Dentist')).toBeTruthy();
    expect(screen.getByText('Holiday')).toBeTruthy();
    expect(screen.queryByTestId('grid-empty')).toBeNull();
    expect(screen.getByTestId('zoom-dial')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('zoom-m15'));
    expect(mockUpdateSettings).toHaveBeenLastCalledWith({ zoom: 'm15' });
  });

  test('an empty day in list view says nothing is scheduled', async () => {
    setup();
    mockZoom = 'agenda';
    await renderIt();
    expect(screen.getByTestId('agenda-empty')).toBeTruthy();
  });
});

describe('Calendar, Planner and Projects: three sections in one page', () => {
  beforeEach(() => {
    mockStyle = 'standard';
    mockVersion = 0;
    mockZoom = 'm30';
    mockRouteParams = {};
    mockUpdateSettings.mockClear();
  });
  const go = (s: string) => fireEvent.press(screen.getByTestId(`section-${s}`));

  test('the first time it opens on the month of the calendar; the last section is remembered', async () => {
    setup();
    const { db } = mockServices as { db: SqlDb };
    db.run("DELETE FROM sync_state WHERE k = 'planner_section'");
    const { unmount } = await renderIt();
    expect(screen.getByTestId('month-view')).toBeTruthy();
    await go('planner');
    expect(screen.getByTestId('day-scroll')).toBeTruthy();
    await unmount();
    await renderIt();
    expect(screen.getByTestId('day-scroll')).toBeTruthy();
    expect(screen.queryByTestId('month-view')).toBeNull();
  });

  test('the calendar shows only events; the planner shows them too, in white with the calendar icon', async () => {
    const repo = setup('calendar');
    repo.ensurePlannerCalendar();
    const lunch = repo.create({
      title: 'Lunch',
      date: TODAY,
      start: '13:00',
      end: '14:00',
      calendarUuid: repo.plannerCalendar(),
    });
    const visit = repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    await renderIt();
    await pickView('day');
    expect(screen.getByTestId(`ev-${visit}@${TODAY}`)).toBeTruthy();
    expect(screen.queryByTestId(`ev-${lunch}@${TODAY}`)).toBeNull();
    // niente abitudini, priorità e tastini nel calendario
    for (const id of ['side-fabs', 'priority-add', 'planner-ring'])
      expect(screen.queryByTestId(id)).toBeNull();
    await go('planner');
    expect(screen.getByTestId(`ev-${lunch}@${TODAY}`)).toBeTruthy();
    expect(screen.getByTestId(`ev-cal-${visit}@${TODAY}`)).toBeTruthy();
    expect(screen.queryByTestId(`ev-cal-${lunch}@${TODAY}`)).toBeNull();
    expect(screen.getByTestId('side-fabs')).toBeTruthy();
  });

  test('a new event belongs to the section it is opened from, and the switch on top moves it', async () => {
    const repo = setup('planner');
    await renderIt();
    const add = async (title: string, before?: () => Promise<unknown>) => {
      await fireEvent.press(screen.getByTestId('planner-add'));
      await fireEvent.changeText(screen.getByTestId('sheet-title'), title);
      await before?.();
      await fireEvent.press(screen.getByTestId('sheet-save'));
      return repo.eventsInRange(TODAY, addDaysIso(TODAY, 1)).find((e) => e.title === title)!;
    };
    expect(repo.isPlannerEvent(await add('Tidy up'))).toBe(true);
    const dinner = await add('Dinner', () => fireEvent.press(screen.getByTestId('where-calendar')));
    expect(repo.isPlannerEvent(dinner)).toBe(false);
    expect(dinner.calendarUuid).toBe('cal-main');
    await go('calendar');
    expect(repo.isPlannerEvent(await add('Cinema'))).toBe(false);
  });

  test('a task is only of the planner: on the calendar side there is no Event / Task', async () => {
    const repo = setup('planner');
    await renderIt();
    await fireEvent.press(screen.getByTestId('planner-add'));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Call the bank');
    await fireEvent.press(screen.getByTestId('type-task'));
    await fireEvent.press(screen.getByTestId('where-calendar'));
    expect(screen.queryByTestId('type-task')).toBeNull();
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(repo.rows()[0]).toMatchObject({ item_type: 'event', calendar_uuid: 'cal-main' });
  });

  test('three days side by side: the days, their events, and the choice is remembered', async () => {
    const repo = setup('planner');
    const next = addDaysIso(TODAY, 1);
    const a = repo.create({ title: 'Dentist', date: TODAY, start: '15:00', end: '16:00' });
    const b = repo.create({ title: 'Haircut', date: next, start: '10:00', end: '11:00' });
    const { unmount } = await renderIt();
    await pickView('days');
    for (const d of [TODAY, next, addDaysIso(TODAY, 2)])
      expect(screen.getByTestId(`days-col-${d}`)).toBeTruthy();
    expect(
      within(screen.getByTestId(`days-col-${TODAY}`)).getByTestId(`ev-${a}@${TODAY}`),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId(`days-col-${next}`)).getByTestId(`ev-${b}@${next}`),
    ).toBeTruthy();
    await unmount();
    await renderIt();
    expect(screen.getByTestId('days-scroll')).toBeTruthy();
  });

  test('three days have no list form: the zoom goes to the hours', async () => {
    setup('planner');
    mockZoom = 'agenda';
    await renderIt();
    await pickView('days');
    expect(mockUpdateSettings).toHaveBeenCalledWith({ zoom: 'h1' });
  });

  test('week: an event of several days is one strip, the others are stacked in their column', async () => {
    const repo = setup('calendar');
    const monday = mondayOf(TODAY);
    const trip = repo.create({
      title: 'Trip',
      date: addDaysIso(monday, 1),
      endDate: addDaysIso(monday, 3),
      allDay: true,
    });
    const visit = repo.create({ title: 'Dentist', date: monday, start: '15:00', end: '16:00' });
    await renderIt();
    await pickView('week');
    expect(screen.getAllByTestId(new RegExp(`^week-bar-${trip}`))).toHaveLength(1);
    expect(screen.getByTestId(`week-ev-${visit}@${monday}`)).toHaveTextContent('15:00Dentist');
  });

  test('months: 1, 2, 4 and 12 together; with twelve a tap opens the month, and the choice is remembered', async () => {
    setup('calendar');
    const { unmount } = await renderIt();
    const now = TODAY.slice(0, 7);
    expect(screen.getByTestId(`month-name-${now}`)).toBeTruthy();
    for (const n of [2, 4]) {
      await fireEvent.press(screen.getByTestId(`months-${n}`));
      expect(screen.getByTestId(`month-day-${TODAY}`)).toBeTruthy();
    }
    await fireEvent.press(screen.getByTestId('months-12'));
    expect(screen.queryByTestId(`month-day-${TODAY}`)).toBeNull();
    await unmount();
    await renderIt();
    await fireEvent.press(screen.getByTestId(`month-open-${now}`));
    await fireEvent.press(screen.getByTestId(`month-day-${TODAY}`));
    expect(screen.getByTestId('day-scroll')).toBeTruthy();
  });

  test('selecting in the month: change the calendar, send to the planner, delete after asking', async () => {
    const repo = setup('calendar');
    repo.ensurePlannerCalendar();
    const work = repo.addCalendar('Work', '#F7B267');
    const mk = (title: string, start: string) =>
      repo.create({ title, date: TODAY, start, end: '23:00' });
    const a = mk('Dentist', '15:00');
    const b = mk('Cinema', '21:00');
    await renderIt();
    const hold = (id: string) =>
      fireEvent(screen.getByTestId(`month-ev-${id}@${TODAY}`), 'longPress');
    await hold(a);
    await fireEvent.press(screen.getByTestId(`month-ev-${b}@${TODAY}`));
    expect(screen.getByTestId('select-count')).toHaveTextContent('2 selected');
    await fireEvent.press(screen.getByTestId('select-calendar'));
    await fireEvent.press(screen.getByTestId(`select-calendar-${work}`));
    expect([a, b].map((id) => repo.row(id)!.calendar_uuid)).toEqual([work, work]);
    await hold(b);
    await fireEvent.press(screen.getByTestId('select-swap'));
    expect(repo.row(b)!.calendar_uuid).toBe(repo.plannerCalendar());
    expect(screen.queryByTestId(`month-ev-${b}@${TODAY}`)).toBeNull();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await hold(a);
    await fireEvent.press(screen.getByTestId('select-delete'));
    expect(repo.row(a)).not.toBeNull();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((x) => x.style === 'destructive')!.onPress!());
    expect(repo.row(a)).toBeNull();
    alert.mockRestore();
  });
});
