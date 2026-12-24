import { answerLetter, isKnown, levelOf, levelRank, needsReview } from '../levels';
import golden from './levels.golden.json';

describe('levels match the website', () => {
  // 800 storie casuali (200 con i ripassi più lontani: d…h), con il livello calcolato da fcv_livello() del sito (PHP)
  const cases = golden as [number, number, string, string, boolean][];
  test.each(cases.map((g, i) => [i, g] as const))('case %i', (_i, g) => {
    const [c, w, recent, level, known] = g;
    expect(levelOf(c, w, recent)).toBe(level);
    expect(isKnown(level, c + w)).toBe(known);
  });
});

describe('level helpers', () => {
  test('the main cases from the website notes', () => {
    expect(levelOf(0, 0, '')).toBe('nuova');
    expect(levelOf(1, 0, 'C')).toBe('sembra_facile');
    expect(levelOf(2, 0, 'CC')).toBe('facile');
    expect(levelOf(0, 2, 'WW')).toBe('da_imparare');
    expect(levelOf(3, 1, 'WCCC')).toBe('la_sai');
  });
  test('rank, review and letters', () => {
    expect(levelRank('difficilissima')).toBe(0);
    expect(levelRank('la_sai')).toBe(9);
    expect(levelRank('boh')).toBe(4);
    // «to learn» = never right, «tricky» = right at least once: a step up
    expect(levelRank('insidiosa')).toBeGreaterThan(levelRank('da_imparare'));
    expect(levelRank('da_imparare')).toBeGreaterThan(levelRank('difficile'));
    expect(needsReview('difficile')).toBe(true);
    expect(needsReview('facile')).toBe(false);
    expect(answerLetter(true, false)).toBe('C');
    expect(answerLetter(false, true)).toBe('w');
    expect(answerLetter(true, 2)).toBe('d');
    expect(answerLetter(true, 9)).toBe('h');
    expect(answerLetter(false, 3)).toBe('w');
  });
  test('a right answer weighs x1 in the game, x0.5 at review 1, x0.25 at review 2…; a wrong one always x1', () => {
    // wrong in the game, then right at review 1 and 2: 0.75, not even «recovering»
    expect(levelOf(2, 2, 'WWcd')).toBe('difficile');
    // + right in a game: 1.75 → recovering
    expect(levelOf(3, 2, 'WWcdC')).toBe('in_ripresa');
    // three rights in a row, but two of them in reviews: 2.75, not yet «you know it»
    expect(levelOf(3, 1, 'WcdC')).not.toBe('la_sai');
    expect(levelOf(3, 1, 'WCCC')).toBe('la_sai');
    // a wrong answer in a review breaks the run like one in a game
    expect(levelOf(4, 3, 'WWCCwC')).toBe('in_ripresa');
  });
});
