import golden from './fixtures/golden.json';
import type { Goal, PlanInput, PlanSettings } from '../engine';

/**
 * The website's own code (pn_pianifica, pn_ridistribuisci, pn_calendario, pn_proponi) made the numbers of these cases:
 * scripts/gen-plan-golden.php. The phone has to give the same ones.
 */
export type Block = [project: string, day: string, minutes: number, source: 'auto' | 'manual'];
export interface Proposal {
  days: Record<string, string[]>;
  total: number;
  first: string | null;
  last: string | null;
  missing: number;
  short: [string, number, string | null][];
}
export interface Scenario {
  name: string;
  input: {
    today: string;
    nodes: PlanInput['nodes'];
    goals: Record<string, Goal>;
    done: Record<string, Record<string, number>>;
    manual: Record<string, Record<string, number>>;
    painted: Record<string, string[]>;
    busy: Record<string, number>;
    settings: PlanSettings;
    root: string | null;
  };
  pace: {
    perDay: Record<string, number>;
    measured: { weekday: number; weekend: number; days: number; enough: boolean };
  };
  stored: {
    wd: number | null;
    we: number | null;
    /** day, start, end, all day, importance */
    events: [string, string, string, 0 | 1, string][];
  };
  runs: {
    only: boolean;
    free: string[];
    rows: Record<string, Record<string, number>>;
    deficit: Record<string, number>;
    /** left, total, deadline, start, main project, how many useful days */
    info: Record<string, [number, number, string | null, string | null, string, number]>;
    days: number;
    end: string;
    dailyCount: number;
  }[];
  calendar: {
    before: { blocks: Block[]; paint: [string, string][] };
    after: { blocks: Block[]; paint: [string, string][] };
    nodes: Record<string, Record<string, unknown>>;
    upTo: string;
    chosen: boolean;
    skipped: [string, number, string | null][];
    todo: [string, number, number, number][];
    propose: { all: Proposal; one: [string, Proposal] };
  };
}

export const scenarios = golden.scenarios as unknown as Scenario[];

export function toInput(s: Scenario['input']): PlanInput {
  const nested = (o: Record<string, Record<string, number>>) =>
    new Map(Object.entries(o).map(([k, v]) => [k, new Map(Object.entries(v))]));
  return {
    today: s.today,
    nodes: s.nodes,
    goals: new Map(Object.entries(s.goals)),
    done: nested(s.done),
    manual: nested(s.manual),
    painted: new Map(Object.entries(s.painted).map(([k, v]) => [k, new Set(v)])),
    busy: new Map(Object.entries(s.busy)),
    settings: s.settings,
    root: s.root,
  };
}
