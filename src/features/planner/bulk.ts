import type { BookRepo } from './book';
import { addDaysIso } from './dates';
import type { EventView } from './events';
import { minutesOf, timeOf, type EventInput } from './model';
import type { PlannerRepo } from './repo';

/** Un evento spostato di qualche minuto, senza uscire dalla giornata (la durata resta). Chi non ha un'ora resta dov'è. */
export function shiftedView(ev: EventView, minutes: number): EventView {
  if (!minutes || ev.allDay || ev.multiday) return ev;
  const from = minutesOf(ev.start);
  const long = Math.max(0, minutesOf(ev.end) - from);
  const start = Math.max(0, Math.min(from + minutes, 1439 - long));
  return { ...ev, start: timeOf(start), end: timeOf(start + long) };
}

/** Le modifiche per spostare un evento di `days` giorni (uno lungo tiene la sua lunghezza). */
export const movedDays = (ev: EventView, days: number): Partial<EventInput> => ({
  date: addDaysIso(ev.date, days),
  endDate: ev.multiday ? addDaysIso(ev.endDate, days) : null,
});

/** Un'abitudine e un passaggio di una routine sono del planner e basta: non diventano appuntamenti. */
export const canSwap = (ev: EventView): boolean => !ev.habitUuid && !ev.routineGroup;

/**
 * La stessa modifica su tanti eventi insieme. Di uno che si ripete cambia solo quella volta (nasce un'eccezione, con gli
 * stessi invitati): scegliere «palestra di martedì» non deve toccare tutti i martedì. Restituisce la riga di ognuno.
 */
export function changeAll(
  repo: PlannerRepo,
  book: BookRepo | null | undefined,
  events: EventView[],
  changes: (ev: EventView) => Partial<EventInput> | null,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const ev of events) {
    const change = changes(ev);
    if (!change) continue;
    const uuid = repo.update(ev, change, ev.isOccurrence ? 'one' : 'all');
    out.set(ev.uid, uuid);
    if (!book || !ev.isOccurrence || uuid === ev.masterUuid) continue;
    const guests = book.guests(ev.masterUuid);
    if (guests.length)
      book.setGuests(
        uuid,
        guests.map((g) => ({ email: g.email, name: g.name, contactUuid: g.contact_uuid })),
      );
  }
  return out;
}
