import { Platform } from 'react-native';

import i18n from '@/core/i18n';
import type { PomodoroSettings } from '@/features/pomodoro/settings';
import { clock, elapsedSeconds, human, remainingSeconds, stampMs } from '@/features/pomodoro/logic';
import type { PomodoroRepo } from '@/features/pomodoro/repo';

import { pomodoroActivity } from './widgets';

/**
 * What the running Pomodoro shows on the lock screen and in the Dynamic Island. The timer itself is drawn by the
 * system (it keeps counting with the app closed); the app only sends the moments it starts, pauses and ends.
 */
export type PomodoroActivityProps = {
  kind: 'focus' | 'break' | 'stopwatch';
  paused: boolean;
  title: string;
  pausedText: string;
  doneText: string;
  subtitle: string;
  /** the clock as text, shown while paused */
  clockText: string;
  /** when the countdown started (ms) */
  startMs: number;
  /** countdown: when it ends (ms). Stopwatch: when it started, moved forward by the paused time (ms) */
  anchorMs: number;
};

const UNTITLED_BREAK_MIN = 5;

export function pomodoroActivityProps(
  session: ReturnType<PomodoroRepo['active']>,
  brk: PomodoroSettings['current_break'],
  nowMs: number,
): PomodoroActivityProps | null {
  // only words the website already has: the app copies its translations and adds none of its own
  const pausedText = i18n.t('pomodoro.sessione_in_pausa');
  const doneText = i18n.t('pomodoro.completato');
  if (session) {
    const paused = session.status === 'pausa';
    if (session.mode === 1) {
      const elapsed = elapsedSeconds(session, nowMs);
      return {
        pausedText,
        doneText,
        kind: 'stopwatch',
        paused,
        title: i18n.t('pomodoro.cronometro'),
        subtitle: '',
        clockText: clock(elapsed),
        startMs: nowMs - elapsed * 1000,
        anchorMs: nowMs - elapsed * 1000,
      };
    }
    const left = Math.max(0, remainingSeconds(session, nowMs) ?? 0);
    return {
      pausedText,
      doneText,
      kind: 'focus',
      paused,
      title: i18n.t('pomodoro.concentrazione'),
      subtitle: human((session.planned_duration_min ?? 0) * 60),
      clockText: clock(left),
      startMs: nowMs - elapsedSeconds(session, nowMs) * 1000,
      anchorMs: nowMs + left * 1000,
    };
  }
  if (brk) {
    const start = stampMs(brk.start_time);
    const total = (brk.planned_duration_min || UNTITLED_BREAK_MIN) * 60;
    const left = Math.max(0, total - Math.floor((nowMs - start) / 1000));
    return {
      pausedText,
      doneText: i18n.t('pomodoro.pausa_conclusa'),
      kind: 'break',
      paused: false,
      title: i18n.t('pomodoro.pausa'),
      subtitle: human(total),
      clockText: clock(left),
      startMs: start,
      anchorMs: nowMs + left * 1000,
    };
  }
  return null;
}

/** Starts, updates or ends the Live Activity so that it matches the Pomodoro that is running now (iOS only). */
export function syncPomodoroActivity(
  pomodoro: PomodoroRepo,
  brk: PomodoroSettings['current_break'],
  nowMs: number = Date.now(),
): void {
  if (Platform.OS !== 'ios') return;
  try {
    const props = pomodoroActivityProps(pomodoro.active(), brk, nowMs);
    const [running, ...extra] = pomodoroActivity.getInstances();
    for (const old of extra) void old.end('immediate');
    if (!props) {
      if (running) void running.end('immediate');
      return;
    }
    const stale = props.paused || props.kind === 'stopwatch' ? undefined : new Date(props.anchorMs);
    if (running) void running.update(props, stale);
    else pomodoroActivity.start(props, 'standout:///pomodoro', stale);
  } catch (e) {
    // the activity is a nicety: if it cannot start (disabled by the user, too many activities) the timer still works
    if (__DEV__) console.warn('pomodoro activity', e);
  }
}
