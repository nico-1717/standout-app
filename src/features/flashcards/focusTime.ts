import type { SqlDb } from '@/core/db/sqldb';
import { deleteRow, patchRow, upsertRow } from '@/core/sync/rows';
import { uuid5 } from '@/core/sync/uuid5';
import { childrenOf } from '@/features/projects/logic';
import type { ProjectsRepo } from '@/features/projects/repo';

import type { FlashcardsRepo } from './repo';

/*
 * The time spent playing flashcards is focused time (Nico, 27/12/2026). Every stretch of play (fc_game_durations) has a
 * session next to it in pomodoro_sessions, with mode 2: totals, waves, today's bar, the daily goal, the Plan and the
 * history count it without knowing anything about flashcards. The same rules are on the website (lib/fc_tempo.php): the
 * session's id comes from the stretch's id, so the phone writes it here at once and the server, when it receives the
 * stretch, writes the same row. For this reason it is not sent from here.
 */
export const FOCUS_MODE = 2;
export const FOCUS_MIN_SECONDS = 60;

export const focusUuid = (duration: string) => uuid5(`fc_focus|${duration.toLowerCase()}`);

/** The parts of [from, to) left free by the busy intervals (all in seconds). */
export function freeParts(
  from: number,
  to: number,
  busy: readonly (readonly [number, number])[],
): [number, number][] {
  const out: [number, number][] = [];
  let x = from;
  for (const [a, b] of [...busy].sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    if (b <= x || a >= to) continue;
    if (a > x) out.push([x, Math.min(a, to)]);
    x = Math.max(x, b);
    if (x >= to) break;
  }
  if (x < to) out.push([x, to]);
  return out;
}

/* the times are clock times without a zone: they are read and written as if they were UTC */
const secs = (stamp: string) => Math.floor(Date.parse(`${stamp.replace(' ', 'T')}Z`) / 1000);
const stampOf = (s: number) => new Date(s * 1000).toISOString().slice(0, 19).replace('T', ' ');

/** Study deck → its project, or the one of its nearest linked parent. */
export function deckProjects(db: SqlDb): Map<string, string> {
  const parent = new Map(
    db
      .all<{ uuid: string; p: string | null }>('SELECT uuid, parent_uuid AS p FROM fc_study_decks')
      .map((r) => [r.uuid, r.p]),
  );
  const link = new Map(
    db
      .all<{ d: string; p: string }>(
        `SELECT deck_uuid AS d, project_uuid AS p FROM fc_study_deck_projects
          WHERE project_uuid IN (SELECT uuid FROM projects)`,
      )
      .map((r) => [r.d, r.p]),
  );
  const out = new Map<string, string>();
  for (const id of parent.keys()) {
    let cur: string | null | undefined = id;
    for (let guard = 0; cur && guard < 100; guard++) {
      const p = link.get(cur);
      if (p) {
        out.set(id, p);
        break;
      }
      cur = parent.get(cur);
    }
  }
  return out;
}

/**
 * The decks of a study game with how many of its cards each one has. If the order is not there: the decks chosen, or those of
 * the cards answered (the oldest games).
 */
function gameDecks(db: SqlDb, game: string): { deck: string; cards: number }[] {
  const rows = db.all<{ deck: string; cards: number }>(
    `SELECT c.category_uuid AS deck, COUNT(*) AS cards
       FROM fc_study_sequence s JOIN fc_study_cards c ON c.uuid = s.card_uuid
      WHERE s.game_uuid = ? GROUP BY c.category_uuid`,
    [game],
  );
  if (rows.length) return rows;
  const chosen = db.all<{ deck: string; cards: number }>(
    'SELECT deck_uuid AS deck, 1 AS cards FROM fc_study_game_decks WHERE game_uuid = ?',
    [game],
  );
  if (chosen.length) return chosen;
  return db.all(
    `SELECT c.category_uuid AS deck, COUNT(*) AS cards
       FROM fc_study_plays s JOIN fc_study_cards c ON c.uuid = s.card_uuid
      WHERE s.game_uuid = ? GROUP BY c.category_uuid`,
    [game],
  );
}

/** The project of a game: the course's one, or the one with most cards among the linked decks (`of`, if already read). */
export function gameProject(
  db: SqlDb,
  game: string,
  of: Map<string, string> = deckProjects(db),
): string | null {
  const g = db.all<{ kind: string; course: string | null }>(
    'SELECT kind, course_uuid AS course FROM fc_games WHERE uuid = ?',
    [game],
  )[0];
  if (!g) return null;
  if (g.kind === 'vocab')
    return (
      db.all<{ p: string }>(
        `SELECT project_uuid AS p FROM fc_vocab_courses
          WHERE uuid = ? AND project_uuid IN (SELECT uuid FROM projects)`,
        [g.course],
      )[0]?.p ?? null
    );
  const weight = new Map<string, number>();
  for (const { deck, cards } of gameDecks(db, game)) {
    const p = of.get(deck);
    if (p) weight.set(p, (weight.get(p) ?? 0) + Number(cards));
  }
  return (
    [...weight].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([p]) => p)[0] ?? null
  );
}

/** Writes (or updates, or takes away) the focused session of a stretch of play. */
export function markFocus(db: SqlDb, duration: string, now: string): void {
  const d = db.all<{ game: string; start: string | null; sec: number }>(
    'SELECT game_uuid AS game, start_time AS start, duration_seconds AS sec FROM fc_game_durations WHERE uuid = ?',
    [duration],
  )[0];
  if (!d?.start) return;
  const uuid = focusUuid(duration);
  const row = db.all<{ project: string | null; hand: number }>(
    'SELECT project_uuid AS project, is_manual AS hand FROM pomodoro_sessions WHERE uuid = ?',
    [uuid],
  )[0];
  // corrected by hand in the history: it is his now
  if (row && Number(row.hand) !== 0) return;
  const sec = Math.max(0, Number(d.sec));
  if (sec < FOCUS_MIN_SECONDS && !row) return;
  const from = secs(d.start);
  const to = from + sec;
  /* the time already inside a Pomodoro stays to the Pomodoro; a paused one covers only up to its pause */
  const busy = db
    .all<{ a: string; b: string | null; status: string | null; resume: string | null }>(
      `SELECT start_time AS a, end_time AS b, status, resume_time AS resume FROM pomodoro_sessions
        WHERE mode <> ${FOCUS_MODE} AND start_time < ? AND (end_time IS NULL OR end_time > ?)`,
      [stampOf(to), d.start],
    )
    .map((s): [number, number] => [
      secs(s.a),
      s.b ? secs(s.b) : s.status === 'pausa' && s.resume ? secs(s.resume) : Infinity,
    ]);
  const free = freeParts(from, to, busy);
  const net = free.reduce((n, [a, b]) => n + b - a, 0);
  if (net < FOCUS_MIN_SECONDS) {
    if (row) deleteRow(db, 'pomodoro_sessions', uuid);
    return;
  }
  const times = {
    start_time: stampOf(free[0]![0]),
    end_time: stampOf(free[free.length - 1]![1]),
    duration_seconds: net,
    project_uuid: row?.project ?? gameProject(db, d.game),
    updated_at: now,
  };
  if (row) patchRow(db, 'pomodoro_sessions', uuid, times);
  else
    upsertRow(db, 'pomodoro_sessions', {
      uuid,
      mode: FOCUS_MODE,
      status: 'archiviato',
      resume_time: null,
      planned_duration_min: null,
      is_manual: 0,
      ...times,
    });
}

/** After a deck is linked: the time played when it had no project goes to its project. The time itself does not change. */
export function markOrphans(db: SqlDb, now: string): void {
  const orphans = new Set(
    db
      .all<{ uuid: string }>(
        `SELECT uuid FROM pomodoro_sessions WHERE mode = ${FOCUS_MODE} AND project_uuid IS NULL AND is_manual = 0`,
      )
      .map((r) => r.uuid),
  );
  if (!orphans.size) return;
  const of = deckProjects(db);
  const project = new Map<string, string | null>();
  for (const d of db.all<{ uuid: string; game: string }>(
    `SELECT uuid, game_uuid AS game FROM fc_game_durations WHERE duration_seconds >= ${FOCUS_MIN_SECONDS}`,
  )) {
    const session = focusUuid(d.uuid);
    if (!orphans.has(session)) continue;
    if (!project.has(d.game)) project.set(d.game, gameProject(db, d.game, of));
    const to = project.get(d.game);
    if (to) patchRow(db, 'pomodoro_sessions', session, { project_uuid: to, updated_at: now });
  }
}

/**
 * A language goes to another project: the time played in it goes too, if it was in the old project or in none. What was
 * corrected by hand stays (fc_tempo_collega_corso on the website: the server does the same when it receives the language).
 */
export function moveCourseTime(
  db: SqlDb,
  course: string,
  from: string | null,
  to: string,
  now: string,
): void {
  const movable = new Set(
    db
      .all<{ uuid: string }>(
        `SELECT uuid FROM pomodoro_sessions
          WHERE mode = ${FOCUS_MODE} AND is_manual = 0 AND (project_uuid IS NULL OR project_uuid = ?)`,
        [from],
      )
      .map((r) => r.uuid),
  );
  if (!movable.size) return;
  for (const d of db.all<{ uuid: string }>(
    `SELECT d.uuid FROM fc_game_durations d JOIN fc_games g ON g.uuid = d.game_uuid
      WHERE g.kind = 'vocab' AND g.course_uuid = ? AND d.duration_seconds >= ${FOCUS_MIN_SECONDS}`,
    [course],
  )) {
    const session = focusUuid(d.uuid);
    if (movable.has(session))
      patchRow(db, 'pomodoro_sessions', session, { project_uuid: to, updated_at: now });
  }
}

export interface NamedDeck {
  uuid: string;
  name: string;
}

/**
 * The decks of a study game without a project. For each one, the highest parent that has no linked decks below: one
 * choice is enough for the whole branch. Who has no projects at all is not asked.
 */
export function decksWithoutProject(db: SqlDb, game: string): NamedDeck[] {
  if (
    db.all<{ kind: string }>('SELECT kind FROM fc_games WHERE uuid = ?', [game])[0]?.kind !==
      'study' ||
    !db.all('SELECT 1 FROM projects LIMIT 1').length
  )
    return [];
  const decks = new Map(
    db
      .all<{ uuid: string; p: string | null; name: string }>(
        'SELECT uuid, parent_uuid AS p, name FROM fc_study_decks',
      )
      .map((r) => [r.uuid, r]),
  );
  const of = deckProjects(db);
  const above = new Set<string>();
  for (const id of of.keys())
    for (let cur = decks.get(id)?.p, g = 0; cur && g < 100; g++) {
      above.add(cur);
      cur = decks.get(cur)?.p;
    }
  const out = new Map<string, NamedDeck>();
  for (const { deck } of gameDecks(db, game)) {
    const first = decks.get(deck);
    if (!first || of.has(deck)) continue;
    let d = first;
    for (let g = 0; g < 100; g++) {
      const up = decks.get(d.p ?? '');
      if (!up || above.has(up.uuid)) break;
      d = up;
    }
    out.set(d.uuid, { uuid: d.uuid, name: d.name });
  }
  return [...out.values()];
}

const FLASHCARDS = 'Flashcards';

/**
 * Links a deck to a chosen project, as the website does: in its «Flashcards» sub-project (the one that is there, or a new
 * one). A project has one deck only: if that one is taken, a sub-project with the deck's name. Returns the project used.
 */
export function linkDeckInto(
  repos: { flashcards: FlashcardsRepo; projects: ProjectsRepo },
  deck: string,
  chosen: string,
): string | null {
  const { flashcards, projects } = repos;
  const project = projects.get(chosen);
  const d = flashcards.deck(deck);
  if (!project || !d) return null;
  const free = (id: string) => {
    const cur = flashcards.linkedDeck(id);
    return cur === null || cur === deck;
  };
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const child = (name: string) =>
    childrenOf(projects.all(), chosen).find((p) => same(p.name, name)) ?? null;
  const cards = same(project.name, FLASHCARDS) ? project : child(FLASHCARDS);
  let use = cards && free(cards.uuid) ? cards.uuid : null;
  const name = cards ? d.name : FLASHCARDS;
  if (!use && cards) {
    const own = child(d.name);
    if (own && free(own.uuid)) use = own.uuid;
  }
  use ??= projects.create({ name, parent: chosen, position: 'last' });
  return use && flashcards.linkDeck(use, deck, { overChildren: true }) ? use : null;
}
