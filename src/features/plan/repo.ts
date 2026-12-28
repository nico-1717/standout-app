import { uuidv7 } from 'uuidv7';

import type { SqlDb } from '@/core/db/sqldb';
import { enqueue } from '@/core/sync/outbox';
import { deleteRow, patchRow, upsertRow } from '@/core/sync/rows';
import type { WireValue } from '@/core/sync/types';
import { perUserUuid, planDayUuid, planGoalUuid, planPaintUuid } from '@/core/sync/uuid5';

import {
  calendarNodes,
  inkUntil,
  skippedYesterday,
  type Block,
  type CalData,
  type CalEvent,
  type CalSource,
  type Proposal,
} from './calendar';
import {
  GOAL_KINDS,
  PRIORITIES,
  addDays,
  capacity,
  deadlineOf,
  inherit,
  measuredPace,
  paintedFor,
  plan,
  subtree,
  type BlockKind,
  type Goal,
  type GoalKind,
  type PlanNode,
  type PlanResult,
  type PlanSettings,
  type Priority,
  isRest,
} from './engine';
import { shareOut } from './parts';
import { parseWeek, toDoOn, toParts, weekOf, type ToDo } from './repeat';
import { NO_TIMES, readTimes, writeTimes, type StudyTimes } from './time';

/* ---------------- tipi ---------------- */

/** Le impostazioni già risolte, col ritmo misurato di chi non ha scelto niente. */
export interface ResolvedSettings extends PlanSettings {
  measured: { weekday: number; weekend: number; days: number; enough: boolean };
}

/** Giorni evidenziati e cancellati di un progetto. */
export interface Mark {
  id: string;
  add: string[];
  remove: string[];
}

export interface GoalInput {
  kind?: GoalKind;
  priority?: Priority;
  active?: boolean;
  minutes?: number;
  locked?: boolean;
  /** `undefined` = non si tocca, `null` = si toglie */
  deadline?: string | null;
  start?: string | null;
  items?: number | null;
  unitMinutes?: number | null;
  /** date, tipo e priorità anche ai sotto-progetti */
  cascade?: boolean;
}

interface GoalRow {
  uuid: string;
  project_uuid: string;
  active: number;
  minutes: number;
  locked: number;
  kind: string;
  priority: string;
  start_date: string | null;
  deadline: string | null;
  since: string | null;
  items: number | null;
  unit_minutes: number | null;
  week_minutes: string | null;
  repeat_until: string | null;
  repeat_skip: string | null;
}

/** What repeats, for the window «What I repeat» and to change it. */
export interface Repeat {
  project: string;
  week: number[];
  until: string | null;
  skip: string | null;
}

const GOAL_COLS =
  'uuid, project_uuid, active, minutes, locked, kind, priority, start_date, deadline, since, items, unit_minutes, week_minutes, repeat_until, repeat_skip';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(n)));
}

function asKind(v: string): GoalKind {
  return (GOAL_KINDS as string[]).includes(v) ? (v as GoalKind) : 'plain';
}

function asPriority(v: string): Priority {
  return (PRIORITIES as string[]).includes(v) ? (v as Priority) : 'should';
}

function toGoal(r: GoalRow): Goal {
  return {
    active: r.active === 1,
    minutes: r.minutes,
    locked: r.locked === 1,
    kind: asKind(r.kind),
    priority: asPriority(r.priority),
    start: r.start_date,
    deadline: r.deadline,
    since: r.since,
    items: r.items,
    unitMinutes: r.unit_minutes,
    week: parseWeek(r.week_minutes),
    until: r.repeat_until,
    skip: r.repeat_skip,
  };
}

/**
 * The time or the kind changed from the plan, which knows nothing of the week: who stays «every day» with other minutes has them
 * every day, who stops being «every day» does not repeat any more (pr_allinea on the website).
 */
function weekAfter(old: GoalRow | null | undefined, kind: GoalKind, minutes: number) {
  if (!old || old.kind !== 'daily') return {};
  if (kind !== 'daily') return { week_minutes: null, repeat_until: null, repeat_skip: null };
  if (minutes === old.minutes || !old.week_minutes) return {};
  return {
    week_minutes: minutes > 0 ? Array(7).fill(Math.min(600, minutes)).join(',') : null,
  };
}

/** Minuti da «HH:MM» (anche «HH:MM:SS»). */
function hm(t: string): number {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}

/**
 * Il piano dei progetti sul telefono: obiettivi, giorni evidenziati, blocchi del giorno e «il tuo tempo».
 * Ogni azione fa quello che fa la stessa azione di piano_api.php; le righe hanno gli stessi uuid del server
 * (UUIDv5 di progetto/giorno/tipo), così telefono e sito scrivono sulla stessa riga.
 */
export class PlanRepo {
  constructor(
    private readonly db: SqlDb,
    private readonly userId: number | string,
    private readonly now: () => Date = () => new Date(),
    private readonly clockIso: () => string = () => new Date().toISOString(),
    private readonly newId: () => string = uuidv7,
  ) {}

  today(): string {
    return localDay(this.now());
  }

  /* ---------------- lettura ---------------- */

  /** I progetti nell'ordine della lista, con i figli nello stesso ordine. */
  nodes(): PlanNode[] {
    const rows = this.db.all<{
      uuid: string;
      parent_uuid: string | null;
      status: string;
      due_date: string | null;
      target_date: string | null;
    }>(
      'SELECT uuid, parent_uuid, status, due_date, target_date FROM projects ORDER BY sort_key, uuid',
    );
    const map = new Map<string, PlanNode>();
    for (const r of rows)
      map.set(r.uuid, {
        id: r.uuid,
        parent: r.parent_uuid,
        status: r.status,
        kids: [],
        due: r.due_date || null,
        target: r.target_date || null,
      });
    for (const n of map.values()) if (n.parent !== null) map.get(n.parent)?.kids.push(n.id);
    return [...map.values()];
  }

  goals(): Map<string, Goal> {
    const out = new Map<string, Goal>();
    for (const r of this.db.all<GoalRow>(`SELECT ${GOAL_COLS} FROM plan_goals`))
      out.set(r.project_uuid, toGoal(r));
    return out;
  }

  private goalRow(projectUuid: string): GoalRow | null {
    return (
      this.db.all<GoalRow>(`SELECT ${GOAL_COLS} FROM plan_goals WHERE project_uuid = ?`, [
        projectUuid,
      ])[0] ?? null
    );
  }

  /** Minuti fatti: progetto → giorno → minuti, da una data in poi (tutto lo storico se manca). */
  done(from = '2000-01-01'): Map<string, Map<string, number>> {
    const out = new Map<string, Map<string, number>>();
    const rows = this.db.all<{ p: string; d: string; s: number }>(
      `SELECT project_uuid AS p, substr(start_time,1,10) AS d, SUM(COALESCE(duration_seconds,0)) AS s
       FROM pomodoro_sessions WHERE project_uuid IS NOT NULL AND substr(start_time,1,10) >= ?
       GROUP BY project_uuid, substr(start_time,1,10)`,
      [from],
    );
    for (const r of rows) {
      let m = out.get(r.p);
      if (!m) out.set(r.p, (m = new Map()));
      m.set(r.d, Math.round(r.s / 60));
    }
    return out;
  }

  /** Minuti di Pomodoro per giorno (di qualsiasi progetto): serve al ritmo misurato. */
  private minutesPerDay(from: string, to: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const r of this.db.all<{ d: string; s: number }>(
      `SELECT substr(start_time,1,10) AS d, SUM(COALESCE(duration_seconds,0)) AS s
       FROM pomodoro_sessions WHERE substr(start_time,1,10) >= ? AND substr(start_time,1,10) < ?
       GROUP BY substr(start_time,1,10)`,
      [from, to],
    ))
      out.set(r.d, r.s / 60);
    return out;
  }

  /** I giorni evidenziati: progetto → giorni (da una data in poi, o nell'intervallo). */
  painted(from: string, to?: string): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    const rows = to
      ? this.db.all<{ p: string; d: string }>(
          'SELECT project_uuid AS p, day AS d FROM plan_paint WHERE day BETWEEN ? AND ?',
          [from, to],
        )
      : this.db.all<{ p: string; d: string }>(
          'SELECT project_uuid AS p, day AS d FROM plan_paint WHERE day >= ?',
          [from],
        );
    for (const r of rows) {
      let s = out.get(r.p);
      if (!s) out.set(r.p, (s = new Set()));
      s.add(r.d);
    }
    return out;
  }

  /** What is to do on a day: what repeats and the blocks on the calendar, with how much is already done. */
  toDo(day: string): ToDo[] {
    const settings = this.settings();
    // on a rest day nothing is asked
    if (isRest(day, settings)) return [];
    const goals = this.goals();
    const blocks = new Map(
      this.db
        .all<{ p: string; m: number }>(
          'SELECT project_uuid AS p, SUM(minutes) AS m FROM plan_days WHERE day = ? GROUP BY project_uuid',
          [day],
        )
        .map((r) => [r.p, Number(r.m)]),
    );
    if (!blocks.size && ![...goals.values()].some((g) => weekOf(g))) return [];
    const seconds = new Map(
      this.db
        .all<{ p: string; s: number | null }>(
          `SELECT project_uuid AS p, SUM(duration_seconds) AS s FROM pomodoro_sessions
            WHERE project_uuid IS NOT NULL AND end_time IS NOT NULL AND substr(start_time,1,10) = ? GROUP BY project_uuid`,
          [day],
        )
        .map((r) => [r.p, Number(r.s ?? 0)]),
    );
    const light = settings.times.r.includes(day);
    const nodes = this.nodes();
    const painted = this.painted(day);
    const mine = toParts(blocks, nodes, goals, painted, settings.times.s, day);
    return toDoOn(nodes, goals, painted, mine, seconds, day, light);
  }

  /** Everything that repeats, in the order of the projects. */
  repeats(): Repeat[] {
    const goals = this.goals();
    const nodes = this.nodes();
    const map = new Map(nodes.map((n) => [n.id, n]));
    return nodes.flatMap((n) => {
      const g = goals.get(n.id);
      const week = g ? weekOf(g) : null;
      if (!g || !week || n.status === 'completed') return [];
      const ends = [g.until, g.kind === 'daily' ? inherit(map, goals, n.id, 'deadline') : null];
      const until = ends.reduce((a, b) => (a && b ? (a < b ? a : b) : (a ?? b)), null);
      return [{ project: n.id, week, until, skip: g.skip }];
    });
  }

  /**
   * Saves what a project repeats; `week` null = it does not repeat any more. A project without hours of its own becomes «every
   * day» (kind daily, as the plan already knew it); one that has its hours keeps them, and the repetition is on top.
   */
  saveRepeat(
    projectUuid: string,
    week: number[] | null,
    until: string | null,
    skip: string | null,
  ) {
    const old = this.goalRow(projectUuid);
    const none = { week_minutes: null, repeat_until: null, repeat_skip: null };
    if (!week || !week.some((m) => m > 0)) {
      if (!old) return;
      const daily = old.kind === 'daily';
      this.db.transaction(() =>
        this.writeGoal(projectUuid, {
          ...(daily ? { kind: 'plain' as GoalKind, minutes: 0, deadline: null } : {}),
          ...none,
        }),
      );
      return;
    }
    const csv = week.map((m) => clamp(m, 0, 600)).join(',');
    const own = !!old && old.kind !== 'daily' && old.minutes > 0;
    this.db.transaction(() =>
      this.writeGoal(
        projectUuid,
        own
          ? { active: true, week_minutes: csv, repeat_until: until, repeat_skip: skip }
          : {
              active: true,
              kind: 'daily',
              minutes: Math.max(...week),
              // «every day»: its end is its deadline, as in the plan
              deadline: until,
              ...(old ? {} : { since: this.today() }),
              week_minutes: csv,
              repeat_until: null,
              repeat_skip: skip,
            },
      ),
    );
  }

  /** I blocchi di studio messi a mano da una data in poi: giorno → progetto → minuti. */
  manual(from: string): Map<string, Map<string, number>> {
    const out = new Map<string, Map<string, number>>();
    for (const r of this.db.all<{ d: string; p: string; m: number }>(
      "SELECT day AS d, project_uuid AS p, minutes AS m FROM plan_days WHERE source = 'manual' AND kind = 'study' AND day >= ?",
      [from],
    )) {
      let m = out.get(r.d);
      if (!m) out.set(r.d, (m = new Map()));
      m.set(r.p, r.m);
    }
    return out;
  }

  /**
   * Minuti già presi dal planner (lezioni, visite…): solo eventi veri, senza ripetizione e senza progetto; quelli di tutto
   * il giorno contano 0 / 120 / 240 minuti secondo l'importanza.
   */
  busy(from: string, to: string): Map<string, number> {
    const out = new Map<string, number>();
    const rows = this.db.all<{
      event_date: string;
      is_all_day: number;
      importance: string;
      start_time: string;
      end_time: string;
    }>(
      `SELECT event_date, is_all_day, importance, start_time, end_time FROM planner_events
       WHERE event_date BETWEEN ? AND ? AND rrule IS NULL AND COALESCE(is_cancelled,0) = 0
         AND item_type = 'event' AND project_uuid IS NULL AND COALESCE(is_completed,0) = 0`,
      [from, to],
    );
    for (const r of rows) {
      let m: number;
      if (r.is_all_day === 1)
        m = r.importance === 'normal' ? 0 : r.importance === 'high' ? 120 : 240;
      else m = Math.max(0, Math.min(600, hm(r.end_time) - hm(r.start_time)));
      out.set(r.event_date, (out.get(r.event_date) ?? 0) + Math.round(m));
    }
    return out;
  }

  /** The important and very important dates of the planner between two days. */
  events(from: string, to: string): CalEvent[] {
    return this.db
      .all<{
        uuid: string;
        project_uuid: string | null;
        rrule: string | null;
        title: string;
        importance: string;
        is_all_day: number;
        start_time: string;
        event_date: string;
        fine: string;
      }>(
        `SELECT uuid, project_uuid, rrule, title, importance, is_all_day, start_time, event_date, COALESCE(end_date, event_date) AS fine
         FROM planner_events
         WHERE importance <> 'normal' AND item_type = 'event' AND COALESCE(is_cancelled,0) = 0
           AND event_date <= ? AND COALESCE(end_date, event_date) >= ?
         ORDER BY event_date, start_time LIMIT 1000`,
        [to, from],
      )
      .map((r) => ({
        id: r.uuid,
        project: r.project_uuid,
        title: r.title,
        high: r.importance === 'highest',
        from: r.event_date,
        to: r.fine,
        time: r.is_all_day === 1 ? null : r.start_time.slice(0, 5),
        repeats: !!r.rrule,
      }));
  }

  /* ---------------- quanto posso studiare ---------------- */

  private settingsRow() {
    return this.db.all<{
      weekday_min: number | null;
      weekend_min: number | null;
      rest_dow: number;
      buffer_days: number;
      floor_min: number;
      max_subjects: number;
      reviews: number;
      overrides: string | null;
      week_time: string | null;
    }>('SELECT * FROM plan_settings')[0];
  }

  settings(): ResolvedSettings {
    const today = this.today();
    const r = this.settingsRow();
    const measured = measuredPace(today, this.minutesPerDay(addDays(today, -60), today));
    const overrides: Record<string, number> = {};
    try {
      const j = JSON.parse(r?.overrides ?? '{}') as unknown;
      if (j && typeof j === 'object')
        for (const [d, m] of Object.entries(j as Record<string, unknown>))
          if (DAY_RE.test(d) && typeof m === 'number') overrides[d] = clamp(m, 0, 1440);
    } catch {
      /* rotto: come se non ci fosse */
    }
    return {
      restDow: r?.rest_dow ?? 0,
      bufferDays: r?.buffer_days ?? 0,
      floorMin: r?.floor_min ?? 15,
      maxSubjects: r?.max_subjects ?? 3,
      reviews: (r?.reviews ?? 0) === 1,
      weekdayEff: r?.weekday_min ?? measured.weekday,
      weekendEff: r?.weekend_min ?? measured.weekend,
      overrides,
      times: r?.week_time ? readTimes(r.week_time) : NO_TIMES,
      measured,
    };
  }

  /** Scrive solo i campi dati; la riga nasce la prima volta con i valori di sempre. */
  private writeSettings(fields: { overrides?: string | null; week_time?: string | null }): void {
    const uuid = perUserUuid('plan_settings', this.userId);
    const now = this.clockIso();
    const exists = this.db.all('SELECT 1 FROM plan_settings WHERE uuid = ?', [uuid]).length > 0;
    const patch = exists
      ? fields
      : {
          weekday_min: null,
          weekend_min: null,
          rest_dow: 0,
          buffer_days: 0,
          floor_min: 15,
          max_subjects: 3,
          reviews: false,
          overrides: null,
          ...fields,
        };
    this.db.transaction(() => {
      if (exists) patchRow(this.db, 'plan_settings', uuid, { ...patch, updated_at: now });
      else upsertRow(this.db, 'plan_settings', { uuid, ...patch, updated_at: now });
      enqueue(
        this.db,
        { table: 'plan_settings', uuid, op: 'upsert', isCreate: !exists, patch },
        now,
      );
    });
  }

  /** Quanto posso studiare: sempre, i mesi, le settimane, e fino a quando si guarda l'inchiostro. */
  saveTimes(t: StudyTimes): void {
    this.writeSettings({ week_time: writeTimes(t) });
  }

  /** Le ore libere di UN giorno (null = torna quelle di sempre). */
  saveFree(day: string, minutes: number | null): void {
    this.saveFreeDays([[day, minutes]]);
  }
  /** The same for many days together: the Rest highlighter puts them at zero. */
  saveFreeDays(list: [day: string, minutes: number | null][]): void {
    const days = new Map(list.filter(([d]) => DAY_RE.test(d)));
    if (!days.size) return;
    const old = addDays(this.today(), -60);
    const ov = Object.fromEntries(
      Object.entries(this.settings().overrides).filter(([d]) => d >= old && !days.has(d)),
    );
    for (const [d, m] of days) if (m !== null) ov[d] = clamp(m, 0, 1440);
    this.writeSettings({ overrides: Object.keys(ov).length ? JSON.stringify(ov) : null });
  }

  /** The other way of the Rest highlighter: the days when only what repeats rests, or no longer. */
  saveLight(list: [day: string, on: boolean][]): void {
    const old = addDays(this.today(), -60);
    const { times } = this.settings();
    const r = new Set(times.r.filter((d) => d >= old));
    for (const [d, on] of list)
      if (on) r.add(d);
      else r.delete(d);
    this.saveTimes({ ...times, r: [...r] });
  }

  /* ---------------- il calendario ---------------- */

  /** Fa il conto. Non scrive niente. */
  compute(o: { onlyPainted?: boolean; free?: ReadonlySet<string> } = {}): PlanResult {
    const today = this.today();
    return plan({
      today,
      nodes: this.nodes(),
      goals: this.byDays(),
      done: this.done(),
      manual: this.manual(today),
      painted: this.painted(today),
      busy: this.busy(today, addDays(today, 402)),
      settings: this.settings(),
      root: null,
      ...o,
    });
  }

  /**
   * The goals as the calendar counts them: who has highlighted days to come takes the time of those days, all of it, and the hours it was
   * given by hand are not looked at (they are still written: without days they count again). (pn_con_giorni on the website)
   */
  private byDays(): Map<string, Goal> {
    const lit = this.painted(this.today());
    return new Map(
      [...this.goals()].map(([id, g]) => [
        id,
        lit.get(id)?.size && g.kind !== 'daily' ? { ...g, minutes: 0 } : g,
      ]),
    );
  }

  /**
   * The free time of the highlighted days, given to the parts that have them: what the calendar shows, written among the blocks so that
   * the lists of the day know it too. (pn_riempi on the website)
   */
  private fill(result: PlanResult): { p: string; d: string; m: number }[] {
    const today = this.today();
    const painted = this.painted(today);
    const settings = this.settings();
    const manual = this.manual(today);
    const list = this.nodes();
    const map = new Map(list.map((n) => [n.id, n]));
    const goals = this.byDays();
    const hours = (id: string) => {
      const g = goals.get(id);
      return !!g?.active && g.kind !== 'daily' && g.minutes > 0;
    };
    const days = [...new Set([...painted.values()].flatMap((s) => [...s]))].sort();
    const busy = days.length ? this.busy(today, days.at(-1)!) : new Map<string, number>();
    const out: { p: string; d: string; m: number }[] = [];
    for (const d of days) {
      if (isRest(d, settings)) continue;
      let free = capacity(d, settings, busy);
      for (const k of result.rows.get(d)?.values() ?? []) free -= k.study ?? 0;
      for (const m of manual.get(d)?.values() ?? []) free -= m;
      if (free < 5) continue;
      const give = shareOut({
        list,
        day: d,
        painted,
        shares: settings.times.s,
        hours,
        closed: (id) => (deadlineOf(map, goals, id, today) ?? '9999') <= d,
      });
      for (const [p, x] of give(null, free)) {
        const m = Math.round(x / 5) * 5;
        if (m > 0) out.push({ p, d, m });
      }
    }
    return out;
  }

  /** L'ultimo conto fatto, finché nel database non cambia niente: lo usano sia chi scrive sia chi disegna. */
  private counted: { result: PlanResult; today: string; writes: number } | null = null;
  /** After which change of the database, and on what day, the hours were last shared out. */
  private shared: { today: string; writes: number } | null = null;
  private writes(): number {
    return Number(this.db.all<{ n: number }>('SELECT total_changes() AS n')[0]?.n ?? 0);
  }
  private count(): PlanResult {
    const today = this.today();
    const writes = this.writes();
    const old = this.counted;
    if (old && old.today === today && old.writes === writes) return old.result;
    const result = this.compute({ onlyPainted: true });
    this.counted = { result, today, writes };
    return result;
  }

  /**
   * Si evidenziano i giorni, le ore si dividono da sole: rifà il conto e scrive solo quello che cambia (pn_ridistribuisci). Si chiama
   * dopo ogni modifica e quando si apre il calendario: ogni mattina quello che ieri non è stato fatto va sui giorni dopo.
   * Dice se ha scritto qualcosa.
   */
  redistribute(): boolean {
    const today = this.today();
    const before = this.writes();
    if (this.shared?.today === today && this.shared.writes === before) return false;
    const goals = this.goals();
    const painted = this.painted(today);
    const now = this.db.all<{ p: string; d: string; k: BlockKind; m: number; s: string }>(
      'SELECT project_uuid AS p, day AS d, kind AS k, minutes AS m, source AS s FROM plan_days WHERE day >= ?',
      [today],
    );
    const key = (p: string, d: string, k: BlockKind) => `${d}|${p}|${k}`;
    this.db.transaction(() => {
      /* i blocchi del piano di prima, di progetti senza giorni evidenziati: i loro giorni si evidenziano, così non si perde niente */
      const list = this.nodes();
      const nodes = new Map(list.map((n) => [n.id, n]));
      const add = new Map<string, Set<string>>();
      for (const b of now) {
        const g = goals.get(b.p);
        if (b.s === 'manual' || b.k !== 'study' || !nodes.has(b.p)) continue;
        if (g?.kind === 'daily' || g?.week || paintedFor(nodes, painted, b.p) !== null) continue;
        let a: string | null = b.p;
        for (let guard = 0; a !== null && nodes.has(a) && guard < 30; guard++) {
          const s = add.get(a) ?? new Set<string>();
          add.set(a, s.add(b.d));
          a = nodes.get(a)!.parent;
        }
      }
      if (add.size) this.mark([...add].map(([id, days]) => ({ id, add: [...days], remove: [] })));

      const r = this.compute({ onlyPainted: true });
      const fresh = new Map<string, { p: string; d: string; m: number }>();
      for (const [d, per] of r.rows)
        for (const [p, k] of per) if (k.study) fresh.set(key(p, d, 'study'), { p, d, m: k.study });
      for (const f of this.fill(r)) {
        const k = key(f.p, f.d, 'study');
        fresh.set(k, { ...f, m: f.m + (fresh.get(k)?.m ?? 0) });
      }
      const kept = new Set<string>();
      for (const b of now) {
        const k = key(b.p, b.d, b.k);
        const f = fresh.get(k);
        if (b.s === 'manual' || (f && f.m === b.m)) kept.add(k);
        else if (!f) this.dropBlock(b.p, b.d, b.k);
      }
      for (const [k, f] of fresh) if (!kept.has(k)) this.putBlock(f.p, f.d, 'study', f.m, 'auto');
      this.counted = { result: r, today, writes: this.writes() };
      this.shared = { today, writes: this.counted.writes };
    });
    return this.writes() !== before;
  }

  /** Tutto quello che serve a disegnare il calendario fra due giorni. Legge e basta: prima si chiama `redistribute`. */
  calendar(from: string, to: string): CalData {
    const today = this.today();
    const result = this.count();
    const settings = this.settings();
    const source: CalSource = {
      today,
      nodes: this.nodes(),
      goals: this.byDays(),
      done: this.done(),
      painted: this.painted('0000-01-01'),
      settings,
      result,
    };
    const named = new Map(
      this.db
        .all<{ uuid: string; name: string; color: string | null }>(
          'SELECT uuid, name, color FROM projects',
        )
        .map((p) => [p.uuid, { name: p.name, color: p.color || '#8E8E93' }]),
    );
    const nodes = calendarNodes(source);
    // the hours given by hand still say up to when one is looking
    const until = inkUntil(source, calendarNodes({ ...source, goals: this.goals() }));

    const byDay = new Map<string, Map<string, number>>();
    const yesterday: Block[] = [];
    const y = addDays(today, -1);
    const low = from < y ? from : y;
    const high = to > addDays(today, 8) ? to : addDays(today, 8);
    const full = new Map<string, number>();
    for (const b of this.db.all<{ p: string; d: string; k: BlockKind; m: number; s: string }>(
      'SELECT project_uuid AS p, day AS d, kind AS k, minutes AS m, source AS s FROM plan_days WHERE day BETWEEN ? AND ?',
      [low, high],
    )) {
      if (b.d === y && b.k === 'study')
        yesterday.push({ project: b.p, day: b.d, minutes: b.m, manual: b.s === 'manual' });
      full.set(b.d, (full.get(b.d) ?? 0) + b.m);
      if (isRest(b.d, settings)) continue;
      // from today on, what the days are filled with is counted by the model, which knows how it is shared: here only what is planned
      if (b.d >= today && b.s !== 'manual') continue;
      const per = byDay.get(b.d) ?? new Map<string, number>();
      byDay.set(b.d, per.set(b.p, (per.get(b.p) ?? 0) + b.m));
    }
    for (const [d, rows] of result.rows)
      if (d >= from && d <= to)
        for (const [p, k] of rows) {
          if (!k.study) continue;
          const per = byDay.get(d) ?? new Map<string, number>();
          byDay.set(d, per.set(p, (per.get(p) ?? 0) + k.study));
        }
    const done = new Map<string, Map<string, number>>();
    for (const [p, per] of source.done)
      for (const [d, m] of per)
        if (d >= from && d <= to && m > 0)
          done.set(d, (done.get(d) ?? new Map<string, number>()).set(p, m));
    return {
      today,
      nodes: nodes.map((n) => ({ ...n, ...named.get(n.id)! })),
      painted: source.painted,
      plan: byDay,
      done,
      events: this.events(from, to),
      busy: this.busy(from < today ? from : today, to > until.day ? to : until.day),
      settings,
      measured: settings.measured,
      until: until.day,
      untilChosen: until.chosen,
      skipped: skippedYesterday(source, yesterday, full, this.busy(today, addDays(today, 8))),
      todo: this.toDo(today),
    };
  }

  /** «Evidenzia per me»: i giorni per chi non ci sta coi suoi (o non ne ha); `only` = un progetto con le sue parti. Non scrive niente. */
  propose(only: string | null): Proposal {
    const before = this.count();
    const branch = only && before.nodes.has(only) ? new Set(subtree(before.nodes, only)) : null;
    const free = new Set([...before.deficit.keys()].filter((id) => !branch || branch.has(id)));
    const r = this.compute({ free });
    const days = new Map<string, string[]>();
    let total = 0;
    let first: string | null = null;
    let last: string | null = null;
    for (const [d, per] of r.rows)
      for (const [id, k] of per) {
        if (!k.study || !free.has(id)) continue;
        days.set(id, [...(days.get(id) ?? []), d]);
        total += k.study;
        if (first === null || d < first) first = d;
        if (last === null || d > last) last = d;
      }
    const short = [...r.deficit]
      .filter(([id, m]) => m >= 5 && (!branch || branch.has(id)))
      .map(([id, m]) => ({ id, minutes: m, end: r.info.get(id)?.scad ?? null }))
      .sort((a, b) => b.minutes - a.minutes);
    return { days, total, first, last, short, missing: short.reduce((n, x) => n + x.minutes, 0) };
  }

  /**
   * What is left of the old Plan page, that marked whole months on a sub-project without marking who contains it: the calendar always
   * marks the parents too, so a day without its parent was highlighted by nobody and goes away. Only in these days: later on a project
   * moved under another one has to keep its own (pn_togli_avanzi() on the website).
   */
  dropLeftovers(): boolean {
    if (this.today() > '2026-12-31') return false;
    const nodes = new Map(this.nodes().map((n) => [n.id, n]));
    const painted = this.painted('0000-01-01');
    const out: Mark[] = [];
    for (const [id, days] of painted) {
      const remove = [...days].filter((d) => {
        let a = nodes.get(id)?.parent ?? null;
        for (let guard = 0; a !== null && nodes.has(a) && guard < 30; guard++) {
          // a parent that is finished is not on the calendar: there its part is on its own
          if (nodes.get(a)!.status === 'completed') return false;
          if (!painted.get(a)?.has(d)) return true;
          a = nodes.get(a)!.parent;
        }
        return false;
      });
      if (remove.length) out.push({ id, add: [], remove });
    }
    if (out.length) this.mark(out);
    return out.length > 0;
  }

  /** Evidenzia e cancella giorni (padri e figli li ha già messi chi chiama). Un giorno cancellato perde anche i suoi minuti. */
  mark(changes: Mark[]): void {
    const today = this.today();
    const now = this.clockIso();
    this.db.transaction(() => {
      for (const c of changes) {
        for (const day of c.add) {
          const uuid = planPaintUuid(c.id, day);
          if (!DAY_RE.test(day)) continue;
          if (this.db.all('SELECT 1 FROM plan_paint WHERE uuid = ?', [uuid]).length) continue;
          const row = { project_uuid: c.id, day };
          upsertRow(this.db, 'plan_paint', { uuid, ...row });
          enqueue(
            this.db,
            { table: 'plan_paint', uuid, op: 'upsert', isCreate: true, patch: row },
            now,
          );
        }
        for (const day of c.remove) {
          const uuid = planPaintUuid(c.id, day);
          if (this.db.all('SELECT 1 FROM plan_paint WHERE uuid = ?', [uuid]).length) {
            deleteRow(this.db, 'plan_paint', uuid);
            enqueue(this.db, { table: 'plan_paint', uuid, op: 'delete' }, now);
          }
          if (day < today) continue;
          this.dropBlock(c.id, day, 'study');
          this.dropBlock(c.id, day, 'review');
        }
      }
    });
  }

  /** Le ore dei progetti, in minuti, tutte insieme (un padre e le sue parti). */
  ink(list: { id: string; minutes: number }[]): void {
    const today = this.today();
    this.db.transaction(() => {
      for (const { id, minutes } of list) {
        const m = clamp(minutes, 0, 600000);
        const old = this.goalRow(id);
        if (!old) {
          if (m > 0) this.writeGoal(id, { minutes: m, since: today });
          continue;
        }
        if (old.kind === 'daily') {
          // si ripeteva e basta: ora ha anche le sue ore, e continua a ripetersi
          if (m <= 0) continue;
          const week = weekOf(toGoal(old));
          this.writeGoal(id, {
            active: true,
            kind: 'plain',
            minutes: m,
            deadline: null,
            since: today,
            ...(week ? { week_minutes: week.join(','), repeat_until: old.deadline } : {}),
          });
          continue;
        }
        this.writeGoal(id, {
          active: true,
          minutes: m,
          since: old.minutes === 0 || !old.since ? today : old.since,
          items: null,
          unit_minutes: null,
          ...(old.kind === 'count' ? { kind: 'plain' as GoalKind } : {}),
        });
      }
    });
  }

  /** Cosa viene prima. */
  priority(projectUuid: string, prio: Priority): void {
    this.db.transaction(() => this.writeGoal(projectUuid, { priority: prio }));
  }

  /** I minuti di un progetto in un giorno, a mano; null = torna a farli il conto. */
  dayMinutes(projectUuid: string, day: string, minutes: number | null): void {
    if (!DAY_RE.test(day)) return;
    const m = minutes === null ? 0 : clamp(minutes, 0, 1440);
    this.db.transaction(() => {
      this.dropBlock(projectUuid, day, 'review');
      if (m > 0) this.putBlock(projectUuid, day, 'study', m, 'manual');
      else this.dropBlock(projectUuid, day, 'study');
    });
  }

  /* ---------------- obiettivi ---------------- */

  /** Scrive i campi dati di un obiettivo (crea la riga se manca). Ritorna se qualcosa è cambiato. */
  private writeGoal(
    projectUuid: string,
    fields: Partial<{
      active: boolean;
      minutes: number;
      locked: boolean;
      kind: GoalKind;
      priority: Priority;
      start_date: string | null;
      deadline: string | null;
      since: string | null;
      items: number | null;
      unit_minutes: number | null;
      week_minutes: string | null;
      repeat_until: string | null;
      repeat_skip: string | null;
    }>,
  ): void {
    const now = this.clockIso();
    const old = this.goalRow(projectUuid);
    if (old) {
      const patch: Record<string, WireValue> = {};
      const local: Record<string, WireValue> = {};
      const cur: Record<string, unknown> = {
        active: old.active === 1,
        minutes: old.minutes,
        locked: old.locked === 1,
        kind: old.kind,
        priority: old.priority,
        start_date: old.start_date,
        deadline: old.deadline,
        since: old.since,
        items: old.items,
        unit_minutes: old.unit_minutes,
        week_minutes: old.week_minutes,
        repeat_until: old.repeat_until,
        repeat_skip: old.repeat_skip,
      };
      for (const [k, v] of Object.entries(fields)) {
        if (cur[k] === v) continue;
        patch[k] = v as WireValue;
        local[k] = v as WireValue;
      }
      if (!Object.keys(patch).length) return;
      patchRow(this.db, 'plan_goals', old.uuid, { ...local, updated_at: now });
      enqueue(this.db, { table: 'plan_goals', uuid: old.uuid, op: 'upsert', patch }, now);
      return;
    }
    const uuid = planGoalUuid(projectUuid);
    const full = {
      active: true,
      minutes: 0,
      locked: false,
      kind: 'plain' as GoalKind,
      priority: 'should' as Priority,
      start_date: null,
      deadline: null,
      since: null,
      items: null,
      unit_minutes: null,
      week_minutes: null,
      repeat_until: null,
      repeat_skip: null,
      ...fields,
    };
    upsertRow(this.db, 'plan_goals', { uuid, project_uuid: projectUuid, ...full, updated_at: now });
    enqueue(
      this.db,
      {
        table: 'plan_goals',
        uuid,
        op: 'upsert',
        isCreate: true,
        patch: { project_uuid: projectUuid, ...full },
      },
      now,
    );
  }

  /**
   * Tempo, tipo, priorità e date di UN progetto (goal_save). Un obiettivo «a elementi» ha minuti = voci × minuti a voce;
   * `since` (da quando si contano i pomodori) è oggi la prima volta che il tempo passa da 0 a qualcosa.
   */
  saveGoal(projectUuid: string, input: GoalInput): number {
    const old = this.goalRow(projectUuid);
    const kind = input.kind ?? (old ? asKind(old.kind) : 'plain');
    const priority = input.priority ?? (old ? asPriority(old.priority) : 'should');
    const active = input.active ?? (old ? old.active === 1 : true);
    const items =
      input.items === undefined
        ? (old?.items ?? null)
        : input.items === null
          ? null
          : clamp(input.items, 0, 100000);
    const unit =
      input.unitMinutes === undefined
        ? (old?.unit_minutes ?? null)
        : input.unitMinutes === null
          ? null
          : clamp(input.unitMinutes, 0, 1440);
    let minutes = clamp(input.minutes ?? old?.minutes ?? 0, 0, 600000);
    if (kind === 'count' && items !== null && unit !== null && items > 0 && unit > 0)
      minutes = clamp(items * unit, 0, 600000);
    const locked = input.locked ?? (old ? old.locked === 1 : false);
    const deadline = input.deadline === undefined ? (old?.deadline ?? null) : input.deadline;
    const start = input.start === undefined ? (old?.start_date ?? null) : input.start;
    let since = old?.since ?? null;
    if (!old || (old.minutes === 0 && minutes > 0)) since = this.today();
    for (const d of [deadline, start]) if (d !== null && !DAY_RE.test(d)) return old?.minutes ?? 0;

    this.db.transaction(() => {
      this.writeGoal(projectUuid, {
        active,
        minutes,
        locked,
        kind,
        priority,
        start_date: start,
        deadline,
        since,
        items,
        unit_minutes: unit,
        ...weekAfter(old, kind, minutes),
      });
      if (input.cascade) {
        for (const k of this.descendants(projectUuid)) {
          const g = this.goalRow(k);
          if (g) this.writeGoal(k, { kind, priority, deadline, start_date: start });
          else
            this.writeGoal(k, {
              active,
              minutes: 0,
              kind,
              priority,
              deadline,
              start_date: start,
              since: null,
            });
        }
      }
    });
    return minutes;
  }

  private descendants(projectUuid: string): string[] {
    const nodes = new Map(this.nodes().map((n) => [n.id, n]));
    return subtree(nodes, projectUuid).filter((x) => x !== projectUuid);
  }

  /* ---------------- blocchi ---------------- */

  private putBlock(
    projectUuid: string,
    day: string,
    kind: BlockKind,
    minutes: number,
    source: 'auto' | 'manual',
  ): void {
    const uuid = planDayUuid(projectUuid, day, kind);
    const now = this.clockIso();
    const old = this.db.all<{ minutes: number; source: string }>(
      'SELECT minutes, source FROM plan_days WHERE uuid = ?',
      [uuid],
    )[0];
    if (old) {
      if (old.minutes === minutes && old.source === source) return;
      const patch: Record<string, WireValue> = {};
      if (old.minutes !== minutes) patch.minutes = minutes;
      if (old.source !== source) patch.source = source;
      patchRow(this.db, 'plan_days', uuid, { ...patch, updated_at: now });
      enqueue(this.db, { table: 'plan_days', uuid, op: 'upsert', patch }, now);
      return;
    }
    upsertRow(this.db, 'plan_days', {
      uuid,
      project_uuid: projectUuid,
      day,
      kind,
      minutes,
      source,
      updated_at: now,
    });
    enqueue(
      this.db,
      {
        table: 'plan_days',
        uuid,
        op: 'upsert',
        isCreate: true,
        patch: { project_uuid: projectUuid, day, kind, minutes, source },
      },
      now,
    );
  }

  private dropBlock(projectUuid: string, day: string, kind: BlockKind): void {
    const uuid = planDayUuid(projectUuid, day, kind);
    if (!this.db.all('SELECT 1 FROM plan_days WHERE uuid = ?', [uuid]).length) return;
    deleteRow(this.db, 'plan_days', uuid);
    enqueue(this.db, { table: 'plan_days', uuid, op: 'delete' }, this.clockIso());
  }

  /** The minutes chosen for a block of today: they are all of them, so its review goes; 0 takes it off. */
  setToday(projectUuid: string, minutes: number): void {
    const today = this.today();
    const m = clamp(minutes, 0, 600);
    this.db.transaction(() => {
      this.dropBlock(projectUuid, today, 'review');
      if (m <= 0) this.dropBlock(projectUuid, today, 'study');
      else this.putBlock(projectUuid, today, 'study', m, 'manual');
    });
  }

  /* ---------------- ieri e oggi ---------------- */

  /**
   * Ieri non è andata (skip_fix): ieri si riduce a ciò che è stato fatto davvero; con `move` il resto va nel giorno scelto
   * (da oggi in poi). Un'attività «ogni giorno» non si recupera.
   */
  skipFix(projectUuid: string, mode: 'move' | 'leave', to?: string): void {
    const today = this.today();
    const yesterday = addDays(today, -1);
    const goal = this.goalRow(projectUuid);
    const how = goal && weekOf(toGoal(goal)) ? 'leave' : mode;
    const uuid = planDayUuid(projectUuid, yesterday, 'study');
    const row = this.db.all<{ minutes: number }>('SELECT minutes FROM plan_days WHERE uuid = ?', [
      uuid,
    ])[0];
    if (!row) return;
    const done = this.done(yesterday).get(projectUuid)?.get(yesterday) ?? 0;
    const missing = Math.max(0, row.minutes - done);
    this.db.transaction(() => {
      if (done > 0) this.putBlock(projectUuid, yesterday, 'study', done, 'manual');
      else this.dropBlock(projectUuid, yesterday, 'study');
      if (how === 'move' && missing > 0) {
        let target = to && DAY_RE.test(to) ? to : today;
        if (target < today) target = today;
        const t = this.db.all<{ minutes: number }>('SELECT minutes FROM plan_days WHERE uuid = ?', [
          planDayUuid(projectUuid, target, 'study'),
        ])[0];
        this.putBlock(
          projectUuid,
          target,
          'study',
          Math.min(1440, (t?.minutes ?? 0) + missing),
          'manual',
        );
      }
    });
  }
}
