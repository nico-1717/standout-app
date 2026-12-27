import type { PomodoroAction } from './control';
import { endMs } from './control';
import { elapsedSeconds, human, stamp, stampMs, type Session } from './logic';
import type { CurrentBreak } from './settings';

/**
 * The notifications of the Pomodoro, decided only from what is running now: no database and no phone here. The phone side
 * (alarm.ts) makes what is scheduled equal to this list after every change.
 */
export type NoteKind = 'end' | 'still' | 'break' | 'paused' | 'watch';

export interface PomodoroNote {
  /** always starts with «pomodoro-», so that the reminders leave it alone */
  id: string;
  kind: NoteKind;
  at: number;
  title: string;
  body: string;
  /** the session, or the start of the break */
  about: string;
}

export interface NoteState {
  active: Session | null;
  done: Session | null;
  brk: CurrentBreak | null;
  /** the project to go on with after the break */
  last: Session | null;
  secondsOn: (day: string) => number;
  nameOf: (project: string | null) => string | null;
}

type T = (key: string, o?: Record<string, string | number>) => string;

/** Not closed yet: asked twice, then it stops. */
export const STILL_AFTER_MIN = [5, 20] as const;
export const PAUSED_AFTER_MIN = 15;
export const WATCH_AFTER_HOURS = [2, 4] as const;

export function pomodoroNotes(st: NoteState, nowMs: number, t: T): PomodoroNote[] {
  const out: PomodoroNote[] = [];
  const name = (project: string | null) => st.nameOf(project) ?? 'Pomodoro';
  const still = (project: string | null) => {
    const n = st.nameOf(project);
    return n ? t('pomodoro.nt_ancora', { nome: n }) : t('pomodoro.nt_ancora_senza');
  };

  const ending = st.active ?? (st.brk ? null : st.done);
  if (ending && ending.mode === 0) {
    const at = endMs(ending);
    if (at !== null) {
      const secs =
        ending.end_time !== null
          ? ending.duration_seconds
          : (ending.planned_duration_min ?? 0) * 60;
      const today =
        st.secondsOn(ending.start_time.slice(0, 10)) + (ending.end_time !== null ? 0 : secs);
      out.push({
        id: 'pomodoro-end',
        kind: 'end',
        at,
        title: t('pomodoro.nt_finito', { nome: name(ending.project_uuid), dur: human(secs) }),
        body: t('pomodoro.nt_finito_testo', { oggi: human(today) }),
        about: ending.uuid,
      });
      for (const n of STILL_AFTER_MIN)
        out.push({
          id: `pomodoro-still-${n}`,
          kind: 'still',
          at: at + n * 60_000,
          title: t('pomodoro.nt_finito_da', { nome: name(ending.project_uuid), n }),
          body: t('pomodoro.nt_finito_da_testo'),
          about: ending.uuid,
        });
    }
  }

  if (st.active?.status === 'pausa') {
    const from = st.active.resume_time ? stampMs(st.active.resume_time) : NaN;
    if (Number.isFinite(from))
      out.push({
        id: 'pomodoro-paused',
        kind: 'paused',
        at: from + PAUSED_AFTER_MIN * 60_000,
        title: still(st.active.project_uuid),
        body: t('pomodoro.nt_in_pausa', { n: PAUSED_AFTER_MIN }),
        about: st.active.uuid,
      });
  } else if (st.active?.mode === 1) {
    const zero = zeroMs(st.active, nowMs);
    for (const h of WATCH_AFTER_HOURS)
      out.push({
        id: `pomodoro-watch-${h}`,
        kind: 'watch',
        at: zero + h * 3_600_000,
        title: still(st.active.project_uuid),
        body: t('pomodoro.nt_crono', { dur: human(h * 3600) }),
        about: st.active.uuid,
      });
  }

  if (st.brk && !st.active) {
    const at = stampMs(st.brk.start_time) + st.brk.planned_duration_min * 60_000;
    const next = st.nameOf(st.last?.project_uuid ?? null);
    if (Number.isFinite(at))
      out.push({
        id: 'pomodoro-break',
        kind: 'break',
        at,
        title: t('pomodoro.nt_pausa_finita'),
        body: next
          ? t('pomodoro.nt_pausa_finita_testo', { nome: next })
          : t('pomodoro.torna_al_lavoro'),
        about: st.brk.start_time,
      });
  }
  return out;
}

/** When a running stopwatch would have started without its pauses. */
export function zeroMs(s: Session, nowMs: number): number {
  const from = stampMs(s.resume_time ?? s.start_time);
  return Number.isFinite(from)
    ? from - s.duration_seconds * 1000
    : nowMs - elapsedSeconds(s, nowMs) * 1000;
}

/** Two notes with the same key are the same note: already scheduled, or already on the screen. */
export const keyOf = (n: PomodoroNote) => `${n.about}|${stamp(new Date(n.at))}`;

export interface NoteButton {
  action: PomodoroAction | 'keep' | 'correct';
  label: string;
}

/** The buttons under each kind of notification. `correct` is the only one that opens the app. */
export function noteButtons(
  minutes: { focus: number; pause: number },
  t: T,
): Record<NoteKind, NoteButton[]> {
  const pause: NoteButton = {
    action: 'break',
    label: t('pomodoro.nt_b_pausa', { n: minutes.pause }),
  };
  const finish: NoteButton = { action: 'finish', label: t('pomodoro.nt_b_fine') };
  return {
    end: [pause, { action: 'more', label: t('pomodoro.nt_b_ancora') }, finish],
    still: [{ action: 'add', label: t('pomodoro.nt_b_aggiungi') }, pause, finish],
    break: [
      { action: 'start', label: t('pomodoro.nt_b_via', { n: minutes.focus }) },
      { action: 'breakmore', label: t('pomodoro.nt_b_ancora_pausa') },
      { action: 'breakend', label: t('pomodoro.nt_b_basta') },
    ],
    paused: [
      { action: 'resume', label: t('pomodoro.nt_b_continua') },
      { action: 'stop', label: t('pomodoro.nt_b_fine_pausa') },
    ],
    watch: [
      { action: 'keep', label: t('pomodoro.nt_b_continua') },
      { action: 'correct', label: t('pomodoro.nt_b_smesso') },
    ],
  };
}
