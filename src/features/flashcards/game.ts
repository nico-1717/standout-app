import { uuidv7 } from 'uuidv7';

import type { SqlDb } from '@/core/db/sqldb';
import { enqueue } from '@/core/sync/outbox';
import { deleteRow, patchRow, upsertRow } from '@/core/sync/rows';
import type { WireValue } from '@/core/sync/types';
import { sha1Hex } from '@/core/sync/uuid5';

import {
  advance,
  answerLetter,
  HISTORY_LENGTH,
  isKnown,
  LEVELS,
  levelOf,
  levelRank,
  needsReview,
  START_STEP,
  type Level,
  type LevelStep,
  reviewDepthSql,
} from './levels';
import { dayOf, isDue } from './due';
import { markFocus } from './focusTime';
import { cardPoints, daysSince, isLate, KNOWLEDGE_POINTS } from './knowledge';
import { localToday } from '@/features/tasks/groups';
import { stamp } from './study';

/** a che ripasso è la partita di una risposta: le giuste pesano x1, x0.5, x0.25… */
const REVIEW_DEPTH = reviewDepthSql('g');

/** Una materia (un mazzo) nello storico: i suoi numeri soltanto, senza il ramo. */
/** A card whose level changed in a game (the result page's «Levels in this game»). */
export interface LevelChange {
  target: string;
  isChild: boolean;
  /** the card of its position: «play the ones that went down» replays the whole position */
  father: string;
  position: number;
  before: Level;
  after: Level;
  up: boolean;
}

export interface SubjectRow {
  uuid: string;
  name: string;
  parent: string | null;
  color: string | null;
  archived: boolean;
  cards: number;
  learnt: number;
  ok: number;
  ko: number;
  seconds: number;
  last: string;
  /** 0–1: il massimo, fra le partite del periodo, delle posizioni risposte sulle carte del mazzo */
  completion: number;
}

/** Oltre questa pausa non si sta più giocando: il tempo non si conta (come sul sito: 5 minuti). */
export const PAUSE_MAX_SECONDS = 300;

/** Chi tiene a mente le parole imparate e i record: lo studio (StudyRepo) o un corso di lingua. */
export interface GameStore {
  learnt(): Set<string>;
  /** the cards and sub-cards marked with the star */
  favorites(): Set<string>;
  setLearnt(targetUuid: string, isChild: boolean, on: boolean): unknown;
  bumpRecord(
    kind: string,
    value: number,
    gameUuid: string | null,
    lowerWins?: boolean,
  ): { before: number | null; changed: boolean; first: boolean };
}

/** Le tabelle di un genere di partite: lo studio o un corso di lingua. */
export interface GameScope {
  kind: 'study' | 'vocab';
  /** il corso (solo lingue) */
  course: string | null;
  plays: 'fc_study_plays' | 'fc_vocab_plays';
  gameDecks: 'fc_study_game_decks' | 'fc_vocab_game_decks';
  sequence: 'fc_study_sequence' | 'fc_vocab_sequence';
  decks: 'fc_study_decks' | 'fc_vocab_decks';
  cards: 'fc_study_cards' | 'fc_vocab_cards';
  subcards: 'fc_study_subcards' | 'fc_vocab_subcards';
}

export const STUDY_SCOPE: GameScope = {
  kind: 'study',
  course: null,
  plays: 'fc_study_plays',
  gameDecks: 'fc_study_game_decks',
  sequence: 'fc_study_sequence',
  decks: 'fc_study_decks',
  cards: 'fc_study_cards',
  subcards: 'fc_study_subcards',
};

export const vocabScope = (course: string): GameScope => ({
  kind: 'vocab',
  course,
  plays: 'fc_vocab_plays',
  gameDecks: 'fc_vocab_game_decks',
  sequence: 'fc_vocab_sequence',
  decks: 'fc_vocab_decks',
  cards: 'fc_vocab_cards',
  subcards: 'fc_vocab_subcards',
});

/** Il verso di una partita di lingua: si vede la parola (w2t), la traduzione (t2w), oppure si alterna (mix). */
export type Direction = 'w2t' | 't2w' | 'mix';

/** Il verso scritto nel tipo di una partita di lingua («w2t», «mix_L»…). */
export function directionOfType(type: string): Direction {
  for (const d of ['w2t', 't2w', 'mix'] as const) if (type.startsWith(d)) return d;
  return 'w2t';
}

/** Il verso di UNA posizione: in «mix» si alterna, sempre uguale per quella partita e posizione. */
export function directionAt(type: string, gameUuid: string, position: number): 'w2t' | 't2w' {
  const d = directionOfType(type);
  if (d !== 'mix') return d;
  let h = 0;
  for (let i = 0; i < gameUuid.length; i++) h += gameUuid.charCodeAt(i);
  return (h + position) % 2 === 0 ? 'w2t' : 't2w';
}

/** which cards: all, learned, to learn, or the favourites (★: a card, or a card with a favourite sub-card) */
export type GameStatus = 'all' | '1' | '0' | 'fav';
export type GameOrder = 'in_order' | 'random';
export type Grade = 'correct' | 'wrong' | 'learnt';

export interface GameRow {
  uuid: string;
  kind: string;
  course_uuid: string | null;
  game_date: string | null;
  score: number | null;
  type: string;
  card_status: string | null;
  parent_uuid: string | null;
  total_father_words: number;
  game_order: string | null;
  total_words_with_children: number;
  max_card_uuid: string | null;
  /** the levels chosen for this game, comma separated: only the parts at these levels are played (null = all) */
  part_levels: string | null;
  /** 1 = the sub-cards come in a random order too */
  shuffle_children: number | null;
}

export interface PlayRow {
  uuid: string;
  game_uuid: string;
  card_uuid: string | null;
  child_uuid: string | null;
  correct_answer: string | null;
  user_answer: string | null;
  position: number;
  play_date: string | null;
}

/** Una risposta che non è un voto: un titolo (si legge e basta) o una carta già nota/da imparare che si guarda soltanto. */
export const isNoVote = (a: string | null): boolean =>
  a === 'Titolo' || a === 'Visione' || a === SKIPPED;
/**
 * A part (a card or a sub-card) of a level that was not chosen for this game: its row exists, so the position knows
 * its card, but it is never shown nor counted (fc_parti.php on the website).
 */
const SKIPPED = 'Fuori';
const NOT_SKIPPED = `COALESCE(user_answer, '') <> '${SKIPPED}'`;
export const isVote = (a: string | null): boolean => a === 'Correct' || a === 'Wrong';

interface AnswerRow {
  game_uuid: string;
  user_answer: string;
  retry: number;
}

function withAnswer(h: CardHistory, r: AnswerRow): CardHistory {
  const ok = r.user_answer === 'Correct';
  return {
    c: h.c + (ok ? 1 : 0),
    w: h.w + (ok ? 0 : 1),
    u: (h.u + answerLetter(ok, r.retry)).slice(-HISTORY_LENGTH),
  };
}

/**
 * Where a sub-card comes when a game shuffles them: random, but always the same inside that game, and the same on the
 * website (fc_figlie_ordine in lib/fc/fc_parti.php). The card itself ('' ) stays first.
 */
export function childOrder(gameUuid: string, child: string | null): string {
  return child ? sha1Hex(`${gameUuid}${child}`.toLowerCase()) : '';
}

export interface StartInput {
  /** i mazzi scelti, nell'ordine scelto (vuoto = tutti) */
  decks: string[];
  status: GameStatus;
  order: GameOrder;
  /** the sub-cards in a random order too (their card always comes first) */
  shuffleChildren?: boolean;
  /** solo le carte che hanno (o hanno una sottocarta a) uno di questi livelli */
  levels?: Level[];
  /** «solo le difficili»: da imparare, difficile e difficilissima; la partita è sempre mescolata e con tutte le carte */
  onlyHard?: boolean;
  /** il verso (solo lingue); senza, w2t */
  direction?: Direction;
}

export type StartOutcome = { kind: 'started'; game: string } | { kind: 'empty' };

/** I numeri di un mazzo (con il suo ramo). */
export interface DeckStat {
  levels: Record<Level, number>;
  /** carte «che sai» */
  known: number;
  total: number;
  /** carte provate ma che ancora non «sai» (la fetta «in corso» della padronanza) */
  tried: number;
  /** da ripassare: difficilissima, difficile, da imparare */
  hard: number;
  games: number;
  last: string | null;
  /** the knowledge view (knowledge.ts): the cards' points, how many answers they have, the last game's score */
  points: number;
  /** the same points with no late review, and how many cards have a late one */
  worth: number;
  late: number;
  answers: number;
  lastScore: number | null;
}

export interface CardHistory {
  c: number;
  w: number;
  u: string;
  /** the date of the last answer */
  d?: string | null;
}

export interface CardLite {
  uuid: string;
  category_uuid: string;
  question_desc: string | null;
  answer_desc: string | null;
  answer_image: string | null;
  answer_audio: string | null;
  is_father: number;
  custom_order: number;
}

/** Un campo di carta senza niente di scritto (gemella di fcv_testo_vuoto del sito). */
export function isBlankField(raw: string | null | undefined): boolean {
  const t = (raw ?? '').trim();
  if (!t) return true;
  const strip = (s: string): string => s.replace(/[\s ​-‍﻿]+/g, '');
  let doc: unknown = null;
  try {
    doc = JSON.parse(t);
  } catch {
    doc = null;
  }
  const blocks = (doc as { blocks?: unknown } | null)?.blocks;
  if (!Array.isArray(blocks)) return strip(t.replace(/<[^>]*>/g, '')) === '';
  for (const b of blocks as Record<string, unknown>[]) {
    if (!b || typeof b !== 'object') continue;
    const tipo = String(b.t ?? 'p');
    if (tipo !== 'p' && tipo !== 'li') return false;
    for (const r of (b.runs as unknown[]) ?? []) {
      if (r && typeof r === 'object' && strip(String((r as { s?: unknown }).s ?? '')) !== '')
        return false;
      if (typeof r === 'string' && strip(r) !== '') return false;
    }
  }
  return true;
}

/** Vero se questa carta padre va trattata come titolo (una domanda scritta, nessuna risposta, almeno una sottocarta). */
export function isTitleCard(
  card: {
    is_father: number;
    answer_desc: string | null;
    answer_image: string | null;
    answer_audio: string | null;
  },
  childCount: number,
): boolean {
  return (
    card.is_father === 1 &&
    childCount >= 1 &&
    isBlankField(card.answer_desc) &&
    !card.answer_image &&
    !card.answer_audio
  );
}

/**
 * Le partite di studio sul telefono. Stesse regole del sito (fc_game_start.php, fc_game.php, fc_game_retry.php,
 * fc_ripresa.php, fc_result.php): la sequenza dei padri si decide una volta sola all'avvio, le righe delle risposte nascono
 * quando si arriva alla posizione (il padre per primo, poi le sottocarte), un titolo parte già chiuso, in una partita
 * «da imparare» le parti già imparate si guardano soltanto, il punteggio è giuste / date.
 */
const GAME_COLS =
  'uuid, kind, course_uuid, game_date, score, type, card_status, parent_uuid, total_father_words, game_order, total_words_with_children, max_card_uuid, part_levels, shuffle_children';

export class GameRepo {
  /** l'ultimo istante di gioco di ogni partita, in memoria: serve a non contare le pause lunghe */
  private readonly active = new Map<string, number>();
  /** the cards' history as it was when a game on some levels began: it never changes, so it is read once */
  private atStart: { game: string; hist: Map<string, CardHistory> } | null = null;
  /** the last «what comes next» asked for (the screen asks at every drawing) */
  private lastPeek: { key: string; first: { target: string; isChild: boolean } } | null = null;

  constructor(
    private readonly db: SqlDb,
    private readonly study: GameStore,
    private readonly clock: () => string = () => new Date().toISOString(),
    private readonly newId: () => string = uuidv7,
    private readonly nowMs: () => number = () => Date.now(),
    private readonly nowStamp: () => string = () => stamp(),
    private readonly rng: () => number = Math.random,
    private readonly scope: GameScope = STUDY_SCOPE,
  ) {}

  /** Una partita di lingua? (niente titoli, le carte hanno parola e traduzione) */
  get isVocab(): boolean {
    return this.scope.kind === 'vocab';
  }

  /** Il pezzo di WHERE che tiene solo le partite di questo genere (e corso). */
  private gameCond(alias = ''): { sql: string; params: string[] } {
    const p = alias ? `${alias}.` : '';
    return this.scope.course === null
      ? { sql: `${p}kind = 'study'`, params: [] }
      : { sql: `${p}kind = 'vocab' AND ${p}course_uuid = ?`, params: [this.scope.course] };
  }

  /**
   * Only the games really played. The mistakes of a boss round are kept in a row of their own (card_status 'boss', see
   * `bossMiss`): they count for the levels of the cards, but they are not a game. Whatever lists, counts or compares
   * games goes through here; whatever reads the answers for the levels wants them all.
   */
  private playedCond(alias = ''): { sql: string; params: string[] } {
    const c = this.gameCond(alias);
    const p = alias ? `${alias}.` : '';
    return { sql: `${c.sql} AND COALESCE(${p}card_status, '') <> 'boss'`, params: c.params };
  }

  /** Le colonne di una carta, con i nomi dello studio (in lingua: la parola davanti, la traduzione dietro). */
  private get cardCols(): string {
    return this.isVocab
      ? 'uuid, category_uuid, word AS question_desc, translation AS answer_desc, image AS answer_image, NULL AS answer_audio, is_father, custom_order'
      : 'uuid, category_uuid, question_desc, answer_desc, answer_image, answer_audio, is_father, custom_order';
  }

  /** Le carte del corso (tutte quelle dello studio): il pezzo di WHERE. */
  private get cardScope(): { sql: string; params: string[] } {
    return this.scope.course === null
      ? { sql: '1 = 1', params: [] }
      : {
          sql: 'category_uuid IN (SELECT uuid FROM fc_vocab_decks WHERE course_uuid = ?)',
          params: [this.scope.course],
        };
  }

  /** Un titolo di gruppo: solo nello studio (carta padre con sottocarte, domanda scritta e risposta vuota). */
  private isTitle(c: CardLite, kids: number): boolean {
    return !this.isVocab && isTitleCard(c, kids) && !isBlankField(c.question_desc);
  }

  /* ---------------- lettura ---------------- */

  /**
   * «Due today» (the website's fc_dovute): the cards of this scope (all the study decks, or the course) to review
   * today, and the father card of each one's position (a game plays the whole position). Never due: new cards,
   * cards marked learnt, cards of an archived deck (or of an archived branch) and study titles.
   */
  dueToday(today: Date = new Date(this.nowMs())): { count: number; fathers: string[] } {
    const decks = new Map<string, { p: string | null; a: boolean }>();
    for (const r of this.db.all<{ uuid: string; parent_uuid: string | null; archived: number }>(
      `SELECT uuid, parent_uuid, archived FROM ${this.scope.decks}`,
    )) {
      decks.set(r.uuid, { p: r.parent_uuid, a: !!r.archived });
    }
    const archived = (id: string): boolean => {
      let x: string | null = id;
      for (let i = 0; x && i < 50; i++) {
        const d = decks.get(x);
        if (!d) return false;
        if (d.a) return true;
        x = d.p;
      }
      return false;
    };
    const units = new Map<string, string>(); // key => father card
    const kids = this.childrenByParent();
    for (const c of this.cardsFor([])) {
      if (archived(c.category_uuid)) continue;
      const ch = kids.get(c.uuid) ?? [];
      if (!this.isTitle(c, ch.length)) units.set(`p${c.uuid}`, c.uuid);
      for (const k of ch) units.set(`c${k}`, c.uuid);
    }
    for (const r of this.db.all<{ t: string; child: number }>(
      `SELECT DISTINCT target_uuid AS t, is_child AS child FROM fc_${this.scope.kind}_learnt`,
    )) {
      units.delete(`${r.child ? 'c' : 'p'}${r.t}`);
    }
    const state = new Map<string, LevelStep>();
    const last = new Map<string, string>();
    for (const r of this.db.all<{
      card_uuid: string | null;
      child_uuid: string | null;
      user_answer: string;
      d: string;
      retry: number;
    }>(
      `SELECT p.card_uuid, p.child_uuid, p.user_answer, substr(p.play_date, 1, 10) AS d,
              ${REVIEW_DEPTH.depth} AS retry
         FROM ${this.scope.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
        WHERE p.user_answer IN ('Correct', 'Wrong') AND p.play_date IS NOT NULL
        ORDER BY p.play_date ASC, p.rowid ASC`,
    )) {
      const key = r.child_uuid ? `c${r.child_uuid}` : r.card_uuid ? `p${r.card_uuid}` : null;
      if (!key || !units.has(key)) continue;
      state.set(
        key,
        advance(state.get(key) ?? START_STEP, answerLetter(r.user_answer === 'Correct', r.retry)),
      );
      last.set(key, r.d);
    }
    const day = dayOf(today);
    let count = 0;
    const fathers = new Set<string>();
    for (const [key, st] of state) {
      if (!isDue(st.liv, last.get(key) ?? '', day)) continue;
      count += 1;
      fathers.add(units.get(key)!);
    }
    return { count, fathers: [...fathers] };
  }

  /** A game of the cards due today (the website's fc_game_dovute.php), shuffled. */
  startDue(today: Date = new Date(this.nowMs())): StartOutcome {
    const { fathers } = this.dueToday(today);
    if (!fathers.length) return { kind: 'empty' };
    const kids = this.childrenByParent();
    const decks = [
      ...new Set(
        fathers
          .map(
            (f) =>
              this.db.all<{ d: string }>(
                `SELECT category_uuid AS d FROM ${this.scope.cards} WHERE uuid = ?`,
                [f],
              )[0]?.d,
          )
          .filter((d): d is string => !!d),
      ),
    ];
    // languages: the direction of the course's last game (whoever always plays from the translation stays there)
    const lastType = this.isVocab
      ? this.db.all<{ type: string }>(
          `SELECT type FROM fc_games WHERE kind = 'vocab' AND course_uuid = ? ORDER BY game_date DESC, rowid DESC LIMIT 1`,
          [this.scope.course!],
        )[0]?.type
      : undefined;
    const game = this.createGame(
      {
        type: this.isVocab ? (lastType ? directionOfType(lastType) : 't2w') : 'fc',
        card_status: '0',
        game_order: 'random',
        parent_uuid: null,
        fathers: fathers.length,
        total: fathers.length + fathers.reduce((n, f) => n + (kids.get(f)?.length ?? 0), 0),
      },
      decks,
      this.shuffle(fathers),
    );
    return { kind: 'started', game };
  }

  /**
   * How the levels moved in a game (as `fcv_livelli_partita` on the website): for each card answered in it, its level
   * before the game and after it (later games, reviews included, don't count). New cards stay out (a first answer is
   * neither up nor down), and so do the titles. Only the cards whose level changed. A card answered right here never
   * «went down» and a missed one never «went up»: the few changes that would say so (two mistakes, then right: to learn
   * → hard) stay out.
   */
  levelChanges(gameUuid: string): LevelChange[] {
    const here = new Map<
      string,
      { target: string; isChild: boolean; father: string; position: number }
    >();
    for (const p of this.allPlays(gameUuid)) {
      if (p.user_answer !== 'Correct' && p.user_answer !== 'Wrong') continue;
      if (p.child_uuid) {
        const father =
          p.card_uuid ??
          this.db.all<{ parent_uuid: string }>(
            `SELECT parent_uuid FROM ${this.scope.subcards} WHERE uuid = ?`,
            [p.child_uuid],
          )[0]?.parent_uuid ??
          '';
        here.set(`c${p.child_uuid}`, {
          target: p.child_uuid,
          isChild: true,
          father,
          position: p.position,
        });
      } else if (p.card_uuid) {
        here.set(`p${p.card_uuid}`, {
          target: p.card_uuid,
          isChild: false,
          father: p.card_uuid,
          position: p.position,
        });
      }
    }
    if (!here.size) return [];
    const kids = this.childrenByParent();
    const state = new Map<string, LevelStep>();
    const before = new Map<string, Level>();
    const after = new Map<string, Level>();
    const right = new Map<string, boolean>();
    const closed = new Set<string>();
    for (const r of this.db.all<{
      game_uuid: string;
      card_uuid: string | null;
      child_uuid: string | null;
      user_answer: string;
      retry: number;
    }>(
      `SELECT p.game_uuid, p.card_uuid, p.child_uuid, p.user_answer, ${REVIEW_DEPTH.depth} AS retry
         FROM ${this.scope.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
        WHERE p.user_answer IN ('Correct', 'Wrong')
        ORDER BY p.play_date ASC, p.rowid ASC`,
    )) {
      const key = r.child_uuid ? `c${r.child_uuid}` : r.card_uuid ? `p${r.card_uuid}` : null;
      if (!key || !here.has(key) || closed.has(key)) continue;
      const st = state.get(key) ?? START_STEP;
      const thisGame = r.game_uuid === gameUuid;
      if (thisGame && !before.has(key)) before.set(key, st.liv);
      // an answer of another game AFTER this one: the story of this game is over
      if (!thisGame && before.has(key)) {
        closed.add(key);
        continue;
      }
      const next = advance(st, answerLetter(r.user_answer === 'Correct', r.retry));
      state.set(key, next);
      if (thisGame) {
        after.set(key, next.liv);
        right.set(key, r.user_answer === 'Correct');
      }
    }
    const out: LevelChange[] = [];
    for (const [key, h] of here) {
      const a = before.get(key);
      const b = after.get(key);
      if (!a || !b || a === 'nuova' || a === b) continue;
      if (!h.isChild && !this.isVocab) {
        const card = this.db.all<CardLite>(`SELECT * FROM ${this.scope.cards} WHERE uuid = ?`, [
          h.target,
        ])[0];
        if (card && this.isTitle(card, kids.get(h.target)?.length ?? 0)) continue;
      }
      const up = levelRank(b) > levelRank(a);
      if (up !== right.get(key)) continue;
      out.push({ ...h, before: a, after: b, up });
    }
    // the ones that went down first (they are the ones to fix), then the game's order
    return out.sort((x, y) => Number(x.up) - Number(y.up) || x.position - y.position);
  }

  game(uuid: string): GameRow | null {
    const c = this.gameCond();
    return (
      this.db.all<GameRow>(`SELECT ${GAME_COLS} FROM fc_games WHERE uuid = ? AND ${c.sql}`, [
        uuid,
        ...c.params,
      ])[0] ?? null
    );
  }

  /** Le partite, dalla più recente. */
  games(): GameRow[] {
    const c = this.playedCond();
    return this.db.all<GameRow>(
      `SELECT ${GAME_COLS} FROM fc_games WHERE ${c.sql} ORDER BY game_date DESC, rowid DESC`,
      c.params,
    );
  }

  /* ---- the gaps ----
     Merging or deleting a card takes it out of the games already started: a gap stays at its position. The game used to
     take the gap for its end and show the results, and then the History said «Unfinished» (Nico, 25/12/2026). A gap is
     skipped; once passed it counts as done, so the numbers reach the end. The same rule as fc_posti() on the website. */

  /** The positions that exist: in the sequence, or with answers. Two `?`, both the game. */
  private get placesSql(): string {
    return `(SELECT position FROM ${this.scope.sequence} WHERE game_uuid = ? UNION SELECT position FROM ${this.scope.plays} WHERE game_uuid = ?)`;
  }

  /** The number of the last position (0 = a game without its list of cards). */
  totalPositions(gameUuid: string): number {
    return Number(
      this.db.all<{ n: number | null }>(
        `SELECT MAX(position) AS n FROM ${this.placesSql}
          WHERE EXISTS (SELECT 1 FROM ${this.scope.sequence} WHERE game_uuid = ?)`,
        [gameUuid, gameUuid, gameUuid],
      )[0]?.n ?? 0,
    );
  }

  /** The first position that exists from `from` on (null = the game ends before). */
  nextPosition(gameUuid: string, from: number): number | null {
    return (
      this.db.all<{ p: number | null }>(
        `SELECT MIN(position) AS p FROM ${this.placesSql} WHERE position >= ?`,
        [gameUuid, gameUuid, from],
      )[0]?.p ?? null
    );
  }

  /** The last position that exists up to `from` (null = none before). */
  previousPosition(gameUuid: string, from: number): number | null {
    return (
      this.db.all<{ p: number | null }>(
        `SELECT MAX(position) AS p FROM ${this.placesSql} WHERE position BETWEEN 1 AND ?`,
        [gameUuid, gameUuid, from],
      )[0]?.p ?? null
    );
  }

  /**
   * Opens the position asked for, or the first card after it when there is a gap; at the end, a card left behind. The
   * position opened, or null: there is nothing left to play.
   */
  openPosition(gameUuid: string, requested: number): number | null {
    let p = this.nextPosition(gameUuid, this.effectivePosition(gameUuid, requested));
    while (p !== null) {
      if (this.ensurePosition(gameUuid, p)) return p;
      p = this.nextPosition(gameUuid, p + 1);
    }
    const left = this.resumePosition(gameUuid);
    return left !== null && left < requested && this.ensurePosition(gameUuid, left) ? left : null;
  }

  /** Le righe di risposta di una posizione: il padre per primo, poi le sottocarte nel loro ordine. */
  plays(gameUuid: string, position: number): PlayRow[] {
    return this.rows(gameUuid, position).filter((p) => p.user_answer !== SKIPPED);
  }

  /** The same with the parts left out of this game (`SKIPPED`). */
  private rows(gameUuid: string, position: number): PlayRow[] {
    const rows = this.db.all<PlayRow>(
      `SELECT p.uuid, p.game_uuid, p.card_uuid, p.child_uuid, p.correct_answer, p.user_answer, p.position, p.play_date
         FROM ${this.scope.plays} p LEFT JOIN ${this.scope.subcards} s ON s.uuid = p.child_uuid
        WHERE p.game_uuid = ? AND p.position = ?
        ORDER BY (p.child_uuid IS NOT NULL) ASC, s.custom_order ASC, p.rowid ASC`,
      [gameUuid, position],
    );
    if (rows.length < 3 || !this.shufflesChildren(gameUuid)) return rows;
    const key = new Map(rows.map((r) => [r, childOrder(gameUuid, r.child_uuid)]));
    return rows.sort((a, b) => (key.get(a)! < key.get(b)! ? -1 : 1));
  }

  private shufflesChildren(gameUuid: string): boolean {
    return (
      this.db.all<{ shuffle_children: number | null }>(
        'SELECT shuffle_children FROM fc_games WHERE uuid = ?',
        [gameUuid],
      )[0]?.shuffle_children === 1
    );
  }

  /**
   * The level a card had just before and just after its answer in this game (as `fcv_stats_risposte` on the website):
   * what an answered card shows. Null when it has no answer here. Answers given later, elsewhere, don't count.
   */
  answerLevels(
    gameUuid: string,
    target: string,
    isChild: boolean,
  ): { before: Level; after: Level } | null {
    let h: CardHistory = { c: 0, w: 0, u: '' };
    for (const r of this.answersOf(target, isChild)) {
      const next = withAnswer(h, r);
      if (r.game_uuid === gameUuid)
        return { before: levelOf(h.c, h.w, h.u), after: levelOf(next.c, next.w, next.u) };
      h = next;
    }
    return null;
  }

  /**
   * Il colore della categoria della carta in una posizione (f2Colore del sito): l'accento della partita (la linea,
   * l'anello, l'orologio, l'ascolto). Null se la categoria non ha un colore valido.
   */
  accentAt(gameUuid: string, position: number): string | null {
    const r = this.db.all<{ color: string | null }>(
      `SELECT d.color FROM ${this.scope.plays} p
         JOIN ${this.scope.cards} c ON c.uuid = p.card_uuid
         JOIN ${this.scope.decks} d ON d.uuid = c.category_uuid
        WHERE p.game_uuid = ? AND p.position = ? LIMIT 1`,
      [gameUuid, position],
    )[0];
    const c = r?.color ?? '';
    return /^#[0-9a-fA-F]{6}$/.test(c) ? c : null;
  }

  allPlays(gameUuid: string): PlayRow[] {
    return this.db.all<PlayRow>(
      `SELECT uuid, game_uuid, card_uuid, child_uuid, correct_answer, user_answer, position, play_date
         FROM ${this.scope.plays} WHERE game_uuid = ? AND ${NOT_SKIPPED}
        ORDER BY position ASC, rowid ASC`,
      [gameUuid],
    );
  }

  gameDecks(gameUuid: string): string[] {
    return this.db
      .all<{ deck_uuid: string }>(
        `SELECT deck_uuid FROM ${this.scope.gameDecks} WHERE game_uuid = ? ORDER BY category_order, rowid`,
        [gameUuid],
      )
      .map((r) => r.deck_uuid);
  }

  /** Quante volte ci si è messi a giocare questa partita (le sessioni, «Sessioni» nello storico del sito). */
  sessionCount(gameUuid: string): number {
    return (
      this.db.all<{ n: number }>(
        'SELECT COUNT(*) AS n FROM fc_game_durations WHERE game_uuid = ?',
        [gameUuid],
      )[0]?.n ?? 0
    );
  }

  /** Il tempo giocato in tutto, in secondi. */
  playedSeconds(gameUuid: string): number {
    return Number(
      this.db.all<{ t: number | null }>(
        'SELECT SUM(duration_seconds) AS t FROM fc_game_durations WHERE game_uuid = ?',
        [gameUuid],
      )[0]?.t ?? 0,
    );
  }

  /* ---------------- storia delle carte e livelli ---------------- */

  /**
   * Per ogni carta (chiave `p<uuid>`) e carta figlia (`c<uuid>`): giuste, sbagliate e storia recente (i ripassi in minuscolo).
   * `at` = as they were when that game began (its own answers and the later ones don't count).
   */
  histories(at?: { game: string; date: string }): Map<string, CardHistory> {
    const out = new Map<string, CardHistory>();
    const rows = this.db.all<{
      card_uuid: string | null;
      child_uuid: string | null;
      user_answer: string;
      retry: number;
      play_date: string | null;
    }>(
      `SELECT p.card_uuid, p.child_uuid, p.user_answer, p.play_date, ${REVIEW_DEPTH.depth} AS retry
         FROM ${this.scope.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
        WHERE p.user_answer IN ('Correct', 'Wrong')${this.isVocab ? ' AND g.course_uuid = ?' : ''}${
          at ? ' AND COALESCE(p.play_date, g.game_date) <= ? AND p.game_uuid <> ?' : ''
        }
        ORDER BY p.play_date ASC, p.rowid ASC`,
      [...(this.isVocab ? [this.scope.course!] : []), ...(at ? [at.date, at.game] : [])],
    );
    for (const r of rows) {
      const key = r.child_uuid ? `c${r.child_uuid}` : r.card_uuid ? `p${r.card_uuid}` : null;
      if (!key) continue;
      const h = out.get(key) ?? { c: 0, w: 0, u: '' };
      const ok = r.user_answer === 'Correct';
      if (ok) h.c += 1;
      else h.w += 1;
      h.u = (h.u + answerLetter(ok, r.retry)).slice(-HISTORY_LENGTH);
      h.d = r.play_date;
      out.set(key, h);
    }
    return out;
  }

  /**
   * Quante carte «le sai» sono diventate tali in ogni giorno (come `fcv_conosciute` del sito): per ogni carta il primo
   * giorno in cui il tastino «imparata» o la storia delle risposte la porta a «la sai», il più presto dei due.
   * I titoli non contano. Serve alla previsione di fine e alla proiezione dell'apprendimento.
   */
  knownByDay(): { date: string; count: number }[] {
    const units = new Set<string>();
    const kids = this.childrenByParent();
    for (const c of this.cardsFor([])) {
      const ch = kids.get(c.uuid) ?? [];
      if (!this.isTitle(c, ch.length)) units.add(`p${c.uuid}`);
      for (const k of ch) units.add(`c${k}`);
    }
    const tapped = new Map<string, string>();
    for (const r of this.db.all<{ t: string; d: string | null }>(
      `SELECT target_uuid AS t, MIN(learnt_date) AS d FROM fc_${this.scope.kind}_learnt GROUP BY target_uuid`,
    )) {
      if (r.d) tapped.set(r.t, r.d.slice(0, 10));
    }
    const state = new Map<string, LevelStep>();
    const first = new Map<string, string>();
    for (const r of this.db.all<{
      card_uuid: string | null;
      child_uuid: string | null;
      user_answer: string;
      d: string;
      retry: number;
    }>(
      `SELECT p.card_uuid, p.child_uuid, p.user_answer, substr(p.play_date, 1, 10) AS d,
              ${REVIEW_DEPTH.depth} AS retry
         FROM ${this.scope.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
        WHERE p.user_answer IN ('Correct', 'Wrong') AND p.play_date IS NOT NULL${
          this.isVocab ? ' AND g.course_uuid = ?' : ''
        }
        ORDER BY p.play_date ASC, p.rowid ASC`,
      this.isVocab ? [this.scope.course!] : [],
    )) {
      const key = r.child_uuid ? `c${r.child_uuid}` : r.card_uuid ? `p${r.card_uuid}` : null;
      if (!key || !units.has(key)) continue;
      const st = advance(
        state.get(key) ?? START_STEP,
        answerLetter(r.user_answer === 'Correct', r.retry),
      );
      state.set(key, st);
      if (isKnown(st.liv, st.n) && !first.has(key)) first.set(key, r.d);
    }
    const days = new Map<string, number>();
    for (const key of units) {
      const a = tapped.get(key.slice(1));
      const b = first.get(key);
      const when = a && b ? (a < b ? a : b) : (a ?? b);
      if (when) days.set(when, (days.get(when) ?? 0) + 1);
    }
    return [...days.entries()].sort().map(([date, count]) => ({ date, count }));
  }

  /**
   * Quanto sei veloce per mazzo: i secondi medi per carta delle partite di quel mazzo (`catSpeedPoints` del sito).
   * Una partita sta in un mazzo se tutte le sue carte stanno in uno solo, o se ne ha scelto uno solo. Contano le partite con
   * almeno 2 carte e fra 0 e 10 minuti a carta (oltre sono quasi di sicuro lasciate aperte). Servono 3 partite per mazzo.
   */
  speedByDeck(): { deck: string; spc: number; games: number }[] {
    const byDeck = new Map<string, number[]>();
    for (const r of this.speedPoints()) byDeck.set(r.deck, [...(byDeck.get(r.deck) ?? []), r.spc]);
    return [...byDeck.entries()]
      .filter(([, v]) => v.length >= 3)
      .map(([deck, v]) => ({
        deck,
        spc: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10,
        games: v.length,
      }))
      .sort((a, b) => a.spc - b.spc || (a.deck < b.deck ? -1 : 1));
  }

  /**
   * Un punto per partita: il mazzo, il giorno (quello del primo tempo registrato), i secondi per carta e quante carte.
   * Valgono le regole di `speedByDeck` (un mazzo solo, almeno 2 carte, fra 0 e 10 minuti a carta), in ordine di giorno.
   */
  speedPoints(): { deck: string; d: string; spc: number; cards: number }[] {
    const cond = this.gameCond('g');
    const decksOf = new Map<string, Set<string>>();
    for (const r of this.db.all<{ game: string; deck: string }>(
      `SELECT DISTINCT p.game_uuid AS game, c.category_uuid AS deck
         FROM ${this.scope.plays} p JOIN ${this.scope.cards} c ON c.uuid = p.card_uuid
         JOIN fc_games g ON g.uuid = p.game_uuid WHERE ${cond.sql}`,
      cond.params,
    )) {
      const set = decksOf.get(r.game) ?? new Set<string>();
      set.add(r.deck);
      decksOf.set(r.game, set);
    }
    const chosen = new Map<string, string[]>();
    for (const r of this.db.all<{ game: string; deck: string }>(
      `SELECT gd.game_uuid AS game, gd.deck_uuid AS deck FROM ${this.scope.gameDecks} gd`,
    )) {
      chosen.set(r.game, [...(chosen.get(r.game) ?? []), r.deck]);
    }
    const out: { deck: string; d: string; spc: number; cards: number }[] = [];
    for (const r of this.db.all<{ game: string; cards: number; secs: number; day: string | null }>(
      `SELECT g.uuid AS game,
              (SELECT COUNT(*) FROM ${this.scope.plays} p WHERE p.game_uuid = g.uuid) AS cards,
              (SELECT COALESCE(SUM(d.duration_seconds), 0) FROM fc_game_durations d WHERE d.game_uuid = g.uuid) AS secs,
              (SELECT MIN(substr(d.start_time, 1, 10)) FROM fc_game_durations d WHERE d.game_uuid = g.uuid) AS day
         FROM fc_games g WHERE ${cond.sql}`,
      cond.params,
    )) {
      const own = decksOf.get(r.game);
      const deck =
        own?.size === 1
          ? [...own][0]
          : chosen.get(r.game)?.length === 1
            ? chosen.get(r.game)![0]
            : null;
      if (!deck || r.cards < 2 || r.secs <= 0) continue;
      const spc = r.secs / r.cards;
      if (spc <= 0 || spc >= 600) continue;
      out.push({ deck, d: r.day ?? '', spc, cards: r.cards });
    }
    return out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  }

  /** Il livello di una carta (`p<uuid>`) o carta figlia (`c<uuid>`). */
  levelOfKey(key: string, hist: Map<string, CardHistory> = this.histories()): Level {
    const h = hist.get(key) ?? { c: 0, w: 0, u: '' };
    return levelOf(h.c, h.w, h.u);
  }

  /**
   * Il livello di una sola carta (o carta figlia), senza rileggere tutta la storia: serve ai richiami «sale/scende di
   * livello» dopo ogni voto. Stessa regola di `histories()`, ma sulle sole risposte di quella carta.
   */
  levelOfCard(target: string, isChild: boolean): Level {
    const start: CardHistory = { c: 0, w: 0, u: '' };
    const h = this.answersOf(target, isChild).reduce(withAnswer, start);
    return levelOf(h.c, h.w, h.u);
  }

  /** Every right or wrong answer of a card, from the oldest. */
  private answersOf(target: string, isChild: boolean): AnswerRow[] {
    return this.db.all<AnswerRow>(
      `SELECT p.game_uuid, p.user_answer, ${REVIEW_DEPTH.depth} AS retry
         FROM ${this.scope.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
        WHERE p.${isChild ? 'child_uuid' : 'card_uuid'} = ? AND p.user_answer IN ('Correct', 'Wrong')${
          this.isVocab ? ' AND g.course_uuid = ?' : ''
        }
        ORDER BY p.play_date ASC, p.rowid ASC`,
      this.isVocab ? [target, this.scope.course!] : [target],
    );
  }

  /** Quante righe (carta + sottocarte) ha ogni posizione della sequenza, dalla 1: per l'anello doppio del tracciato. */
  cardsPerPosition(gameUuid: string): number[] {
    const seq = this.db.all<{ position: number; card_uuid: string }>(
      `SELECT position, card_uuid FROM ${this.scope.sequence} WHERE game_uuid = ? ORDER BY position ASC`,
      [gameUuid],
    );
    const kids = this.childrenByParent();
    const skipped = this.skippedParts(
      gameUuid,
      seq.map((r) => r.card_uuid),
      kids,
    );
    const out: number[] = [];
    for (const r of seq) {
      const keys = [`p${r.card_uuid}`, ...(kids.get(r.card_uuid) ?? []).map((k) => `c${k}`)];
      out[r.position - 1] = Math.max(1, keys.filter((k) => !skipped.has(k)).length);
    }
    for (let i = 0; i < out.length; i++) out[i] ??= 1;
    return out;
  }

  /**
   * I numeri di ogni mazzo, con tutto quello che ha sotto (come `fcm_numeri` del sito): le carte per livello (i titoli non
   * contano), quante «le sai» (tastino o livello), le partite giocate sul mazzo o su uno sopra, l'ultima, e le carte da
   * ripassare (difficilissima, difficile, da imparare).
   */
  deckStats(): Map<string, DeckStat> {
    const decks = this.db.all<{ uuid: string; parent_uuid: string | null }>(
      this.isVocab
        ? 'SELECT uuid, parent_uuid FROM fc_vocab_decks WHERE course_uuid = ?'
        : 'SELECT uuid, parent_uuid FROM fc_study_decks',
      this.isVocab ? [this.scope.course!] : [],
    );
    const own = new Map<
      string,
      {
        levels: Record<string, number>;
        known: number;
        tried: number;
        points: number;
        worth: number;
        late: number;
        answers: number;
      }
    >();
    const empty = () => ({
      levels: Object.fromEntries(LEVELS.map((l) => [l, 0])),
      known: 0,
      tried: 0,
      points: 0,
      worth: 0,
      late: 0,
      answers: 0,
    });
    const today = localToday();
    for (const d of decks) own.set(d.uuid, empty());
    const hist = this.histories();
    const tap = this.study.learnt();
    const kids = this.childrenByParent();
    const count = (deck: string, key: string, uuid: string): void => {
      const o = own.get(deck);
      if (!o) return;
      const h = hist.get(key);
      const level = this.levelOfKey(key, hist);
      o.levels[level] = (o.levels[level] ?? 0) + 1;
      const days = daysSince(h?.d, today);
      o.points += cardPoints(level, days);
      o.worth += KNOWLEDGE_POINTS[level] ?? 0;
      if (isLate(level, days)) o.late += 1;
      o.answers += (h?.c ?? 0) + (h?.w ?? 0);
      if (isKnown(level, (h?.c ?? 0) + (h?.w ?? 0)) || tap.has(uuid)) o.known += 1;
      else if (level !== 'nuova') o.tried += 1;
    };
    for (const c of this.cardsFor([])) {
      const ch = kids.get(c.uuid) ?? [];
      if (!this.isTitle(c, ch.length)) {
        count(c.category_uuid, `p${c.uuid}`, c.uuid);
      }
      for (const k of ch) count(c.category_uuid, `c${k}`, k);
    }

    // le partite: radici soltanto (un ripasso fa parte della sua partita)
    const games = new Map<
      string,
      { ids: Set<string>; last: string | null; score: number | null }
    >();
    /* only real games are counted (not reviews), but «the last time» is the last answer given in any of them,
       reviews and resumed games included (as fc_decks.php: a game continued or reviewed yesterday must not say
       «not played for 10 days»); the last score is that game's */
    for (const r of this.db.all<{
      deck: string;
      id: string;
      parent: string | null;
      date: string | null;
      done: string | null;
      score: number | null;
    }>(
      `SELECT gd.deck_uuid AS deck, g.uuid AS id, g.parent_uuid AS parent, g.game_date AS date,
              g.score AS score,
              (SELECT MAX(p.play_date) FROM ${this.scope.plays} p
                WHERE p.game_uuid = g.uuid AND p.user_answer IN ('Correct', 'Wrong')) AS done
         FROM ${this.scope.gameDecks} gd JOIN fc_games g ON g.uuid = gd.game_uuid
        WHERE ${this.playedCond('g').sql}`,
      this.playedCond('g').params,
    )) {
      const e = games.get(r.deck) ?? { ids: new Set<string>(), last: null, score: null };
      if (!r.parent) e.ids.add(r.id);
      const when = r.done && (!r.date || r.done > r.date) ? r.done : r.date;
      if (when && (!e.last || when > e.last)) {
        e.last = when;
        e.score = r.score === null ? null : Number(r.score);
      }
      games.set(r.deck, e);
    }

    const parentOf = new Map(decks.map((d) => [d.uuid, d.parent_uuid]));
    const out = new Map<string, DeckStat>();
    for (const d of decks) {
      out.set(d.uuid, {
        levels: Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>,
        known: 0,
        tried: 0,
        total: 0,
        hard: 0,
        games: 0,
        last: null,
        points: 0,
        worth: 0,
        late: 0,
        answers: 0,
        lastScore: null,
      });
    }
    const gameSets = new Map<string, Set<string>>();
    for (const d of decks) gameSets.set(d.uuid, new Set());
    // ogni mazzo somma il proprio ramo: si sale dagli antenati
    for (const d of decks) {
      const o = own.get(d.uuid)!;
      const g = games.get(d.uuid);
      let up: string | null = d.uuid;
      let guard = 0;
      while (up && guard++ < 40) {
        const t = out.get(up);
        if (!t) break;
        for (const l of LEVELS) t.levels[l] += o.levels[l] ?? 0;
        t.known += o.known;
        t.tried += o.tried;
        t.points += o.points;
        t.worth += o.worth;
        t.late += o.late;
        t.answers += o.answers;
        if (g) {
          for (const id of g.ids) gameSets.get(up)!.add(id);
          if (g.last && (!t.last || g.last > t.last)) {
            t.last = g.last;
            t.lastScore = g.score;
          }
        }
        up = parentOf.get(up) ?? null;
      }
      // …e le partite di un mazzo che lo contiene contano anche per lui
      up = parentOf.get(d.uuid) ?? null;
      guard = 0;
      const t = out.get(d.uuid)!;
      while (up && guard++ < 40) {
        const above = games.get(up);
        if (above) {
          for (const id of above.ids) gameSets.get(d.uuid)!.add(id);
          if (above.last && (!t.last || above.last > t.last)) {
            t.last = above.last;
            t.lastScore = above.score;
          }
        }
        up = parentOf.get(up) ?? null;
      }
    }
    for (const [id, t] of out) {
      t.total = LEVELS.reduce((n, l) => n + t.levels[l], 0);
      t.hard = LEVELS.filter(needsReview).reduce((n, l) => n + t.levels[l], 0);
      t.games = gameSets.get(id)!.size;
    }
    return out;
  }

  /** Dice se una carta passa il filtro «imparate / da imparare» (per l'elenco delle carte di un mazzo). */
  cardFilter(status: GameStatus): (c: CardLite) => boolean {
    return this.statusFilter(status, this.childrenByParent());
  }

  /** Il livello di ogni carta (chiave: uuid); i titoli dei gruppi non ne hanno. */
  cardLevels(cards: CardLite[]): Map<string, Level> {
    const hist = this.histories();
    const kids = this.childrenByParent();
    const out = new Map<string, Level>();
    for (const c of cards) {
      if (this.isTitle(c, kids.get(c.uuid)?.length ?? 0)) continue;
      out.set(c.uuid, this.levelOfKey(`p${c.uuid}`, hist));
    }
    return out;
  }

  /** Il livello di ogni carta figlia (`c<uuid>`), per l'elenco del mazzo. */
  childLevels(uuids: string[]): Map<string, Level> {
    const hist = this.histories();
    return new Map(uuids.map((u) => [u, this.levelOfKey(`c${u}`, hist)]));
  }

  /* ---------------- serie e record ---------------- */

  /** La serie di una partita: giuste di fila adesso, la serie più lunga e le risposte date (`fcv_serie_partita`). */
  streak(gameUuid: string): { current: number; best: number; answers: number } {
    let current = 0;
    let best = 0;
    let answers = 0;
    for (const r of this.db.all<{ a: string }>(
      `SELECT user_answer AS a FROM ${this.scope.plays}
        WHERE game_uuid = ? AND user_answer IN ('Correct', 'Wrong') ORDER BY play_date ASC, rowid ASC`,
      [gameUuid],
    )) {
      answers += 1;
      if (r.a === 'Correct') {
        current += 1;
        if (current > best) best = current;
      } else current = 0;
    }
    return { current, best, answers };
  }

  /** Un record da battere (`veloce` vince il più basso). Serve ai checkpoint: ritorna se è migliorato e il valore di prima. */
  bumpRecord(
    kind: string,
    value: number,
    gameUuid: string,
    lowerWins = false,
  ): { before: number | null; changed: boolean; first: boolean } {
    return this.study.bumpRecord(kind, value, gameUuid, lowerWins);
  }

  /**
   * Salva la serie migliore della partita come record «combo» (se è migliore di quello che c'è). Come il sito, il valore non
   * supera le risposte date.
   */
  saveCombo(gameUuid: string): { value: number; changed: boolean; first: boolean } {
    const s = this.streak(gameUuid);
    const value = Math.min(s.best, s.answers);
    if (value <= 0) return { value: 0, changed: false, first: false };
    const r = this.study.bumpRecord('combo', value, gameUuid);
    return { value, changed: r.changed && !r.first, first: r.first };
  }

  /* ---------------- attività e materie (storico) ---------------- */

  /** Carte risposte (giuste o sbagliate) per giorno, fra `from` e `to` (AAAA-MM-GG, vuoti = senza limite). */
  answersByDay(from = '', to = ''): Map<string, number> {
    const c = this.playedCond('g');
    const params: string[] = [...c.params];
    let sql = `SELECT substr(p.play_date, 1, 10) AS d, COUNT(*) AS n
         FROM ${this.scope.plays} p JOIN fc_games g ON g.uuid = p.game_uuid
        WHERE ${c.sql} AND p.user_answer IN ('Correct', 'Wrong') AND p.play_date IS NOT NULL`;
    if (from) {
      sql += ' AND substr(p.play_date, 1, 10) >= ?';
      params.push(from);
    }
    if (to) {
      sql += ' AND substr(p.play_date, 1, 10) <= ?';
      params.push(to);
    }
    sql += ' GROUP BY d ORDER BY d';
    return new Map(
      this.db.all<{ d: string; n: number }>(sql, params).map((r) => [r.d, Number(r.n)]),
    );
  }

  /**
   * Le materie (i mazzi) con i loro numeri soltanto, senza il ramo (`pickSubjects` li somma): carte, imparate, giuste e
   * sbagliate nel periodo, secondi, ultima volta e completamento (il massimo del periodo). Ogni risposta va al mazzo della
   * sua carta (la sottocarta a quello del padre), non ai mazzi della partita. Il tempo è registrato per partita: si divide
   * fra i mazzi in proporzione alle risposte date in quella partita.
   */
  subjectRows(from = '', to = ''): SubjectRow[] {
    const rows = new Map<string, SubjectRow>();
    for (const d of this.db.all<{
      uuid: string;
      name: string;
      parent_uuid: string | null;
      color: string | null;
      archived: number;
    }>(
      `SELECT uuid, name, parent_uuid, color, archived FROM ${this.scope.decks}${
        this.isVocab ? ' WHERE course_uuid = ?' : ''
      } ORDER BY name`,
      this.isVocab ? [this.scope.course!] : [],
    )) {
      rows.set(d.uuid, {
        uuid: d.uuid,
        name: d.name,
        parent: d.parent_uuid,
        color: d.color,
        archived: d.archived === 1,
        cards: 0,
        learnt: 0,
        ok: 0,
        ko: 0,
        seconds: 0,
        last: '',
        completion: 0,
      });
    }
    const learnt = this.study.learnt();
    for (const c of this.db.all<{ uuid: string; deck: string }>(
      `SELECT uuid, category_uuid AS deck FROM ${this.scope.cards}`,
    )) {
      const r = rows.get(c.deck);
      if (!r) continue;
      r.cards += 1;
      if (learnt.has(c.uuid)) r.learnt += 1;
    }

    const gc = this.playedCond('g');
    const join = `FROM ${this.scope.plays} p
         JOIN fc_games g ON g.uuid = p.game_uuid
         LEFT JOIN ${this.scope.cards} c ON c.uuid = p.card_uuid
         LEFT JOIN ${this.scope.subcards} s ON s.uuid = p.child_uuid
         LEFT JOIN ${this.scope.cards} cp ON cp.uuid = s.parent_uuid
        WHERE ${gc.sql} AND p.user_answer IN ('Correct', 'Wrong')`;
    const perGame = new Map<string, Map<string, number>>();
    const range: string[] = [];
    const rangeParams: string[] = [];
    if (from) {
      range.push('substr(p.play_date, 1, 10) >= ?');
      rangeParams.push(from);
    }
    if (to) {
      range.push('substr(p.play_date, 1, 10) <= ?');
      rangeParams.push(to);
    }
    for (const r of this.db.all<{
      game: string;
      deck: string | null;
      ok: number;
      ko: number;
      pos: number;
    }>(
      `SELECT p.game_uuid AS game, COALESCE(c.category_uuid, cp.category_uuid) AS deck,
              SUM(p.user_answer = 'Correct') AS ok, SUM(p.user_answer = 'Wrong') AS ko,
              COUNT(DISTINCT p.position) AS pos
         ${join}${range.length ? ` AND ${range.join(' AND ')}` : ''}
        GROUP BY p.game_uuid, deck`,
      [...gc.params, ...rangeParams],
    )) {
      const d = r.deck ? rows.get(r.deck) : undefined;
      if (!d) continue;
      d.ok += Number(r.ok);
      d.ko += Number(r.ko);
      const m = perGame.get(r.game) ?? new Map<string, number>();
      m.set(d.uuid, Number(r.ok) + Number(r.ko));
      perGame.set(r.game, m);
      if (d.cards > 0) d.completion = Math.max(d.completion, Math.min(1, Number(r.pos) / d.cards));
    }

    for (const r of this.db.all<{ game: string; s: number }>(
      `SELECT game_uuid AS game, SUM(duration_seconds) AS s FROM fc_game_durations
        WHERE start_time IS NOT NULL${from ? ' AND substr(start_time, 1, 10) >= ?' : ''}${
          to ? ' AND substr(start_time, 1, 10) <= ?' : ''
        } GROUP BY game_uuid`,
      [...(from ? [from] : []), ...(to ? [to] : [])],
    )) {
      const decks = perGame.get(r.game);
      if (!decks) continue;
      let total = 0;
      for (const n of decks.values()) total += n;
      if (total <= 0) continue;
      for (const [deck, n] of decks)
        rows.get(deck)!.seconds += Math.round((Number(r.s) * n) / total);
    }

    for (const r of this.db.all<{ deck: string | null; last: string }>(
      `SELECT COALESCE(c.category_uuid, cp.category_uuid) AS deck, MAX(p.play_date) AS last
         ${join} GROUP BY deck`,
      gc.params,
    )) {
      const d = r.deck ? rows.get(r.deck) : undefined;
      if (d) d.last = r.last;
    }
    return [...rows.values()];
  }

  /** Quante carte sono «padroneggiate» adesso (livello la_sai, o facile dalla terza risposta; i titoli non contano). */
  mastered(): number {
    const hist = this.histories();
    const kids = this.childrenByParent();
    const titles = new Set<string>();
    for (const c of this.cardsFor([])) {
      if (this.isTitle(c, kids.get(c.uuid)?.length ?? 0)) {
        titles.add(`p${c.uuid}`);
      }
    }
    let n = 0;
    for (const [key, h] of hist) {
      if (titles.has(key)) continue;
      if (isKnown(this.levelOfKey(key, hist), h.c + h.w)) n += 1;
    }
    return n;
  }

  /* ---------------- avvio ---------------- */

  private cardsFor(deckUuids: string[]): CardLite[] {
    const cols = this.cardCols;
    if (!deckUuids.length) {
      const sc = this.cardScope;
      return this.db.all<CardLite>(
        `SELECT ${cols} FROM ${this.scope.cards} WHERE ${sc.sql}`,
        sc.params,
      );
    }
    const out: CardLite[] = [];
    for (let i = 0; i < deckUuids.length; i += 400) {
      const part = deckUuids.slice(i, i + 400);
      out.push(
        ...this.db.all<CardLite>(
          `SELECT ${cols} FROM ${this.scope.cards} WHERE category_uuid IN (${part.map(() => '?').join(',')})`,
          part,
        ),
      );
    }
    return out;
  }

  /** I titoli: carte padre con sottocarte, domanda scritta e risposta vuota (non hanno livello e non si imparano). */
  private childrenByParent(): Map<string, string[]> {
    const m = new Map<string, string[]>();
    const sc = this.cardScope;
    for (const r of this.db.all<{ uuid: string; parent_uuid: string }>(
      this.isVocab
        ? `SELECT uuid, parent_uuid FROM fc_vocab_subcards
            WHERE parent_uuid IN (SELECT uuid FROM fc_vocab_cards WHERE ${sc.sql}) ORDER BY custom_order, rowid`
        : 'SELECT uuid, parent_uuid FROM fc_study_subcards ORDER BY custom_order, rowid',
      this.isVocab ? sc.params : [],
    )) {
      const l = m.get(r.parent_uuid) ?? [];
      l.push(r.uuid);
      m.set(r.parent_uuid, l);
    }
    return m;
  }

  private shuffle<T>(list: T[]): T[] {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }

  /**
   * «Questa carta ha almeno una parte che corrisponde allo stato»: imparata (il padre o una figlia), da imparare (il padre
   * non imparato e non un titolo, o una figlia non imparata), tutte.
   */
  private statusFilter(status: GameStatus, kids: Map<string, string[]>): (c: CardLite) => boolean {
    if (status === 'all') return () => true;
    if (status === 'fav') {
      const favs = this.study.favorites();
      return (c) => favs.has(c.uuid) || (kids.get(c.uuid) ?? []).some((k) => favs.has(k));
    }
    const learnt = this.study.learnt();
    const isTitle = (c: CardLite): boolean => this.isTitle(c, kids.get(c.uuid)?.length ?? 0);
    return (c) => {
      const ch = kids.get(c.uuid) ?? [];
      if (status === '1') return learnt.has(c.uuid) || ch.some((k) => learnt.has(k));
      // i titoli non si imparano: la loro parte non conta
      return (!learnt.has(c.uuid) && !isTitle(c)) || ch.some((k) => !learnt.has(k));
    };
  }

  /** «This part is played» with a card status: the learned parts are only looked at in a «to learn» game, and vice versa. */
  private partFilter(status: GameStatus): (key: string) => boolean {
    if (status !== '0' && status !== '1') return () => true;
    const learnt = this.study.learnt();
    return (key) => learnt.has(key.slice(1)) === (status === '1');
  }

  /** The parts of a card with a level: the card itself (not a title) and its sub-cards, as history keys. */
  private partKeys(c: CardLite, kids: Map<string, string[]>): string[] {
    const ch = kids.get(c.uuid) ?? [];
    return [...(this.isTitle(c, ch.length) ? [] : [`p${c.uuid}`]), ...ch.map((k) => `c${k}`)];
  }

  /**
   * The parts of these cards that this game leaves out, as history keys: a game on some levels plays only the parts at
   * those levels (a hard card without its easy sub-cards, or only the hard sub-card of an easy card). The levels are
   * the ones of when the game began, so a card that moves while playing does not vanish. A review leaves out what the
   * game it comes from left out. The same rule as fc_parti.php on the website.
   */
  private skippedParts(
    gameUuid: string,
    fathers: string[],
    kids: Map<string, string[]>,
  ): Set<string> {
    const game = this.game(gameUuid);
    const out = new Set<string>();
    if (!game) return out;
    if (game.parent_uuid) {
      for (const r of this.db.all<{ card_uuid: string | null; child_uuid: string | null }>(
        `SELECT card_uuid, child_uuid FROM ${this.scope.plays} WHERE game_uuid = ? AND user_answer = ?`,
        [game.parent_uuid, SKIPPED],
      ))
        out.add(r.child_uuid ? `c${r.child_uuid}` : `p${r.card_uuid}`);
      return out;
    }
    const levels = (game.part_levels ?? '').split(',').filter(Boolean);
    if (!levels.length) return out;
    if (this.atStart?.game !== gameUuid)
      this.atStart = {
        game: gameUuid,
        hist: this.histories({ game: gameUuid, date: game.game_date ?? '9999' }),
      };
    const hist = this.atStart.hist;
    const want = new Set(fathers);
    for (const c of this.cardsFor([])) {
      if (!want.has(c.uuid)) continue;
      const keys = this.partKeys(c, kids);
      const away = keys.filter((k) => !levels.includes(this.levelOfKey(k, hist)));
      // no part at a chosen level (a card added after the game began): it is played whole
      if (away.length < keys.length) for (const k of away) out.add(k);
    }
    return out;
  }

  /** Quante carte (padri) ci sono per ogni mazzo secondo lo stato scelto: i numeri accanto ai mazzi. */
  deckCounts(status: GameStatus): { all: number; byDeck: Map<string, number> } {
    const passes = this.statusFilter(status, this.childrenByParent());
    const byDeck = new Map<string, number>();
    let all = 0;
    for (const c of this.cardsFor([]).filter(passes)) {
      all += 1;
      byDeck.set(c.category_uuid, (byDeck.get(c.category_uuid) ?? 0) + 1);
    }
    return { all, byDeck };
  }

  /**
   * The numbers of the new-game screen, for the chosen decks (as fc_api_setup.php): the cards of each card status
   * (levels left out), how many cards have at least one part at each level (with the chosen status), and the cards the
   * game will play (status + levels: the rule of `select`), each with the level to show on the preview (and `child`:
   * the sub-card to show, when the card itself is not played).
   */
  setupSummary(
    decksIn: string[],
    status: GameStatus,
    levels: Level[],
  ): {
    status: Record<GameStatus, number>;
    levels: Record<Level, number>;
    cards: { uuid: string; level: Level; child?: string }[];
  } {
    const perLevel = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;
    const decks = this.knownDecks(decksIn);
    // asked for something, but none of it is there: nothing (not «all»)
    if (decksIn.length && !decks.length)
      return { status: { '0': 0, '1': 0, all: 0, fav: 0 }, levels: perLevel, cards: [] };
    const kids = this.childrenByParent();
    const cards = this.cardsFor(decks);
    const counts = { '0': 0, '1': 0, all: 0, fav: 0 } as Record<GameStatus, number>;
    for (const st of ['0', '1', 'all', 'fav'] as GameStatus[])
      counts[st] = cards.filter(this.statusFilter(st, kids)).length;
    const hist = this.histories();
    const played = this.partFilter(status);
    const out: { uuid: string; level: Level; child?: string }[] = [];
    for (const c of cards.filter(this.statusFilter(status, kids))) {
      const parts = this.partKeys(c, kids)
        .filter(played)
        .map((key) => ({ key, level: this.levelOfKey(key, hist) }));
      for (const l of new Set(parts.map((p) => p.level))) perLevel[l] += 1;
      if (!levels.length) {
        out.push({ uuid: c.uuid, level: parts[0]?.level ?? 'nuova' });
        continue;
      }
      const shown = parts.find((p) => levels.includes(p.level));
      if (!shown) continue;
      const child = shown.key.startsWith('c') ? { child: shown.key.slice(1) } : {};
      out.push({ uuid: c.uuid, level: shown.level, ...child });
    }
    return { status: counts, levels: perLevel, cards: out };
  }

  private knownDecks(decks: string[]): string[] {
    const known = new Set(
      this.db
        .all<{ uuid: string }>(
          this.isVocab
            ? 'SELECT uuid FROM fc_vocab_decks WHERE course_uuid = ?'
            : 'SELECT uuid FROM fc_study_decks',
          this.isVocab ? [this.scope.course!] : [],
        )
        .map((d) => d.uuid),
    );
    return [...new Set(decks)].filter((d) => known.has(d));
  }

  /** Quali carte padre entrano in una partita con queste scelte, nell'ordine di gioco, e quante carte figlie portano. */
  select(input: StartInput): {
    fathers: string[];
    children: number;
    decks: string[];
    /** the levels played, when not all */
    levels: Level[] | null;
  } {
    const decks = this.knownDecks(input.decks);
    const kids = this.childrenByParent();
    const status: GameStatus = input.onlyHard ? 'all' : input.status;
    const cards = this.cardsFor(decks);
    const passes = this.statusFilter(status, kids);
    let levels: Level[] | null = null;

    let chosen = cards.filter(passes);
    // le sottocarte di chi è padre vero
    let children = chosen.reduce(
      (n, c) => n + (c.is_father === 1 ? (kids.get(c.uuid)?.length ?? 0) : 0),
      0,
    );

    if (input.onlyHard || input.levels?.length) {
      const hist = this.histories();
      const only = LEVELS.filter(
        (l) =>
          (!input.onlyHard || needsReview(l)) &&
          (!input.levels?.length || input.levels.includes(l)),
      );
      levels = only;
      // the same part must have the chosen status AND a chosen level; only those parts are played
      const played = this.partFilter(status);
      let parts = 0;
      chosen = chosen.filter((c) => {
        const n = this.partKeys(c, kids).filter(
          (k) => played(k) && only.includes(this.levelOfKey(k, hist)),
        ).length;
        parts += n;
        return n > 0;
      });
      children = parts - chosen.length;
    }

    const order: GameOrder = input.onlyHard ? 'random' : input.order;
    let sorted: CardLite[];
    if (order === 'random') sorted = this.shuffle(chosen);
    else {
      const rank = new Map(decks.map((d, i) => [d, i]));
      sorted = chosen
        .slice()
        .sort(
          (a, b) =>
            (rank.get(a.category_uuid) ?? Number.MAX_SAFE_INTEGER) -
              (rank.get(b.category_uuid) ?? Number.MAX_SAFE_INTEGER) ||
            a.custom_order - b.custom_order ||
            (a.uuid < b.uuid ? -1 : 1),
        );
    }
    return { fathers: sorted.map((c) => c.uuid), children, decks, levels };
  }

  private newDuration(gameUuid: string): void {
    const uuid = this.newId();
    const row = {
      game_uuid: gameUuid,
      start_time: this.nowStamp(),
      duration_seconds: 0,
    };
    upsertRow(this.db, 'fc_game_durations', { uuid, ...row, updated_at: this.nowStamp() });
    enqueue(
      this.db,
      { table: 'fc_game_durations', uuid, op: 'upsert', isCreate: true, patch: row },
      this.clock(),
    );
  }

  private writeSequence(gameUuid: string, fathers: string[], after = 0): void {
    const now = this.clock();
    fathers.forEach((card, i) => {
      const uuid = this.newId();
      const row = { game_uuid: gameUuid, position: after + i + 1, card_uuid: card };
      upsertRow(this.db, this.scope.sequence, { uuid, ...row });
      enqueue(
        this.db,
        { table: this.scope.sequence, uuid, op: 'upsert', isCreate: true, patch: row },
        now,
      );
    });
  }

  private writeGameDecks(gameUuid: string, decks: string[]): void {
    const now = this.clock();
    decks.forEach((deck, i) => {
      const uuid = this.newId();
      const row = { game_uuid: gameUuid, deck_uuid: deck, category_order: i };
      upsertRow(this.db, this.scope.gameDecks, { uuid, ...row });
      enqueue(
        this.db,
        { table: this.scope.gameDecks, uuid, op: 'upsert', isCreate: true, patch: row },
        now,
      );
    });
  }

  private createGame(
    fields: {
      type: string;
      card_status: string | null;
      game_order: GameOrder;
      parent_uuid: string | null;
      fathers: number;
      total: number;
      levels?: Level[] | null;
      shuffleChildren?: boolean;
    },
    decks: string[],
    sequence: string[],
  ): string {
    const uuid = this.newId();
    const row = {
      kind: this.scope.kind,
      course_uuid: this.scope.course,
      game_date: this.nowStamp(),
      score: 0,
      type: fields.type,
      card_status: fields.card_status,
      parent_uuid: fields.parent_uuid,
      total_father_words: fields.fathers,
      game_order: fields.game_order,
      total_words_with_children: fields.total,
      max_card_uuid: this.newestCardUuid(),
      ...(fields.levels?.length ? { part_levels: fields.levels.join(',') } : {}),
      ...(fields.shuffleChildren ? { shuffle_children: 1 } : {}),
    };
    this.db.transaction(() => {
      upsertRow(this.db, 'fc_games', { uuid, ...row });
      enqueue(
        this.db,
        { table: 'fc_games', uuid, op: 'upsert', isCreate: true, patch: row },
        this.clock(),
      );
      this.newDuration(uuid);
      this.writeGameDecks(uuid, decks);
      this.writeSequence(uuid, sequence);
    });
    this.active.set(uuid, this.nowMs());
    return uuid;
  }

  /* ---------------- carte aggiunte dopo l'avvio (fc_nuove_carte.php) ---------------- */

  /** L'ultima carta nata fra quelle di questo studio o corso: il «riferimento» che una partita ricorda all'avvio. */
  private newestCardUuid(): string | null {
    const sc = this.cardScope;
    return (
      this.db.all<{ uuid: string }>(
        `SELECT c.uuid FROM ${this.scope.cards} c JOIN card_birth b ON b.uuid = c.uuid
          WHERE ${sc.sql} ORDER BY b.n DESC LIMIT 1`,
        sc.params,
      )[0]?.uuid ?? null
    );
  }

  /**
   * Le carte (padri) nate dopo l'avvio della partita, nei suoi mazzi e secondo il suo stato (nuove / da imparare), che non
   * sono ancora in sequenza. Vuoto per i ripassi, per le partite senza riferimento e se il riferimento non c'è più.
   */
  newCards(gameUuid: string): string[] {
    const g = this.game(gameUuid);
    if (!g || g.parent_uuid || !g.max_card_uuid) return [];
    const base = this.db.all<{ n: number }>('SELECT n FROM card_birth WHERE uuid = ?', [
      g.max_card_uuid,
    ])[0];
    const decks = this.gameDecks(gameUuid);
    if (!base || !decks.length) return [];
    const born = new Map(
      this.db
        .all<{ uuid: string; n: number }>('SELECT uuid, n FROM card_birth WHERE n > ?', [base.n])
        .map((r) => [r.uuid, r.n]),
    );
    if (!born.size) return [];
    const inSequence = new Set(
      this.db
        .all<{ card_uuid: string }>(
          `SELECT card_uuid FROM ${this.scope.sequence} WHERE game_uuid = ?`,
          [gameUuid],
        )
        .map((r) => r.card_uuid),
    );
    const status: GameStatus =
      g.card_status === 'all' || g.card_status === '1' || g.card_status === 'fav'
        ? g.card_status
        : '0';
    const passes = this.statusFilter(status, this.childrenByParent());
    const rank = new Map(decks.map((d, i) => [d, i]));
    return this.cardsFor(decks)
      .filter((c) => born.has(c.uuid) && !inSequence.has(c.uuid) && passes(c))
      .sort(
        (a, b) =>
          (rank.get(a.category_uuid) ?? 0) - (rank.get(b.category_uuid) ?? 0) ||
          a.custom_order - b.custom_order ||
          born.get(a.uuid)! - born.get(b.uuid)!,
      )
      .map((c) => c.uuid);
  }

  /** «No»: il riferimento passa all'ultima carta di adesso e la domanda non torna per le stesse carte. */
  declineNewCards(gameUuid: string): void {
    const ref = this.newestCardUuid();
    patchRow(this.db, 'fc_games', gameUuid, { max_card_uuid: ref });
    enqueue(
      this.db,
      { table: 'fc_games', uuid: gameUuid, op: 'upsert', patch: { max_card_uuid: ref } },
      this.clock(),
    );
  }

  /** «Sì»: le carte nuove vanno in coda alla sequenza e i totali della partita crescono. Ritorna quante. */
  acceptNewCards(gameUuid: string): number {
    const ids = this.newCards(gameUuid);
    const g = this.game(gameUuid);
    if (!g || !ids.length) {
      if (g) this.declineNewCards(gameUuid);
      return 0;
    }
    const kids = this.childrenByParent();
    const children = ids.reduce(
      (n, id) => n + (this.isFather(id) ? (kids.get(id)?.length ?? 0) : 0),
      0,
    );
    this.db.transaction(() => {
      this.writeSequence(gameUuid, ids, this.totalPositions(gameUuid));
      const patch = {
        total_father_words: Number(g.total_father_words ?? 0) + ids.length,
        total_words_with_children: Number(g.total_words_with_children ?? 0) + ids.length + children,
      };
      patchRow(this.db, 'fc_games', gameUuid, patch);
      enqueue(this.db, { table: 'fc_games', uuid: gameUuid, op: 'upsert', patch }, this.clock());
      this.declineNewCards(gameUuid);
    });
    return ids.length;
  }

  private isFather(cardUuid: string): boolean {
    return (
      this.db.all<{ is_father: number }>(
        `SELECT is_father FROM ${this.scope.cards} WHERE uuid = ?`,
        [cardUuid],
      )[0]?.is_father === 1
    );
  }

  /** Avvia una partita sui mazzi scelti. Una scelta senza carte non crea niente. */
  start(input: StartInput): StartOutcome {
    const sel = this.select(input);
    if (!sel.fathers.length) return { kind: 'empty' };
    const status: GameStatus = input.onlyHard ? 'all' : input.status;
    const game = this.createGame(
      {
        type: this.isVocab
          ? `${input.direction ?? 'w2t'}${status === '1' ? '_L' : ''}`
          : status === '1'
            ? 'fc_L'
            : 'fc',
        card_status: status,
        game_order: input.onlyHard ? 'random' : input.order,
        parent_uuid: null,
        fathers: sel.fathers.length,
        total: sel.fathers.length + sel.children,
        levels: sel.levels,
        shuffleChildren: input.shuffleChildren,
      },
      sel.decks,
      sel.fathers,
    );
    return { kind: 'started', game };
  }

  /**
   * «Ripassa gli errori»: una nuova partita con i padri che hanno almeno una carta sbagliata nella partita di origine
   * (anche se l'errore era su una sottocarta: la posizione si rigioca intera), mescolati. Senza errori non nasce niente.
   */
  retry(parentUuid: string): StartOutcome {
    const parent = this.game(parentUuid);
    if (!parent) return { kind: 'empty' };
    const wrongPositions = new Set(
      this.db
        .all<{ position: number }>(
          `SELECT DISTINCT position FROM ${this.scope.plays} WHERE game_uuid = ? AND user_answer = 'Wrong'`,
          [parentUuid],
        )
        .map((r) => r.position),
    );
    const fathers = [
      ...new Set(
        // also the cards not played themselves (only their sub-cards were): their row is there
        [...wrongPositions]
          .flatMap((p) => this.rows(parentUuid, p))
          .filter((p) => p.card_uuid)
          .map((p) => p.card_uuid!),
      ),
    ];
    return this.reviewOf(parent, fathers);
  }

  /**
   * «Play the N that went down» (the website's fc_game_retry.php?scese=1): a review of the game with the positions of
   * the cards whose level went down in it, even if the last answer was right.
   */
  retryDown(parentUuid: string): StartOutcome {
    const parent = this.game(parentUuid);
    if (!parent) return { kind: 'empty' };
    const fathers = [
      ...new Set(
        this.levelChanges(parentUuid)
          .filter((c) => !c.up && c.father)
          .map((c) => c.father),
      ),
    ];
    return this.reviewOf(parent, fathers);
  }

  private reviewOf(parent: GameRow, fathers: string[]): StartOutcome {
    const parentUuid = parent.uuid;
    if (!fathers.length) return { kind: 'empty' };
    const kids = this.childrenByParent();
    const children = fathers.reduce((n, f) => {
      const row = this.db.all<{ is_father: number }>(
        `SELECT is_father FROM ${this.scope.cards} WHERE uuid = ?`,
        [f],
      )[0];
      return n + (row?.is_father === 1 ? (kids.get(f)?.length ?? 0) : 0);
    }, 0);
    const status = ['all', '1', '0'].includes(parent.card_status ?? '') ? parent.card_status : null;
    const game = this.createGame(
      {
        type: parent.type,
        card_status: status,
        game_order: 'random',
        parent_uuid: parentUuid,
        fathers: fathers.length,
        total: fathers.length + children,
        shuffleChildren: parent.shuffle_children === 1,
      },
      this.gameDecks(parentUuid),
      this.shuffle(fathers),
    );
    return { kind: 'started', game };
  }

  /* ---------------- le posizioni ---------------- */

  private insertPlay(
    gameUuid: string,
    position: number,
    target: { card?: string; child?: string },
    answer: string,
    correct: string | null,
    date: string | null = null,
  ): void {
    const uuid = this.newId();
    const row = {
      game_uuid: gameUuid,
      card_uuid: target.card ?? null,
      child_uuid: target.child ?? null,
      correct_answer: correct,
      user_answer: answer,
      position,
      play_date: date,
    };
    upsertRow(this.db, this.scope.plays, { uuid, ...row });
    enqueue(
      this.db,
      { table: this.scope.plays, uuid, op: 'upsert', isCreate: true, patch: row },
      this.clock(),
    );
  }

  /**
   * A card missed again in the boss round: written as a wrong answer, so its level goes down (missed even in the
   * boss: it is really hard). Right answers in the boss are not written (they come easier there). The misses of one
   * boss round go into a small row of their own (card_status 'boss', never shown as a game: `playedCond`), created at
   * the first miss: `bossGame` is that game, or null. Returns the boss game.
   */
  bossMiss(
    parentGame: string,
    bossGame: string | null,
    target: string,
    isChild: boolean,
    father: string,
  ): string | null {
    const parent = this.game(parentGame);
    if (!parent) return null;
    let g = bossGame && this.game(bossGame) ? bossGame : null;
    if (!g) {
      g = this.createGame(
        {
          type: parent.type,
          card_status: 'boss',
          game_order: 'random',
          parent_uuid: null,
          fathers: 0,
          total: 0,
        },
        this.gameDecks(parentGame),
        [],
      );
    }
    const game = g;
    this.db.transaction(() => {
      const last =
        this.db.all<{ p: number | null }>(
          `SELECT MAX(position) AS p FROM ${this.scope.sequence} WHERE game_uuid = ?`,
          [game],
        )[0]?.p ?? 0;
      this.writeSequence(game, [father], last);
      this.insertPlay(
        game,
        last + 1,
        isChild ? { child: target } : { card: target },
        'Wrong',
        null,
        this.nowStamp(),
      );
      const n = last + 1;
      const patch = { total_father_words: n, total_words_with_children: n, score: 0 };
      patchRow(this.db, 'fc_games', game, patch);
      enqueue(this.db, { table: 'fc_games', uuid: game, op: 'upsert', patch }, this.clock());
    });
    return game;
  }

  /** La carta di una posizione, solo letta (l'anteprima dello swipe: niente righe create). */
  peekCard(gameUuid: string, position: number): string | null {
    const have = this.rows(gameUuid, position).find((p) => p.card_uuid);
    if (have) return have.card_uuid;
    return (
      this.db.all<{ card_uuid: string }>(
        `SELECT card_uuid FROM ${this.scope.sequence} WHERE game_uuid = ? AND position = ?`,
        [gameUuid, position],
      )[0]?.card_uuid ?? null
    );
  }

  /** The first card or sub-card that will be played at a position (the swipe preview: no rows are made). */
  peekFirst(gameUuid: string, position: number): { target: string; isChild: boolean } | null {
    const father = this.peekCard(gameUuid, position);
    if (!father) return null;
    const key = `${gameUuid}:${position}:${father}`;
    if (this.lastPeek?.key === key) return this.lastPeek.first;
    const kids = this.childrenByParent();
    const skipped = this.skippedParts(gameUuid, [father], kids);
    const order = this.shufflesChildren(gameUuid)
      ? kids
          .get(father)
          ?.slice()
          .sort((a, b) => (childOrder(gameUuid, a) < childOrder(gameUuid, b) ? -1 : 1))
      : kids.get(father);
    const child = skipped.has(`p${father}`) ? order?.find((k) => !skipped.has(`c${k}`)) : undefined;
    const first = child ? { target: child, isChild: true } : { target: father, isChild: false };
    this.lastPeek = { key, first };
    return first;
  }

  /**
   * Le righe di risposta di una posizione, create se è la prima volta (il padre, poi le sottocarte). Ritorna null se la
   * posizione è oltre la fine della sequenza.
   */
  ensurePosition(gameUuid: string, position: number): PlayRow[] | null {
    const have = this.plays(gameUuid, position);
    if (have.length) return have;
    const game = this.game(gameUuid);
    const seq = this.db.all<{ card_uuid: string }>(
      `SELECT card_uuid FROM ${this.scope.sequence} WHERE game_uuid = ? AND position = ?`,
      [gameUuid, position],
    )[0];
    if (!game || !seq) return null;
    const card = this.db.all<CardLite & { word?: string; translation?: string }>(
      `SELECT ${this.cardCols}${this.isVocab ? ', word, translation' : ''}
         FROM ${this.scope.cards} WHERE uuid = ?`,
      [seq.card_uuid],
    )[0];
    if (!card) return null;
    const family = this.childrenByParent();
    const kids = card.is_father === 1 ? (family.get(card.uuid) ?? []) : [];
    const title = !this.isVocab && isTitleCard(card, kids.length);
    // la risposta giusta, scritta nella riga: in lingua dipende dal verso di questa posizione
    const dir = this.isVocab ? directionAt(game.type, gameUuid, position) : 'w2t';
    const correctOf = (word: string | null, translation: string | null, study: string | null) =>
      this.isVocab
        ? ((dir === 'w2t' ? translation : word) ?? '').slice(0, 255)
        : (study ?? '').slice(0, 100);

    // un ripasso parte con «giusto» le carte già giuste nella partita di origine
    const prevCorrect = (col: 'card_uuid' | 'child_uuid', id: string): boolean =>
      !!game.parent_uuid &&
      this.db.all(
        `SELECT 1 FROM ${this.scope.plays} WHERE game_uuid = ? AND ${col} = ? AND user_answer = 'Correct' LIMIT 1`,
        [game.parent_uuid, id],
      ).length > 0;

    // in una partita «da imparare» le parti già imparate si guardano soltanto; in «imparate» il contrario
    const status = game.card_status ?? 'all';
    const watchOnly = !game.parent_uuid && (status === '0' || status === '1');
    const learnt = watchOnly ? this.study.learnt() : new Set<string>();
    const toWatch = (id: string): boolean => {
      if (!watchOnly) return false;
      return status === '0' ? learnt.has(id) : !learnt.has(id);
    };

    // the parts of the levels not chosen: neither shown nor played
    const skipped = this.skippedParts(gameUuid, [card.uuid], family);

    this.db.transaction(() => {
      let a = title ? 'Titolo' : '';
      if (!title && prevCorrect('card_uuid', card.uuid)) a = 'Correct';
      if (a === '' && toWatch(card.uuid)) a = 'Visione';
      if (!title && skipped.has(`p${card.uuid}`)) a = SKIPPED;
      this.insertPlay(
        gameUuid,
        position,
        { card: card.uuid },
        a,
        title ? '' : correctOf(card.word ?? null, card.translation ?? null, card.answer_desc),
      );
      for (const k of kids) {
        const child = this.db.all<{
          answer_desc: string | null;
          word: string | null;
          translation: string | null;
        }>(
          this.isVocab
            ? 'SELECT translation AS answer_desc, word, translation FROM fc_vocab_subcards WHERE uuid = ?'
            : 'SELECT answer_desc, NULL AS word, NULL AS translation FROM fc_study_subcards WHERE uuid = ?',
          [k],
        )[0];
        let ca = '';
        if (prevCorrect('child_uuid', k)) ca = 'Correct';
        if (ca === '' && toWatch(k)) ca = 'Visione';
        if (skipped.has(`c${k}`)) ca = SKIPPED;
        this.insertPlay(
          gameUuid,
          position,
          { child: k },
          ca,
          correctOf(child?.word ?? null, child?.translation ?? null, child?.answer_desc ?? null),
        );
      }
    });
    return this.plays(gameUuid, position);
  }

  /** La prima posizione ancora da rispondere (null = nessuna). */
  firstUnanswered(gameUuid: string): number | null {
    const r = this.db.all<{ p: number | null }>(
      `SELECT MIN(position) AS p FROM ${this.scope.plays} WHERE game_uuid = ? AND COALESCE(user_answer, '') = ''`,
      [gameUuid],
    )[0];
    return r?.p ? Number(r.p) : null;
  }

  /**
   * Da che posizione si riprende: la prima con una riga ancora vuota, altrimenti la prima della sequenza senza risposte.
   * null = la partita è finita.
   */
  resumePosition(gameUuid: string): number | null {
    const open = this.firstUnanswered(gameUuid);
    if (open) return open;
    const r = this.db.all<{ p: number | null }>(
      `SELECT MIN(s.position) AS p FROM ${this.scope.sequence} s
        WHERE s.game_uuid = ?
          AND NOT EXISTS (SELECT 1 FROM ${this.scope.plays} p WHERE p.game_uuid = s.game_uuid AND p.position = s.position
                            AND COALESCE(p.user_answer, '') <> '')`,
      [gameUuid],
    )[0];
    return r?.p ? Number(r.p) : null;
  }

  /** Dove si va quando si chiede una posizione: una dietro la prima ancora da rispondere rimanda a quella. */
  effectivePosition(gameUuid: string, requested: number): number {
    const first = this.firstUnanswered(gameUuid);
    return first !== null && first < requested ? first : requested;
  }

  /** Il fronte: la posizione più avanti con una risposta vera (non titolo, non da guardare). */
  frontier(gameUuid: string): number {
    const r = this.db.all<{ p: number | null }>(
      `SELECT MAX(position) AS p FROM ${this.scope.plays}
        WHERE game_uuid = ? AND user_answer <> '' AND user_answer NOT IN ('Titolo', 'Visione', '${SKIPPED}')`,
      [gameUuid],
    )[0];
    return r?.p ? Number(r.p) : 0;
  }

  /* ---------------- tempo ---------------- */

  /**
   * Segna che si sta giocando adesso: aggiunge al tempo della sessione quello passato dall'ultima attività (al massimo
   * 5 minuti); dopo una pausa più lunga, o appena aperta l'app, comincia una sessione nuova.
   */
  touch(gameUuid: string): void {
    const now = this.nowMs();
    const last = this.active.get(gameUuid);
    this.active.set(gameUuid, now);
    const latest = this.db.all<{ uuid: string; duration_seconds: number }>(
      'SELECT uuid, duration_seconds FROM fc_game_durations WHERE game_uuid = ? ORDER BY start_time DESC, rowid DESC LIMIT 1',
      [gameUuid],
    )[0];
    if (!latest || last === undefined || (now - last) / 1000 > PAUSE_MAX_SECONDS) {
      // una sessione nuova solo se si riprende davvero: la partita appena nata ne ha già una a zero
      if (!latest || Number(latest.duration_seconds) > 0 || last !== undefined)
        this.newDuration(gameUuid);
      return;
    }
    const add = Math.min(Math.floor((now - last) / 1000), PAUSE_MAX_SECONDS);
    if (add <= 0) return;
    const total = Number(latest.duration_seconds) + add;
    patchRow(this.db, 'fc_game_durations', latest.uuid, { duration_seconds: total });
    enqueue(
      this.db,
      {
        table: 'fc_game_durations',
        uuid: latest.uuid,
        op: 'upsert',
        patch: { duration_seconds: total },
      },
      this.clock(),
    );
    // the time of a game is focused time of the deck's project
    markFocus(this.db, latest.uuid, this.clock());
  }

  /* ---------------- voti ---------------- */

  private findPlay(
    gameUuid: string,
    position: number,
    target: string,
    isChild: boolean,
  ): PlayRow | null {
    return (
      this.db.all<PlayRow>(
        `SELECT uuid, game_uuid, card_uuid, child_uuid, correct_answer, user_answer, position, play_date
           FROM ${this.scope.plays} WHERE game_uuid = ? AND position = ? AND ${isChild ? 'child_uuid' : 'card_uuid'} = ?`,
        [gameUuid, position, target],
      )[0] ?? null
    );
  }

  private writeAnswer(play: PlayRow, answer: string): void {
    const patch: Record<string, WireValue> = { user_answer: answer, play_date: this.nowStamp() };
    patchRow(this.db, this.scope.plays, play.uuid, patch);
    enqueue(
      this.db,
      { table: this.scope.plays, uuid: play.uuid, op: 'upsert', patch },
      this.clock(),
    );
  }

  /**
   * Un voto. «Imparata» vale giusta e segna la carta (o la sottocarta) imparata. Ritorna quante righe della posizione
   * sono ancora da rispondere e dove si va dopo: sulla stessa posizione se ne restano; altrimenti avanti di una, ma se
   * la posizione era un ripasso dietro al fronte si torna dritti al fronte.
   */
  grade(
    gameUuid: string,
    position: number,
    target: string,
    isChild: boolean,
    result: Grade,
  ): { ok: boolean; unanswered: number; next: number } {
    const play = this.findPlay(gameUuid, position, target, isChild);
    if (!play) return { ok: false, unanswered: 0, next: position };
    this.db.transaction(() => {
      if (result === 'learnt') this.study.setLearnt(target, isChild, true);
      this.writeAnswer(play, result === 'wrong' ? 'Wrong' : 'Correct');
      this.touch(gameUuid);
    });
    const unanswered = this.plays(gameUuid, position).filter(
      (p) => (p.user_answer ?? '') === '',
    ).length;
    if (unanswered > 0) return { ok: true, unanswered, next: position };
    const front = this.frontier(gameUuid);
    return { ok: true, unanswered: 0, next: position < front ? front : position + 1 };
  }

  /**
   * Cambia il verdetto di una carta già giocata, senza avanzare e senza contare tempo. Una carta segnata sbagliata non
   * resta «imparata».
   */
  changeVerdict(
    gameUuid: string,
    position: number,
    target: string,
    isChild: boolean,
    result: 'correct' | 'wrong',
  ): boolean {
    const play = this.findPlay(gameUuid, position, target, isChild);
    if (!play) return false;
    this.db.transaction(() => {
      this.writeAnswer(play, result === 'wrong' ? 'Wrong' : 'Correct');
      if (result === 'wrong') this.study.setLearnt(target, isChild, false);
    });
    return true;
  }

  /* ---------------- avanzamento e punteggio ---------------- */

  /** Giuste, sbagliate e carte giocate (i titoli e le carte solo da guardare non contano). */
  tally(gameUuid: string): { correct: number; wrong: number; played: number; score: number } {
    const rows = this.db.all<{ a: string; n: number }>(
      `SELECT user_answer AS a, COUNT(*) AS n FROM ${this.scope.plays} WHERE game_uuid = ? GROUP BY user_answer`,
      [gameUuid],
    );
    const count = (a: string): number => Number(rows.find((r) => r.a === a)?.n ?? 0);
    const correct = count('Correct');
    const wrong = count('Wrong');
    const played = correct + wrong;
    return { correct, wrong, played, score: played > 0 ? (correct / played) * 100 : 0 };
  }

  /**
   * «La strada fino al 100%» (come sul sito): la partita da cui tutto è partito, i suoi ripassi in ordine e, per ognuno,
   * la precisione e gli errori. Una partita senza risposte sta fuori, tranne questa.
   */
  road(gameUuid: string): {
    steps: { uuid: string; pct: number | null; wrong: number; here: boolean }[];
    state: 'open' | 'perfect' | 'conquered';
    lastWrong: number;
  } {
    const gc = this.gameCond();
    const all = new Map(
      this.db
        .all<{ uuid: string; parent_uuid: string | null; game_date: string | null }>(
          `SELECT uuid, parent_uuid, game_date FROM fc_games WHERE ${gc.sql}`,
          gc.params,
        )
        .map((r) => [r.uuid, r]),
    );
    let root = gameUuid;
    for (let i = 0; i < 60; i++) {
      const p = all.get(root)?.parent_uuid;
      if (!p || !all.has(p)) break;
      root = p;
    }
    const children = new Map<string, string[]>();
    for (const r of all.values()) {
      if (r.parent_uuid)
        children.set(r.parent_uuid, [...(children.get(r.parent_uuid) ?? []), r.uuid]);
    }
    const ids: string[] = [];
    const queue = [root];
    while (queue.length) {
      const x = queue.shift()!;
      if (ids.includes(x)) continue;
      ids.push(x);
      queue.push(...(children.get(x) ?? []));
    }
    ids.sort((x, y) => {
      if (x === root) return -1;
      if (y === root) return 1;
      return (all.get(x)?.game_date ?? '').localeCompare(all.get(y)?.game_date ?? '');
    });
    const steps = ids
      .map((id) => {
        const t = this.tally(id);
        return {
          uuid: id,
          pct: t.played ? Math.round((t.correct / t.played) * 100) : null,
          wrong: t.wrong,
          played: t.played,
          here: id === gameUuid,
        };
      })
      .filter((st) => st.played > 0 || st.here)
      .map(({ played: _played, ...st }) => st);
    const last = steps[steps.length - 1] ?? { uuid: gameUuid, pct: null, wrong: 0, here: true };
    let state: 'open' | 'perfect' | 'conquered' = 'open';
    if (last.wrong === 0 && last.pct !== null) state = steps.length === 1 ? 'perfect' : 'conquered';
    return { steps, state, lastWrong: last.wrong };
  }

  /**
   * «Rispetto all'ultima volta»: solo per una partita madre. La partita precedente con ESATTAMENTE gli stessi mazzi e la
   * sua precisione; è un record se questa batte tutte le precedenti sugli stessi mazzi (almeno due).
   */
  compare(
    gameUuid: string,
  ): { delta: number; before: number; record: boolean; uuid: string } | null {
    const game = this.game(gameUuid);
    if (!game || game.parent_uuid) return null;
    const mine = this.tally(gameUuid);
    const decks = this.gameDecks(gameUuid);
    if (!decks.length || mine.played <= 0) return null;
    const key = (d: string[]): string => [...d].sort().join('|');
    const want = key(decks);
    const gc = this.playedCond();
    const earlier = this.db.all<{ uuid: string }>(
      `SELECT uuid FROM fc_games WHERE parent_uuid IS NULL AND uuid <> ? AND game_date < ? AND ${gc.sql}
        ORDER BY game_date DESC, rowid DESC LIMIT 200`,
      [gameUuid, game.game_date ?? '9999', ...gc.params],
    );
    const same: { uuid: string; pct: number }[] = [];
    for (const g of earlier) {
      if (key(this.gameDecks(g.uuid)) !== want) continue;
      const t = this.tally(g.uuid);
      if (t.played > 0) same.push({ uuid: g.uuid, pct: Math.round((t.correct / t.played) * 100) });
    }
    const prev = same[0];
    if (!prev) return null;
    const now = Math.round(mine.score);
    return {
      delta: now - prev.pct,
      before: prev.pct,
      record: same.length >= 2 && now > Math.max(...same.map((x) => x.pct)),
      uuid: prev.uuid,
    };
  }

  /** Quante posizioni sono chiuse (hanno righe e nessuna ancora da rispondere), con i posti vuoti già passati. */
  closedPositions(gameUuid: string): number {
    const closed = Number(
      this.db.all<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (SELECT position FROM ${this.scope.plays} WHERE game_uuid = ?
                GROUP BY position HAVING SUM(COALESCE(user_answer, '') = '') = 0)`,
        [gameUuid],
      )[0]?.n ?? 0,
    );
    // a game without its list has no gaps to speak of
    if (!closed || !this.totalPositions(gameUuid)) return closed;
    const front = `(SELECT MAX(position) FROM ${this.scope.plays} WHERE game_uuid = ? AND COALESCE(user_answer, '') <> '')`;
    const gaps = Number(
      this.db.all<{ n: number | null }>(
        `SELECT ${front} - COUNT(*) AS n FROM ${this.placesSql} WHERE position BETWEEN 1 AND ${front}`,
        [gameUuid, gameUuid, gameUuid, gameUuid],
      )[0]?.n ?? 0,
    );
    return closed + Math.max(0, gaps);
  }

  /**
   * Chiude la partita: via le posizioni arrivate solo a metà strada senza nessuna risposta (precaricate e mai giocate) e
   * il punteggio scritto. Ritorna il punteggio.
   */
  conclude(gameUuid: string): number {
    const empty = this.db
      .all<{ position: number }>(
        `SELECT position FROM ${this.scope.plays} WHERE game_uuid = ? GROUP BY position
          HAVING SUM(CASE WHEN COALESCE(user_answer, '') NOT IN ('', '${SKIPPED}') THEN 1 ELSE 0 END) = 0`,
        [gameUuid],
      )
      .map((r) => r.position);
    this.db.transaction(() => {
      for (const pos of empty) {
        for (const p of this.rows(gameUuid, pos)) {
          // se la riga non era ancora partita, `enqueue` la fa sparire senza lasciare tracce
          deleteRow(this.db, this.scope.plays, p.uuid);
          enqueue(this.db, { table: this.scope.plays, uuid: p.uuid, op: 'delete' }, this.clock());
        }
      }
      const score = Math.round(this.tally(gameUuid).score * 100) / 100;
      const g = this.game(gameUuid);
      if (g && Number(g.score ?? 0) !== score) {
        patchRow(this.db, 'fc_games', gameUuid, { score });
        enqueue(
          this.db,
          { table: 'fc_games', uuid: gameUuid, op: 'upsert', patch: { score } },
          this.clock(),
        );
      }
    });
    this.saveCombo(gameUuid);
    const mastered = this.mastered();
    if (mastered > 0) this.study.bumpRecord('padroneggiate', mastered, gameUuid);
    return this.tally(gameUuid).score;
  }

  /** Toglie una partita (e, con lei, tempo, risposte, mazzi e sequenza). I ripassi restano, senza legame. */
  remove(gameUuid: string): void {
    if (!this.game(gameUuid)) return;
    this.db.transaction(() => {
      const now = this.clock();
      for (const table of [
        this.scope.plays,
        'fc_game_durations',
        this.scope.gameDecks,
        this.scope.sequence,
      ] as const) {
        this.db.run(
          `DELETE FROM outbox WHERE tbl = ? AND state = 'pending' AND uuid IN (SELECT uuid FROM ${table} WHERE game_uuid = ?)`,
          [table, gameUuid],
        );
        this.db.run(`DELETE FROM ${table} WHERE game_uuid = ?`, [gameUuid]);
      }
      this.db.run('UPDATE fc_games SET parent_uuid = NULL WHERE parent_uuid = ?', [gameUuid]);
      // un record che puntava a questa partita resta, senza il legame (come sul server)
      this.db.run(
        `UPDATE ${this.isVocab ? 'fc_vocab_records' : 'fc_study_records'} SET game_uuid = NULL WHERE game_uuid = ?`,
        [gameUuid],
      );
      deleteRow(this.db, 'fc_games', gameUuid);
      enqueue(this.db, { table: 'fc_games', uuid: gameUuid, op: 'delete' }, now);
    });
  }

  /**
   * La partita lasciata a metà: la più recente degli ultimi 30 giorni con almeno una risposta e posizioni ancora aperte
   * (an older one is not offered on the home or the study page: the History shows it with a longer period).
   */
  unfinished(today: Date = new Date(this.nowMs())): {
    game: GameRow;
    position: number;
    closed: number;
    total: number;
    label: string;
  } | null {
    const limit = stamp(new Date(today.getTime() - 30 * 86_400_000));
    const gc = this.playedCond();
    const candidates = this.db.all<GameRow>(
      `SELECT ${GAME_COLS} FROM fc_games WHERE game_date >= ? AND ${gc.sql} ORDER BY game_date DESC, rowid DESC LIMIT 12`,
      [limit, ...gc.params],
    );
    for (const g of candidates) {
      const total = this.totalPositions(g.uuid);
      if (total < 1) continue;
      const answered = Number(
        this.db.all<{ n: number }>(
          `SELECT COUNT(*) AS n FROM ${this.scope.plays} WHERE game_uuid = ? AND user_answer IN ('Correct', 'Wrong')`,
          [g.uuid],
        )[0]?.n ?? 0,
      );
      if (answered < 1) continue;
      const closed = this.closedPositions(g.uuid);
      const position = this.resumePosition(g.uuid);
      if (position === null || closed >= total) continue;
      const first = this.gameDecks(g.uuid)[0];
      const label = first
        ? (this.db.all<{ name: string }>(`SELECT name FROM ${this.scope.decks} WHERE uuid = ?`, [
            first,
          ])[0]?.name ?? '')
        : '';
      return { game: g, position, closed: Math.min(closed, total), total, label };
    }
    return null;
  }
}
