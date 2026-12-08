import { memoryDb } from '@/core/db/__tests__/testDb';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { HabitsRepo } from '@/features/habits/repo';
import { QuickNoteStore } from '@/features/notes/quickNote';
import { PlannerRepo } from '@/features/planner/repo';
import { PillsRepo } from '@/features/pills/repo';
import type { PlanInput } from '@/features/pills/logic';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { TasksRepo } from '@/features/tasks/repo';

import {
  calendarSnapshot,
  flashcardsSnapshot,
  focusSnapshot,
  habitsSnapshot,
  noteSnapshot,
  pillsSnapshot,
  projectsSnapshot,
  todoSnapshot,
} from '../snapshots';

// Wednesday 18 November 2026, 10:00
const NOW = new Date(2026, 10, 18, 10, 0, 0);
const TODAY = '2026-11-18';

describe('widgets: habits', () => {
  it('lists today’s habits with their state and builds the week grid', () => {
    const db = memoryDb();
    const habits = new HabitsRepo(db, undefined, undefined, () => TODAY);
    const water = habits.create({ name: 'Water', start_date: '2026-11-01', color: '#0A84FF' });
    const read = habits.create({ name: 'Read', start_date: '2026-11-01' });
    habits.checkIn(water, TODAY, 'toggle');
    habits.checkIn(water, '2026-11-16', 'toggle');
    habits.checkIn(read, '2026-11-17', 'toggle');

    const snap = habitsSnapshot(habits, TODAY);
    expect(snap.total).toBe(2);
    expect(snap.done).toBe(1);
    expect(snap.rows.map((r) => [r.name, r.state])).toEqual([
      ['Water', 2],
      ['Read', 0],
    ]);
    expect(snap.todayIndex).toBe(2); // Wednesday
    // Monday done, Tuesday empty, Wednesday done, the rest is in the future
    expect(snap.week[0]!.days).toEqual([2, 0, 2, 3, 3, 3, 3]);
    expect(snap.week[1]!.days).toEqual([0, 2, 0, 3, 3, 3, 3]);
  });

  it('adds the weekly and monthly habits after the daily ones, with their progress', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const daily = habits.create({ name: 'Water', start_date: '2026-11-01' });
    const gym = habits.create({
      name: 'Gym',
      start_date: '2026-11-01',
      frequency_type: 'weekly',
      times_per_week: 3,
    });
    const tax = habits.create({
      name: 'Review',
      start_date: '2026-11-01',
      frequency_type: 'monthly',
      times_per_month: 4,
    });
    habits.checkIn(gym, '2026-11-16', 'toggle'); // Monday of this week
    habits.checkIn(gym, TODAY, 'toggle');
    habits.checkIn(tax, '2026-11-03', 'toggle');

    const snap = habitsSnapshot(habits, TODAY);
    expect(snap.rows.map((r) => r.name)).toEqual(['Water', 'Gym', 'Review']);
    expect(snap.rows[1]).toMatchObject({
      state: 2,
      period: { kind: 'weekly', base: 1, target: 3 },
    });
    expect(snap.rows[2]).toMatchObject({
      state: 0,
      period: { kind: 'monthly', base: 1, target: 4 },
    });
    // the ring and the count are about the daily habits only
    expect(snap.total).toBe(1);
    expect(snap.done).toBe(0);
    expect(daily).toBeTruthy();
    expect(snap.week.map((w) => w.name)).toEqual(['Water', 'Gym', 'Review']);
    // one ring each: today (daily habits), week and month, with the icons of their habits
    expect(snap.rings.map((r) => [r.key, r.done, r.total, r.items.length])).toEqual([
      ['today', 0, 1, 1],
      ['week', 2, 3, 1],
      ['month', 1, 4, 1],
    ]);
    expect(snap.rings[1]!.items[0]!.done).toBe(false);
  });

  it('flags a habit to avoid, done until you slip, so the widget shows a ✕', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const id = habits.create({ name: 'No sugar', kind: 'quit', start_date: '2026-11-01' });
    habits.create({ name: 'Read', start_date: '2026-11-01' });
    let snap = habitsSnapshot(habits, TODAY);
    expect(snap.rows.map((r) => [r.name, r.quit === true, r.state])).toEqual([
      ['No sugar', true, 2],
      ['Read', false, 0],
    ]);
    habits.checkIn(id, TODAY, 'toggle'); // "I did it"
    snap = habitsSnapshot(habits, TODAY);
    expect(snap.rows[0]).toMatchObject({ quit: true, state: 0 });
  });

  it('counts how many times a habit was done today', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const id = habits.create({ name: 'Water', start_date: '2026-11-01' });
    expect(habitsSnapshot(habits, TODAY).rows[0]).toMatchObject({ count: 0, goal: 1, state: 0 });
    habits.checkIn(id, TODAY, 'increment');
    habits.checkIn(id, TODAY, 'increment');
    expect(habitsSnapshot(habits, TODAY).rows[0]).toMatchObject({ count: 2, goal: 1, state: 2 });
  });

  it('leaves a ring out when there are no habits of that kind', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    habits.create({ name: 'Water', start_date: '2026-11-01' });
    expect(habitsSnapshot(habits, TODAY).rings.map((r) => r.key)).toEqual(['today']);
  });

  it('gives each habit its streak, with today when it is done', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const id = habits.create({ name: 'Water', start_date: '2026-11-01' });
    habits.checkIn(id, '2026-11-16', 'toggle');
    habits.checkIn(id, '2026-11-17', 'toggle');
    expect(habitsSnapshot(habits, TODAY).rows[0]).toMatchObject({ state: 0, streak: 2 });
    habits.checkIn(id, TODAY, 'toggle');
    expect(habitsSnapshot(habits, TODAY).rows[0]).toMatchObject({ state: 2, streak: 3 });
  });

  it('is empty without habits', () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    expect(habitsSnapshot(habits, TODAY)).toMatchObject({ total: 0, done: 0, rows: [], week: [] });
  });
});

describe('widgets: to do', () => {
  it('puts late and today first and counts what is due', () => {
    const tasks = new TasksRepo(memoryDb());
    tasks.create({ title: 'Later', due_date: '2026-12-01' });
    tasks.create({ title: 'Late', due_date: '2026-11-10' });
    tasks.create({ title: 'Today', due_date: TODAY, due_time: '18:00' });
    tasks.create({ title: 'No date' });
    const done = tasks.create({ title: 'Done', due_date: TODAY });
    tasks.update(done, { is_done: true });

    const snap = todoSnapshot(tasks, NOW);
    expect(snap.rows.map((r) => r.title)).toEqual(['Late', 'Today', 'Later', 'No date']);
    expect(snap.rows[0]!.late).toBe(true);
    expect(snap.rows[1]!.time).toBe('18:00');
    expect(snap.dueCount).toBe(2);
    expect(snap.openCount).toBe(4);
  });
});

describe('widgets: calendar', () => {
  it('builds the month grid and the next events', () => {
    const planner = new PlannerRepo(memoryDb());
    planner.create({ title: 'Past', date: TODAY, start: '08:00', end: '09:00' });
    planner.create({ title: 'Lunch', date: TODAY, start: '12:30', end: '13:30', color: '#34A853' });
    planner.create({ title: 'Exam', date: '2026-11-25', start: '09:00', end: '11:00' });

    const snap = calendarSnapshot(planner, NOW);
    expect(snap.monthLabel).toBe('November');
    // 1 November 2026 is a Sunday: six empty cells before it, in a Monday-first grid
    expect(snap.weeks[0]!.slice(0, 7).map((c) => c.day)).toEqual([0, 0, 0, 0, 0, 0, 1]);
    const days = snap.weeks.flat();
    expect(days.find((c) => c.today)!.day).toBe(18);
    expect(days.find((c) => c.day === 25)!.hasEvent).toBe(true);
    expect(days.find((c) => c.day === 19)!.hasEvent).toBe(false);
    expect(snap.weeks.every((w) => w.length === 7)).toBe(true);
    // the event that already ended is not "next"
    expect(snap.next.map((e) => e.title)).toEqual(['Lunch', 'Exam']);
    expect(snap.next[0]!.color).toBe('#34A853');
    expect(snap.next[0]!.start).toBe('12:30');
  });

  it('gives a day the colour of its first event, from the event or its category', () => {
    const planner = new PlannerRepo(memoryDb());
    const cat = planner.addCategory('Sport', '#FF9F0A');
    planner.create({
      title: 'Match',
      date: '2026-11-25',
      start: '20:00',
      end: '21:00',
      categoryUuid: cat,
    });
    planner.create({
      title: 'Late',
      date: '2026-11-25',
      start: '22:00',
      end: '23:00',
      color: '#34A853',
    });
    planner.create({ title: 'Plain', date: '2026-11-26', start: '09:00', end: '10:00' });

    const snap = calendarSnapshot(planner, NOW);
    const days = snap.weeks.flat();
    expect(days.find((c) => c.day === 25)!.color).toBe('#FF9F0A');
    expect(days.find((c) => c.day === 26)!.color).toBe('#4285F4');
    expect(days.find((c) => c.day === 27)!.color).toBeUndefined();
    expect(snap.next[0]!.color).toBe('#FF9F0A');
  });

  it('takes the colour of the calendar when the event has none, and never marks past days', () => {
    const planner = new PlannerRepo(memoryDb());
    const sport = planner.addCalendar('Sport', '#FF9F0A');
    planner.create({
      title: 'Partita',
      date: '2026-11-25',
      start: '20:00',
      end: '21:00',
      calendarUuid: sport,
    });
    planner.create({ title: 'Old', date: '2026-11-10', start: '09:00', end: '10:00' });
    const snap = calendarSnapshot(planner, NOW);
    const days = snap.weeks.flat();
    expect(days.find((c) => c.day === 25)!.color).toBe('#FF9F0A');
    expect(snap.next[0]!.color).toBe('#FF9F0A');
    // the 10th is in the past: no ring
    expect(days.find((c) => c.day === 10)!.color).toBeUndefined();
  });

  it('marks the important events, so the widget can show only those', () => {
    const planner = new PlannerRepo(memoryDb());
    planner.create({ title: 'Plain', date: '2026-11-25', start: '09:00', end: '10:00' });
    planner.create({
      title: 'Big',
      date: '2026-11-25',
      start: '11:00',
      end: '12:00',
      color: '#FF3B30',
      importance: 'high',
    });
    planner.create({ title: 'Plain too', date: '2026-11-26', start: '09:00', end: '10:00' });

    const snap = calendarSnapshot(planner, NOW, undefined, true);
    expect(snap.onlyImportant).toBe(true);
    expect(snap.next.map((e) => [e.title, e.important])).toEqual([
      ['Plain', false],
      ['Big', true],
      ['Plain too', false],
    ]);
    const days = snap.weeks.flat();
    expect(days.find((c) => c.day === 25)!.importantColor).toBe('#FF3B30');
    expect(days.find((c) => c.day === 26)!.importantColor).toBeUndefined();
    // the large widget's right column
    expect(snap.nextImportant.map((e) => e.title)).toEqual(['Big']);
  });
});

describe('widgets: focused time', () => {
  it('adds up the last 7 days, oldest first', () => {
    const db = memoryDb();
    let clock = new Date(2026, 10, 16, 9, 0, 0);
    const pomo = new PomodoroRepo(db, 1, () => clock);
    const first = pomo.start({ mode: 1 })!;
    clock = new Date(2026, 10, 16, 9, 30, 0);
    pomo.stop(first);
    clock = new Date(2026, 10, 18, 8, 0, 0);
    const second = pomo.start({ mode: 1 })!;
    clock = new Date(2026, 10, 18, 8, 10, 0);
    pomo.stop(second);

    const snap = focusSnapshot(pomo, NOW);
    expect(snap.days).toHaveLength(7);
    expect(snap.days[6]).toMatchObject({ today: true, seconds: 600 });
    // 16 November is two days before today: index 4
    expect(snap.days[4]!.seconds).toBe(1800);
    expect(snap.todaySeconds).toBe(600);
    expect(snap.running).toBe(false);
  });
});

describe('widgets: pills', () => {
  it('shows today’s doses and how many are taken', () => {
    const db = memoryDb();
    const pills = new PillsRepo(
      db,
      () => TODAY,
      () => `${TODAY} 10:00:00`,
    );
    const plan: PlanInput = {
      name: 'Vitamin D',
      dose: '1',
      notes: '',
      color: '#3B82F6',
      freq_type: 'daily',
      weekdays: '1111111',
      month_days: '',
      interval_days: 1,
      times: '08:00,20:00',
      start_date: '2026-11-18',
      end_date: null,
      is_active: true,
    };
    pills.createPlan(plan);
    const morning = pills.day(TODAY).doses[0]!;
    pills.setStatus(morning.uuid, 'taken');

    const snap = pillsSnapshot(pills, NOW);
    expect(snap.totalCount).toBe(2);
    expect(snap.takenCount).toBe(1);
    // the ones still to take come first
    expect(snap.rows.map((r) => [r.time, r.status])).toEqual([
      ['20:00', 'pending'],
      ['08:00', 'taken'],
    ]);
  });
});

describe('widgets: flashcards', () => {
  const noRandom = () => 0;

  it('offers the main decks that have cards and keeps the chosen one', () => {
    const fc = new FlashcardsRepo(memoryDb());
    const history = fc.createDeck({ name: 'History' })!;
    const maths = fc.createDeck({ name: 'Maths' })!;
    const empty = fc.createDeck({ name: 'Empty' })!;
    const inside = fc.createDeck({ name: 'Algebra', parent: maths })!;
    fc.addCard(history, 'Who was Caesar?', 'A Roman general');
    fc.addCard(inside, '2 + 2', '4');
    expect(empty).toBeTruthy();

    const snap = flashcardsSnapshot(fc, maths, noRandom);
    expect(snap.decks.map((d) => d.name)).toEqual(['History', 'Maths']);
    expect(snap.deckId).toBe(maths);
    // the card of the deck inside Maths belongs to Maths
    expect(snap.cards.filter((c) => c.deck === maths).map((c) => c.q[0]!.runs[0]!.t)).toEqual([
      '2 + 2',
    ]);
    expect(snap.cards.filter((c) => c.deck === history)).toHaveLength(1);
  });

  it('falls back to the first deck when the chosen one is gone, and is empty without cards', () => {
    const fc = new FlashcardsRepo(memoryDb());
    expect(flashcardsSnapshot(fc, 'x', noRandom)).toMatchObject({
      decks: [],
      deckId: '',
      cards: [],
    });
    const d = fc.createDeck({ name: 'One' })!;
    fc.addCard(d, 'Q', 'A');
    expect(flashcardsSnapshot(fc, 'gone', noRandom).deckId).toBe(d);
  });

  it('sends at most ten cards per deck', () => {
    const fc = new FlashcardsRepo(memoryDb());
    const d = fc.createDeck({ name: 'Big' })!;
    for (let i = 0; i < 25; i++) fc.addCard(d, `Q${i}`, `A${i}`);
    expect(flashcardsSnapshot(fc, d).cards).toHaveLength(10);
  });
});

describe('widgets: projects and note', () => {
  it('lists the projects in progress, favourites first', () => {
    const projects = new ProjectsRepo(memoryDb());
    const a = projects.create({ name: 'Alpha' })!;
    const b = projects.create({ name: 'Beta' })!;
    projects.update(b, { is_favorite: true });
    const done = projects.create({ name: 'Done' })!;
    projects.setStatus(done, 'completed');
    expect(a).toBeTruthy();

    const sub = projects.create({ name: 'Beta chapter', parent: b })!;
    const subDone = projects.create({ name: 'Beta intro', parent: b })!;
    projects.setStatus(subDone, 'completed');

    // no plan for today: the main projects in progress, favourites first, with their sub-projects
    const snap = projectsSnapshot(projects);
    expect(snap.planned).toBe(false);
    expect(snap.groups.map((g) => g.name)).toEqual(['Beta', 'Alpha']);
    // a finished sub-project stays, ticked
    expect(snap.groups[0]!.subs).toHaveLength(2);
    expect(snap.groups[0]!.subs).toEqual(
      expect.arrayContaining([
        { id: sub, name: 'Beta chapter', done: false },
        { id: subDone, name: 'Beta intro', done: true },
      ]),
    );
  });

  it('shows the note without the spaces around it', () => {
    const notes = new QuickNoteStore(memoryDb());
    expect(noteSnapshot(notes).body).toBe('');
    notes.write('  buy milk\n');
    expect(noteSnapshot(notes).body).toBe('buy milk');
  });
});
