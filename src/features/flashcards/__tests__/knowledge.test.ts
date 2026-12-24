import { LEVELS, type Level } from '../levels';
import {
  band,
  cardPoints,
  daysSince,
  groupCounts,
  isLate,
  knowledgeHeadline,
  knowledgeOf,
} from '../knowledge';

const levels = (m: Partial<Record<Level, number>>) =>
  Object.fromEntries(LEVELS.map((l) => [l, m[l] ?? 0])) as Record<Level, number>;

describe('knowledge view (fc_conoscenza.php)', () => {
  test('points drop only when the review is late, halving every three intervals, never below a quarter', () => {
    expect(cardPoints('la_sai', 3)).toBe(100);
    expect(cardPoints('la_sai', 14)).toBe(100);
    expect(cardPoints('la_sai', 14 + 42)).toBeCloseTo(50);
    expect(cardPoints('la_sai', 400)).toBe(25);
    expect(cardPoints('nuova', 50)).toBe(0);
    expect(cardPoints('facile', null)).toBe(75);
  });

  test('bands, groups and days', () => {
    expect([90, 70, 51, 30, 3].map(band)).toEqual(['mastered', 'good', 'getting', 'shaky', 'weak']);
    expect(
      groupCounts(levels({ difficile: 2, insidiosa: 1, in_ripresa: 1, la_sai: 3, nuova: 4 })),
    ).toEqual({
      hard: 2,
      learning: 2,
      known: 3,
      fresh: 4,
    });
    expect(daysSince('2026-12-18 20:00:00', '2026-12-21')).toBe(3);
    expect(daysSince(null, '2026-12-21')).toBeNull();
  });

  test('a category: the average over all cards; pale with fewer answers than cards; grey when never answered', () => {
    const base = {
      levels: levels({ la_sai: 2, nuova: 2 }),
      total: 4,
      games: 3,
      last: '2026-12-19',
      lastScore: 77.6,
      worth: 230,
      late: 1,
    };
    const k = knowledgeOf({ ...base, points: 200, answers: 6 }, '2026-12-21');
    expect(k).toMatchObject({
      score: 50,
      band: 'getting',
      pale: false,
      days: 2,
      lastScore: 78,
      cards: 4,
      worth: 58,
      late: 1,
    });
    expect(knowledgeOf({ ...base, points: 200, answers: 2 }, '2026-12-21').pale).toBe(true);
    const never = knowledgeOf(
      { ...base, games: 0, last: null, lastScore: null, points: 0, answers: 0 },
      '2026-12-21',
    );
    expect(never).toMatchObject({ score: null, band: 'none', days: null, worth: null, late: 0 });
    expect(knowledgeHeadline(never)).toBe('none');
    // the delay is said first only when it weighs
    expect(knowledgeHeadline(k)).toBe('getting');
    expect(knowledgeHeadline({ ...k, worth: 70 })).toBe('ripassa');
    expect(knowledgeHeadline({ ...k, score: 10, worth: 40 })).toBe('ritardo');
    expect(isLate('la_sai', 14)).toBe(false);
    expect(isLate('la_sai', 15)).toBe(true);
    expect(isLate('nuova', 100)).toBe(false);
  });
});
