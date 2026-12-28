import { Alert, Dimensions } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { nextBatch } from '@/core/sync/outbox';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { PlanRepo } from '@/features/plan/repo';
import { TrackerRepo } from '@/features/tracker/repo';
import { LanguagesRepo } from '@/features/languages/repo';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectOptionsStore } from '@/features/projects/options';
import { ProjectsRepo } from '@/features/projects/repo';
import { localToday } from '@/features/tasks/groups';
import { TasksRepo } from '@/features/tasks/repo';

import ProjectScreen from '../project';
import ProjectsScreen from '../(tabs)/projects';

let mockServices: unknown;
let mockVersion = 0;
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRedirect = jest.fn();
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));
/** the gestures on the screen, by name: «grab-…» is a row that can be held, «grip-…» its three lines */
const mockPans: Record<string, Record<string, (e: unknown) => void>> = {};
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: unknown }) => children,
  GestureDetector: ({ children }: { children: unknown }) => children,
  usePanGesture: (c: Record<string, (e: unknown) => void> & { testID?: string }) => {
    if (c.testID) mockPans[c.testID] = c;
    return {};
  },
  usePinchGesture: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: mockVersion,
    changed: mockChanged,
    pomodoroSettings: { last_pomodoro_duration_min: 25 },
    authState: { status: 'signedIn', user: { username: 'nico' } },
  }),
}));

function setup() {
  mockVersion = 0;
  mockParams = {};
  mockPush.mockClear();
  mockBack.mockClear();
  mockRedirect.mockClear();
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const pomodoro = new PomodoroRepo(db, 7);
  const tasks = new TasksRepo(db);
  const plan = new PlanRepo(db, 7);
  mockServices = {
    db,
    projects,
    pomodoro,
    tasks,
    plan,
    projectOptions: new ProjectOptionsStore(db),
  };
  return { db, projects, pomodoro, tasks, plan };
}
const tree = () => (
  <ThemeProvider>
    <ProjectsScreen />
  </ThemeProvider>
);
const renderPage = () => render(tree());
/** I dati si rileggono a ogni disegno: dopo una modifica si ridisegna, come fa l'app con `version`. */
const redraw = (view: Awaited<ReturnType<typeof render>>) => view.rerender(tree());
const nameShown = () => screen.getByTestId('proj-name').props.accessibilityLabel as string;

describe('Projects › All', () => {
  test('shows the empty message, then adds a project first', async () => {
    const { projects } = setup();
    const view = await renderPage();
    expect(screen.getByText('No projects yet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('proj-new-line'));
    await fireEvent.changeText(screen.getByTestId('new-name'), 'Thesis');
    await fireEvent.press(screen.getByTestId('new-done'));
    expect(projects.all().map((p) => p.name)).toEqual(['Thesis']);
    // the page of the new project opens
    await redraw(view);
    expect(screen.queryByTestId('new-name')).toBeNull();
    expect(nameShown()).toBe('Thesis');
  });

  test('the two arrows of the small field open the whole page, with the name and inside the same project', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    mockParams = { id: a };
    const view = await renderPage();
    await fireEvent.press(screen.getByTestId('proj-sub-add-line'));
    await fireEvent.changeText(screen.getByTestId('proj-sub-input'), 'Chapter');
    await fireEvent.press(screen.getByTestId('proj-sub-add'));
    // nothing is saved yet, and the name went with it
    expect(projects.all()).toHaveLength(1);
    expect(screen.queryByTestId('proj-sub-input')).toBeNull();
    expect(screen.getByTestId('new-name').props.value).toBe('Chapter');
    expect(screen.getByText('in Alpha')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('new-done'));
    expect(projects.all().find((p) => p.name === 'Chapter')?.parent_uuid).toBe(a);
    // one stays on the page where one was
    await redraw(view);
    expect(nameShown()).toBe('Alpha');
  });

  test('lists favourites apart, and a row opens the project page', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    projects.create({ name: 'Beta' });
    projects.update(a, { is_favorite: true });
    await renderPage();
    expect(screen.getByTestId(`proj-fav-${a}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`proj-row-${a}`));
    expect(nameShown()).toBe('Alpha');
    // «Projects» at the top goes back to the first page
    await fireEvent.press(screen.getByTestId('proj-home'));
    expect(screen.queryByTestId('proj-name')).toBeNull();
  });

  test('the big project: its pieces open, the points change slide, the bubble ticks a sub-project', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha', position: 'last' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a, position: 'last' })!;
    const k2 = projects.create({ name: 'Kid 2', parent: a, position: 'last' })!;
    projects.create({ name: 'Beta', position: 'last' });
    pomodoro.addManual({ day: localToday(), from: '00:00', to: '00:30', projectUuid: k1 });
    const view = await renderPage();
    expect(screen.getByTestId(`proj-big-${a}`)).toHaveTextContent(/30m in all, 30m this week/);
    expect(screen.getByTestId('proj-dot-0').props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByTestId('proj-dot-1'));
    expect(screen.getByTestId('proj-dot-1').props.accessibilityState).toMatchObject({
      selected: true,
    });

    await fireEvent.press(screen.getByTestId(`proj-point-${a}`));
    expect(screen.getByTestId('proj-bubble')).toHaveTextContent(/0 of 2 done/);
    await fireEvent.press(screen.getByTestId(`bubble-tick-${k1}`));
    expect(projects.get(k1)!.status).toBe('completed');
    await redraw(view);
    // a tap is done or not done: «planned» is skipped
    await fireEvent.press(screen.getByTestId(`bubble-tick-${k1}`));
    expect(projects.get(k1)!.status).not.toBe('completed');
    await fireEvent.press(screen.getByTestId('bubble-out'));
    expect(screen.queryByTestId('proj-bubble')).toBeNull();
    // the wave is the project's; a name on it is the sub-project's
    await fireEvent.press(screen.getByTestId(`proj-field-${a}`));
    expect(nameShown()).toBe('Alpha');
    await fireEvent.press(screen.getByTestId('proj-back'));
    await fireEvent.press(screen.getByTestId(`proj-piece-${k2}`));
    expect(nameShown()).toBe('Kid 2');
  });

  test('many sub-projects: how many are done, the next one, and «more» lists what is to do', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const kids = Array.from({ length: 7 }, (_, i) =>
      projects.create({ name: `Part ${i + 1}`, parent: a, position: 'last' })!,
    );
    projects.setStatus(kids[0]!, 'completed');
    await renderPage();
    expect(screen.getByTestId(`proj-next-${kids[1]!}`)).toHaveTextContent(/Part 2/);
    await fireEvent.press(screen.getByTestId(`proj-more-${a}`));
    const bubble = screen.getByTestId('proj-bubble');
    expect(bubble).toHaveTextContent(/To do6/);
    expect(bubble).not.toHaveTextContent(/Part 1/);
    await fireEvent.press(screen.getByTestId('bubble-done'));
    expect(screen.getByTestId('proj-bubble')).toHaveTextContent(/Part 1/);
  });

  test('a favourite starts with one tap, for the minutes still to do today', async () => {
    const { projects, plan } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    projects.update(a, { is_favorite: true });
    await renderPage();
    await fireEvent.press(screen.getByTestId(`fav-start-${a}`));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/pomodoro',
      params: { project: a, auto: '1' },
    });
    await fireEvent.press(screen.getByTestId(`proj-big-start-${a}`));
    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(plan.toDo(localToday())).toEqual([]);
  });

  test('the window of the star: start, edit, take away, order, add', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha', position: 'last' })!;
    const b = projects.create({ name: 'Beta', parent: a, position: 'last' })!;
    const c = projects.create({ name: 'Gamma', position: 'last' })!;
    projects.update(a, { is_favorite: true });
    projects.update(b, { is_favorite: true });
    expect(projects.favourites()).toEqual([a, b]);
    const view = await renderPage();
    await fireEvent.press(screen.getByTestId('fav-star'));
    // the project it is in is written above the name
    expect(screen.getByTestId(`star-open-${b}`)).toHaveTextContent('AlphaBeta');
    await fireEvent.press(screen.getByTestId('star-edit'));
    await act(async () => {
      const grip = screen.getByTestId(`grip-${a}`).props as Handlers;
      grip.onResponderGrant!(touch(30));
      grip.onResponderMove!(touch(30 + 80, true, 30));
      grip.onResponderRelease!(touch(30 + 80, false));
    });
    expect(projects.favourites()).toEqual([b, a]);
    await redraw(view);
    await fireEvent.press(screen.getByTestId(`star-remove-${b}`));
    expect(projects.favourites()).toEqual([a]);
    await redraw(view);
    await fireEvent.press(screen.getByTestId('star-done'));
    await fireEvent.press(screen.getByTestId('star-add'));
    await fireEvent.press(screen.getByTestId(`project-pick-${c}`));
    expect(projects.favourites()).toEqual([a, c]);
  });

  test('the search: names only, the word in blue, a tap opens it', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const f = projects.create({ name: 'Perché', parent: a })!;
    projects.create({ name: 'Other' });
    await renderPage();
    await fireEvent.changeText(screen.getByTestId('proj-search'), 'PERCHE');
    expect(screen.getByTestId(`proj-found-${f}`)).toHaveTextContent('PerchéAlpha');
    expect(screen.queryByTestId(`proj-found-${a}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('proj-search'), 'zzz');
    expect(screen.getByTestId('proj-search-none')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('proj-search'), 'per');
    await fireEvent(screen.getByTestId('proj-search'), 'submitEditing');
    expect(nameShown()).toBe('Perché');
  });

  test('the first page has no settings: they are in a project; the first projects are by name', async () => {
    const { projects } = setup();
    const b = projects.create({ name: 'Beta', position: 'last' })!;
    const a = projects.create({ name: 'Alpha', position: 'last' })!;
    projects.create({ name: 'Part', parent: a });
    projects.cycleStatus(b);
    const view = await renderPage();
    expect(screen.queryByLabelText('Settings')).toBeNull();
    const rows = () =>
      screen.getAllByTestId(/^proj-row-/).map((x) => String(x.props.testID).slice(9));
    expect(rows()).toEqual([a, b]);
    // the page opens from a row; the done ones are hidden from its settings
    await fireEvent.press(screen.getByTestId(`proj-row-${a}`));
    expect(nameShown()).toBe('Alpha');
    await fireEvent.press(screen.getByTestId('sub-options'));
    await fireEvent.press(screen.getByTestId('opt-completati'));
    await fireEvent.press(screen.getByTestId('proj-options-close'));
    await fireEvent.press(screen.getByTestId('proj-back'));
    await redraw(view);
    expect(rows()).toEqual([a]);
  });

  test('the avatar opens the account', async () => {
    setup();
    await renderPage();
    await fireEvent.press(screen.getByTestId('proj-avatar'));
    expect(mockPush).toHaveBeenCalledWith('/account');
  });

  test('the old /project address lands on the Projects page with the same id', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    mockParams = { id: a };
    await render(
      <ThemeProvider>
        <ProjectScreen />
      </ThemeProvider>,
    );
    expect(mockRedirect).toHaveBeenCalledWith({ pathname: '/projects', params: { id: a } });
  });

  test('a link with an id opens that project straight away', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    mockParams = { id: a };
    await renderPage();
    expect(nameShown()).toBe('Alpha');
  });
});

describe('Projects › page', () => {
  test('the wave is cut into the sub-projects; a swipe goes to the brothers, and stays on the tab', async () => {
    const { projects, db } = setup();
    Object.assign(mockServices as object, { tracker: new TrackerRepo(db) });
    const a = projects.create({ name: 'Alpha', position: 'last' })!;
    const b = projects.create({ name: 'Beta', position: 'last' })!;
    const g = projects.create({ name: 'Gamma', position: 'last' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a, position: 'last' })!;
    const k2 = projects.create({ name: 'Kid 2', parent: a, position: 'last' })!;
    projects.setStatus(k2, 'completed');
    const parts = [1, 2, 3, 4, 5, 6].map((n) =>
      projects.create({ name: `Part ${n}`, parent: b, position: 'last' })!,
    );
    mockParams = { id: a };
    const view = await renderPage();
    // the done ones first, and a tap opens them
    expect(screen.getByTestId(`proj-piece-${k2}`)).toHaveTextContent('Kid 2');
    // the brother next to it is there to be looked at, the one after not yet
    expect(screen.getByTestId(`proj-start-${b}`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId(`proj-start-${g}`, { includeHiddenElements: true })).toBeNull();
    const w = Dimensions.get('window').width;
    const stop = (x: number) => ({ nativeEvent: { contentOffset: { x, y: 0 } } });
    const strip = () => screen.getByTestId('proj-brothers');
    // half way: nothing opens
    await fireEvent(strip(), 'scrollEndDrag', stop(w * 0.4));
    expect(nameShown()).toBe('Alpha');
    await fireEvent.scroll(strip(), stop(w));
    await fireEvent(strip(), 'momentumScrollEnd', stop(w));
    expect(nameShown()).toBe('Beta');
    // from six on: the next one, and the others lead to the list
    expect(screen.getByTestId(`proj-next-${parts[0]!}`)).toHaveTextContent(/Part 1/);
    expect(screen.getByTestId(`proj-more-${b}`)).toHaveTextContent('5 more');
    await fireEvent.press(screen.getByTestId(`proj-more-${b}`));
    // the names at the top do the same, and the tab stays
    expect(screen.getByTestId('proj-brother-1')).toHaveTextContent('Beta');
    expect(screen.getByTestId('proj-brother-1').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('proj-tab-tracker'));
    await fireEvent.press(screen.getByTestId('proj-brother-2'));
    expect(nameShown()).toBe('Gamma');
    // on its way the strip can still say where it started from: the page does not go back
    await fireEvent.scroll(strip(), stop(w));
    await fireEvent(strip(), 'momentumScrollEnd', stop(w));
    expect(nameShown()).toBe('Gamma');
    await fireEvent.scroll(strip(), stop(w * 2));
    await fireEvent(strip(), 'momentumScrollEnd', stop(w * 2));
    expect(nameShown()).toBe('Gamma');
    expect(screen.getByTestId('proj-tab-tracker').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('proj-brother-0'));
    await redraw(view);
    await fireEvent.press(screen.getByTestId(`proj-piece-${k1}`));
    expect(nameShown()).toBe('Kid 1');
    // here the brothers are those of the same parent
    expect(screen.getByTestId('proj-brother-1')).toBeTruthy();
    expect(screen.queryByTestId('proj-brother-2')).toBeNull();
    // the arrow goes up one level at a time
    await fireEvent.press(screen.getByTestId('proj-back'));
    expect(nameShown()).toBe('Alpha');
    await fireEvent.press(screen.getByTestId('proj-back'));
    expect(screen.getByTestId('first-page')).toBeTruthy();
  });

  test('the settings open from the sub-projects too, even when all of them are hidden', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    projects.setStatus(k, 'completed');
    mockParams = { id: a };
    const view = await renderPage();
    expect(screen.getByTestId(`kid-${k}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sub-options'));
    await fireEvent.press(screen.getByTestId('opt-completati'));
    await fireEvent.press(screen.getByTestId('proj-options-close'));
    await redraw(view);
    expect(screen.queryByTestId(`kid-${k}`)).toBeNull();
    // the wave still says how far it has got, and the way back is there
    expect(screen.getByTestId(`proj-piece-${k}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sub-options'));
    await fireEvent.press(screen.getByTestId('opt-completati'));
    await redraw(view);
    expect(screen.getByTestId(`kid-${k}`)).toBeTruthy();
  });

  test('its branches start open, the ones inside closed; a sub-project written is listed and the field stays', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    const g = projects.create({ name: 'Grand', parent: k })!;
    projects.create({ name: 'Deep', parent: g });
    mockParams = { id: a };
    const view = await renderPage();
    expect(screen.getByTestId(`kid-${k}`)).toBeTruthy();
    expect(screen.getByText('Grand')).toBeTruthy();
    expect(screen.queryByText('Deep')).toBeNull();
    await fireEvent.press(screen.getByTestId(`proj-toggle-${k}`));
    expect(screen.queryByText('Grand')).toBeNull();
    await fireEvent.press(screen.getByTestId(`proj-toggle-${k}`));
    expect(screen.getByText('Grand')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('proj-sub-add-line'));
    await fireEvent.changeText(screen.getByTestId('proj-sub-input'), 'Second');
    await fireEvent(screen.getByTestId('proj-sub-input'), 'submitEditing');
    await redraw(view);
    expect(screen.getAllByText('Second').length).toBeGreaterThan(0);
    expect(screen.getByTestId('proj-sub-input').props.value).toBe('');
    // leaving the field with something written saves it too
    await fireEvent.changeText(screen.getByTestId('proj-sub-input'), 'Third');
    await fireEvent(screen.getByTestId('proj-sub-input'), 'blur');
    expect(projects.all().some((p) => p.name === 'Third')).toBe(true);
    expect(screen.queryByTestId('proj-sub-input')).toBeNull();
  });

  test('the circle completes a project with its sub-projects; again brings them back', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    mockParams = { id: a };
    const view = await renderPage();
    await fireEvent.press(screen.getByTestId('proj-status'));
    expect(projects.get(a)!.status).toBe('completed');
    expect(projects.get(k)!.status).toBe('completed');
    await redraw(view);
    await fireEvent.press(screen.getByTestId('proj-status'));
    expect(projects.get(a)!.status).toBe('planned');
    expect(projects.get(k)!.status).toBe('in_progress');
  });

  test('a sub-project row has its own circle, and opens on tap', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    mockParams = { id: a };
    await renderPage();
    await fireEvent.press(screen.getByTestId(`proj-status-${k}`));
    expect(projects.get(k)!.status).toBe('completed');
    await fireEvent.press(screen.getByTestId(`kid-${k}`));
    expect(nameShown()).toBe('Kid');
    // il filo d'Arianna riporta al padre
    await fireEvent.press(screen.getByTestId('proj-crumb'));
    expect(nameShown()).toBe('Alpha');
  });

  test('renames by typing on the name, never to empty', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    mockParams = { id: a };
    await renderPage();
    await fireEvent.press(screen.getByTestId('proj-name'));
    await fireEvent.changeText(screen.getByTestId('proj-name-input'), 'Alpha 2');
    await fireEvent(screen.getByTestId('proj-name-input'), 'blur');
    expect(projects.get(a)!.name).toBe('Alpha 2');
    await fireEvent.press(screen.getByTestId('proj-name'));
    await fireEvent.changeText(screen.getByTestId('proj-name-input'), '  ');
    await fireEvent(screen.getByTestId('proj-name-input'), 'blur');
    expect(projects.get(a)!.name).toBe('Alpha 2');
  });

  test('«start» and the time open the history of the project', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    pomodoro.addManual({ day: '2030-01-01', from: '09:00', to: '09:30', projectUuid: a });
    mockParams = { id: a };
    await renderPage();
    for (const [i, from] of ['proj-start', 'proj-time'].entries()) {
      await fireEvent.press(screen.getByTestId(from));
      expect(mockPush).toHaveBeenCalledTimes(i + 1);
      expect(mockPush).toHaveBeenLastCalledWith({
        pathname: '/pomodoro-history',
        params: { project: a },
      });
    }
  });

  test('a pomodoro that is running in a sub-project shows its time in the place of «start»', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    pomodoro.start({ mode: 0, plannedMin: 25, projectUuid: k });
    mockParams = { id: a };
    await renderPage();
    expect(screen.queryByTestId('proj-start')).toBeNull();
    expect(screen.getByTestId('proj-running')).toHaveTextContent(/2[45]:\d\d/);
    expect(screen.getByTestId(`proj-start-${k}`)).toHaveTextContent(/2[45]:\d\d/);
    await fireEvent.press(screen.getByTestId('proj-running'));
    expect(mockPush).toHaveBeenLastCalledWith('/pomodoro');
  });

  test('the date in the grey line opens the menu on the deadline', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    projects.update(a, { due_date: '2031-05-20' });
    mockParams = { id: a };
    await renderPage();
    await fireEvent.press(screen.getByTestId('proj-date-meta'));
    expect(screen.getByTestId('menu-due-calendar')).toBeTruthy();
  });
});

/** the menu goes away, then what was chosen opens */
const swapped = () => act(async () => void (await new Promise((r) => setTimeout(r, 160))));

describe('Projects › the … menu', () => {
  const openMenu = async (row?: string) => {
    await fireEvent.press(screen.getByTestId('proj-menu'));
    if (!row) return;
    await fireEvent.press(screen.getByTestId(`menu-${row}`));
    await swapped();
  };

  test('favourite and the dates, colour auto/custom', async () => {
    const { projects, db } = setup();
    const top = projects.create({ name: 'Top', color: '#30D158' })!;
    const a = projects.create({ name: 'Alpha', parent: top })!;
    mockParams = { id: a };
    const view = await renderPage();
    await openMenu('fav');
    expect(projects.get(a)!.is_favorite).toBeTruthy();
    await redraw(view);

    await fireEvent.press(screen.getByTestId('menu-due'));
    await fireEvent(
      screen.getByTestId('menu-due-calendar'),
      'valueChange',
      {},
      new Date(2031, 4, 20),
    );
    expect(projects.get(a)!.due_date).toBe('2031-05-20');
    await fireEvent.press(screen.getByTestId('menu-back'));

    await fireEvent.press(screen.getByTestId('menu-target'));
    await fireEvent(
      screen.getByTestId('menu-target-calendar'),
      'valueChange',
      {},
      new Date(2031, 6, 1),
    );
    expect(projects.get(a)!.target_date).toBe('2031-07-01');
    await fireEvent.press(screen.getByTestId('menu-back'));
    await redraw(view);
    expect(screen.getByTestId('menu-target')).toHaveTextContent('Target1 July 2031');
    await fireEvent.press(screen.getByTestId('menu-target-clear'));
    expect(projects.get(a)!.target_date).toBeNull();

    await fireEvent.press(screen.getByTestId('menu-color'));
    await fireEvent.press(screen.getByTestId('swatch-FF375F'));
    expect(projects.get(a)).toMatchObject({ color: '#FF375F', color_edited: 1 });
    await redraw(view);
    // «like the project above»
    await fireEvent(screen.getByTestId('proj-color-auto'), 'valueChange', true);
    expect(projects.get(a)).toMatchObject({ color: '#30D158', color_edited: 0 });
    expect(nextBatch(db, 50).length).toBeGreaterThan(0);
  });

  test('the note saves itself while it is written, and keeps its format', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    mockParams = { id: a };
    const view = await renderPage();
    expect(screen.queryByTestId('proj-note-preview')).toBeNull();
    await openMenu('note');
    jest.useFakeTimers();
    await fireEvent.changeText(screen.getByTestId('proj-note-block-0'), 'remember the sources');
    expect(projects.get(a)!.notes).toBe('');
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    jest.useRealTimers();
    await redraw(view);
    // the page shows its first words
    expect(screen.getByTestId('proj-note-preview')).toHaveTextContent(/remember the sources/);
  });

  test('a note with formatting keeps its format when edited', async () => {
    const { projects } = setup();
    const rich = JSON.stringify({
      v: 2,
      blocks: [{ t: 'p', runs: [{ s: 'Bold', m: { b: 1 } }, { s: ' idea' }] }],
    });
    const a = projects.create({ name: 'Alpha', notes: rich })!;
    mockParams = { id: a };
    await renderPage();
    await fireEvent.press(screen.getByTestId('proj-note-preview'));
    jest.useFakeTimers();
    await fireEvent.changeText(screen.getByTestId('proj-note-block-0'), 'Bold ideas');
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    jest.useRealTimers();
    const saved = JSON.parse(projects.get(a)!.notes) as {
      blocks: { runs: { s: string; m?: object }[] }[];
    };
    expect(saved.blocks[0]!.runs).toEqual([{ s: 'Bold', m: { b: 1 } }, { s: ' ideas' }]);
  });

  test('a note over the limit is not saved (it would be cut in the middle)', async () => {
    const { projects } = setup();
    const rich = JSON.stringify({ v: 2, blocks: [{ t: 'p', runs: [{ s: 'short' }] }] });
    const a = projects.create({ name: 'Alpha', notes: rich })!;
    mockParams = { id: a };
    await renderPage();
    await openMenu('note');
    jest.useFakeTimers();
    await fireEvent.changeText(screen.getByTestId('proj-note-block-0'), 'x'.repeat(8100));
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    jest.useRealTimers();
    expect(screen.getByTestId('proj-note-long')).toBeTruthy();
    expect(projects.get(a)!.notes).toBe(rich);
  });

  test('moves under another project (never inside itself), and back to the top level', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const b = projects.create({ name: 'Beta' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    mockParams = { id: a };
    const view = await renderPage();
    await openMenu('move');
    expect(screen.queryByTestId(`project-pick-${k}`)).toBeNull(); // its own branch is not offered
    await fireEvent.press(screen.getByTestId(`project-pick-${b}`));
    expect(projects.get(a)!.parent_uuid).toBe(b);
    await redraw(view);
    await openMenu('move');
    await fireEvent.press(screen.getByTestId('project-pick-root'));
    expect(projects.get(a)!.parent_uuid).toBeNull();
  });

  test('deleting asks about the pomodoros when there are some', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const s = pomodoro.addManual({
      day: '2030-01-01',
      from: '09:00',
      to: '09:30',
      projectUuid: a,
    })!;
    mockParams = { id: a };
    const view = await renderPage();
    await openMenu('delete');
    await fireEvent.press(screen.getByTestId('row-delete-keep'));
    await fireEvent.press(screen.getByTestId('row-delete-yes'));
    expect(projects.get(a)).toBeNull();
    expect(pomodoro.get(s)).toMatchObject({ project_uuid: null });
    await redraw(view);
    // the project is gone: the first page
    expect(screen.queryByTestId('proj-name')).toBeNull();
  });

  test('deleting with its pomodoros removes them too', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const s = pomodoro.addManual({
      day: '2030-01-01',
      from: '09:00',
      to: '09:30',
      projectUuid: a,
    })!;
    mockParams = { id: a };
    await renderPage();
    await openMenu('delete');
    await fireEvent.press(screen.getByTestId('row-delete-all'));
    expect(pomodoro.get(s)).toBeNull();
  });

  test('deleting a sub-project returns to its parent', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    mockParams = { id: k };
    await renderPage();
    await openMenu('delete');
    await fireEvent.press(screen.getByTestId('row-delete-yes'));
    expect(projects.get(k)).toBeNull();
    expect(nameShown()).toBe('Alpha');
  });

  test('the tasks: written as they are said, ticked, changed; without any the line stays clean', async () => {
    const { projects, tasks } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const mine = tasks.create({ title: 'Read chapter 1', project_uuid: a });
    tasks.create({ title: 'Other project task' });
    mockParams = { id: a };
    const view = await renderPage();
    expect(screen.getByTestId('proj-tasks')).toHaveTextContent('1 task');
    await openMenu('tasks');
    expect(projects.get(a)!.todo_enabled).toBe(1);
    await redraw(view);
    expect(screen.getByText('Read chapter 1')).toBeTruthy();
    expect(screen.queryByText('Other project task')).toBeNull();

    await fireEvent.press(screen.getByTestId(`proj-task-tick-${mine}`));
    expect(tasks.get(mine)!.is_done).toBe(1);

    await fireEvent.changeText(screen.getByTestId('proj-task-new'), 'Write summary tomorrow at 9');
    expect(screen.getByTestId('proj-task-understood')).toHaveTextContent('Tomorrow09:00');
    await fireEvent.press(screen.getByTestId('proj-task-add'));
    const made = tasks.ofProject(a).find((x) => x.title === 'Write summary')!;
    expect(made.due_time).toMatch(/^09:00/);
    // an empty one makes nothing
    await fireEvent.press(screen.getByTestId('proj-task-add'));
    expect(tasks.ofProject(a)).toHaveLength(2);

    await redraw(view);
    await fireEvent.press(screen.getByTestId(`proj-task-${made.uuid}`));
    await fireEvent.changeText(screen.getByTestId(`proj-task-title-${made.uuid}`), 'Write it all');
    await fireEvent(screen.getByTestId(`proj-task-title-${made.uuid}`), 'blur');
    await fireEvent.press(screen.getByTestId(`proj-task-senza-${made.uuid}`));
    expect(tasks.get(made.uuid)).toMatchObject({
      title: 'Write it all',
      due_date: null,
      due_time: null,
    });

    tasks.remove(mine);
    tasks.remove(made.uuid);
    await redraw(view);
    await fireEvent.press(screen.getByTestId('note-done'));
    expect(projects.get(a)!.todo_enabled).toBe(0);
  });

  test('«Drag to reorder»: three lines on every row, a row follows them at once, «Done» ends it', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a, position: 'last' })!;
    const k2 = projects.create({ name: 'Kid 2', parent: a, position: 'last' })!;
    mockParams = { id: a };
    await renderPage();
    expect(screen.queryByTestId(`sub-grip-${k1}`)).toBeNull();
    await openMenu('reorder');
    await layOut([k1, k2]);
    jest.useFakeTimers();
    const hand = await take(k1, 30, 'grip');
    await hand.to(130);
    await hand.leave();
    jest.useRealTimers();
    expect(
      projects
        .all()
        .filter((p) => p.parent_uuid === a)
        .map((p) => p.name),
    ).toEqual(['Kid 2', 'Kid 1']);
    await fireEvent.press(screen.getByTestId('sub-order-done'));
    expect(screen.queryByTestId(`sub-grip-${k1}`)).toBeNull();
  });

  test('flashcards: a missing link, then the deck with its name; the link can go', async () => {
    const { db, projects } = setup();
    const cards = new FlashcardsRepo(db);
    Object.assign(mockServices as object, { flashcards: cards });
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    const deck = cards.createDeck({ name: 'Physics cards' } as never) as string;
    mockParams = { id: a };
    const view = await renderPage();
    await openMenu();
    expect(screen.getByTestId('menu-deck')).toHaveTextContent('Missing link');
    await fireEvent.press(screen.getByTestId('menu-deck'));
    await swapped();
    expect(screen.getByTestId('proj-deck-sheet')).toBeTruthy();
    cards.linkDeck(a, deck);
    mockVersion += 1;
    await redraw(view);
    await openMenu();
    expect(screen.getByTestId('menu-deck')).toHaveTextContent('Physics cards');
    await fireEvent.press(screen.getByTestId('menu-deck'));
    await fireEvent.press(screen.getByTestId('menu-deck-open'));
    await swapped();
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/fc-deck', params: { id: deck } });
    // the deck of the project above is not of the sub-project: here it is missing, and choosing it asks to move it
    await fireEvent.press(screen.getByTestId(`kid-${k}`));
    await openMenu();
    expect(screen.getByTestId('menu-deck')).toHaveTextContent('Missing link');
    await fireEvent.press(screen.getByTestId('menu-deck'));
    await swapped();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByTestId(`deck-pick-${deck}`));
    expect(alert.mock.calls[0]![0]).toBe('“Physics cards” is linked to “Alpha”');
    expect([cards.linkedDeck(a), cards.linkedDeck(k)]).toEqual([deck, null]);
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect([cards.linkedDeck(a), cards.linkedDeck(k)]).toEqual([null, deck]);
    alert.mockRestore();
    mockVersion += 1;
    await redraw(view);
    await openMenu();
    await fireEvent.press(screen.getByTestId('menu-deck'));
    await fireEvent.press(screen.getByTestId('menu-deck-remove'));
    expect(cards.linkedDeck(k)).toBeNull();
  });

  test('flashcards: a language too, in place of the deck; even when a sub-project has a deck', async () => {
    const { db, projects } = setup();
    const cards = new FlashcardsRepo(db);
    const languages = new LanguagesRepo(db, 7, projects);
    Object.assign(mockServices as object, { flashcards: cards, languages });
    const a = projects.create({ name: 'Alpha' })!;
    const k = projects.create({ name: 'Kid', parent: a })!;
    const mine = cards.createDeck({ name: 'Mine' } as never) as string;
    const kids = cards.createDeck({ name: 'Of the kid' } as never) as string;
    const de = languages.addCourse('it', 'de', 'en') as string;
    languages.addWord(languages.createDeck(de, { name: 'Food' })!, { word: 'Brot' });
    cards.linkDeck(a, mine);
    mockParams = { id: a };
    const view = await renderPage();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const menuPage = async () => {
      mockVersion += 1;
      await redraw(view);
      await openMenu();
      await fireEvent.press(screen.getByTestId('menu-deck'));
    };
    await menuPage();
    await fireEvent.press(screen.getByTestId('menu-deck-other'));
    await swapped();
    await fireEvent.press(screen.getByTestId(`deck-pick-${de}`));
    // a new language has a project with its name: it asks before leaving it
    expect(alert.mock.calls[0]![0]).toBe('“German” is linked to “German”');
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    alert.mockClear();
    expect(cards.linkedDeck(a)).toBeNull();
    expect(languages.course(de)!.project_uuid).toBe(a);

    // its page: the words, play and open go to the language
    await menuPage();
    expect(screen.getByTestId('menu-deck-name')).toHaveTextContent('German');
    expect(screen.getByText('1 words')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('menu-deck-play'));
    await swapped();
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/fc-setup', params: { course: de } });
    await menuPage();
    await fireEvent.press(screen.getByTestId('menu-deck-open'));
    await swapped();
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/lang-course', params: { id: de } });
    await menuPage();
    await fireEvent.press(screen.getByTestId('menu-deck-remove'));
    expect(languages.course(de)!.project_uuid).toBeNull();

    // a deck in a sub-project: here only a language can be chosen
    cards.linkDeck(k, kids);
    await menuPage();
    await swapped();
    await fireEvent.press(screen.getByTestId(`deck-pick-${mine}`));
    expect(screen.getByTestId('proj-deck-problem')).toHaveTextContent(/sub-projects/);
    expect(cards.linkedDeck(a)).toBeNull();
    await fireEvent.press(screen.getByTestId(`deck-pick-${de}`));
    expect(languages.course(de)!.project_uuid).toBe(a);

    // the language is of this project now: another one gets it only after a question
    cards.linkDeck(k, null);
    mockVersion += 1;
    await redraw(view);
    await fireEvent.press(screen.getByTestId(`kid-${k}`));
    await openMenu();
    await fireEvent.press(screen.getByTestId('menu-deck'));
    await swapped();
    await fireEvent.press(screen.getByTestId(`deck-pick-${de}`));
    expect(alert.mock.calls[0]![0]).toBe('“German” is linked to “Alpha”');
    expect(languages.course(de)!.project_uuid).toBe(a);
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect(languages.course(de)!.project_uuid).toBe(k);
    alert.mockRestore();
    languages.setProject(de, a);
    await fireEvent.press(screen.getByTestId('proj-crumb'));

    // and a deck takes the place of the language
    await menuPage();
    await fireEvent.press(screen.getByTestId('menu-deck-other'));
    await swapped();
    await fireEvent.press(screen.getByTestId(`deck-pick-${mine}`));
    expect(cards.linkedDeck(a)).toBe(mine);
    expect(languages.course(de)!.project_uuid).toBeNull();
  });
});

describe('Projects › every day', () => {
  test('a project that repeats shows its week and what is left; the others get it from their menu', async () => {
    const { db, projects } = setup();
    const plan = new PlanRepo(db, 7);
    const pomodoro = new PomodoroRepo(db, 7);
    Object.assign(mockServices as object, { plan, pomodoro });
    const a = projects.create({ name: 'LeetCode' })!;
    const k = projects.create({ name: 'Arrays', parent: a })!;
    const day = (new Date().getDay() + 6) % 7;
    const now = localToday();
    db.run(
      `INSERT INTO pomodoro_sessions (uuid, project_uuid, mode, status, start_time, end_time, duration_seconds)
       VALUES ('s1', ?, 0, 'archiviato', ?, ?, 1200)`,
      [k, `${now} 00:10:00`, `${now} 00:30:00`],
    );
    mockParams = { id: a };
    await renderPage();
    expect(screen.queryByTestId('proj-seven')).toBeNull();
    await fireEvent.press(screen.getByTestId('proj-menu'));
    expect(screen.getByTestId('menu-repeat')).toHaveTextContent(/Do it every day/);
    await fireEvent.press(screen.getByTestId('menu-repeat'));
    await swapped();
    // every day is already there
    await fireEvent.press(screen.getByTestId('days-add'));
    expect(plan.repeats()).toMatchObject([{ project: a, week: Array(7).fill(60) }]);
    // the time of a sub-project counts
    expect(screen.getByTestId('proj-seven')).toHaveTextContent(/1h every day40m left today/);
    expect(screen.getByTestId(`proj-seven-${day}`).props.style.height).toBe('33%');
    await fireEvent.press(screen.getByTestId('proj-seven'));
    await fireEvent.press(screen.getByTestId('repeat-stop'));
    expect(plan.repeats()).toEqual([]);
    expect(screen.queryByTestId('proj-seven')).toBeNull();
  });
});

describe('Projects › sub-projects', () => {
  test('can be shown as a grid of cards, and the choice stays', async () => {
    const { db, projects, pomodoro } = setup();
    const store = new ProjectOptionsStore(db);
    const a = projects.create({ name: 'Alpha' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a })!;
    const k2 = projects.create({ name: 'Kid 2', parent: a })!;
    projects.create({ name: 'Grand 1', parent: k1 });
    const g2 = projects.create({ name: 'Grand 2', parent: k1 })!;
    projects.setStatus(g2, 'completed');
    pomodoro.addManual({ day: '2030-01-01', from: '09:00', to: '09:30', projectUuid: k1 });
    mockParams = { id: a };
    const view = await renderPage();
    expect(screen.queryByTestId('sub-grid')).toBeNull();
    await fireEvent.press(screen.getByTestId('sub-view-grid'));
    await redraw(view);
    expect(screen.getByTestId('sub-grid')).toBeTruthy();
    // la scheda mostra il tempo e quanti sotto-progetti sono fatti; l'altra ha un trattino
    expect(screen.getByTestId(`kid-bar-${k1}`)).toBeTruthy();
    expect(screen.queryByTestId(`kid-bar-${k2}`)).toBeNull();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.getByText('–')).toBeTruthy();
    // la scelta resta sul telefono
    expect(store.subView()).toBe('grid');
    // toccare una scheda apre il sotto-progetto
    await fireEvent.press(screen.getByTestId(`kid-${k2}`));
    expect(nameShown()).toBe('Kid 2');
    await fireEvent.press(screen.getByTestId('proj-crumb'));
    // dalla griglia si torna all'elenco
    await fireEvent.press(screen.getByTestId('sub-view-list'));
    expect(store.subView()).toBe('list');
  });

  test('selecting: colour, move and delete them together', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const b = projects.create({ name: 'Beta' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a })!;
    const k2 = projects.create({ name: 'Kid 2', parent: a })!;
    const k3 = projects.create({ name: 'Kid 3', parent: a })!;
    projects.create({ name: 'Kid 4', parent: a });
    mockParams = { id: a };
    const view = await renderPage();

    await fireEvent.press(screen.getByTestId('sub-select-toggle'));
    await fireEvent.press(screen.getByTestId('sub-bulk-color'));
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/at least one/i); // niente scelti: un avviso
    expect(screen.queryByTestId('sub-color-FF3B30')).toBeNull(); // niente scelti: niente pannello
    await fireEvent.press(screen.getByTestId(`kid-${k1}`));
    await fireEvent.press(screen.getByTestId(`kid-${k2}`));
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/2 selected/);
    await fireEvent.press(screen.getByTestId('sub-bulk-color'));
    await fireEvent.press(screen.getByTestId('sub-color-FF3B30'));
    expect(projects.get(k1)!.color.toUpperCase()).toBe('#FF3B30');
    expect(projects.get(k2)!.color_edited).toBeTruthy();
    expect(projects.get(k3)!.color_edited).toBeFalsy();
    await redraw(view);

    // spostare k1 e k2 sotto Beta
    await fireEvent.press(screen.getByTestId('sub-select-toggle'));
    await fireEvent.press(screen.getByTestId('sub-all'));
    await fireEvent.press(screen.getByTestId('sub-all')); // di nuovo: deseleziona
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/0 selected/);
    await fireEvent.press(screen.getByTestId(`kid-${k1}`));
    await fireEvent.press(screen.getByTestId(`kid-${k2}`));
    await fireEvent.press(screen.getByTestId('sub-bulk-parent'));
    // un progetto scelto non si offre come destinazione
    expect(screen.queryByTestId(`project-pick-${k1}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`project-pick-${b}`));
    expect(projects.get(k1)!.parent_uuid).toBe(b);
    expect(projects.get(k2)!.parent_uuid).toBe(b);
    expect(projects.get(k3)!.parent_uuid).toBe(a);
    await redraw(view);

    // eliminare k3 con i suoi pomodori
    pomodoro.addManual({ day: '2030-01-01', from: '09:00', to: '09:30', projectUuid: k3 });
    await fireEvent.press(screen.getByTestId('sub-select-toggle'));
    await fireEvent.press(screen.getByTestId(`kid-${k3}`));
    await fireEvent.press(screen.getByTestId('sub-bulk-delete'));
    await fireEvent.press(screen.getByTestId('sub-del-all'));
    expect(projects.get(k3)).toBeNull();
    expect(projects.sessionCount([k3])).toBe(0);
  });

  test('fold-all only hides rows: the parent stays, a second press brings everything back', async () => {
    const { projects } = setup();
    const top = projects.create({ name: 'Interview' })!;
    const neet = projects.create({ name: 'NeetCode', parent: top })!;
    const a = projects.create({ name: 'Claude manual', parent: neet })!;
    const leet = projects.create({ name: 'LeetCode', parent: neet })!;
    const x = projects.create({ name: 'Two Sum', parent: leet })!;
    mockParams = { id: top };
    await renderPage();
    const press = async () => fireEvent.press(screen.getByTestId('sub-fold-all'));
    // the first press closes what is open, the second opens everything
    await press();
    await press();
    expect(screen.getByTestId(`kid-${neet}`)).toBeTruthy();
    expect(screen.getByTestId(`kid-${a}`)).toBeTruthy();
    expect(screen.getByTestId(`kid-${leet}`)).toBeTruthy();
    expect(screen.getByTestId(`kid-${x}`)).toBeTruthy();
    // chiudi tutto: il padre resta, i figli no
    await press();
    expect(screen.getByTestId(`kid-${neet}`)).toBeTruthy();
    expect(screen.queryByTestId(`kid-${a}`)).toBeNull();
    // riapri: tutto torna
    await press();
    expect(screen.getByTestId(`kid-${leet}`)).toBeTruthy();
    expect(screen.getByTestId(`kid-${x}`)).toBeTruthy();
    expect(projects.all().length).toBe(5);
  });

  test('a project you just completed stays a few seconds (faded) before "show completed: off" hides it', async () => {
    jest.useFakeTimers();
    const { projects } = setup();
    (mockServices as { projectOptions: ProjectOptionsStore }).projectOptions.write({
      completati: false,
    });
    const top = projects.create({ name: 'Interview' })!;
    const neet = projects.create({ name: 'NeetCode', parent: top })!;
    projects.create({ name: 'Other', parent: top });
    mockParams = { id: top };
    await renderPage();
    await fireEvent.press(screen.getByTestId(`proj-status-${neet}`));
    expect(projects.all().find((x) => x.uuid === neet)?.status).toBe('completed');
    // subito dopo è ancora lì, sbiadito
    expect(screen.getByTestId(`kid-${neet}`)).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId(`kid-${neet}`)).toBeTruthy();
    // passati i secondi si nasconde, e l'altro resta
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.queryByTestId(`kid-${neet}`)).toBeNull();
    jest.useRealTimers();
  });

  test('opening one branch keeps its parent row and does not change any status', async () => {
    const { projects } = setup();
    const top = projects.create({ name: 'Interview' })!;
    const neet = projects.create({ name: 'NeetCode', parent: top })!;
    const a = projects.create({ name: 'Claude manual', parent: neet })!;
    projects.create({ name: 'LeetCode', parent: neet });
    mockParams = { id: top };
    await renderPage();
    expect(screen.getByTestId(`kid-${a}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`proj-toggle-${neet}`));
    expect(screen.queryByTestId(`kid-${a}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`proj-toggle-${neet}`));
    expect(screen.getByTestId(`kid-${neet}`)).toBeTruthy();
    expect(screen.getByTestId(`kid-${a}`)).toBeTruthy();
    expect(projects.all().find((x) => x.uuid === neet)?.status).not.toBe('completed');
  });

  test('like the website: time under the timer, "Add to" at the end of an open branch', async () => {
    const { projects, pomodoro } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a })!;
    projects.create({ name: 'Kid 2', parent: a });
    const g1 = projects.create({ name: 'Grandkid', parent: k1 })!;
    pomodoro.addManual({ day: '2030-01-01', from: '09:00', to: '10:30', projectUuid: g1 });
    mockParams = { id: a };
    await renderPage();
    if (!screen.queryByTestId(`kid-${g1}`))
      await fireEvent.press(screen.getByTestId(`proj-toggle-${k1}`));
    // il tempo sta sotto il timer, anche dei rami (come prog_fmt_duration del sito)
    expect(screen.getByTestId(`proj-time-${k1}`)).toHaveTextContent('1h 30m');
    expect(screen.getByTestId(`proj-time-${g1}`)).toHaveTextContent('1h 30m');
    // «Aggiungi a Kid 1» chiude il ramo aperto
    expect(screen.getByTestId(`proj-add-in-${k1}`)).toHaveTextContent('Add to Kid 1');
  });

  test('selecting works at every level: a chosen parent locks its children', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const k1 = projects.create({ name: 'Kid 1', parent: a })!;
    projects.create({ name: 'Kid 2', parent: a });
    const g1 = projects.create({ name: 'Grandkid', parent: k1 })!;
    mockParams = { id: a };
    await renderPage();
    if (!screen.queryByTestId(`kid-${g1}`))
      await fireEvent.press(screen.getByTestId(`proj-toggle-${k1}`));
    await fireEvent.press(screen.getByTestId('sub-select-toggle'));
    await fireEvent.press(screen.getByTestId(`kid-${g1}`)); // un figlio di un figlio si sceglie da solo
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/1 selected/);
    await fireEvent.press(screen.getByTestId(`kid-${k1}`)); // scegliendo il padre, il figlio non conta due volte
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/1 selected/);
    await fireEvent.press(screen.getByTestId(`kid-${g1}`)); // ora è bloccato: il tocco non fa niente
    expect(screen.getByTestId('sub-count')).toHaveTextContent(/1 selected/);
    expect(screen.getByTestId(`kid-${g1}`).props.accessibilityState).toMatchObject({
      checked: true,
      disabled: true,
    });
    await fireEvent.press(screen.getByTestId('sub-select-close'));
    expect(screen.queryByTestId('sub-count')).toBeNull(); // la barra se ne va
  });
});

/* ---- the finger on something that does not use the gestures' library (the favourites of the star) ---- */
let clock = 1;
const touch = (y: number, active = true, before = y) => {
  clock += 1;
  const t = { pageX: 100, pageY: y, identifier: 0, timestamp: clock, locationX: 0, locationY: 0 };
  return {
    nativeEvent: { touches: active ? [t] : [], changedTouches: [t], pageX: 100, pageY: y },
    touchHistory: {
      touchBank: [
        {
          touchActive: active,
          startPageX: 100,
          startPageY: 30,
          startTimeStamp: 1,
          currentPageX: 100,
          currentPageY: y,
          currentTimeStamp: clock,
          previousPageX: 100,
          previousPageY: before,
          previousTimeStamp: clock - 1,
        },
      ],
      numberActiveTouches: active ? 1 : 0,
      indexOfSingleActiveTouch: active ? 0 : -1,
      mostRecentTimeStamp: clock,
    },
  } as never;
};
type Handlers = Record<string, (e: never) => unknown>;

/* ---- a row held and carried (as on the website) ---- */
/** Every row 60 high, one under the other, as the phone would measure them. */
const layOut = async (ids: string[]) => {
  for (const [i, id] of ids.entries())
    await fireEvent(screen.getByTestId(`drag-item-${id}`), 'layout', {
      nativeEvent: { layout: { x: 0, y: i * 60, width: 300, height: 60 } },
    });
};
/** The list starts at 300 on the screen, so a row of `layOut` is there from 300 + 60 for each one before. */
const TOP = 300;
const at = (dx: number, dy: number, from: number) => ({
  x: 100,
  y: 30 + dy,
  absoluteX: 116 + dx,
  absoluteY: TOP + from + dy,
  translationX: dx,
  translationY: dy,
});
/** Holds the row `id`, whose middle is at `from` in the list, and gives how to go on. */
const take = async (id: string, from: number, how: 'grab' | 'grip' = 'grab') => {
  const pan = () => mockPans[`${how}-${id}`]!;
  // what the gesture says reaches the page a moment later
  const act2 = (f: () => void) =>
    act(async () => {
      f();
      await Promise.resolve();
      jest.advanceTimersByTime(1);
    });
  await act2(() => pan().onActivate!(at(0, 0, from)));
  return {
    /** the middle of the row goes to `y` in the list, and `dx` sideways */
    to: async (y: number, dx = 0) =>
      act2(() => {
        pan().onUpdate!(at(0, 8 * Math.sign(y - from || 1), from));
        pan().onUpdate!(at(dx, y - from, from));
      }),
    wait: async (ms: number) => act(async () => void jest.advanceTimersByTime(ms)),
    leave: async (ok = true) => {
      await act2(() => pan().onFinalize!({ canceled: !ok }));
      await act(async () => void jest.advanceTimersByTime(300));
    },
  };
};

describe('Projects › carrying a sub-project', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const kids = () => {
    const s = setup();
    const a = s.projects.create({ name: 'Alpha' })!;
    const kid = (name: string, parent = a) =>
      s.projects.create({ name, parent, position: 'last' })!;
    const [k1, k2, k3] = [kid('Kid 1'), kid('Kid 2'), kid('Kid 3')];
    mockParams = { id: a };
    return { ...s, a, k1, k2, k3, kid };
  };
  /** the whole tree under a project, in one line */
  const under = (projects: ProjectsRepo, parent: string): string =>
    projects
      .all()
      .filter((p) => p.parent_uuid === parent)
      .sort((x, y) => (x.sort_key < y.sort_key ? -1 : 1))
      .map((p) => {
        const inside = under(projects, p.uuid);
        return inside ? `${p.name} (${inside})` : p.name;
      })
      .join(', ');

  test('a row held comes off; past the others it takes the new place, and «Undo» puts it back', async () => {
    const { projects, a, k1, k2, k3 } = kids();
    const view = await renderPage();
    await layOut([k1, k2, k3]);
    const hand = await take(k1, 30);
    expect(screen.getByTestId('sub-card')).toHaveTextContent(/Kid 1/);
    // only held: the list has not moved
    expect(screen.queryByTestId('sub-gap')).toBeNull();
    await hand.to(190);
    expect(screen.getByTestId('sub-gap')).toBeTruthy();
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 2, Kid 3, Kid 1');
    expect(mockChanged).toHaveBeenCalled();
    await redraw(view);
    expect(screen.queryByTestId('sub-card')).toBeNull();
    expect(screen.getByTestId('sub-notice')).toHaveTextContent('Order updatedUndo');
    await fireEvent.press(screen.getByTestId('sub-notice-undo'));
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
    await redraw(view);
    expect(screen.getByTestId('sub-notice')).toHaveTextContent('Move undone');
  });

  test('held down and left there it chooses the sub-project; a tap adds another', async () => {
    const { projects, a, k1, k2, k3 } = kids();
    await renderPage();
    await layOut([k1, k2, k3]);
    const hand = await take(k1, 30);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
    expect(screen.getByTestId(`kid-${k1}`).props.accessibilityState).toMatchObject({
      checked: true,
    });
    await fireEvent.press(screen.getByTestId(`kid-${k2}`));
    expect(screen.getByTestId('sub-count')).toHaveTextContent('2 selected');
  });

  test('the ones chosen move together, in their order; the choosing ends', async () => {
    const { projects, a, k1, k2, k3, kid } = kids();
    const k4 = kid('Kid 4');
    const view = await renderPage();
    await layOut([k1, k2, k3, k4]);
    await (await take(k1, 30)).leave();
    // held while choosing: it is chosen too, and carries the others
    const hand = await take(k3, 150);
    expect(screen.getByTestId('sub-count')).toHaveTextContent('2 selected');
    await hand.to(290);
    expect(screen.getByTestId('sub-card-count')).toHaveTextContent('2');
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 2, Kid 4, Kid 1, Kid 3');
    await redraw(view);
    expect(screen.queryByTestId('sub-count')).toBeNull();
    await fireEvent.press(screen.getByTestId('sub-notice-undo'));
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3, Kid 4');
  });

  test('kept on the middle of a project it goes inside, with an Undo', async () => {
    const { projects, a, k1, k2, k3 } = kids();
    const view = await renderPage();
    await layOut([k1, k2, k3]);
    const hand = await take(k1, 30);
    // the others have made room: Kid 3 is still the third
    await hand.to(168);
    await hand.wait(100);
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
    await hand.wait(250);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 2, Kid 3 (Kid 1)');
    await redraw(view);
    expect(screen.getByTestId('sub-notice')).toHaveTextContent(/“Kid 1” moved into “Kid 3”/);
    await fireEvent.press(screen.getByTestId('sub-notice-undo'));
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
  });

  test('a closed project opens when the finger stays longer', async () => {
    const { projects, k1, k2, k3, kid } = kids();
    kid('Inside', k3);
    const view = await renderPage();
    await fireEvent.press(screen.getByTestId(`proj-toggle-${k3}`));
    await redraw(view);
    expect(screen.queryByText('Inside')).toBeNull();
    await layOut([k1, k2, k3]);
    const hand = await take(k1, 30);
    await hand.to(168);
    await hand.wait(300);
    await hand.wait(900);
    await redraw(view);
    expect(screen.getByText('Inside')).toBeTruthy();
    await hand.leave(false);
    expect(projects.get(k1)!.parent_uuid).not.toBe(k3);
  });

  test('between the children of an open project it goes straight there; sideways it changes level', async () => {
    const { projects, a, k1, k2, k3, kid } = kids();
    const [g1, g2] = [kid('Grand 1', k1), kid('Grand 2', k1)];
    const view = await renderPage();
    const show = () => layOut([k1, g1, g2, k2, k3]);
    await show();
    let hand = await take(k3, 270);
    await hand.to(110);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 1 (Grand 1, Kid 3, Grand 2), Kid 2');
    await redraw(view);
    await fireEvent.press(screen.getByTestId('sub-notice-undo'));
    await redraw(view);
    // Kid 2 is after the branch: a little to the right and it is the last of it
    await show();
    hand = await take(k2, 210);
    await hand.to(211, 30);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 1 (Grand 1, Grand 2, Kid 2), Kid 3');
  });

  test('a project carries what is inside it, and never goes inside itself', async () => {
    const { projects, a, k1, k2, k3, kid } = kids();
    const g1 = kid('Grand 1', k1);
    await renderPage();
    await layOut([k1, g1, k2, k3]);
    const hand = await take(k1, 30);
    await hand.to(300);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 2, Kid 3, Kid 1 (Grand 1)');
  });

  test('the gesture taken away by the phone changes nothing', async () => {
    const { projects, a, k1, k2, k3 } = kids();
    const view = await renderPage();
    await layOut([k1, k2, k3]);
    const hand = await take(k1, 30);
    await hand.to(190);
    await hand.leave(false);
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
    await redraw(view);
    expect(screen.queryByTestId('sub-notice')).toBeNull();
  });

  test('in a sorted order the place is not chosen by hand, but it can go inside a project', async () => {
    const { db, projects, a, k1, k2, k3 } = kids();
    new ProjectOptionsStore(db).write({ ordine: 'alfabetico' });
    await renderPage();
    await layOut([k1, k2, k3]);
    let hand = await take(k1, 30);
    await hand.to(190);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 1, Kid 2, Kid 3');
    await layOut([k1, k2, k3]);
    hand = await take(k1, 30);
    await hand.to(168);
    await hand.wait(300);
    await hand.leave();
    expect(under(projects, a)).toBe('Kid 2, Kid 3 (Kid 1)');
  });
});

describe('Projects › breadcrumbs', () => {
  test('each project that contains this one is its own tap target', async () => {
    const { projects } = setup();
    const a = projects.create({ name: 'Alpha' })!;
    const b = projects.create({ name: 'Beta', parent: a, position: 'last' })!;
    const c = projects.create({ name: 'Gamma', parent: b, position: 'last' })!;
    mockParams = { id: c };
    const view = await renderPage();
    expect(screen.getByTestId(`proj-crumb-${a}`)).toBeTruthy();
    expect(screen.getByTestId('proj-crumb')).toHaveTextContent('Beta');
    await fireEvent.press(screen.getByTestId(`proj-crumb-${a}`));
    await redraw(view);
    expect(nameShown()).toBe('Alpha');
  });
});
