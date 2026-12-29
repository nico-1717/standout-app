import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { upsertRow } from '@/core/sync/rows';
import { DEFAULT_REMINDERS, planReminders } from '@/features/reminders/plan';

import { eventsDue } from '../eventReminders';
import {
  ageOn,
  birthdayTitle,
  pickRange,
  readBirthday,
  sortOf,
  splitReminders,
  tripKinds,
  tripWeeks,
  writeBirthday,
} from '../kinds';
import { PlannerRepo } from '../repo';

const t = (k: string) => k.replace('planner.', '');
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
  return new PlannerRepo(db);
}

test('a birthday keeps the year and the gift ideas in the notes, with what was written there', () => {
  const notes = '🎂 2001\n☐ Climbing course\n☑ Book\nShe likes blue';
  const b = readBirthday(notes);
  expect(b).toEqual({
    born: 2001,
    gifts: [
      { text: 'Climbing course', done: false },
      { text: 'Book', done: true },
    ],
    rest: 'She likes blue',
  });
  expect(writeBirthday(b)).toBe(notes);
  expect(writeBirthday(readBirthday('just a note'))).toBe('just a note');
  expect(ageOn(2001, '2026-12-13')).toBe(25);
  expect(ageOn(3001, '2026-12-13')).toBeNull();
  expect(birthdayTitle(' Sara ', (n) => `${n}’s birthday`)).toBe('Sara’s birthday');
  expect(birthdayTitle('Compleanno di Sara', (n) => `${n}’s birthday`)).toBe('Compleanno di Sara');
});

test('the days of a trip: one tap for the end, the next one starts again', () => {
  const a = pickRange({ from: '2026-12-27', to: '2026-12-27', next: 'to' }, '2027-01-05');
  expect(a).toEqual({ from: '2026-12-27', to: '2027-01-05', next: 'from' });
  expect(pickRange(a, '2027-01-02')).toEqual({ from: '2027-01-02', to: '2027-01-02', next: 'to' });
  // un giorno prima dell'inizio è un inizio nuovo
  expect(pickRange({ ...a, next: 'to' }, '2026-12-20').from).toBe('2026-12-20');
  const weeks = tripWeeks('2026-12-27', '2027-01-05');
  expect(weeks).toHaveLength(4);
  expect(weeks[0]![0]).toBe('2026-12-21');
  expect(tripWeeks('2026-12-27', '2027-01-31').at(-1)!.includes('2027-01-31')).toBe(true);
});

test('the kinds of trip are the calendars that colour the day, plus the usual ones still missing', () => {
  const repo = setup();
  const work = repo.addCalendar('Work transfer', '#F7B267');
  repo.addCalendar('Holidays in Italy', null);
  const kinds = tripKinds(repo.calendars(), t);
  expect(kinds.map((k) => k.id)).toEqual([work, 'new:case', 'new:home']);
});

test('what an important date is comes from its title', () => {
  expect(['Physics exam', 'Consegna tesi', 'Meeting with Rossi', 'Party'].map(sortOf)).toEqual([
    'exam',
    'delivery',
    'meeting',
    'other',
  ]);
});

test('the nearest reminder goes with the event, the others stay on the phone', () => {
  expect(splitReminders([])).toEqual({ notify: 'none', notifyMin: 0, more: [] });
  expect(splitReminders([10080, 0])).toEqual({ notify: 'at_time', notifyMin: 0, more: [10080] });
  expect(splitReminders([10080, 1440])).toEqual({ notify: 'd1', notifyMin: 1440, more: [10080] });
});

test('the phone rings for the events: a week before, that morning, an hour before; not for a holiday', () => {
  const repo = setup();
  const bd = repo.addCalendar('Birthdays', null);
  const sara = repo.create({
    title: 'Sara’s birthday',
    date: '2020-12-20',
    allDay: true,
    calendarUuid: bd,
    repeat: 'yearly',
    notify: 'at_time',
  });
  repo.setMoreReminders(sara, [10080]);
  repo.create({ title: 'Dentist', date: '2026-12-14', start: '00:30', end: '01:00', notify: 'h1' });
  repo.create({ title: 'Quiet', date: '2026-12-14', start: '10:00', end: '11:00', notify: 'none' });
  const feste = repo.addCalendar('Holidays in Italy', null);
  repo.create({ title: 'Feast', date: '2026-12-15', allDay: true, calendarUuid: feste });

  const due = eventsDue(repo, '2026-12-13', 7, t);
  expect(due.map((d) => [d.title, d.date, d.minute]).sort()).toEqual([
    ['Dentist', '2026-12-13', 23 * 60 + 30],
    ['Sara’s birthday', '2026-12-13', 540],
    ['Sara’s birthday', '2026-12-20', 540],
  ]);
  const plan = (events: boolean) =>
    planReminders({
      now: new Date(2026, 11, 13, 10, 0),
      settings: { ...DEFAULT_REMINDERS, events },
      pills: [],
      habits: [],
      events: due,
      words: { pillsTitle: '', habitsTitle: '' },
    });
  // quello delle 9 di oggi è già passato
  expect(plan(true).map((r) => [r.title, r.kind])).toEqual([
    ['Dentist', 'event'],
    ['Sara’s birthday', 'event'],
  ]);
  expect(plan(false)).toEqual([]);
});
