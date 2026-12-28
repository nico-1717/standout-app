import type { SqlDb } from '@/core/db/sqldb';
import type { FlashcardsRepo } from '@/features/flashcards/repo';
import type { LanguagesRepo } from '@/features/languages/repo';
import type { PlanRepo } from '@/features/plan/repo';
import { weekOf } from '@/features/plan/repeat';

import { deckOf, withDate, type Draft, type NewPart, type Times } from './draft';
import { byId, childrenOf, inheritedColor } from './logic';
import { MAX_LEVEL, MAX_PARTS } from './outline';
import type { ProjectsRepo } from './repo';

export interface TreeRepos {
  db: SqlDb;
  projects: ProjectsRepo;
  plan?: PlanRepo | null;
  flashcards?: FlashcardsRepo | null;
  languages?: LanguagesRepo | null;
}

/** So many minutes every day, so many in all, or both (prog_nuovo_tempi on the website). */
function saveTimes(plan: PlanRepo | null | undefined, project: string, t: Times) {
  if (!plan) return;
  if (t.all > 0) plan.saveGoal(project, { active: true, kind: 'plain', minutes: t.all });
  if (t.day > 0) plan.saveRepeat(project, Array<number>(7).fill(t.day), null, null);
}

/**
 * The project with all its parts, dates, times and deck, all together or nothing (prog_crea_albero on the website).
 * Gives back the project, or null if it has no name.
 */
export function createTree(r: TreeRepos, d: Draft): string | null {
  const name = d.name.trim();
  if (!name) return null;
  return r.db.transaction(() => {
    const date = withDate(d) ? d.date : null;
    const id = r.projects.create({
      name,
      parent: d.parent,
      color: d.color,
      due_date: date,
      position: 'last',
    });
    if (!id) return null;
    saveTimes(r.plan, id, d);
    // the parts are in a line, each with its level: who is above is the last one of a level further out
    const above: string[] = [id];
    for (const p of d.parts) {
      const part = p.name.trim();
      if (!part) continue;
      const level = Math.max(1, Math.min(MAX_LEVEL, p.level, above.length));
      above.length = level;
      const uuid = r.projects.create({
        name: part,
        parent: above[level - 1]!,
        color: p.color,
        due_date: p.date,
        ...(p.note ? { notes: p.note } : {}),
        position: 'last',
      });
      if (!uuid) continue;
      saveTimes(r.plan, uuid, p);
      above.push(uuid);
    }
    const deck = deckOf(d);
    if (typeof deck === 'object' && deck.lang)
      r.languages?.setProject(deck.uuid, id, { swap: true });
    else if (r.flashcards && deck !== 'none') {
      const uuid =
        deck === 'new'
          ? r.flashcards.createDeck({
              name,
              color: d.color ?? inheritedColor(byId(r.projects.all()), d.parent),
              exam_date: d.kind === 'exam' ? date : null,
            })
          : deck.uuid;
      if (uuid) r.flashcards.linkDeck(id, uuid, { move: typeof deck === 'object' && !!deck.move });
    }
    return id;
  });
}

/** The parts of a project, the whole branch in a line: names, levels, dates, times, notes (prog_parti_di on the website). */
export function partsOf(r: Pick<TreeRepos, 'projects' | 'plan'>, project: string): NewPart[] {
  const all = r.projects.all();
  const goals = r.plan?.goals();
  const out: NewPart[] = [];
  const down = (parent: string, level: number) => {
    for (const p of childrenOf(all, parent)) {
      if (out.length >= MAX_PARTS) return;
      const g = goals?.get(p.uuid);
      const on = g?.active ? g : null;
      const week = on ? weekOf(on) : null;
      out.push({
        name: p.name,
        level,
        color: p.color_edited ? p.color : null,
        date: p.due_date,
        day: week ? Math.max(...week) : 0,
        all: on && on.kind !== 'daily' ? on.minutes : 0,
        note: p.notes ?? '',
      });
      if (level < MAX_LEVEL) down(p.uuid, level + 1);
    }
  };
  down(project, 1);
  return out;
}
