/**
 * Moving sub-projects with a finger, without any screen: where the finger is, which place that means and where every row goes to
 * make room. The rules are the same as the website's public/projects/trascina.js: whoever changes one changes the other.
 */

/** How much a level goes in. */
export const STEP = 30;
/** The space above a main branch and the one with its thin line below. */
export const ABOVE = 4;
export const BELOW = 5;

/** A visible row that is not in the hand. */
export interface Spot {
  id: string;
  level: number;
  /** its branch is open and has something in it */
  open: boolean;
  /** nothing in it (that can be seen or not) */
  leaf: boolean;
  /** another of the chosen ones: it stays there, pale, and nothing can go inside */
  still: boolean;
  top: number;
  height: number;
}

/** Before the row `gap`, or over the row `on`. */
export type Under = { gap: number } | { on: number };

/** What is at the height `y`. `gap` = the room already made, where one stays. */
export function under(
  rows: Pick<Spot, 'top' | 'height'>[],
  y: number,
  gap: { at: number; top: number; height: number } | null,
): Under {
  if (gap && y >= gap.top && y < gap.top + gap.height) return { gap: gap.at };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (y >= r.top + r.height) continue;
    const q = (y - r.top) / r.height;
    return q < 0.3 ? { gap: i } : q > 0.7 ? { gap: i + 1 } : { on: i };
  }
  return { gap: rows.length };
}

/** How many levels a finger moved sideways by `dx` means. */
export const levelShift = (dx: number): number =>
  (dx > 0 ? Math.floor((dx + 6) / STEP) : Math.ceil((dx - 6) / STEP)) || 0;

/**
 * The level in the place `at`: the one it had if it can be, moved sideways with the finger. Inside a row with nothing in it one goes
 * only by moving to the right on purpose.
 */
export function levelAt(
  rows: Pick<Spot, 'level' | 'open' | 'leaf' | 'still'>[],
  at: number,
  start: number,
  shift: number,
): number {
  const prev = rows[at - 1];
  const min = rows[at]?.level ?? 0;
  const max = Math.max(min, prev ? (prev.open ? prev.level + 1 : prev.level) : 0);
  const roof = prev?.leaf && !prev.still ? Math.max(max, prev.level + 1) : max;
  return Math.max(min, Math.min(roof, Math.max(min, Math.min(max, start)) + shift));
}

/** Inside whom, and between which two brothers (null = none). */
export interface Place {
  parent: string;
  before: string | null;
  after: string | null;
}
export function placeAt(
  rows: Pick<Spot, 'id' | 'level' | 'still'>[],
  at: number,
  level: number,
  root: string,
): Place {
  const out: Place = { parent: root, before: null, after: null };
  for (let k = at - 1; k >= 0; k--) {
    const r = rows[k]!;
    if (r.level < level) {
      out.parent = r.id;
      break;
    }
    if (r.level === level && !r.still && out.before === null) out.before = r.id;
  }
  for (let k = at; k < rows.length && rows[k]!.level >= level; k++) {
    const r = rows[k]!;
    if (r.level === level && !r.still) {
      out.after = r.id;
      break;
    }
  }
  return out;
}
export const samePlace = (a: Place, b: Place) =>
  a.parent === b.parent && a.before === b.before && a.after === b.after;

/** Where the rows are, one under the other, without the «Add to…» lines. */
export function stack(rows: { level: number; height: number }[]): number[] {
  let y = 0;
  return rows.map((r, i) => {
    if (r.level === 0 && i) y += ABOVE;
    const top = y;
    y += r.height;
    if (i === rows.length - 1 || rows[i + 1]!.level === 0) y += BELOW;
    return top;
  });
}
