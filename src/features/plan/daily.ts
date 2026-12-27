import { inherit, type Goal, type PlanNode } from './engine';

export interface DailyTask {
  project: string;
  /** the minutes still missing today */
  minutes: number;
}

const RANK = { must: 0, should: 1, nice: 2 } as const;

/**
 * The «every day» projects still to do on a day, what matters most first: active, inside their dates (and on the
 * highlighted days, if there are any), and without enough minutes yet. As on the website, nine tenths of the time are done.
 */
export function dailyTasks(
  list: PlanNode[],
  goals: Map<string, Goal>,
  painted: Map<string, Set<string>>,
  seconds: Map<string, number>,
  day: string,
): DailyTask[] {
  const nodes = new Map(list.map((n) => [n.id, n]));
  const out: (DailyTask & { rank: number })[] = [];
  for (const { id, status } of list) {
    const g = goals.get(id);
    if (!g || g.kind !== 'daily' || !g.active || g.minutes <= 0 || status === 'completed') continue;
    let off = false;
    let highlighted: Set<string> | null = painted.get(id) ?? null;
    let up = nodes.get(id)!.parent;
    for (let guard = 0; up !== null && nodes.has(up) && guard < 30; guard++) {
      const above = goals.get(up);
      // a parent switched off or finished switches off the whole branch
      if ((above && !above.active && above.minutes > 0) || nodes.get(up)!.status === 'completed')
        off = true;
      highlighted ??= painted.get(up) ?? null;
      up = nodes.get(up)!.parent;
    }
    if (off || (highlighted && !highlighted.has(day))) continue;
    const start = inherit(nodes, goals, id, 'start');
    const deadline = inherit(nodes, goals, id, 'deadline');
    if ((start && day < start) || (deadline && day > deadline)) continue;
    const done = seconds.get(id) ?? 0;
    if (done >= g.minutes * 60 * 0.9) continue;
    out.push({
      project: id,
      minutes: Math.max(1, Math.round(g.minutes - done / 60)),
      rank: RANK[g.priority] ?? 1,
    });
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ project, minutes }) => ({ project, minutes }));
}
