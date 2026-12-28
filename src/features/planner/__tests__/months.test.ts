import { memoryDb } from '@/core/db/__tests__/testDb';
import { upsertRow } from '@/core/sync/rows';

import { BookRepo } from '../book';
import { changeAll, movedDays, shiftedView } from '../bulk';
import type { EventView } from '../events';
import {
  asMonthsSeen,
  DiaryDays,
  firstDay,
  itemAt,
  lastDay,
  MonthEvents,
  monthIndex,
  offsetsOf,
  rollItems,
  weeksOf,
} from '../monthsLogic';
import { PlannerRepo } from '../repo';

describe('the months that scroll', () => {
  const dec = monthIndex('2026-12-28');

  test('a month has only its own days', () => {
    expect([firstDay(dec), lastDay(dec)]).toEqual(['2026-12-01', '2026-12-31']);
    const weeks = weeksOf(dec);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]!.days[0]).toBeNull();
    expect(weeks[0]!.days[1]).toBe('2026-12-01');
    expect(weeks.flatMap((w) => w.days).filter(Boolean)).toHaveLength(31);
    expect(firstDay(dec + 1)).toBe('2027-01-01');
  });

  test('what scrolls: names and months, pairs from the month of today, whole years', () => {
    expect(rollItems(1, dec).filter((i) => i.kind === 'name')).toHaveLength(15 * 12 + 1);
    const four = rollItems(4, dec).find((i) => i.kind === 'months' && i.months.includes(dec))!;
    expect(four).toMatchObject({ months: [dec, dec + 1] });
    const year = rollItems(12, dec).find((i) => i.kind === 'months' && i.months.includes(dec))!;
    expect(year.kind === 'months' && year.months[0]).toBe(2026 * 12);
    expect([asMonthsSeen('4'), asMonthsSeen('3'), asMonthsSeen(null)]).toEqual([4, 1, 1]);
  });

  test('which one is on top', () => {
    const offsets = offsetsOf(rollItems(2, dec).slice(0, 4), () => 100);
    expect(offsets).toEqual([0, 100, 200, 300, 400]);
    expect([0, 99, 100, 250, 9999].map((y) => itemAt(offsets, y))).toEqual([0, 0, 1, 2, 3]);
  });

  test('events are read in groups of six months, once; a trip across two months is in both', () => {
    const trip = { date: '2026-12-30', endDate: '2027-01-03' } as EventView;
    const load = jest.fn((from: string) => (from <= '2027-01-03' ? [trip] : []));
    const events = new MonthEvents(load);
    expect(events.of(dec)).toEqual([trip]);
    expect(events.of(dec)).toBe(events.of(dec));
    expect(events.of(dec + 1)).toEqual([trip]);
    expect(events.of(dec - 1)).toEqual([]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('the diary of a month is read once', () => {
    const read = jest.fn(() => ({
      '2026-12-01': { has_text: 1, has_lists: 0 },
      '2026-12-02': { has_text: 0, has_lists: 0 },
    }));
    const days = new DiaryDays(read);
    expect(days.of('2026-12')).toEqual({ '2026-12-01': true });
    days.of('2026-12');
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('the same change on many events', () => {
  const setup = () => {
    const db = memoryDb();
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
    return { repo: new PlannerRepo(db), book: new BookRepo(db) };
  };

  test('earlier or later stays inside the day and keeps the length', () => {
    const e = { start: '23:00', end: '23:30', allDay: false, multiday: false } as EventView;
    expect(shiftedView(e, 60)).toMatchObject({ start: '23:29', end: '23:59' });
    expect(shiftedView(e, -30)).toMatchObject({ start: '22:30', end: '23:00' });
    const day = { ...e, allDay: true };
    expect(shiftedView(day, 60)).toBe(day);
  });

  test('a long one moves whole; of one that repeats only that time moves, with its guests', () => {
    const { repo, book } = setup();
    const trip = repo.create({
      title: 'Trip',
      date: '2027-01-04',
      endDate: '2027-01-06',
      allDay: true,
    });
    const gym = repo.create({
      title: 'Gym',
      date: '2027-01-05',
      start: '18:00',
      end: '19:00',
      repeat: 'weekly',
    });
    book.setGuests(gym, [{ email: 'a@b.it', name: 'Ada', contactUuid: null }]);
    const seen = repo.eventsInRange('2027-01-05', '2027-01-05');
    const ids = changeAll(repo, book, seen, (e) => movedDays(e, 1));
    expect(ids.size).toBe(2);
    expect(repo.row(trip)).toMatchObject({ event_date: '2027-01-05', end_date: '2027-01-07' });
    const on = (d: string) => repo.eventsInRange(d, d).filter((e) => e.title === 'Gym').length;
    expect(['2027-01-05', '2027-01-06', '2027-01-12'].map(on)).toEqual([0, 1, 1]);
    const moved = ids.get(seen.find((e) => e.title === 'Gym')!.uid)!;
    expect(moved).not.toBe(gym);
    expect(book.guests(moved).map((g) => g.email)).toEqual(['a@b.it']);
  });
});
