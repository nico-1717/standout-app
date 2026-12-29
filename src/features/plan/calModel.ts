import type { CalData, CalEvent } from './calendar';
import { isRest, type Priority } from './engine';
import type { ToDo } from './repeat';
import type { StudyTimes } from './time';

/**
 * The calendar with the highlighters, as the website's calendario.js keeps it in memory. Here the days are numbers (days since 1970),
 * so that a month of drawing makes no dates; the texts YYYY-MM-DD are only for the database. Only counts, no screen.
 */

/* ---------------- the days ---------------- */

export const N = (iso: string) =>
  Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5);
export const I = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
/** 0 = Monday */
export const dow = (n: number) => (n + 3) % 7;
/** A month is a number too: year × 12 + month. */
export const firstOf = (m: number) => Math.round(Date.UTC(Math.floor(m / 12), m % 12, 1) / 864e5);
export const lengthOf = (m: number) => firstOf(m + 1) - firstOf(m);
export const monthOf = (n: number) => {
  const d = new Date(n * 864e5);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/* ---------------- the colours ---------------- */

const rgb = (h: string): [number, number, number] => {
  const x = /^#[0-9a-f]{6}$/i.test(h) ? h : '#8E8E93';
  return [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)) as [number, number, number];
};
const hex = (c: number[]) =>
  `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
export function mix(a: string, b: string, q: number): string {
  const y = rgb(b);
  return hex(rgb(a).map((v, i) => v * q + y[i]! * (1 - q)));
}
export const lum = (h: string) => {
  const c = rgb(h);
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
};
/** The colour of a stroke with white numbers on it: darkened as much as needed. */
export const strokeColor = (c: string) => {
  const l = lum(c);
  return mix(c, '#000000', l > 0.6 ? 0.62 : 0.86);
};
/** The body of a pen; a very light one stays as it is. */
export const penColor = (c: string) => {
  const l = lum(c);
  return l > 0.8 ? c : mix(c, '#000000', l > 0.6 ? 0.62 : 0.86);
};
/** What is written on the body of a pen. */
export const onPen = (c: string) => (lum(penColor(c)) > 0.62 ? '#1C1908' : '#ffffff');
/** The name of a project written in its colour. */
export const wordColor = (c: string, dark: boolean) =>
  dark ? mix(c, '#ffffff', 0.75) : mix(c, '#000000', lum(c) > 0.6 ? 0.5 : 0.8);

/**
 * A sub-project with the same colour of the one above (that is how they are born) would have the same pen: its hue is turned a
 * little, always the same for the same place.
 */
const TURNS = [-24, 26, -48, 50, -72, 74];
export function turnHue(h: string, degrees: number): string {
  const c = rgb(h).map((x) => x / 255);
  const [r, g, b] = c as [number, number, number];
  const M = Math.max(...c);
  const m = Math.min(...c);
  const d = M - m;
  const l = (M + m) / 2;
  if (d < 0.06) return mix(h, '#ffffff', 1 - (0.14 * (1 + TURNS.indexOf(degrees))) / 2);
  const s = d / (1 - Math.abs(2 * l - 1));
  const t = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const H = (t * 60 + degrees + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  return hex(
    [0, 8, 4].map((n) => {
      const k = (n + H / 30) % 12;
      return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    }),
  );
}

/* ---------------- the names ---------------- */

const EMPTY = /^(exam|exams|esame|esami|del|della|di|the|of|per|for)$/;
const wordsOf = (x: string) =>
  x
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !EMPTY.test(w));

/** The projects whose name is said in a text, the nearest first: «Comunicazioni's EXAM» → Comunicazioni (`simili` on the website). */
export function soundsLike(
  text: string,
  projects: Iterable<{ id: string; name: string }>,
): string[] {
  const here = new Set(wordsOf(text));
  return [...projects]
    .map(({ id, name }) => {
      const w = wordsOf(name);
      const said = w.reduce((n, x) => n + (here.has(x) ? x.length : 0), 0);
      return { id, k: w.length ? said / Math.sqrt(w.length) : 0, long: name.length };
    })
    .filter((x) => x.k >= 2)
    .sort((a, b) => b.k - a.k || a.long - b.long)
    .slice(0, 3)
    .map((x) => x.id);
}

/* ---------------- the model ---------------- */

/** What was planned on a day, with how much of it was done, and the time of the projects: in the plan, and out of it. */
/** A line of the window of a day: what was planned for a project and what was done; plan 0 = not planned. */
export interface DayRow {
  id: string;
  plan: number;
  done: number;
}
export interface DayDone {
  /** `over` = done in it beyond the plan */
  asked: { id: string; minutes: number; done: number; over: number }[];
  did: { id: string; minutes: number }[];
  other: { id: string; minutes: number }[];
}
/** A part of the time of a day; null = free. */
export interface TimePart {
  id: string | null;
  minutes: number;
  /** today: how much of it is already done */
  done?: number;
  /** done without having been planned */
  extra?: boolean;
}
export interface DayTime {
  total: number;
  parts: TimePart[];
  /** of a day gone by, how much was planned */
  plan?: number;
}

export interface Pen {
  id: string;
  parent: string | null;
  name: string;
  /** the colour of the pen (turned a little when it is the same of the one above) */
  color: string;
  /** the colour of the project, as everywhere else */
  own: string;
  hours: number;
  done: number;
  short: number;
  should: number | null;
  end: number | null;
  exam: boolean;
  prio: Priority;
  due: number | null;
  target: number | null;
  week: number[] | null;
  until: number | null;
  skip: number | null;
}

const day = (s: string | null) => (s === null ? null : N(s));
const NONE: ReadonlySet<number> = new Set();

/** The ink as it is while a pen is being dragged: the hours not saved yet. */
export type InkDraft = ReadonlyMap<string, number>;

/** A date as it is written on the calendar. */
export interface FlagTitle {
  title: string;
  high: boolean;
  /** it is not of a project yet */
  alone: boolean;
  /** how many dates there are on that day */
  n: number;
}

/** What is studied in some days near each other, by one project. */
export interface NextStep {
  id: string;
  /** the first and the last day to come */
  from: number;
  to: number;
  /** how many days, and how many between them are of rest */
  days: number;
  rests: number;
  /** minutes: what is left, and what was done since it started */
  left: number;
  done: number;
}
/** An important date that comes: an event, or the deadline (or the target) of a project. */
export interface ComingDate {
  day: number;
  title: string;
  high: boolean;
  /** not linked to a project yet */
  alone: boolean;
  project: string | null;
  event: CalEvent | null;
  which: 'due' | 'target' | null;
}

export class CalModel {
  readonly today: number;
  readonly pens = new Map<string, Pen>();
  private readonly kids = new Map<string | null, string[]>();
  private readonly painted = new Map<string, ReadonlySet<number>>();
  /** the rest days: nothing is asked, what was under them is still written and comes back */
  readonly rest: ReadonlySet<number>;
  /** the days when only what repeats rests: its time goes to the others */
  readonly light: ReadonlySet<number>;
  readonly until: number;
  readonly times: StudyTimes;

  constructor(
    readonly data: CalData,
    /** the project the calendar is opened in; null = everybody */
    readonly root: string | null,
  ) {
    this.today = N(data.today);
    this.until = N(data.until);
    this.times = data.settings.times;
    this.rest = new Set(
      Object.keys(data.settings.overrides)
        .filter((d) => isRest(d, data.settings))
        .map(N),
    );
    this.light = new Set(this.times.r.map(N));
    for (const n of data.nodes)
      this.pens.set(n.id, {
        ...n,
        own: n.color,
        end: day(n.end),
        due: day(n.due),
        target: day(n.target),
        until: day(n.until),
        skip: day(n.skip),
      });
    for (const p of this.pens.values()) {
      const l = this.kids.get(p.parent);
      if (l) l.push(p.id);
      else this.kids.set(p.parent, [p.id]);
    }
    // `above` = how many parents in a row had the colour turned already: one does not take theirs
    const turn = (parent: string | null, above = 0) => {
      let i = above;
      for (const id of this.children(parent)) {
        const p = this.pens.get(id)!;
        // the project that is open keeps its own: its name is over the calendar, in that colour. What repeats too: it is a line, and an
        // hour among others, without its parent near it
        const same = !!parent && id !== root && !p.week && p.own === this.pens.get(parent)!.own;
        if (same) p.color = turnHue(p.own, TURNS[i++ % TURNS.length]!);
        turn(id, same ? above + 1 : 0);
      }
    };
    turn(null);
    for (const [id, l] of data.painted)
      if (this.pens.has(id)) this.painted.set(id, new Set([...l].map(N)));
  }

  pen(id: string): Pen {
    return this.pens.get(id)!;
  }
  children(id: string | null): string[] {
    return this.kids.get(id) ?? [];
  }
  roots(): string[] {
    return this.children(null);
  }
  parent(id: string | null): string | null {
    return (id && this.pens.get(id)?.parent) || null;
  }
  /** Itself and the ones at its side; in a project, that project is alone. */
  brothers(id: string): string[] {
    return id === this.root ? [id] : this.children(this.parent(id));
  }
  /** Itself and everything inside. */
  branch(id: string): string[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) out.push(...this.children(out[i]!));
    return out;
  }
  /** Itself and who is above it. */
  line(id: string): string[] {
    const out: string[] = [];
    for (let a: string | null = id; a && out.length < 30; a = this.parent(a)) out.push(a);
    return out;
  }
  /** «Polimi, 3 anno»: where a project is */
  where(id: string): string {
    return this.line(id)
      .slice(1)
      .reverse()
      .map((x) => this.pen(x).name)
      .join(', ');
  }

  highlighted(id: string): ReadonlySet<number> {
    return this.painted.get(id) ?? NONE;
  }
  /** The days when it repeats, from today on, between two days. */
  private repeats(id: string, a: number, b: number, out: Set<number>, rest = this.rest) {
    const p = this.pens.get(id);
    if (!p?.week) return;
    for (let d = Math.max(a, this.today); d <= Math.min(b, p.until ?? b); d++)
      if (p.week[dow(d)]! > 0 && d !== p.skip && !rest.has(d) && !this.light.has(d)) out.add(d);
  }
  repeatsOn(id: string, d: number): boolean {
    const s = new Set<number>();
    this.repeats(id, d, d, s);
    return s.size > 0;
  }
  /** Who repeats, of a project and what is inside it (or of all of them). */
  repeating(id: string | null): Pen[] {
    const mine = id ? new Set(this.branch(id)) : null;
    return [...this.pens.values()].filter((p) => p.week && (!mine || mine.has(p.id)));
  }
  doneBy(id: string, d: number): number {
    const day = this.data.done.get(I(d));
    return day ? this.branch(id).reduce((n, x) => n + (day.get(x) ?? 0), 0) : 0;
  }
  /**
   * How much of what repeats was done on a day (0-1), or null = that day it is not there. Since when it repeats is not written: a day
   * gone by without it is shown only if it was done in the seven before.
   */
  partDone(p: Pen, d: number, light = this.light): number | null {
    const m = p.week?.[dow(d)] ?? 0;
    if (!m || this.rest.has(d) || d === p.skip || (p.until !== null && d > p.until)) return null;
    // it was not asked: if it is there, it is all done
    if (light.has(d)) return d <= this.today && this.doneBy(p.id, d) ? 1 : null;
    if (d > this.today) return 0;
    const n = this.doneBy(p.id, d);
    if (n >= m * 0.9) return 1;
    if (n || d === this.today) return n / m;
    for (let x = d - 1; x >= d - 7; x--) if (this.doneBy(p.id, x)) return 0;
    return null;
  }
  /** The days of a project that are coloured: the highlighted ones only (when it repeats there is a small line). `draft` = the days of the
   * stroke being made. */
  days(
    id: string,
    a: number,
    b: number,
    draft?: { days: ReadonlySet<number>; add: boolean },
    rest = this.rest,
  ) {
    const out = new Set<number>();
    for (const d of this.highlighted(id))
      if (d >= a && d <= b && !(draft && !draft.add && draft.days.has(d))) out.add(d);
    if (draft?.add) for (const d of draft.days) if (d >= a && d <= b) out.add(d);
    for (const d of rest) out.delete(d);
    return out;
  }

  /* ---------------- the time ---------------- */

  /** The seven minutes of before, when nothing was chosen: working days, week-ends, a day of rest. */
  usual(): number[] {
    const s = this.data.settings;
    const l = [0, 1, 2, 3, 4, 5, 6].map((i) => (i < 5 ? s.weekdayEff : s.weekendEff));
    if (s.restDow) l[s.restDow - 1] = 0;
    return l;
  }
  /** The seven minutes that count on a day; `without` = as if the week (or the month) had not been changed. */
  weekAt(d: number, times = this.times, without?: 'w' | 'm'): number[] {
    const w = times.w[I(d - dow(d))];
    if (!without && w) return w;
    const m = times.m[I(d).slice(0, 7)];
    if (without !== 'm' && m) return m;
    return times.a ?? this.usual();
  }
  /** The free minutes of a day. */
  freeOn(d: number): number {
    const x = this.data.settings.overrides[I(d)];
    if (x !== undefined) return x;
    return Math.max(0, this.weekAt(d)[dow(d)]! - this.busyOn(d));
  }
  /** What a day would have with the usual week, if it had not been changed by hand. */
  usualOn(d: number): number {
    return Math.max(0, this.weekAt(d, this.times, 'w')[dow(d)]! - this.busyOn(d));
  }
  /** The free minutes between two days, from today on; of today, what is left. */
  freeBetween(a: number, b: number): number {
    let n = 0;
    for (let d = Math.max(a, this.today); d <= b; d++)
      n += d === this.today ? Math.max(0, this.freeOn(d) - this.doneOn(d)) : this.freeOn(d);
    return n;
  }
  busyOn(d: number): number {
    return this.data.busy.get(I(d)) ?? 0;
  }
  doneOn(d: number): number {
    let n = 0;
    for (const m of this.data.done.get(I(d))?.values() ?? []) n += m;
    return n;
  }
  /** All the time there is, from today up to where the ink is looked at. */
  allTime(): number {
    return this.freeBetween(this.today + 1, this.until) + this.todayLeft();
  }
  /** What repeats today and is not done yet. */
  private repeatsToday(): number {
    const d = this.today;
    let n = 0;
    for (const p of this.pens.values())
      if (p.week) n += Math.max(0, this.minutesOn(p.id, d) - this.doneBy(p.id, d));
    return n;
  }
  /** The time left today. Having done more than planned does not make the day too short for what repeats. (oggiResta() on the website) */
  private todayLeft(): number {
    const free = this.freeOn(this.today);
    return Math.max(0, free - this.doneOn(this.today), Math.min(free, this.repeatsToday()));
  }

  /* ---------------- the ink ---------------- */

  hours(id: string, draft?: InkDraft): number {
    return draft?.get(id) ?? this.pen(id).hours;
  }
  /** What is left to a project: its own, or the sum of its parts if they have more. */
  left(id: string, draft?: InkDraft): number {
    const h = this.hours(id, draft);
    // hours given now start from now: what was done before does not count
    const done = this.pen(id).hours ? this.pen(id).done : 0;
    return Math.max(h ? Math.max(0, h - done) : 0, this.leftInside(id, draft));
  }
  leftInside(id: string | null, draft?: InkDraft): number {
    return this.children(id).reduce((n, k) => n + this.left(k, draft), 0);
  }
  used(draft?: InkDraft): number {
    return this.leftInside(null, draft);
  }
  /** What repeats and has no hours of its own (nor above it), up to where the ink is looked at. */
  repeated(draft?: InkDraft): number {
    let n = 0;
    for (const p of this.pens.values()) {
      if (!p.week || this.line(p.id).some((a) => this.hours(a, draft))) continue;
      n += this.repeatsLeft(p);
    }
    return n;
  }
  /** What repeats of a project up to where the ink is looked at, with the days changed by hand; of today, what is left. */
  private repeatsLeft(p: Pen): number {
    let n = 0;
    if (p.week)
      for (let d = this.today; d <= Math.min(this.until, p.until ?? this.until); d++)
        if (d !== p.skip && !this.rest.has(d) && !this.light.has(d))
          n += Math.max(
            0,
            (p.hours ? p.week[dow(d)]! : this.minutesOn(p.id, d)) -
              (d === this.today ? this.doneBy(p.id, d) : 0),
          );
    return n;
  }
  /** What repeats inside a project, up to that day; `free` = as if no hours had been given by hand. */
  repeatedIn(id: string, draft?: InkDraft, free = false): number {
    if (!free && this.hours(id, draft)) return 0;
    return this.children(id).reduce(
      (a, k) => a + this.repeatedIn(k, draft, free),
      this.repeatsLeft(this.pen(id)),
    );
  }
  /** The ink seen in a pen: its hours and what repeats in it. It never goes under what repeats. */
  inPen(id: string, draft?: InkDraft): number {
    return this.left(id, draft) + this.repeatedIn(id, draft) + this.fromDays(id);
  }
  /** What was done on a day in a project, without what repeats in it. */
  doneOwn(id: string, d: number): number {
    const day = this.data.done.get(I(d));
    return day
      ? this.branch(id).reduce((n, x) => n + (this.pen(x).week ? 0 : (day.get(x) ?? 0)), 0)
      : 0;
  }
  /**
   * The highlighted days fill a pen: its part of the time of each one, up to where the ink is looked at; of today, what is left.
   * (daGiorni() on the website)
   */
  private readonly parts = new Map<string, number>();
  fromDays(id: string): number {
    const known = this.parts.get(id);
    if (known !== undefined) return known;
    let n = 0;
    for (const d of this.daysToCome(id))
      if (d <= this.until) n += d === this.today ? this.partToday(id) : this.partOn(id, d, id);
    this.parts.set(id, n);
    return n;
  }
  /**
   * What is left today of the part of a project: if another one did more than its own, there is less for it; inside
   * a project the same, with what is left to that project. (parteOggi() on the website)
   */
  private partToday(id: string): number {
    const d = this.today;
    const left = (x: string) =>
      this.sharesOn(x, d) ? Math.max(0, this.partOn(x, d, x) - this.doneOwn(x, d)) : 0;
    const mine = left(id);
    const up = this.parent(id);
    // hours by hand over it: its time is not a part of the days
    if (!mine || (up && !this.sharesOn(up, d))) return mine;
    const all = this.children(up).reduce((n, x) => n + left(x), 0);
    const room = up ? this.partToday(up) : Math.max(0, this.todayLeft() - this.repeatsToday());
    return mine * Math.min(1, room / all);
  }
  /** What the parts of a project (or all the main ones) take with their days. */
  daysInside(id: string | null): number {
    return this.children(id).reduce((n, k) => n + this.fromDays(k), 0);
  }
  /** What is still to be given inside a project; under zero = too much was given. */
  toGive(id: string, draft?: InkDraft): number {
    const kids = this.children(id);
    const again = (l: string[]) => l.reduce((n, k) => n + this.repeatedIn(k, draft), 0);
    const itself = this.pen(id).week && !this.hours(id, draft) ? again([id]) - again(kids) : 0;
    return (
      this.inPen(id, draft) -
      this.leftInside(id, draft) -
      again(kids) -
      itself -
      this.daysInside(id)
    );
  }
  /** All that takes time: the hours given, what repeats, the highlighted days. */
  taken(draft?: InkDraft): number {
    return this.used(draft) + this.repeated(draft) + this.daysInside(null);
  }
  fill(id: string, minutes: number, draft?: InkDraft): Map<string, number> {
    return this.pour(id, minutes <= this.repeatedIn(id, undefined, true) ? 0 : minutes, draft);
  }
  /** What goes to a project on a day (with what is inside it), without what repeats: the plan, or what was done if it is more. */
  minutesFor(id: string, d: number): number {
    const plan = this.data.plan.get(I(d));
    const done = this.data.done.get(I(d));
    let a = 0;
    let b = 0;
    for (const x of this.branch(id)) {
      const p = this.pen(x);
      if (p.week && !p.hours) continue;
      a += plan?.get(x) ?? 0;
      b += done?.get(x) ?? 0;
    }
    return d > this.today ? a : Math.max(a, b);
  }
  /**
   * If on that day a project takes a part of the free time: it, or something inside it, is highlighted and has no ink. `me` = the one
   * being looked at, also when its stroke is not saved yet. (vuoleParte() on the website)
   */
  private wantsPart(id: string, d: number, me: string): boolean {
    const p = this.pen(id);
    if (p.hours > p.done || (p.end !== null && d >= p.end)) return false;
    const lit = (x: string) => x === me || this.highlighted(x).has(d);
    const inside = this.children(id).filter((k) => this.branch(k).some(lit));
    return inside.length ? inside.some((k) => this.wantsPart(k, d, me)) : lit(id);
  }
  /** The time of a day that the parts of a project (or all the main ones) share. (pozzo() on the website) */
  poolOn(up: string | null, d: number, me: string): number {
    if (up) return this.partOn(up, d, me) + this.minutesOn(up, d);
    let all = this.freeOn(d);
    for (const x of this.pens.keys()) all -= this.minutesOn(x, d);
    // of today, what is still there after what was done, and what they have done already
    if (d === this.today)
      return (
        Math.max(0, this.todayLeft() - this.repeatsToday()) +
        this.roots()
          .filter((x) => this.wantsPart(x, d, me))
          .reduce((n, x) => n + this.doneOwn(x, d), 0)
      );
    return Math.max(0, all);
  }
  /** Its part of the time that is shared on a day. */
  sharedOn(id: string, d: number): number {
    return this.partOn(id, d, id);
  }
  /** Its time on that day is a part of the one of the project above it (or of the free time), not hours of its own. */
  sharesOn(id: string, d: number): boolean {
    return this.highlighted(id).has(d) && this.wantsPart(id, d, id);
  }
  /**
   * So many minutes on a day to who shares it: first what nobody has, then the others' in proportion. Gives back how the days are shared;
   * null = there is not so much time on that day. (quotePer() on the website)
   */
  sharesFor(id: string, d: number, minutes: number): StudyTimes['s'] | null {
    const up = this.parent(id);
    const pool = this.poolOn(up, d, id);
    const fixed = this.branch(id).reduce((n, x) => n + this.minutesOn(x, d), 0);
    const m = Math.max(0, minutes - fixed);
    if (m > pool + 0.5) return null;
    const here = this.children(up).filter((k) => this.wantsPart(k, d, id));
    const now = new Map(here.map((k) => [k, this.partOn(k, d, id)]));
    const others = here.filter((k) => k !== id);
    const theirs = others.reduce((n, k) => n + now.get(k)!, 0);
    const less = theirs > pool - m ? (pool - m) / theirs : 1;
    const day = I(d);
    const out: StudyTimes['s'] = {};
    for (const [k, per] of Object.entries(this.times.s)) {
      const keep = Object.entries(per).filter(
        ([x]) => x !== day || this.pens.get(k)?.parent !== up,
      );
      if (keep.length) out[k] = Object.fromEntries(keep);
    }
    for (const k of here) {
      const v = k === id ? m : now.get(k)! * less;
      out[k] = { ...out[k], [day]: Math.max(1, Math.round((v / Math.max(1, pool)) * 1000)) };
    }
    return out;
  }
  private partOn(id: string, d: number, me: string): number {
    if (!this.wantsPart(id, d, me)) return 0;
    const up = this.parent(id);
    const all = this.poolOn(up, d, me);
    // shared as it was chosen, if it was chosen for the ones that are there now; or else in equal parts
    const day = I(d);
    const share = (k: string) => this.times.s[k]?.[day] ?? 0;
    const here = this.children(up).filter((k) => this.wantsPart(k, d, me));
    const chosen = this.children(up).filter(share);
    if (!chosen.length || chosen.length !== here.length || !here.every(share))
      return all / here.length;
    return (
      (all * share(id)) /
      Math.max(
        1000,
        chosen.reduce((n, k) => n + share(k), 0),
      )
    );
  }
  /**
   * The hours of a highlighted day: what the plan gives. The projects without ink share in equal parts the time that day leaves free from
   * what repeats and what is planned: first the main ones, then inside each one its parts. (oreIl() on the website)
   */
  hoursOn(id: string, d: number): number {
    const m = this.minutesFor(id, d);
    if (d < this.today || !this.wantsPart(id, d, id)) return m;
    const mine = this.branch(id).reduce((n, x) => n + this.minutesOn(x, d), 0);
    return Math.max(m, this.partOn(id, d, id) + mine);
  }
  /**
   * Who takes the time of a day, from today on: the projects highlighted (the parts furthest inside, not who is above them) and what
   * repeats. (partiDelGiorno() on the website)
   */
  dayParts(
    d: number,
    days: (id: string) => ReadonlySet<number> = (id) => this.highlighted(id),
  ): { id: string; minutes: number }[] {
    if (this.rest.has(d)) return [];
    const seen = new Set<string>();
    const parts: { id: string; minutes: number }[] = [];
    for (const root of this.roots())
      if (days(root).has(d))
        for (const id of this.lowestOn(root, d, days)) {
          for (const x of this.branch(id)) seen.add(x);
          for (const x of this.line(id)) if (!this.pen(x).week) seen.add(x);
          parts.push({ id, minutes: this.hoursOn(id, d) });
        }
    for (const id of this.pens.keys()) {
      const minutes = seen.has(id) ? 0 : this.minutesOn(id, d);
      if (minutes >= 1) parts.push({ id, minutes });
    }
    return parts;
  }
  /**
   * All the time of a day and who takes it; what is missing is free (id null). The biggest first. Of a day gone by, what was done, and
   * how much was planned. (tempoDi() on the website)
   */
  dayTime(d: number, days: (id: string) => ReadonlySet<number>): DayTime {
    const bigFirst = (l: TimePart[]) => l.sort((a, b) => b.minutes - a.minutes);
    if (d < this.today) {
      const { asked, did, other } = this.dayDone(d);
      const plan = asked.reduce((n, p) => n + p.minutes, 0);
      const parts: TimePart[] = [...did, ...other.map((p) => ({ ...p, extra: plan > 0 }))];
      const mine = did.reduce((n, p) => n + p.minutes, 0);
      const more = other.reduce((n, p) => n + p.minutes, 0);
      return { total: Math.max(plan, mine) + more, parts: bigFirst(parts), plan };
    }
    if (this.rest.has(d)) return { total: 0, parts: [] };
    const now = d === this.today;
    const total = Math.max(this.freeOn(d), now ? this.doneOn(d) : 0);
    let parts: TimePart[] = this.dayParts(d, days).filter((p) => p.minutes >= 1);
    const taken = parts.reduce((n, p) => n + p.minutes, 0);
    if (taken > total) parts = parts.map((p) => ({ ...p, minutes: (p.minutes * total) / taken }));
    let left = Math.max(0, total - taken);
    if (now) {
      const { asked, other } = this.match(parts as { id: string; minutes: number }[], d);
      parts = asked;
      // what was not planned takes the time that is still free
      for (const p of other) {
        const minutes = Math.min(left, p.minutes);
        if (minutes >= 1) parts.push({ id: p.id, minutes, extra: true });
        left -= minutes;
      }
    }
    if (left >= 1) parts.push({ id: null, minutes: left });
    return { total, parts: bigFirst(parts) };
  }

  /* ---------------- what was done of the plan ---------------- */

  /**
   * What was asked on a day and what was done: the time in a project goes to the plan of that project, or of the nearest one above it,
   * or of what is inside it (not of what repeats there, that wants its own time). What is of nobody was not planned. (combina() on the website)
   */
  private match(plan: { id: string; minutes: number }[], d: number): DayDone {
    const asked = plan.map((p) => ({ ...p, done: 0, over: 0 }));
    const did: { id: string; minutes: number }[] = [];
    const other: { id: string; minutes: number }[] = [];
    const place = new Map(asked.map((p) => [p.id, p]));
    const done = [...(this.data.done.get(I(d)) ?? [])].filter(([id]) => this.pens.has(id));
    // the ones inside first: who is above fills what they left
    done.sort((a, b) => this.line(b[0]).length - this.line(a[0]).length);
    for (const [id, minutes] of done) {
      const above = [...this.line(id)].reverse().find((x) => place.has(x));
      const inside = above
        ? []
        : asked.filter((p) => !this.pen(p.id).week && this.line(p.id).includes(id));
      if (!above && !inside.length) {
        other.push({ id, minutes });
        continue;
      }
      did.push({ id, minutes });
      let left = minutes;
      const into = above ? [place.get(above)!] : inside;
      for (const p of into) {
        const n = Math.min(left, p.minutes - p.done);
        p.done += n;
        left -= n;
      }
      into[into.length - 1]!.over += left;
    }
    return { asked, did, other };
  }
  private readonly dones = new Map<number, DayDone>();
  /** What was planned on a day gone by, or today, and what was done of it. */
  dayDone(d: number): DayDone {
    let x = this.dones.get(d);
    if (!x) {
      const plan =
        d < this.today
          ? [...(this.data.plan.get(I(d)) ?? [])]
              .filter(([id]) => this.pens.has(id) && !this.rest.has(d))
              .map(([id, minutes]) => ({ id, minutes }))
          : this.dayParts(d);
      this.dones.set(d, (x = this.match(plan, d)));
    }
    return x;
  }
  /**
   * The lines of a day gone by, or of today: the projects of the plan with all that was done in them, then what was not
   * planned. Of today the plan is the one in the agenda, that can still be changed. (righeFatte() on the website)
   */
  dayRows(d: number): DayRow[] {
    const { asked, other } = this.dayDone(d);
    const done = new Map(asked.map((p) => [p.id, Math.round(p.done + p.over)]));
    const planned = (d === this.today ? this.agenda(d) : asked).map(({ id, minutes }) => ({
      id,
      plan: Math.round(minutes),
      done: done.get(id) ?? 0,
    }));
    if (d < this.today) planned.sort((a, b) => Math.max(b.plan, b.done) - Math.max(a.plan, a.done));
    const extra = other
      .map((p) => ({ id: p.id, plan: 0, done: Math.round(p.minutes) }))
      .filter((p) => p.done >= 1 && !planned.some((x) => x.id === p.id))
      .sort((a, b) => b.done - a.done);
    return [...planned, ...extra];
  }
  /**
   * How much of the plan of some projects was done on a day (0-1), without what repeats, that has its own line. If nothing was planned,
   * it is enough to have worked on them. (quantoFatto() on the website)
   */
  partOfPlan(ids: string[], d: number): number {
    const mine = new Set(ids.flatMap((id) => this.branch(id)));
    let all = 0;
    let done = 0;
    for (const p of this.dayDone(d).asked)
      if (mine.has(p.id) && !this.pen(p.id).week) {
        all += p.minutes;
        done += p.done;
      }
    const q = all >= 1 ? done / all : ids.some((id) => this.doneOwn(id, d) >= 10) ? 1 : 0;
    return q > 0.97 ? 1 : q < 0.03 ? 0 : q;
  }
  /** The time of a project on a day, to be shared among its parts. */
  timeOn(id: string, d: number): number {
    return this.partOn(id, d, id) + this.minutesOn(id, d);
  }
  /** The lowest parts of a project highlighted on a day, or itself if there is none. */
  lowestOn(id: string, d: number, days: (id: string) => ReadonlySet<number>): string[] {
    const l = this.children(id).filter((k) => days(k).has(d));
    return l.length ? l.flatMap((k) => this.lowestOn(k, d, days)) : [id];
  }
  /**
   * What comes next, in order: the parts highlighted from today on. A step is the days near each other of a part; after more than a week
   * without it another one starts. (passi() on the website)
   */
  nextSteps(): NextStep[] {
    const known = new Map<string, ReadonlySet<number>>();
    const days = (id: string) => {
      let s = known.get(id);
      if (!s)
        known.set(id, (s = new Set([...this.highlighted(id)].filter((d) => !this.rest.has(d)))));
      return s;
    };
    const mine = new Map<string, number[]>();
    for (const id of this.root ? [this.root] : this.roots())
      for (const d of days(id))
        for (const x of this.lowestOn(id, d, days)) mine.set(x, [...(mine.get(x) ?? []), d]);
    const out: NextStep[] = [];
    for (const [id, list] of mine) {
      list.sort((a, b) => a - b);
      const groups: number[][] = [];
      for (const d of list) {
        const g = groups.at(-1);
        if (g && d - g.at(-1)! <= 7) g.push(d);
        else groups.push([d]);
      }
      for (const g of groups) {
        const next = g.filter((d) => d >= this.today);
        if (!next.length) continue;
        const from = next[0]!;
        const to = next.at(-1)!;
        let done = 0;
        for (let d = g[0]!; d <= this.today; d++) done += this.doneBy(id, d);
        let left = 0;
        for (const d of next)
          left += Math.max(0, this.hoursOn(id, d) - (d === this.today ? this.doneBy(id, d) : 0));
        let rests = 0;
        for (let d = from; d <= to; d++) if (this.rest.has(d)) rests++;
        out.push({ id, from, to, days: next.length, rests, left, done });
      }
    }
    return out.sort((a, b) => a.from - b.from);
  }
  /** The important dates from today on. (dateInArrivo() on the website) */
  comingDates(most = 8): ComingDate[] {
    return this.datesIn(this.today, Infinity).slice(0, most);
  }
  /** The important dates between two days; one that has already started is on the first of them. (dateFra() on the website) */
  datesIn(from: number, to: number): ComingDate[] {
    const mine = this.root ? new Set(this.branch(this.root)) : null;
    const out: ComingDate[] = [];
    for (const e of this.data.events) {
      const project = e.project && this.pens.has(e.project) ? e.project : null;
      if ((mine && !(project && mine.has(project))) || N(e.to) < from || N(e.from) > to) continue;
      out.push({
        day: Math.max(N(e.from), from),
        title: e.title,
        high: e.high,
        alone: !project && N(e.to) >= this.today,
        project,
        event: e,
        which: null,
      });
    }
    for (const p of this.pens.values())
      if (!mine || mine.has(p.id))
        for (const which of ['due', 'target'] as const) {
          const day = p[which];
          if (day !== null && day >= from && day <= to)
            out.push({
              day,
              title: p.name,
              high: which === 'due',
              alone: false,
              project: p.id,
              event: null,
              which,
            });
        }
    return out.sort((a, b) => a.day - b.day);
  }
  /** How much of some steps is for a project (with who is inside and above it) before a day. */
  plannedBefore(id: string, day: number, steps: NextStep[]): number {
    const near = new Set([...this.branch(id), ...this.line(id)]);
    let n = 0;
    for (const s of steps)
      if (near.has(s.id))
        for (const d of this.highlighted(s.id))
          if (d >= s.from && d <= s.to && d < day && !this.rest.has(d)) n += this.hoursOn(s.id, d);
    return n;
  }
  /** Who has ink and not a day to use it on; not who is inside another of them. */
  withoutDays(): Pen[] {
    const all = this.root ? this.branch(this.root) : [...this.pens.keys()];
    const lost = new Set(
      all.filter((id) => {
        const p = this.pen(id);
        return p.hours > p.done && !this.branch(id).some((x) => this.daysToCome(x).length);
      }),
    );
    return [...lost]
      .filter((id) => !this.line(id).some((a) => a !== id && lost.has(a)))
      .map((id) => this.pen(id));
  }
  /** The highlighted days still to come, the ones that are counted over the pens. */
  daysToCome(id: string): number[] {
    const { end } = this.pen(id);
    return [...this.highlighted(id)].filter(
      (d) => d >= this.today && !this.rest.has(d) && (end === null || d < end),
    );
  }
  /** Who takes the ink of what repeats, and how much, up to where the ink is looked at. */
  repeatShares(): { pen: Pen; minutes: number }[] {
    return [...this.pens.values()]
      .map((pen) => ({
        pen,
        minutes:
          this.repeatedIn(pen.id, undefined, true) -
          this.children(pen.id).reduce((n, k) => n + this.repeatedIn(k, undefined, true), 0),
      }))
      .filter((x) => x.minutes > 0);
  }
  /** What is left of the time; under zero = too many hours. */
  spare(draft?: InkDraft): number {
    return this.allTime() - this.taken(draft);
  }
  /**
   * New hours left to a project. If they go under those given to its parts, the parts shrink in proportion. Gives back the hours of
   * everybody that changes.
   */
  pour(id: string, minutes: number, draft: InkDraft = new Map()): Map<string, number> {
    const out = new Map(draft);
    const set = (x: string, m: number) => {
      const p = this.pen(x);
      const inside = this.leftInside(x, out);
      out.set(x, m > 0 ? (p.hours ? p.done : 0) + m : 0);
      if (inside > m)
        for (const k of this.children(x)) {
          const l = this.left(k, out);
          if (l) set(k, Math.floor((l * m) / inside));
        }
    };
    set(id, minutes);
    return out;
  }

  /* ---------------- the plan ---------------- */

  /** The minutes of a project on a day, from its block or from what repeats. */
  minutesOn(id: string, d: number): number {
    const b = this.data.plan.get(I(d))?.get(id);
    if (b) return b;
    return this.repeatsOn(id, d) ? this.pen(id).week![dow(d)]! : 0;
  }
  /** What there is on a day: what was studied if it is gone, who takes its time if it has to come. The most first. */
  agenda(d: number): { id: string; minutes: number }[] {
    const l =
      d < this.today
        ? [...(this.data.done.get(I(d)) ?? [])]
            .filter(([id]) => this.pens.has(id))
            .map(([id, minutes]) => ({ id, minutes }))
        : this.dayParts(d);
    return l
      .map(({ id, minutes }) => ({
        id,
        // a part of a day is said to the five minutes
        minutes:
          d >= this.today && this.sharesOn(id, d)
            ? Math.round(minutes / 5) * 5
            : Math.round(minutes),
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }
  todo(): (ToDo & { pen: Pen })[] {
    return this.data.todo.flatMap((x) => {
      const pen = this.pens.get(x.project);
      return pen ? [{ ...x, pen }] : [];
    });
  }

  /** The flags: 2 = a deadline or a very important date (red), 1 = a target or an important one (yellow). */
  flags(id: string | null): Map<number, 1 | 2> {
    const out = new Map<number, 1 | 2>();
    const mine = id ? new Set(this.branch(id)) : null;
    const put = (d: number, f: 1 | 2) => out.set(d, Math.max(out.get(d) ?? 0, f) as 1 | 2);
    for (const p of this.pens.values()) {
      if (mine && !mine.has(p.id)) continue;
      if (p.due !== null) put(p.due, 2);
      if (p.target !== null) put(p.target, 1);
    }
    for (const e of this.data.events) {
      if (mine && !(e.project && mine.has(e.project))) continue;
      const from = N(e.from);
      for (let d = from; d <= N(e.to) && d < from + 60; d++) put(d, e.high ? 2 : 1);
    }
    return out;
  }
  /** What is written on the flag of a day: its most important date (one without a project comes first), and how many
   * there are. A long one is only on its first day. */
  titles(id: string | null): Map<number, FlagTitle> {
    const out = new Map<number, FlagTitle>();
    const mine = id ? new Set(this.branch(id)) : null;
    const put = (d: number, title: string, high: boolean, alone = false) => {
      const x = out.get(d);
      const stays = x && (x.high === high ? x.alone || !alone : x.high);
      out.set(d, { ...(stays ? x : { title, high, alone }), n: (x?.n ?? 0) + 1 });
    };
    for (const e of this.data.events) {
      const of = e.project && this.pens.has(e.project) ? e.project : null;
      if (mine && !(of && mine.has(of))) continue;
      put(N(e.from), e.title, e.high, !of && N(e.to) >= this.today);
    }
    for (const p of this.pens.values()) {
      if (mine && !mine.has(p.id)) continue;
      if (p.due !== null) put(p.due, p.name, true);
      if (p.target !== null) put(p.target, p.name, false);
    }
    return out;
  }
  /** The days from today on with a date that is not of a project yet: its flag is empty. */
  alone(): ReadonlySet<number> {
    const out = new Set<number>();
    for (const e of this.data.events) {
      if (e.project && this.pens.has(e.project)) continue;
      const from = N(e.from);
      for (let d = Math.max(from, this.today); d <= N(e.to) && d < from + 60; d++) out.add(d);
    }
    return out;
  }
  /** What is left of a project before a day, and how much it makes a day (rest days apart; 0 = no days). Null = nothing is left. */
  dailyFor(id: string, d: number): { all: number; day: number } | null {
    const all = this.left(id);
    if (!all) return null;
    let n = 0;
    for (let x = this.today; x < d && n < 3000; x++) if (!this.rest.has(x)) n++;
    return { all, day: n ? Math.max(5, Math.round(all / n / 5) * 5) : 0 };
  }
  eventsOn(d: number): CalEvent[] {
    const x = I(d);
    return this.data.events.filter((e) => e.from <= x && e.to >= x);
  }

  /** Who is seen big first when no pen is taken: who has hours or days, the musts, who has more hours, who only repeats last. */
  inOrder(ids: string[]): string[] {
    const key = new Map(
      ids.map((id, i) => {
        const l = this.left(id);
        return [
          id,
          [l || this.highlighted(id).size ? 0 : 1, this.pen(id).prio === 'must' ? 0 : 1, -l, i],
        ];
      }),
    );
    return [...ids].sort((a, b) => {
      const x = key.get(a)!;
      const y = key.get(b)!;
      const i = x.findIndex((v, k) => v !== y[k]);
      return i < 0 ? 0 : x[i]! - y[i]!;
    });
  }

  /** The hours fit, but one has too few days: who. */
  tooFewDays(): Pen | null {
    if (this.spare() < 0) return null;
    return (
      this.roots()
        .map((id) => this.pen(id))
        .filter(
          (p) =>
            p.short >= 30 &&
            this.branch(p.id).some((x) =>
              [...this.highlighted(x)].some((d) => d >= this.today && !this.rest.has(d)),
            ),
        )
        .sort((a, b) => b.short - a.short)[0] ?? null
    );
  }

  /**
   * Who changes with some days: highlighting a sub-project highlights who is above it, clearing a project clears who is inside.
   * `id` null = everybody (only to clear). Days that would not change are left out.
   */
  marks(id: string | null, days: Iterable<number>, add: boolean) {
    const ids = add ? (id ? this.line(id) : []) : id ? this.branch(id) : [...this.pens.keys()];
    const list = [...days];
    return ids.flatMap((x) => {
      const has = this.highlighted(x);
      const l = list.filter((d) => has.has(d) !== add).map(I);
      return l.length ? [{ id: x, add: add ? l : [], remove: add ? [] : l }] : [];
    });
  }
}

/* ---------------- how it is written ---------------- */

/** 95 → «1h 35m» */
export function hm(m: number): string {
  const x = Math.max(0, Math.round(m));
  const h = Math.floor(x / 60);
  const r = x % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
/** «2h», «2h30», «45m»: it has to stay inside a day */
export const shortHours = (m: number) =>
  m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;

/** Round hours for the ink: 9h; under an hour the minutes */
export const hoursText = (m: number) =>
  m <= 0 ? '0h' : m < 60 ? `${Math.round(m)}m` : `${Math.round(m / 60)}h`;

/** The steps of the minutes of a day: 5 up to an hour, then a quarter, then half an hour. */
const SCALE = [
  ...Array.from({ length: 13 }, (_, i) => i * 5),
  ...Array.from({ length: 12 }, (_, i) => 75 + i * 15),
  ...Array.from({ length: 24 }, (_, i) => 270 + i * 30),
];
export function nextStep(m: number, by: 1 | -1): number {
  if (by > 0) return SCALE.find((x) => x > m) ?? m;
  return [...SCALE].reverse().find((x) => x < m) ?? 0;
}
