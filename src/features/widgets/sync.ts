import { Platform } from 'react-native';

import type { Services } from '@/core/app/AppProvider';
import { localToday } from '@/features/tasks/groups';

import { applyWidgetActions } from './actions';
import {
  calendarSnapshot,
  focusSnapshot,
  flashcardsSnapshot,
  habitsSnapshot,
  noteSnapshot,
  pillsSnapshot,
  projectsSnapshot,
  todoSnapshot,
} from './snapshots';
import {
  calendarNextWidget,
  flashcardsWidget,
  focusWeekWidget,
  habitsListWidget,
  habitsRingWidget,
  habitsWeekWidget,
  pillsTodayWidget,
  pomodoroStartWidget,
  projectsWidget,
  quickNoteWidget,
  todoListWidget,
} from './widgets';

/**
 * First saves what was tapped on the home screen, then sends the current data to every widget (iOS only; elsewhere it
 * does nothing). `onSaved` is called when a tap changed the data, so the screens read it again.
 */
export async function syncWidgets(
  s: Pick<
    Services,
    | 'habits'
    | 'tasks'
    | 'planner'
    | 'pomodoro'
    | 'pills'
    | 'flashcards'
    | 'projects'
    | 'notes'
    | 'plan'
  >,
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
  // the group chosen on the small habits widget (today, week, month) is kept
  const habitsView = await chosenHabitsView();
  run('habits', () => {
    const snap = habitsSnapshot(s.habits, localToday(now));
    habitsRingWidget.updateSnapshot(snap);
    habitsListWidget.updateSnapshot(habitsView ? { ...snap, view: habitsView } : snap);
    habitsWeekWidget.updateSnapshot(snap);
  });
  run('todo', () => todoListWidget.updateSnapshot(todoSnapshot(s.tasks, now)));
  // the "only important" switch chosen on the widget is kept
  const onlyImportant = await chosenImportant();
  run('calendar', () =>
    calendarNextWidget.updateSnapshot(calendarSnapshot(s.planner, now, onlyImportant)),
  );
  run('focus', () => {
    const snap = focusSnapshot(s.pomodoro, now, s.projects);
    focusWeekWidget.updateSnapshot(snap);
    pomodoroStartWidget.updateSnapshot(snap);
  });
  run('pills', () => pillsTodayWidget.updateSnapshot(pillsSnapshot(s.pills, now)));
  run('projects', () => projectsWidget.updateSnapshot(projectsSnapshot(s.projects, s.plan)));
  run('note', () => quickNoteWidget.updateSnapshot(noteSnapshot(s.notes)));
  // the deck chosen on the widget is kept; the cards are new every time
  const chosen = await chosenDeck();
  run('flashcards', () =>
    flashcardsWidget.updateSnapshot(flashcardsSnapshot(s.flashcards, chosen)),
  );
}

async function chosenDeck(): Promise<string> {
  try {
    const entries = await flashcardsWidget.getTimeline();
    return entries[entries.length - 1]?.props.deckId ?? '';
  } catch {
    return '';
  }
}

async function chosenImportant(): Promise<boolean> {
  try {
    const entries = await calendarNextWidget.getTimeline();
    return entries[entries.length - 1]?.props.onlyImportant === true;
  } catch {
    return false;
  }
}

async function chosenHabitsView(): Promise<'today' | 'week' | 'month' | undefined> {
  try {
    const entries = await habitsListWidget.getTimeline();
    return entries[entries.length - 1]?.props.view;
  } catch {
    return undefined;
  }
}
