import type { Services } from '@/core/app/AppProvider';
import { isSuccess, stateOf } from '@/features/habits/logic';
import { localStamp } from '@/features/pills/repo';

import { habitsListWidget, pillsTodayWidget, projectsWidget, todoListWidget } from './widgets';
import { habitCount, type PillAction, type WidgetAction } from './snapshots';

/**
 * Taps made on the home screen. The widget already shows the result; here the app saves it in its database.
 * It reads what the widget remembers and applies only what is still different (so running it twice is harmless).
 * Returns how many changes it made.
 */
export async function applyWidgetActions(
  s: Pick<Services, 'habits' | 'tasks' | 'pills' | 'projects'>,
  today: string,
): Promise<number> {
  let changes = 0;
  const habits = await pendingOf(() => habitsListWidget.getTimeline());
  for (const a of habits) {
    const habit = s.habits.get(a.id);
    if (!habit) continue;
    if (habit.kind !== 'quit' && a.count !== undefined) {
      // a habit to build: done as many times as the widget says (each tap one more, the ✕ one less)
      let have = habitCount(habit, s.habits.log(a.id, today)).count;
      const want = Math.max(0, Math.min(50, a.count));
      while (have !== want) {
        s.habits.checkIn(a.id, today, have < want ? 'increment' : 'decrement');
        have += have < want ? 1 : -1;
        changes++;
      }
      continue;
    }
    const isDone = isHabitDone(s, a.id, today);
    if (isDone !== a.done) {
      s.habits.checkIn(a.id, today, 'toggle');
      changes++;
    }
  }
  const todos = await pendingOf(() => todoListWidget.getTimeline());
  for (const a of todos) {
    const task = s.tasks.get(a.id);
    if (task && (task.is_done === 1) !== a.done) {
      s.tasks.update(a.id, { is_done: a.done });
      changes++;
    }
  }
  const subs = await pendingOf(() => projectsWidget.getTimeline());
  for (const a of subs) {
    const p = s.projects.get(a.id);
    if (p && (p.status === 'completed') !== a.done) {
      s.projects.setStatus(a.id, a.done ? 'completed' : 'in_progress');
      changes++;
    }
  }
  for (const a of await pillActions()) {
    const dose = s.pills.dose(a.id);
    if (!dose || dose.status === a.status) continue;
    s.pills.setStatus(
      a.id,
      a.status,
      a.status === 'taken' ? localStamp(new Date(a.at)) : undefined,
    );
    changes++;
  }
  return changes;
}

async function pillActions(): Promise<PillAction[]> {
  try {
    const entries = await pillsTodayWidget.getTimeline();
    return entries.flatMap((e) => e.props.pending ?? []);
  } catch {
    return [];
  }
}

async function pendingOf(
  read: () => Promise<{ props: { pending?: WidgetAction[] } }[]>,
): Promise<WidgetAction[]> {
  try {
    const entries = await read();
    return entries.flatMap((e) => e.props.pending ?? []);
  } catch {
    return [];
  }
}

function isHabitDone(s: Pick<Services, 'habits'>, id: string, day: string): boolean {
  const h = s.habits.get(id);
  if (!h) return false;
  return isSuccess(h, stateOf(h, day, s.habits.log(id, day), day));
}
