import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { nextBatch } from '@/core/sync/outbox';
import { upsertRow } from '@/core/sync/rows';
import { planDayUuid, planGoalUuid, planPaintUuid } from '@/core/sync/uuid5';

import { addDays } from '../days';
import { PlanRepo } from '../repo';
import { writeTimes } from '../time';
import { scenarios, type Block, type Proposal, type Scenario } from './golden';

/** The case written in the phone's database, as it was in the website's before the calendar was opened. */
function load(sc: Scenario) {
  const db = memoryDb();
  migrate(db);
  const ids = new Map(
    sc.input.nodes.map((n, i) => [
      n.id,
      `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    ]),
  );
  const names = new Map([...ids].map(([k, v]) => [v, k]));
  const id = (k: string) => ids.get(k)!;
  const at = '2026-01-01T00:00:00Z';
  sc.input.nodes.forEach((n, i) =>
    upsertRow(db, 'projects', {
      uuid: id(n.id),
      parent_uuid: n.parent === null ? null : id(n.parent),
      name: n.id,
      status: n.status,
      color: '#336699',
      color_edited: 0,
      notes: '',
      todo_enabled: 0,
      is_favorite: 0,
      sort_key: `a${String(i).padStart(3, '0')}`,
      due_date: n.due,
      target_date: n.target,
      created_at: at,
      updated_at: at,
    }),
  );
  for (const [k, g] of Object.entries(sc.input.goals))
    upsertRow(db, 'plan_goals', {
      uuid: planGoalUuid(id(k)),
      project_uuid: id(k),
      active: g.active ? 1 : 0,
      minutes: g.minutes,
      locked: g.locked ? 1 : 0,
      kind: g.kind,
      priority: g.priority,
      start_date: g.start,
      deadline: g.deadline,
      since: g.since,
      items: g.items,
      unit_minutes: g.unitMinutes,
      week_minutes: g.week?.join(',') ?? null,
      repeat_until: g.until,
      repeat_skip: g.skip,
      updated_at: at,
    });
  let n = 0;
  for (const [k, per] of Object.entries(sc.input.done))
    for (const [d, m] of Object.entries(per))
      upsertRow(db, 'pomodoro_sessions', {
        uuid: `11111111-0000-4000-8000-${String(++n).padStart(12, '0')}`,
        mode: 0,
        start_time: `${d} 10:00:00`,
        end_time: `${d} 11:00:00`,
        duration_seconds: m * 60,
        planned_duration_min: 25,
        status: 'completato',
        project_uuid: id(k),
        is_manual: 1,
        updated_at: at,
      });
  for (const [k, d, m, s] of sc.calendar.before.blocks)
    upsertRow(db, 'plan_days', {
      uuid: planDayUuid(id(k), d, 'study'),
      project_uuid: id(k),
      day: d,
      kind: 'study',
      minutes: m,
      source: s,
      updated_at: at,
    });
  for (const [k, d] of sc.calendar.before.paint)
    upsertRow(db, 'plan_paint', { uuid: planPaintUuid(id(k), d), project_uuid: id(k), day: d });
  sc.stored.events.forEach(([d, a, b, all, imp], i) =>
    db.run(
      `INSERT INTO planner_events (uuid, title, event_date, start_time, end_time, is_all_day, importance, item_type)
       VALUES (?,?,?,?,?,?,?, 'event')`,
      [`22222222-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, 'gold', d, a, b, all, imp],
    ),
  );
  const s = sc.input.settings;
  upsertRow(db, 'plan_settings', {
    uuid: '33333333-0000-4000-8000-000000000001',
    weekday_min: sc.stored.wd,
    weekend_min: sc.stored.we,
    rest_dow: s.restDow,
    buffer_days: s.bufferDays,
    floor_min: s.floorMin,
    max_subjects: s.maxSubjects,
    reviews: s.reviews ? 1 : 0,
    overrides: Object.keys(s.overrides).length ? JSON.stringify(s.overrides) : null,
    week_time: writeTimes(s.times),
    updated_at: at,
  });
  const [y, m, d] = sc.input.today.split('-').map(Number);
  const repo = new PlanRepo(db, 7, () => new Date(y!, m! - 1, d, 12));
  return { db, repo, id, key: (uuid: string) => names.get(uuid)! };
}

const order = (a: unknown[], b: unknown[]) => (String(a) < String(b) ? -1 : 1);

describe('the calendar writes and shows the same things as the website', () => {
  it.each(scenarios.map((s) => [s.name, s] as const))('%s', (_name, sc) => {
    const { db, repo, id, key } = load(sc);
    const want = sc.calendar;
    repo.redistribute();
    const cal = repo.calendar(addDays(sc.input.today, -10), addDays(sc.input.today, 120));

    // what is in the database after the count
    const blocks = db
      .all<{ p: string; d: string; m: number; s: 'auto' | 'manual' }>(
        'SELECT project_uuid AS p, day AS d, minutes AS m, source AS s FROM plan_days',
      )
      .map((r): Block => [key(r.p), r.d, r.m, r.s]);
    expect(blocks.sort(order)).toEqual([...want.after.blocks].sort(order));
    const paint = db
      .all<{ p: string; d: string }>('SELECT project_uuid AS p, day AS d FROM plan_paint')
      .map((r) => [key(r.p), r.d]);
    expect(paint.sort(order)).toEqual([...want.after.paint].sort(order));

    // what is seen
    const completed = new Set(
      sc.input.nodes.filter((n) => n.status === 'completed').map((n) => n.id),
    );
    const nodes = Object.fromEntries(
      cal.nodes.map((n) => [
        key(n.id),
        {
          parent: n.parent === null ? null : key(n.parent),
          hours: n.hours,
          done: n.done,
          short: n.short,
          should: n.should,
          end: n.end,
          exam: n.exam,
          prio: n.prio,
          week: n.week,
          until: n.until,
          skip: n.skip,
        },
      ]),
    );
    expect(nodes).toEqual(
      Object.fromEntries(
        Object.entries(want.nodes).map(([k, n]) => [
          k,
          { ...n, parent: completed.has(n.parent as string) ? null : n.parent },
        ]),
      ),
    );
    expect([cal.until, cal.untilChosen]).toEqual([want.upTo, want.chosen]);
    expect(cal.skipped.map((x) => [key(x.project), x.missing, x.to]).sort(order)).toEqual(
      [...want.skipped].sort(order),
    );
    expect(cal.todo.map((x) => [key(x.project), x.goal, x.done, x.left])).toEqual(want.todo);

    // «Highlight for me»
    const said = (only: string | null): Proposal => {
      const p = repo.propose(only);
      return {
        days: Object.fromEntries([...p.days].map(([k, l]) => [key(k), [...l].sort()])),
        total: p.total,
        first: p.first,
        last: p.last,
        missing: p.missing,
        short: p.short.map((x) => [key(x.id), x.minutes, x.end]),
      };
    };
    expect(said(null)).toEqual(want.propose.all);
    expect(said(id(want.propose.one[0]))).toEqual(want.propose.one[1]);

    // opening it again changes nothing: nothing more to send
    while (nextBatch(db, 5000).length);
    expect(repo.redistribute()).toBe(false);
    expect(new PlanRepo(db, 7, repo['now']).redistribute()).toBe(false);
    expect(nextBatch(db, 5000)).toEqual([]);
  });
});
