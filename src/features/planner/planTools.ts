import { capacity, isRest } from '@/features/plan/engine';
import type { PlanRepo } from '@/features/plan/repo';

import { addDaysIso } from './dates';

/** Quanto manca a un progetto prima di una data, e quanto tempo libero c'è fino a quel giorno (minuti). */
export interface UntilThen {
  hours: number;
  done: number;
  free: number;
}

/** Quello che il foglio di un evento chiede al calendario dei progetti: i giorni di riposo e le ore che mancano. */
export interface PlanTools {
  resting: (days: string[]) => boolean;
  rest: (days: string[], on: boolean) => void;
  until: (project: string, day: string) => UntilThen | null;
}

export function planTools(plan: PlanRepo): PlanTools {
  const today = plan.today();
  return {
    resting: (days) => {
      const s = plan.settings();
      const ahead = days.filter((d) => d >= today);
      return ahead.length > 0 && ahead.every((d) => isRest(d, s));
    },
    rest: (days, on) => {
      const s = plan.settings();
      // un giorno con delle ore scritte a mano non si tocca, quando si toglie il riposo
      const turned = days.filter((d) => d >= today && isRest(d, s) !== on);
      if (!turned.length) return;
      plan.saveFreeDays(turned.map((d) => [d, on ? 0 : null]));
      plan.redistribute();
    },
    until: (project, day) => {
      if (day <= today) return null;
      const last = addDaysIso(day, -1);
      const data = plan.calendar(today, last);
      const node = data.nodes.find((n) => n.id === project);
      if (!node?.hours) return null;
      let free = 0;
      for (let d = today; d <= last; d = addDaysIso(d, 1))
        free += capacity(d, data.settings, data.busy);
      return { hours: node.hours, done: node.done, free };
    },
  };
}
