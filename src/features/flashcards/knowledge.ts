/**
 * The «knowledge» view of the categories (the eye; lib/fc/fc_conoscenza.php on the website).
 *
 * Every card is worth points for its level (a new one 0, «you know it» 100). When more time has passed since its
 * last answer than its review interval, the points drop: they halve every three intervals of delay, never below a
 * quarter. A category's score is the average over all its cards, sub-categories included. With fewer than one
 * answer per card the colour is paler: the number is there, but it rests on little.
 *
 * The same numbers and thresholds are on the website: change them in both places.
 */
import type { Level } from './levels';

export const KNOWLEDGE_POINTS: Record<Level, number> = {
  la_sai: 100,
  quasi: 85,
  facile: 75,
  sembra_facile: 60,
  in_ripresa: 50,
  da_imparare: 30,
  insidiosa: 25,
  difficile: 15,
  difficilissima: 5,
  nuova: 0,
};

/** After how many days from the last answer a card should be reviewed. */
const DUE_DAYS: Record<Level, number> = {
  difficilissima: 1,
  difficile: 1,
  insidiosa: 1,
  da_imparare: 1,
  nuova: 1,
  in_ripresa: 2,
  sembra_facile: 3,
  facile: 5,
  quasi: 7,
  la_sai: 14,
};

export type KnowledgeGroup = 'hard' | 'learning' | 'known' | 'fresh';
/** The four groups of the bar, in the order they are shown. */
export const KNOWLEDGE_GROUPS: Record<KnowledgeGroup, readonly Level[]> = {
  hard: ['difficilissima', 'difficile'],
  learning: ['insidiosa', 'da_imparare', 'in_ripresa'],
  known: ['sembra_facile', 'facile', 'quasi', 'la_sai'],
  fresh: ['nuova'],
};
export const GROUP_COLORS: Record<KnowledgeGroup, string> = {
  hard: '#FF453A',
  learning: '#FF9F0A',
  known: '#30D158',
  fresh: '#8E8E93',
};

export type Band = 'mastered' | 'good' | 'getting' | 'shaky' | 'weak' | 'none';
const BANDS: readonly [number, Band][] = [
  [85, 'mastered'],
  [70, 'good'],
  [50, 'getting'],
  [25, 'shaky'],
  [0, 'weak'],
];
/** The band colour, and the ink of the number in light and dark mode. */
export const BAND_COLORS: Record<Band, { c: string; light: string; dark: string }> = {
  mastered: { c: '#E0A800', light: '#A67C00', dark: '#FFD24D' },
  good: { c: '#30D158', light: '#1E8E3E', dark: '#4BE07A' },
  getting: { c: '#FFD60A', light: '#9C7A00', dark: '#FFE14D' },
  shaky: { c: '#FF9F0A', light: '#C25E00', dark: '#FFB340' },
  weak: { c: '#FF453A', light: '#D70015', dark: '#FF6B61' },
  none: { c: '#8E8E93', light: '#8E8E93', dark: '#8E8E93' },
};

/** A card's points: its level, lower when its review is late. */
export function cardPoints(level: Level, days: number | null): number {
  const points = KNOWLEDGE_POINTS[level] ?? 0;
  if (points <= 0 || days === null) return points;
  const due = DUE_DAYS[level] ?? 1;
  const late = days - due;
  if (late <= 0) return points;
  return points * Math.max(0.25, 0.5 ** (late / (3 * due)));
}

/** Its review is late (its points are dropping). */
export function isLate(level: Level, days: number | null): boolean {
  return (KNOWLEDGE_POINTS[level] ?? 0) > 0 && days !== null && days > (DUE_DAYS[level] ?? 1);
}

export function band(score: number): Band {
  return BANDS.find(([min]) => score >= min)?.[1] ?? 'weak';
}

export function groupCounts(levels: Record<Level, number>): Record<KnowledgeGroup, number> {
  const out = { hard: 0, learning: 0, known: 0, fresh: 0 };
  for (const g of Object.keys(KNOWLEDGE_GROUPS) as KnowledgeGroup[])
    for (const l of KNOWLEDGE_GROUPS[g]) out[g] += levels[l] ?? 0;
  return out;
}

/** Whole days from a date ('YYYY-MM-DD…') to today; null without a date. */
export function daysSince(date: string | null | undefined, today: string): number | null {
  if (!date) return null;
  const day = (s: string): number => {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  };
  return Math.max(0, Math.floor((day(today) - day(date)) / 86_400_000));
}

export interface Knowledge {
  /** 0–100, or null when no card has an answer */
  score: number | null;
  band: Band;
  /** fewer than one answer per card */
  pale: boolean;
  groups: Record<KnowledgeGroup, number>;
  levels: Record<Level, number>;
  /** what the score would be with no late review; null like `score` */
  worth: number | null;
  /** the cards whose review is late */
  late: number;
  /** days since the last game, or null if never played */
  days: number | null;
  lastScore: number | null;
  cards: number;
  games: number;
}

/** A category's knowledge, from its numbers (DeckStat). */
export function knowledgeOf(
  st: {
    levels: Record<Level, number>;
    total: number;
    points: number;
    worth: number;
    late: number;
    answers: number;
    games: number;
    last: string | null;
    lastScore: number | null;
  },
  today: string,
): Knowledge {
  const played = st.answers > 0 && st.total > 0;
  const score = played ? Math.round(st.points / st.total) : null;
  return {
    score,
    band: score === null ? 'none' : band(score),
    pale: played && st.answers < st.total,
    groups: groupCounts(st.levels),
    levels: st.levels,
    worth: played ? Math.round(st.worth / st.total) : null,
    late: played ? st.late : 0,
    days: daysSince(st.last, today),
    lastScore: st.lastScore === null ? null : Math.round(st.lastScore),
    cards: st.total,
    games: st.games,
  };
}

/** The sentence on top of the score's popup (kvFrase in fc_decks.php): the delay first, when it weighs, then the band. */
export function knowledgeHeadline(k: Knowledge): Band | 'ripassa' | 'ritardo' {
  if (k.score === null || k.worth === null) return 'none';
  if (k.worth - k.score >= 10) return k.worth >= 50 ? 'ripassa' : 'ritardo';
  return k.band;
}
