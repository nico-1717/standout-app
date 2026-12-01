import { memoryDb } from '@/core/db/__tests__/testDb';
import { HabitsRepo } from '@/features/habits/repo';
import { TasksRepo } from '@/features/tasks/repo';

import { applyWidgetActions } from '../actions';
import { habitsListWidget, todoListWidget } from '../widgets';

const TODAY = '2026-11-18';

const timeline = (pending: { id: string; done: boolean }[]) => async () => [
  { date: new Date(), props: { pending } },
];

describe('widgets: taps on the home screen', () => {
  it('saves a habit tapped in the widget, once', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const water = habits.create({ name: 'Water', start_date: '2026-11-01' });
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: true }]) as never);

    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(1);
    expect(habits.log(water, TODAY)?.status).toBe('done');
    // the widget still says "done": nothing more to change
    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(0);
    expect(habits.log(water, TODAY)?.status).toBe('done');
  });

  it('removes the check when the habit was un-ticked in the widget', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const water = habits.create({ name: 'Water', start_date: '2026-11-01' });
    habits.checkIn(water, TODAY, 'toggle');
    jest
      .mocked(habitsListWidget.getTimeline)
      .mockImplementation(timeline([{ id: water, done: false }]) as never);

    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(1);
    expect(habits.log(water, TODAY)).toBeNull();
  });

  it('completes a task ticked in the widget and ignores unknown ones', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    const id = tasks.create({ title: 'Call', due_date: TODAY });
    jest.mocked(habitsListWidget.getTimeline).mockImplementation(timeline([]) as never);
    jest.mocked(todoListWidget.getTimeline).mockImplementation(
      timeline([
        { id, done: true },
        { id: 'gone', done: true },
      ]) as never,
    );

    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(1);
    expect(tasks.get(id)?.is_done).toBe(1);
    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(0);
  });

  it('does nothing when the widget cannot be read', async () => {
    const habits = new HabitsRepo(memoryDb(), undefined, undefined, () => TODAY);
    const tasks = new TasksRepo(memoryDb());
    jest.mocked(habitsListWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    jest.mocked(todoListWidget.getTimeline).mockRejectedValue(new Error('no widget'));
    expect(await applyWidgetActions({ habits, tasks }, TODAY)).toBe(0);
  });
});
