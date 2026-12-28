import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { upsertRow } from '@/core/sync/rows';
import { exportRows } from '@/features/pomodoro/exportFile';
import { applyFilters, NO_FILTERS } from '@/features/pomodoro/historyLogic';
import { parseMode } from '@/features/pomodoro/importFile';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectsRepo } from '@/features/projects/repo';
import { pickPrefs } from '@/features/projects/search';

import {
  decksWithoutProject,
  focusUuid,
  freeParts,
  gameProject,
  linkDeckInto,
  markFocus,
} from '../focusTime';
import { GameRepo } from '../game';
import { FlashcardsRepo } from '../repo';
import { StudyRepo } from '../study';

const NOW = '2026-12-27T20:00:00Z';

function setup() {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  let ms = 0;
  const clock = () => NOW;
  const flashcards = new FlashcardsRepo(db, clock, id);
  const projects = new ProjectsRepo(db, clock, id);
  const study = new StudyRepo(
    db,
    7,
    clock,
    id,
    () => '2026-12-27',
    () => '2026-12-27 10:00:00',
  );
  const games = new GameRepo(
    db,
    study,
    clock,
    id,
    () => ms,
    () => '2026-12-27 10:00:00',
    () => 0.5,
  );
  const pomodoro = new PomodoroRepo(db, 7, () => new Date('2026-12-27T12:00:00'), clock, id);
  const root = flashcards.createDeck({ name: 'Root' })!;
  const a = flashcards.createDeck({ name: 'Signals', parent: root })!;
  const b = flashcards.createDeck({ name: 'Networks', parent: root })!;
  flashcards.addCard(a, 'Q1', 'A1');
  flashcards.addCard(a, 'Q2', 'A2');
  flashcards.addCard(b, 'Q3', 'A3');
  const polimi = projects.create({ name: 'Polimi' })!;
  const r = games.start({ decks: [root, a, b], status: 'all', order: 'in_order' });
  if (r.kind !== 'started') throw new Error('empty');
  const game = r.game;
  const duration = db.all<{ uuid: string }>('SELECT uuid FROM fc_game_durations')[0]!.uuid;
  const focus = () =>
    db.all<{
      mode: number;
      start_time: string;
      end_time: string;
      duration_seconds: number;
      project_uuid: string | null;
      status: string;
      is_manual: number;
    }>('SELECT * FROM pomodoro_sessions WHERE mode = 2');
  const play = (sec: number) => {
    db.run('UPDATE fc_game_durations SET duration_seconds = ? WHERE uuid = ?', [sec, duration]);
    markFocus(db, duration, NOW);
  };
  const timer = (from: string, to: string | null, more: object = {}) =>
    upsertRow(db, 'pomodoro_sessions', {
      uuid: id(),
      mode: 0,
      start_time: `2026-12-27 ${from}`,
      end_time: to && `2026-12-27 ${to}`,
      status: to ? 'archiviato' : null,
      resume_time: null,
      duration_seconds: 0,
      planned_duration_min: 25,
      project_uuid: null,
      is_manual: 0,
      updated_at: NOW,
      ...more,
    });
  const wait = (s: number) => {
    ms += s * 1000;
  };
  return {
    db,
    flashcards,
    projects,
    games,
    pomodoro,
    root,
    a,
    b,
    polimi,
    game,
    duration,
    focus,
    play,
    timer,
    wait,
  };
}

test('the id of the session is the one the website computes', () => {
  expect(focusUuid('00000000-0000-4000-8000-000000000001')).toBe(
    'eb75d7fe-dc4d-53ff-8389-db55d2ee7223',
  );
});

test('the free parts of a stretch', () => {
  expect(freeParts(0, 100, [])).toEqual([[0, 100]]);
  expect(freeParts(0, 100, [[20, 40]])).toEqual([
    [0, 20],
    [40, 100],
  ]);
  expect(
    freeParts(0, 100, [
      [90, Infinity],
      [-10, 10],
      [5, 30],
    ]),
  ).toEqual([[30, 90]]);
  expect(freeParts(0, 100, [[-5, 200]])).toEqual([]);
});

describe('the time of a game is focused time', () => {
  test('under a minute nothing; then one session that grows with the game, not sent from here', () => {
    const s = setup();
    s.play(59);
    expect(s.focus()).toHaveLength(0);
    s.db.run('DELETE FROM outbox');
    s.wait(1);
    s.games.touch(s.game);
    s.wait(200);
    s.games.touch(s.game);
    const [x] = s.focus();
    expect(x).toMatchObject({
      mode: 2,
      status: 'archiviato',
      start_time: '2026-12-27 10:00:00',
      end_time: '2026-12-27 10:04:20',
      duration_seconds: 260,
      project_uuid: null,
      is_manual: 0,
    });
    s.play(600);
    expect(s.focus()).toHaveLength(1);
    expect(s.focus()[0]!.duration_seconds).toBe(600);
    const sent = s.db.all<{ tbl: string }>('SELECT DISTINCT tbl FROM outbox').map((r) => r.tbl);
    expect(sent).toEqual(['fc_game_durations']);
  });

  test('the time inside a Pomodoro is counted once', () => {
    const s = setup();
    s.timer('10:02:00', '10:05:00');
    s.play(600);
    expect(s.focus()[0]).toMatchObject({
      start_time: '2026-12-27 10:00:00',
      end_time: '2026-12-27 10:10:00',
      duration_seconds: 420,
    });
    // one paused at 10:01 covers only up to there
    s.timer('09:50:00', null, { status: 'pausa', resume_time: '2026-12-27 10:01:00' });
    s.play(601);
    expect(s.focus()[0]!.duration_seconds).toBe(361);
    // one still running covers everything: the session goes away
    s.db.run("UPDATE pomodoro_sessions SET status = NULL WHERE status = 'pausa'");
    s.play(602);
    expect(s.focus()).toHaveLength(0);
  });

  test('what he changed in the history stays', () => {
    const s = setup();
    s.play(300);
    s.db.run('UPDATE pomodoro_sessions SET project_uuid = ? WHERE mode = 2', [s.polimi]);
    s.play(400);
    expect(s.focus()[0]).toMatchObject({ project_uuid: s.polimi, duration_seconds: 400 });
    s.db.run('UPDATE pomodoro_sessions SET is_manual = 1 WHERE mode = 2');
    s.play(500);
    expect(s.focus()[0]!.duration_seconds).toBe(400);
  });
});

describe('decks always have a project', () => {
  test('asked for the whole branch; after a choice the time already played goes there', () => {
    const s = setup();
    s.play(300);
    expect(decksWithoutProject(s.db, s.game)).toEqual([{ uuid: s.root, name: 'Root' }]);
    const p = linkDeckInto(s, s.a, s.polimi)!;
    expect(s.projects.get(p)).toMatchObject({ name: 'Flashcards', parent_uuid: s.polimi });
    expect(s.focus()[0]!.project_uuid).toBe(p);
    // a linked deck below: only the other one is asked for, not the parent
    expect(decksWithoutProject(s.db, s.game)).toEqual([{ uuid: s.b, name: 'Networks' }]);
  });

  test('an old game: the time the website wrote stays as it is, only the project is given', () => {
    const s = setup();
    s.play(20000);
    // the website does not believe an old stretch with a long pause inside, and it wrote less
    s.db.run('UPDATE pomodoro_sessions SET duration_seconds = 900 WHERE mode = 2');
    // the oldest games have no order and no chosen decks: only the answers
    const cards = s.db.all<{ uuid: string }>('SELECT uuid FROM fc_study_cards ORDER BY uuid');
    s.db.run('DELETE FROM fc_study_sequence');
    s.db.run('DELETE FROM fc_study_game_decks');
    s.db.run('DELETE FROM fc_study_plays');
    s.db.run('INSERT INTO fc_study_plays (uuid, game_uuid, card_uuid) VALUES (?, ?, ?)', [
      'p1',
      s.game,
      cards[0]!.uuid,
    ]);
    const p = linkDeckInto(s, s.root, s.polimi)!;
    expect(s.focus()).toHaveLength(1);
    expect(s.focus()[0]).toMatchObject({ duration_seconds: 900, project_uuid: p });
  });

  test('a second deck in the same project gets a sub-project with its name', () => {
    const s = setup();
    const first = linkDeckInto(s, s.a, s.polimi)!;
    const second = linkDeckInto(s, s.b, s.polimi)!;
    expect(s.projects.get(second)).toMatchObject({ name: 'Networks', parent_uuid: s.polimi });
    expect(s.flashcards.linkedDeck(first)).toBe(s.a);
    // the project with most cards of the game wins
    expect(gameProject(s.db, s.game)).toBe(first);
    // the parent can be linked too: the sub-decks keep their own
    const up = linkDeckInto(s, s.root, s.polimi)!;
    expect(s.projects.get(up)!.name).toBe('Root');
    expect(s.flashcards.linkedDeck(first)).toBe(s.a);
  });

  test('a deck is of one project: moved to another, all its games go with it and are counted once', () => {
    const s = setup();
    const flash = s.projects.create({ name: 'Flashcards', parent: s.polimi })!;
    const other = s.projects.create({ name: 'Other' })!;
    s.flashcards.linkDeck(s.polimi, s.root);
    s.play(600);
    expect(s.focus()[0]!.project_uuid).toBe(s.polimi);
    // without being told to move it nothing changes
    expect(s.flashcards.linkDeck(flash, s.root)).toBe(false);
    expect(s.flashcards.deckLinkConflict(s.root, flash)).toMatchObject({ kind: 'self' });
    expect(s.flashcards.linkDeck(flash, s.root, { move: true })).toBe(true);
    expect([s.flashcards.linkedProject(s.root), s.flashcards.linkedDeck(s.polimi)]).toEqual([
      flash,
      null,
    ]);
    expect(s.focus().map((x) => [x.project_uuid, x.duration_seconds])).toEqual([[flash, 600]]);
    // taken away and then linked elsewhere: they come all the same
    s.flashcards.linkDeck(flash, null);
    expect(s.focus()[0]!.project_uuid).toBe(flash);
    expect(s.flashcards.linkDeck(other, s.root)).toBe(true);
    expect(s.focus().map((x) => x.project_uuid)).toEqual([other]);
    // a deck inside it cannot go away alone, even with move
    expect(s.flashcards.linkDeck(flash, s.a, { move: true })).toBe(false);
  });

  test('the «Flashcards» sub-project has a language: it keeps it, the deck gets its own', () => {
    const s = setup();
    const flash = s.projects.create({ name: 'Flashcards', parent: s.polimi })!;
    const languages = { ofProject: (id: string) => (id === flash ? ({} as never) : null) };
    const used = linkDeckInto({ ...s, languages }, s.root, s.polimi)!;
    expect(used).not.toBe(flash);
    expect(s.projects.get(used)!.name).toBe('Root');
  });

  test('nobody is asked without projects', () => {
    const s = setup();
    s.db.run('DELETE FROM projects');
    expect(decksWithoutProject(s.db, s.game)).toEqual([]);
  });
});

test('history, export, suggestions and recents know what it is', () => {
  const s = setup();
  s.play(300);
  linkDeckInto(s, s.a, s.polimi);
  s.timer('08:00:00', '08:25:00', { duration_seconds: 1500, project_uuid: s.polimi });
  const all = s.pomodoro.between('2026-12-27', '2026-12-27');
  const how = (h: 'timer' | 'cards') =>
    applyFilters(all, { ...NO_FILTERS, how: h }, null, s.projects.all(), '2026-12-27').map(
      (x) => x.mode,
    );
  expect(how('cards')).toEqual([2]);
  expect(how('timer')).toEqual([0]);
  expect(exportRows(s.db).map((r) => r[3])).toEqual(['Pomo', 'Flashcards']);
  expect(parseMode('Flashcards')).toBe(2);
  expect(s.pomodoro.latest()!.project_uuid).toBe(s.polimi);
  expect(s.pomodoro.recentProjects().map((r) => r.uuid)).toEqual([s.polimi]);
  expect(pickPrefs.recent(s.db)).toEqual([s.polimi]);
  // the time counts in the project's total
  expect(s.projects.totals().get(s.polimi)).toBe(1800);
});
