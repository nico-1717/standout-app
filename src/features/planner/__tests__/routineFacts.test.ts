import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';

import { PlannerRepo } from '../repo';
import { clockPlus, routineCards, stepMinutes, stepsFromDays } from '../routineFacts';

const DAY = '2030-02-06';
function repoWith() {
  const db = memoryDb();
  migrate(db);
  const repo = new PlannerRepo(db);
  const id = repo.saveRoutine({
    name: 'Morning',
    color: '#F2D04F',
    items: [
      { name: 'Shower', minutes: 10 },
      { name: 'Breakfast', minutes: 20 },
    ],
  })!;
  return { repo, id };
}

test('a routine starts at the hour of the last time it was used, else at 7', () => {
  const { repo, id } = repoWith();
  const card = () => routineCards(repo.routines(), repo.routineItems(), repo.routineStarts())[0]!;
  expect(card()).toMatchObject({ start: '07:00', total: 30 });
  repo.insertRoutine(id, '2030-02-05', '08:15');
  repo.insertRoutine(id, '2030-02-03', '06:00');
  expect(card().start).toBe('08:15');
});

test('a placed routine moves all together and stays inside the day', () => {
  const { repo, id } = repoWith();
  repo.insertRoutine(id, DAY, '07:00');
  const pieces = () => repo.eventsInRange(DAY, DAY);
  expect(repo.moveRoutineBlock(pieces(), 9 * 60)).toBe(true);
  expect(pieces().map((e) => [e.start, e.end])).toEqual([
    ['09:00', '09:10'],
    ['09:10', '09:30'],
  ]);
  repo.moveRoutineBlock(pieces(), 1439);
  expect(pieces()[1]!.end).toBe('23:59');
  expect(repo.moveRoutineBlock(pieces(), 1439)).toBe(false);
  expect(repo.moveRoutineBlock([], 60)).toBe(false);
});

test('minutes: by five, by one under five', () => {
  expect([1, 4, 5, 7, 10].map((m) => stepMinutes(m, true))).toEqual([2, 5, 10, 10, 15]);
  expect([1, 4, 5, 7, 10].map((m) => stepMinutes(m, false))).toEqual([1, 3, 4, 5, 5]);
  expect(clockPlus('23:50', 30)).toBe('23:59');
});

test('suggests the short things that come back, not the ones already there', () => {
  const { repo, id } = repoWith();
  for (const date of ['2030-02-01', '2030-02-02']) {
    repo.create({ title: 'Vitamins', date, start: '08:00', end: '08:05' });
    repo.create({ title: 'shower', date, start: '08:10', end: '08:20' });
    repo.create({ title: 'Lesson', date, start: '09:00', end: '11:00' });
    repo.insertRoutine(id, date, '07:00');
  }
  repo.create({ title: 'Once', date: '2030-02-01', start: '12:00', end: '12:10' });
  expect(stepsFromDays(repo.eventsInRange('2030-02-01', DAY), new Set(['shower']))).toEqual([
    { name: 'Vitamins', minutes: 5 },
  ]);
});
