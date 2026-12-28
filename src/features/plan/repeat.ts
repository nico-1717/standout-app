import { dow, inherit, type Goal, type PlanNode } from './engine';

/**
 * What repeats (every day, every Monday…): the minutes of each day of the week, Monday first, until when, and «not today».
 * The same rules as lib/piano_ripete.php on the website: whoever changes one changes the other.
 */

/** Seven numbers from 0 to 600 written «Mon,…,Sun», or null if they are not (or are all zero). */
export function parseWeek(v: string | null | undefined): number[] | null {
  const l = (v ?? '').split(',');
  if (l.length !== 7 || !l.every((x) => /^\d+$/.test(x))) return null;
  const w = l.map((x) => Math.min(600, Number(x)));
  return w.some((m) => m > 0) ? w : null;
}

/** The minutes of each day of the week of a goal, or null if it does not repeat. */
export function weekOf(g: Goal): number[] | null {
  if (!g.active) return null;
  if (g.week) return g.week;
  return g.kind === 'daily' && g.minutes > 0 ? Array<number>(7).fill(g.minutes) : null;
}

/** The minutes asked on a day by the repetition alone (the inherited dates are up to the caller). */
export function minutesOn(g: Goal, day: string): number {
  const w = weekOf(g);
  if (!w || (g.until && day > g.until) || g.skip === day) return 0;
  return w[dow(day) - 1]!;
}

export interface ToDo {
  project: string;
  /** the minutes asked today */
  goal: number;
  /** already done today, sub-projects too */
  done: number;
  /** still missing: 0 = done */
  left: number;
  /** null = a block of the calendar, only for today */
  week: number[] | null;
}

const RANK = { must: 0, should: 1, nice: 2 } as const;

/**
 * The blocks of a day given to who really has it: the hours of a project go to its parts highlighted on that day, as they are shared (or
 * in equal parts); what is still to give is of nobody. (pr_alle_parti on the website)
 */
export function toParts(
  blocks: Map<string, number>,
  list: PlanNode[],
  goals: Map<string, Goal>,
  painted: Map<string, Set<string>>,
  shares: Record<string, Record<string, number>>,
  day: string,
): Map<string, number> {
  const kids = new Map<string, string[]>();
  for (const n of list)
    if (n.parent !== null && n.status !== 'completed')
      kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  const inside = (id: string) => kids.get(id) ?? [];
  const hours = (id: string) => {
    const g = goals.get(id);
    return !!g?.active && g.kind !== 'daily' && g.minutes > 0;
  };
  const lit = (id: string): boolean => !!painted.get(id)?.has(day) || inside(id).some(lit);
  const free = (id: string): boolean => !hours(id) && inside(id).every(free);
  const wants = (id: string): boolean => {
    if (hours(id)) return false;
    const l = inside(id).filter(lit);
    return l.length ? l.some(wants) : lit(id) && free(id);
  };
  const out = new Map<string, number>();
  const put = (id: string, m: number) => out.set(id, (out.get(id) ?? 0) + m);
  const give = (id: string, m: number) => {
    const here = inside(id).filter(wants);
    if (!here.length) {
      put(id, m);
      return;
    }
    const share = (k: string) => shares[k]?.[day] ?? 0;
    const chosen = inside(id).filter(share);
    const all = chosen.reduce((n, k) => n + share(k), 0);
    const asChosen = chosen.length === here.length && here.every(share);
    for (const k of here)
      give(k, asChosen ? (m * share(k)) / Math.max(1000, all) : m / here.length);
  };
  for (const [id, m] of blocks) {
    const g = goals.get(id);
    if (!g || !hours(id)) {
      put(id, m);
      continue;
    }
    // what repeats in it is its own
    const again = Math.min(m, minutesOn(g, day));
    if (again) put(id, again);
    if (m > again) give(id, m - again);
  }
  return new Map([...out].map(([id, m]) => [id, Math.round(m)]));
}

/**
 * What is to do on a day: what repeats and the blocks on the calendar, with how much is already done. Nine tenths of the time are
 * done. First what is missing, what matters most first.
 */
export function toDoOn(
  list: PlanNode[],
  goals: Map<string, Goal>,
  painted: Map<string, Set<string>>,
  blocks: Map<string, number>,
  seconds: Map<string, number>,
  day: string,
  /** that day what repeats rests, the others do not */
  light = false,
): ToDo[] {
  const nodes = new Map(list.map((n) => [n.id, n]));
  const branch = new Map<string, number>();
  for (const [id, s] of seconds) {
    let up: string | null = id;
    for (let guard = 0; up !== null && nodes.has(up) && guard < 30; guard++) {
      branch.set(up, (branch.get(up) ?? 0) + s);
      up = nodes.get(up)!.parent;
    }
  }
  const out: { row: ToDo; key: number[] }[] = [];
  list.forEach(({ id }, place) => {
    const g = goals.get(id);
    let again = g && !light ? minutesOn(g, day) : 0;
    const block = blocks.get(id) ?? 0;
    if (!again && !block) return;
    // «not today» takes off the block that the plan had put for the repetition too
    if (!again && g && (g.skip === day || (light && g.kind === 'daily'))) return;
    let off = false;
    let highlighted: Set<string> | null = null;
    let up: string | null = id;
    for (let guard = 0; up !== null && nodes.has(up) && guard < 30; guard++) {
      const above = goals.get(up);
      // a parent switched off or finished switches off the whole branch
      if ((above && !above.active && above.minutes > 0) || nodes.get(up)!.status === 'completed')
        off = true;
      highlighted ??= painted.get(up) ?? null;
      up = nodes.get(up)!.parent;
    }
    if (off) return;
    if (again) {
      const start = inherit(nodes, goals, id, 'start');
      const deadline = inherit(nodes, goals, id, 'deadline');
      if ((start && day < start) || (deadline && day > deadline)) again = 0;
      // the goals of before (the same minutes every day) stop at the highlighted days
      else if (!g!.week && highlighted && !highlighted.has(day)) again = 0;
    }
    const goal = Math.max(again, block);
    if (goal <= 0) return;
    const secs = branch.get(id) ?? 0;
    const done = secs >= goal * 60 * 0.9;
    out.push({
      row: {
        project: id,
        goal,
        done: Math.min(goal, Math.floor(secs / 60)),
        left: done ? 0 : Math.max(1, Math.round(goal - secs / 60)),
        week: again > 0 ? weekOf(g!) : null,
      },
      key: [done ? 1 : 0, RANK[g?.priority ?? 'should'] ?? 1, again > 0 ? 0 : 1, place],
    });
  });
  return out
    .sort((a, b) => {
      const i = a.key.findIndex((v, n) => v !== b.key[n]);
      return i < 0 ? 0 : a.key[i]! - b.key[i]!;
    })
    .map((x) => x.row);
}
