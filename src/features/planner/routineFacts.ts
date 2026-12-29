import type { EventView } from './events';
import { minutesOf, timeOf } from './model';
import type { Routine, RoutineItem } from './repo';

/** Un passaggio come si vede: il nome e quanto dura. */
export interface Step {
  name: string;
  minutes: number;
}

/** Una routine con i suoi passaggi, quanto dura e l'ora a cui la si mette di solito. */
export interface RoutineCard {
  routine: Routine;
  steps: Step[];
  total: number;
  start: string;
}

/** L'ora proposta per una routine che non è ancora stata messa in nessun giorno. */
export const FIRST_START = '07:00';

export const totalOf = (steps: Step[]): number => steps.reduce((n, s) => n + s.minutes, 0);

export const clockPlus = (start: string, minutes: number): string =>
  timeOf(Math.min(1439, minutesOf(start) + minutes));

/** `starts`: l'ora dell'ultima volta di ogni routine (`PlannerRepo.routineStarts`). */
export function routineCards(
  routines: Routine[],
  items: RoutineItem[],
  starts: ReadonlyMap<string, string>,
): RoutineCard[] {
  return routines.map((routine) => {
    const steps = items
      .filter((i) => i.routine_uuid === routine.uuid)
      .map((i) => ({ name: i.name, minutes: i.duration_minutes }));
    return {
      routine,
      steps,
      total: totalOf(steps),
      start: starts.get(routine.uuid) ?? FIRST_START,
    };
  });
}

/** Di quanto cambiano i minuti di un passaggio con un tocco: uno sotto i cinque, poi cinque, e si resta sui multipli. */
export function stepMinutes(minutes: number, up: boolean): number {
  if (up) return Math.min(1440, minutes < 5 ? minutes + 1 : Math.floor(minutes / 5) * 5 + 5);
  return Math.max(1, minutes <= 5 ? minutes - 1 : Math.ceil(minutes / 5) * 5 - 5);
}

/** Un passaggio dura poco: più di così è un impegno, non un pezzo di routine. */
const LONG = 45;

/**
 * Le cose corte che tornano nelle giornate e non sono già nella routine: si propongono con un tocco. `events` sono quelli
 * degli ultimi giorni; quelle già messe da una routine non contano (sono i suoi passaggi).
 */
export function stepsFromDays(events: EventView[], taken: ReadonlySet<string>, max = 4): Step[] {
  const seen = new Map<string, { name: string; days: number; minutes: number }>();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.allDay || e.multiday || e.projectUuid || e.routineGroup) continue;
    const minutes = minutesOf(e.end) - minutesOf(e.start);
    const name = e.title.trim();
    const key = name.toLowerCase();
    if (minutes < 1 || minutes > LONG || !name || taken.has(key)) continue;
    // vale la durata dell'ultima volta
    seen.set(key, { name, days: (seen.get(key)?.days ?? 0) + 1, minutes });
  }
  return [...seen.values()]
    .filter((x) => x.days > 1)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
    .slice(0, max)
    .map(({ name, minutes }) => ({ name, minutes }));
}
