import { readOutline } from '../outline';

const TODAY = '2026-12-28';
const read = (text: string) =>
  readOutline(text, TODAY).map(
    (x) =>
      `${x.level} ${x.name}${x.date ? ` @${x.date}` : ''}${x.day ? ` ${x.day}d` : ''}${x.all ? ` ${x.all}a` : ''}`,
  );

/** The same cases as the website (tools/prova_elenco.js). */
describe('a pasted list becomes the parts of a project', () => {
  it.each<[string, string, string[]]>([
    [
      'numbers, spaces and dashes',
      '1. Cinematica\n   1.1 Moto rettilineo\n   1.2 Moto circolare\n2. Dinamica   10/01\n   - Leggi di Newton\n   - Attrito\n3. Lavoro ed energia',
      [
        '1 Cinematica',
        '2 Moto rettilineo',
        '2 Moto circolare',
        '1 Dinamica @2027-01-10',
        '2 Leggi di Newton',
        '2 Attrito',
        '1 Lavoro ed energia',
      ],
    ],
    [
      'numbers with no spaces before them',
      '1. Cinematica\n1.1 Moto\n1.1.1 Velocita\n1.2 Circolare\n2) Dinamica (10 ore)',
      ['1 Cinematica', '2 Moto', '3 Velocita', '2 Circolare', '1 Dinamica 600a'],
    ],
    [
      'only lines',
      "dispensa 40m a day\nesercizi 25 min al giorno\ntemi d'esame",
      ['1 dispensa 40d', '1 esercizi 25d', "1 temi d'esame"],
    ],
    [
      'titles and dashes',
      'Analisi\n- limiti\n- derivate\nFisica\n- moto',
      ['1 Analisi', '2 limiti', '2 derivate', '1 Fisica', '2 moto'],
    ],
    [
      'text under the numbers',
      '1. Cinematica (6 ore)\nmoto rettilineo\nmoto circolare\n2. Dinamica\nattrito',
      ['1 Cinematica 360a', '2 moto rettilineo', '2 moto circolare', '1 Dinamica', '2 attrito'],
    ],
    [
      'a title and its numbers',
      'Parte A\n1. uno\n2. due\nParte B\n1. tre',
      ['1 Parte A', '2 uno', '2 due', '1 Parte B', '2 tre'],
    ],
    ['markdown', '# Corso\n## Uno\n- a\n- b\n## Due', ['1 Corso', '2 Uno', '3 a', '3 b', '2 Due']],
    [
      '«3 anno» is a name, not the third line of a list',
      '3 anno\n  Comunicazioni\n    dispensa\n  Reti\nCapitoli 1/2\nCapitolo 7',
      ['1 3 anno', '2 Comunicazioni', '3 dispensa', '2 Reti', '1 Capitoli 1/2', '1 Capitolo 7'],
    ],
    [
      'written dates',
      'Consegna 15 gennaio\nEsame (28 Jan 2027)\nOrale by 3 February 2h\nVecchio 10/12/2026\nJune 5',
      [
        '1 Consegna @2027-01-15',
        '1 Esame @2027-01-28',
        '1 Orale @2027-02-03 120a',
        '1 Vecchio @2026-12-10',
        '1 June 5',
      ],
    ],
    ['tabs and ticks', '- [ ] uno\n\t- [x] due\n- [ ] tre', ['1 uno', '2 due', '1 tre']],
    [
      'decimals and years',
      '2.5 ore di ripasso\n2026 bilancio\nCap. 3 - 1,5h',
      ['1 2.5 ore di ripasso', '1 2026 bilancio', '1 Cap. 3 90a'],
    ],
    ['nothing', '\n  \n', []],
  ])('%s', (_, text, wanted) => {
    expect(read(text)).toEqual(wanted);
  });

  it('stops at three hundred parts', () => {
    expect(readOutline(Array(400).fill('a').join('\n'), TODAY)).toHaveLength(300);
  });
});
