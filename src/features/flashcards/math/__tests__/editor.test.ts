import {
  backspace,
  brackets,
  command,
  emptyModel,
  fraction,
  modelFromTex,
  moveLeft,
  moveRight,
  moveVertical,
  placeAt,
  script,
  sqrt,
  toTex,
  typeText,
  viewOf,
  type Model,
} from '../editor';

const tex = (m: Model) => toTex(m.root);
const type = (s: string, m: Model = emptyModel()) => typeText(m, s);

describe('formula editor: writing', () => {
  test('letters and digits are plain text', () => {
    expect(tex(type('x+2=7'))).toBe('x+2=7');
  });

  test('"/" makes a fraction out of the term on the left and moves under it', () => {
    let m = type('a+12/');
    expect(tex(m)).toBe('a+\\frac{12}{}');
    m = type('3', m);
    expect(tex(m)).toBe('a+\\frac{12}{3}');
  });

  test('"/" after a closed bracket takes the inside, or a whole function call', () => {
    expect(tex(type('(a+b)/'))).toBe('\\frac{a+b}{}');
    expect(tex(type('P(x)/'))).toBe('\\frac{P(x)}{}');
  });

  test('"/" with nothing on the left starts in the numerator', () => {
    const m = type('=/');
    expect(tex(m)).toBe('=\\frac{}{}');
    expect(tex(type('1', m))).toBe('=\\frac{1}{}');
  });

  test('^ and _ open a power and a subscript with the caret inside', () => {
    let m = type('x^2');
    expect(tex(m)).toBe('x^{2}');
    m = moveRight(m);
    m = type('+y_n', m);
    expect(tex(m)).toBe('x^{2}+y_{n}');
  });

  test('a power with nothing before it gets an empty base', () => {
    expect(tex(script(emptyModel(), 'sup'))).toBe('{}^{}');
  });

  test('root, nth root and brackets', () => {
    expect(tex(type('x', sqrt(emptyModel())))).toBe('\\sqrt{x}');
    expect(tex(type('3', sqrt(emptyModel(), true)))).toBe('\\sqrt[3]{}');
    expect(tex(type('a', brackets(emptyModel())))).toBe('\\left(a\\right)');
  });

  test('symbols', () => {
    expect(tex(command(command(emptyModel(), 'alpha'), 'infty'))).toBe('\\alpha\\infty');
    expect(tex(type('a*b'))).toBe('a\\cdot b');
    expect(tex(type('a b'))).toBe('ab');
    expect(tex(type('x', command(emptyModel(), 'alpha')))).toBe('\\alpha x');
  });

  test('special characters are escaped', () => {
    expect(tex(type('5%'))).toBe('5\\%');
  });
});

describe('formula editor: moving and deleting', () => {
  test('arrows walk through a fraction', () => {
    let m = type('1', fraction(emptyModel())); // numerator = 1, caret in the numerator
    m = moveRight(m); // end of numerator -> denominator
    m = type('2', m);
    expect(tex(m)).toBe('\\frac{1}{2}');
    m = moveRight(m); // out of the fraction
    m = type('+3', m);
    expect(tex(m)).toBe('\\frac{1}{2}+3');
    m = moveLeft(moveLeft(moveLeft(m))); // 3, +, then into the denominator
    m = type('x', m);
    expect(tex(m)).toBe('\\frac{1}{2x}+3');
  });

  test('up and down switch between numerator and denominator', () => {
    let m = type('a/b');
    expect(tex(m)).toBe('\\frac{a}{b}');
    m = moveVertical(m, 'up');
    m = type('c', m);
    expect(tex(m)).toBe('\\frac{ac}{b}');
    m = moveVertical(m, 'down');
    m = type('d', m);
    expect(tex(m)).toBe('\\frac{ac}{bd}');
  });

  test('backspace removes a letter, then an empty structure in one go', () => {
    let m = type('xy');
    m = backspace(m);
    expect(tex(m)).toBe('x');
    m = fraction(emptyModel());
    m = backspace(m); // empty numerator: the whole empty fraction goes
    expect(m.root).toEqual([]);
    m = type('2', script(type('x'), 'sup'));
    m = backspace(m);
    m = backspace(m);
    expect(tex(m)).toBe('x');
  });

  test('backspace on a filled structure steps inside it first', () => {
    let m = type('1/2');
    m = moveRight(m);
    m = backspace(m); // caret is after the fraction: goes into the denominator end
    m = backspace(m); // deletes the 2
    expect(tex(m)).toBe('\\frac{1}{}');
  });

  test('backspace at the start of a slot with content moves out, not deleting', () => {
    let m = type('a/b');
    m = moveLeft(m); // start of the denominator (the caret was after b)
    m = backspace(m); // moves left, into the end of the numerator
    m = type('z', m);
    expect(tex(m)).toBe('\\frac{az}{b}');
  });
});

describe('formula editor: LaTeX in and out', () => {
  const same = (t: string) => expect(tex(modelFromTex(t))).toBe(t);

  test('what the editor writes reads back the same', () => {
    same('\\frac{a+b}{c}');
    same('x^{2}+y_{1}');
    same('\\sqrt[3]{x}');
    same('\\left(a+b\\right)');
    same('\\sum_{i=1}^{n}x_{i}');
  });

  test('the Bayes formula from the user survives', () => {
    const t = 'P(X=x|Y=y)=\\frac{P(X=x,Y=y)}{P(Y=y)}';
    same(t);
  });

  test('single-token scripts and braces are normalised', () => {
    expect(tex(modelFromTex('a^2 b_i'))).toBe('a^{2}b_{i}');
    expect(tex(modelFromTex('\\frac12'))).toBe('\\frac{1}{2}');
  });

  test('what the editor cannot edit is kept as it is, in one piece', () => {
    const t = '\\text{hi}+\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}+\\vec{v}';
    expect(tex(modelFromTex(t))).toBe(t);
    expect(modelFromTex(t).root.filter((n) => n.k === 'raw')).toHaveLength(3);
  });

  test('an empty formula is an empty model', () => {
    expect(modelFromTex('').root).toEqual([]);
    expect(modelFromTex('  ').root).toEqual([]);
  });
});

describe('formula editor: view', () => {
  test('the tree has a caret and tappable pieces; a tap puts the caret after the piece', () => {
    let m = type('ab');
    const v = viewOf(m);
    const json = JSON.stringify(v.tree);
    expect(json).toContain('"k":"cur"');
    expect(v.hits.size).toBe(2);
    const first = [...v.hits.values()][0]!;
    expect(first).toEqual({ steps: [], pos: 1 });
    m = placeAt(m, first);
    expect(JSON.stringify(viewOf(m).tree).indexOf('"k":"cur"')).toBeGreaterThan(
      JSON.stringify(viewOf(m).tree).indexOf('"s":"a"'),
    );
    m = type('z', m);
    expect(tex(m)).toBe('azb');
  });

  test('empty slots show a box that a tap fills', () => {
    const m = fraction(emptyModel());
    const v = viewOf(moveRight(moveRight(m)), false);
    expect(JSON.stringify(v.tree)).toContain('"k":"box"');
    expect([...v.hits.values()].some((c) => c.steps.length === 1)).toBe(true);
  });

  test('a power sits on the piece before it, and a sum takes its limits', () => {
    const tree = JSON.stringify(viewOf(type('x^2'), false).tree);
    expect(tree).toContain('"k":"sup"');
    let m = command(emptyModel(), 'sum');
    m = type('i', script(m, 'sub'));
    expect(JSON.stringify(viewOf(m, false).tree)).toContain('"lo"');
  });
});
