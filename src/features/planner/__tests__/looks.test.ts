import { memoryDb } from '@/core/db/__tests__/testDb';

import { shortBirthday } from '../DateMarks';
import type { EventView } from '../events';
import { dayColor, eventLook, styleFromName } from '../looks';
import type { PlannerTheme } from '../plannerTheme';
import { PlannerRepo, type Calendar } from '../repo';

const pt = { dark: true, card: '#1C1C1E', neutralEv: '#E4DDD3' } as unknown as PlannerTheme;
const cal = (uuid: string, name: string, color: string | null = null) =>
  ({ uuid, name, color, ...styleFromName(name) }) as unknown as Calendar;
const calendars = [
  cal('main', 'Main'),
  cal('hol', 'Festività in Italia'),
  cal('bd', 'Birthdays'),
  cal('vac', 'Vacation', '#B890F0'),
];
const look = { pt, categories: [], calendars };
const ev = (over: Partial<EventView>) =>
  ({
    title: 'x',
    calendarUuid: 'main',
    categoryUuid: null,
    projectUuid: null,
    color: null,
    importance: 'normal',
    type: 'event',
    allDay: true,
    multiday: false,
    days: 1,
    ...over,
  }) as EventView;

describe('how an event looks in the calendar', () => {
  test('a calendar gets its style from its name', () => {
    expect(styleFromName('Compleanni').look).toBe('birthday');
    expect(styleFromName('Holidays in Italy')).toEqual({ look: 'day', icon: 'star' });
    expect(styleFromName('Vacanze')).toEqual({ look: 'day', icon: 'case' });
    expect(styleFromName('Work transfer')).toEqual({ look: 'day', icon: 'brief' });
    expect(styleFromName('Lavoro').look).toBe('plain');
  });

  test('a holiday takes the whole day, green when its calendar has no colour, and Christmas has a tree', () => {
    const xmas = ev({ calendarUuid: 'hol', title: 'Natale' });
    expect(eventLook(xmas, look)).toEqual({ look: 'day', icon: 'tree', color: '#30D158' });
    expect(eventLook(ev({ calendarUuid: 'hol', title: 'Epifania' }), look).icon).toBe('star');
    expect(dayColor([xmas], look)).toBe('#30D158');
  });

  test('in a vacation all its days have its colour, also on a holiday in the middle', () => {
    const trip = ev({ calendarUuid: 'vac', multiday: true, days: 6 });
    expect(dayColor([ev({ calendarUuid: 'hol' }), trip], look)).toBe('#B890F0');
  });

  test('an event with its hour does not colour the day', () => {
    const flight = ev({ calendarUuid: 'vac', allDay: false });
    expect(eventLook(flight, look).look).toBe('plain');
    expect(dayColor([flight], look)).toBeNull();
  });

  test('a birthday is recognised in any calendar, a project date is a flag', () => {
    expect(eventLook(ev({ title: "Mum's birthday" }), look)).toEqual({
      look: 'birthday',
      icon: 'cake',
      color: '#FF8AC0',
    });
    const exam = ev({ projectUuid: 'p', importance: 'high', allDay: false });
    expect(eventLook(exam, look).look).toBe('flag');
    expect(eventLook({ ...exam, importance: 'normal' }, look).look).toBe('plain');
  });

  test('in the month a birthday is only the name', () => {
    for (const t of ["Sara's birthday", 'Compleanno di Sara', 'Sara – Compleanno', 'Sara'])
      expect(shortBirthday(t)).toBe('Sara');
    expect(shortBirthday('Birthday')).toBe('Birthday');
  });

  test('a style chosen by hand wins over the name', () => {
    const repo = new PlannerRepo(memoryDb());
    const id = repo.addCalendar('Lab', '#F2A65A');
    expect(repo.calendars()[0]).toMatchObject({ look: 'plain', icon: null });
    repo.setCalendarStyle(id, { look: 'day', icon: 'plane' });
    expect(repo.calendars()[0]).toMatchObject({ name: 'Lab', look: 'day', icon: 'plane' });
  });
});
