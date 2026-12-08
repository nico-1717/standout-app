import { memoryDb } from '@/core/db/__tests__/testDb';
import { HabitsRepo } from '@/features/habits/repo';
import type { PlanInput } from '@/features/pills/logic';
import { PillsRepo } from '@/features/pills/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { TasksRepo } from '@/features/tasks/repo';

import { applyWidgetActions } from '../actions';
import { habitsListWidget, pillsTodayWidget, projectsWidget, todoListWidget } from '../widgets';

const TODAY = '2026-11-18';

const timeline = (pending: object[]) => async () => [{ date: new Date(), props: { pending } }];

const extra = () => ({
  pills: new PillsRepo(
    memoryDb(),
    () => TODAY,
    () => `${TODAY} 10:00:00`,
  ),
  projects: new ProjectsRepo(memoryDb()),
});

beforeEach(() => {
  for (const w of [habitsListWidget, todoListWidget, pillsTodayWidget, projectsWidget])
    jest.mocked(w.getTimeline).mockImplementation(timeline([]) as never);
});

describe('widgets: taps on the home screen', () => {
  it('saves a habit tapped in the widget, once', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const water = habits.create({ name: 'Water', start_date: '2026-11-01' });
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: true }]) as never);

    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(habits.log(water, TODAY)?.status).toBe('done');
    // the widget still says "done": nothing more to change
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(0);
    expect(habits.log(water, TODAY)?.status).toBe('done');
  });

  it('saves how many times a habit was done from the widget: taps add one, the ✕ takes one away', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const water = habits.create({ name: 'Water', start_date: '2026-11-01' });
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: true, count: 3 }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(3);
    expect(habits.log(water, TODAY)).toMatchObject({ status: 'done', completions: 3 });
    // the ✕ once: back to 2, still done
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: true, count: 2 }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(habits.log(water, TODAY)).toMatchObject({ status: 'done', completions: 2 });
    // down to 0: not done any more
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: false, count: 0 }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(2);
    expect(habits.log(water, TODAY)).toBeNull();
  });

  it('marks a slip on a habit to avoid, and the ✕ takes it back', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const sugar = habits.create({ name: 'No sugar', kind: 'quit', start_date: '2026-11-01' });
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: sugar, done: false }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(habits.log(sugar, TODAY)?.status).toBe('failed');
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: sugar, done: true }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(habits.log(sugar, TODAY)).toBeNull();
  });

  it('removes the check when the habit was un-ticked in the widget', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const water = habits.create({ name: 'Water', start_date: '2026-11-01' });
    habits.checkIn(water, TODAY, 'toggle');
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: false }]) as never);

    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(habits.log(water, TODAY)).toBeNull();
  });

  it('completes a task ticked in the widget and ignores unknown ones', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const id = tasks.create({ title: 'Call', due_date: TODAY });
    jest.mocked(habitsListWidget.getTimeline).mockImplementation(timeline([]) as never);
    jest.mocked(todoListWidget.getTimeline).mockImplementation(
      timeline([
        { id, done: true },
        { id: 'gone', done: true },
      ]) as never,
    );

    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(tasks.get(id)?.is_done).toBe(1);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(0);
  });

  it('does nothing when the widget cannot be read', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    jest.mocked(habitsListWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    jest.mocked(todoListWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    jest.mocked(pillsTodayWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    jest.mocked(projectsWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(0);
  });

  it('un-ticks a task that was un-ticked in the widget', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const id = tasks.create({ title: 'Call', due_date: TODAY });
    tasks.update(id, { is_done: true });
    jest
      .mocked(todoListWidget.getTimeline)
      .mockImplementation(timeline([{ id, done: false }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(tasks.get(id)?.is_done).toBe(0);
  });

  it('completes a sub-project ticked in the widget, and opens it again', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
    const parent = more.projects.create({ name: 'Thesis' })!;
    const chapter = more.projects.create({ name: 'Chapter 1', parent })!;
    jest
      .mocked(projectsWidget.getTimeline)
      .mockImplementation(timeline([{ id: chapter, done: true }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(more.projects.get(chapter)?.status).toBe('completed');
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(0);
    jest
      .mocked(projectsWidget.getTimeline)
      .mockImplementation(timeline([{ id: chapter, done: false }]) as never);
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(1);
    expect(more.projects.get(chapter)?.status).toBe('in_progress');
  });

  it('saves a pill taken in the widget at the time of the tap, and a skipped one', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const more = extra();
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
      start_date: TODAY,
      end_date: null,
      is_active: true,
    };
    more.pills.createPlan(plan);
    const [morning, evening] = more.pills.day(TODAY).doses;
    const tap = new Date(2026, 10, 18, 8, 5, 0).getTime();
    jest.mocked(pillsTodayWidget.getTimeline).mockImplementation(
      timeline([
        { id: morning!.uuid, status: 'taken', at: tap },
        { id: evening!.uuid, status: 'skipped', at: tap },
      ]) as never,
    );
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(2);
    expect(more.pills.dose(morning!.uuid)?.status).toBe('taken');
    expect(more.pills.dose(morning!.uuid)?.taken_at).toContain('08:05');
    expect(more.pills.dose(evening!.uuid)?.status).toBe('skipped');
    expect(await applyWidgetActions({ habits, tasks, ...more }, TODAY)).toBe(0);
  });
});
