import data from '../fc_sounds.json';
import { eLaRisposta, loadSounds, vicinanza, type Ascolto } from '../sounds';
import golden from './sounds.golden.json';

describe('words that sound alike', () => {
  test('before the pronunciations are loaded nothing is guessed', () => {
    expect(eLaRisposta('were', ['where'], 'finita')).toBe(false);
  });

  test("the same answers as the website's fc_sounds.js", () => {
    loadSounds(data);
    const modes: Ascolto[] = ['stretto', 'subito', 'finita'];
    for (const [heard, answer, distance, marks] of golden as [string, string, number, string][]) {
      const mine = modes.map((m) => (eLaRisposta(heard, [answer], m) ? 1 : 0)).join('');
      expect([heard, answer, mine]).toEqual([heard, answer, marks]);
      expect(vicinanza(heard, answer)).toBeCloseTo(distance, 3);
    }
  });

  test("Nico's words: where / were / wear, and «hi» or «ee» for shin", () => {
    loadSounds(data);
    for (const w of ['were', 'wear', 'ware'])
      expect(eLaRisposta(w, ['where'], 'subito')).toBe(true);
    for (const w of ['hi', 'ee', 'she', 'sheen'])
      expect(eLaRisposta(w, ['shin'], 'finita')).toBe(true);
    for (const w of ['table', 'no', 'um', 'big'])
      expect(eLaRisposta(w, ['shin'], 'finita')).toBe(false);
    // «chin» is another card: said, it is chin
    expect(eLaRisposta('chin', ['shin'], 'finita')).toBe(true);
    expect(eLaRisposta('chin', ['shin'], 'finita', new Set(['chin']))).toBe(false);
  });
});
