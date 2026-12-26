import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { nextBatch } from '@/core/sync/outbox';

import { childOrder, GameRepo, type StartInput } from '../game';
import { FlashcardsRepo } from '../repo';
import { StudyRepo } from '../study';

/** A game on some levels plays only the cards and sub-cards at those levels. */
function setup() {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  let ms = Date.parse('2026-11-03T10:00:00Z');
  const stamp = () => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const clock = () => new Date(ms).toISOString();
  const cards = new FlashcardsRepo(db, clock, id);
  const study = new StudyRepo(db, 7, clock, id, () => stamp().slice(0, 10), stamp);
  const games = new GameRepo(
    db,
    study,
    clock,
    id,
    () => ms,
    stamp,
    () => 0.5,
  );
  const deck = cards.createDeck({ name: 'Verbs' })!;
  // a hard card with an easy sub-card, an easy card with a hard one, one hard alone, one easy alone
  const hardMum = cards.addCard(deck, 'hard mum', 'a')!;
  const easyKid = cards.addSubcard(hardMum, 'easy kid', 'a')!;
  const easyMum = cards.addCard(deck, 'easy mum', 'a')!;
  const hardKid = cards.addSubcard(easyMum, 'hard kid', 'a')!;
  const hard = cards.addCard(deck, 'hard', 'a')!;
  const easy = cards.addCard(deck, 'easy', 'a')!;
  const start = (extra: Partial<StartInput> = {}) => {
    ms += 60_000;
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order', ...extra });
    return r.kind === 'started' ? r.game : null;
  };
  /** every part shown at every position */
  const shown = (game: string): string[][] => {
    const out: string[][] = [];
    for (let p = 1; p <= games.totalPositions(game); p++)
      out.push(games.ensurePosition(game, p)!.map((r) => (r.child_uuid ?? r.card_uuid)!));
    return out;
  };
  const answer = (game: string, position: number, target: string, ok: boolean) => {
    ms += 1000;
    const isChild = target === easyKid || target === hardKid;
    games.grade(game, position, target, isChild, ok ? 'correct' : 'wrong');
  };
  for (let i = 0; i < 5; i++) {
    const g = start()!;
    shown(g).forEach((parts, at) =>
      parts.forEach((t) => answer(g, at + 1, t, t === easyKid || t === easyMum || t === easy)),
    );
  }
  db.run('DELETE FROM outbox');
  const hardLevel = games.levelOfCard(hard, false);
  const easyLevel = games.levelOfCard(easy, false);
  const ids = { deck, hardMum, easyKid, easyMum, hardKid, hard, easy };
  return { db, cards, study, games, start, shown, answer, hardLevel, easyLevel, ...ids };
}

test('a hard card comes without its easy sub-card, an easy card shows only its hard sub-card', () => {
  const s = setup();
  const g = s.start({ levels: [s.hardLevel] })!;
  expect(s.games.cardsPerPosition(g)).toEqual([1, 1, 1]);
  expect(s.games.peekFirst(g, 1)).toEqual({ target: s.hardMum, isChild: false });
  expect(s.games.peekFirst(g, 2)).toEqual({ target: s.hardKid, isChild: true });
  expect(s.shown(g)).toEqual([[s.hardMum], [s.hardKid], [s.hard]]);
  expect(s.games.game(g)).toMatchObject({
    total_father_words: 3,
    total_words_with_children: 3,
    part_levels: s.hardLevel,
  });
  expect(s.games.allPlays(g)).toHaveLength(3);
});

test('the other way round, and no level chosen plays everything', () => {
  const s = setup();
  expect(s.shown(s.start({ levels: [s.easyLevel] })!)).toEqual([
    [s.easyKid],
    [s.easyMum],
    [s.easy],
  ]);
  const all = s.start()!;
  expect(s.shown(all)).toEqual([
    [s.hardMum, s.easyKid],
    [s.easyMum, s.hardKid],
    [s.hard],
    [s.easy],
  ]);
  expect(s.games.game(all)!.part_levels).toBeNull();
});

test('the levels are the ones of the start: a card that moves while playing stays', () => {
  const s = setup();
  const g = s.start({ levels: [s.hardLevel] })!;
  // another game, played after, makes the hard sub-card easy
  for (let i = 0; i < 6; i++) {
    const other = s.start()!;
    s.shown(other);
    s.answer(other, 2, s.hardKid, true);
  }
  expect(s.games.levelOfCard(s.hardKid, true)).not.toBe(s.hardLevel);
  expect(s.shown(g)[1]).toEqual([s.hardKid]);
});

test('the review of the mistakes leaves out the same parts, also when only the sub-card was played', () => {
  const s = setup();
  const g = s.start({ levels: [s.hardLevel] })!;
  s.shown(g);
  s.answer(g, 1, s.hardMum, true);
  s.answer(g, 2, s.hardKid, false);
  s.answer(g, 3, s.hard, true);
  expect(s.games.resumePosition(g)).toBeNull();
  const r = s.games.retry(g);
  if (r.kind !== 'started') throw new Error('empty');
  expect(s.shown(r.game)).toEqual([[s.hardKid]]);
});

test('closing the game drops the positions never answered, their hidden rows too', () => {
  const s = setup();
  const g = s.start({ levels: [s.hardLevel] })!;
  s.shown(g);
  s.answer(g, 1, s.hardMum, true);
  s.games.conclude(g);
  const left = s.db.all<{ position: number }>(
    'SELECT DISTINCT position FROM fc_study_plays WHERE game_uuid = ?',
    [g],
  );
  expect(left).toEqual([{ position: 1 }]);
  expect(s.games.resumePosition(g)).toBe(2);
});

test('the same part must have the level and the card status', () => {
  const s = setup();
  // the hard card is learned: in «to learn» only its easy sub-card is left, so it does not come out
  s.study.setLearnt(s.hardMum, false, true);
  const g = s.start({ levels: [s.hardLevel], status: '0' })!;
  expect(s.shown(g)).toEqual([[s.hardKid], [s.hard]]);
  const sum = s.games.setupSummary([s.deck], '0', [s.hardLevel]);
  expect(sum.cards).toEqual([
    { uuid: s.easyMum, level: s.hardLevel, child: s.hardKid },
    { uuid: s.hard, level: s.hardLevel },
  ]);
});

test('a card added after the start has another level: it is played whole', () => {
  const s = setup();
  const g = s.start({ levels: [s.hardLevel] })!;
  const mum = s.cards.addCard(s.deck, 'new', 'a')!;
  const kid = s.cards.addSubcard(mum, 'new kid', 'a')!;
  s.games.acceptNewCards(g);
  expect(s.shown(g)[3]).toEqual([mum, kid]);
});

test('the levels travel to the server with the game', () => {
  const s = setup();
  s.start({ levels: [s.hardLevel] });
  const sent = nextBatch(s.db, 200).find((m) => m.table === 'fc_games');
  expect(sent?.patch).toMatchObject({ part_levels: s.hardLevel });
});

describe('sub-cards shuffled too', () => {
  function family() {
    const s = setup();
    const mum = s.cards.addCard(s.deck, 'mum', 'a')!;
    const kids = ['a', 'b', 'c', 'd', 'e'].map((q) => s.cards.addSubcard(mum, q, 'x')!);
    const position = (g: string) =>
      s.shown(g).find((parts) => parts[0] === mum && parts.length === 6)!;
    return { ...s, mum, kids, position };
  }

  test('off: always in the order of the deck; nothing about it is sent', () => {
    const s = family();
    s.db.run('DELETE FROM outbox');
    const g = s.start()!;
    expect(s.position(g)).toEqual([s.mum, ...s.kids]);
    expect(nextBatch(s.db, 50).find((x) => x.table === 'fc_games')?.patch).not.toHaveProperty(
      'shuffle_children',
    );
  });

  test('on: the card first, its sub-cards in another order, the same every time inside a game', () => {
    const s = family();
    s.db.run('DELETE FROM outbox');
    const games = Array.from({ length: 6 }, () => s.start({ shuffleChildren: true })!);
    const orders = games.map((g) => s.position(g));
    for (const o of orders) {
      expect(o[0]).toBe(s.mum);
      expect([...o].sort()).toEqual([s.mum, ...s.kids].sort());
    }
    expect(new Set(orders.map((o) => o.join())).size).toBeGreaterThan(1);
    expect(s.position(games[0]!)).toEqual(orders[0]);
    expect(nextBatch(s.db, 50).find((x) => x.table === 'fc_games')?.patch).toMatchObject({
      shuffle_children: 1,
    });
    // the errors of that game are replayed the same way
    const at = s.shown(games[0]!).findIndex((p) => p[0] === s.mum) + 1;
    s.games.grade(games[0]!, at, s.mum, false, 'wrong');
    const again = s.games.retry(games[0]!);
    expect(again.kind === 'started' && s.games.game(again.game)!.shuffle_children).toBe(1);
  });

  test('the order is the one of the website (SHA1 in MySQL, fc_figlie_ordine)', () => {
    const game = '594c7699-010e-11f2-86b7-02fc00000001';
    const kids = {
      sweatshirt: '39c64775-ffe4-11f1-83b0-02fc00000001',
      hoodie: '39c65c08-ffe4-11f1-83b0-02fc00000001',
      hood: '39c65d91-ffe4-11f1-83b0-02fc00000001',
      pullover: '559eef07-010e-11f2-86b7-02fc00000001',
      jumper: '559fe4f3-010e-11f2-86b7-02fc00000001',
    };
    expect(childOrder(game, kids.sweatshirt)).toBe('443edb497d03e565d6bd53504d801f6dad0e5cec');
    const sorted = Object.entries(kids)
      .sort((a, b) => (childOrder(game, a[1]) < childOrder(game, b[1]) ? -1 : 1))
      .map(([w]) => w);
    expect(sorted).toEqual(['sweatshirt', 'hoodie', 'hood', 'jumper', 'pullover']);
  });
});

test('the level before and after an answer, whatever is answered later elsewhere', () => {
  const s = setup();
  const g = s.start()!;
  s.shown(g);
  expect(s.games.answerLevels(g, s.easy, false)).toBeNull();
  s.answer(g, 4, s.easy, false);
  const here = { before: s.easyLevel, after: s.games.levelOfCard(s.easy, false) };
  expect(here.after).not.toBe(here.before);
  expect(s.games.answerLevels(g, s.easy, false)).toEqual(here);
  const later = s.start()!;
  s.shown(later);
  s.answer(later, 4, s.easy, false);
  expect(s.games.answerLevels(g, s.easy, false)).toEqual(here);
});
