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

/** The minutes of each day as the plan would give them if some projects had no hours of their own. */
export type Recount = (without: ReadonlySet<string>) => Map<string, Map<string, number>>;

/**
 * The glasses of a project: its days to come and the ones of its parts. If the parts have hours of their own, the time of a day is what
 * the project would have without them.
 */
export function glassesOf(model: CalModel, of: string, recount: Recount): Glass[] {
  const kids = model.children(of);
  const above = model.line(of).some((x) => model.pen(x).hours > model.pen(x).done);
  const days = new Set([of, ...kids].flatMap((x) => model.daysToCome(x)));
  const byHand = new Set(
    kids.flatMap((k) => model.branch(k)).filter((id) => model.pen(id).hours > 0),
  );
  const plain = byHand.size
    ? new CalModel(
        {
          ...model.data,
          nodes: model.data.nodes.map((n) => (byHand.has(n.id) ? { ...n, hours: 0, done: 0 } : n)),
          plan: recount(byHand),
        },
        model.root,
      )
    : model;
  const lit = (k: string, d: number) => model.branch(k).some((x) => model.highlighted(x).has(d));
  const done = (k: string, d: number) => (d === model.today ? model.doneBy(k, d) : 0);
  // who has hours by hand keeps what the plan gives it; the others share the rest
  const fixed = kids.filter((k) => byHand.has(k));
  const others = kids.filter((k) => !fixed.includes(k));
  return [...days]
    .filter((d) => above || d <= model.until)
    .sort((a, b) => a - b)
    .flatMap((d) => {
      const own = new Map<string, number>();
      const put = (k: string, m: number) => {
        if (m >= CRUMB) own.set(k, m);
      };
      // a day it is not on would be counted as if it were: only what the plan gives it
      const now = (k: string) =>
        (lit(k, d) ? model.hoursOn(k, d) : model.minutesFor(k, d)) - done(k, d);
      let total = plain.timeOn(of, d);
      if (!byHand.size) {
        for (const k of kids) put(k, now(k));
        total = Math.max(total, sum(own.values()));
      } else {
        const had = fixed.map((k) => Math.max(0, now(k)));
        const less = Math.min(1, total / (sum(had) || 1));
        fixed.forEach((k, i) => put(k, had[i]! * less));
        const rest = total - sum(had) * less;
        const here = others.filter((k) => lit(k, d));
        const weights = here.map((k) => plain.hoursOn(k, d));
        const all = sum(weights);
        here.forEach((k, i) => put(k, all ? (rest * weights[i]!) / all : 0));
      }
      return total < 5 ? [] : [{ d, total, own }];
    });
}

/**
 * How it is written: who is highlighted on each day, and how a day is shared when it is not in equal parts. The parts have no hours of
 * their own any more: their ink is the time of their days.
 */
export function writeGlasses(
  model: CalModel,
  of: string,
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
    const parts = [...g.own].map(([k, m]) => [k, Math.round((m / g.total) * 1000)] as const);
    if (parts.some(([, x]) => Math.abs(x - 1000 / parts.length) > 1.5))
      for (const [k, x] of parts) (shares[k] ??= {})[day] = Math.max(1, x);
  }
  // a part that got a day has no hours of its own, nor who is inside it
  const with_ = kids.filter((k) => l.some((g) => g.own.has(k)) || model.daysToCome(k).length);
  const hours = with_
    .flatMap((k) => model.branch(k))
    .filter((id) => model.pen(id).hours > 0)
    .map((id) => ({ id, minutes: 0 }));
  return { marks: [...changes.values()], hours, shares };
}
