/**
 * Il riordino a mano di una riga fra i suoi fratelli (le carte di un mazzo): dove sta il dito e cosa succede se si lascia. Solo
 * regole, senza schermo. I sotto-progetti hanno le loro: treeDrop.ts.
 */

/** Una riga misurata, nelle coordinate del contenuto della pagina. */
export interface RowBox {
  id: string;
  parent: string | null;
  top: number;
  height: number;
}

export type DropPlan =
  /** niente da fare: la riga torna dov'era */
  | { kind: 'none' }
  /** fra i fratelli: `index` è il posto fra gli altri (senza la riga in mano), da 0 a quanti sono */
  | { kind: 'slot'; index: number };

/** Quanto si tiene premuto prima che la riga si stacchi. */
export const GRAB_MS = 380;

export interface PlanInput {
  /** tutte le righe visibili, in ordine di elenco */
  boxes: RowBox[];
  /** la riga in mano e il suo padre */
  drag: string;
  parent: string | null;
  /** dove sta il dito, nelle coordinate del contenuto */
  y: number;
  /** il riordino è consentito (ordine «manuale»)? */
  canReorder: boolean;
}

/** Il posto fra i fratelli: davanti al primo che ha la metà sotto il dito. */
export function reorderPlan(p: PlanInput): DropPlan {
  if (!p.canReorder) return { kind: 'none' };
  const sibs = p.boxes.filter((b) => b.parent === p.parent && b.id !== p.drag);
  let index = sibs.length;
  for (let i = 0; i < sibs.length; i++) {
    const s = sibs[i]!;
    if (p.y < s.top + s.height / 2) {
      index = i;
      break;
    }
  }
  return { kind: 'slot', index };
}

/**
 * Di quanto si sposta ogni riga mentre un'altra è in mano: i fratelli fra il posto vecchio e il nuovo scivolano di
 * un'altezza, la riga in mano (e chi sta dentro) segue il dito. `owner` è il fratello da cui discende ogni riga.
 */
export function shiftFor(opts: {
  /** i fratelli (tutti, in ordine) con la parte di elenco che occupano: la riga e i suoi discendenti visibili */
  blocks: { id: string; top: number; height: number }[];
  drag: string;
  index: number;
}): Map<string, number> {
  const out = new Map<string, number>();
  const from = opts.blocks.findIndex((b) => b.id === opts.drag);
  if (from < 0) return out;
  const lifted = opts.blocks[from]!;
  const rest = opts.blocks.filter((b) => b.id !== opts.drag);
  const to = Math.max(0, Math.min(rest.length, opts.index));
  for (let i = 0; i < rest.length; i++) {
    const b = rest[i]!;
    // chi stava prima del posto vecchio ma ora è dopo il nuovo (e viceversa) scivola di un'altezza
    if (i >= from && i < to) out.set(b.id, -lifted.height);
    else if (i < from && i >= to) out.set(b.id, lifted.height);
    else out.set(b.id, 0);
  }
  return out;
}

/** Il padre di ogni riga di cui si dà il percorso: a quale fratello (a livello `parent`) appartiene `uuid`. */
export function ownerAt(
  uuid: string,
  parentOf: ReadonlyMap<string, string | null>,
  parent: string | null,
): string | null {
  let cur: string | null = uuid;
  for (let guard = 0; cur && guard < 60; guard++) {
    const up: string | null | undefined = parentOf.get(cur);
    if (up === undefined) return null;
    if (up === parent) return cur;
    cur = up;
  }
  return null;
}
