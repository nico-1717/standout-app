import { lastWords } from '../VoiceMini';

describe('the heard words in the voice bar', () => {
  test('a long sentence keeps its newest words, from the start of a word', () => {
    const heard = 'I the Raiders stay either the Raiders stay at home tonight with my friends';
    const shown = lastWords(heard, 30);
    expect(shown.startsWith('…')).toBe(true);
    expect(shown.endsWith('with my friends')).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(31);
    expect(shown.slice(1).startsWith(' ')).toBe(false);
  });

  test('a short one is shown whole', () => {
    expect(lastWords(' boss ', 30)).toBe('boss');
  });
});
