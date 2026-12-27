import { Platform } from 'react-native';

import i18n from '@/core/i18n';
import { breakTipIndex } from '@/features/pomodoro/breakTips';
import { endMs } from '@/features/pomodoro/control';
import { clock, elapsedSeconds, human, remainingSeconds, stampMs } from '@/features/pomodoro/logic';
import { zeroMs } from '@/features/pomodoro/notes';
import type { PomodoroRepo } from '@/features/pomodoro/repo';
import { lengthsFor, type PomodoroSettings } from '@/features/pomodoro/settings';

import { pomodoroActivity } from './widgets';

/**
 * What the running Pomodoro shows on the lock screen and in the Dynamic Island. The timer itself is drawn by the
 * system (it keeps counting with the app closed); the app only sends the moments it starts, pauses and ends. When a timer ends
 * with the app closed the activity becomes «stale»: that is when it draws its finished version by itself.
 */
export type PomodoroActivityProps = {
  kind: 'focus' | 'break' | 'stopwatch' | 'done';
  paused: boolean;
  /** the session, or the start of the break: it is written on the buttons */
  about: string;
  name: string;
  color: string;
  /** beside the name: «until 14:53», «Paused» */
  note: string;
  /** beside the name once the time is over: «25 min done» */
  doneNote: string;
  /** the clock as text, shown while paused */
  clockText: string;
  /** when the countdown started (ms) */
  startMs: number;
  /** countdown: when it ends (ms). Done: when it ended. Stopwatch: when it started, moved forward by the paused time (ms) */
  anchorMs: number;
  tip: string;
  words: {
    add: string;
    pause: string;
    start: string;
    ready: string;
  };
};

export interface ActivityProject {
  name: string;
  color?: string | null;
}

const FALLBACK = '#FF9F0A';
const BREAK = '#40C8E0';
const UNTITLED_BREAK_MIN = 5;
/** Finished and never closed: after this it leaves the lock screen. */
export const DONE_SHOWN_MS = 2 * 3_600_000;

const hour = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function pomodoroActivityProps(
  st: {
    active: ReturnType<PomodoroRepo['active']>;
    done: ReturnType<PomodoroRepo['lastCompleted']>;
    settings: PomodoroSettings;
  },
  projectOf: (id: string | null) => ActivityProject | null,
  nowMs: number,
): PomodoroActivityProps | null {
  const { active: session, settings } = st;
  const brk = settings.current_break;
  const words = {
    add: i18n.t('pomodoro.la_aggiungi'),
    pause: i18n.t('pomodoro.la_pausa', {
      n: lengthsFor(settings, (session ?? st.done)?.project_uuid ?? null)[1],
    }),
    start: i18n.t('pomodoro.la_inizia'),
    ready: i18n.t('pomodoro.la_pronto'),
  };
  const look = (id: string | null) => {
    const p = projectOf(id);
    return {
      name: p?.name ?? 'Pomodoro',
      color: p?.color && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : FALLBACK,
    };
  };

  if (session) {
    const paused = session.status === 'pausa';
    const base = { ...look(session.project_uuid), about: session.uuid, paused, tip: '', words };
    const elapsed = elapsedSeconds(session, nowMs);
    if (session.mode === 1) {
      const zero = paused ? nowMs - elapsed * 1000 : zeroMs(session, nowMs);
      return {
        ...base,
        kind: 'stopwatch',
        note: paused ? i18n.t('pomodoro.sessione_in_pausa') : '',
        doneNote: '',
        clockText: clock(elapsed),
        startMs: zero,
        anchorMs: zero,
      };
    }
    const left = Math.max(0, remainingSeconds(session, nowMs) ?? 0);
    const end = endMs(session) ?? nowMs + left * 1000;
    const secs = (session.planned_duration_min ?? 0) * 60;
    return {
      ...base,
      kind: 'focus',
      note: paused
        ? i18n.t('pomodoro.sessione_in_pausa')
        : i18n.t('pomodoro.la_fino', { ora: hour(end) }),
      doneNote: i18n.t('pomodoro.la_fatti', { dur: human(secs) }),
      clockText: clock(left),
      startMs: end - secs * 1000,
      anchorMs: end,
    };
  }
  if (brk) {
    const start = stampMs(brk.start_time);
    const total = (brk.planned_duration_min || UNTITLED_BREAK_MIN) * 60;
    const end = start + total * 1000;
    return {
      kind: 'break',
      paused: false,
      about: brk.start_time,
      name: i18n.t('pomodoro.pausa'),
      color: BREAK,
      note: i18n.t('pomodoro.la_fino', { ora: hour(end) }),
      doneNote: '',
      clockText: clock((end - nowMs) / 1000),
      startMs: start,
      anchorMs: end,
      tip: i18n.t(`pomodoro.pausa_consiglio_${breakTipIndex(brk.start_time)}`),
      words,
    };
  }
  const { done } = st;
  const ended = done ? endMs(done) : null;
  if (done && ended !== null && nowMs - ended < DONE_SHOWN_MS) {
    const doneNote = i18n.t('pomodoro.la_fatti', { dur: human(done.duration_seconds) });
    return {
      ...look(done.project_uuid),
      kind: 'done',
      paused: false,
      about: done.uuid,
      note: doneNote,
      doneNote,
      clockText: '',
      startMs: ended - done.duration_seconds * 1000,
      anchorMs: ended,
      tip: '',
      words,
    };
  }
  return null;
}

/** Starts, updates or ends the Live Activity so that it matches the Pomodoro that is running now (iOS only). */
export function syncPomodoroActivity(
  pomodoro: PomodoroRepo,
  settings: PomodoroSettings,
  projectOf: (id: string | null) => ActivityProject | null,
  nowMs: number = Date.now(),
): void {
  if (Platform.OS !== 'ios') return;
  try {
    const props = pomodoroActivityProps(
      { active: pomodoro.active(), done: pomodoro.lastCompleted(), settings },
      projectOf,
      nowMs,
    );
    const [running, ...extra] = pomodoroActivity.getInstances();
    for (const old of extra) void old.end('immediate');
    if (!props) {
      if (running) void running.end('immediate');
      return;
    }
    const stale =
      props.paused || props.kind === 'stopwatch' || props.kind === 'done'
        ? undefined
        : new Date(props.anchorMs);
    if (running) void running.update(props, stale);
    // a finished one is not put back on the lock screen after he has swiped it away
    else if (props.kind !== 'done') pomodoroActivity.start(props, 'standout:///pomodoro', stale);
  } catch (e) {
    // the activity is a nicety: if it cannot start (disabled by the user, too many activities) the timer still works
    if (__DEV__) console.warn('pomodoro activity', e);
  }
}
