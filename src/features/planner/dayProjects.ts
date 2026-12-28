import type { Armed } from './armed';
import type { EventView } from './events';
import { minutesOf } from './model';

/** Un progetto di un giorno: quante ore gli dà il calendario dei progetti e quante mancano da mettere in agenda. */
export interface DayProject {
  uuid: string;
  name: string;
  color: string;
  /** minuti chiesti per quel giorno; 0 = un preferito senza ore */
  goal: number;
  /** minuti non ancora messi in agenda */
  left: number;
}

/** Sotto i cinque minuti che mancano il progetto è messo. */
const CLOSE = 5;

const placedMinutes = (events: EventView[], project: string): number =>
  events
    .filter((e) => e.projectUuid === project && !e.allDay && !e.multiday)
    .reduce((m, e) => m + Math.max(0, minutesOf(e.end) - minutesOf(e.start)), 0);

/** Prima quelli con delle ore quel giorno (i più lunghi davanti), poi i preferiti che non ne hanno. */
export function dayProjects(input: {
  toDo: { project: string; goal: number }[];
  projects: {
    uuid: string;
    name: string;
    color: string;
    status: string;
    is_favorite: number;
  }[];
  events: EventView[];
}): DayProject[] {
  const byId = new Map(input.projects.map((p) => [p.uuid, p]));
  const asked: DayProject[] = [];
  for (const d of input.toDo) {
    const p = byId.get(d.project);
    if (!p || p.status === 'completed' || d.goal < 1) continue;
    const left = d.goal - placedMinutes(input.events, p.uuid);
    asked.push({
      uuid: p.uuid,
      name: p.name,
      color: p.color,
      goal: d.goal,
      left: left < CLOSE ? 0 : left,
    });
  }
  asked.sort((a, b) => b.goal - a.goal || a.name.localeCompare(b.name));
  const seen = new Set(asked.map((a) => a.uuid));
  const favourites = input.projects
    .filter((p) => p.is_favorite === 1 && !seen.has(p.uuid))
    .map((p) => ({ uuid: p.uuid, name: p.name, color: p.color, goal: 0, left: 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [...asked, ...favourites];
}

export type ProjectRow =
  { kind: 'project'; it: DayProject } | { kind: 'none' } | { kind: 'favourites' };

/** Le righe dell'elenco sotto il tastino, con il titolo dei preferiti in mezzo. */
export function projectRows(list: DayProject[]): ProjectRow[] {
  const asked = list.filter((p) => p.goal > 0);
  const favourites = list.filter((p) => p.goal === 0);
  return [
    ...(asked.length
      ? asked.map((it) => ({ kind: 'project' as const, it }))
      : [{ kind: 'none' as const }]),
    ...(favourites.length ? [{ kind: 'favourites' as const }] : []),
    ...favourites.map((it) => ({ kind: 'project' as const, it })),
  ];
}

/** Il blocco nasce lungo quanto manca; un preferito senza ore prende lo scatto della griglia. */
export const armedFromDayProject = (p: DayProject): Armed => ({
  kind: 'project',
  uuid: p.uuid,
  name: p.name,
  color: p.color,
  icon: null,
  minutes: p.left,
});

/** «45 min», «2 h», «2 h 30» (`oreScritte` del sito). */
export function hoursText(
  min: number,
  t: (k: string, o?: Record<string, unknown>) => string,
): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('planner.n_min', { n: m });
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
