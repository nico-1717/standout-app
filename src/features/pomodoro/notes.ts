import type { PomodoroAction } from './control';
import { endMs } from './control';
import { elapsedSeconds, human, remainingSeconds, stamp, stampMs, type Session } from './logic';
import { shortMinutes } from './pageLogic';
import type { CurrentBreak, PomodoroPrefs } from './settings';

/**
 * The notifications of the Pomodoro, decided only from what is running now: no database and no phone here. The phone side
 * (alarm.ts) makes what is scheduled equal to this list after every change.
 */
export type NoteKind = 'end' | 'still' | 'break' | 'paused' | 'watch' | 'goal';

export interface PomodoroNote {
  /** always starts with «pomodoro-», so that the reminders leave it alone */
  id: string;
  kind: NoteKind;
  at: number;
  title: string;
  body: string;
  /** the session, the start of the break, or the day of the goal */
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
  prefs: PomodoroPrefs;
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
      if (st.prefs.nEnd)
        out.push({
          id: 'pomodoro-end',
          kind: 'end',
          at,
          title: t('pomodoro.nt_finito', { nome: name(ending.project_uuid), dur: human(secs) }),
          body: t('pomodoro.nt_finito_testo', { oggi: human(today) }),
          about: ending.uuid,
        });
      for (const n of st.prefs.nStill ? STILL_AFTER_MIN : [])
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

  if (!st.prefs.nStill) {
    // he does not want to be asked
  } else if (st.active?.status === 'pausa') {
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

  if (st.brk && !st.active && st.prefs.nBreak) {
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
  out.push(...goalNotes(st, nowMs, t));
  return out;
}

/** How many days ahead the goal is reminded, for who does not open the app. */
export const GOAL_DAYS = 3;

/** The goal of the day, only if at that time it will not be reached and he is not studying. */
function goalNotes(st: NoteState, nowMs: number, t: T): PomodoroNote[] {
  const { goal, remind } = st.prefs;
  if (!goal) return [];
  const out: PomodoroNote[] = [];
  const now = new Date(nowMs);
  for (let k = 0; k < GOAL_DAYS; k++) {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + k,
      Number(remind.slice(0, 2)),
      Number(remind.slice(3)),
    );
    const about = stamp(d).slice(0, 10);
    const base = { id: `pomodoro-goal-${k}`, kind: 'goal' as const, at: d.getTime(), about };
    if (k > 0) {
      out.push({
        ...base,
        title: t('pomodoro.pp_obiettivo'),
        body: t('pomodoro.nt_obiettivo_dom', { tot: shortMinutes(goal * 60) }),
      });
      continue;
    }
    const s = st.active;
    const left = s ? remainingSeconds(s, nowMs) : null;
    const ahead = Math.max(0, (base.at - nowMs) / 1000);
    if (s && s.status !== 'pausa' && (left === null || left > ahead)) continue; // studying right then
    const done =
      st.secondsOn(about) +
      (s ? elapsedSeconds(s, nowMs) + (s.status === 'pausa' ? 0 : Math.max(0, left ?? 0)) : 0);
    const missing = goal * 60 - done;
    if (missing < 60) continue;
    out.push({
      ...base,
      title: t('pomodoro.nt_obiettivo', { dur: shortMinutes(missing + 59) }),
      body: t('pomodoro.nt_obiettivo_testo', {
        fatto: shortMinutes(done),
        tot: shortMinutes(goal * 60),
      }),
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
    goal: [
      { action: 'goal', label: t('pomodoro.nt_b_via', { n: minutes.focus }) },
      { action: 'keep', label: t('pomodoro.nt_b_non_oggi') },
    ],
  };
}
