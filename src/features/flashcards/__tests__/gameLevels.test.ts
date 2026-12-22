import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { nextBatch } from '@/core/sync/outbox';

import { GameRepo, type StartInput } from '../game';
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
