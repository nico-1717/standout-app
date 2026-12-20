/**
 * «Type the answer» (the website's fc_scrivi.js, 20/12/2026): how a typed answer compares with the card's answer.
 * Case, accents and punctuation don't count; every form of «a, b», «a; b» or «a / b» is accepted; a typo (a letter
 * more, less, changed, or two letters swapped) counts as right: none under 5 letters, one up to 8, two above.
 * If this changes, change controlla() in fc_scrivi.js too.
 */
export type TypedResult = { result: 'right' | 'almost' | 'wrong'; form: string };

/** The longest answer that can be typed (a long study answer keeps the veil). */
export const TYPED_MAX = 60;

export function normalizeTyped(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Edit distance with swapped neighbours counting as one (optimal string alignment). */
export function typoDistance(a: string, b: string): number {
  if (a === b) return 0;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d[i] = [i];
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}

const tolerance = (n: number): number => (n <= 4 ? 0 : n <= 8 ? 1 : 2);

export function typedCheck(typed: string, answer: string): TypedResult {
  const s = normalizeTyped(typed);
  const forms = answer
    .split(/[,;/]|\s+\|\s+/)
    .map((f) => f.trim())
    .filter(Boolean);
  if (forms.length > 1) forms.unshift(answer.trim());
  let best: TypedResult & { d: number } = {
    result: 'wrong',
    form: forms[0] ?? answer,
    d: Infinity,
  };
  for (const f of forms) {
    const n = normalizeTyped(f);
    if (!n) continue;
    const d = typoDistance(s, n);
    if (d < best.d) {
      best = {
        result: d === 0 ? 'right' : d <= tolerance(n.length) ? 'almost' : 'wrong',
        form: f,
        d,
      };
    }
  }
  return { result: best.result, form: best.form };
}

/** The answer as plain text, if it can be typed: short, one line, no formulas (otherwise null: the veil stays). */
export function typableAnswer(raw: string | null | undefined): string | null {
  const s = String(raw ?? '');
  if (!s.trim() || /\$|\n|\\\(|\\\[/.test(s)) return null;
  const plain = s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return plain && plain.length <= TYPED_MAX ? plain : null;
}
