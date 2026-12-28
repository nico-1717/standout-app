import { addDays, dow, mondayOf } from './days';

/**
 * How much I can study: the minutes of each day of the week, always, for one month, for one week. The most precise wins (the week,
 * then the month, then always). One JSON in plan_settings.week_time; the same rules as lib/piano_tempo.php on the website.
 */
export interface StudyTimes {
  /** always: seven minutes, Monday first */
  a: number[] | null;
  /** «2027-01» → a month of its own */
  m: Record<string, number[]>;
  /** «2027-01-04» (its Monday) → a week of its own */
  w: Record<string, number[]>;
  /** up to when the ink is looked at; null = it chooses by itself */
  until: string | null;
  /** the days when only what repeats rests (the other way of the Rest highlighter): its time goes to the others */
  r: string[];
  /** project → day → how much of that day of the project above it takes, in thousandths; without it a shared day is split evenly */
  s: Record<string, Record<string, number>>;
}

export const NO_TIMES: StudyTimes = { a: null, m: {}, w: {}, until: null, r: [], s: {} };

function seven(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== 7 || !v.every((x) => typeof x === 'number')) return null;
  return v.map((x: number) => Math.max(0, Math.min(1440, Math.trunc(x))));
}

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;

const table = (v: unknown, ok: (k: string) => boolean, keep: number) => {
  const out: [string, number[]][] = [];
  if (v && typeof v === 'object' && !Array.isArray(v))
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const s = seven(x);
      if (s && ok(k)) out.push([k, s]);
    }
  return Object.fromEntries(out.sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-keep));
};

/** at most this many days, or the text is too long to travel */
const MOST_SHARES = 500;
function sharesOf(v: unknown): StudyTimes['s'] {
  const out: StudyTimes['s'] = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  let n = 0;
  for (const [id, per] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !per || typeof per !== 'object') continue;
    for (const [d, x] of Object.entries(per as Record<string, unknown>))
      if (isDay(d) && typeof x === 'number' && x >= 1 && x <= 1000 && n++ < MOST_SHARES)
        (out[id] ??= {})[d] = Math.trunc(x);
  }
  return out;
}

/** Only what is right in the JSON (a text or already read). */
export function readTimes(v: unknown): StudyTimes {
  let o: unknown = v;
  if (typeof v === 'string')
    try {
      o = v.length <= 20000 ? JSON.parse(v) : null;
    } catch {
      o = null;
    }
  if (!o || typeof o !== 'object') return NO_TIMES;
  const x = o as Record<string, unknown>;
  return {
    a: seven(x.a),
    m: table(x.m, (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k), 60),
    w: table(x.w, (k) => isDay(k) && dow(k) === 1, 120),
    until: isDay(x.until) ? x.until : null,
    r: Array.isArray(x.r) ? [...new Set(x.r.filter(isDay))].sort().slice(-400) : [],
    s: sharesOf(x.s),
  };
}

/** How it is written in the database: null if there is nothing. */
export function writeTimes(t: StudyTimes): string | null {
  const c = readTimes(t);
  const o: Partial<StudyTimes> = {};
  if (c.a) o.a = c.a;
  if (Object.keys(c.m).length) o.m = c.m;
  if (Object.keys(c.w).length) o.w = c.w;
  if (c.until) o.until = c.until;
  if (c.r.length) o.r = c.r;
  if (Object.keys(c.s).length) o.s = c.s;
  return Object.keys(o).length ? JSON.stringify(o) : null;
}

/** The seven minutes that count on a day, or null if nothing was chosen. */
export const weekAt = (t: StudyTimes, day: string): number[] | null =>
  t.w[mondayOf(day)] ?? t.m[day.slice(0, 7)] ?? t.a;

/**
 * The minutes of a day, or null if nothing was chosen. A day of rest that is highlighted counts as an average day: who highlights it
 * has decided to study.
 */
export function minutesAt(t: StudyTimes, day: string, painted = false): number | null {
  const s = weekAt(t, day);
  if (!s) return null;
  const m = s[dow(day) - 1]!;
  if (m > 0 || !painted) return m;
  const on = s.filter((x) => x > 0);
  return on.length ? Math.round(on.reduce((a, b) => a + b, 0) / on.length / 5) * 5 : 0;
}
