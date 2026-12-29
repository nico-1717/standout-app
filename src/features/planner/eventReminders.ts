import type { EventDue } from '@/features/reminders/plan';

import { addDaysIso, dayOfMonth, monthOf } from './dates';
import type { EventView } from './events';
import { minutesOf } from './model';
import type { PlannerRepo } from './repo';

type T = (key: string, o?: Record<string, unknown>) => string;

/** Una cosa di tutto il giorno si ricorda alle 9 di mattina. */
export const MORNING = 9 * 60;

/** Tutti gli avvisi di un evento, in minuti prima. */
export const remindersOf = (ev: EventView, more: number[]): number[] =>
  [...new Set([...(ev.notify === 'none' ? [] : [ev.notifyMin]), ...more])].sort((a, b) => a - b);

/**
 * Gli avvisi degli eventi da mostrare nei prossimi `days` giorni. Un avviso può venire settimane prima del suo evento:
 * si guarda avanti quanto il più lungo che si può scegliere. Un calendario nascosto non suona, e nemmeno una festa.
 */
export function eventsDue(repo: PlannerRepo, today: string, days: number, t: T): EventDue[] {
  const calendars = new Map(repo.calendars().map((c) => [c.uuid, c]));
  const out: EventDue[] = [];
  const last = addDaysIso(today, days);
  for (const ev of repo.visibleEventsInRange(today, addDaysIso(last, LONGEST_DAYS))) {
    if (ev.done || ev.date < today) continue;
    const cal = ev.calendarUuid ? calendars.get(ev.calendarUuid) : undefined;
    if (cal?.look === 'day' && cal.icon === 'star') continue;
    const whole = ev.allDay || ev.multiday;
    const start = whole ? MORNING : minutesOf(ev.start);
    for (const before of remindersOf(ev, repo.moreReminders(ev.masterUuid || ev.uuid))) {
      const at = start - before;
      const date = addDaysIso(ev.date, Math.floor(at / 1440));
      if (date < today || date > last) continue;
      const day = `${dayOfMonth(ev.date)} ${t(`planner.mese_${monthOf(ev.date)}`)}`;
      const hour = whole ? '' : `${ev.start} – ${ev.end}`;
      out.push({
        id: `${ev.uuid}-${ev.date}-${before}`,
        date,
        minute: ((at % 1440) + 1440) % 1440,
        title: ev.title,
        body: (before >= 1440 || !hour ? [day, hour] : [hour]).filter(Boolean).join(' · '),
      });
    }
  }
  return out;
}
/** 40320 minuti: quattro settimane, il massimo che si può scrivere in un avviso. */
const LONGEST_DAYS = 28;
