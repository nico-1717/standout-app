import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { upsertRow } from '@/core/sync/rows';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { PlannerRepo } from '@/features/planner/repo';

import PlannerRoutines from '../planner-routines';

let mockServices: unknown;
let mockVersion = 0;
const mockBack = jest.fn();
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ date: '2030-02-06' }),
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
      <PlannerRoutines />
    </ThemeProvider>,
  );

const again = async () =>
  screen.rerender(
    <ThemeProvider>
      <PlannerRoutines />
    </ThemeProvider>,
  );

const MORNING = {
  name: 'Morning',
  color: '#F2D04F',
  items: [
    { name: 'Shower', minutes: 10 },
    { name: 'Breakfast', minutes: 20 },
  ],
};

describe('Routines sheet', () => {
  beforeEach(() => {
    mockVersion = 0;
    mockBack.mockClear();
    mockChanged.mockClear();
    jest.restoreAllMocks();
  });

  test('creates a routine: name, colour, steps with their minutes', async () => {
    const repo = setup();
    await renderIt();
    expect(screen.getByTestId('routines-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('routine-new'));
    await fireEvent.changeText(screen.getByTestId('routine-name'), 'Morning');
    await fireEvent.press(screen.getByTestId('color-pick-#62CDA4'));
    await fireEvent.changeText(screen.getByTestId('step-name-0'), 'Shower');
    await fireEvent.press(screen.getByTestId('step-more-0'));
    await fireEvent.press(screen.getByTestId('step-add'));
    await fireEvent.changeText(screen.getByTestId('step-name-1'), 'Breakfast');
    await fireEvent.changeText(screen.getByTestId('step-min-1'), '20');
    expect(screen.getByTestId('routine-total')).toHaveTextContent('35 min');
    await fireEvent.press(screen.getByTestId('routine-save'));
    expect(repo.routines().map((r) => [r.name, r.color])).toEqual([['Morning', '#62CDA4']]);
    expect(repo.routineItems().map((i) => [i.name, i.duration_minutes])).toEqual([
      ['Shower', 15],
      ['Breakfast', 20],
    ]);
  });

  test('a routine without a name is not saved', async () => {
    const repo = setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderIt();
    await fireEvent.press(screen.getByTestId('routine-new'));
    await fireEvent.press(screen.getByTestId('routine-save'));
    expect(alert).toHaveBeenCalled();
    expect(repo.routines()).toEqual([]);
  });

  test('«Add» puts it in the chosen day at the hour of the last time', async () => {
    const repo = setup();
    const id = repo.saveRoutine(MORNING)!;
    repo.insertRoutine(id, '2030-02-04', '06:30');
    await renderIt();
    expect(screen.getByTestId(`routine-card-${id}`)).toHaveTextContent(/06:30 → 07:00 · 30 min/);
    await fireEvent.press(screen.getByTestId(`routine-insert-${id}`));
    expect(
      repo.eventsInRange('2030-02-06', '2030-02-06').map((e) => [e.title, e.start, e.end]),
    ).toEqual([
      ['Shower', '06:30', '06:40'],
      ['Breakfast', '06:40', '07:00'],
    ]);
    expect(mockBack).toHaveBeenCalled();
  });

  test('one routine by itself: its steps with their hours, and it can be changed or deleted', async () => {
    const repo = setup();
    const id = repo.saveRoutine(MORNING)!;
    await renderIt();
    await fireEvent.press(screen.getByTestId(`routine-card-${id}`));
    expect(screen.getByText('07:10')).toBeTruthy();
    expect(screen.getByTestId('routine-end')).toHaveTextContent('07:30');
    expect(screen.getByTestId('routine-put')).toHaveTextContent('Add to Wednesday 6');

    await fireEvent.press(screen.getByTestId('routine-change'));
    await fireEvent(screen.getByTestId('step-name-0'), 'focus');
    await fireEvent.press(screen.getByTestId('step-del-0'));
    await fireEvent.press(screen.getByTestId('step-less-0'));
    await fireEvent.press(screen.getByTestId('routine-save'));
    expect(repo.routineItems(id).map((i) => [i.name, i.duration_minutes])).toEqual([
      ['Breakfast', 15],
    ]);

    await again();
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await fireEvent.press(screen.getByTestId('routine-change'));
    await fireEvent.press(screen.getByTestId('routine-delete'));
    expect(repo.routines()).toEqual([]);
    await again();
    expect(screen.getByTestId('routines-empty')).toBeTruthy();
  });
});
