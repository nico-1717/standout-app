import { docToRich, isEmptyRich, texToText } from '../richText';

describe('widgets: card text with its formatting', () => {
  it('turns formulas into one line of text', () => {
    expect(texToText('x^2+y^2')).toBe('x²+y²');
    expect(texToText('\\frac{a+b}{2}')).toBe('(a+b)/2');
    expect(texToText('\\sqrt{x}')).toBe('√x');
    expect(texToText('\\alpha_1')).toBe('α₁');
    expect(texToText('e^{i\\pi}')).toBe('e^(iπ)');
  });

  it('keeps bold, italic, colours, lists and formulas', () => {
    const doc = JSON.stringify({
      v: 2,
      blocks: [
        {
          t: 'p',
          runs: [{ s: 'Plain ' }, { s: 'bold', m: { b: true } }, { s: ' red', m: { c: 'red' } }],
        },
        { t: 'li', lvl: 1, runs: [{ s: 'first' }] },
        { t: 'fx', tex: 'x^2' },
        { t: 'p', runs: [{ s: 'area ' }, { x: '\\pi r^2' }] },
      ],
    });
    const lines = docToRich(doc);
    expect(lines).toHaveLength(4);
    expect(lines[0]!.runs).toEqual([
      { t: 'Plain ' },
      { t: 'bold', b: 1 },
      { t: ' red', c: '#FF3B30' },
    ]);
    expect(lines[1]).toEqual({ pre: '• ', runs: [{ t: 'first' }] });
    expect(lines[2]!.runs).toEqual([{ t: 'x²', x: 1 }]);
    expect(lines[3]!.runs[1]).toEqual({ t: 'πr²', x: 1 });
  });

  it('reads the old tag format and plain text, and cuts long cards', () => {
    expect(docToRich('/bold{Hi} there')[0]!.runs.map((r) => [r.t, r.b ?? 0])).toEqual([
      ['Hi', 1],
      [' there', 0],
    ]);
    const long = docToRich('a'.repeat(1000), 50);
    expect(long[0]!.runs[0]!.t.length).toBeLessThanOrEqual(50);
    expect(long[0]!.runs[0]!.t.endsWith('…')).toBe(true);
    expect(isEmptyRich(docToRich(''))).toBe(true);
    expect(isEmptyRich(docToRich('x'))).toBe(false);
  });
});
