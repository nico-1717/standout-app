import { typableAnswer, typedCheck } from '../typed';

describe('typedCheck (same rules as fc_scrivi.js)', () => {
  test.each([
    ['recieve', 'receive', 'almost'],
    ['Città', 'citta', 'right'],
    ['dare', 'dare, regalare', 'right'],
    ['regalre', 'dare, regalare', 'almost'],
    ['cat', 'car', 'wrong'],
    ['colour', 'colour / color', 'right'],
    ['hous', 'house', 'almost'],
    ['xyz', 'house', 'wrong'],
    ['the house', 'the house.', 'right'],
    ['beatiful', 'beautiful', 'almost'],
  ])('%s vs %s → %s', (typed, answer, result) => {
    expect(typedCheck(typed, answer).result).toBe(result);
  });
  test('the closest form is the one shown', () => {
    expect(typedCheck('regalre', 'dare, regalare').form).toBe('regalare');
  });
  test('only short, one-line answers without formulas can be typed', () => {
    expect(typableAnswer('<b>A bone</b>')).toBe('A bone');
    expect(typableAnswer('$x^2$')).toBeNull();
    expect(typableAnswer('a\nb')).toBeNull();
    expect(typableAnswer('x'.repeat(61))).toBeNull();
  });
});
