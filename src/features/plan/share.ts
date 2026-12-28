import { CalModel, I } from './calModel';
import type { StudyTimes } from './time';

/**
 * The days of a project shared among its parts, as glasses: how much time there is on each one and who has it. A pen can only take the
 * time of some days: the ones nobody has, or the ones that are picked. Pure functions; the same are in calendario.js («I BICCHIERI»).
 */
export interface Glass {
  d: number;
  /** the minutes of the project on that day */
  total: number;
  /** who has them; what is missing is still to give */
  own: ReadonlyMap<string, number>;
  /** today: what each one has already done, and all together; it is not in the glass any more */
  done?: ReadonlyMap<string, number>;
  had?: number;
}
/** If a project can be given a day (not after its end). */
export type Can = (id: string, d: number) => boolean;

/** Less than this is nothing. */
const CRUMB = 2.5;

const sum = (l: Iterable<number>) => {
  let n = 0;
  for (const x of l) n += x;
  return n;
};
export const freeIn = (g: Glass) => Math.max(0, g.total - sum(g.own.values()));
export const heldBy = (l: Glass[], id: string) => sum(l.map((g) => g.own.get(id) ?? 0));

/** The same glass with other minutes for one: what more it takes is what nobody has, then the others' in proportion. */
function give(g: Glass, id: string, minutes: number): Glass {
  const m = Math.max(0, Math.min(g.total, minutes));
  const own = new Map(g.own);
  const more = m - (own.get(id) ?? 0) - freeIn(g);
  if (more > 0) {
    const others = [...own].filter(([k]) => k !== id);
    const all = sum(others.map(([, v]) => v));
    for (const [k, v] of others) own.set(k, all ? v - (more * v) / all : 0);
  }
  own.set(id, m);
  for (const [k, v] of own) if (v < CRUMB) own.delete(k);
  return { ...g, own };
}

/** The same from each, up to what each one can give. */
function level(can: number[], need: number): number[] {
  const out = can.map(() => 0);
  let left = need;
  for (let turn = 0; turn <= can.length && left > 0.01; turn++) {
    const open = can.flatMap((c, i) => (c - out[i]! > 0.01 ? [i] : []));
    if (!open.length) break;
    const each = left / open.length;
    for (const i of open) {
      const x = Math.min(each, can[i]! - out[i]!);
      out[i]! += x;
      left -= x;
    }
  }
  return out;
}
/** One after the other, in this order. */
function inTurn(can: number[], order: number[], need: number): number[] {
  const out = can.map(() => 0);
  let left = need;
  for (const i of order) {
    out[i] = Math.min(can[i]!, left);
    left -= out[i];
  }
  return out;
}
const far = (d: number, days: number[]) =>
  days.length ? Math.min(...days.map((x) => Math.abs(x - d))) : 0;

/** What a pen can still take from each day: all of the ones picked, or else only what nobody has. */
function room(l: Glass[], id: string, picks: ReadonlySet<number>, can: Can): number[] {
  return l.map((g) =>
    !can(id, g.d)
      ? 0
      : !picks.size
        ? freeIn(g)
        : picks.has(g.d)
          ? g.total - (g.own.get(id) ?? 0)
          : 0,
  );
}
/** The most a pen can have. */
export const mostFor = (l: Glass[], id: string, picks: ReadonlySet<number>, can: Can) =>
  heldBy(l, id) + sum(room(l, id, picks, can));

/**
 * A pen pulled up or down to so many minutes. Up, from the days picked it takes the same from each; without any it takes what nobody
 * has, from the days nearest to its own. Down, its time goes back to be given: from the days picked, or one day after the other
 * starting from the ones nearest to somebody else's.
 */
export function pull(
  l: Glass[],
  id: string,
  minutes: number,
  picks: ReadonlySet<number>,
  can: Can,
): Glass[] {
  const now = heldBy(l, id);
  const need = Math.abs(minutes - now);
  if (need < 0.5) return l;
  const mine = l.filter((g) => g.own.has(id)).map((g) => g.d);
  const index = l.map((_, i) => i);
  let moves: number[];
  if (minutes > now) {
    const c = room(l, id, picks, can);
    moves = picks.size
      ? level(c, need)
      : inTurn(
          c,
          index.sort((a, b) => far(l[a]!.d, mine) - far(l[b]!.d, mine) || a - b),
          need,
        );
  } else {
    const held = l.map((g) => g.own.get(id) ?? 0);
    const c = held.map((m, i) => (picks.has(l[i]!.d) ? m : 0));
    if (sum(c)) moves = level(c, need);
    else {
      const others = l.filter((g) => [...g.own.keys()].some((k) => k !== id)).map((g) => g.d);
      const order = index.sort((a, b) => far(l[a]!.d, others) - far(l[b]!.d, others) || b - a);
      moves = inTurn(held, order, need);
    }
    moves = moves.map((x) => -x);
  }
  return l.map((g, i) =>
    Math.abs(moves[i]!) > 0.01 ? give(g, id, (g.own.get(id) ?? 0) + moves[i]!) : g,
  );
}

/** The least of a day that is left to a pen: under it the day would no longer be its own. */
const LEAST = 5;
/**
 * A pen with more or fewer hours, only on the days that are already its own: down, each one a little less and none is lost; up, it takes
 * back what nobody has. (allarga() on the website)
 */
export function widen(l: Glass[], id: string, minutes: number): Glass[] {
  const now = heldBy(l, id);
  if (now <= 0) return l;
  const spare = sum(l.map((g) => (g.own.has(id) ? freeIn(g) : 0)));
  return l.map((g) => {
    const has = g.own.get(id);
    if (!has) return g;
    const m =
      minutes <= now
        ? Math.max(Math.min(LEAST, has), (has * minutes) / now)
        : has + (spare ? (freeIn(g) * Math.min(spare, minutes - now)) / spare : 0);
    return give(g, id, m);
  });
}
/** The most and the least a pen can have on its own days. */
export const roomOf = (l: Glass[], id: string): [least: number, most: number] => {
  const mine = l.filter((g) => g.own.has(id));
  return [
    sum(mine.map((g) => Math.min(LEAST, g.own.get(id)!))),
    sum(mine.map((g) => g.own.get(id)! + freeIn(g))),
  ];
};

/** Who is in a glass from the top to the bottom: as in the list; with more than two the pen in use is at the bottom. */
export function stack(kids: string[], active: string | null): string[] {
  return kids.length > 2 && active && kids.includes(active)
    ? [...kids.filter((k) => k !== active), active]
    : kids;
}
/**
 * Dragging inside a glass moves the line over `low`, who is at the bottom; `other` is who has the rest (null = whoever is there).
 * Null = nobody to share it with.
 */
export function lineOf(
  g: Glass,
  kids: string[],
  active: string | null,
  can: Can,
): { low: string; other: string | null } | null {
  const ok = kids.filter((k) => can(k, g.d));
  if (!ok.length) return null;
  const now = active && ok.includes(active) ? active : null;
  const here = kids.filter((k) => g.own.has(k));
  if (!here.length) return { low: now ?? ok.at(-1)!, other: null };
  let two = here;
  if (here.length === 1) {
    const with_ = now && now !== here[0] ? now : ok.find((k) => k !== here[0]);
    if (!with_) return { low: here[0]!, other: null };
    two = stack(kids, active).filter((k) => k === here[0] || k === with_);
  }
  if (two.length === 2 && (!now || two.includes(now))) return { low: two[1]!, other: two[0]! };
  return { low: now ?? here.at(-1)!, other: null };
}
/** The line of a glass moved: `minutes` under it. */
export function pour(
  l: Glass[],
  d: number,
  minutes: number,
  line: { low: string; other: string | null },
): Glass[] {
  return l.map((g) => {
    if (g.d !== d) return g;
    const m = Math.max(0, Math.min(g.total, minutes));
    if (!line.other) return give(g, line.low, m);
    const own = new Map([
      [line.other, g.total - m],
      [line.low, m],
    ]);
    for (const [k, v] of own) if (v < CRUMB) own.delete(k);
    return { ...g, own };
  });
}
/** The same hours for everybody, moving as few days as it can. */
export function evenly(l: Glass[], kids: string[], can: Can): Glass[] {
  const each = sum(l.map((g) => g.total)) / kids.length;
  const none = new Set<number>();
  let out = l;
  for (const k of kids) if (heldBy(out, k) > each) out = pull(out, k, each, none, can);
  for (const k of kids) if (heldBy(out, k) < each) out = pull(out, k, each, none, can);
  return out;
}

/* ---------------- from the calendar, and back ---------------- */

export const canTake =
  (model: CalModel): Can =>
  (id, d) => {
    const { end } = model.pen(id);
    return end === null || d < end;
  };

/**
 * The glasses of a project: its days to come and the ones of its parts. With null, all the time there is: every day up to where the ink
 * is looked at, shared by the main projects.
 */
export function glassesOf(model: CalModel, of: string | null): Glass[] {
  const kids = model.children(of);
  const days = of
    ? [...new Set([of, ...kids].flatMap((x) => model.daysToCome(x)))]
    : Array.from({ length: Math.max(0, model.until - model.today + 1) }, (_, i) => model.today + i);
  return days
    .filter((d) => d <= model.until && !model.rest.has(d))
    .sort((a, b) => a - b)
    .flatMap((d) => {
      const today = d === model.today;
      const done = new Map(today ? kids.map((k) => [k, model.doneOwn(k, d)]) : []);
      const own = new Map(
        kids.flatMap((k) => {
          const m = model.sharesOn(k, d) ? model.sharedOn(k, d) - (done.get(k) ?? 0) : 0;
          return m >= CRUMB ? [[k, m] as const] : [];
        }),
      );
      const had = !today
        ? 0
        : of
          ? model.doneOwn(of, d)
          : sum(kids.filter((k) => model.sharesOn(k, d)).map((k) => done.get(k) ?? 0));
      const total = Math.max(model.poolOn(of, d, of ?? '') - had, sum(own.values()));
      return total < 5 ? [] : [{ d, total, own, ...(had ? { done, had } : {}) }];
    });
}

/**
 * How it is written: who is highlighted on each day, and how a day is shared when it is not in equal parts. The parts have no hours of
 * their own any more: their ink is the time of their days.
 */
export function writeGlasses(
  model: CalModel,
  of: string | null,
  l: Glass[],
): {
  marks: { id: string; add: string[]; remove: string[] }[];
  hours: { id: string; minutes: number }[];
  shares: StudyTimes['s'];
} {
  const kids = model.children(of);
  const changes = new Map<string, { id: string; add: string[]; remove: string[] }>();
  const shares: StudyTimes['s'] = {};
  const today = I(model.today);
  const mine = new Set(l.map((g) => I(g.d)));
  for (const [id, per] of Object.entries(model.times.s)) {
    const keep = Object.entries(per).filter(
      ([day]) => day >= today && !(kids.includes(id) && mine.has(day)),
    );
    if (keep.length) shares[id] = Object.fromEntries(keep);
  }
  const moved = (marks: { id: string; add: string[]; remove: string[] }[]) => {
    for (const { id, add, remove } of marks) {
      const c = changes.get(id) ?? { id, add: [], remove: [] };
      for (const d of add) if (!c.add.includes(d)) c.add.push(d);
      for (const d of remove) if (!c.remove.includes(d)) c.remove.push(d);
      changes.set(id, c);
    }
  };
  for (const g of l) {
    const day = I(g.d);
    for (const k of kids) moved(model.marks(k, [g.d], g.own.has(k)));
    const all = g.total + (g.had ?? 0);
    const parts = [...g.own].map(
      ([k, m]) => [k, Math.round(((m + (g.done?.get(k) ?? 0)) / all) * 1000)] as const,
    );
    if (parts.some(([, x]) => Math.abs(x - 1000 / parts.length) > 1.5))
      for (const [k, x] of parts) (shares[k] ??= {})[day] = Math.max(1, x);
  }
  // a part that got a day has no hours of its own any more
  const hours = kids
    .filter((k) => model.pen(k).hours > 0 && l.some((g) => g.own.has(k)))
    .map((id) => ({ id, minutes: 0 }));
  return { marks: [...changes.values()], hours, shares };
}
