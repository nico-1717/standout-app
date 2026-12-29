import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { upsertRow } from '@/core/sync/rows';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { PlannerRepo } from '@/features/planner/repo';

import PlannerManage from '../planner-manage';

let mockServices: unknown;
let mockVersion = 0;
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: mockVersion,
    changed: mockChanged,
    uiStyle: 'standard',
    plannerSettings: jest.requireActual('@/features/planner/settings').DEFAULT_PLANNER_SETTINGS,
  }),
}));

function setup() {
  const db = memoryDb();
  migrate(db);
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
  mockServices = { db, planner: repo };
  return repo;
}
const renderIt = () =>
  render(
    <ThemeProvider>
      <PlannerManage />
    </ThemeProvider>,
  );

describe('Planner calendars and categories', () => {
  beforeEach(() => {
    mockVersion = 0;
    mockChanged.mockClear();
    jest.restoreAllMocks();
  });

  test('adds a calendar and a category, hides a calendar, recolours a category', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('cal-new'));
    await fireEvent.changeText(screen.getByTestId('calsheet-name'), 'Work');
    await fireEvent.press(screen.getByTestId('calsheet-save'));
    expect(repo.calendars().find((c) => c.name === 'Work')).toMatchObject({ look: 'plain' });
    await fireEvent.press(screen.getByTestId('cal-vis-cal-main'));
    expect(repo.calendars().find((c) => c.uuid === 'cal-main')!.is_visible).toBeFalsy();

    await fireEvent.press(screen.getByTestId('manage-to-categories'));
    await fireEvent.press(screen.getByTestId('cat-new'));
    await fireEvent.changeText(screen.getByTestId('catsheet-name'), 'Sport');
    await fireEvent.press(screen.getByTestId('color-pick-#F7B267'));
    await fireEvent.press(screen.getByTestId('catsheet-save'));
    expect(repo.categories().map((c) => [c.name, c.color])).toEqual([['Sport', '#F7B267']]);
    await fireEvent.press(screen.getByTestId('manage-back'));
    expect(screen.getByTestId('cal-new')).toBeTruthy();
  });

  test('keywords: add, refuse a word that belongs to another category, remove', async () => {
    const repo = setup();
    const a = repo.addCategory('Sport', '#A9C3AE');
    const b = repo.addCategory('Study', '#9DB4D0');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderIt();
    await fireEvent.press(screen.getByTestId('manage-to-categories'));
    const open = (id: string) => fireEvent.press(screen.getByTestId(`cat-open-${id}`));
    const type = async (w: string) => {
      await fireEvent.changeText(screen.getByTestId('catsheet-word-new'), w);
      await fireEvent(screen.getByTestId('catsheet-word-new'), 'submitEditing');
    };
    await open(a);
    await type('Gym, Run');
    await fireEvent.press(screen.getByTestId('catsheet-save'));
    expect(repo.keywords().map((k) => k.keyword)).toEqual(['gym', 'run']);
    await open(b);
    await type('gym');
    expect(alert).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('catsheet-save'));
    expect(repo.keywords()).toHaveLength(2);
    await open(a);
    await fireEvent.press(screen.getByTestId('catsheet-word-gym'));
    await fireEvent.press(screen.getByTestId('catsheet-save'));
    expect(repo.keywords().map((k) => k.keyword)).toEqual(['run']);
  });

  test('the main calendar cannot be deleted; another one can, after confirming', async () => {
    const repo = setup();
    const other = repo.addCalendar('Work', '#E8B86B');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await renderIt();
    await fireEvent.press(screen.getByTestId('cal-open-cal-main'));
    expect(screen.queryByTestId('calsheet-delete')).toBeNull();
    await fireEvent.press(screen.getByTestId('calsheet-cancel'));
    await fireEvent.press(screen.getByTestId(`cal-open-${other}`));
    await fireEvent.press(screen.getByTestId('calsheet-delete'));
    expect(alert).toHaveBeenCalled();
    expect(repo.calendars().map((c) => c.uuid)).toEqual(['cal-main']);
    await act(async () => {});
  });

  test('a calendar can colour the whole day, with its icon; the name alone may be enough', async () => {
    const repo = setup();
    await renderIt();
    const add = async (name: string, then?: () => Promise<unknown>) => {
      await fireEvent.press(screen.getByTestId('cal-new'));
      await fireEvent.changeText(screen.getByTestId('calsheet-name'), name);
      await then?.();
      await fireEvent.press(screen.getByTestId('calsheet-save'));
      return repo.calendars().find((c) => c.name === name)!;
    };
    expect(await add('Work transfer')).toMatchObject({ look: 'day', icon: 'brief' });
    const lab = await add('Lab', async () => {
      await fireEvent.press(screen.getByTestId('calsheet-look-day'));
      await fireEvent.press(screen.getByTestId('calsheet-icon-plane'));
      await fireEvent.press(screen.getByTestId('color-pick-#F7B267'));
    });
    expect(lab).toMatchObject({ look: 'day', icon: 'plane', color: '#F7B267' });
  });

  test('changing only the name leaves the colour as it is', async () => {
    const repo = setup();
    await renderIt();
    await fireEvent.press(screen.getByTestId('cal-open-cal-main'));
    await fireEvent.changeText(screen.getByTestId('calsheet-name'), 'Mine');
    await fireEvent.press(screen.getByTestId('calsheet-save'));
    expect(repo.calendars()[0]).toMatchObject({ name: 'Mine', color: null });
  });

  test('a category proposes the words that come back in its titles', async () => {
    const repo = setup();
    const a = repo.addCategory('Sport', '#A9C3AE');
    for (const title of ['Volleyball with Luca', 'Volleyball match'])
      repo.create({ title, date: '2026-01-05', categoryUuid: a });
    await renderIt();
    await fireEvent.press(screen.getByTestId('manage-to-categories'));
    await fireEvent.press(screen.getByTestId(`cat-open-${a}`));
    await fireEvent.press(screen.getByTestId('catsheet-idea-volleyball'));
    expect(screen.getByText('Volleyball tomorrow 15')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('catsheet-save'));
    expect(repo.keywords().map((k) => k.keyword)).toEqual(['volleyball']);
  });

  test('the dates of the projects can be taken off the calendar, not off the planner', async () => {
    const repo = setup();
    const day = '2030-01-05';
    repo.create({ title: 'Exam', date: day, projectUuid: 'p1', importance: 'high' });
    expect(repo.visibleEventsInRange(day, day, 'calendar')).toHaveLength(1);
    await renderIt();
    await fireEvent.press(screen.getByTestId('cal-vis-projects'));
    expect(repo.visibleEventsInRange(day, day, 'calendar')).toHaveLength(0);
    expect(repo.visibleEventsInRange(day, day)).toHaveLength(1);
  });
});
