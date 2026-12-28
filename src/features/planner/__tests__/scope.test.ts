import { memoryDb } from '@/core/db/__tests__/testDb';
import { upsertRow } from '@/core/sync/rows';

import { dayProjects, hoursText, projectRows } from '../dayProjects';
import type { EventView } from '../events';
import { dayUnder } from '../Pick';
import { eventColor, sheetTheme, type PlannerTheme } from '../plannerTheme';
import { PlannerRepo } from '../repo';
import { isPlannerThing, plannerCalendarUuid } from '../scope';

const DAY = '2026-11-04';
const calendar = (uuid: string, over = {}) => ({
  uuid,
  name: uuid,
  color: null,
  is_visible: true,
  is_default: false,
  role: null,
  keywords: '',
  def_repeat: 'none',
  def_notify: 'none',
  sort_key: `a${uuid.length}`,
  created_at: null,
  updated_at: null,
  ...over,
});
function setup() {
  const db = memoryDb();
  const repo = new PlannerRepo(db, undefined, undefined, undefined, 7);
  return {
    db,
    repo,
    main: () => upsertRow(db, 'planner_calendars', calendar('main', { is_default: true })),
  };
}

describe('the calendar of the planner', () => {
  test('its uuid depends only on the user (the website finds the same one)', () => {
    expect(plannerCalendarUuid(7)).toBe(plannerCalendarUuid('7'));
    expect(plannerCalendarUuid(7)).not.toBe(plannerCalendarUuid(8));
  });

  test('is made once, and only after the first copy from the website', () => {
    const { repo, main } = setup();
    expect(repo.ensurePlannerCalendar()).toBe(false);
    main();
    expect(repo.ensurePlannerCalendar()).toBe(true);
    expect(repo.plannerCalendar()).toBe(plannerCalendarUuid(7));
    expect(repo.ensurePlannerCalendar()).toBe(false);
    expect(repo.calendars()).toHaveLength(2);
    // non si sceglie e non si elimina
    expect(repo.realCalendars().map((c) => c.uuid)).toEqual(['main']);
    expect(repo.removeCalendar(repo.plannerCalendar()!)).toBe(false);
  });

  test('takes the hours of the projects with it; what is written by hand stays in the calendar', () => {
    const { repo, main } = setup();
    main();
    const at = { date: DAY, start: '10:00', end: '11:00', projectUuid: 'p1' };
    const block = repo.create({ title: 'Thesis', ...at });
    const exam = repo.create({ title: 'Exam', ...at, importance: 'highest' });
    const lunch = repo.create({ title: 'Lunch', date: DAY, start: '13:00', end: '14:00' });
    repo.ensurePlannerCalendar();
    expect(repo.row(block)!.calendar_uuid).toBe(repo.plannerCalendar());
    expect(repo.row(exam)!.calendar_uuid).toBe('main');
    expect(repo.row(lunch)!.calendar_uuid).toBe('main');
    expect(
      repo
        .visibleEventsInRange(DAY, DAY, 'calendar')
        .map((e) => e.title)
        .sort(),
    ).toEqual(['Exam', 'Lunch']);
    expect(repo.visibleEventsInRange(DAY, DAY)).toHaveLength(3);
  });

  test('a habit, a step of a routine and a task are of the planner whatever calendar they have', () => {
    const plain = { calendarUuid: 'main', habitUuid: null, routineGroup: null, type: 'event' };
    const own = new Set(['mine']);
    expect(isPlannerThing(plain, own)).toBe(false);
    expect(isPlannerThing({ ...plain, calendarUuid: 'mine' }, own)).toBe(true);
    expect(isPlannerThing({ ...plain, habitUuid: 'h' }, own)).toBe(true);
    expect(isPlannerThing({ ...plain, routineGroup: 'r' }, own)).toBe(true);
    expect(isPlannerThing({ ...plain, type: 'task' }, own)).toBe(true);
  });
});

describe('the projects of the day', () => {
  const project = (uuid: string, over = {}) => ({
    uuid,
    name: uuid,
    color: '#123456',
    status: 'in_progress',
    is_favorite: 0,
    ...over,
  });
  const block = (projectUuid: string, start: string, end: string) =>
    ({ projectUuid, start, end, allDay: false, multiday: false }) as unknown as EventView;

  test('how much is left, longest first, then the favourites without hours', () => {
    const list = dayProjects({
      toDo: [
        { project: 'a', goal: 60 },
        { project: 'b', goal: 150 },
        { project: 'gone', goal: 30 },
      ],
      projects: [project('a'), project('b'), project('c', { is_favorite: 1 })],
      events: [block('b', '09:00', '10:30'), block('a', '11:00', '11:58')],
    });
    expect(list.map((p) => [p.uuid, p.goal, p.left])).toEqual([
      ['b', 150, 60],
      ['a', 60, 0],
      ['c', 0, 0],
    ]);
    expect(projectRows(list).map((r) => r.kind)).toEqual([
      'project',
      'project',
      'favourites',
      'project',
    ]);
    expect(projectRows([]).map((r) => r.kind)).toEqual(['none']);
  });

  test('hours are written short', () => {
    const t = (k: string, o?: Record<string, unknown>) => `${k}:${o?.n}`;
    expect(hoursText(150, t)).toMatch(/2.*30/);
  });
});

describe('colours and dates of the event sheet', () => {
  const pt = {
    dark: true,
    style: 'standard',
    card: '#1C1C1E',
    ink: '#F5F5F7',
    neutralEv: '#E4DDD3',
  };

  test('a block without colour or category has the colour of its project, before the one of its calendar', () => {
    const p = pt as unknown as PlannerTheme;
    const cal = { color: '#00FF00' };
    expect(eventColor(p, { color: null, linkColor: '#0000FF' }, null, cal)).toBe('#0000FF');
    expect(eventColor(p, { color: null }, null, cal)).toBe('#00FF00');
    expect(eventColor(p, { color: null }, null, null)).toBe('#E4DDD3');
  });

  test('without a colour the sheet is grey, with one it takes it', () => {
    const p = pt as unknown as PlannerTheme;
    expect(sheetTheme(p, null).sheet).toBe('#343436');
    expect(sheetTheme(p, '#FF0000').sheet).not.toBe(sheetTheme(p, null).sheet);
  });

  test('the date under the hour has the year only when it is not this one', () => {
    const month = () => 'December';
    const weekday = () => 'Monday';
    expect(dayUnder('2026-12-28', month, weekday, 2026)).toBe('Mon 28 Dec');
    expect(dayUnder('2026-12-28', month, weekday, 2027)).toBe('Mon 28 Dec 26');
  });
});
