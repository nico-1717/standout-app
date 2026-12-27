import type { Session } from './logic';

/** The day, the times and the project of a session, as the add / correct panel holds them. */
export interface SessionDraft {
  day: string;
  from: string;
  to: string;
  project: string | null;
}

/** Longer than this from start to end is not a session across midnight: the whole session was moved (the timer's own cap). */
const MAX_SPAN = 600;

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
export const toClock = (minutes: number): string => {
  const x = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
/** Minutes from start to end; an end before the start is the next day. */
export const spanOf = (d: Pick<SessionDraft, 'from' | 'to'>): number =>
  (toMinutes(d.to) - toMinutes(d.from) + 1440) % 1440;

/**
 * The times move like in a calendar (phManualCalc of the website): a new start keeps the length and moves the end, a new end changes
 * the length, a new length moves the end. An end before the start moves the whole session instead of making it last 23 hours.
 */
export function moveStart<D extends SessionDraft>(d: D, from: string): D {
  return { ...d, from, to: toClock(toMinutes(from) + spanOf(d)) };
}
export function moveEnd<D extends SessionDraft>(d: D, to: string): D {
  const span = spanOf({ from: d.from, to });
  if (span > MAX_SPAN) return { ...d, to, from: toClock(toMinutes(to) - spanOf(d)) };
  return span ? { ...d, to } : d;
}
export function setLength<D extends SessionDraft>(d: D, length: string): D {
  const minutes = toMinutes(length);
  return minutes ? { ...d, to: toClock(toMinutes(d.from) + minutes) } : d;
}

/** A new session is ready to be touched up, not filled in: the last 25 minutes, that is the pomodoro just done. */
export function justDone(now: Date, project: string | null): SessionDraft {
  const p2 = (n: number) => String(n).padStart(2, '0');
  const start = new Date(now.getTime() - 25 * 60_000);
  return {
    day: `${start.getFullYear()}-${p2(start.getMonth() + 1)}-${p2(start.getDate())}`,
    from: `${p2(start.getHours())}:${p2(start.getMinutes())}`,
    to: `${p2(now.getHours())}:${p2(now.getMinutes())}`,
    project,
  };
}

export function draftOf(s: Session): SessionDraft {
  return {
    day: s.start_time.slice(0, 10),
    from: s.start_time.slice(11, 16),
    to: (s.end_time ?? s.start_time).slice(11, 16),
    project: s.project_uuid,
  };
}

/** «1h 05m» / «25m», as the website's history writes it. */
export function shortTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
