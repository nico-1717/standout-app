/**
 * A list written or pasted becomes the parts of a project with their levels: the same reading as the website's elenco.js
 * (its cases are in tools/prova_elenco.js). No AI and nothing sent: numbers, dashes and spaces give the levels, and at the end of
 * a line a date, «30m a day» and «6h» are understood.
 */
export interface OutlinePart {
  name: string;
  /** 1…5 */
  level: number;
  /** YYYY-MM-DD */
  date: string | null;
  /** minutes a day */
  day: number;
  /** minutes in all */
  all: number;
}

export const MAX_PARTS = 300;
export const MAX_LEVEL = 5;

// prettier-ignore
const MONTHS: Record<string, number> = { gen: 1, jan: 1, feb: 2, mar: 3, apr: 4, mag: 5, may: 5, giu: 6, jun: 6, lug: 7, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, ott: 10, oct: 10, nov: 11, dic: 12, dec: 12 };
const M =
  '(gen(?:naio)?|jan(?:uary)?|feb(?:braio|ruary)?|mar(?:zo|ch)?|apr(?:ile|il)?|mag(?:gio)?|may|giu(?:gno)?|june?|lug(?:lio)?|july?|ago(?:sto)?|aug(?:ust)?|set(?:t(?:embre)?)?|sep(?:t(?:ember)?)?|ott(?:obre)?|oct(?:ober)?|nov(?:embre|ember)?|dic(?:embre)?|dec(?:ember)?)';
const PRE = '(?:^|[\\s(,;:–—-])(?:(?:entro(?: il)?|by|due|il|on)\\s+)?';
/** the pattern, then which group is the day, the month and the year (0 = no year) */
const DATES: [RegExp, number, number, number][] = [
  [new RegExp(`${PRE}(\\d{4})-(\\d{2})-(\\d{2})\\)?$`, 'i'), 3, 2, 1],
  [new RegExp(`${PRE}(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4}|\\d{2})\\)?$`, 'i'), 1, 2, 3],
  [new RegExp(`${PRE}(\\d{1,2})/(\\d{2})\\)?$`, 'i'), 1, 2, 0],
  [new RegExp(`${PRE}(\\d{1,2})\\s+${M}\\.?(?:\\s+(\\d{4}))?\\)?$`, 'i'), 1, 2, 3],
  [new RegExp(`${PRE}${M}\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\)?$`, 'i'), 2, 1, 3],
];
const A_DAY =
  /(?:^|[\s(,;:–—-])(\d{1,3})\s*(m|min|mins|minuti|minutes|h|ore|ora|hours?)\.?\s*(?:a day|al giorno|per day|\/\s*(?:day|giorno|g))\)?$/i;
const HOURS = /(?:^|[\s(,;:–—-])(\d{1,3}(?:[.,]\d+)?)\s*(h|hrs?|hours?|ore|ora)\.?\)?$/i;

const two = (n: number) => String(n).padStart(2, '0');

/** «10/01» with no year is the next 10 January. */
function dayFrom(d: number, m: number, year: string | undefined, today: string): string | null {
  const on = (y: number) => {
    const x = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 && m <= 12 && x.getUTCDate() === d && x.getUTCMonth() === m - 1
      ? `${y}-${two(m)}-${two(d)}`
      : null;
  };
  const y = year ? Number(year) + (Number(year) < 100 ? 2000 : 0) : Number(today.slice(0, 4));
  const r = on(y);
  return !year && r && r < today ? on(y + 1) : r;
}

type Tail = Omit<OutlinePart, 'level'>;

/** At the end of the line: a date, the minutes a day, the hours. What is left is the name. */
function tail(text: string, today: string): Tail {
  let r: Tail = { name: text, date: null, day: 0, all: 0 };
  for (let round = 0; round < 4; round++) {
    const next = { ...r };
    let taken = false;
    let m: RegExpExecArray | null;
    if (!r.date)
      for (const [re, gd, gm, gy] of DATES) {
        m = re.exec(r.name);
        if (!m) continue;
        const month = m[gm]!;
        const date = dayFrom(
          Number(m[gd]),
          /^\d+$/.test(month) ? Number(month) : MONTHS[month.slice(0, 3).toLowerCase()]!,
          gy ? m[gy] : undefined,
          today,
        );
        if (date) {
          next.date = date;
          next.name = r.name.slice(0, m.index);
          taken = true;
          break;
        }
      }
    if (!taken && !r.day && (m = A_DAY.exec(r.name))) {
      next.day = Math.min(600, Number(m[1]) * (/^(h|o)/i.test(m[2]!) ? 60 : 1));
      next.name = r.name.slice(0, m.index);
      taken = true;
    }
    if (!taken && !r.all && (m = HOURS.exec(r.name))) {
      next.all = Math.round(parseFloat(m[1]!.replace(',', '.')) * 60);
      next.name = r.name.slice(0, m.index);
      taken = true;
    }
    if (!taken) break;
    next.name = next.name.replace(/[\s(,;:–—-]+$/, '');
    // «June 5» alone is a name, not a date
    if (!next.name) break;
    r = next;
  }
  return { ...r, name: r.name.replace(/[\s,;:]+$/, '').slice(0, 200) };
}

type HeadKind = 'title' | 'number' | 'bullet' | 'letter' | 'text';
interface Head {
  kind: HeadKind;
  deep: number;
  text: string;
}

/** What the line starts with. */
function headOf(s: string): Head {
  let m: RegExpExecArray | null;
  if ((m = /^(#{1,6})\s+(.*)$/.exec(s))) return { kind: 'title', deep: m[1]!.length, text: m[2]! };
  if (
    (m =
      /^(\d{1,3}(?:\.\d{1,3})+)[.)]?\s+(?!(?:h|hrs?|hours?|ore|ora|min|minuti|kg|km|cm|m)\b)(.*)$/.exec(
        s,
      ))
  )
    return { kind: 'number', deep: m[1]!.split('.').length, text: m[2]! };
  if ((m = /^(\d{1,3})\s*[.)]\s*(?!\d)(.*)$/.exec(s)) || (m = /^(\d{1,3})\s+[-–—]\s+(.*)$/.exec(s)))
    return { kind: 'number', deep: 1, text: m[2]! };
  if (
    (m = /^(?:[-*+•–—·▪◦‣○●]|\u2610|\u2611)\s*(?:\[[ xX]?\]\s*)?(.*)$/.exec(s)) ||
    (m = /^\[[ xX]?\]\s*(.*)$/.exec(s))
  )
    return { kind: 'bullet', deep: 0, text: m[1]! };
  if ((m = /^(?:[a-zA-Z]|[ivxIVX]{2,4})[.)]\s+(.*)$/.exec(s)))
    return { kind: 'letter', deep: 0, text: m[1]! };
  return { kind: 'text', deep: 0, text: s };
}

export function readOutline(text: string, today: string): OutlinePart[] {
  const out: OutlinePart[] = [];
  let above: { indent: number; kind: HeadKind; deep: number; level: number }[] = [];
  let rank: Record<HeadKind, number> | null = null;
  for (const line of text.replace(/\u00a0/g, ' ').split(/\r?\n/)) {
    if (!line.trim() || out.length >= MAX_PARTS) continue;
    const indent = /^\s*/.exec(line)![0].replace(/\t/g, '    ').length;
    const h = headOf(line.trim());
    const part = tail(h.text.trim(), today);
    if (!part.name) continue;
    // who is above whom with the same indent: if the list starts with numbers the text below is a part of them, if not it is a title
    rank ??=
      h.kind === 'number'
        ? { title: 0, number: 1, letter: 2, text: 3, bullet: 4 }
        : { title: 0, text: 1, number: 2, letter: 3, bullet: 4 };
    let level = 0;
    if (h.kind === 'title') {
      above = above.filter((x) => x.kind === 'title' && x.deep < h.deep);
      level = above.length ? above[above.length - 1]!.level + 1 : 1;
    } else if (h.kind === 'number' && h.deep > 1)
      for (let i = above.length - 1; i >= 0 && !level; i--) {
        const a = above[i]!;
        if (a.kind !== 'number') continue;
        if (a.deep === h.deep) level = a.level;
        else if (a.deep < h.deep) level = a.level + 1;
      }
    for (let i = above.length - 1; i >= 0 && !level; i--) {
      const a = above[i]!;
      if (a.kind === 'title' || a.indent < indent) level = a.level + 1;
      else if (a.indent === indent) {
        if (rank[a.kind] === rank[h.kind] && a.deep <= Math.max(1, h.deep)) level = a.level;
        else if (rank[a.kind] < rank[h.kind]) level = a.level + 1;
      }
    }
    const last = out[out.length - 1];
    level = Math.max(1, Math.min(level || 1, MAX_LEVEL, last ? last.level + 1 : 1));
    while (above.length && above[above.length - 1]!.level >= level) above.pop();
    above.push({ indent, kind: h.kind, deep: h.deep, level });
    out.push({ ...part, level });
  }
  return out;
}
