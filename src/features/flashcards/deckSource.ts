import type { Services } from '@/core/app/AppProvider';
import type { GameRepo } from '@/features/flashcards/game';
import { deckBranch, type Card, type Deck, type SubCard } from '@/features/flashcards/logic';
import { plainText } from '@/features/flashcards/cardList';
import type { DeckPatch } from '@/features/flashcards/repo';
import type { Example } from '@/features/flashcards/study';
import type { Child, Word } from '@/features/languages/repo';

/**
 * What the category page needs, for a study category or a language one. The website shows both with the same
 * page (fc_view.php; vocab mode only changes the sides: word and translation, with the languages' names):
 * the app does the same, so a language category looks exactly like a study one.
 */
export interface DeckSource {
  vocab: boolean;
  /** the language course (null for study) */
  course: string | null;
  deck(id: string): Deck | null;
  decks(): Deck[];
  cards(id: string): Card[];
  childCounts(id: string): Map<string, number>;
  subcards(cardUuid: string): SubCard[];
  cardCounts(): Map<string, number>;
  canDeleteDeck(id: string): boolean;
  questionCounts(): Map<string, number>;
  branchCardCount(id: string): number;
  /** meaning and notes of a word (vocab only) */
  extra(uuid: string): { meaning: string | null; notes: string | null } | null;
  updateDeck(id: string, p: DeckPatch): boolean;
  createDeck(input: { name: string; parent: string | null }): string | null;
  setPinned(id: string, on: boolean): void;
  setArchived(id: string, on: boolean): void;
  removeDeck(id: string): boolean;
  moveDeck(id: string, parent: string | null): boolean;
  removeCard(uuid: string): void;
  moveCard(uuid: string, deck: string): boolean;
  removeSubcard(uuid: string): void;
  /** «Merge»: the cards become sub-cards of `parent` */
  join(
    parent: string,
    uuids: readonly string[],
  ): { joined: number; skipped: number; made: string[] };
  /** «Split»: the sub-cards become cards again, right under their parent */
  unjoin(uuids: readonly string[]): string[];
  /** the cards of a category (or the sub-cards of a card) in this order */
  setOrder(uuids: readonly string[], children: boolean): void;
  examplesFor(uuids: string[]): Map<string, Example[]>;
  learnt(): Set<string>;
  favorites(): Set<string>;
  setLearnt(uuid: string, isChild: boolean, on: boolean): void;
  setFavorite(uuid: string, isChild: boolean, on: boolean): void;
  games: GameRepo;
}

export function studySource(s: Services): DeckSource {
  const r = s.flashcards;
  return {
    vocab: false,
    course: null,
    deck: (id) => r.deck(id),
    decks: () => r.decks(),
    cards: (id) => r.cards(id),
    childCounts: (id) => r.childCounts(id),
    subcards: (u) => r.subcards(u),
    cardCounts: () => r.cardCounts(),
    canDeleteDeck: (id) => r.canDeleteDeck(id),
    questionCounts: () => r.questionCounts(),
    branchCardCount: (id) => r.branchCardCount(id),
    extra: () => null,
    updateDeck: (id, p) => r.updateDeck(id, p),
    createDeck: (input) => r.createDeck(input),
    setPinned: (id, on) => r.setPinned(id, on),
    setArchived: (id, on) => r.setArchived(id, on),
    removeDeck: (id) => r.removeDeck(id),
    moveDeck: (id, p) => r.moveDeck(id, p),
    removeCard: (u) => r.removeCard(u),
    moveCard: (u, d) => r.moveCard(u, d),
    removeSubcard: (u) => r.removeSubcard(u),
    join: (parent, uuids) => r.joinCards(parent, uuids),
    unjoin: (uuids) => r.unjoinSubcards(uuids),
    setOrder: (uuids, children) =>
      uuids.forEach((u, i) => (children ? r.setSubcardOrder(u, i + 1) : r.setCardOrder(u, i + 1))),
    examplesFor: (uuids) => s.study.examplesFor(uuids),
    learnt: () => s.study.learnt(),
    favorites: () => s.study.favorites(),
    setLearnt: (u, c, on) => void s.study.setLearnt(u, c, on),
    setFavorite: (u, c, on) => void s.study.setFavorite(u, c, on),
    games: s.games,
  };
}

/** A word as a card: the word is the question side, the translation the answer side. */
export function wordCard(w: Word): Card {
  return {
    uuid: w.uuid,
    category_uuid: w.category_uuid,
    question_desc: w.word,
    answer_desc: w.translation,
    question_image: w.image,
    answer_image: null,
    question_audio: null,
    answer_audio: null,
    is_father: w.is_father,
    custom_order: w.custom_order,
  };
}

function childCard(c: Child): SubCard {
  return {
    uuid: c.uuid,
    parent_uuid: c.parent_uuid,
    question_desc: c.word,
    answer_desc: c.translation,
    question_image: c.image,
    answer_image: null,
    question_audio: null,
    answer_audio: null,
    custom_order: c.custom_order,
  };
}

export function vocabSource(s: Services, course: string): DeckSource {
  const r = s.languages;
  const games = r.games(course);
  const counts = () => r.wordCounts(course);
  return {
    vocab: true,
    course,
    deck: (id) => r.deck(id),
    decks: () => r.decks(course),
    cards: (id) => r.words(id).map(wordCard),
    childCounts: (id) =>
      new Map(
        r
          .words(id)
          .filter((w) => w.is_father)
          .map((w) => [w.uuid, r.children(w.uuid).length] as const),
      ),
    subcards: (u) => r.children(u).map(childCard),
    cardCounts: counts,
    canDeleteDeck: (id) => r.canDeleteDeck(id),
    questionCounts: () => {
      const out = new Map<string, number>();
      for (const w of r.courseWords(course)) {
        const key = plainText(w.word).trim().toLowerCase();
        if (key) out.set(key, (out.get(key) ?? 0) + 1);
      }
      return out;
    },
    branchCardCount: (id) => {
      const c = counts();
      return deckBranch(r.decks(course), id).reduce((a, d) => a + (c.get(d) ?? 0), 0);
    },
    extra: (u) => {
      const w = r.word(u) ?? r.child(u);
      return w ? { meaning: w.meaning, notes: w.notes } : null;
    },
    updateDeck: (id, p) => r.updateDeck(id, p),
    createDeck: (input) => r.createDeck(course, input),
    setPinned: (id, on) => r.setPinned(id, on),
    setArchived: (id, on) => r.setArchived(id, on),
    removeDeck: (id) => r.removeDeck(id),
    moveDeck: (id, p) => r.moveDeck(id, p),
    removeCard: (u) => r.removeWord(u),
    moveCard: (u, d) => r.moveWord(u, d),
    removeSubcard: (u) => r.removeChild(u),
    join: (parent, uuids) => r.joinWords(parent, uuids),
    unjoin: (uuids) => r.unjoinChildren(uuids),
    setOrder: (uuids, children) =>
      uuids.forEach((u, i) => (children ? r.setChildOrder(u, i + 1) : r.setWordOrder(u, i + 1))),
    examplesFor: (uuids) =>
      new Map(
        uuids
          .map((u) => [u, r.examples(u)] as const)
          // the words' examples keep their gap_text (the part hidden in the game, shown in evidence)
          .filter(([, ex]) => ex.length > 0),
      ),
    learnt: () => r.learnt(),
    favorites: () => r.favorites(),
    setLearnt: (u, c, on) => void r.setLearnt(u, c, on),
    setFavorite: (u, c, on) => void r.setFavorite(u, c, on),
    games,
  };
}

/** The Favourites category: `fav:` for study, `fav:<course>` for a language course. */
export const FAV_PREFIX = 'fav:';
export const favDeckId = (course: string | null): string => `${FAV_PREFIX}${course ?? ''}`;
export const isFavDeck = (id: string): boolean => id.startsWith(FAV_PREFIX);
/** the gold of the star */
export const FAV_COLOR = '#FFB800';

/**
 * The Favourites category: not a real one, it gathers the cards with the star (or with a sub-card with the star)
 * from every category, in the order of the categories. Read-only as a category: nothing can be added to it, renamed
 * or deleted; the cards themselves work as anywhere (open, star, learned, move).
 */
export function favoritesSource(s: Services, id: string): DeckSource {
  const course = id.slice(FAV_PREFIX.length) || null;
  const base = course ? vocabSource(s, course) : studySource(s);
  const all = (): Card[] =>
    course
      ? s.languages.courseWords(course).map(wordCard)
      : base.decks().flatMap((d) => base.cards(d.uuid));
  const favCards = (): Card[] => {
    const favs = base.favorites();
    return all().filter(
      (c) =>
        favs.has(c.uuid) ||
        (c.is_father ? base.subcards(c.uuid).some((k) => favs.has(k.uuid)) : false),
    );
  };
  const deck: Deck = {
    uuid: id,
    parent_uuid: null,
    name: '★',
    color: FAV_COLOR,
    color_edited: 1,
    archived: 0,
    icon: 'stella',
    notes: null,
    pinned: 0,
    exam_date: null,
  };
  return {
    ...base,
    deck: (d) => (d === id ? deck : base.deck(d)),
    cards: (d) => (d === id ? favCards() : base.cards(d)),
    childCounts: (d) => {
      if (d !== id) return base.childCounts(d);
      return new Map(
        favCards()
          .filter((c) => c.is_father)
          .map((c) => [c.uuid, base.subcards(c.uuid).length] as const),
      );
    },
    canDeleteDeck: () => false,
    branchCardCount: (d) => (d === id ? favCards().length : base.branchCardCount(d)),
    updateDeck: (d, p) => (d === id ? false : base.updateDeck(d, p)),
    removeDeck: (d) => (d === id ? false : base.removeDeck(d)),
    moveDeck: (d, p) => (d === id ? false : base.moveDeck(d, p)),
    setPinned: (d, on) => (d === id ? undefined : base.setPinned(d, on)),
    setArchived: (d, on) => (d === id ? undefined : base.setArchived(d, on)),
  };
}

/** The source of a category: a language one when the uuid is a language category, otherwise study. */
export function sourceForDeck(s: Services, id: string): DeckSource {
  if (isFavDeck(id)) return favoritesSource(s, id);
  const lang = s.languages.deck(id);
  return lang ? vocabSource(s, lang.course_uuid) : studySource(s);
}
