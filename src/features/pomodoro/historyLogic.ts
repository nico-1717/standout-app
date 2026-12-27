/**
 * The sums of the pomodoro history, without a screen: days, filters, search, weeks, projects, «to check». The same rules as the
 * website's pomodoro_storico_logica.js. The day of a session is always the one it STARTED on.
 */
import { ancestors, subtreeIds, type Project, type ProjectMap } from '@/features/projects/logic';

import type { Session } from './logic';

const p2 = (n: number) => String(n).padStart(2, '0');
const utc = (g: string) => Date.UTC(+g.slice(0, 4), +g.slice(5, 7) - 1, +g.slice(8, 10));
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

export const addDays = (g: string, n: number) => fromUtc(utc(g) + n * 86_400_000);
/** 0 = Monday */
export const weekday = (g: string) => (new Date(utc(g)).getUTCDay() + 6) % 7;
export const monday = (g: string) => addDays(g, -weekday(g));
export const monthStart = (g: string) => `${g.slice(0, 8)}01`;
export const addMonths = (g: string, n: number) =>
  fromUtc(Date.UTC(+g.slice(0, 4), +g.slice(5, 7) - 1 + n, 1));
export const monthEnd = (g: string) => addDays(addMonths(g, 1), -1);
export const dayOf = (s: Session) => s.start_time.slice(0, 10);
export const minutesOf = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
export const startOf = (s: Session) => minutesOf(s.start_time.slice(11));
export const wrapDay = (m: number) => ((m % 1440) + 1440) % 1440;
export const clock = (m: number) => `${p2(Math.floor(wrapDay(m) / 60))}:${p2(wrapDay(m) % 60)}`;
export const hoursText = (s: Session) =>
  `${s.start_time.slice(11, 16)} – ${(s.end_time ?? s.start_time).slice(11, 16)}`;
export function lengthText(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}
/** «2h» and not «2h 0m»: for the big numbers */
export const lengthShort = (secs: number) => lengthText(secs).replace(/ 0m$/, '');
export const total = (list: Session[]) => list.reduce((n, s) => n + s.duration_seconds, 0);
export const fold = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/* ---------------- filters ---------------- */

export interface Filters {
  when: 'all' | 'today' | 'week' | 'month' | 'custom';
  from: string;
  to: string;
  /** 'all', 'none' (no project) or the uuid of a project (its sub-projects are in too) */
  project: string;
  length: 'any' | 'u30' | 'mid' | 'o60';
  how: 'any' | 'timer' | 'stopwatch' | 'cards' | 'hand';
}
export const NO_FILTERS: Filters = {
  when: 'all',
  from: '',
  to: '',
  project: 'all',
  length: 'any',
  how: 'any',
};
export const countFilters = (f: Filters) =>
  Number(f.when !== 'all') +
  Number(f.project !== 'all') +
  Number(f.length !== 'any') +
  Number(f.how !== 'any');

export function period(f: Filters, today: string): [string, string] | null {
  if (f.when === 'today') return [today, today];
  if (f.when === 'week') return [monday(today), addDays(monday(today), 6)];
  if (f.when === 'month') return [monthStart(today), monthEnd(today)];
  if (f.when === 'custom' && f.from) return [f.from, f.to || f.from];
  return null;
}

/** What the search has understood; `words` is the piece of text it came from. */
export interface Found {
  date: { from: string; to: string; words: string } | null;
  length: { min: number; max: number; words: string } | null;
  /** `ids` null = «no project»; `id` is there when it is one project, to show it with its colour */
  project: { ids: ReadonlySet<string> | null; id: string | null; words: string } | null;
}

export function applyFilters(
  list: Session[],
  f: Filters,
  q: Found | null,
  projects: Project[],
  today: string,
): Session[] {
  const per = period(f, today);
  const under =
    f.project !== 'all' && f.project !== 'none' ? new Set(subtreeIds(projects, f.project)) : null;
  return list.filter((s) => {
    const g = dayOf(s);
    const m = s.duration_seconds / 60;
    if (per && (g < per[0] || g > per[1])) return false;
    if (f.project === 'none' && s.project_uuid) return false;
    if (under && !(s.project_uuid && under.has(s.project_uuid))) return false;
    if (f.length === 'u30' && m >= 30) return false;
    if (f.length === 'mid' && (m < 30 || m > 60)) return false;
    if (f.length === 'o60' && m <= 60) return false;
    if (f.how === 'hand' && s.is_manual !== 1) return false;
    if (f.how === 'stopwatch' && (s.is_manual === 1 || s.mode !== 1)) return false;
    if (f.how === 'timer' && (s.is_manual === 1 || s.mode !== 0)) return false;
    if (f.how === 'cards' && (s.is_manual === 1 || s.mode !== 2)) return false;
    if (!q) return true;
    if (q.date && (g < q.date.from || g > q.date.to)) return false;
    if (q.length && (m < q.length.min || m > q.length.max)) return false;
    if (q.project) {
      const { ids } = q.project;
      return ids ? !!s.project_uuid && ids.has(s.project_uuid) : !s.project_uuid;
    }
    return true;
  });
}

/* ---------------- the search: «physics this week», «ieri», «over 1h» ---------------- */

const MONTHS = [
  ['january', 'gennaio'],
  ['february', 'febbraio'],
  ['march', 'marzo'],
  ['april', 'aprile'],
  ['may', 'maggio'],
  ['june', 'giugno'],
  ['july', 'luglio'],
  ['august', 'agosto'],
  ['september', 'settembre'],
  ['october', 'ottobre'],
  ['november', 'novembre'],
  ['december', 'dicembre'],
] as const;
const DAYS = [
  ['monday', 'lunedi'],
  ['tuesday', 'martedi'],
  ['wednesday', 'mercoledi'],
  ['thursday', 'giovedi'],
  ['friday', 'venerdi'],
  ['saturday', 'sabato'],
  ['sunday', 'domenica'],
] as const;
const AMOUNT =
  '(\\d+(?:[.,]\\d+)?) ?(h|hours?|ore|ora|m|min|minutes|minuti)(?: ?(\\d{1,2}) ?(?:m|min)?)?(?= )';

export function search(text: string, projects: ProjectMap, today: string): Found | null {
  let t = ` ${fold(text).replace(/\s+/g, ' ').trim()} `;
  if (!t.trim()) return null;
  const out: Found = { date: null, length: null, project: null };

  const take = (re: RegExp, read: (m: RegExpExecArray) => boolean | void): boolean => {
    const m = re.exec(t);
    if (!m || read(m) === false) return false;
    t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ');
    return true;
  };
  const date = (from: string, to: string) => (m: RegExpExecArray) => {
    out.date = { from, to, words: m[0].trim() };
  };
  const oneDay = (m: RegExpExecArray, d: number, month: number, year?: string) => {
    if (d < 1 || d > 31 || month < 1 || month > 12) return false;
    let g = `${year ?? today.slice(0, 4)}-${p2(month)}-${p2(d)}`;
    if (fromUtc(utc(g)) !== g) return false; // the 31st of April
    if (!year && g > today) g = `${+g.slice(0, 4) - 1}${g.slice(4)}`;
    date(g, g)(m);
    return true;
  };
  const mon = monday(today);
  const first = monthStart(today);
  void (
    take(/ (last|ultimi) (\d{1,3}) (days|giorni)(?= )/, (m) =>
      date(addDays(today, 1 - Number(m[2])), today)(m),
    ) ||
    take(/ (today|oggi)(?= )/, date(today, today)) ||
    take(/ (yesterday|ieri)(?= )/, date(addDays(today, -1), addDays(today, -1))) ||
    take(/ (this week|questa settimana)(?= )/, date(mon, addDays(mon, 6))) ||
    take(
      / (last week|settimana scorsa|scorsa settimana)(?= )/,
      date(addDays(mon, -7), addDays(mon, -1)),
    ) ||
    take(/ (this month|questo mese)(?= )/, date(first, monthEnd(today))) ||
    take(
      / (last month|mese scorso|scorso mese)(?= )/,
      date(addMonths(today, -1), addDays(first, -1)),
    ) ||
    take(/ (\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?(?= )/, (m) =>
      oneDay(m, +m[1]!, +m[2]!, m[3]),
    ) ||
    MONTHS.some(([en, it], i) => {
      const names = `(${en}|${it}|${en.slice(0, 3)}|${it.slice(0, 3)})`;
      return (
        take(new RegExp(` (\\d{1,2}) ${names}(?: (\\d{4}))?(?= )`), (m) =>
          oneDay(m, +m[1]!, i + 1, m[3]),
        ) ||
        take(new RegExp(` ${names} (\\d{1,2})(?= )`), (m) => oneDay(m, +m[2]!, i + 1)) ||
        take(new RegExp(` (${en}|${it})(?: (\\d{4}))?(?= )`), (m) => {
          const year = +(m[2] ?? today.slice(0, 4));
          let g = `${year}-${p2(i + 1)}-01`;
          if (!m[2] && g > today) g = `${year - 1}${g.slice(4)}`;
          date(g, monthEnd(g))(m);
        })
      );
    }) ||
    DAYS.some(([en, it], i) =>
      take(new RegExp(` (${en}|${it})(?= )`), (m) => {
        const g = addDays(today, -((weekday(today) - i + 7) % 7));
        date(g, g)(m);
      }),
    )
  );

  const amount = (m: RegExpExecArray) => {
    const n = parseFloat(m[1]!.replace(',', '.'));
    return /^(h|o)/.test(m[2]!) ? n * 60 + Number(m[3] ?? 0) : n;
  };
  if (
    !take(new RegExp(` (?:over|more than|longer than|oltre|piu di|>) ?${AMOUNT}`), (m) => {
      out.length = { min: amount(m), max: Infinity, words: m[0].trim() };
    })
  )
    take(new RegExp(` (?:under|less than|shorter than|sotto|meno di|<) ?${AMOUNT}`), (m) => {
      out.length = { min: 0, max: amount(m), words: m[0].trim() };
    });
  take(/ (no project|without project|nessun progetto|senza progetto)(?= )/, (m) => {
    out.project = { ids: null, id: null, words: m[0].trim() };
  });

  const rest = t.trim();
  if (rest && !out.project) {
    const words = rest.split(' ');
    const ids = new Set<string>();
    const direct: string[] = [];
    const up = new Map<string, string[]>();
    for (const p of projects.values()) {
      const above = ancestors(projects, p.uuid);
      const way = fold([...above.map((a) => a.name), p.name].join(' '));
      if (!words.every((w) => way.includes(w))) continue;
      ids.add(p.uuid);
      up.set(
        p.uuid,
        above.map((a) => a.uuid),
      );
      const name = fold(p.name);
      if (words.some((w) => name.includes(w))) direct.push(p.uuid);
    }
    // only one project (the others found are inside it): that one is shown, with its colour
    const top = direct.filter((k) => !direct.some((o) => o !== k && up.get(k)!.includes(o)));
    out.project = { ids, id: top.length === 1 ? top[0]! : null, words: rest };
  }
  return out;
}

/** The text without one of the things it was understood as (the little × of the active filters). */
export const withoutPart = (q: Found, part: keyof Found): string =>
  (['project', 'date', 'length'] as const)
    .map((k) => (k === part ? '' : (q[k]?.words ?? '')))
    .filter(Boolean)
    .join(' ');

/* ---------------- groups ---------------- */

export interface DayGroup {
  day: string;
  secs: number;
  rows: Session[];
}
export interface WeekGroup {
  monday: string;
  secs: number;
  days: DayGroup[];
  /** the seconds of each day, Monday to Sunday */
  bars: number[];
  /** the month (its first day) it is listed under: for a week across two, the one with more study */
  month: string;
}

export function byDay(list: Session[]): DayGroup[] {
  const out: DayGroup[] = [];
  for (const s of list) {
    const day = dayOf(s);
    let last = out[out.length - 1];
    if (last?.day !== day) out.push((last = { day, secs: 0, rows: [] }));
    last.secs += s.duration_seconds;
    last.rows.push(s);
  }
  return out;
}
/** The seconds of each month (its first day). */
export function byMonth(list: Session[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of list) {
    const m = monthStart(dayOf(s));
    out.set(m, (out.get(m) ?? 0) + s.duration_seconds);
  }
  return out;
}
export function byWeek(list: Session[]): WeekGroup[] {
  const out: WeekGroup[] = [];
  for (const d of byDay(list)) {
    const m = monday(d.day);
    let last = out[out.length - 1];
    if (last?.monday !== m)
      out.push((last = { monday: m, secs: 0, days: [], bars: [0, 0, 0, 0, 0, 0, 0], month: '' }));
    last.secs += d.secs;
    last.days.push(d);
    last.bars[weekday(d.day)]! += d.secs;
  }
  for (const w of out)
    w.month = [...byMonth(w.days.flatMap((d) => d.rows))].sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1),
    )[0]![0];
  return out;
}
/** A day split by project, from the most studied: the bars of the week. */
export function slices(list: Session[]): { project: string | null; secs: number }[] {
  const per = new Map<string | null, number>();
  for (const s of list)
    per.set(s.project_uuid, (per.get(s.project_uuid) ?? 0) + s.duration_seconds);
  return [...per].map(([project, secs]) => ({ project, secs })).sort((a, b) => b.secs - a.secs);
}
/**
 * The projects proposed in the filter: what is inside a sub-project counts in the second-level one (Polimi › Physics › Exercises goes
 * into Physics), which is what one says «I'm studying».
 */
export function byProject(
  list: Session[],
  projects: ProjectMap,
): { project: string | null; secs: number; rows: Session[] }[] {
  const per = new Map<string | null, { project: string | null; secs: number; rows: Session[] }>();
  for (const s of list) {
    const id = s.project_uuid && projects.has(s.project_uuid) ? s.project_uuid : null;
    const way = id ? [...ancestors(projects, id).map((a) => a.uuid), id] : [];
    const key = way[1] ?? way[0] ?? null;
    const g = per.get(key) ?? { project: key, secs: 0, rows: [] };
    g.secs += s.duration_seconds;
    g.rows.push(s);
    per.set(key, g);
  }
  return [...per.values()].sort(
    (a, b) => Number(a.project === null) - Number(b.project === null) || b.secs - a.secs,
  );
}

export interface ProjectNode {
  project: string | null;
  /** its own time and the time of everything inside it */
  secs: number;
  /** only its own sessions */
  rows: Session[];
  children: ProjectNode[];
}
/**
 * The Projects view as a tree, from the most studied; «no project» last. Opened from a project (`root`) it starts from it and not
 * from what is above it.
 */
export function projectTree(
  list: Session[],
  projects: ProjectMap,
  root?: string | null,
): ProjectNode[] {
  const top: ProjectNode[] = [];
  const known = new Map<string | null, ProjectNode>();
  for (const s of list) {
    const id = s.project_uuid && projects.has(s.project_uuid) ? s.project_uuid : null;
    const way: (string | null)[] = id
      ? [...ancestors(projects, id).map((a) => a.uuid), id]
      : [null];
    let into = top;
    for (const p of way.slice(Math.max(0, root ? way.indexOf(root) : 0))) {
      let node = known.get(p);
      if (!node) {
        node = { project: p, secs: 0, rows: [], children: [] };
        known.set(p, node);
        into.push(node);
      }
      node.secs += s.duration_seconds;
      into = node.children;
    }
    known.get(id)!.rows.push(s);
  }
  const sort = (nodes: ProjectNode[]) => {
    nodes.sort(
      (a, b) => Number(a.project === null) - Number(b.project === null) || b.secs - a.secs,
    );
    for (const n of nodes) sort(n.children);
  };
  sort(top);
  return top;
}

export interface ToCheck {
  s: Session;
  kind: 'stopped' | 'noproject';
  /** the project proposed: the one of the nearest session before, otherwise after */
  guess: string | null;
}
/** To check, only of the last seven days: the ones the app had to stop, and those without a project. `list` is newest first. */
export function toCheck(list: Session[], today: string): ToCheck[] {
  const from = addDays(today, -6);
  const out: ToCheck[] = [];
  list.forEach((s, i) => {
    if (dayOf(s) < from || (s.is_manual !== 2 && s.project_uuid)) return;
    if (s.project_uuid) {
      out.push({ s, kind: 'stopped', guess: null });
      return;
    }
    const oldest = addDays(dayOf(s), -7);
    const before = list.slice(i + 1).find((x) => x.project_uuid || dayOf(x) < oldest);
    const guess =
      (before && dayOf(before) >= oldest ? before.project_uuid : null) ??
      list
        .slice(0, i)
        .reverse()
        .find((x) => x.project_uuid)?.project_uuid ??
      null;
    out.push({ s, kind: 'noproject', guess });
  });
  return out;
}

/** The session that overlaps [start, start + length) of that day, or null. */
export function overlapping(
  list: Session[],
  day: string,
  start: number,
  length: number,
  except?: string,
): Session | null {
  return (
    list.find((s) => {
      if (dayOf(s) !== day || s.uuid === except) return false;
      const a = startOf(s);
      const b = a + Math.max(1, Math.round(s.duration_seconds / 60));
      return a < start + length && start < b;
    }) ?? null
  );
}

/** An end chosen for a session: more than ten hours after the start is not a length, it means the whole session has moved. */
export function withEnd(
  d: { start: number; length: number },
  end: number,
): { start: number; length: number } {
  const span = wrapDay(end - d.start);
  if (span > 600) return { start: wrapDay(end - d.length), length: d.length };
  return span ? { start: d.start, length: span } : d;
}
export const minus5 = (length: number) => (length <= 5 ? 1 : length - 5);
export const plus5 = (length: number) => (length === 1 ? 5 : Math.min(1439, length + 5));
