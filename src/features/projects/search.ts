import type { SqlDb } from '@/core/db/sqldb';
import { getState, setState } from '@/core/sync/engine';

import type { Project } from './logic';

/** The rules of the project selector (project_selector.js of the website), without a screen. */

/** Lower case and no accents, one letter for one: the place found is good in the original text too. */
export function fold(s: string): string {
  return Array.from(s)
    .map((c) => {
      const p = c
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return p.length === c.length ? p : c.toLowerCase().slice(0, c.length);
    })
    .join('');
}

/** The names above a project, from the furthest: «Polimi · Physics». */
export function pathNames(all: Map<string, Project>, p: Project): string[] {
  const names: string[] = [];
  let cur = p.parent_uuid ? all.get(p.parent_uuid) : undefined;
  for (let guard = 0; cur && guard < 40; guard++) {
    names.unshift(cur.name);
    cur = cur.parent_uuid ? all.get(cur.parent_uuid) : undefined;
  }
  return names;
}

/** Every word written, in the name or in the path (at least one in the name); first the names that begin with it. */
export function findProjects(
  projects: Project[],
  all: Map<string, Project>,
  query: string,
): Project[] {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const weight = (p: Project) => {
    const i = fold(p.name).indexOf(words[0]!);
    return i === 0 ? 0 : i > 0 ? 1 : 2;
  };
  return projects
    .filter((p) => {
      const name = fold(p.name);
      const text = fold(`${p.name} ${pathNames(all, p).join(' ')}`);
      return words.every((w) => text.includes(w)) && words.some((w) => name.includes(w));
    })
    .sort((a, b) => weight(a) - weight(b));
}

/** The letter in the circle. For «Chapter 1, Chapter 2…» the number says more. */
export function circleLetter(p: Project, siblings: Project[]): string {
  const m = /^(.*?)\s*(\d{1,3})$/.exec(p.name.trim());
  if (m?.[1] && siblings.some((f) => f !== p && /\d$/.test(f.name) && f.name.startsWith(m[1]!)))
    return m[2]!;
  return (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
}

export type PickView = 'tree' | 'circles';
const VIEW = 'projects_pick_view';
const RECENT = 'projects_pick_recent';

/** Tree or circles, and the projects picked lately: kept on this phone. */
export const pickPrefs = {
  view(db: SqlDb | undefined): PickView {
    return db && getState(db, VIEW) === 'circles' ? 'circles' : 'tree';
  },
  setView(db: SqlDb | undefined, v: PickView): void {
    if (db) setState(db, VIEW, v);
  },
  /** the ones picked here, then those of the last pomodoros */
  recent(db: SqlDb | undefined): string[] {
    if (!db) return [];
    const picked = (getState(db, RECENT) ?? '').split(',').filter(Boolean);
    const worked = db
      .all<{ u: string }>(
        `SELECT project_uuid AS u FROM pomodoro_sessions WHERE project_uuid IS NOT NULL AND mode <> 2
         GROUP BY project_uuid ORDER BY MAX(start_time) DESC LIMIT 12`,
      )
      .map((r) => r.u);
    return [...new Set([...picked, ...worked])];
  },
  addRecent(db: SqlDb | undefined, uuid: string): void {
    if (!db) return;
    const old = (getState(db, RECENT) ?? '').split(',').filter((x) => x && x !== uuid);
    setState(db, RECENT, [uuid, ...old].slice(0, 8).join(','));
  },
};
