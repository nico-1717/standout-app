import type { Services } from '@/core/app/AppProvider';
import { isSuccess, stateOf } from '@/features/habits/logic';

import { habitsListWidget, todoListWidget } from './widgets';
import type { WidgetAction } from './snapshots';

/**
 * Taps made on the home screen. The widget already shows the result; here the app saves it in its database.
 * It reads what the widget remembers and applies only what is still different (so running it twice is harmless).
 * Returns how many changes it made.
 */
export async function applyWidgetActions(
  s: Pick<Services, 'habits' | 'tasks'>,
  today: string,
): Promise<number> {
  let changes = 0;
  const habits = await pendingOf(() => habitsListWidget.getTimeline());
  for (const a of habits) {
    const habit = s.habits.get(a.id);
    if (!habit) continue;
    const isDone = isHabitDone(s, a.id, today);
    if (isDone !== a.done) {
      s.habits.checkIn(a.id, today, 'toggle');
      changes++;
    }
  }
  const todos = await pendingOf(() => todoListWidget.getTimeline());
  for (const a of todos) {
    if (a.done && s.tasks.get(a.id)?.is_done === 0) {
      s.tasks.update(a.id, { is_done: true });
      changes++;
    }
  }
  return changes;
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
