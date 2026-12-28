import { measuredPace, plan } from '../engine';

import { scenarios, toInput } from './golden';

describe('the planner gives the same minutes as the website, day by day, project by project', () => {
  it('there are cases', () => {
    expect(scenarios.length).toBeGreaterThan(150);
  });

  it.each(scenarios.map((s) => [s.name, s] as const))('%s', (_name, sc) => {
    const input = toInput(sc.input);
    for (const run of sc.runs) {
      const r = plan({ ...input, onlyPainted: run.only, free: new Set(run.free) });
      const rows: Record<string, Record<string, number>> = {};
      for (const [d, per] of r.rows)
        for (const [id, k] of per) if (k.study) (rows[d] ??= {})[id] = k.study;
      expect(rows).toEqual(run.rows);
      // a day decided by hand stays as it is: no hours go on it that nobody would see
      for (const [d, per] of input.manual)
        for (const id of per.keys()) expect(rows[d]?.[id]).toBeUndefined();
      expect(Object.fromEntries(r.deficit)).toEqual(run.deficit);
      expect(
        Object.fromEntries(
          [...r.info].map(([id, u]) => [
            id,
            [u.resta, u.tot, u.scad, u.ini, u.root, u.utili.length],
          ]),
        ),
      ).toEqual(run.info);
      expect([r.days.length, r.end, r.dailyCount]).toEqual([run.days, run.end, run.dailyCount]);
    }
  });
});

describe('the measured pace is the same as the website', () => {
  it.each(
    scenarios.filter((s) => Object.keys(s.pace.perDay).length).map((s) => [s.name, s] as const),
  )('%s', (_name, sc) => {
    expect(measuredPace(sc.input.today, new Map(Object.entries(sc.pace.perDay)))).toEqual(
      sc.pace.measured,
    );
  });
});
