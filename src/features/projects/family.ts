import type { Project } from './logic';

/** What the first page needs to know about the projects, without any screen (prima.js on the website). */
export class Family {
  private readonly byId: Map<string, Project>;
  private readonly kids = new Map<string | null, Project[]>();

  constructor(all: Project[]) {
    this.byId = new Map(all.map((p) => [p.uuid, p]));
    const sorted = [...all].sort((a, b) =>
      a.sort_key < b.sort_key ? -1 : a.sort_key > b.sort_key ? 1 : 0,
    );
    for (const p of sorted) {
      const up = p.parent_uuid && this.byId.has(p.parent_uuid) ? p.parent_uuid : null;
      this.kids.set(up, [...(this.kids.get(up) ?? []), p]);
    }
  }

  get(id: string): Project | undefined {
    return this.byId.get(id);
  }

  /** The sub-projects: the done ones first (the lit part of the wave), then the others. */
  children(id: string): Project[] {
    const list = this.kids.get(id) ?? [];
    return [...list.filter(isDone), ...list.filter((p) => !isDone(p))];
  }

  /** How far a project has got, 0…1: its sub-projects done out of all of them. */
  progress(id: string): number {
    const p = this.byId.get(id);
    if (!p) return 0;
    if (isDone(p)) return 1;
    const list = this.kids.get(id) ?? [];
    return list.length ? list.filter(isDone).length / list.length : 0;
  }

  /** The names of the projects above it, from the first level. */
  above(id: string): Project[] {
    const out: Project[] = [];
    let up = this.byId.get(id)?.parent_uuid ?? null;
    for (let guard = 0; up && guard < 60; guard++) {
      const p = this.byId.get(up);
      if (!p) break;
      out.unshift(p);
      up = p.parent_uuid;
    }
    return out;
  }

  /** The first-level project a project belongs to. */
  root(id: string): string {
    return this.above(id)[0]?.uuid ?? id;
  }
}

export const isDone = (p: Project) => p.status === 'completed';

/** Which points under the slides are shown (nine at most) when `now` is the one looked at. */
export function dotsShown(count: number, now: number): number[] {
  if (count < 2) return [];
  const from = Math.max(0, Math.min(now - 4, count - 9));
  return Array.from({ length: Math.min(count, from + 9) - from }, (_, i) => from + i);
}
