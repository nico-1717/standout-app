/**
 * The colours of the project pages and their waves, without any screen: the same as the website's
 * public/projects/colori.js. Whoever changes one changes the other.
 */

type Rgb = [number, number, number];
const GREY = '#8E8E93';

const rgb = (hex: string): Rgb => {
  const h = /^#[0-9a-f]{6}$/i.test(hex) ? hex : GREY;
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
};
const toHex = (c: number[]) =>
  `#${c
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** The colours for many projects together (progetti.php, $prColorPalette). */
export const SWATCHES = [
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#00C7BE',
  '#30B0C7',
  '#32ADE6',
  '#007AFF',
  '#5856D6',
  '#AF52DE',
  '#FF2D55',
  '#A2845E',
];

/** q of the first colour, the rest of the second */
export function mix(a: string, b: string, q: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v * q + y[i]! * (1 - q)));
}

const brightness = (hex: string) => {
  const c = rgb(hex);
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
};

/** The colour of a name written big. */
export const nameColor = (color: string, dark: boolean) =>
  dark ? mix(color, '#ffffff', 0.8) : mix(color, '#000000', brightness(color) > 0.6 ? 0.5 : 0.84);

export interface Tint {
  /** full: white can be written on it */
  full: string;
  /** a pill on the dark page */
  dark: string;
  /** a pill on the light page */
  light: string;
  /** a text on the light one */
  ink: string;
}

const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const x = light(a);
  const y = light(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const memo = new Map<string, Tint>();
/** Darkened as much as white needs to be read on it, whatever the colour. */
export function tint(color: string): Tint {
  const known = memo.get(color);
  if (known) return known;
  const c = rgb(color);
  const pale = c.map((v) => v * 0.2 + 204);
  let k = 0.9;
  let full: number[];
  do {
    full = c.map((v) => v * k);
    k -= 0.01;
  } while (k > 0.05 && contrast(pale, full) < 4);
  const out = {
    full: toHex(full),
    dark: toHex(full.map((v) => v * 0.2176)),
    light: toHex(pale),
    ink: toHex(full.map((v) => v * 0.58)),
  };
  memo.set(color, out);
  return out;
}

/** The weeks softened with those next to them: who studies now and then has a wave, not needles. */
export const soften = (v: number[]): number[] =>
  v.map((x, i) => ((i ? v[i - 1]! : x) + 2 * x + (i < v.length - 1 ? v[i + 1]! : x)) / 4);

export interface Wave {
  line: string;
  area: string;
  /** how high the point is */
  y: number;
}

const f1 = (x: number) => Math.round(x * 10) / 10;

/** The points a wave goes through: how far across and how high, both 0…1. */
export type WaveLine = [number, number][];
const share = (v: number[]) => {
  const top = Math.max(...v);
  return v.map((x) => (top ? x / top : 0));
};
/** The weeks from one side to the other: the wave of who has no sub-projects. */
export const weeksLine = (weeks: number[]): WaveLine =>
  share(soften(weeks)).map((y, i, v) => [i / (v.length - 1), y]);
/** The hours of every sub-project, each in the middle of its piece: one line through all, a little lower at the sides. */
export const hoursLine = (hours: number[]): WaveLine => {
  const v = share(hours);
  return [
    [0, v[0]! * 0.6],
    ...v.map((y, i): [number, number] => [(i + 0.5) / v.length, y]),
    [1, v[v.length - 1]! * 0.6],
  ];
};

/** `below` = how much stays full under the wave; `at` (0…1) = how far one has got. */
export function wave(line: WaveLine, w: number, h: number, below: number, at: number): Wave {
  const hh = h - below;
  const Y = (y: number) => hh - 4 - y * (hh - 8);
  let d = `M0 ${f1(Y(line[0]![1]))}`;
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1]!;
    const [x1, y1] = line[i]!;
    const xm = f1(((x0 + x1) / 2) * w);
    d += `C${xm} ${f1(Y(y0))} ${xm} ${f1(Y(y1))} ${f1(x1 * w)} ${f1(Y(y1))}`;
  }
  let k = 0;
  while (k < line.length - 2 && line[k + 1]![0] <= at) k++;
  const [x0, y0] = line[k]!;
  const [x1, y1] = line[k + 1]!;
  const q = (at - x0) / (x1 - x0);
  const e = q * q * (3 - 2 * q);
  return { line: d, area: `${d}L${w} ${h}L0 ${h}Z`, y: Y(y0) * (1 - e) + Y(y1) * e };
}

/** «2468h 24m» */
export function hm(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (seconds <= 0) return '0m';
  return h ? `${h}h${m ? ` ${m}m` : ''}` : m ? `${m}m` : '<1m';
}

/**
 * How big a name is written: 54, or smaller until it fits on one line; under 34 it goes on two lines.
 * `at54` = how wide the name is when it is written at 54.
 */
export function fitName(at54: number, room: number): { size: number; long: boolean } {
  for (let size = 54; size >= 34; size -= 2)
    if ((at54 * size) / 54 <= room) return { size, long: false };
  return { size: 34, long: true };
}
