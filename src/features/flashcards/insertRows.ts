import type { SqlDb } from '@/core/db/sqldb';
import { getState, setState } from '@/core/sync/engine';

/**
 * Una riga scritta a mano: `kid` = è una carta figlia della riga sopra (o delle sue sorelle) che non è figlia.
 * `qi` e `ai` sono le foto scelte per la domanda e la risposta (file già sul telefono, JPEG): partono dopo che la carta c'è.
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
};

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

/** La riga ha qualcosa: del testo o una foto. */
const filled = (r: Row): boolean =>
  !!(
    r.q.trim() ||
    r.a.trim() ||
    r.qi ||
    r.ai ||
    r.qa ||
    r.aa ||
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

/**
 * La bozza di «Inserisci» (fc_autosave_bar del sito): le righe scritte e non ancora create restano sul telefono, una per
 * mazzo, così uscire dalla pagina o chiudere l'app non le butta via. Si toglie quando le carte sono create.
 */
const draftKey = (deck: string): string => `insert_draft:${deck}`;

export function loadInsertDraft(db: SqlDb, deck: string): Row[] | null {
  const raw = getState(db, draftKey(deck));
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as unknown;
    if (!Array.isArray(j)) return null;
    const rows = j
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map((r) => ({
        q: typeof r.q === 'string' ? r.q : '',
        a: typeof r.a === 'string' ? r.a : '',
        ...(r.kid === true ? { kid: true } : {}),
        ...(typeof r.qi === 'string' && r.qi ? { qi: r.qi } : {}),
        ...(typeof r.ai === 'string' && r.ai ? { ai: r.ai } : {}),
        ...(typeof r.qa === 'string' && r.qa ? { qa: r.qa } : {}),
        ...(typeof r.aa === 'string' && r.aa ? { aa: r.aa } : {}),
        ...(typeof r.m === 'string' && r.m ? { m: r.m } : {}),
        ...(typeof r.n === 'string' && r.n ? { n: r.n } : {}),
        ...(Array.isArray(r.ex)
          ? { ex: r.ex.filter((e): e is string => typeof e === 'string') }
          : {}),
      }));
    return rows.length ? rows : null;
  } catch {
    return null;
  }
}

/** Salva le righe; se non c'è niente di scritto la bozza si toglie. */
export function saveInsertDraft(db: SqlDb, deck: string, rows: readonly Row[]): void {
  if (!rows.some(filled)) {
    db.run('DELETE FROM sync_state WHERE k = ?', [draftKey(deck)]);
    return;
  }
  setState(db, draftKey(deck), JSON.stringify(rows));
}
