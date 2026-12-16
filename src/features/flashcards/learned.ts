import type { SqlDb } from '@/core/db/sqldb';

import {
  advance,
  answerLetter,
  isKnown,
  reviewDepthSql,
  START_STEP,
  type LevelStep,
} from './levels';

/** a che ripasso è la partita di una risposta: le giuste pesano x1, x0.5, x0.25… */
const REVIEW_DEPTH = reviewDepthSql('g');

/**
 * Le carte che sai, giorno per giorno (`fcv_conosciute` del sito, per il grafico «Carte che sai» del Hub).
 * Il giorno in cui una carta è stata imparata è il primo fra il giorno del tastino «imparata» e il giorno della risposta che
 * l'ha portata a «la sai». Si contano le carte senza sottocarte (nello studio il padre con sottocarte è il titolo del
 * gruppo) e le sottocarte; nelle lingue tutte le parole e le sottoparole.
 */
export type LearnedKind = 'study' | 'vocab';

const TABLES = {
  study: {
    cards: 'fc_study_cards',
    subs: 'fc_study_subcards',
    plays: 'fc_study_plays',
    learnt: 'fc_study_learnt',
  },
  vocab: {
    cards: 'fc_vocab_cards',
    subs: 'fc_vocab_subcards',
    plays: 'fc_vocab_plays',
    learnt: 'fc_vocab_learnt',
  },
} as const;

/** Una carta che conta: il suo mazzo e corso, il giorno in cui è stata imparata e se la sai adesso. */
interface LearnedUnit {
  deck: string;
  course: string;
  when: string | undefined;
  now: boolean;
}

const DECKS = { study: 'fc_study_decks', vocab: 'fc_vocab_decks' } as const;

function learnedUnits(db: SqlDb, kind: LearnedKind): Map<string, LearnedUnit> {
  const T = TABLES[kind];
  const D = DECKS[kind];
  const course = kind === 'vocab' ? 'd.course_uuid' : "''";
  const units = new Map<string, { deck: string; course: string }>();
  for (const r of db.all<{ uuid: string; deck: string; course: string }>(
    `SELECT c.uuid, c.category_uuid AS deck, ${course} AS course FROM ${T.cards} c
       JOIN ${D} d ON d.uuid = c.category_uuid${kind === 'study' ? ' WHERE c.is_father = 0' : ''}`,
  ))
    units.set(`p${r.uuid}`, { deck: r.deck, course: r.course });
  for (const r of db.all<{ uuid: string; deck: string; course: string }>(
    `SELECT s.uuid, c.category_uuid AS deck, ${course} AS course FROM ${T.subs} s
       JOIN ${T.cards} c ON c.uuid = s.parent_uuid JOIN ${D} d ON d.uuid = c.category_uuid`,
  ))
    units.set(`c${r.uuid}`, { deck: r.deck, course: r.course });

  // i mazzi con padre e archivio: una carta in un ramo archiviato la sai (come sul sito)
  const decks = new Map<string, { p: string | null; a: boolean }>();
  for (const r of db.all<{ uuid: string; parent_uuid: string | null; archived: number }>(
    `SELECT uuid, parent_uuid, archived FROM ${D}`,
  ))
    decks.set(r.uuid, { p: r.parent_uuid, a: !!r.archived });
  const archCache = new Map<string, boolean>();
  const inArchive = (id: string): boolean => {
    const hit = archCache.get(id);
    if (hit !== undefined) return hit;
    let x: string | null = id;
    let res = false;
    // 50 salti bastano per qualunque albero vero: il limite protegge da un ciclo nei dati
    for (let i = 0; x && i < 50; i++) {
      const d = decks.get(x);
      if (!d) break;
      if (d.a) {
        res = true;
        break;
      }
      x = d.p;
    }
    archCache.set(id, res);
    return res;
  };

  // il tastino: la data più vecchia per ogni carta
  const tap = new Map<string, string>();
  for (const r of db.all<{ t: string; c: number; d: string | null }>(
    `SELECT target_uuid AS t, is_child AS c, MIN(learnt_date) AS d FROM ${T.learnt} GROUP BY target_uuid, is_child`,
  )) {
    if (r.d) tap.set(`${r.c ? 'c' : 'p'}${r.t}`, r.d.slice(0, 10));
  }

  // la storia di ogni carta, un passo alla volta: il primo giorno in cui arriva a «la sai»
  const step = new Map<string, LevelStep>();
  const first = new Map<string, string>();
  for (const r of db.all<{
    card: string | null;
    child: string | null;
    a: string;
    d: string;
    retry: number;
  }>(
    `SELECT p.card_uuid AS card, p.child_uuid AS child, p.user_answer AS a, substr(p.play_date, 1, 10) AS d,
            ${REVIEW_DEPTH.depth} AS retry
       FROM ${T.plays} p LEFT JOIN fc_games g ON g.uuid = p.game_uuid${REVIEW_DEPTH.join}
      WHERE p.user_answer IN ('Correct', 'Wrong') AND p.play_date IS NOT NULL
      ORDER BY p.play_date ASC, p.rowid ASC`,
  )) {
    const k = r.child ? `c${r.child}` : r.card ? `p${r.card}` : '';
    if (!k || !units.has(k)) continue;
    const st = advance(step.get(k) ?? START_STEP, answerLetter(r.a === 'Correct', r.retry));
    step.set(k, st);
    if (isKnown(st.liv, st.n) && !first.has(k)) first.set(k, r.d);
  }

  const out = new Map<string, LearnedUnit>();
  for (const [k, u] of units) {
    const a = tap.get(k);
    const b = first.get(k);
    const st = step.get(k);
    out.set(k, {
      ...u,
      when: a !== undefined && b !== undefined ? (a < b ? a : b) : (a ?? b),
      now: a !== undefined || (st ? isKnown(st.liv, st.n) : false) || inArchive(u.deck),
    });
  }
  return out;
}

/** [AAAA-MM-GG → quante carte imparate quel giorno], in ordine di data. */
export function learnedDays(db: SqlDb, kind: LearnedKind): Map<string, number> {
  const days = new Map<string, number>();
  for (const u of learnedUnits(db, kind).values()) {
    if (u.when !== undefined) days.set(u.when, (days.get(u.when) ?? 0) + 1);
  }
  return new Map([...days].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
}

/**
 * Le carte che contano e quelle che sai adesso (`fcv_conosciute` del sito: col tastino, al livello «la sai» o in un ramo
 * archiviato), in tutto e per corso. Sono i numeri della pagina principale delle flashcard.
 */
export function learnedTotals(
  db: SqlDb,
  kind: LearnedKind,
): { units: number; known: number; perCourse: Map<string, { units: number; known: number }> } {
  let known = 0;
  const perCourse = new Map<string, { units: number; known: number }>();
  const all = learnedUnits(db, kind);
  for (const u of all.values()) {
    const c = perCourse.get(u.course) ?? { units: 0, known: 0 };
    c.units++;
    if (u.now) {
      c.known++;
      known++;
    }
    perCourse.set(u.course, c);
  }
  return { units: all.size, known, perCourse };
}

/** Un'asse del grafico: il valore, l'etichetta e se è il periodo di adesso. */
export interface LearnedBar {
  v: number;
  label: string;
  now: boolean;
}
export type LearnedStep = 'day' | 'week' | 'month';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Le barre del grafico: 14 giorni, 8 settimane (da lunedì) o 6 mesi, fino a `today` («AAAA-MM-GG»). */
export function learnedBars(
  days: ReadonlyMap<string, number>,
  step: LearnedStep,
  today: string,
  monthName: (d: Date) => string,
): LearnedBar[] {
  const now = new Date(`${today}T12:00:00`);
  const out: LearnedBar[] = [];
  if (step === 'day') {
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      out.push({ v: days.get(iso(d)) ?? 0, label: String(d.getDate()), now: i === 0 });
    }
  } else if (step === 'week') {
    const mon = new Date(now);
    mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    for (let i = 7; i >= 0; i--) {
      const from = new Date(mon);
      from.setDate(from.getDate() - i * 7);
      let n = 0;
      for (let j = 0; j < 7; j++) {
        const d = new Date(from);
        d.setDate(d.getDate() + j);
        n += days.get(iso(d)) ?? 0;
      }
      out.push({ v: n, label: `${from.getDate()}/${from.getMonth() + 1}`, now: i === 0 });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const prefix = iso(d).slice(0, 7);
      let n = 0;
      for (const [day, v] of days) if (day.slice(0, 7) === prefix) n += v;
      out.push({ v: n, label: monthName(d), now: i === 0 });
    }
  }
  return out;
}

/** I «+N» di oggi, questa settimana e questo mese. */
export function learnedChips(
  days: ReadonlyMap<string, number>,
  today: string,
): { today: number; week: number; month: number } {
  const now = new Date(`${today}T12:00:00`);
  const mon = new Date(now);
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const monIso = iso(mon);
  const month = today.slice(0, 7);
  const out = { today: 0, week: 0, month: 0 };
  for (const [day, n] of days) {
    if (day === today) out.today += n;
    if (day >= monIso && day <= today) out.week += n;
    if (day.slice(0, 7) === month) out.month += n;
  }
  return out;
}
