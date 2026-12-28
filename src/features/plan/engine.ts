import { addDays, diffDays, dow, endOfNextMonth, mondayOf } from './days';
import { minutesAt, type StudyTimes } from './time';

/**
 * Il pianificatore dei progetti, copia fedele di pn_pianifica() e pn_incastra() del sito (public/projects/piano_api.php).
 * Funzioni pure: dentro entrano progetti, obiettivi, minuti già fatti, blocchi messi a mano, giorni evidenziati,
 * tempo già occupato e impostazioni; esce il piano giorno per giorno. Un test d'oro (fixtures/golden.json, generato
 * dal sito vero con scripts/gen-plan-golden.php) controlla che il telefono dia gli stessi minuti del sito.
 *
 * Ogni giorno si dà a ciascuna unità la sua parte di quello che resta diviso i giorni che restano; se la giornata è piena
 * vincono prima le cose «da fare», poi le «dovrebbe», poi le «se avanza». Sotto la soglia minima la parte si accumula e si dà a
 * giorni alterni. Alla fine l'incastro sposta i minuti di chi ha tanti giorni, per fare posto a chi ne ha pochi.
 * Il conto è quello di stamattina: quello che si studia oggi non cambia i minuti di oggi.
 */

export type GoalKind = 'plain' | 'exam' | 'steady' | 'course' | 'count' | 'daily';
export type Priority = 'must' | 'should' | 'nice';
export type BlockKind = 'study' | 'review';

export const GOAL_KINDS: GoalKind[] = ['plain', 'exam', 'steady', 'course', 'count', 'daily'];
export const PRIORITIES: Priority[] = ['must', 'should', 'nice'];

/** Un progetto come lo vede il pianificatore. `kids` è nell'ordine della lista. */
export interface PlanNode {
  id: string;
  parent: string | null;
  status: string;
  kids: string[];
  /** scadenza e data obiettivo del progetto (non del piano) */
  due: string | null;
  target: string | null;
}

export interface Goal {
  active: boolean;
  minutes: number;
  locked: boolean;
  kind: GoalKind;
  priority: Priority;
  start: string | null;
  deadline: string | null;
  since: string | null;
  items: number | null;
  unitMinutes: number | null;
  /** si ripete: i minuti di ogni giorno della settimana, lunedì primo (null = non scelto) */
  week: number[] | null;
  /** si ripete fino a questo giorno compreso (null = finché non lo si toglie) */
  until: string | null;
  /** il giorno saltato («oggi no») */
  skip: string | null;
}

/** Le impostazioni già risolte: `weekdayEff`/`weekendEff` sono il valore scelto oppure il ritmo misurato. */
export interface PlanSettings {
  restDow: number;
  bufferDays: number;
  floorMin: number;
  maxSubjects: number;
  reviews: boolean;
  weekdayEff: number;
  weekendEff: number;
  overrides: Record<string, number>;
  /** quanto posso studiare: sempre, i mesi, le settimane; vince su feriali e festivi */
  times: StudyTimes;
}

export interface PlanInput {
  today: string;
  /** progetti nell'ordine della lista (come `pn_progetti`) */
  nodes: PlanNode[];
  goals: Map<string, Goal>;
  /** minuti fatti: progetto → giorno → minuti (tutto lo storico) */
  done: Map<string, Map<string, number>>;
  /** blocchi di studio messi a mano da oggi in poi: giorno → progetto → minuti */
  manual: Map<string, Map<string, number>>;
  /** giorni evidenziati da oggi in poi: progetto → giorni */
  painted: Map<string, Set<string>>;
  /** minuti già presi dal planner per giorno (almeno da oggi a oggi + 400) */
  busy: Map<string, number>;
  settings: PlanSettings;
  /** limita il piano al ramo di questo progetto (null = tutti) */
  root: string | null;
  /** le ore vanno solo sui giorni evidenziati (il calendario); senza, chi non ne ha li prende tutti fino alla sua data */
  onlyPainted?: boolean;
  /** per questo conto questi progetti non hanno giorni evidenziati (per proporne altri) */
  free?: ReadonlySet<string>;
}

export interface UnitInfo {
  resta: number;
  scad: string | null;
  ini: string | null;
  dip: Set<string> | null;
  carry: number;
  tot: number;
  kind: GoalKind;
  prio: Priority;
  root: string;
  /** i minuti messi dalla ripetizione: non si spostano */
  fisso: Map<string, number>;
  utili: string[];
  rimasti: number;
  idx: Set<string>;
}

export type DayRows = Map<string, Map<string, Partial<Record<BlockKind, number>>>>;

export interface PlanResult {
  rows: DayRows;
  deficit: Map<string, number>;
  info: Map<string, UnitInfo>;
  days: string[];
  busy: Map<string, number>;
  end: string;
  dailyCount: number;
  nodes: Map<string, PlanNode>;
  goals: Map<string, Goal>;
}

export { addDays, diffDays, dow, mondayOf };

/**
 * Come round() di PHP: mezzo verso l'alto (per i numeri positivi), dopo aver pulito il rumore oltre la
 * quindicesima cifra (PHP lo fa da sempre; senza, 2.4999999999999996 darebbe 2 invece di 3).
 */
export function phpRound(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  return x < 0 ? -Math.round(Number((-x).toPrecision(15))) : Math.round(Number(x.toPrecision(15)));
}

/* ---------------- piccoli accessori sull'albero ---------------- */

/** Il ramo di un progetto (lui e tutti i discendenti), nello stesso ordine del sito (pila: ultimo figlio per primo). */
export function subtree(nodes: Map<string, PlanNode>, root: string): string[] {
  const out = new Set<string>();
  const stack = [root];
  while (stack.length) {
    const id = stack.pop()!;
    const n = nodes.get(id);
    if (!n || out.has(id)) continue;
    out.add(id);
    for (const k of n.kids) stack.push(k);
  }
  return [...out];
}

/** Il progetto di primo livello da cui discende. */
export function rootOf(nodes: Map<string, PlanNode>, id: string): string {
  let cur = id;
  for (let guard = 0; guard < 30; guard++) {
    const p = nodes.get(cur)?.parent;
    if (!p || !nodes.has(p)) break;
    cur = p;
  }
  return cur;
}

/** Una data (scadenza, inizio) non scritta sul figlio si eredita dal primo antenato che la ha. */
export function inherit(
  nodes: Map<string, PlanNode>,
  goals: Map<string, Goal>,
  id: string,
  field: 'deadline' | 'start',
): string | null {
  let cur: string | null = id;
  for (let guard = 0; cur && guard < 30; guard++) {
    const g = goals.get(cur);
    const v = field === 'deadline' ? g?.deadline : g?.start;
    if (v) return v;
    cur = nodes.get(cur)?.parent ?? null;
  }
  return null;
}

/** Minuti fatti nel ramo di un progetto, dal giorno `since` in poi (null = da sempre). */
export function doneInBranch(
  nodes: Map<string, PlanNode>,
  done: Map<string, Map<string, number>>,
  id: string,
  since: string | null,
): number {
  let tot = 0;
  for (const x of subtree(nodes, id)) {
    for (const [day, m] of done.get(x) ?? []) if (since === null || day >= since) tot += m;
  }
  return tot;
}

/**
 * La data entro cui finire un progetto: la sua o la prima salendo. Quella messa nel piano vince; se no la scadenza o la data
 * obiettivo del progetto, se non sono già passate. Un «ogni giorno» ha una fine, non una scadenza.
 */
export function deadlineOf(
  nodes: Map<string, PlanNode>,
  goals: Map<string, Goal>,
  id: string,
  today: string,
): string | null {
  let cur: string | null = id;
  for (let guard = 0; cur && guard < 30; guard++) {
    const n = nodes.get(cur);
    if (!n) break;
    const g = goals.get(cur);
    if (g?.deadline && g.kind !== 'daily') return g.deadline;
    if (n.due && n.due >= today) return n.due;
    if (n.target && n.target >= today) return n.target;
    cur = n.parent;
  }
  return null;
}

/**
 * I giorni evidenziati che valgono per un progetto: i suoi; se non ne ha, quelli del primo antenato che ne ha, tolti i giorni che
 * sono lì perché li ha evidenziati un altro dei suoi figli. null = nessuno ha evidenziato niente.
 */
export function paintedFor(
  nodes: Map<string, PlanNode>,
  painted: Map<string, Set<string>>,
  id: string,
): Set<string> | null {
  const own = painted.get(id);
  if (own?.size) return own;
  let a = nodes.get(id)?.parent ?? null;
  for (let guard = 0; a !== null && nodes.has(a) && guard < 30; guard++) {
    const p = painted.get(a);
    if (p?.size) {
      const d = new Set(p);
      for (const k of nodes.get(a)!.kids) for (const g of painted.get(k) ?? []) d.delete(g);
      return d;
    }
    a = nodes.get(a)!.parent;
  }
  return null;
}

/**
 * A rest day: zero minutes put on that date on purpose (the Rest highlighter). Nothing goes there: not the hours of the projects,
 * not what repeats, not the blocks made by hand, which come back if the rest is taken away (pn_riposo on the website).
 */
export const isRest = (day: string, s: Pick<PlanSettings, 'overrides'>) => s.overrides[day] === 0;

/** Capienza di un giorno: il valore messo a mano per quella data, o quanto posso studiare quel giorno, meno ciò che è occupato. */
export function capacity(
  day: string,
  s: PlanSettings,
  busy: Map<string, number>,
  painted = false,
): number {
  const ov = s.overrides[day];
  if (ov !== undefined) return ov;
  const t = minutesAt(s.times, day, painted);
  if (t !== null) return Math.max(0, t - (busy.get(day) ?? 0));
  const base = dow(day) >= 6 ? s.weekendEff : s.weekdayEff;
  if (s.restDow > 0 && dow(day) === s.restDow && !painted) return 0;
  return Math.max(0, base - (busy.get(day) ?? 0));
}

/** Il ritmo misurato dai pomodori degli ultimi 60 giorni (oggi escluso): media nei giorni in cui hai lavorato, feriali e festivi a parte. */
export function measuredPace(
  today: string,
  minutesPerDay: Map<string, number>,
): { weekday: number; weekend: number; days: number; enough: boolean } {
  const from = addDays(today, -60);
  const wd: number[] = [];
  const we: number[] = [];
  for (const [day, m] of minutesPerDay) {
    if (day < from || day >= today || m < 10) continue;
    (dow(day) >= 6 ? we : wd).push(m);
  }
  const avg = (a: number[], def: number) =>
    // un cronometro dimenticato acceso non fa una giornata di 40 ore
    a.length < 4 ? def : Math.min(960, Math.round(a.reduce((x, y) => x + y, 0) / a.length / 5) * 5);
  return {
    weekday: avg(wd, 120),
    weekend: avg(we, 120),
    days: wd.length + we.length,
    enough: wd.length + we.length >= 8,
  };
}

/* ---------------- il pianificatore ---------------- */

const RANK: Record<Priority, number> = { must: 0, should: 1, nice: 2 };
const WEIGHT: Record<Priority, number> = { must: 3, should: 2, nice: 1 };

interface Cand {
  id: string;
  need: number;
  score: number;
}

function row(rows: DayRows, day: string, id: string): Partial<Record<BlockKind, number>> {
  let d = rows.get(day);
  if (!d) rows.set(day, (d = new Map()));
  let r = d.get(id);
  if (!r) d.set(id, (r = {}));
  return r;
}

export function plan(input: PlanInput): PlanResult {
  const { today, goals, painted, busy, settings: imp } = input;
  const manual = new Map([...input.manual].filter(([d]) => !isRest(d, imp)));
  const onlyPainted = input.onlyPainted ?? false;
  const nodes = new Map<string, PlanNode>(input.nodes.map((n) => [n.id, n]));
  const scope = input.root ? subtree(nodes, input.root) : input.nodes.map((n) => n.id);
  const inScope = new Set(scope);

  /* le unità */
  const units = new Map<string, Goal>();
  const daily = new Map<string, Goal>();
  for (const id of scope) {
    const o = goals.get(id);
    if (!o || !o.active || (o.minutes <= 0 && !o.week)) continue;
    if (nodes.get(id)?.status === 'completed') continue;
    // un antenato spento o completato spegne tutto il ramo
    let ok = true;
    let a = nodes.get(id)?.parent ?? null;
    for (let guard = 0; a !== null && nodes.has(a) && guard < 30; guard++) {
      const ga = goals.get(a);
      if ((ga && !ga.active && ga.minutes > 0) || nodes.get(a)?.status === 'completed') {
        ok = false;
        break;
      }
      a = nodes.get(a)?.parent ?? null;
    }
    if (!ok) continue;
    // «ogni giorno»: i minuti sono PER GIORNO e non si dividono né si accumulano
    // (un progetto con le sue ore può anche ripetersi: quei minuti si mettono prima e contano nelle ore)
    if (o.kind === 'daily' || o.week) daily.set(id, o);
    if (o.kind === 'daily' || o.minutes <= 0) continue;
    // se i figli hanno il loro tempo, al padre resta quello che non ha dato a loro (si conta sotto)
    units.set(id, o);
  }

  // quello che si studia oggi non cambia i minuti di oggi
  const done = new Map(
    [...input.done].map(([id, per]) => [id, new Map([...per].filter(([d]) => d !== today))]),
  );

  const info = new Map<string, UnitInfo>();
  /* chi non ha una data ha tempo fino a qui: il giorno scelto nella finestra dell'inchiostro, o l'ultima data in gioco, o la fine
     del mese prossimo */
  const chosenEnd = imp.times.until !== null && imp.times.until >= today ? imp.times.until : null;
  let horizon: string | null = null;
  for (const [id, o] of units) {
    const scad = deadlineOf(nodes, goals, id, today);
    const dip = input.free?.has(id) ? null : paintedFor(nodes, painted, id);
    info.set(id, {
      resta: 0,
      scad,
      ini: inherit(nodes, goals, id, 'start'),
      dip,
      carry: 0,
      tot: 0,
      kind: o.kind,
      prio: o.priority,
      root: rootOf(nodes, id),
      fisso: new Map(),
      utili: [],
      rimasti: 0,
      idx: new Set(),
    });
    if (scad && (horizon === null || scad > horizon)) horizon = scad;
    // anche dopo l'ultima scadenza
    for (const d of dip ?? []) if (d > (horizon ?? today)) horizon = d;
    if (dip?.size && horizon === null) horizon = today;
  }
  const upTo = chosenEnd ?? horizon ?? endOfNextMonth(today);
  let end = [horizon ?? upTo, upTo, today].reduce((a, b) => (a > b ? a : b));
  if (diffDays(today, end) > 400) end = addDays(today, 400);

  const days: string[] = [];
  for (let d = today; d <= end; d = addDays(d, 1)) days.push(d);

  /* capienza di ogni giorno, calcolata una volta: un giorno dipinto da qualcuno vale anche se è il giorno di riposo,
     e i blocchi messi a mano si tolgono subito */
  const capDay = new Map<string, number>();
  for (const d of days) {
    let dip = false;
    for (const u of info.values())
      if (u.dip?.has(d)) {
        dip = true;
        break;
      }
    let c = capacity(d, imp, busy, dip);
    for (const m of manual.get(d)?.values() ?? []) c = Math.max(0, c - m);
    capDay.set(d, c);
  }

  /* le attività «ogni giorno» si mettono per prime, ogni giorno con posto, dentro le loro date (e sui giorni dipinti);
     tolgono tempo alla capienza degli altri */
  const rows: DayRows = new Map();
  const placed = new Map<string, number>(); // minuti messi dalla ripetizione e a mano
  const light = new Set(imp.times.r); // i giorni in cui riposa solo quello che si ripete
  for (const [id, o] of daily) {
    const ini = inherit(nodes, goals, id, 'start');
    const scad = inherit(nodes, goals, id, 'deadline');
    // con una settimana scelta i giorni li dice lei: gli evidenziati e il giorno di riposo non la fermano
    const dip = o.week ? null : paintedFor(nodes, painted, id);
    for (const d of days) {
      if (ini && d < ini) continue;
      if (scad && d > scad) continue;
      if (isRest(d, imp) || light.has(d)) continue;
      if ((o.until && d > o.until) || o.skip === d) continue;
      if (manual.get(d)?.has(id)) continue; // un blocco messo a mano vince
      const cap = capDay.get(d)!;
      let m: number;
      if (o.week) m = o.week[dow(d) - 1]!;
      else {
        if (dip !== null && !dip.has(d)) continue;
        if (cap <= 0) continue;
        m = Math.min(o.minutes, cap);
      }
      if (m <= 0) continue;
      row(rows, d, id).study = m;
      info.get(id)?.fisso.set(d, m);
      capDay.set(d, Math.max(0, cap - m));
      placed.set(id, (placed.get(id) ?? 0) + m);
    }
  }

  /* quanto resta, dalle foglie in su: a un padre resta quello che non ha dato ai figli. I blocchi messi a mano e le ripetizioni
     del ramo sono già al loro posto, quindi si tolgono. */
  for (const pm of manual.values())
    for (const [id, m] of pm) placed.set(id, (placed.get(id) ?? 0) + m);
  const count = (id: string, turn: number): [number, number] => {
    let kids = 0;
    let put = placed.get(id) ?? 0;
    if (turn < 40)
      for (const k of nodes.get(id)?.kids ?? []) {
        const [x, y] = count(k, turn + 1);
        kids += x;
        put += y;
      }
    const o = units.get(id);
    if (!o) return [kids, put];
    const own = Math.max(0, o.minutes - doneInBranch(nodes, done, id, o.since || null) - put);
    const u = info.get(id)!;
    u.resta = u.tot = Math.max(0, own - kids);
    return [Math.max(own, kids), put];
  };
  for (const id of scope) {
    const parent = nodes.get(id)?.parent ?? null;
    if (parent === null || !inScope.has(parent)) count(id, 0);
  }

  /* i giorni utili di ogni unità: dentro le sue date, sui giorni dipinti se ce ne sono, e solo dove c'è posto */
  for (const [id, u] of info) {
    const fine = u.scad ? addDays(u.scad, -1) : u.dip !== null ? end : upTo; // il giorno dell'esame non si studia
    const inizio = u.ini && u.ini > today ? u.ini : today;
    // un giorno deciso a mano resta com'è: il resto va sugli altri
    const good = (d: string) =>
      d >= inizio && d <= fine && capDay.get(d)! > 0 && !manual.get(d)?.has(id);
    u.utili = days.filter((d) => good(d) && (u.dip === null || u.dip.has(d)));
    if (onlyPainted && u.dip === null) u.utili = [];
    // evidenziatore tutto nel passato o fuori scadenza: per proporre i giorni lo si ignora
    if (!onlyPainted && !u.utili.length && u.dip !== null) {
      u.dip = null;
      u.utili = days.filter(good);
    }
    u.rimasti = u.utili.length;
    u.idx = new Set(u.utili);
  }

  const lastDay = new Map<string, string>();
  const spare = new Map(capDay); // minuti ancora liberi di ogni giorno
  /* quanto è piena la strada: bisogno totale diviso tempo totale. Se è comoda, ogni giorno prende solo la sua parte;
     se è stretta, il tempo che avanza si usa per portarsi avanti */
  let totNeed = 0;
  for (const u of info.values()) totNeed += u.resta;
  let totTime = 0;
  for (const c of capDay.values()) totTime += c;
  const tension = totTime > 0 ? totNeed / totTime : 9.0;
  const aim = tension > 0.6 ? Math.min(1.0, tension + 0.12) : 0.0;
  const floor = Math.max(5, imp.floorMin);
  const maxSubj = Math.max(1, imp.maxSubjects);

  for (const d of days) {
    const cap = capDay.get(d)!;
    if (cap <= 0) continue;
    /* chi ha qualcosa da fare oggi */
    let cand: Cand[] = [];
    for (const [id, u] of info) {
      if (!u.idx.has(d) || u.resta <= 0) continue;
      cand.push({ id, need: u.resta / Math.max(1, u.rimasti), score: 0 });
      u.rimasti--;
    }
    if (!cand.length) continue;
    /* il bisogno pesato per priorità, più un po' per ogni giorno che la cosa aspetta */
    for (const c of cand) {
      const ult = lastDay.get(c.id);
      const age = ult === undefined ? 7 : Math.min(14, diffDays(ult, d));
      c.score = c.need * WEIGHT[info.get(c.id)!.prio] * (1 + age / 7);
    }
    cand = cand.sort((a, b) => b.score - a.score);
    /* sotto la soglia: la parte si accumula e si dà a giorni alterni */
    let chosen: Cand[] = [];
    for (const c of cand) {
      const u = info.get(c.id)!;
      const nec = c.need + u.carry;
      const last = u.rimasti <= 0; // oggi è l'ultimo giorno utile: si dà tutto
      if (nec < floor && !last) {
        u.carry = nec;
        continue;
      }
      u.carry = 0;
      chosen.push({ ...c, need: last ? u.resta : nec });
    }
    /* «al massimo N cose al giorno» vale quando la giornata è piena; chi evidenzia l'ha già deciso */
    const taken: Cand[] = [];
    let sum = 0;
    for (const c of chosen) {
      if (!onlyPainted && taken.length >= maxSubj && sum >= cap * 0.85) break;
      taken.push(c);
      sum += c.need;
    }
    chosen = taken;
    /* il tempo del giorno si divide in proporzione al bisogno pesato */
    let free = cap;
    const give = new Map<string, number>();
    let active = chosen;
    for (let turn = 0; turn < 8 && active.length; turn++) {
      let sw = 0;
      for (const c of active) sw += c.need * WEIGHT[info.get(c.id)!.prio];
      if (sw <= 0) break;
      const small: Cand[] = [];
      const rest: Cand[] = [];
      for (const c of active) {
        const quota = (free * (c.need * WEIGHT[info.get(c.id)!.prio])) / sw;
        if (quota >= c.need) small.push(c);
        else rest.push(c);
      }
      if (!small.length) {
        for (const c of active)
          give.set(c.id, (free * (c.need * WEIGHT[info.get(c.id)!.prio])) / sw);
        active = [];
        break;
      }
      for (const c of small) {
        give.set(c.id, c.need);
        free -= c.need;
      }
      active = rest;
    }
    free = cap;
    for (const c of chosen) {
      const x = give.get(c.id) ?? 0;
      let m = phpRound(x / 5) * 5;
      if (m <= 0 && x >= 1) m = 5;
      const u = info.get(c.id)!;
      m = Math.min(m, u.resta, free);
      if (u.resta - m > 0 && u.resta - m < 10 && free - m >= u.resta - m) m = u.resta; // niente avanzi da 5 minuti
      if (m > 0) {
        const r = row(rows, d, c.id);
        r.study = (r.study ?? 0) + m;
        u.resta -= m;
        free -= m;
        lastDay.set(c.id, d);
      }
    }
    /* portarsi avanti: solo con la strada stretta, e solo sulle cose già in programma oggi */
    const todayRows = rows.get(d);
    if (aim > 0 && todayRows && todayRows.size) {
      const used = cap - free;
      const room = Math.min(free, phpRound(cap * aim) - used);
      if (room >= 15) {
        const pool = new Map<string, number>();
        let sw = 0;
        for (const [pid, kk] of todayRows) {
          const u = info.get(pid);
          if (kk.study === undefined || !u || u.resta <= 0) continue;
          const w = u.resta * WEIGHT[u.prio];
          pool.set(pid, w);
          sw += w;
        }
        for (const [pid, w] of pool) {
          const u = info.get(pid)!;
          let m = phpRound((room * w) / sw / 5) * 5;
          m = Math.min(m, u.resta, free);
          if (m < 10) continue;
          todayRows.get(pid)!.study = (todayRows.get(pid)!.study ?? 0) + m;
          u.resta -= m;
          free -= m;
        }
      }
    }
    spare.set(d, free);
  }
  dovetail(rows, spare, info);

  /* cosa non è entrato: il «deficit» di ogni unità */
  const deficit = new Map<string, number>();
  for (const [id, u] of info) if (u.resta > 0) deficit.set(id, u.resta);

  return { rows, deficit, info, days, busy, end, dailyCount: daily.size, nodes, goals };
}

/**
 * L'incastro (pn_incastra): dividendo giorno per giorno può restare corto chi ha pochi giorni, mentre chi ne ha tanti gli occupa i
 * suoi. Per chi è rimasto corto si cerca una catena di spostamenti (A lascia il lunedì a B perché ha posto il giovedì, …) finché ce
 * n'è una: alla fine «non ci sta» si dice solo quando è vero. Se manca ancora tempo, chi viene prima lo prende a chi viene dopo.
 */
function dovetail(rows: DayRows, spare: Map<string, number>, info: Map<string, UnitInfo>): void {
  if (![...info.values()].some((u) => u.resta > 0 && u.utili.length)) return;
  const order: string[] = [];
  for (let r = 0; r < 3; r++)
    for (const [id, u] of info) if (u.utili.length && RANK[u.prio] === r) order.push(id);
  // [giorno][progetto] → minuti che si possono spostare (non i blocchi a mano, non le ripetizioni)
  const loose = new Map<string, Map<string, number>>();
  const at = (d: string) => {
    let m = loose.get(d);
    if (!m) loose.set(d, (m = new Map()));
    return m;
  };
  for (const [id, u] of info)
    for (const d of u.utili) {
      const m = (rows.get(d)?.get(id)?.study ?? 0) - (u.fisso.get(d) ?? 0);
      if (m > 0) at(d).set(id, m);
    }
  const put = (d: string, id: string, m: number) => {
    const x = (rows.get(d)?.get(id)?.study ?? 0) + m;
    if (x > 0) row(rows, d, id).study = x;
    else rows.get(d)?.delete(id);
    const per = at(d);
    const left = (per.get(id) ?? 0) + m;
    if (left > 0) per.set(id, left);
    else per.delete(id);
  };
  for (const id of order) {
    const me = info.get(id)!;
    for (let turn = 0; turn < 400 && me.resta > 0; turn++) {
      /* in largo, dai suoi giorni: il primo giro in cui si trova posto è la catena più corta */
      const from = new Map<string, { day: string | null; who: string }>();
      const queue: string[] = [];
      const seen = new Set<string>([id]);
      let goal: string | null = null;
      let most = 4;
      const reach = (d: string, day: string | null, who: string) => {
        from.set(d, { day, who });
        queue.push(d);
        const s = spare.get(d)!;
        if (s > most) {
          most = s;
          goal = d;
        }
      };
      for (const d of me.utili) reach(d, null, id);
      for (let i = 0; goal === null && i < queue.length; i++) {
        const d = queue[i]!;
        for (const [v, m] of loose.get(d) ?? []) {
          if (seen.has(v) || m < 5) continue;
          seen.add(v);
          for (const e of info.get(v)!.utili) if (!from.has(e)) reach(e, d, v);
          if (goal !== null) break;
        }
      }
      if (goal === null) break;
      /* la catena, dal posto trovato fino a un giorno suo */
      const chain: { day: string; before: string; who: string }[] = [];
      let first: string = goal;
      for (let f = from.get(first)!; f.day !== null; f = from.get(first)!) {
        chain.push({ day: first, before: f.day, who: f.who });
        first = f.day;
      }
      let m = Math.min(me.resta, spare.get(goal)!);
      for (const c of chain) m = Math.min(m, loose.get(c.before)!.get(c.who)!);
      if (m >= 5) m -= m % 5;
      spare.set(goal, spare.get(goal)! - m);
      for (const c of chain) {
        put(c.day, c.who, m);
        put(c.before, c.who, -m);
      }
      put(first, id, m);
      me.resta -= m;
    }
    /* chi viene dopo gli lascia il posto */
    const mine = RANK[me.prio];
    for (const d of me.resta > 0 ? me.utili : []) {
      for (const [v, had] of [...(loose.get(d) ?? [])]) {
        if (me.resta <= 0) break;
        const u = info.get(v)!;
        if (RANK[u.prio] <= mine) continue;
        const m = Math.min(had, me.resta);
        put(d, v, -m);
        put(d, id, m);
        u.resta += m;
        me.resta -= m;
      }
      if (me.resta <= 0) break;
    }
  }
  /* le briciole sotto il quarto d'ora vanno in un altro giorno dello stesso progetto che ha ancora posto */
  for (const [d, per] of [...loose].map(([k, v]) => [k, [...v]] as const))
    for (const [id, m] of per) {
      if (m >= 15) continue;
      for (const e of info.get(id)!.utili) {
        if (e === d || spare.get(e)! < m || (loose.get(e)?.get(id) ?? 0) < 15) continue;
        put(e, id, m);
        put(d, id, -m);
        spare.set(e, spare.get(e)! - m);
        spare.set(d, spare.get(d)! + m);
        break;
      }
    }
}
