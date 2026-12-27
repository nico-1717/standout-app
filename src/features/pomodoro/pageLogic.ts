/**
 * The calculations of the Pomodoro page that need no screen: the colours, «until», today's line, the lengths in short. The website
 * has the same file (pomodoro_pagina_logica.js): whoever changes one changes the other.
 */

type Rgb = [number, number, number];

function rgb(hex: string | null | undefined): Rgb | null {
  let h = (hex ?? '').replace('#', '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}
const toHex = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: Rgb, b: Rgb): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const contrast = (a: string, b: string) => ratio(rgb(a) ?? [0, 0, 0], rgb(b) ?? [0, 0, 0]);
const times = (c: Rgb, k: number) => c.map((v) => v * k) as Rgb;
const mixed = (a: Rgb, b: Rgb, q: number) => a.map((v, i) => v * q + b[i]! * (1 - q)) as Rgb;

const GREY: Rgb = [142, 142, 147];
const WHITE: Rgb = [255, 255, 255];
export const BREAK_COLOR = '#40C8E0';

export interface Tints {
  /** the page, from the top to the bottom */
  a: string;
  b: string;
  c: string;
  /** small texts on the page */
  soft: string;
  /** the text of the white buttons */
  ink: string;
  /** the dot of a project, on any page */
  dot: string;
}

/**
 * The page is full of the colour of the project, darkened as much as small texts need to be read, whatever the colour: a yellow or
 * a white too.
 */
export function tints(hex: string | null | undefined): Tints {
  let c = rgb(hex) ?? GREY;
  if (Math.max(...c) < 60) c = mixed(c, [120, 120, 128], 0.4);
  const soft = mixed(c, WHITE, 0.2);
  let k = 0.9;
  while (k > 0.1 && ratio(soft, times(c, k)) < 4) k -= 0.01;
  const a = times(c, k);
  return {
    a: toHex(a),
    b: toHex(times(a, 0.68)),
    c: toHex(times(a, 0.32)),
    soft: toHex(soft),
    ink: toHex(times(a, 0.58)),
    dot: toHex(mixed(c, WHITE, 0.75)),
  };
}

/** «1h 35m», «25m», «40s» */
export function short(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}
/** Whole minutes: «0m», never seconds. */
export const shortMinutes = (seconds: number) =>
  seconds < 60 ? '0m' : short(Math.floor(seconds / 60) * 60);
/** With the seconds: «6m 36s» */
export function exact(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60 || s >= 3600 || s % 60 === 0) return short(s);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}
export function hour(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const midnight = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const minutesTo = (ms: number, now: number) =>
  Math.max(1, Math.min(600, Math.round((ms - now) / 60_000)));

/** «Or until»: four round times, the first at least ten minutes from now. */
export function untilTimes(now: number): { ms: number; min: number }[] {
  const q = 900_000;
  const day = midnight(now);
  const first = day + Math.ceil((now + 600_000 - day) / q) * q;
  return [0, 1, 2, 4].map((n) => {
    const ms = first + n * q;
    return { ms, min: minutesTo(ms, now) };
  });
}

export interface Piece {
  ms: number;
  secs: number;
  color: string;
}
/** Today's line: from 8 to 22, wider if he studied before or after. Everything in per cent. */
export function todayLine(
  pieces: Piece[],
  now: number,
): { now: number; blocks: { x: number; w: number; color: string }[] } {
  const H = 3_600_000;
  const day = midnight(now);
  let from = Math.min(day + 8 * H, now);
  let to = Math.max(day + 22 * H, now);
  for (const p of pieces) {
    from = Math.min(from, p.ms);
    to = Math.max(to, p.ms + p.secs * 1000);
  }
  to = Math.min(day + 24 * H, to);
  const x = (ms: number) => Math.max(0, Math.min(100, ((ms - from) / (to - from)) * 100));
  return {
    now: x(now),
    blocks: pieces
      .filter((p) => p.secs > 0)
      .map((p) => {
        const s = x(p.ms);
        return { x: s, w: Math.max(0.6, x(p.ms + p.secs * 1000) - s), color: p.color };
      }),
  };
}

/** The ring that turns: from the angle before to the one now, a turn is an hour. `minutes` keeps its decimals. */
export function turn(minutes: number, fromDeg: number, toDeg: number): number {
  let d = toDeg - fromDeg;
  if (d > 180) d -= 360;
  else if (d < -180) d += 360;
  return Math.max(1, Math.min(600, minutes + d / 6));
}

/* ---------------- what repeats: seven minutes, Monday first ---------------- */

/** The minutes chosen dragging a day: by 5 up to an hour, then by 15, then by 30. */
const SCALE = [
  ...Array.from({ length: 13 }, (_, i) => i * 5),
  ...Array.from({ length: 12 }, (_, i) => 75 + i * 15),
  ...Array.from({ length: 12 }, (_, i) => 270 + i * 30),
];
export function moveMinutes(minutes: number, steps: number): number {
  let i = 0;
  while (i < SCALE.length - 1 && SCALE[i + 1]! <= minutes) i++;
  return SCALE[Math.max(0, Math.min(SCALE.length - 1, i + steps))]!;
}
/** Which days: all, Monday to Friday, or the list (0 = Monday). */
export function whichDays(week: number[]): 'all' | 'work' | number[] {
  const l = week.flatMap((m, i) => (m > 0 ? [i] : []));
  return l.length === 7 ? 'all' : l.join() === '0,1,2,3,4' ? 'work' : l;
}
/** «25m», or «25m – 50m» when they change. */
export function weekMinutes(week: number[]): string {
  const l = week.filter((m) => m > 0);
  const a = Math.min(...l);
  const b = Math.max(...l);
  return a === b ? short(a * 60) : `${short(a * 60)} – ${short(b * 60)}`;
}
/** 0 = Monday */
export const weekdayOf = (ms: number) => (new Date(ms).getDay() + 6) % 7;

/** The daily goal goes by half hours, from none to twelve hours. */
export const nextGoal = (minutes: number, way: 1 | -1) =>
  Math.max(
    0,
    Math.min(720, (way > 0 ? Math.floor(minutes / 30) : Math.ceil(minutes / 30)) * 30 + way * 30),
  );

/** A pause this long is probably forgotten. */
export const FORGOTTEN_SECONDS = 900;
