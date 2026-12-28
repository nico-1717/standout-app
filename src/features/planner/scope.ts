import { uuid5 } from '@/core/sync/uuid5';

/**
 * Calendario e planner sono le due metà dello stesso archivio. Il CALENDARIO tiene gli appuntamenti veri (visite, cene,
 * compleanni, vacanze); il PLANNER tiene come si riempie la giornata (abitudini, routine, ore dei progetti, pranzo).
 * A dire di chi è un evento è il calendario in cui sta: le cose del planner vivono in un calendario loro, che non si
 * sceglie, non si elimina e non va su Google. Così non serve una colonna nuova e il sito lo riceve già, come un
 * calendario qualunque; quando anche il sito avrà le tre sezioni riconoscerà questo dal suo uuid, che dipende solo
 * dall'utente, e gli darà il ruolo `planner` (`pl_calendario_planner` in lib/planner/pl_categorie.php).
 */
export type Section = 'calendar' | 'planner' | 'projects';
export const SECTIONS: readonly Section[] = ['calendar', 'planner', 'projects'];

export const plannerCalendarUuid = (userId: number | string): string =>
  uuid5(`planner_calendars|${userId}|planner`);

/** I blocchi di studio del sito stanno in un calendario loro, che è del planner anche lui. */
const PLANNER_ROLES = new Set(['planner', 'study']);

export interface OwnedCalendar {
  uuid: string;
  role: string | null;
}

export const isPlannerCalendar = (c: OwnedCalendar, userId: number | string): boolean =>
  (c.role !== null && PLANNER_ROLES.has(c.role)) || c.uuid === plannerCalendarUuid(userId);

/** Un'abitudine, un pezzo di routine e un task sono del planner comunque, qualunque calendario abbiano. */
export const isPlannerThing = (
  ev: {
    calendarUuid: string | null;
    habitUuid: string | null;
    routineGroup: string | null;
    type: string;
  },
  plannerCalendars: ReadonlySet<string>,
): boolean =>
  !!ev.habitUuid ||
  !!ev.routineGroup ||
  ev.type === 'task' ||
  (ev.calendarUuid !== null && plannerCalendars.has(ev.calendarUuid));
