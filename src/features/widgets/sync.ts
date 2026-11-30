import { Platform } from 'react-native';

import type { Services } from '@/core/app/AppProvider';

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
import { localToday } from '@/features/tasks/groups';

/** Sends the current data to every home screen widget (iOS only; elsewhere it does nothing). */
export function syncWidgets(
  s: Pick<Services, 'habits' | 'tasks' | 'planner' | 'pomodoro' | 'pills'>,
): void {
  if (Platform.OS !== 'ios') return;
  const now = new Date();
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
