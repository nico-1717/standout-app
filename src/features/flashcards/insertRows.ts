import type { SqlDb } from '@/core/db/sqldb';
import { getState, setState } from '@/core/sync/engine';

/**
 * One row of «Big Insert» (fc_insert.php): `kid` = a sub-card of the row above that is not a kid (or of its
 * siblings). `qi`/`ai` are the photos chosen for the question and the answer, `qa`/`aa` the recordings (files already
 * on the phone): they go up once the card exists.
 *
 * As on the website the rows stay on the page after saving: a saved row has the `id` of its card and `snap`, what was
 * saved (rowSnap); when they differ the row is «Edited» and the next save updates the card. A deleted saved row
 * (`del`) stays as a stub with «Restore» until the next save removes the card.
 */
export type Row = {
  q: string;
  a: string;
  kid?: boolean;
  qi?: string;
  ai?: string;
  /** le registrazioni per la domanda e per la risposta (m4a già sul telefono) */
  qa?: string;
  aa?: string;
  /** a word (language deck): its meaning, notes and examples; `q` is the word, `a` the translation, `qi` its picture */
  m?: string;
  n?: string;
  ex?: string[];
  /**
   * The examples of a word stay in their fields once saved: `exId` is, for each of `ex`, the id of its example (''
   * = not saved yet), `exSaved` what is saved now. An example in `exSaved` whose id is no longer in `exId` (or whose
   * field is empty) is deleted by the next save.
   */
  exId?: string[];
  exSaved?: SavedExample[];
  /** a picture link from the import: downloaded once the card exists */
  imgLink?: string;
  /** the card (or sub-card, or word) this row became when it was saved */
  id?: string;
  /** what was saved (rowSnap): when the row differs it is «Edited» */
  snap?: string;
  /** what the saved card is: a sub-card (true) or a card. When `kid` no longer matches, the save converts it */
  wasKid?: boolean;
  /** a saved sub-card: the card it is under. If the rows above change its father, the save moves it there */
  under?: string;
  /** deleted: a stub until the next save removes the card */
  del?: boolean;
  /** deleted together with its father (and restored with it) */
  cascade?: boolean;
  /** the concept of «Generate with AI» this row was written from (its place in the list) */
  concept?: number;
  /** written with formatting (a card from the deck, or by the AI): edited with the rich editor */
  rich?: boolean;
  /** a stable key on the page (rows move); a new one redraws the editors (the AI rewrote the row) */
  rk?: number;
};

export type SavedExample = { id: string; t: string };

export type NewCard = {
  q: string;
  a: string;
  kid: boolean;
  qi?: string;
  ai?: string;
  qa?: string;
  aa?: string;
  /** un link a un'immagine (dall'importazione): si scarica dopo e diventa l'immagine della domanda */
  imgLink?: string;
  m?: string;
  n?: string;
  ex?: string[];
};

export type MediaKey = 'qi' | 'ai' | 'qa' | 'aa';
const MEDIA: readonly MediaKey[] = ['qi', 'ai', 'qa', 'aa'];

/** La riga ha qualcosa: del testo o una foto. */
export const filled = (r: Row): boolean =>
  !!(
    r.q.trim() ||
    r.a.trim() ||
    r.qi ||
    r.ai ||
    r.qa ||
    r.aa ||
    r.imgLink ||
    r.m?.trim() ||
    r.n?.trim() ||
    r.ex?.some((e) => e.trim())
  );

/** Le righe da salvare: quelle con del testo o una foto; una figlia solo se il suo padre ha qualcosa. */
export function rowsToCreate(rows: readonly Row[]): NewCard[] {
  const out: NewCard[] = [];
  let parentOk = false;
  for (const r of rows) {
    const has = filled(r);
    if (!r.kid) parentOk = has;
    if (has && (!r.kid || parentOk))
      out.push({
        q: r.q,
        a: r.a,
        kid: !!r.kid,
        ...(r.qi ? { qi: r.qi } : {}),
        ...(r.ai ? { ai: r.ai } : {}),
        ...(r.qa ? { qa: r.qa } : {}),
        ...(r.aa ? { aa: r.aa } : {}),
        ...(r.m?.trim() ? { m: r.m } : {}),
        ...(r.n?.trim() ? { n: r.n } : {}),
        ...(r.ex?.some((e) => e.trim()) ? { ex: r.ex.filter((e) => e.trim()) } : {}),
      });
  }
  return out;
}

/* ------------------------------------------------------------------ state of a row */

const examplesOf = (r: Row): string[] => (r.ex ?? []).map((e) => e.trim()).filter(Boolean);

/** What a saved row holds (text, examples not yet sent, files): the row is «Edited» when this changes. */
export function rowSnap(r: Row): string {
  return JSON.stringify([
    r.q,
    r.a,
    r.m ?? '',
    r.n ?? '',
    examplesOf(r),
    r.qi ?? '',
    r.ai ?? '',
    r.qa ?? '',
    r.aa ?? '',
  ]);
}

/**
 * Puts the examples saved on the word (`saved`, with some text) into the fields of its row: on opening the page, and when
 * they changed elsewhere (the word's own page, the website). A field changed here and not saved yet stays as it is.
 */
export function syncExamples(r: Row, saved: readonly SavedExample[]): Row {
  const now = new Map(saved.map((e) => [e.id, e.t]));
  const was = new Map((r.exSaved ?? []).map((e) => [e.id, e.t]));
  const list: { t: string; id: string }[] = [];
  (r.ex ?? []).forEach((t, k) => {
    const id = r.exId?.[k] ?? '';
    const cur = now.get(id);
    if (!id) list.push({ t, id });
    else if (cur !== undefined)
      list.push({ t: t.trim() === was.get(id) && cur !== t.trim() ? cur : t, id });
    // deleted elsewhere: gone, unless it was being rewritten here
    else if (t.trim() !== was.get(id)) list.push({ t, id: '' });
  });
  const fresh = saved.filter((e) => !was.has(e.id) && !list.some((x) => x.id === e.id));
  if (fresh.length) {
    const at = list.findIndex((x) => !x.id);
    list.splice(at < 0 ? list.length : at, 0, ...fresh.map((e) => ({ t: e.t, id: e.id })));
    // the empty first field is not needed any more
    if (list[list.length - 1]?.id === '' && !list[list.length - 1]?.t.trim()) list.pop();
  }
  const ex = list.map((x) => x.t);
  const exId = list.map((x) => x.id);
  const same = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
    JSON.stringify(a ?? []) === JSON.stringify(b);
  if (same(r.ex, ex) && same(r.exId, exId) && same(r.exSaved, saved)) return r;
  const next: Row = { ...r, ex, exId, exSaved: [...saved] };
  if (r.snap !== undefined) {
    // what is saved changed: the other fields keep their own difference
    try {
      const snap = JSON.parse(r.snap) as unknown[];
      const order = exId.filter(Boolean);
      snap[4] = [...saved]
        .sort((a, b) => (order.indexOf(a.id) + 1 || 1e6) - (order.indexOf(b.id) + 1 || 1e6))
        .map((e) => e.t);
      next.snap = JSON.stringify(snap);
    } catch {
      // a draft that cannot be read: the row stays «Edited» and the save writes it whole
    }
  }
  return next;
}

export type RowStatus = 'empty' | 'new' | 'edited' | 'clean' | 'deleted';

/** new (not saved, something written), edited (saved, changed since), clean, deleted, empty (nothing yet). */
export function rowStatus(r: Row): RowStatus {
  if (r.del) return 'deleted';
  if (!r.id) return filled(r) ? 'new' : 'empty';
  return r.snap === rowSnap(r) && !!r.kid === !!r.wasKid ? 'clean' : 'edited';
}

/** The father each kid is under now (the card above it that is not a kid), or null. */
function fathersOf(rows: readonly Row[]): (Row | null)[] {
  let f: Row | null = null;
  return rows.map((r) => {
    if (r.kid) return f;
    f = r;
    return null;
  });
}

/** Saved kids whose father on the page is not the one they are under (the next save moves them). */
export function movedKids(rows: readonly Row[]): Set<number> {
  const fathers = fathersOf(rows);
  const out = new Set<number>();
  rows.forEach((r, i) => {
    if (r.id && r.kid && r.wasKid && r.under !== fathers[i]?.id) out.add(i);
  });
  return out;
}

/** Something to save: a new or edited row, or a saved one deleted. */
export const hasPending = (rows: readonly Row[]): boolean =>
  rows.some((r) => {
    const s = rowStatus(r);
    return s === 'new' || s === 'edited' || (s === 'deleted' && !!r.id);
  }) || movedKids(rows).size > 0;

/** The «N cards» chip: the rows that are (or will be) a card, the deleted ones apart. */
export const cardCount = (rows: readonly Row[]): number =>
  rows.filter((r) => !r.del && (!!r.id || filled(r))).length;

/* ------------------------------------------------------------------ the structure */

/** Where the block of the father at `i` ends (the index after its last kid). */
export function blockEnd(rows: readonly Row[], i: number): number {
  let e = i + 1;
  while (e < rows.length && rows[e]?.kid) e += 1;
  return e;
}

/** The start of the block before the one starting at `i` (-1: none). */
function blockBefore(rows: readonly Row[], i: number): number {
  let s = i - 1;
  while (s >= 0 && rows[s]?.kid) s -= 1;
  return s;
}

/** An empty row at the end (the website's «Add empty row»). */
export const addEmptyRow = (rows: readonly Row[]): Row[] => [...rows, { q: '', a: '' }];

/**
 * «Add child» under a father (after the kids it already has), «Add sibling» right after a kid. Returns the rows and
 * where the new one is.
 */
export function addKid(rows: readonly Row[], i: number): { rows: Row[]; at: number } {
  const at = rows[i]?.kid ? i + 1 : blockEnd(rows, i);
  return { rows: [...rows.slice(0, at), { q: '', a: '', kid: true }, ...rows.slice(at)], at };
}

/**
 * Delete (website deleteRowSoft): a row never saved goes away at once, a saved one becomes a stub (`del`) that can be
 * restored until the next save. A father takes its kids with it.
 */
export function deleteRow(rows: readonly Row[], i: number): Row[] {
  const r = rows[i];
  if (!r) return [...rows];
  const end = r.kid ? i + 1 : blockEnd(rows, i);
  const out: Row[] = [...rows.slice(0, i)];
  rows.slice(i, end).forEach((x, k) => {
    if (x.del) out.push(x);
    else if (x.id) out.push({ ...x, del: true, ...(k > 0 ? { cascade: true } : {}) });
  });
  return [...out, ...rows.slice(end)];
}

/** Restore a stub; a father brings back the kids that went with it. */
export function restoreRow(rows: readonly Row[], i: number): Row[] {
  const r = rows[i];
  if (!r) return [...rows];
  const plain = (x: Row): Row => {
    const { del: _d, cascade: _c, ...rest } = x;
    void _d;
    void _c;
    return rest;
  };
  const end = r.kid ? i + 1 : blockEnd(rows, i);
  return rows.map((x, k) =>
    k === i ? plain(x) : k > i && k < end && x.del && x.cascade ? plain(x) : x,
  );
}

/** Up/down arrows: a kid swaps with a sibling, a father with the block before or after (its kids go with it). */
export function canMove(rows: readonly Row[], i: number, dir: -1 | 1): boolean {
  const r = rows[i];
  if (!r || r.del) return false;
  if (r.kid) {
    const o = rows[i + dir];
    return !!o && !!o.kid;
  }
  if (dir < 0) return blockBefore(rows, i) >= 0;
  return blockEnd(rows, i) < rows.length;
}

export function moveRow(rows: readonly Row[], i: number, dir: -1 | 1): { rows: Row[]; at: number } {
  if (!canMove(rows, i, dir)) return { rows: [...rows], at: i };
  const out = [...rows];
  const r = rows[i]!;
  if (r.kid) {
    out[i] = rows[i + dir]!;
    out[i + dir] = r;
    return { rows: out, at: i + dir };
  }
  const end = blockEnd(rows, i);
  const me = rows.slice(i, end);
  if (dir < 0) {
    const s = blockBefore(rows, i);
    return { rows: [...rows.slice(0, s), ...me, ...rows.slice(s, i), ...rows.slice(end)], at: s };
  }
  const next = rows.slice(end, blockEnd(rows, end));
  return {
    rows: [...rows.slice(0, i), ...next, ...me, ...rows.slice(end + next.length)],
    at: i + next.length,
  };
}

/**
 * «Child»: a father goes under another father with its kids. A saved card changes kind at the next save (a new sub-card
 * takes its place, with its files, examples and answers), but not when it has saved kids of its own (`locked`).
 */
export function canJoin(
  rows: readonly Row[],
  i: number,
  locked: (r: Row) => boolean = () => false,
): boolean {
  const r = rows[i];
  if (!r || r.kid || r.del) return false;
  const end = blockEnd(rows, i);
  if (r.id && (locked(r) || end > i + 1)) return false;
  if (rows.slice(i + 1, end).some((x) => x.id)) return false;
  return rows.some((x, k) => k !== i && !x.kid && !x.del);
}

/** The father at `i` (with its kids) goes under the father at `p`, after the kids `p` already has. */
export function joinRow(rows: readonly Row[], i: number, p: number): Row[] {
  const target = rows[p];
  if (!target || target.kid || target.del || p === i || rows[i]?.kid) return [...rows];
  const end = blockEnd(rows, i);
  const moving = rows.slice(i, end).map((x) => ({ ...x, kid: true }));
  const rest = [...rows.slice(0, i), ...rows.slice(end)];
  const np = p > i ? p - (end - i) : p;
  const at = blockEnd(rest, np);
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** «Detach»: a kid becomes a card of its own. */
export const canUnjoin = (rows: readonly Row[], i: number): boolean =>
  !!rows[i]?.kid && !rows[i]?.del;

/**
 * The kid at `i` becomes a card where it is, and the new kids after it go under it. If one of those is saved it stays
 * with its father instead: the detached card goes right after them.
 */
export function unjoinRow(rows: readonly Row[], i: number): Row[] {
  const r = rows[i];
  if (!r?.kid || r.del) return [...rows];
  const end = blockEnd(rows, i);
  const after = rows.slice(i + 1, end);
  const out: Row = { ...r, kid: false };
  const stay = after.some((x) => x.id);
  return [...rows.slice(0, i), ...(stay ? [...after, out] : [out, ...after]), ...rows.slice(end)];
}

/* ------------------------------------------------------------------ saving */

/** Where the rows are written: a study deck or a language deck. */
export interface RowStore {
  /**
   * creates the card (a sub-card under `parent` when it is given): its id, or null when it cannot be. `from`: the card
   * (or sub-card) that changes kind and is deleted right after: its files, examples and answers go to the new one
   */
  create(r: Row, parent: string | null, from?: string): string | null;
  update(id: string, r: Row, kid: boolean): void;
  remove(id: string, kid: boolean): void;
  /** the id of the example, when the rows keep the examples in their fields (words) */
  addExample(id: string, kid: boolean, text: string): string | null | void;
  /** with these two the examples stay in the fields of the row after the save */
  updateExample?(id: string, text: string): void;
  removeExample?(id: string): void;
  /** a file of the row: put (uri) or take away (null) */
  media(id: string, kid: boolean, key: MediaKey, uri: string | null): void;
  /** a picture link from the import, downloaded after */
  link(id: string, kid: boolean, url: string): void;
  /** the place of a saved card among the cards of its deck (or of a sub-card under its father), from 1 */
  order?(id: string, kid: boolean, n: number): void;
}

export type SaveResult = { rows: Row[]; created: number; updated: number; removed: number };

/**
 * Saves the rows (website salvaTutto): the new ones are created (a kid under its father; a kid of a father that has
 * nothing is not), the edited ones updated (examples written in the row are added, files changed put or taken away),
 * the deleted saved ones removed. The rows come back with their ids and nothing pending.
 */
export function saveRows(
  rows: readonly Row[],
  store: RowStore,
  /** renumber the cards as they are on the page, the first after `base` (the moves and the drags) */
  renumber?: { base: number },
): SaveResult {
  const out: Row[] = [];
  let created = 0;
  let updated = 0;
  let removed = 0;
  let father: string | null = null;
  const done = (r: Row, id: string): Row => {
    // the files went to the media queue: from now on they live on the card (and are changed there)
    const { imgLink: _l, ex, qi: _qi, ai: _ai, qa: _qa, aa: _aa, ...rest } = r;
    void [_l, _qi, _ai, _qa, _aa];
    const next: Row = { ...rest, id, ...(keeps && ex ? { ex } : {}) };
    delete next.wasKid;
    delete next.under;
    if (r.kid) {
      next.wasKid = true;
      if (father) next.under = father;
    }
    return { ...next, snap: rowSnap(next) };
  };
  const keeps = !!store.updateExample && !!store.removeExample;
  /** Writes the examples of the row on its card. When they stay in the fields the row comes back with their ids. */
  const sendExamples = (id: string, r: Row): Row => {
    if (!keeps) {
      for (const e of examplesOf(r)) store.addExample(id, !!r.kid, e);
      return r;
    }
    const was = new Map((r.exSaved ?? []).map((e) => [e.id, e.t]));
    const exSaved: SavedExample[] = [];
    const exId = (r.ex ?? []).map((raw, k) => {
      const t = raw.trim();
      const old = r.exId?.[k] ?? '';
      if (!t) return '';
      if (old && was.has(old)) {
        if (was.get(old) !== t) store.updateExample!(old, t);
        exSaved.push({ id: old, t });
        return old;
      }
      const made = store.addExample(id, !!r.kid, t) || '';
      if (made) exSaved.push({ id: made, t });
      return made;
    });
    for (const e of was.keys()) if (!exId.includes(e)) store.removeExample!(e);
    return { ...r, exId, exSaved };
  };
  for (const r of rows) {
    if (r.del) {
      if (r.id) {
        store.remove(r.id, !!r.kid);
        removed += 1;
      }
      if (!r.kid) father = null;
      continue;
    }
    const kid = !!r.kid;
    if (r.id && (kid !== !!r.wasKid || (kid && r.under !== father))) {
      // it changes kind (joined under a father, or detached): a new card or sub-card takes its place
      const nid: string | null =
        kid && !father
          ? null
          : store.create(r, kid ? father : null, kid !== !!r.wasKid ? r.id : undefined);
      if (!nid) {
        if (!kid) father = null;
        out.push(r);
        continue;
      }
      store.remove(r.id, !!r.wasKid);
      const sent = sendExamples(nid, r);
      for (const key of MEDIA) if (r[key]) store.media(nid, kid, key, r[key]!);
      if (!kid) father = nid;
      updated += 1;
      out.push(done(sent, nid));
      continue;
    }
    if (r.id) {
      if (!kid) father = r.id;
      if (rowStatus(r) === 'edited') {
        const before = (() => {
          try {
            return JSON.parse(r.snap ?? '[]') as unknown[];
          } catch {
            return [];
          }
        })();
        store.update(r.id, r, kid);
        const sent = sendExamples(r.id, r);
        MEDIA.forEach((key, k) => {
          const now = r[key] ?? '';
          if (now !== (before[5 + k] ?? '')) store.media(r.id!, kid, key, now || null);
        });
        updated += 1;
        out.push(done(sent, r.id));
      } else out.push(r);
      continue;
    }
    if (!filled(r) || (kid && !father)) {
      if (!kid) father = null;
      out.push(r);
      continue;
    }
    const id = store.create(r, kid ? father : null);
    if (!id) {
      if (!kid) father = null;
      out.push(r);
      continue;
    }
    if (!kid) father = id;
    created += 1;
    const sent = sendExamples(id, r);
    for (const key of MEDIA) {
      const uri = r[key];
      if (uri) store.media(id, kid, key, uri);
    }
    if (r.imgLink) store.link(id, kid, r.imgLink);
    out.push(done(sent, id));
  }
  if (renumber && store.order) {
    let n = renumber.base;
    let k = 0;
    for (const r of out) {
      if (r.del || !r.id) continue;
      if (r.kid) store.order(r.id, true, (k += 1));
      else {
        store.order(r.id, false, (n += 1));
        k = 0;
      }
    }
  }
  return { rows: out, created, updated, removed };
}

/* ------------------------------------------------------------------ the draft */

/**
 * La bozza di «Inserisci» (fc_autosave_bar del sito): le righe scritte e non ancora salvate restano sul telefono, una
 * per mazzo, così uscire dalla pagina o chiudere l'app non le butta via. Si toglie quando non c'è più niente da salvare.
 * `exists` says whether the card of a saved row is still there (a row whose card is gone is dropped).
 */
const draftKey = (deck: string): string => `insert_draft:${deck}`;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

export function loadInsertDraft(
  db: SqlDb,
  deck: string,
  exists: (id: string, kid: boolean) => boolean = () => true,
): Row[] | null {
  const raw = getState(db, draftKey(deck));
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as unknown;
    if (!Array.isArray(j)) return null;
    const rows = j
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map((r): Row => {
        const out: Row = {
          q: typeof r.q === 'string' ? r.q : '',
          a: typeof r.a === 'string' ? r.a : '',
        };
        if (r.kid === true) out.kid = true;
        if (r.wasKid === true) out.wasKid = true;
        const under = str(r.under);
        if (under) out.under = under;
        for (const k of ['qi', 'ai', 'qa', 'aa', 'm', 'n', 'imgLink', 'id', 'snap'] as const) {
          const v = str(r[k]);
          if (v) out[k] = v;
        }
        if (Array.isArray(r.ex)) out.ex = r.ex.filter((e): e is string => typeof e === 'string');
        if (Array.isArray(r.exId)) out.exId = r.exId.map((e) => (typeof e === 'string' ? e : ''));
        if (Array.isArray(r.exSaved))
          out.exSaved = r.exSaved.filter(
            (e): e is SavedExample =>
              !!e &&
              typeof (e as SavedExample).id === 'string' &&
              typeof (e as SavedExample).t === 'string',
          );
        if (r.del === true) out.del = true;
        if (r.cascade === true) out.cascade = true;
        if (typeof r.concept === 'number') out.concept = r.concept;
        if (r.rich === true) out.rich = true;
        return out;
      })
      .filter((r) => !r.id || exists(r.id, !!r.kid));
    return rows.length ? rows : null;
  } catch {
    return null;
  }
}

/** Salva le righe; se non c'è niente da salvare la bozza si toglie. */
export function saveInsertDraft(db: SqlDb, deck: string, rows: readonly Row[]): void {
  if (!hasPending(rows)) {
    db.run('DELETE FROM sync_state WHERE k = ?', [draftKey(deck)]);
    return;
  }
  setState(db, draftKey(deck), JSON.stringify(rows));
}
