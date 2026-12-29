import type { EventView } from './events';
import { eventColor, type PlannerTheme } from './plannerTheme';
import type { Calendar, Category } from './repo';

/**
 * Come si vede un evento nel calendario, a seconda di che cosa è: una festa o una vacanza colora tutto il giorno, un
 * compleanno è una pillola con la torta, una data di un progetto è una bandierina; il resto è un evento normale.
 */
export type CalendarLook = 'plain' | 'day' | 'birthday' | 'flag';
export const CALENDAR_LOOKS: readonly CalendarLook[] = ['plain', 'day', 'birthday', 'flag'];

export type DayIconName =
  | 'star'
  | 'tree'
  | 'gift'
  | 'burst'
  | 'cake'
  | 'flag'
  | 'case'
  | 'plane'
  | 'brief'
  | 'sun'
  | 'heart'
  | 'home';

export interface CalendarStyle {
  look: CalendarLook;
  icon: DayIconName | null;
}
export interface EventLook {
  look: CalendarLook;
  icon: DayIconName | null;
  color: string;
}

const BIRTHDAY = /\b(birthdays?|compleann[oi])\b/i;
// senza \b in fondo: «à» per una regex non è una lettera
const PUBLIC_HOLIDAY = /\b(holidays? in|public holidays?|bank holidays?|feste)\b|\bfestivit/i;
const AWAY = /\b(holidays?|vacations?|vacanz[ae]|ferie|trips?|viagg[io]+|travels?)\b/i;
const WORK_AWAY = /\b(work transfers?|business trips?|trasfert[ae])\b/i;

/** Chi non ha scelto un aspetto lo prende dal nome del calendario: «Compleanni», «Festività in Italia», «Vacanze». */
export function styleFromName(name: string): CalendarStyle {
  if (BIRTHDAY.test(name)) return { look: 'birthday', icon: 'cake' };
  if (WORK_AWAY.test(name)) return { look: 'day', icon: 'brief' };
  if (PUBLIC_HOLIDAY.test(name) || /^holidays?$/i.test(name.trim()))
    return { look: 'day', icon: 'star' };
  if (AWAY.test(name)) return { look: 'day', icon: 'case' };
  return { look: 'plain', icon: null };
}

/** Le feste che hanno un disegno loro. */
const NAMED: [RegExp, DayIconName][] = [
  [/boxing day|santo stefano|st\.? stephen/i, 'gift'],
  [/christmas|natale/i, 'tree'],
  [/new year|capodanno|san silvestro/i, 'burst'],
];

/** I colori di chi non ne ha uno suo. */
const OWN_COLOR: Partial<Record<CalendarLook, string>> = { day: '#30D158', birthday: '#FF8AC0' };

/** Il colore di un calendario: il suo, quello del suo aspetto (le feste verdi, i compleanni rosa), o quello dell'app. */
export const calendarColor = (
  c: { color: string | null; look?: CalendarLook },
  accent: string,
): string => c.color ?? OWN_COLOR[c.look ?? 'plain'] ?? accent;

/** Una data «importantissima» è una bandierina rossa. */
export const TOP_FLAG = '#FF5A52';

const allDay = (ev: EventView) => ev.allDay || ev.multiday;

export function eventLook(
  ev: EventView,
  look: { pt: PlannerTheme; categories: Category[]; calendars: Calendar[] },
): EventLook {
  const cal = look.calendars.find((c) => c.uuid === ev.calendarUuid) ?? null;
  const cat = look.categories.find((c) => c.uuid === ev.categoryUuid) ?? null;
  const found = eventColor(look.pt, ev, cat, cal);
  const style = styleOf(ev, cal);
  if (style.look === 'flag' && ev.importance === 'highest' && !ev.color)
    return { ...style, color: TOP_FLAG };
  const color = found === look.pt.neutralEv ? (OWN_COLOR[style.look] ?? found) : found;
  return { ...style, color };
}

/** Un compleanno, in qualunque calendario stia: lo dice il titolo (o il calendario, che ha solo quelli). */
export const isBirthday = (ev: { title: string; allDay: boolean; multiday: boolean }) =>
  (ev.allDay || ev.multiday) && BIRTHDAY.test(ev.title);

/** Nella casella del mese c'è posto per il nome soltanto: la torta dice già che è un compleanno. */
export const shortBirthday = (title: string): string => {
  const name = title
    .replace(/\b(happy birthday|birthday|buon compleanno|compleanno)\b/giu, ' ')
    .replace(/(['’]s)(?=\s|$)|(^|\s)(di|of)(?=\s)/giu, ' ')
    .replace(/[\s:·,!()–-]+/g, ' ')
    .trim();
  return name || title;
};

/** La data importante di un progetto: una consegna, un esame. */
export const isProjectDate = (ev: {
  projectUuid: string | null;
  importance: string;
  type: string;
}) => !!ev.projectUuid && ev.importance !== 'normal' && ev.type === 'event';

function styleOf(ev: EventView, cal: Calendar | null): CalendarStyle {
  // la data importante di un progetto (consegna, esame) è una bandierina, come nel calendario dei progetti
  if (isProjectDate(ev)) return { look: 'flag', icon: 'flag' };
  const style = cal ? { look: cal.look ?? 'plain', icon: cal.icon ?? null } : null;
  // un volo alle 10 nel calendario delle vacanze è un evento con la sua ora: colora il giorno solo chi lo prende tutto
  if (style && style.look !== 'plain' && (style.look === 'flag' || allDay(ev))) {
    const named = style.look === 'day' && !ev.multiday && NAMED.find(([re]) => re.test(ev.title));
    if (named) return { ...style, icon: named[1] };
    // «Vacanze» vuol dire sia le feste sia le ferie: quella di più giorni è una vacanza
    return style.icon === 'star' && ev.multiday ? { ...style, icon: 'case' } : style;
  }
  if (allDay(ev) && BIRTHDAY.test(ev.title)) return { look: 'birthday', icon: 'cake' };
  return { look: 'plain', icon: style?.look === 'plain' ? style.icon : null };
}

/** Il colore che prende tutto il giorno, se quel giorno è di festa: fra più di uno vince quello che dura di più. */
export function dayColor(
  events: EventView[],
  look: { pt: PlannerTheme; categories: Category[]; calendars: Calendar[] },
): string | null {
  let best: { days: number; color: string } | null = null;
  for (const ev of events) {
    const l = eventLook(ev, look);
    if (l.look === 'day' && (!best || ev.days > best.days))
      best = { days: ev.days, color: l.color };
  }
  return best?.color ?? null;
}

/** Quello che si nota per primo sta sopra: chi colora il giorno, poi compleanni e bandierine. */
export const lookRank: Record<CalendarLook, number> = { day: 0, birthday: 1, flag: 1, plain: 2 };
