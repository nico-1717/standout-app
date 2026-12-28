import { cellKey, show, type Cells, type Value } from './formula';

/**
 * How a table looks when nobody is changing it, without any screen (bTable of tracker.js): a first row of words is a heading, a
 * column is as wide as it needs, the total is only where something adds up.
 */
export interface TableLook {
  /** the first row is a heading */
  head: boolean;
  /** the last row written; it is the bold one when it closes the table with a formula */
  last: number;
  /** the table already ends with a formula (the average, the sum…): no other total */
  closed: boolean;
  /** the columns to add up */
  sums: boolean[];
  widths: number[];
}

/** 24.67, not 24.6667 */
export const showCell = (v: Value | undefined): string =>
  typeof v === 'number' && Math.abs(v) >= 1 ? show(Math.round(v * 100) / 100) : show(v);

export function tableLook(
  cells: Cells,
  values: Record<string, Value>,
  cols: number,
  rows: number,
): TableLook {
  const full = (c: number, r: number) => (cells[cellKey(c, r)] ?? '') !== '';
  const at = (c: number, r: number) => values[cellKey(c, r)];
  const C = Array.from({ length: cols }, (_, c) => c);
  const R = Array.from({ length: rows }, (_, r) => r);
  const head =
    rows > 1 &&
    C.some((c) => full(c, 0)) &&
    !C.some((c) => full(c, 0) && typeof at(c, 0) === 'number') &&
    C.some((c) => R.some((r) => r > 0 && full(c, r)));
  let last = rows - 1;
  while (last > 0 && !C.some((c) => full(c, last))) last--;
  const closed = C.some((c) => (cells[cellKey(c, last)] ?? '').startsWith('='));
  const sums = C.map((c) => R.some((r) => typeof at(c, r) === 'number'));
  // 1, 2, 3… are the numbers of the rows, not something to add up
  const first = head ? 1 : 0;
  const counting = R.filter((r) => r >= first && r <= last).every((r) => {
    const v = at(0, r);
    return typeof v !== 'number' || v === r + 1 - first;
  });
  if (counting) sums[0] = false;
  const widths = C.map((c) => {
    const n = Math.max(0, ...R.map((r) => showCell(at(c, r)).length));
    return Math.min(230, Math.max(62, Math.round(n * 8.6 + 18)));
  });
  return { head, last, closed, sums, widths };
}

/** The widths stretched to fill the page when the table is narrower than it. */
export function stretch(widths: number[], room: number): number[] {
  const all = widths.reduce((a, b) => a + b, 0);
  return all >= room || !all ? widths : widths.map((w) => (w * room) / all);
}
