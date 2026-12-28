import {
  capacity,
  deadlineOf,
  doneInBranch,
  subtree,
  type Goal,
  type PlanNode,
  type PlanResult,
  type PlanSettings,
  type Priority,
  isRest,
} from './engine';
import { addDays, diffDays, endOfNextMonth } from './days';
import { weekOf, type ToDo } from './repeat';

/**
 * What the calendar shows, as pn_calendario() of the website makes it: the projects with their hours, what is done and what does not
 * fit, up to when the ink is looked at, and what was left behind yesterday.
 */
export interface CalNode {
  id: string;
  /** null = a main project */
  parent: string | null;
  /** its hours, in minutes (0 = none of its own) */
  hours: number;
  /** done since the hours were given, sub-projects too */
  done: number;
  /** how much does not fit on its days */
  short: number;
  /** where one should be today */
  should: number | null;
  end: string | null;
  exam: boolean;
  prio: Priority;
  due: string | null;
  target: string | null;
  week: number[] | null;
  until: string | null;
  skip: string | null;
}

export interface Skipped {
  project: string;
  missing: number;
  /** the first day with enough room, null = none in a week */
  to: string | null;
}

export interface Block {
  project: string;
  day: string;
  minutes: number;
  manual: boolean;
}

export interface CalSource {
  today: string;
  nodes: PlanNode[];
  goals: Map<string, Goal>;
  /** all of it, today too */
  done: Map<string, Map<string, number>>;
  /** all the highlighted days, the past ones too */
  painted: Map<string, Set<string>>;
  settings: PlanSettings;
  result: PlanResult;
}

const last = (days: Iterable<string>) => {
  let out: string | null = null;
  for (const d of days) if (out === null || d > out) out = d;
  return out;
};

/** Where one should be today: the part of the highlighted days already gone, weighed with the time of each day. */
function shouldBe(s: CalSource, map: Map<string, PlanNode>, id: string, g: Goal): number | null {
  const end = deadlineOf(map, s.goals, id, s.today);
  const from = g.since;
  let all = 0;
  let before = 0;
  for (const d of s.painted.get(id) ?? []) {
    if ((from !== null && d < from) || (end !== null && d > end)) continue;
    const c = capacity(d, s.settings, new Map(), true);
    all += c;
    if (d < s.today) before += c;
  }
  if (all > 0) return Math.round((g.minutes * before) / all);
  if (!from || !end || end <= from) return null;
  return Math.round(
    g.minutes * Math.min(1, Math.max(0, diffDays(from, s.today) / diffDays(from, end))),
  );
}

export function calendarNodes(s: CalSource): CalNode[] {
  const map = new Map(s.nodes.map((n) => [n.id, n]));
  const out: CalNode[] = [];
  for (const n of s.nodes) {
    if (n.status === 'completed') continue;
    const g = s.goals.get(n.id);
    const on = g?.active ? g : null;
    // an «every day» has no hours of its own
    const hours = on && on.kind !== 'daily' ? on.minutes : 0;
    let short = 0;
    for (const x of subtree(map, n.id)) short += s.result.deficit.get(x) ?? 0;
    const up = n.parent !== null ? map.get(n.parent) : undefined;
    out.push({
      id: n.id,
      parent: up && up.status !== 'completed' ? up.id : null,
      hours,
      done: hours ? doneInBranch(map, s.done, n.id, on!.since) : 0,
      short,
      should: hours ? shouldBe(s, map, n.id, on!) : null,
      end: deadlineOf(map, s.goals, n.id, s.today),
      exam: g?.kind === 'exam',
      prio: g?.priority ?? 'should',
      due: n.due,
      target: n.target,
      week: g ? weekOf(g) : null,
      until: g ? (g.until ?? (g.kind === 'daily' ? g.deadline : null)) : null,
      skip: g?.skip ?? null,
    });
  }
  return out;
}

/**
 * Up to when the ink is looked at: the day chosen, or the furthest date of a project with hours (without a date, its last
 * highlighted day), or the end of next month.
 */
export function inkUntil(s: CalSource, nodes: CalNode[]): { day: string; chosen: boolean } {
  const u = s.settings.times.until;
  if (u !== null && u >= s.today) return { day: u, chosen: true };
  let day: string | null = null;
  for (const n of nodes) {
    if (n.hours <= n.done) continue;
    const x = n.end ?? last(s.painted.get(n.id) ?? []);
    if (x && x >= s.today && (day === null || x > day)) day = x;
  }
  day ??= endOfNextMonth(s.today);
  const most = addDays(s.today, 400);
  return { day: day < most ? day : most, chosen: false };
}

/** What did not go yesterday: a block done for less than half. Not said of what repeats: tomorrow it is there anyway. */
export function skippedYesterday(
  s: CalSource,
  yesterday: Block[],
  /** the minutes already on each of the next days */
  full: Map<string, number>,
  busy: Map<string, number>,
): Skipped[] {
  const map = new Map(s.nodes.map((n) => [n.id, n]));
  const y = addDays(s.today, -1);
  const out: Skipped[] = [];
  if (isRest(y, s.settings)) return out;
  for (const b of yesterday) {
    const n = map.get(b.project);
    const g = s.goals.get(b.project);
    if (!n || n.status === 'completed' || g?.week || g?.kind === 'daily') continue;
    let f = 0;
    for (const x of subtree(map, n.id)) f += s.done.get(x)?.get(y) ?? 0;
    const missing = b.minutes - f;
    if (missing < 10 || f >= b.minutes * 0.5) continue;
    let to: string | null = null;
    for (let i = 0; i <= 7 && to === null; i++) {
      const d = addDays(s.today, i);
      if (capacity(d, s.settings, busy) - (full.get(d) ?? 0) >= missing) to = d;
    }
    out.push({ project: n.id, missing, to });
  }
  return out;
}

export interface CalEvent {
  id: string;
  project: string | null;
  title: string;
  /** very important (red), or important (yellow) */
  high: boolean;
  from: string;
  to: string;
  /** null = all day */
  time: string | null;
  repeats: boolean;
}

export interface CalData {
  today: string;
  nodes: (CalNode & { name: string; color: string })[];
  painted: Map<string, Set<string>>;
  /** day → project → minutes */
  plan: Map<string, Map<string, number>>;
  done: Map<string, Map<string, number>>;
  events: CalEvent[];
  busy: Map<string, number>;
  settings: PlanSettings;
  measured: { weekday: number; weekend: number };
  until: string;
  untilChosen: boolean;
  skipped: Skipped[];
  todo: ToDo[];
}

/** The days to highlight for who does not fit on its own (or has none); nothing is written. */
export interface Proposal {
  /** the new days of each project */
  days: Map<string, string[]>;
  total: number;
  first: string | null;
  last: string | null;
  /** who does not fit even so, the most missing first */
  short: { id: string; minutes: number; end: string | null }[];
  missing: number;
}
