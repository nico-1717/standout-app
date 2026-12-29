import type { Category } from './repo';
import { longHex } from './plannerTheme';
import type { QuickItem } from './quickAdd';
import type { RoutineCard } from './routineFacts';

/**
 * L'attrezzo armato (`S.armato` e `S.defaultCat` del sito): si sceglie dai tastini sul bordo destro COSA si sta per
 * mettere in agenda, poi si tocca la griglia per dire DOVE. Un'abitudine o un progetto si posano al primo tocco e si
 * disarmano da soli (restare armati vorrebbe dire un doppione al primo tocco distratto); una categoria resta scelta
 * e fa partire ogni nuovo evento con quella categoria, così se ne infilano diversi di fila.
 */
export type Armed =
  | {
      kind: 'habit' | 'project';
      uuid: string;
      name: string;
      color: string;
      icon: string | null;
      /** i minuti scritti nell'abitudine, o quelli che mancano al progetto quel giorno; 0 = quelli dello scatto */
      minutes: number;
    }
  | {
      kind: 'routine';
      uuid: string;
      name: string;
      color: string;
      icon: null;
      /** quanto dura in tutto, e i minuti di ogni passaggio (si vedono nel blocco prima di posarla) */
      minutes: number;
      steps: number[];
    }
  | { kind: 'category'; uuid: string; name: string; color: string; icon: null; minutes: 0 };

export const armedFromItem = (it: QuickItem): Armed => ({
  kind: it.kind,
  uuid: it.uuid,
  name: it.name,
  color: it.color,
  icon: it.icon,
  minutes: it.minutes,
});

export const armedFromCategory = (c: Category, color: string): Armed => ({
  kind: 'category',
  uuid: c.uuid,
  name: c.name,
  color,
  icon: null,
  minutes: 0,
});

export const armedFromRoutine = (c: RoutineCard): Armed => ({
  kind: 'routine',
  uuid: c.routine.uuid,
  name: c.routine.name,
  color: longHex(c.routine.color, '#A9B4BE'),
  icon: null,
  minutes: c.total,
  steps: c.steps.map((s) => s.minutes),
});

/** `durataArmato`: l'abitudine ha la sua durata, il progetto le ore che mancano quel giorno; senza, vale lo scatto. */
export const armedMinutes = (a: Armed, slotMin: number): number =>
  a.kind !== 'category' && a.minutes > 0 ? a.minutes : slotMin || 30;
