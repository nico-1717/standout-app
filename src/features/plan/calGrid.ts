import {
  mix,
  lum,
  strokeColor,
  wordColor,
  dow,
  firstOf,
  lengthOf,
  type CalModel,
  type Pen,
} from './calModel';

/**
 * Where everything goes on the calendar's page: the months, the highlighter strokes, the thin lines under the days. The same measures
 * as the website's calendario.js. No screen here: `CalBoard` draws what these give.
 */
export type MonthsSeen = 1 | 2 | 4 | 12;
export const VIEWS: readonly MonthsSeen[] = [1, 2, 4, 12];

export interface Quad {
  month: number;
  x: number;
  y: number;
  /** one day */
  w: number;
  h: number;
  rows: number;
  /** how big the name of the month is over it; 0 = not written */
  title: number;
  /** it comes under another month: the days before its first are already there */
  later?: boolean;
  /** one month at a time: how much lower each line of days is, to leave room for the flags with a title over it */
  down?: number[];
  /** how tall the glasses with the time of the days can be: they stand at so much under the start of their line, the number is under them */
  glass?: number;
}

/** where a line of days starts */
export const rowY = (q: Quad, r: number) => q.y + r * q.h + (q.down?.[r] ?? 0);
const quadEnd = (q: Quad) => rowY(q, q.rows - 1) + q.h;
/** the line under a point: the room of a flag is of its day */
function rowAt(q: Quad, y: number): number {
  if (y < q.y) return -1;
  for (let r = 0; r < q.rows; r++) if (y < rowY(q, r) + q.h) return r;
  return -1;
}

export const rowsOf = (m: number) => Math.ceil((dow(firstOf(m)) + lengthOf(m)) / 7);

/** Where each month goes in a page `W` wide with about `room` of height. `fixed` = how high a line of days is, whatever the room. */
export function layMonths(
  W: number,
  view: MonthsSeen,
  month: number,
  room: number,
  fixed?: number,
): Quad[] {
  if (view === 1) {
    const rows = rowsOf(month);
    const h = fixed ?? Math.max(40, Math.min(62, room / rows));
    return [{ month, x: 0, y: 0, w: W / 7, h, rows, title: 0 }];
  }
  if (view === 2) {
    const h =
      fixed ?? Math.max(25, Math.min(48, (room - 58) / (rowsOf(month) + rowsOf(month + 1))));
    let y = 0;
    return [month, month + 1].map((m) => {
      const q = { month: m, x: 0, y: y + 25, w: W / 7, h, rows: rowsOf(m), title: 17 };
      y += 25 + q.rows * h + 4;
      return q;
    });
  }
  const four = view === 4;
  const cols = four ? 2 : W > 640 ? 4 : 3;
  const lines = Math.ceil(view / cols);
  const gap = four ? 18 : 14;
  const cw = (W - gap * (cols - 1)) / cols;
  const head = four ? 22 : 17;
  const h = Math.max(four ? 21 : 14, Math.min(four ? 34 : 22, (room / lines - head - 4) / 6));
  return Array.from({ length: view }, (_, i) => ({
    month: month + i,
    x: (i % cols) * (cw + gap),
    y: Math.floor(i / cols) * (head + 6 * h + 4) + head,
    w: cw / 7,
    h,
    rows: 6,
    title: four ? 15 : 12.5,
  }));
}

const NONE: ReadonlySet<number> = new Set();
const NOBODY: ReadonlyMap<number, never[]> = new Map();

export const boardHeight = (quads: Quad[]) => Math.max(...quads.map(quadEnd));
/** how high a stroke is: with one month at a time there is room for the small lines too */
export const strokeHeight = (q: Quad) => Math.round(q.h * (q.title ? 0.64 : 0.72));

/* ---------------- the flags with a title ---------------- */

/** how much a flag goes into the line of its day */
const flagIn = (q: Quad) => Math.min(6, (strokeHeight(q) - 16) / 2 - 1);
/** the top of a flag, from where the line of its day starts */
export const flagTop = (q: Quad) => flagIn(q) - 30;
/** how high a flag is drawn, pole and all */
export const FLAG_H = 36;

/** How wide some bold words are, about, in ems. */
function wide(s: string): number {
  let n = 0;
  for (const c of s)
    n += /[iIlj.,:;'|! ]/.test(c)
      ? 0.31
      : /[ftr\-()/1]/.test(c)
        ? 0.43
        : /[mwMW@%]/.test(c)
          ? 0.9
          : /[A-Z0-9]/.test(c)
            ? 0.68
            : 0.59;
  return n;
}
/**
 * A title in two lines at most, `room` ems wide: a word that is too long is cut by itself, so that the next one can be read
 * («Comuni…», «EXAM»).
 */
export function titleLines(title: string, room: number): string[] {
  const words = title.trim().split(/\s+/);
  const cut = (x: string) => {
    if (wide(x) <= room) return x;
    const l = Array.from(x);
    while (l.length > 1 && wide(l.join('')) + 0.75 > room) l.pop();
    return `${l.join('').replace(/[\s,.:;-]+$/, '')}…`;
  };
  let a = words.shift()!;
  while (words.length && wide(`${a} ${words[0]}`) <= room) a += ` ${words.shift()}`;
  // a dash alone does not open the second line
  if (words.length && !/[^\s\-–—:,.]/.test(words[0]!)) words.shift();
  return [cut(a), ...(words.length ? [cut(words.join(' '))] : [])];
}

/* ---------------- the months one under the other ---------------- */

/** How many months the page goes on for, from the first one: five years. */
export const ROLL = 60;
/** the room of a big name between a month (or a year) and the other */
const NAME_H = 58;
/** the room over a month for its small name */
const SMALL: Record<MonthsSeen, number> = { 1: 0, 2: 25, 4: 22, 12: 17 };

/** One line of months: a month alone, or the ones side by side. */
export interface RollLine {
  /** the first month of the line */
  first: number;
  /** how many months */
  months: number;
  /** where it starts and how high it is */
  y: number;
  h: number;
  /** the big name over it (in the last part of the space before it) */
  name: boolean;
  /** as if the page started here */
  quads: Quad[];
}
export interface Roll {
  view: MonthsSeen;
  lines: RollLine[];
  height: number;
}

/**
 * Five years of months one under the other, from `first` (rotolo() on the website). The lines of days are all as high: as much as it
 * takes for the first month to be seen whole under what is at the top of the page.
 */
export function layRoll(
  W: number,
  view: MonthsSeen,
  first: number,
  room: number,
  /** the days with a date: with one month at a time their line leaves room for the flag */
  dated: ReadonlySet<number> = NONE,
  /** the time of the days: how tall a glass can be, and the room that each week needs, month by month */
  glasses?: { tall: number; foot: number; weeks: number[][] } | null,
): Roll {
  /** the lines of a month with a date */
  const withDates = (m: number) => {
    const out = new Set<number>();
    const p = firstOf(m);
    if (view === 1)
      for (let i = 0; i < lengthOf(m); i++)
        if (dated.has(p + i)) out.add(Math.floor((i + dow(p)) / 7));
    return out;
  };
  const fixed = glasses
    ? glasses.tall + glasses.foot
    : view === 1
      ? Math.max(40, Math.min(62, (room - 18 * withDates(first).size) / Math.max(5, rowsOf(first))))
      : view === 2
        ? layMonths(W, 2, first, room)[0]!.h
        : undefined;
  const lines: RollLine[] = [];
  let y = 0;
  for (let m = first; m < first + ROLL; m += view) {
    const quads = layMonths(W, view, m, room, fixed);
    const lower = withDates(m);
    if (glasses) {
      // each week is as tall as its tallest day
      const q = quads[0]!;
      let down = 0;
      q.glass = glasses.tall;
      q.down = glasses.weeks[m - first]!.map((h) => (down += h - glasses.tall));
    } else if (lower.size) {
      const q = quads[0]!;
      let down = 0;
      q.down = Array.from({ length: q.rows }, (_, r) => {
        if (lower.has(r)) down += 24 - flagIn(q);
        return down;
      });
    }
    const name = m > first && (view === 1 || view === 12);
    if (name) y += NAME_H;
    const tops = [...new Set(quads.map((q) => q.y - SMALL[view]))];
    tops.forEach((top, i) => {
      const mine = quads.filter((q) => q.y - SMALL[view] === top);
      lines.push({
        first: mine[0]!.month,
        months: mine.length,
        y: y + top,
        h: boardHeight(mine) - top,
        name: name && !i,
        quads: mine.map((q) => ({ ...q, y: q.y - top, later: m > first })),
      });
    });
    y += boardHeight(quads) + (view === 1 ? 0 : 4);
  }
  return { view, lines, height: y };
}

/** The lines that can be seen when `at` of the roll is under what stays at the top, and `screen` is how high the screen is. */
export function linesNear(roll: Roll, at: number, screen: number): [from: number, to: number] {
  const a = at - 320;
  const b = at + screen + 260;
  let from = roll.lines.findIndex((l) => l.y + l.h > a);
  if (from < 0) from = roll.lines.length - 1;
  let to = from;
  while (to + 1 < roll.lines.length && roll.lines[to + 1]!.y - NAME_H < b) to++;
  return [from, to];
}

/**
 * The lines of the months have changed height: where the page has to be to have at the top the same week as before, the first that is seen
 * down to its number. (stessoPosto() on the website)
 */
export function samePlace(old: Roll, now: Roll, at: number): number {
  if (at <= 0) return at;
  const l = old.lines.findLast((x) => x.y <= at + 8) ?? old.lines[0]!;
  const next = now.lines.find((x) => x.first === l.first);
  if (!next || l.quads.length !== 1 || next.quads.length !== 1) return at;
  const q = l.quads[0]!;
  const end = (r: number) => l.y + rowY(q, r) + (q.glass ? q.glass + 18 : strokeHeight(q) * 0.8);
  let r = 0;
  while (r < q.rows - 1 && end(r) <= at + 8) r++;
  const z = next.quads[0]!;
  const top = !z.glass ? rowY(z, r) : r ? rowY(z, r - 1) + z.h : z.y;
  return next.y + top - (r ? 4 : 0);
}

/** The month whose name stays at the top: the last line that has reached it (its own name is already covered). */
export function monthAtTop(roll: Roll, at: number): number {
  const early = at + (roll.view === 1 ? 30 : 14);
  let m = roll.lines[0]!.first;
  for (const l of roll.lines) {
    if (l.y > early) break;
    m = l.first;
  }
  return roll.view === 12 ? m - (m % 12) : m;
}

/** Where the roll has to be for a month to be at the top. */
export function placeOf(roll: Roll, month: number): number {
  let y = 0;
  for (const l of roll.lines) {
    if (l.first > month) break;
    y = l.y;
  }
  return y;
}

/** The first month of the roll for a month to be seen: today's, or that one if it comes before, at the start of a line. */
export function rollFrom(view: MonthsSeen, month: number, today: number): number {
  let f = Math.min(today, month);
  if (month >= f + ROLL - 2 * view) f = month;
  if (view === 12) return f - (f % 12);
  return view === 4 && (month - f) % 2 ? f - 1 : f;
}

/** The day under a point, or null. */
export function dayAt(quads: Quad[], x: number, y: number): number | null {
  for (const q of quads) {
    const c = Math.floor((x - q.x) / q.w);
    const r = rowAt(q, y);
    const d = r * 7 + c - dow(firstOf(q.month));
    if (c >= 0 && c < 7 && r >= 0 && r < q.rows && d >= 0 && d < lengthOf(q.month))
      return firstOf(q.month) + d;
  }
  return null;
}
/** The month under a point (its name counts too), or null. */
export function monthAt(quads: Quad[], x: number, y: number): number | null {
  for (const q of quads)
    if (x >= q.x && x < q.x + 7 * q.w && y >= q.y - 18 && y < q.y + 6 * q.h) return q.month;
  return null;
}

/** The days in a row, line by line: [line, column, how many]. */
function runs(days: ReadonlySet<number>, q: Quad): [number, number, number][] {
  const out: [number, number, number][] = [];
  const p = firstOf(q.month);
  const off = dow(p);
  const L = lengthOf(q.month);
  for (let r = 0; r < q.rows; r++) {
    let a: number | null = null;
    for (let c = 0; c <= 7; c++) {
      const d = r * 7 + c - off;
      const on = c < 7 && d >= 0 && d < L && days.has(p + d);
      if (on && a === null) a = c;
      if (!on && a !== null) {
        out.push([r, a, c - a]);
        a = null;
      }
    }
  }
  return out;
}

function dice(seed: number) {
  let x = Math.abs(seed * 9301 + 49297) % 233280;
  return () => {
    x = (x * 9301 + 49297) % 233280;
    return (x / 233280 - 0.5) * 2.2;
  };
}

type Point = [x: number, y: number];
/** The two long sides of a stroke: the upper one from the left, the lower one from the right. */
function strokeSides(W: number, h: number, seed: number): { up: Point[]; down: Point[] } {
  const k = Math.max(3, Math.round(W / 26));
  const j = dice(seed);
  const z = h / 34;
  const sl = 7 * z;
  const up: Point[] = [];
  const down: Point[] = [];
  for (let i = 0; i <= k; i++) up.push([sl + ((W - sl - 2) * i) / k, 1.5 + (j() / 2 + 0.5) * z]);
  for (let i = 0; i <= k; i++)
    down.push([(W - sl - 1) * (1 - i / k) + 1, h - 1.5 + (j() / 2 - 0.5) * z]);
  return { up, down };
}
const closed = (p: Point[], at: { x: number; y: number }) =>
  `M${p.map(([x, y]) => `${(at.x + x).toFixed(1)} ${(at.y + y).toFixed(1)}`).join('L')}Z`;

/** A highlighter stroke: the sides are a little slanted and moved, as if by hand. */
export function strokePath(
  W: number,
  h: number,
  seed: number,
  at: { x: number; y: number } = { x: 0, y: 0 },
): string {
  const { up, down } = strokeSides(W, h, seed);
  return closed([...up, ...down], at);
}

/** How high a side is at that point. */
function heightAt(side: Point[], x: number): number {
  for (let i = 1; i < side.length; i++) {
    const a = side[i - 1]!;
    const b = side[i]!;
    if ((a[0] - x) * (b[0] - x) <= 0)
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
  }
  return side[side.length - 1]![1];
}

/**
 * A stroke of more colours, one after the other from its x on. `corner` = the lower left corner is turned and under it there is this
 * colour: the project they are part of. (colorata() on the website)
 */
export function partStroke(
  W: number,
  h: number,
  seed: number,
  at: { x: number; y: number },
  parts: { x: number; color: string }[],
  corner: string | null,
): Stroke[] {
  const { up, down } = strokeSides(W, h, seed);
  const sl = (7 * h) / 34;
  const edge = strokeEdge(h);
  const u = h / 36;
  const f = 11 * u;
  const a: Point = [f + 0.9, h + 0.6];
  const b: Point = [f * 0.2 - 0.6, h - f - 0.9];
  let low = down;
  if (corner) {
    // a little inside the fold: the edge of the stroke does the rest
    const x = a[0] + 2.6 * u;
    const y = b[1] - 1.8 * u;
    low = [
      ...down.filter((p) => p[0] > x),
      [x, heightAt(down, x)],
      [1 + ((sl - 1) * (h - 1.5 - y)) / (h - 3), y],
    ];
  }
  const out: Stroke[] = [{ d: closed([...up, ...low], at), color: parts[0]!.color, edge }];
  for (const p of parts.slice(1)) {
    const s = p.x + 1 + sl / 2;
    const g = p.x + 1 - sl / 2;
    if (s >= W - 3) continue;
    out.push({
      d: closed(
        [
          [s, heightAt(up, s)],
          ...up.filter((e) => e[0] > s),
          ...down.filter((e) => e[0] > g),
          [g, heightAt(down, g)],
        ],
        at,
      ),
      color: p.color,
      edge,
    });
  }
  if (corner) {
    const n = (x: number, y: number) => `${(at.x + x).toFixed(1)} ${(at.y + y).toFixed(1)}`;
    const t: Point = [f, h - f + 0.2];
    const flap = (end: number) =>
      `M${n(b[0], b[1])}Q${n(b[0] + 6 * u, b[1] - 0.6 * u)} ${n(t[0] - 1.6 * u, t[1])}Q${n(t[0], t[1])} ${n(t[0] + 0.1, t[1] + 1.8 * u)}Q${n(t[0] + 1.6 * u, a[1] - 6 * u)} ${n(a[0], end)}`;
    // a soft shadow along the fold
    for (const w of [3.6, 1.9])
      out.push({ d: flap(h - 1.4), color: '#000000', edge: w * u, line: 0.2 });
    out.push({ d: `${flap(a[1])}Z`, color: corner, edge: 0 });
  }
  return out;
}
export const strokeEdge = (h: number) => (h > 20 ? 3 : 1.6);

/** A moon, 24 wide: the tip of the Rest pen, and where the rest days end. */
export const MOON = 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z';

export interface RestStroke {
  /** the strip, and the diagonal lines over it (to be cut on the strip) */
  d: string;
  lines: string;
  /** how thick the lines are */
  thick: number;
  moon: { x: number; y: number; size: number } | null;
}
/** How big the moon is, by how many months are seen; 0 = there is no room for it. */
const MOON_SIZE: Record<MonthsSeen, number> = { 1: 15, 2: 13, 4: 8, 12: 0 };
/** The rest days: strips with diagonal lines, and a small moon where they end (next to the flag, if there is one). */
export function restStrokes(
  quads: Quad[],
  view: MonthsSeen,
  rest: ReadonlySet<number>,
  flagged: { has: (d: number) => boolean },
  /** the days with a flag as wide as the day: there the moon goes at the bottom */
  titled: { has: (d: number) => boolean } = NONE,
): RestStroke[] {
  if (!rest.size) return [];
  const gap = view === 12 ? 4 : view === 4 ? 5 : 7;
  const z = MOON_SIZE[view];
  return quads.flatMap((q) =>
    runs(rest, q).map(([r, c, n]) => {
      const g = q.w > 30 ? 2.5 : 1.2;
      const at = { x: q.x + c * q.w + g, y: rowY(q, r) + 1 };
      const W = n * q.w - 2 * g;
      const h = strokeHeight(q);
      const lines: string[] = [];
      for (let x = at.x - h; x < at.x + W; x += gap * Math.SQRT2)
        lines.push(
          `M${x.toFixed(1)} ${(at.y + h).toFixed(1)}L${(x + h).toFixed(1)} ${at.y.toFixed(1)}`,
        );
      const first = firstOf(q.month);
      const last = first + r * 7 + c + n - 1 - dow(first);
      return {
        d: strokePath(W, h, r * 7 + c + n * 31 + q.month, at),
        lines: lines.join(''),
        thick: gap * 0.34,
        moon: z
          ? {
              x: at.x + W - z - (flagged.has(last) && !titled.has(last) ? z + 2 : 0),
              y: at.y + (titled.has(last) ? h - z * 0.8 : -z * 0.36),
              size: z,
            }
          : null,
      };
    }),
  );
}

/* ---------------- what repeats ---------------- */

/** A small straight line, a little tilted: `part` of it is in its colour, the rest is grey. */
export interface Mark {
  x: number;
  y: number;
  w: number;
  thick: number;
  part: number;
  color: string;
  on: boolean;
  /** what is left: from today on the colour of the project, lighter; on the days gone by grey (white on a stroke) */
  rest: string;
  soft: number;
}
/** How many lines there are at most under a day. */
export function repeatRows(model: CalModel, sel: string | null): number {
  const l = model.repeating(sel);
  let n = 0;
  for (let i = 0; i < 7; i++) n = Math.max(n, l.filter((p) => p.week![i]! > 0).length);
  return Math.min(4, n);
}
export interface LightMoon {
  x: number;
  y: number;
  size: number;
  /** it is on a stroke */
  on: boolean;
}
/** The days when only what repeats rests: a small moon where its lines would be. (segni() on the website) */
export function lightMoons(
  model: CalModel,
  q: Quad,
  view: MonthsSeen,
  light: ReadonlySet<number>,
  rest: ReadonlySet<number>,
  lit: ReadonlySet<number>,
  marks: Mark[],
): LightMoon[] {
  const first = firstOf(q.month);
  const off = dow(first);
  const A = strokeHeight(q);
  const one = view === 1;
  const size = one ? 12 : Math.min(8, q.h - A - 2);
  if (size < 5) return [];
  const out: LightMoon[] = [];
  for (const d of light) {
    const i = d - first;
    if (i < 0 || i >= lengthOf(q.month) || rest.has(d)) continue;
    const top = rowY(q, Math.floor((i + off) / 7));
    const middle = q.x + (((i + off) % 7) + 0.5) * q.w;
    // something was done all the same: beside its lines
    const busy = marks.some(
      (m) => m.y > top && m.y < top + q.h && Math.abs(m.x + m.w / 2 - middle) < 2,
    );
    out.push({
      x: middle - size / 2 + (busy ? 17 : 0),
      y: top + (one ? A / 2 + 4.4 + (d === model.today ? 1.5 : 0) : A + 1.5),
      size,
      on: one && lit.has(d),
    });
  }
  return out;
}
/** how much higher the numbers are, to leave room for them */
export const NUMBER_UP = 5;
const markColor = (c: string, dark: boolean) =>
  dark ? wordColor(c, true) : mix(c, '#000000', lum(c) > 0.6 ? 0.78 : 0.9);
/**
 * What repeats, under the number of its days (segni() on the website): a line for each project, as long as its time. Lighter until it is
 * done, grey if the day is gone. With two months only what was done is there; with more there is no room.
 */
export function repeatMarks(
  model: CalModel,
  q: Quad,
  view: MonthsSeen,
  sel: string | null,
  lit: ReadonlySet<number>,
  dark: boolean,
  little: ReadonlyMap<number, Little[]> = NOBODY,
  light = model.light,
): Mark[] {
  if (view > 2) return [];
  const one = view === 1;
  const who = model.repeating(sel);
  const out: Mark[] = [];
  if (!who.length && !little.size) return out;
  const first = firstOf(q.month);
  const off = dow(first);
  const A = strokeHeight(q);
  for (let i = 0; i < lengthOf(q.month); i++) {
    const d = first + i;
    const day = [
      ...who.map((p) => ({ p, part: model.partDone(p, d, light), minutes: p.week![dow(d)]! })),
      ...(little.get(d) ?? []).map(({ pen, minutes }) => {
        const f = d > model.today || !minutes ? 0 : model.doneBy(pen.id, d) / minutes;
        return { p: pen, part: f >= 0.9 ? 1 : f, minutes };
      }),
    ]
      .filter(
        (x): x is { p: Pen; part: number; minutes: number } =>
          x.part !== null && (one || x.part > 0),
      )
      .slice(0, 4);
    const n = day.length;
    if (!n) continue;
    const start = rowY(q, Math.floor((i + off) / 7));
    const on = one && lit.has(d);
    const top = one ? A / 2 + 6.3 + (d === model.today ? 1 : 0) - (n > 2 ? 0.6 : 0) : A + 4.5;
    let gap = one ? (n > 3 ? 2.85 : n > 2 ? 3.3 : 4) : 2.7;
    if (one && n > 1) gap = Math.min(gap, (A - 1.5 - top) / (n - 1));
    day.forEach(({ p, part, minutes }, r) => {
      const y = top + r * gap;
      if (y > q.h - 0.5) return;
      const color = on ? mix(p.own, '#ffffff', 0.72) : markColor(p.own, dark);
      const w = Math.max(8, Math.min(24, 2.71 * Math.sqrt(minutes))) * (one ? 1 : 0.85);
      out.push({
        x: q.x + (((i + off) % 7) + 0.5) * q.w - w / 2,
        y: start + y,
        w,
        thick: n > 3 ? 1.45 : n > 2 || !one ? 1.6 : 1.8,
        part: part ? Math.max(0.12, part) : 0,
        color,
        on,
        ...(d >= model.today
          ? { rest: color, soft: on ? 0.62 : 0.5 }
          : on
            ? { rest: '#ffffff', soft: 0.42 }
            : { rest: dark ? '#5A5A63' : '#B2B2BA', soft: 1 }),
      });
    });
  }
  return out;
}

export interface Stroke {
  d: string;
  color: string;
  edge: number;
  /** only a line, this strong */
  line?: number;
}
export interface Thin {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}
/** A project with less than two hours on a day shared with others: a small line, not a stroke. */
export interface Little {
  pen: Pen;
  minutes: number;
}
export interface Layers {
  /** the small lines of the days with more projects */
  little: ReadonlyMap<number, Little[]>;
  strokes: Stroke[];
  thin: Thin[];
  /** the days under a full stroke: their number is white */
  lit: Set<number>;
  /** with the hours in place of the days: the days of the pen taken */
  mine?: ReadonlySet<number>;
  /** what is over the strokes of the days gone by and of today: the part of the plan that was not done */
  veil?: string;
  /** the days that are more pale than full */
  pale?: ReadonlySet<number>;
}

/**
 * The ink fills up: the strokes of the days gone by, and of today, are pale from the top down to where the plan was done. It goes over
 * the strokes in the colour of the page: where there is no stroke it is not seen. `who` = the projects of the stroke of a day.
 * (velo() on the website)
 */
function veilOf(
  model: CalModel,
  quads: Quad[],
  who: (d: number) => string[],
): { veil: string; pale: Set<number> } {
  let veil = '';
  const pale = new Set<number>();
  for (const q of quads) {
    const first = firstOf(q.month);
    const off = dow(first);
    const h = strokeHeight(q);
    const lean = q.w > 30 ? 2.5 : 1.2;
    for (let i = 0; i < lengthOf(q.month) && first + i <= model.today; i++) {
      const ids = who(first + i);
      if (!ids.length) continue;
      const done = model.partOfPlan(ids, first + i);
      if (done === 1) continue;
      if (done < 0.62) pale.add(first + i);
      // more projects are a pile, which comes out below
      const tall = h + Math.min(5, (q.h - h - 1) / 2) * (ids.length - 1) + 3;
      const x = q.x + ((i + off) % 7) * q.w;
      const y = rowY(q, Math.floor((i + off) / 7)) - 1;
      const down = y + tall * (1 - done);
      const back = lean * (1 - 2 * (1 - done));
      const n = (v: number) => v.toFixed(1);
      veil += `M${n(x + lean)} ${n(y)}h${n(q.w)}L${n(x + q.w + back)} ${n(down)}h${n(-q.w)}Z`;
    }
  }
  return { veil, pale };
}

/**
 * The strokes of a page. With a pen taken: its days full, in the colours of its parts, its brothers and the one above dim. With none:
 * the main projects, the most important first, and who shares a day as a thin line.
 */
/**
 * The colours of a stroke: each day the part that takes the most time. If another one has at least a quarter, the day is shared by the
 * two. `from` = the day it starts from, also in the middle of one. (partiDi() on the website)
 */
export function partsOf(
  model: CalModel,
  id: string,
  first: number,
  n: number,
  days: (id: string) => ReadonlySet<number>,
): { from: number; id: string }[] {
  const inside = (x: string, d: number) => model.lowestOn(x, d, days);
  const out: { from: number; id: string }[] = [];
  let before = '';
  const put = (from: number, x: string) => {
    if (before !== x) out.push({ from, id: x });
    before = x;
  };
  for (let i = 0; i < n; i++) {
    const l = inside(id, first + i);
    if (l.length === 1) {
      put(i, l[0]!);
      continue;
    }
    const m = new Map(l.map((k) => [k, model.hoursOn(k, first + i)]));
    l.sort((a, b) => m.get(b)! - m.get(a)!);
    let a = l[0]!;
    let b = l[1]!;
    const all = m.get(a)! + m.get(b)!;
    if (all && m.get(b)! < all / 4) {
      put(i, a);
      continue;
    }
    // who was there the day before comes first, who is there the day after last
    if (b === before || (a !== before && i + 1 < n && inside(id, first + i + 1).includes(a)))
      [a, b] = [b, a];
    put(i, a);
    put(i + (all ? Math.max(0.3, Math.min(0.7, m.get(a)! / all)) : 0.5), b);
  }
  return out;
}

/** A highlighted day as tall as its hours. */
export interface Step {
  day: number;
  n: number;
  minutes: number;
  x: number;
  y: number;
  w: number;
  h: number;
  d: string;
  /** there is a flag over it: the number goes lower */
  flag: boolean;
}
/** One month at a time, the hours in place of the days: each day is a step as tall as its time. (gradini() on the website) */
export function hourSteps(
  quads: Quad[],
  days: ReadonlySet<number>,
  hours: (d: number) => number,
  flags: { has(d: number): boolean },
): Step[] {
  const all = new Map([...days].map((d) => [d, hours(d)]));
  const most = Math.max(180, ...all.values());
  const out: Step[] = [];
  for (const q of quads) {
    const first = firstOf(q.month);
    const off = dow(first);
    const A = strokeHeight(q);
    const low = Math.max(29, A - 6);
    const high = Math.max(low + 4, q.h - 2);
    for (let i = 0; i < lengthOf(q.month); i++) {
      const day = first + i;
      const minutes = all.get(day);
      if (minutes === undefined) continue;
      const flag = flags.has(day);
      const h = flag ? A : low + Math.min(1, minutes / most) * (high - low);
      const x = q.x + ((i + off) % 7) * q.w;
      const y = rowY(q, Math.floor((i + off) / 7)) + 1 + A - h;
      const w = q.w - 4;
      out.push({
        day,
        n: i + 1,
        minutes,
        x,
        y,
        w: q.w,
        h,
        d: strokePath(w, h, day, { x: x + 2, y }),
        flag,
      });
    }
  }
  return out;
}

/** On a shared day a project needs this much to be a sheet of its own. */
const TWO_HOURS = 120;
/**
 * More projects highlighted on the same day: the ones with at least two hours are sheets one over the other (three at most), the others
 * a small line under the number. One alone is always coloured; if nobody gets to two hours the one with more is. (disposti() on the website)
 */
export function shareDays(
  model: CalModel,
  days: (id: string) => ReadonlySet<number>,
): { big: Map<number, string[]>; little: Map<number, Little[]> } {
  const all = new Map<number, string[]>();
  for (const id of model.inOrder(model.roots()))
    for (const d of days(id)) all.set(d, [...(all.get(d) ?? []), id]);
  const little = new Map<number, Little[]>();
  for (const [d, ids] of all) {
    if (ids.length === 1) continue;
    const m = new Map(ids.map((id) => [id, model.hoursOn(id, d)]));
    let big = ids.filter((id) => m.get(id)! >= TWO_HOURS).slice(0, 3);
    if (!big.length) big = [ids.reduce((a, b) => (m.get(b)! > m.get(a)! ? b : a))];
    all.set(d, big);
    little.set(
      d,
      ids
        .filter((id) => !big.includes(id))
        .map((id) => ({ pen: model.pen(id), minutes: m.get(id)! })),
    );
  }
  return { big: all, little };
}

export function drawLayers(
  model: CalModel,
  quads: Quad[],
  sel: string | null,
  days: (id: string) => ReadonlySet<number>,
  look: { dark: boolean; bg: string },
  /** false = a preview: only strokes, and who shares a day as a thin line */
  sheets = true,
  /** the hours of the days are looked at: the days of the pen taken are steps (hourSteps), not strokes */
  hours = false,
): Layers {
  const strokes: Stroke[] = [];
  const thin: Thin[] = [];
  const lit = new Set<number>();
  const dim = (c: string, q: number) => mix(c, look.bg, q);
  const word = (id: string) => wordColor(model.pen(id).color, look.dark);

  const big = (s: ReadonlySet<number>, color: string) => {
    if (!s.size) return;
    for (const q of quads)
      for (const [r, c, n] of runs(s, q)) {
        const g = q.w > 30 ? 2.5 : 1.2;
        const h = strokeHeight(q);
        strokes.push({
          d: strokePath(n * q.w - 2 * g, h, r * 7 + c + n * 31 + q.month, {
            x: q.x + c * q.w + g,
            y: rowY(q, r) + 1,
          }),
          color,
          edge: strokeEdge(h),
        });
      }
  };
  /** the thin lines under the days: one per free line, as long as there is room */
  const lines = (list: [string, ReadonlySet<number>][]) => {
    if (!quads[0] || quads[0].h < 24) return;
    // with two months the small lines of what repeats come first under the stroke
    const down = quads[0].title === 17 ? repeatRows(model, sel) * 2.7 : 0;
    for (const q of quads) {
      const used: [number, number, number, number][] = [];
      const sp = Math.max(2, q.h * 0.085);
      const g = q.w > 30 ? 1.5 : 1;
      for (const [color, s] of list)
        for (const [r, c, n] of runs(s, q)) {
          let k = 0;
          while (used.some((u) => u[0] === r && u[1] === k && !(c + n <= u[2] || c >= u[2] + u[3])))
            k++;
          used.push([r, k, c, n]);
          const top = strokeHeight(q) + 3 + down + k * (sp + 1.5);
          if (top + sp <= q.h)
            thin.push({
              x: q.x + c * q.w + g,
              y: rowY(q, r) + top,
              w: n * q.w - 2 * g,
              h: sp,
              color,
            });
        }
    }
  };

  /**
   * The days of the pen taken, as in the calendar of all the projects: the stroke has the colours of the parts furthest inside, and the
   * turned corner the one of the part of the pen they are in (the pen itself, when there is nothing in between). Where that part changes
   * another stroke starts. (dentro() on the website)
   */
  const penDays = (id: string, mine: ReadonlySet<number>) => {
    for (const q of quads) {
      const g = q.w > 30 ? 2.5 : 1.2;
      const h = strokeHeight(q);
      const start = firstOf(q.month) - dow(firstOf(q.month));
      for (const [r, c, n] of runs(mine, q)) {
        const groups: { own: string; parts: { from: number; id: string }[] }[] = [];
        for (const p of partsOf(model, id, start + r * 7 + c, n, days)) {
          const line = model.line(p.id);
          const own = p.id === id ? id : line.find((x) => model.parent(x) === id)!;
          if (groups.at(-1)?.own === own) groups.at(-1)!.parts.push(p);
          else groups.push({ own, parts: [p] });
        }
        groups.forEach(({ own, parts }, i) => {
          const from = parts[0]!.from;
          const W = ((groups[i + 1]?.parts[0]!.from ?? n) - from) * q.w - 2 * g;
          const seed = r * 7 + c + n * 31 + q.month + i;
          const at = { x: q.x + (c + from) * q.w + g, y: rowY(q, r) + 1 };
          const first = parts[0]!.id;
          const colors = parts.map((p) => ({
            x: Math.max(0, (p.from - from) * q.w - g),
            color: strokeColor(model.pen(p.id).color),
          }));
          const corner = own === id || h < 12 ? null : model.pen(first === own ? id : own).color;
          strokes.push(...partStroke(W, h, seed, at, colors, corner));
        });
      }
    }
  };

  if (!sel && sheets) {
    const { big: sheet, little } = shareDays(model, days);
    // the days in a row with the same projects are one pile: each sheet comes out of the one above, below and on the side
    const piles = new Map<string, Set<number>>();
    for (const [d, ids] of sheet) {
      const k = ids.join();
      piles.set(k, (piles.get(k) ?? new Set()).add(d));
      lit.add(d);
    }
    for (const [k, set] of piles) {
      const ids = k.split(',');
      for (const q of quads) {
        const h = strokeHeight(q);
        const dy = Math.min(5, (q.h - h - 1) / 2);
        const dx = dy * 0.9;
        const g = q.w > 30 ? 2.5 : 1.2;
        for (const [r, c, n] of runs(set, q))
          for (let i = ids.length - 1; i >= 0; i--) {
            const d = strokePath(
              n * q.w - 2 * g - dx * (ids.length - 1),
              h,
              r * 7 + c + n * 31 + q.month,
              { x: q.x + c * q.w + g + dx * i, y: rowY(q, r) + 1 + dy * i },
            );
            const edge = strokeEdge(h);
            // a thin line of the page keeps it apart from the one behind
            if (i < ids.length - 1) strokes.push({ d, color: look.bg, edge: edge + dy * 0.6 });
            // the one on top has the colours of its parts, and its own in the turned corner
            const top = ids[0]!;
            const parts = i
              ? []
              : partsOf(model, top, firstOf(q.month) - dow(firstOf(q.month)) + r * 7 + c, n, days);
            if (parts.some((p) => p.id !== top))
              strokes.push(
                ...partStroke(
                  n * q.w - 2 * g - dx * (ids.length - 1),
                  h,
                  r * 7 + c + n * 31 + q.month,
                  { x: q.x + c * q.w + g, y: rowY(q, r) + 1 },
                  parts.map((p) => ({
                    x: Math.max(0, p.from * q.w - g),
                    color: strokeColor(model.pen(p.id).color),
                  })),
                  h >= 12 && parts[0]!.id !== top ? model.pen(top).color : null,
                ),
              );
            else strokes.push({ d, color: strokeColor(model.pen(ids[i]!).color), edge });
          }
      }
    }
    return {
      strokes,
      thin,
      lit,
      little,
      ...veilOf(model, quads, (d) => sheet.get(d) ?? []),
    };
  }
  if (sel) {
    const mine = days(sel);
    const taken = new Set(mine);
    const rest = (id: string) => {
      const m = new Set<number>();
      for (const d of days(id))
        if (!taken.has(d)) {
          m.add(d);
          taken.add(d);
        }
      return m;
    };
    for (const id of model.brothers(sel))
      if (id !== sel) big(rest(id), dim(model.pen(id).color, 0.32));
    const up = model.parent(sel);
    if (model.root && sel === model.root) {
      for (const id of model.roots())
        if (!model.line(sel).includes(id)) big(rest(id), dim(model.pen(id).color, 0.32));
    } else if (up) big(rest(up), dim(model.pen(up).color, 0.22));
    if (hours) return { strokes, thin, lit, little: NOBODY, mine };
    penDays(sel, mine);
    for (const d of mine) lit.add(d);
    if (sheets)
      return {
        strokes,
        thin,
        lit,
        little: NOBODY,
        ...veilOf(model, quads, (d) => (mine.has(d) ? [sel] : [])),
      };
  } else {
    const below: [string, Set<number>][] = [];
    for (const id of model.inOrder(model.roots())) {
      const m = new Set<number>();
      const shared = new Set<number>();
      for (const d of days(id)) (lit.has(d) ? shared : m).add(d);
      for (const d of m) lit.add(d);
      big(m, strokeColor(model.pen(id).color));
      if (shared.size) below.push([word(id), shared]);
    }
    lines(below);
  }
  return { strokes, thin, lit, little: NOBODY };
}

/* ---------------- the pens at the bottom ---------------- */

export type Tool = 'pen' | 'eraser' | 'date' | 'rest' | null;
export interface PenSpot {
  /** a project, or '*all' '*eraser' '*date' '*rest' '*me' */
  key: string;
  kind: 'pen' | 'eraser' | 'date' | 'rest' | 'me';
  x: number;
  y: number;
  /** how wide (a pen is drawn 52 wide) */
  w: number;
  /** how big its name is */
  font: number;
  /** the pen of who is above: it takes one back */
  back: boolean;
}
export interface Tray {
  pens: PenSpot[];
  tools: PenSpot[];
  /** how wide the part with the projects is, and its content */
  seen: number;
  full: number;
  /** where the pen taken starts and ends (with its parts): it has to be in sight */
  from: number;
  to: number;
}

export function layPens(
  model: CalModel,
  sel: string | null,
  tool: Tool,
  W: number,
  /** a low screen: the pens come out less, the small ones a little more, so that the name can be read */
  low: number,
  /** the pen put back last: the others stay around it, and nothing is taken (inFila() on the website) */
  shelf: string | null = null,
): Tray {
  const here = shelf ?? sel;
  const right = W - 10 - 133;
  const pens: PenSpot[] = [];
  let x = 10;
  let from = 0;
  let to = 0;
  const drop = (y: number) => y - Math.round((y * low) / 96);
  const put = (key: string, y: number, w: number, font: number, back = false) =>
    pens.push({ key, kind: 'pen', x, y: drop(y), w, font, back });
  if (!here)
    for (const id of model.roots()) {
      put(id, 34, 43, 12.5);
      x += 48;
    }
  else {
    if (here !== model.root) {
      put(model.parent(here) ?? '*all', 72, 26, 10, true);
      x += 30;
    }
    for (const id of model.brothers(here)) {
      if (id !== here) {
        // the brothers stay in their place
        put(id, 48, 33, 11.5);
        x += 36;
        continue;
      }
      const taken = id === sel;
      if (taken && x > 45) x += 3;
      from = x;
      // once put back it is like its brothers
      if (taken) put(id, tool === 'pen' ? 0 : 30, 50, 14);
      else put(id, 48, 33, 11.5);
      x += taken ? 54 : 36;
      const inside = model.children(id);
      for (const c of inside) {
        put(c, 66, 27, 10);
        x += 30;
      }
      if (inside.length) x += 5;
      to = x;
    }
  }
  const seen = right - 8;
  const tools = (
    [
      ['*eraser', 'eraser'],
      ['*date', 'date'],
      ['*rest', 'rest'],
      ['*me', 'me'],
    ] as const
  ).map(([key, kind], i): PenSpot => ({
    key,
    kind,
    x: right + i * 34,
    y: drop(tool === kind ? 14 : 44),
    w: 31,
    font: 11,
    back: false,
  }));
  return { pens, tools, seen, full: Math.max(seen, x + 4), from, to };
}

/** How long the name on a pen can be, in the measures of the drawing (52 wide): from under the cone to the line at the bottom. */
export const nameRoom = (p: PenSpot, low: number) =>
  Math.max(0, Math.round((172 - low - p.y) / (p.w / 52)) - (p.back ? 84 : 54));

/** Where the row of pens has to scroll so that the one taken is seen with its parts. */
export function scrollFor(t: Tray, now: number, sel: string | null): number {
  if (!sel) return 0;
  let s = now;
  if (t.to > s + t.seen) s = t.to - t.seen + 6;
  if (t.from - 34 < s) s = Math.max(0, t.from - 34);
  return s;
}
