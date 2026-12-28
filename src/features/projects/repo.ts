import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { uuidv7 } from 'uuidv7';

import type { SqlDb } from '@/core/db/sqldb';
import { enqueue } from '@/core/sync/outbox';
import { deleteRow, patchRow, upsertRow } from '@/core/sync/rows';
import type { WireValue } from '@/core/sync/types';

import {
  byId,
  childrenOf,
  inheritedColor,
  nextStatus,
  subtreeIds,
  withSessions,
  wouldCycle,
  type Project,
  type ProjectStatus,
} from './logic';

const COLS = `uuid, parent_uuid, name, notes, status, color, color_edited, target_date, due_date, todo_enabled,
  is_favorite, fav_order, sort_key, study_event_uuid, study_start, study_end, study_pomodori_stimati, study_ripasso_di_uuid,
  study_ripasso_n, created_at`;

/** A day n days after another («YYYY-MM-DD»). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/** Cosa si può cambiare di un progetto. `color: null` = automatico (segue il padre). */
export interface ProjectPatch {
  name?: string;
  notes?: string;
  color?: string | null;
  target_date?: string | null;
  due_date?: string | null;
  todo_enabled?: boolean;
  is_favorite?: boolean;
  study_pomodori_stimati?: number | null;
}

/** Quello che serve per tornare indietro dopo «completato a cascata». */
export interface StatusSnapshot {
  uuid: string;
  status: ProjectStatus;
}

/** One project to its place: inside whom, and between which two brothers (neither = last). */
export interface ProjectMove {
  id: string;
  parent: string | null;
  before: string | null;
  after: string | null;
}
class CannotMove extends Error {}

/** The longest key the server takes (lib/sync_chiavi.php). */
const KEY_MAX = 40;

/**
 * I progetti sul telefono. Come sul sito (progetti.php): il colore si eredita dal padre finché non lo scegli tu e passa ai figli
 * «automatici»; nessun progetto va dentro se stesso; il nome non è mai vuoto. Il server rifà gli stessi controlli: se rifiuta,
 * il motore rimette la riga com'era.
 */
export class ProjectsRepo {
  constructor(
    private readonly db: SqlDb,
    private readonly clock: () => string = () => new Date().toISOString(),
    private readonly newId: () => string = uuidv7,
  ) {}

  all(): Project[] {
    return this.db.all<Project>(`SELECT ${COLS} FROM projects ORDER BY sort_key, uuid`);
  }

  get(uuid: string): Project | null {
    return this.db.all<Project>(`SELECT ${COLS} FROM projects WHERE uuid = ?`, [uuid])[0] ?? null;
  }

  /** Chi ha almeno un Pomodoro (suo o più giù): per «solo quelli con pomodori». */
  worked(): Set<string> {
    const ids = this.db
      .all<{ p: string }>(
        'SELECT DISTINCT project_uuid AS p FROM pomodoro_sessions WHERE project_uuid IS NOT NULL',
      )
      .map((r) => r.p);
    return withSessions(this.all(), ids);
  }

  /** I secondi di lavoro chiusi di ogni progetto, con quelli dei sotto-progetti dentro. */
  totals(): Map<string, number> {
    const own = new Map<string, number>();
    for (const r of this.db.all<{ p: string; s: number }>(
      'SELECT project_uuid AS p, SUM(duration_seconds) AS s FROM pomodoro_sessions WHERE project_uuid IS NOT NULL AND end_time IS NOT NULL GROUP BY project_uuid',
    ))
      own.set(r.p, r.s);
    const all = this.all();
    const map = byId(all);
    const out = new Map<string, number>();
    for (const [id, secs] of own) {
      let cur: string | null = id;
      for (let guard = 0; cur && guard < 60; guard++) {
        if (!map.has(cur)) break;
        out.set(cur, (out.get(cur) ?? 0) + secs);
        cur = map.get(cur)!.parent_uuid;
      }
    }
    return out;
  }

  private lastFavourite(): number {
    return (
      this.db.all<{ m: number | null }>(
        'SELECT MAX(fav_order) AS m FROM projects WHERE is_favorite = 1',
      )[0]?.m ?? -1
    );
  }

  /** The favourites in their order: those never dragged come last, by name. */
  favourites(): string[] {
    return this.db
      .all<{ uuid: string }>(
        'SELECT uuid FROM projects WHERE is_favorite = 1 ORDER BY fav_order IS NULL, fav_order, name COLLATE NOCASE, uuid',
      )
      .map((r) => r.uuid);
  }

  /** The favourites dragged in the window of the star: all of them, in the new order. */
  orderFavourites(ids: string[]): void {
    const place = new Map(
      this.db
        .all<{ uuid: string; fav_order: number | null }>(
          'SELECT uuid, fav_order FROM projects WHERE is_favorite = 1',
        )
        .map((r) => [r.uuid, r.fav_order]),
    );
    this.db.transaction(() => {
      const now = this.clock();
      ids
        .filter((id) => place.has(id))
        .forEach((uuid, i) => {
          if (place.get(uuid) === i) return;
          const patch = { fav_order: i };
          patchRow(this.db, 'projects', uuid, { ...patch, updated_at: now });
          enqueue(this.db, { table: 'projects', uuid, op: 'upsert', patch }, now);
        });
    });
  }

  /** The seconds of the last twelve weeks (from Monday) of every project, with those of its sub-projects: it is the wave. */
  weeks(today: string): Map<string, number[]> {
    const monday = addDays(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7) - 77);
    const up = new Map(this.all().map((p) => [p.uuid, p.parent_uuid]));
    const out = new Map<string, number[]>();
    for (const r of this.db.all<{ p: string; d: string; s: number }>(
      `SELECT project_uuid AS p, substr(start_time, 1, 10) AS d, SUM(duration_seconds) AS s FROM pomodoro_sessions
        WHERE project_uuid IS NOT NULL AND start_time >= ? GROUP BY project_uuid, d`,
      [monday],
    )) {
      const week = Math.floor(daysBetween(monday, r.d) / 7);
      if (week < 0 || week > 11) continue;
      let cur: string | null = r.p;
      for (let guard = 0; cur && up.has(cur) && guard < 60; guard++) {
        const w = out.get(cur) ?? new Array<number>(12).fill(0);
        w[week] = (w[week] ?? 0) + Number(r.s ?? 0);
        out.set(cur, w);
        cur = up.get(cur) ?? null;
      }
    }
    return out;
  }

  /** The last seven days of every project (today is the last): studied or not, sub-projects too. */
  lastDays(today: string): Map<string, boolean[]> {
    const from = addDays(today, -6);
    const up = new Map(this.all().map((p) => [p.uuid, p.parent_uuid]));
    const out = new Map<string, boolean[]>();
    for (const r of this.db.all<{ p: string; d: string }>(
      `SELECT DISTINCT project_uuid AS p, substr(start_time, 1, 10) AS d FROM pomodoro_sessions
        WHERE project_uuid IS NOT NULL AND start_time >= ? AND duration_seconds > 0`,
      [from],
    )) {
      const day = daysBetween(from, r.d);
      if (day < 0 || day > 6) continue;
      let cur: string | null = r.p;
      for (let guard = 0; cur && up.has(cur) && guard < 60; guard++) {
        const w = out.get(cur) ?? new Array<boolean>(7).fill(false);
        w[day] = true;
        out.set(cur, w);
        cur = up.get(cur) ?? null;
      }
    }
    return out;
  }

  /** The minutes of a project, sub-projects too, in the seven days of the week of `today` (Monday first). */
  weekMinutes(project: string, today: string): number[] {
    const day = new Date(`${today}T12:00:00Z`).getUTCDay();
    const from = addDays(today, -((day + 6) % 7));
    const seconds = new Array<number>(7).fill(0);
    const ids = subtreeIds(this.all(), project);
    for (const r of this.db.all<{ d: string; s: number }>(
      `SELECT substr(start_time, 1, 10) AS d, SUM(duration_seconds) AS s FROM pomodoro_sessions
        WHERE end_time IS NOT NULL AND start_time >= ? AND project_uuid IN (${ids.map(() => '?').join(',')})
        GROUP BY d`,
      [from, ...ids],
    )) {
      const i = daysBetween(from, r.d);
      if (i >= 0 && i < 7) seconds[i] = Number(r.s);
    }
    return seconds.map((s) => Math.floor(s / 60));
  }

  /** The project worked on last, or null. */
  lastWorked(): string | null {
    return (
      this.db.all<{ p: string }>(
        'SELECT project_uuid AS p FROM pomodoro_sessions WHERE project_uuid IS NOT NULL ORDER BY start_time DESC LIMIT 1',
      )[0]?.p ?? null
    );
  }

  /** I secondi di tutte le sessioni del Pomodoro di questo progetto soltanto (non dei sotto-progetti, né il tempo giocato con le flashcard). */
  ownSeconds(projectUuid: string): number {
    return (
      this.db.all<{ s: number }>(
        'SELECT COALESCE(SUM(duration_seconds), 0) AS s FROM pomodoro_sessions WHERE project_uuid = ? AND mode <> 2',
        [projectUuid],
      )[0]?.s ?? 0
    );
  }

  /** Quante sessioni del Pomodoro hanno uno di questi progetti (serve a chiedere cosa farne prima di cancellare). */
  sessionCount(projectUuids: string[]): number {
    if (!projectUuids.length) return 0;
    const ph = projectUuids.map(() => '?').join(',');
    return (
      this.db.all<{ n: number }>(
        `SELECT COUNT(*) AS n FROM pomodoro_sessions WHERE project_uuid IN (${ph})`,
        projectUuids,
      )[0]?.n ?? 0
    );
  }

  /**
   * Un posto fra due chiavi d'ordine, o null se le chiavi non lo permettono (uguali, vuote, rovesciate: càpita con
   * progetti arrivati dal sito). Chi chiama allora rinumera i fratelli con `renumber`.
   */
  private keyBetween(a: string | null, b: string | null): string | null {
    if (a === '' || b === '') return null;
    try {
      const k = generateKeyBetween(a, b);
      // after very many moves in the same point the key gets too long for the server: the brothers get new ones
      return k.length > KEY_MAX ? null : k;
    } catch {
      return null;
    }
  }

  /** Le chiavi dei fratelli sono tutte valide e in ordine stretto? Se no, un posto «fra due» non è affidabile. */
  private keysHealthy(keys: string[]): boolean {
    for (let i = 0; i < keys.length; i++) {
      if (!keys[i]) return false;
      if (i > 0 && this.keyBetween(keys[i - 1]!, keys[i]!) === null) return false;
    }
    return true;
  }

  /** Dà ai fratelli di `parent` chiavi nuove e in ordine, nell'ordine di `order`; ritorna la chiave di ognuno. */
  private renumber(order: string[]): Map<string, string> {
    const keys = generateNKeysBetween(null, null, order.length);
    const out = new Map<string, string>();
    const now = this.clock();
    order.forEach((id, i) => {
      const k = keys[i]!;
      out.set(id, k);
      patchRow(this.db, 'projects', id, { sort_key: k, updated_at: now });
      enqueue(this.db, { table: 'projects', uuid: id, op: 'upsert', patch: { sort_key: k } }, now);
    });
    return out;
  }

  private siblingKeys(parent: string | null): string[] {
    return childrenOf(this.all(), parent).map((p) => p.sort_key);
  }

  /** Il colore passa ai discendenti che non l'hanno scelto a mano (il server fa lo stesso: qui serve per vederlo subito). */
  private cascadeColor(all: Project[], uuid: string, color: string): void {
    for (const c of childrenOf(all, uuid)) {
      if (c.color_edited) continue;
      patchRow(this.db, 'projects', c.uuid, { color });
      c.color = color;
      this.cascadeColor(all, c.uuid, color);
    }
  }

  /**
   * Crea un progetto. `position`: «first» come il sito (il nuovo nasce primo), «last» quando lo scrivi dalla riga «Aggiungi»
   * in fondo. Ritorna l'uuid, o null se manca il nome.
   */
  create(input: {
    name: string;
    parent?: string | null;
    color?: string | null;
    notes?: string;
    target_date?: string | null;
    due_date?: string | null;
    position?: 'first' | 'last';
  }): string | null {
    const name = input.name.trim().slice(0, 200);
    if (!name) return null;
    const parent = input.parent ?? null;
    const all = this.all();
    if (parent && !all.some((p) => p.uuid === parent)) return null;
    const uuid = this.newId();
    this.db.transaction(() => {
      const keys = this.siblingKeys(parent);
      let key = !this.keysHealthy(keys)
        ? null
        : input.position === 'last'
          ? this.keyBetween(keys[keys.length - 1] ?? null, null)
          : this.keyBetween(null, keys[0] ?? null);
      if (key === null) {
        // chiavi dei fratelli rovinate: si rinumerano e la nuova va in fondo (o in cima)
        const ids = childrenOf(all, parent).map((p) => p.uuid);
        const fresh = this.renumber(ids);
        const last = ids.length ? fresh.get(ids[ids.length - 1]!)! : null;
        const first = ids.length ? fresh.get(ids[0]!)! : null;
        key =
          input.position === 'last'
            ? generateKeyBetween(last, null)
            : generateKeyBetween(null, first);
      }
      const edited = !!input.color;
      const color = input.color ?? inheritedColor(byId(all), parent);
      const now = this.clock();
      const patch: Record<string, WireValue> = {
        name,
        parent_uuid: parent,
        color,
        color_edited: edited,
        sort_key: key,
      };
      if (input.notes) patch.notes = input.notes;
      if (input.target_date) patch.target_date = input.target_date;
      if (input.due_date) patch.due_date = input.due_date;
      upsertRow(this.db, 'projects', {
        uuid,
        parent_uuid: parent,
        name,
        notes: input.notes ?? '',
        status: 'in_progress',
        color,
        color_edited: edited ? 1 : 0,
        target_date: input.target_date ?? null,
        due_date: input.due_date ?? null,
        todo_enabled: 0,
        is_favorite: 0,
        fav_order: null,
        sort_key: key,
        study_event_uuid: null,
        study_start: null,
        study_end: null,
        study_pomodori_stimati: null,
        study_ripasso_di_uuid: null,
        study_ripasso_n: null,
        created_at: now,
        updated_at: now,
      });
      enqueue(this.db, { table: 'projects', uuid, op: 'upsert', isCreate: true, patch }, now);
    });
    return uuid;
  }

  /** Cambia dei campi. Il nome vuoto non si salva. */
  update(uuid: string, p: ProjectPatch): boolean {
    const cur = this.get(uuid);
    if (!cur) return false;
    const patch: Record<string, WireValue> = {};
    if (p.name !== undefined) {
      const name = p.name.trim().slice(0, 200);
      if (!name) return false;
      if (name !== cur.name) patch.name = name;
    }
    if (p.notes !== undefined && p.notes !== cur.notes) patch.notes = p.notes.slice(0, 8000);
    if (p.target_date !== undefined && p.target_date !== cur.target_date)
      patch.target_date = p.target_date;
    if (p.due_date !== undefined && p.due_date !== cur.due_date) patch.due_date = p.due_date;
    if (p.todo_enabled !== undefined && p.todo_enabled !== !!cur.todo_enabled)
      patch.todo_enabled = p.todo_enabled;
    if (p.is_favorite !== undefined && p.is_favorite !== !!cur.is_favorite) {
      patch.is_favorite = p.is_favorite;
      // a new favourite goes last, one taken away loses its place
      patch.fav_order = p.is_favorite ? this.lastFavourite() + 1 : null;
    }
    if (
      p.study_pomodori_stimati !== undefined &&
      p.study_pomodori_stimati !== cur.study_pomodori_stimati
    )
      patch.study_pomodori_stimati = p.study_pomodori_stimati;
    let newColor: string | null = null;
    if (p.color !== undefined) {
      if (p.color === null) {
        // automatico: segue il padre ATTUALE
        if (cur.color_edited) {
          newColor = inheritedColor(byId(this.all()), cur.parent_uuid);
          patch.color_edited = false;
          patch.color = newColor;
        }
      } else if (p.color !== cur.color || !cur.color_edited) {
        newColor = p.color;
        patch.color = p.color;
        patch.color_edited = true;
      }
    }
    if (!Object.keys(patch).length) return true;
    this.db.transaction(() => {
      const now = this.clock();
      patchRow(this.db, 'projects', uuid, { ...patch, updated_at: now });
      enqueue(this.db, { table: 'projects', uuid, op: 'upsert', patch }, now);
      if (newColor) this.cascadeColor(this.all(), uuid, newColor);
    });
    return true;
  }

  /** Mette un progetto in un altro (o alla radice), in fondo ai suoi nuovi fratelli. Ritorna false se farebbe un ciclo. */
  move(uuid: string, newParent: string | null): boolean {
    const all = this.all();
    const cur = all.find((p) => p.uuid === uuid);
    if (!cur) return false;
    if (newParent && !all.some((p) => p.uuid === newParent)) return false;
    if (wouldCycle(all, uuid, newParent)) return false;
    if (cur.parent_uuid === newParent) return true;
    this.db.transaction(() => {
      const sibs = childrenOf(all, newParent).filter((p) => p.uuid !== uuid);
      let key = this.keysHealthy(sibs.map((p) => p.sort_key))
        ? this.keyBetween(sibs[sibs.length - 1]?.sort_key ?? null, null)
        : null;
      if (key === null) {
        const fresh = this.renumber([...sibs.map((p) => p.uuid), uuid]);
        key = fresh.get(uuid)!;
      }
      const patch: Record<string, WireValue> = { parent_uuid: newParent, sort_key: key };
      const local: Record<string, WireValue> = { ...patch };
      // un colore automatico segue il padre nuovo
      let color: string | null = null;
      if (!cur.color_edited) {
        color = inheritedColor(byId(all), newParent);
        local.color = color;
      }
      const now = this.clock();
      patchRow(this.db, 'projects', uuid, { ...local, updated_at: now });
      enqueue(this.db, { table: 'projects', uuid, op: 'upsert', patch }, now);
      if (color) this.cascadeColor(this.all(), uuid, color);
    });
    return true;
  }

  /**
   * Puts some projects each in its exact place, one after the other: all or nothing (the website's `prog_sposta`). Gives back the
   * moves that put everything back, or null when one cannot be done.
   */
  place(moves: ProjectMove[]): ProjectMove[] | null {
    const back: ProjectMove[] = [];
    const brothers = (parent: string | null, without: string) =>
      childrenOf(this.all(), parent)
        .map((p) => p.uuid)
        .filter((id) => id !== without);
    try {
      this.db.transaction(() => {
        for (const m of moves) {
          const cur = this.all().find((p) => p.uuid === m.id);
          if (!cur) throw new CannotMove();
          const sibs = childrenOf(this.all(), cur.parent_uuid).map((p) => p.uuid);
          const i = sibs.indexOf(m.id);
          back.unshift({
            id: m.id,
            parent: cur.parent_uuid,
            before: sibs[i - 1] ?? null,
            after: sibs[i + 1] ?? null,
          });
          if (!this.move(m.id, m.parent)) throw new CannotMove();
          const others = brothers(m.parent, m.id);
          const b = m.before ? others.indexOf(m.before) : -1;
          const a = m.after ? others.indexOf(m.after) : -1;
          const at = b >= 0 ? b + 1 : a >= 0 ? a : others.length;
          this.reorder(m.id, others[at - 1] ?? null, others[at] ?? null);
        }
      });
    } catch (e) {
      if (e instanceof CannotMove) return null;
      throw e;
    }
    return back;
  }

  /** Mette `uuid` tra `before` e `after` (fratelli dello stesso padre; null = in cima / in fondo). */
  reorder(uuid: string, before: string | null, after: string | null): void {
    const all = this.all();
    const me = all.find((p) => p.uuid === uuid);
    if (!me) return;
    const key = (id: string | null) =>
      id ? (all.find((p) => p.uuid === id)?.sort_key ?? null) : null;
    this.db.transaction(() => {
      const sibs = childrenOf(all, me.parent_uuid);
      const k = this.keysHealthy(sibs.map((p) => p.sort_key))
        ? this.keyBetween(key(before), key(after))
        : null;
      if (k !== null) {
        const now = this.clock();
        patchRow(this.db, 'projects', uuid, { sort_key: k, updated_at: now });
        enqueue(this.db, { table: 'projects', uuid, op: 'upsert', patch: { sort_key: k } }, now);
        return;
      }
      // chiavi che non fanno posto: tutti i fratelli ricevono chiavi nuove, con la riga nel posto voluto
      const others = childrenOf(all, me.parent_uuid)
        .map((p) => p.uuid)
        .filter((id) => id !== uuid);
      const at = before
        ? others.indexOf(before) + 1
        : after
          ? Math.max(0, others.indexOf(after))
          : others.length;
      others.splice(at, 0, uuid);
      this.renumber(others);
    });
  }

  /** Mette lo stato di UN progetto, senza toccare i discendenti (la spunta di un argomento di studio). */
  setStatus(uuid: string, status: ProjectStatus): boolean {
    const cur = this.get(uuid);
    if (!cur) return false;
    if (cur.status === status) return true;
    this.db.transaction(() => {
      const now = this.clock();
      patchRow(this.db, 'projects', uuid, { status, updated_at: now });
      enqueue(this.db, { table: 'projects', uuid, op: 'upsert', patch: { status } }, now);
    });
    return true;
  }

  /**
   * Il giro dello stato (in corso → completato → pianificato). Se si diventa «completato» tutti i discendenti diventano
   * completati e si ritorna il loro stato di prima (`snapshot`); uscendo da «completato», se ne passi uno, tornano com'erano.
   */
  cycleStatus(
    uuid: string,
    restore?: StatusSnapshot[],
  ): { status: ProjectStatus; snapshot: StatusSnapshot[] } | null {
    const all = this.all();
    const cur = all.find((p) => p.uuid === uuid);
    if (!cur) return null;
    const next = nextStatus(cur.status);
    const snapshot: StatusSnapshot[] = [];
    this.db.transaction(() => {
      const now = this.clock();
      const set = (id: string, status: ProjectStatus) => {
        patchRow(this.db, 'projects', id, { status, updated_at: now });
        enqueue(this.db, { table: 'projects', uuid: id, op: 'upsert', patch: { status } }, now);
      };
      set(uuid, next);
      if (next === 'completed') {
        for (const id of subtreeIds(all, uuid)) {
          if (id === uuid) continue;
          const c = all.find((p) => p.uuid === id)!;
          snapshot.push({ uuid: id, status: c.status });
          if (c.status !== 'completed') set(id, 'completed');
        }
      } else if (cur.status === 'completed' && restore) {
        const mine = new Set(subtreeIds(all, uuid));
        for (const r of restore) if (mine.has(r.uuid)) set(r.uuid, r.status);
      }
    });
    return { status: next, snapshot };
  }

  /**
   * Toglie un progetto e i suoi discendenti (il server li toglie a cascata). Le sessioni restano, senza progetto, a meno che
   * `deleteSessions`: allora si tolgono anche quelle del ramo.
   */
  remove(uuid: string, deleteSessions = false): void {
    const all = this.all();
    if (!all.some((p) => p.uuid === uuid)) return;
    const ids = subtreeIds(all, uuid);
    this.db.transaction(() => {
      const now = this.clock();
      const ph = ids.map(() => '?').join(',');
      const sessions = this.db.all<{ uuid: string }>(
        `SELECT uuid FROM pomodoro_sessions WHERE project_uuid IN (${ph})`,
        ids,
      );
      if (deleteSessions) {
        for (const s of sessions) {
          deleteRow(this.db, 'pomodoro_sessions', s.uuid);
          enqueue(this.db, { table: 'pomodoro_sessions', uuid: s.uuid, op: 'delete' }, now);
        }
      } else {
        this.db.run(
          `UPDATE pomodoro_sessions SET project_uuid = NULL WHERE project_uuid IN (${ph})`,
          ids,
        );
      }
      for (const id of ids) deleteRow(this.db, 'projects', id);
      enqueue(this.db, { table: 'projects', uuid, op: 'delete' }, now);
    });
  }
}
