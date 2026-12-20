import { markRanges, markWords } from '../searchMark';

describe('markRanges (the highlight of the searched words)', () => {
  test('case and accents do not count, the pieces are in the original text', () => {
    expect(markRanges('refused to pay', markWords('Use'))).toEqual([[3, 6]]);
    expect(markRanges('Città e cittadini', markWords('citta'))).toEqual([
      [0, 5],
      [8, 13],
    ]);
  });
  test('several words, overlapping pieces merged; nothing searched, nothing marked', () => {
    expect(markRanges('used to', markWords('use sed'))).toEqual([[0, 4]]);
    expect(markRanges('used to', markWords('  '))).toEqual([]);
  });
});
