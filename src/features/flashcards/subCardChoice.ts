import { foldText, markWords } from './searchMark';

/**
 * «Choose existing cards» in the sub-cards of a card (the website's fc_pick_subcards.js): which cards are listed, in
 * which order, and why some of them cannot be chosen.
 */
export interface PickCard {
  uuid: string;
  /** the deck it is in */
  deck: string;
  front: string;
  back: string;
  /** why it cannot become a sub-card: it has its own, or its back would be cut */
  no?: 'mother' | 'long';
}

export type PickRow =
  { kind: 'deck'; uuid: string; name: string } | { kind: 'card'; card: PickCard };

/**
 * The rows to show. With nothing searched: the cards of `here` (this card's deck), and those already chosen in other
 * decks, which would otherwise disappear. Searching (every word written, in
 * the front or the back): all the decks, `here` first, the others by name.
 */
export function pickRows(
  cards: readonly PickCard[],
  names: ReadonlyMap<string, string>,
  here: string,
  query: string,
  chosen: ReadonlySet<string>,
): PickRow[] {
  const words = markWords(query);
  const byDeck = new Map<string, PickCard[]>();
  for (const c of cards) {
    const text = words.length ? foldText(`${c.front} ${c.back}`) : '';
    const shown = words.length
      ? words.every((w) => text.includes(w))
      : c.deck === here || chosen.has(c.uuid);
    if (!shown) continue;
    const list = byDeck.get(c.deck);
    if (list) list.push(c);
    else byDeck.set(c.deck, [c]);
  }
  const name = (d: string) => names.get(d) ?? '';
  return [...byDeck.keys()]
    .sort((a, b) => Number(b === here) - Number(a === here) || name(a).localeCompare(name(b)))
    .flatMap((d): PickRow[] => [
      { kind: 'deck', uuid: d, name: name(d) },
      ...byDeck.get(d)!.map((card): PickRow => ({ kind: 'card', card })),
    ]);
}
