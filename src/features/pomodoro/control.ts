import { elapsedSeconds, remainingSeconds, stamp, stampMs, type Session } from './logic';
import type { PomodoroRepo } from './repo';
import { lengthsFor, type CurrentBreak, type PomodoroSettings } from './settings';

/** What the buttons of the notifications and of the Live Activity can do. */
export const ACTIONS = [
  'pause',
  'resume',
  'stop',
  'add',
  'more',
  'break',
  'finish',
  'start',
  'breakmore',
  'breakend',
  'goal',
] as const;
export type PomodoroAction = (typeof ACTIONS)[number];

export const MORE_MINUTES = 5;
/** «5 more minutes» counts the time since the end only if the tap comes this soon: later nobody knows if it was study. */
const SOON_SECONDS = 120;

export interface ControlDeps {
  repo: PomodoroRepo;
  settings: () => PomodoroSettings;
  update: (patch: Partial<PomodoroSettings>) => void;
  now?: () => Date;
}

export function newBreak(minutes: number, now: Date = new Date()): CurrentBreak {
  return { start_time: stamp(now), planned_duration_min: minutes, project_uuid: null };
}

/** When a timer ends, if nobody touches it. Null = stopwatch, paused or without a readable time. */
export function endMs(s: Session): number | null {
  if (s.end_time !== null) return stampMs(s.end_time);
  if (s.mode !== 0 || s.planned_duration_min === null || s.status === 'pausa') return null;
  const at =
    stampMs(s.resume_time ?? s.start_time) +
    (s.planned_duration_min * 60 - s.duration_seconds) * 1000;
  return Number.isFinite(at) ? at : null;
}

/** A timer whose time is over is completed even if the Pomodoro page is not open. True = something changed. */
export function settle(repo: PomodoroRepo, now: Date = new Date()): boolean {
  if (repo.closeStale()) return true;
  const s = repo.active();
  if (!s || s.status === 'pausa') return false;
  const left = remainingSeconds(s, now.getTime());
  return left !== null && left <= 0 && repo.complete(s.uuid);
}

/**
 * Does what a button says, without a screen. `about` is the session (or the start of the break) the button was drawn for: if in the
 * meantime there is something else, the tap does nothing. True = something changed.
 */
export function runAction(d: ControlDeps, action: PomodoroAction, about: string): boolean {
  const now = (d.now ?? (() => new Date()))();
  const { repo } = d;
  const settled = settle(repo, now);
  const brk = d.settings().current_break;
  const active = repo.active();
  const done = repo.lastCompleted();
  const mine = active?.uuid === about ? active : null;
  const over = done?.uuid === about ? done : null;
  const myBreak = brk?.start_time === about ? brk : null;

  /** a timer on the project studied last, as long as that project wants */
  const startLast = () => {
    const project = repo.latest()?.project_uuid ?? null;
    return !!repo.start({
      mode: 0,
      plannedMin: lengthsFor(d.settings(), project)[0],
      projectUuid: project,
    });
  };

  switch (action) {
    case 'pause':
      return (!!mine && repo.pause(mine.uuid)) || settled;
    case 'resume':
      return (!!mine && repo.resume(mine.uuid)) || settled;
    case 'stop':
      // like the page: under a minute it is not kept
      return (!!mine && repo.stop(mine.uuid, elapsedSeconds(mine, now.getTime()) < 60)) || settled;
    case 'add':
      return (!!over && repo.extend(over.uuid)) || settled;
    case 'more': {
      if (!over || active || brk) return settled;
      const late = (now.getTime() - (endMs(over) ?? now.getTime())) / 1000;
      return repo.reopen(over.uuid, MORE_MINUTES, late <= SOON_SECONDS) || settled;
    }
    case 'finish':
      return (!!over && repo.archive(over.uuid)) || settled;
    case 'break':
      if (!over || brk) return settled;
      repo.archive(over.uuid);
      d.update({ current_break: newBreak(lengthsFor(d.settings(), over.project_uuid)[1], now) });
      return true;
    case 'start': {
      if (!myBreak || active) return settled;
      d.update({ current_break: null });
      startLast();
      return true;
    }
    case 'breakmore': {
      if (!myBreak) return settled;
      const gone = Math.max(0, (now.getTime() - stampMs(myBreak.start_time)) / 1000);
      const from = Math.max(gone, myBreak.planned_duration_min * 60);
      d.update({
        current_break: {
          ...myBreak,
          planned_duration_min: Math.min(600, Math.round(from / 60) + MORE_MINUTES),
        },
      });
      return true;
    }
    case 'breakend':
      if (!myBreak) return settled;
      d.update({ current_break: null });
      return true;
    case 'goal':
      // the reminder of the daily goal: it is about a day, and it is worth only on that day
      if (active || brk || about !== stamp(now).slice(0, 10)) return settled;
      if (done) repo.archive(done.uuid);
      return startLast() || settled;
  }
}

/** «pause:uuid», as written on the buttons of the Live Activity. */
export const targetOf = (action: PomodoroAction, about: string) => `${action}:${about}`;
export function parseTarget(target: unknown): { action: PomodoroAction; about: string } | null {
  if (typeof target !== 'string') return null;
  const at = target.indexOf(':');
  const action = ACTIONS.find((a) => a === target.slice(0, at));
  const about = target.slice(at + 1);
  return action && about ? { action, about } : null;
}
