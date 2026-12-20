import { docToPlain, parseDoc } from './doc';
import type { Level } from './levels';
import { levelRank } from './levels';
import type { Card, Deck, SubCard } from './logic';

/** L'elenco delle carte di un mazzo (fc_view.php): ricerca nel testo, livello e ordine. */
export type CardSort = 'position' | 'newest' | 'oldest' | 'question' | 'hardest';
export const CARD_SORTS: CardSort[] = ['position', 'newest', 'oldest', 'question', 'hardest'];

export interface CardListFilter {
  text: string;
  /** '' or [] = tutti i livelli; several = any of them */
  level: Level | '' | readonly Level[];
  sort: CardSort;
}

export const plainText = (raw: string | null): string =>
  docToPlain(parseDoc(raw)).replace(/\s+/g, ' ').trim();

/** La carta ha la stessa domanda di un'altra (di qualunque mazzo)? È il «Duplicati» del sito. */
export const isDuplicateCard = (c: Card, counts: ReadonlyMap<string, number>): boolean =>
  (counts.get(plainText(c.question_desc).toLowerCase()) ?? 0) > 1;

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Il testo su cui si cerca: domanda e risposta (senza formato). */
export const cardHaystack = (c: Pick<Card, 'question_desc' | 'answer_desc'>): string =>
  fold(`${plainText(c.question_desc)} ${plainText(c.answer_desc)}`);

/** The name of a sub-category matches the search (the website's .fc-subcat-card filter). */
export const deckNameMatches = (name: string, text: string): boolean =>
  !text.trim() || fold(name).includes(fold(text.trim()));

/** The cards of one sub-folder found by the search (fc_view.php?fc_deep_search). */
export interface DeepGroup {
  deck: Deck;
  /** the folders from the open one down to this one */
  path: string[];
  cards: Card[];
  subs: SubCard[];
}

/**
 * «N also in subfolders» (the website's fc_deep_search): the cards and sub-cards of every folder under `rootId` whose
 * question or answer has the searched words, grouped by folder, the nearest folders first (breadth-first, at most 400
 * folders and 300 cards and 300 sub-cards like the website). Nothing for a search under 2 characters.
 */
export function deepSearch(
  decks: readonly Deck[],
  rootId: string,
  text: string,
  cardsOf: (deck: string) => Card[],
  subsOf: (card: string) => SubCard[],
): DeepGroup[] {
  const term = text.trim();
  if (term.length < 2) return [];
  const words = fold(term).split(/\s+/).filter(Boolean);
  const hit = (c: Pick<Card, 'question_desc' | 'answer_desc'>) => {
    const h = cardHaystack(c);
    return words.every((w) => h.includes(w));
  };
  const kids = new Map<string, Deck[]>();
  for (const d of decks) {
    if (!d.parent_uuid) continue;
    kids.set(d.parent_uuid, [...(kids.get(d.parent_uuid) ?? []), d]);
  }
  const order: { deck: Deck; path: string[] }[] = [];
  const queue = (kids.get(rootId) ?? []).map((d) => ({ deck: d, path: [d.name] }));
  while (queue.length && order.length < 400) {
    const n = queue.shift()!;
    order.push(n);
    for (const k of kids.get(n.deck.uuid) ?? []) queue.push({ deck: k, path: [...n.path, k.name] });
  }
  const out: DeepGroup[] = [];
  let nCards = 0;
  let nSubs = 0;
  for (const { deck, path } of order) {
    const all = cardsOf(deck.uuid);
    const cards = nCards < 300 ? all.filter(hit).slice(0, 300 - nCards) : [];
    const subs: SubCard[] = [];
    for (const c of all) {
      if (nSubs + subs.length >= 300) break;
      for (const k of subsOf(c.uuid)) if (hit(k) && nSubs + subs.length < 300) subs.push(k);
    }
    nCards += cards.length;
    nSubs += subs.length;
    if (cards.length || subs.length) out.push({ deck, path, cards, subs });
  }
  return out;
}

/** Quante carte ha ogni livello (i livelli senza carte non compaiono). */
export function levelCounts(
  cards: readonly Card[],
  levels: ReadonlyMap<string, Level>,
): Map<Level, number> {
  const out = new Map<Level, number>();
  for (const c of cards) {
    const l = levels.get(c.uuid);
    if (l) out.set(l, (out.get(l) ?? 0) + 1);
  }
  return out;
}

export function filterCards(
  cards: readonly Card[],
  levels: ReadonlyMap<string, Level>,
  f: CardListFilter,
): Card[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  const wanted = new Set<Level>(typeof f.level === 'string' ? (f.level ? [f.level] : []) : f.level);
  const out = cards.filter((c) => {
    if (wanted.size) {
      const l = levels.get(c.uuid);
      if (!l || !wanted.has(l)) return false;
    }
    if (!words.length) return true;
    const h = cardHaystack(c);
    return words.every((w) => h.includes(w));
  });
  const q = (c: Card) => fold(plainText(c.question_desc));
  const order: Record<CardSort, (a: Card, b: Card) => number> = {
    position: () => 0, // già nell'ordine del mazzo (sort stabile)
    newest: (a, b) => (b.rid ?? 0) - (a.rid ?? 0),
    oldest: (a, b) => (a.rid ?? 0) - (b.rid ?? 0),
    question: (a, b) => q(a).localeCompare(q(b)),
    hardest: (a, b) =>
      levelRank(levels.get(a.uuid) ?? 'nuova') - levelRank(levels.get(b.uuid) ?? 'nuova'),
  };
  return [...out].sort(order[f.sort]);
}
