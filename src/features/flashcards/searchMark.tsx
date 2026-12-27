import { createContext, useContext, type ReactNode } from 'react';
import { Text, type TextStyle } from 'react-native';

/**
 * The searched words, highlighted where they appear in the cards and folder names of a category (the website's
 * fcEvidenziaIn in fc_view.php). A category page provides the words; every text inside (DocView runs, the word and
 * translation of a language card, sub-category names) marks them. Elsewhere there are none and nothing changes.
 */
export const SearchMarkContext = createContext<readonly string[]>([]);

/** The amber box of the website's highlight. */
export const SEARCH_MARK: TextStyle = { backgroundColor: 'rgba(255,159,10,.32)', color: undefined };

const foldChar = (c: string): string =>
  c
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** A text without case and accents, to look for words in it. */
export const foldText = foldChar;

/** The search box's text as the words to mark (folded: no case, no accents). */
export const markWords = (text: string): string[] =>
  foldChar(text.trim())
    .split(/\s+/)
    .filter((w) => w.length > 0);

/** [start, end) pieces of `s` (indexes in the original string) where any of the words is, merged. */
export function markRanges(s: string, words: readonly string[]): [number, number][] {
  if (!words.length || !s) return [];
  // the folded text, with where each folded character comes from in the original
  let folded = '';
  const from: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const f = foldChar(s[i]!);
    for (let k = 0; k < f.length; k++) {
      folded += f[k];
      from.push(i);
    }
  }
  const hits: [number, number][] = [];
  for (const w of words) {
    for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + 1)) {
      hits.push([from[at]!, from[at + w.length - 1]! + 1]);
    }
  }
  hits.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const h of hits) {
    const last = out[out.length - 1];
    if (last && h[0] <= last[1]) last[1] = Math.max(last[1], h[1]);
    else out.push([h[0], h[1]]);
  }
  return out;
}

/** A text with the searched words marked; plain text when nothing is searched. */
export function Marked({ text, words }: { text: string; words?: readonly string[] }): ReactNode {
  const ctx = useContext(SearchMarkContext);
  const ranges = markRanges(text, words ?? ctx);
  if (!ranges.length) return text;
  const out: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(
      <Text key={i} testID="search-mark" style={SEARCH_MARK}>
        {text.slice(a, b)}
      </Text>,
    );
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}
