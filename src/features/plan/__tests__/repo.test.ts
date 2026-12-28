import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { nextBatch } from '@/core/sync/outbox';
import { planDayUuid, planGoalUuid, planPaintUuid } from '@/core/sync/uuid5';
import { ProjectsRepo } from '@/features/projects/repo';

import { PlanRepo } from '../repo';
import { NO_TIMES } from '../time';

const TODAY = new Date(2030, 2, 4, 10, 0, 0); // lunedì 4 marzo 2030

function setup() {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const projects = new ProjectsRepo(db, () => '2030-03-04T09:00:00Z', ids);
  const repo = new PlanRepo(
    db,
    7,
    () => TODAY,
    () => '2030-03-04T09:00:00Z',
    ids,
  );
  return { db, projects, repo };
}

const blocks = (db: ReturnType<typeof memoryDb>) =>
  db
    .all<{ d: string; p: string; m: number; s: string }>(
      'SELECT day AS d, project_uuid AS p, minutes AS m, source AS s FROM plan_days ORDER BY day, project_uuid',
    )
    .map((b) => [b.d, b.p, b.m, b.s]);

const mutations = (db: ReturnType<typeof memoryDb>) => nextBatch(db, 1000);

describe('PlanRepo goals', () => {
  test('saveGoal creates the goal with the UUIDv5 of the project and sets since to today', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'Analisi' })!;
    expect(repo.saveGoal(p, { minutes: 600, kind: 'exam', deadline: '2030-04-01' })).toBe(600);
    const g = repo.goals().get(p)!;
    expect(g).toMatchObject({
      minutes: 600,
      kind: 'exam',
      priority: 'should',
      deadline: '2030-04-01',
      since: '2030-03-04',
      active: true,
    });
    const goalUuid = planGoalUuid(p);
    const m = mutations(db).filter((x) => x.table === 'plan_goals');
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ uuid: goalUuid, op: 'upsert' });
    expect(m[0].patch).toMatchObject({ project_uuid: p, minutes: 600, kind: 'exam', active: true });
  });

  test('what repeats: an exam keeps its hours, a project without hours becomes «every day»', () => {
    const { db, projects, repo } = setup();
    const exam = projects.create({ name: 'Reti' })!;
    const other = projects.create({ name: 'listening' })!;
    repo.saveGoal(exam, { minutes: 2700, kind: 'exam', deadline: '2030-04-01' });
    repo.saveRepeat(exam, [50, 0, 0, 0, 0, 0, 0], '2030-03-20', null);
    expect(repo.goals().get(exam)).toMatchObject({
      minutes: 2700,
      kind: 'exam',
      deadline: '2030-04-01',
      week: [50, 0, 0, 0, 0, 0, 0],
      until: '2030-03-20',
    });
    repo.saveRepeat(other, [25, 25, 25, 25, 25, 50, 0], '2030-05-01', '2030-03-04');
    expect(repo.goals().get(other)).toMatchObject({
      minutes: 50,
      kind: 'daily',
      deadline: '2030-05-01',
      until: null,
      skip: '2030-03-04',
    });
    // the newest project is the first of the list
    expect(repo.repeats()).toEqual([
      {
        project: other,
        week: [25, 25, 25, 25, 25, 50, 0],
        until: '2030-05-01',
        skip: '2030-03-04',
      },
      { project: exam, week: [50, 0, 0, 0, 0, 0, 0], until: '2030-03-20', skip: null },
    ]);
    const m = mutations(db).filter((x) => x.uuid === planGoalUuid(other));
    expect(m[m.length - 1]!.patch).toMatchObject({ week_minutes: '25,25,25,25,25,50,0' });
    // the plan, that knows nothing of the week, changes the minutes: every day the same
    repo.saveGoal(other, { minutes: 30 });
    expect(repo.goals().get(other)!.week).toEqual(Array(7).fill(30));
    repo.saveGoal(other, { kind: 'steady', minutes: 600 });
    expect(repo.goals().get(other)!.week).toBeNull();
    repo.saveRepeat(exam, null, null, null);
    expect(repo.goals().get(exam)).toMatchObject({ minutes: 2700, kind: 'exam', week: null });
  });

  test('a count goal is items times minutes per item', () => {
    const { projects, repo } = setup();
    const p = projects.create({ name: 'LeetCode' })!;
    expect(repo.saveGoal(p, { kind: 'count', items: 50, unitMinutes: 30, minutes: 5 })).toBe(1500);
  });

  test('since does not move after the first time', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'A' })!;
    repo.saveGoal(p, { minutes: 60 });
    db.run('UPDATE plan_goals SET since = ?', ['2030-01-01']);
    repo.saveGoal(p, { minutes: 120 });
    expect(repo.goals().get(p)!.since).toBe('2030-01-01');
  });

  test('cascade copies kind, priority and dates to the children without touching their minutes', () => {
    const { projects, repo } = setup();
    const p = projects.create({ name: 'Esame' })!;
    const c = projects.create({ name: 'Cap 1', parent: p })!;
    repo.saveGoal(c, { minutes: 90 });
    repo.saveGoal(p, {
      minutes: 600,
      kind: 'exam',
      priority: 'must',
      deadline: '2030-05-01',
      cascade: true,
    });
    expect(repo.goals().get(c)).toMatchObject({
      minutes: 90,
      kind: 'exam',
      priority: 'must',
      deadline: '2030-05-01',
    });
  });

  test('saving the same values again queues nothing new', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'A' })!;
    repo.saveGoal(p, { minutes: 60 });
    mutations(db);
    repo.saveGoal(p, { minutes: 60 });
    expect(mutations(db).filter((x) => x.table === 'plan_goals')).toHaveLength(0);
  });

  test('the ink of many projects at once: new hours start today, «every day» keeps repeating', () => {
    const { db, projects, repo } = setup();
    const a = projects.create({ name: 'Reti' })!;
    const b = projects.create({ name: 'English' })!;
    const c = projects.create({ name: 'Empty' })!;
    const d = projects.create({ name: 'LeetCode' })!;
    repo.saveGoal(b, { kind: 'daily', minutes: 30, deadline: '2030-05-01' });
    repo.saveGoal(d, { kind: 'count', items: 50, unitMinutes: 30 });
    repo.ink([
      { id: a, minutes: 600 },
      { id: b, minutes: 1200 },
      { id: c, minutes: 0 },
      { id: d, minutes: 900 },
    ]);
    const g = repo.goals();
    expect(g.get(a)).toMatchObject({ minutes: 600, kind: 'plain', since: '2030-03-04' });
    expect(g.get(b)).toMatchObject({
      minutes: 1200,
      kind: 'plain',
      deadline: null,
      week: Array(7).fill(30),
      until: '2030-05-01',
    });
    expect(g.has(c)).toBe(false);
    expect(g.get(d)).toMatchObject({ minutes: 900, kind: 'plain' });
    // the day from which the hours count stays, unless there were none
    db.run('UPDATE plan_goals SET since = ? WHERE project_uuid = ?', ['2030-01-01', a]);
    repo.ink([{ id: a, minutes: 660 }]);
    expect(repo.goals().get(a)!.since).toBe('2030-01-01');
    repo.ink([{ id: a, minutes: 0 }]);
    repo.ink([{ id: a, minutes: 60 }]);
    expect(repo.goals().get(a)!.since).toBe('2030-03-04');
    repo.priority(a, 'must');
    expect(repo.goals().get(a)!.priority).toBe('must');
  });
});

describe('PlanRepo highlighted days and minutes', () => {
  test('mark adds and takes away days, each with the UUIDv5 of project and day', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'A' })!;
    repo.mark([{ id: p, add: ['2030-03-05', '2030-03-06', 'boh'], remove: [] }]);
    expect(repo.painted('2030-03-01').get(p)).toEqual(new Set(['2030-03-05', '2030-03-06']));
    const m = mutations(db).filter((x) => x.table === 'plan_paint');
    expect(m.map((x) => x.uuid).sort()).toEqual(
      [planPaintUuid(p, '2030-03-05'), planPaintUuid(p, '2030-03-06')].sort(),
    );
    // a day already there is not sent again
    repo.mark([{ id: p, add: ['2030-03-05'], remove: ['2030-03-09'] }]);
    expect(mutations(db)).toHaveLength(0);
    // a day taken away loses its minutes too
    repo.dayMinutes(p, '2030-03-05', 45);
    repo.mark([{ id: p, add: [], remove: ['2030-03-05'] }]);
    expect(repo.painted('2030-03-01').get(p)).toEqual(new Set(['2030-03-06']));
    expect(blocks(db)).toEqual([]);
  });

  test('the minutes of a day by hand; null gives them back to the plan', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'A' })!;
    repo.dayMinutes(p, '2030-03-06', 45);
    expect(blocks(db)).toEqual([['2030-03-06', p, 45, 'manual']]);
    expect(mutations(db).find((x) => x.table === 'plan_days')!.uuid).toBe(
      planDayUuid(p, '2030-03-06', 'study'),
    );
    repo.dayMinutes(p, 'boh', 10);
    repo.dayMinutes(p, '2030-03-06', null);
    expect(blocks(db)).toEqual([]);
  });
});

describe('PlanRepo sharing the hours', () => {
  const twoHours = { ...NO_TIMES, a: Array<number>(7).fill(120) };

  test('highlighting is enough: the days give all their time, and only what changes is written', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'Esame' })!;
    repo.saveTimes(twoHours);
    repo.ink([{ id: p, minutes: 240 }]);
    expect(repo.redistribute()).toBe(false);
    expect(blocks(db)).toEqual([]);

    repo.mark([{ id: p, add: ['2030-03-05', '2030-03-06', '2030-03-07'], remove: [] }]);
    // looking at the calendar first does not mean the hours are shared
    repo.calendar('2030-03-01', '2030-04-01');
    expect(repo.redistribute()).toBe(true);
    const first = blocks(db);
    expect(first.map((b) => b[0])).toEqual(['2030-03-05', '2030-03-06', '2030-03-07']);
    // 4 hours were given by hand, but three days are highlighted
    expect(first.reduce((n, b) => n + Number(b[2]), 0)).toBe(360);
    expect(first.every((b) => b[3] === 'auto')).toBe(true);

    // nothing changed: nothing written, nothing to send
    mutations(db);
    expect(repo.redistribute()).toBe(false);
    expect(mutations(db)).toEqual([]);

    // what is put by hand is not touched, and the day gives the rest too
    repo.dayMinutes(p, '2030-03-06', 30);
    repo.redistribute();
    const then = blocks(db);
    expect(then.find((b) => b[0] === '2030-03-06')).toEqual(['2030-03-06', p, 30, 'manual']);
  });

  test('«for me» proposes the days and writes nothing', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'Esame', due_date: '2030-03-14' } as never)!;
    db.run('UPDATE projects SET due_date = ? WHERE uuid = ?', ['2030-03-14', p]);
    repo.saveTimes(twoHours);
    repo.ink([{ id: p, minutes: 600 }]);
    repo.redistribute();
    mutations(db);
    const all = repo.propose(null);
    expect(all.total).toBe(600);
    expect(all.missing).toBe(0);
    expect(all.last! < '2030-03-14').toBe(true);
    expect(all.days.get(p)!.length).toBeGreaterThanOrEqual(5);
    expect(blocks(db)).toEqual([]);
    expect(mutations(db)).toEqual([]);
    // too much for the time there is: it says how much is short
    repo.ink([{ id: p, minutes: 6000 }]);
    const short = repo.propose(p);
    expect(short.missing).toBe(6000 - short.total);
    expect(short.short).toEqual([{ id: p, minutes: short.missing, end: '2030-03-14' }]);
  });
});

describe('PlanRepo settings and measured pace', () => {
  test('without data the pace is the prudent default, with data it is the average of the worked days', () => {
    const { db, repo } = setup();
    expect(repo.settings()).toMatchObject({ weekdayEff: 120, weekendEff: 120 });
    // 5 giorni feriali da 90 minuti negli ultimi 60 giorni
    for (let i = 1; i <= 5; i++)
      db.run(
        "INSERT INTO pomodoro_sessions (uuid, start_time, end_time, duration_seconds, status) VALUES (?, ?, ?, 5400, 'archiviato')",
        [`s${i}`, `2030-02-0${i} 10:00:00`, `2030-02-0${i} 11:30:00`],
      );
    expect(repo.settings().measured.days).toBe(5);
    // 1-5 febbraio 2030: venerdì 1, sabato 2, domenica 3, lunedì 4, martedì 5 → 3 feriali e 2 weekend: pochi dati (<4) per entrambi
    expect(repo.settings().weekdayEff).toBe(120);
  });

  test('the times of the week and the free hours of one day are kept', () => {
    const { db, repo } = setup();
    repo.saveTimes({ ...NO_TIMES, a: [60, 60, 60, 60, 60, 180, 0] });
    repo.saveFree('2030-03-09', 30);
    repo.saveFree('boh', 10);
    const s = repo.settings();
    expect(s.times.a).toEqual([60, 60, 60, 60, 60, 180, 0]);
    expect(s.overrides).toEqual({ '2030-03-09': 30 });
    const m = mutations(db).filter((x) => x.table === 'plan_settings');
    expect(new Set(m.map((x) => x.uuid)).size).toBe(1);
    repo.saveFree('2030-03-09', null);
    expect(repo.settings().overrides).toEqual({});
    expect(repo.settings().times.a).toEqual([60, 60, 60, 60, 60, 180, 0]);
  });

  test('busy counts timed events and weights all-day ones; recurring and project events are left out', () => {
    const { db, repo } = setup();
    const ev = (uuid: string, date: string, extra: Record<string, string | number | null> = {}) => {
      const cols = {
        uuid,
        event_date: date,
        start_time: '09:00',
        end_time: '10:30',
        item_type: 'event',
        ...extra,
      };
      db.run(
        `INSERT INTO planner_events (${Object.keys(cols).join(',')}) VALUES (${Object.keys(cols)
          .map(() => '?')
          .join(',')})`,
        Object.values(cols),
      );
    };
    ev('a', '2030-03-05');
    ev('b', '2030-03-05', { start_time: '14:00', end_time: '15:00' });
    ev('c', '2030-03-06', { is_all_day: 1, importance: 'highest' });
    ev('d', '2030-03-06', { is_all_day: 1, importance: 'normal' });
    ev('e', '2030-03-07', { rrule: 'FREQ=DAILY' });
    ev('f', '2030-03-07', { project_uuid: 'x' });
    ev('g', '2030-03-07', { is_cancelled: 1 });
    ev('h', '2030-03-07', { item_type: 'task' });
    const busy = repo.busy('2030-03-04', '2030-03-10');
    expect(busy.get('2030-03-05')).toBe(150);
    expect(busy.get('2030-03-06')).toBe(240);
    expect(busy.has('2030-03-07')).toBe(false);
  });
});

describe('PlanRepo skipped', () => {
  test('skipFix shrinks yesterday to what was done and can move the rest', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'A' })!;
    repo.dayMinutes(p, '2030-03-03', 60);
    db.run(
      "INSERT INTO pomodoro_sessions (uuid, start_time, end_time, duration_seconds, project_uuid, status) VALUES ('s', '2030-03-03 10:00:00', '2030-03-03 10:20:00', 1200, ?, 'archiviato')",
      [p],
    );
    repo.skipFix(p, 'move', '2030-03-06');
    expect(blocks(db)).toEqual([
      ['2030-03-03', p, 20, 'manual'],
      ['2030-03-06', p, 40, 'manual'],
    ]);
  });

  test('skipFix on a daily goal never moves, and with nothing done it drops yesterday', () => {
    const { db, projects, repo } = setup();
    const p = projects.create({ name: 'Daily' })!;
    repo.saveGoal(p, { kind: 'daily', minutes: 10 });
    repo.dayMinutes(p, '2030-03-03', 10);
    repo.skipFix(p, 'move');
    expect(blocks(db)).toEqual([]);
  });
});

describe('PlanRepo important events', () => {
  test('the ones that touch the days; normal and cancelled ones do not', () => {
    const { db, repo } = setup();
    const ev = (uuid: string, extra: Record<string, string | number | null>) => {
      const cols = {
        uuid,
        event_date: '2030-03-05',
        start_time: '09:00',
        end_time: '10:00',
        item_type: 'event',
        importance: 'high',
        ...extra,
      };
      db.run(
        `INSERT INTO planner_events (${Object.keys(cols).join(',')}) VALUES (${Object.keys(cols)
          .map(() => '?')
          .join(',')})`,
        Object.values(cols),
      );
    };
    ev('trip', {
      title: 'Viaggio',
      event_date: '2030-03-05',
      end_date: '2030-03-07',
      importance: 'highest',
      is_all_day: 1,
    });
    ev('plain', { title: 'Normale', importance: 'normal' });
    ev('gone', { title: 'Annullato', is_cancelled: 1 });
    ev('late', { title: 'Fuori', event_date: '2030-05-01' });
    const out = repo.events('2030-03-06', '2030-03-31');
    expect(out).toEqual([
      {
        id: 'trip',
        project: null,
        title: 'Viaggio',
        high: true,
        from: '2030-03-05',
        to: '2030-03-07',
        time: null,
        repeats: false,
      },
    ]);
  });

  test('a date with a time and a project', () => {
    const { db, repo } = setup();
    db.run(
      `INSERT INTO planner_events (uuid, title, event_date, start_time, end_time, item_type, importance, project_uuid, rrule)
       VALUES ('exam', 'Esame', '2030-03-06', '09:30', '11:00', 'event', 'high', 'p1', 'FREQ=YEARLY')`,
    );
    expect(repo.events('2030-03-06', '2030-03-06')).toMatchObject([
      { id: 'exam', project: 'p1', high: false, time: '09:30', repeats: true },
    ]);
  });
});
