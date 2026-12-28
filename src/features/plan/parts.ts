import type { PlanNode } from './engine';

/** How a day is shared: who has hours of its own, who is highlighted, who cannot take that day, and the shares that were chosen. */
interface Sharing {
  list: PlanNode[];
  day: string;
  /** the highlighted days of each project */
  painted: ReadonlyMap<string, ReadonlySet<string>>;
  /** project → day → thousandths of what the one above has */
  shares: Record<string, Record<string, number>>;
  hours: (id: string) => boolean;
  closed?: (id: string) => boolean;
}

/**
 * The minutes of a project on a day (or, with null, the free time of the day) to who really has them: its parts highlighted on that day,
 * down to the ones furthest inside, as they were shared or in equal parts. What is still to give is of nobody. The same rule as
 * CalModel.partOn, and as pr_dividi on the website.
 */
export function shareOut(s: Sharing): (id: string | null, minutes: number) => Map<string, number> {
  const kids = new Map<string | null, string[]>();
  const known = new Map(s.list.map((n) => [n.id, n]));
  for (const n of s.list)
    if (n.status !== 'completed') {
      const up = n.parent !== null && known.has(n.parent) ? n.parent : null;
      kids.set(up, [...(kids.get(up) ?? []), n.id]);
    }
  const inside = (id: string | null) => kids.get(id) ?? [];
  const lit = (id: string): boolean => !!s.painted.get(id)?.has(s.day) || inside(id).some(lit);
  const wants = (id: string): boolean => {
    if (s.hours(id) || s.closed?.(id)) return false;
    const l = inside(id).filter(lit);
    return l.length ? l.some(wants) : lit(id);
  };
  return (from, minutes) => {
    const out = new Map<string, number>();
    const give = (id: string | null, m: number) => {
      const here = inside(id).filter(wants);
      if (!here.length) {
        if (id !== null) out.set(id, (out.get(id) ?? 0) + m);
        return;
      }
      const share = (k: string) => s.shares[k]?.[s.day] ?? 0;
      const chosen = inside(id).filter(share);
      const all = chosen.reduce((n, k) => n + share(k), 0);
      const asChosen = chosen.length === here.length && here.every(share);
      for (const k of here)
        give(k, asChosen ? (m * share(k)) / Math.max(1000, all) : m / here.length);
    };
    give(from, minutes);
    return out;
  };
}
