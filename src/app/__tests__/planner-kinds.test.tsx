import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { upsertRow } from '@/core/sync/rows';
import { ThemeProvider, useTheme } from '@/core/theme/ThemeProvider';
import { PlanRepo } from '@/features/plan/repo';
import { addDaysIso } from '@/features/planner/dates';
import { EventSheet, type SheetTarget } from '@/features/planner/EventSheet';
import { plannerTheme } from '@/features/planner/plannerTheme';
import { planTools } from '@/features/planner/planTools';
import { PlannerRepo } from '@/features/planner/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { localToday } from '@/features/tasks/groups';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({ services: null, version: 0, changed: jest.fn(), uiStyle: 'standard' }),
}));

const TODAY = localToday();
const plus = (n: number) => addDaysIso(TODAY, n);

function setup() {
  const db = memoryDb();
  migrate(db);
  upsertRow(db, 'planner_calendars', {
    uuid: 'main',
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
  return {
    repo: new PlannerRepo(db),
    projects: new ProjectsRepo(db),
    plan: new PlanRepo(db, 7),
    turnOn: jest.fn(),
  };
}
type Kit = ReturnType<typeof setup>;
function Sheet({ kit, target }: { kit: Kit; target: SheetTarget }) {
  const th = useTheme();
  return (
    <EventSheet
      pt={plannerTheme('standard', th)}
      repo={kit.repo}
      calendars={kit.repo.calendars()}
      categories={[]}
      projects={kit.projects.all()}
      today={TODAY}
      plan={planTools(kit.plan)}
      onTurnOnReminders={kit.turnOn}
      target={target}
      onClose={() => {}}
      onChanged={() => {}}
    />
  );
}
const viewOn = (kit: Kit, day: string) => kit.repo.eventsInRange(day, day)[0]!;

describe('New event, by kind', () => {
  beforeEach(() => jest.restoreAllMocks());

  test('a birthday: only the name, every year, in its calendar; opened again it is the same popup', async () => {
    const kit = setup();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'new', date: plus(3) }} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('kind-birthday'));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Sara');
    await fireEvent.changeText(screen.getByTestId('birthday-year'), '2001');
    await fireEvent.changeText(screen.getByTestId('gift-new'), 'Photo book');
    await fireEvent(screen.getByTestId('gift-new'), 'submitEditing');
    await fireEvent.press(screen.getByTestId('remind-turn-on'));
    expect(kit.turnOn).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('sheet-save'));

    const row = kit.repo.rows()[0]!;
    expect(row).toMatchObject({
      title: 'Sara’s birthday',
      notes: '🎂 2001\n☐ Photo book',
      is_all_day: 1,
      repeat_type: 'yearly',
      notify_type: 'at_time',
    });
    expect(kit.repo.moreReminders(row.uuid)).toEqual([10080]);
    expect(kit.repo.calendars().find((c) => c.uuid === row.calendar_uuid)).toMatchObject({
      name: 'Birthdays',
      look: 'birthday',
    });

    // l'anno dopo: si cambia tutta la serie, senza perdere il primo anno
    const next = `${Number(plus(3).slice(0, 4)) + 1}${plus(3).slice(4)}`;
    await screen.unmount();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'edit', view: viewOn(kit, next) }} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('sheet-title').props.value).toBe('Sara');
    await fireEvent.press(screen.getByTestId('gift-box-0'));
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(kit.repo.rows()).toHaveLength(1);
    expect(kit.repo.rows()[0]).toMatchObject({
      event_date: plus(3),
      title: 'Sara’s birthday',
      notes: '🎂 2001\n☑ Photo book',
    });
  });

  test('a trip: the days are tapped, its calendar is born, those days rest; deleting it gives them back', async () => {
    const kit = setup();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'new', date: plus(2) }} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('kind-trip'));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Mountains');
    await fireEvent.press(screen.getByTestId(`trip-day-${plus(4)}`));
    expect(screen.getByTestId('trip-days')).toHaveTextContent('3 days, all coloured');
    await fireEvent.press(screen.getByTestId('sheet-save'));
    const ev = viewOn(kit, plus(3));
    expect(ev).toMatchObject({ title: 'Mountains', date: plus(2), endDate: plus(4), allDay: true });
    expect(kit.repo.calendars().find((c) => c.uuid === ev.calendarUuid)).toMatchObject({
      name: 'Vacation',
      look: 'day',
      icon: 'case',
    });
    const tools = planTools(kit.plan);
    expect(tools.resting([plus(2), plus(3), plus(4)])).toBe(true);
    expect(tools.resting([plus(5)])).toBe(false);

    await screen.unmount();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'edit', view: ev }} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('trip-rest')).toBeChecked();
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await fireEvent.press(screen.getByTestId('sheet-trash'));
    expect(kit.repo.eventsInRange(plus(2), plus(4))).toEqual([]);
    expect(tools.resting([plus(3)])).toBe(false);
  });

  test('a work trip does not rest unless you say so', async () => {
    const kit = setup();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'new', date: plus(2) }} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('kind-trip'));
    await fireEvent.press(screen.getByTestId('trip-kind-new:brief'));
    expect(screen.getByTestId('trip-rest')).not.toBeChecked();
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(viewOn(kit, plus(2)).title).toBe('Work trip');
    expect(planTools(kit.plan).resting([plus(2)])).toBe(false);
  });

  test('an important date needs its project, and says the hours that are left', async () => {
    const kit = setup();
    const thesis = kit.projects.create({ name: 'Thesis', color: '#6DB6F2' })!;
    kit.plan.saveGoal(thesis, { minutes: 600 });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'new', date: plus(10) }} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('kind-date'));
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(kit.repo.rows()).toEqual([]);

    await fireEvent.press(screen.getByTestId('date-project'));
    await fireEvent.press(screen.getByText('Thesis'));
    await fireEvent.changeText(screen.getByTestId('sheet-title'), '');
    await fireEvent.press(screen.getByTestId('date-sort-exam'));
    expect(screen.getByTestId('date-until')).toHaveTextContent(/10 h.*still to do/);
    await fireEvent.press(screen.getByTestId('date-top'));
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(kit.repo.rows()[0]).toMatchObject({
      title: 'Exam · Thesis',
      project_uuid: thesis,
      importance: 'highest',
      notify_type: 'd1',
    });
  });

  test('back to «Event» everything is as it was; from the planner there are no kinds', async () => {
    const kit = setup();
    await render(
      <ThemeProvider>
        <Sheet kit={kit} target={{ mode: 'new', date: TODAY, start: '15:00' }} />
      </ThemeProvider>,
    );
    await fireEvent.changeText(screen.getByTestId('sheet-title'), 'Dinner');
    await fireEvent.press(screen.getByTestId('kind-trip'));
    await fireEvent.press(screen.getByTestId('kind-birthday'));
    await fireEvent.press(screen.getByTestId('kind-event'));
    await fireEvent.press(screen.getByTestId('sheet-save'));
    expect(kit.repo.rows()[0]).toMatchObject({
      start_time: '15:00',
      is_all_day: 0,
      repeat_type: 'none',
      importance: 'normal',
      calendar_uuid: 'main',
    });
  });
});
