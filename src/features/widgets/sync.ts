import { Platform } from 'react-native';

import type { Services } from '@/core/app/AppProvider';
import { localToday } from '@/features/tasks/groups';

import { applyWidgetActions } from './actions';
import {
  calendarSnapshot,
  focusSnapshot,
  habitsSnapshot,
  pillsSnapshot,
  todoSnapshot,
} from './snapshots';
import {
  calendarNextWidget,
  focusWeekWidget,
  habitsListWidget,
  habitsRingWidget,
  habitsWeekWidget,
  pillsTodayWidget,
  pomodoroStartWidget,
  todoListWidget,
} from './widgets';

/**
 * First saves what was tapped on the home screen, then sends the current data to every widget (iOS only; elsewhere it
 * does nothing). `onSaved` is called when a tap changed the data, so the screens read it again.
 */
export async function syncWidgets(
  s: Pick<Services, 'habits' | 'tasks' | 'planner' | 'pomodoro' | 'pills'>,
  onSaved?: () => void,
): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const now = new Date();
  try {
    if ((await applyWidgetActions(s, localToday(now))) > 0) onSaved?.();
  } catch (e) {
    if (__DEV__) console.warn('widget taps', e);
  }
  const run = (name: string, fn: () => void) => {
    try {
      fn();
    } catch (e) {
      // a broken widget must never break the app
      if (__DEV__) console.warn(`widget ${name}`, e);
    }
  };
  run('habits', () => {
    const snap = habitsSnapshot(s.habits, localToday(now));
    habitsRingWidget.updateSnapshot(snap);
    habitsListWidget.updateSnapshot(snap);
    habitsWeekWidget.updateSnapshot(snap);
  });
  run('todo', () => todoListWidget.updateSnapshot(todoSnapshot(s.tasks, now)));
  run('calendar', () => calendarNextWidget.updateSnapshot(calendarSnapshot(s.planner, now)));
  run('focus', () => {
    const snap = focusSnapshot(s.pomodoro, now);
    focusWeekWidget.updateSnapshot(snap);
    pomodoroStartWidget.updateSnapshot(snap);
  });
  run('pills', () => pillsTodayWidget.updateSnapshot(pillsSnapshot(s.pills, now)));
}
