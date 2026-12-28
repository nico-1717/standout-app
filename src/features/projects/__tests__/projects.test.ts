import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { nextBatch } from '@/core/sync/outbox';
import { upsertRow } from '@/core/sync/rows';

import {
  byId,
  flatten,
  inheritedColor,
  nextStatus,
  subtreeIds,
  withSessions,
  wouldCycle,
} from '../logic';
import { ProjectsRepo } from '../repo';

function setup() {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const repo = new ProjectsRepo(
    db,
    () => '2026-11-03T10:00:00Z',
    () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  );
  return { db, repo };
}

describe('projects tree', () => {
  test('a new project is first, a "last" one goes to the end, and colour follows the parent', () => {
    const { repo } = setup();
    const a = repo.create({ name: 'A', color: '#336699' })!;
    const b = repo.create({ name: 'B' })!;
    expect(repo.all().map((p) => p.name)).toEqual(['B', 'A']);
    const c = repo.create({ name: 'C', position: 'last' })!;
    expect(repo.all().map((p) => p.name)).toEqual(['B', 'A', 'C']);
    const kid = repo.create({ name: 'Kid', parent: a })!;
    expect(repo.get(kid)).toMatchObject({ color: '#336699', color_edited: 0, parent_uuid: a });
    expect(repo.get(b)!.color).toBe('#8E8E93');
    expect(repo.get(c)!.color).toBe('#8E8E93');
    expect(repo.create({ name: '   ' })).toBeNull();
    expect(repo.create({ name: 'x', parent: 'nope' })).toBeNull();
  });

  test('moving a row works even when sibling order keys are equal or empty (projects that came from the website)', () => {
    const { db, repo } = setup();
    const root = repo.create({ name: 'Root' })!;
    const ids = ['One', 'Two', 'Three'].map((name) =>
      repo.create({ name, parent: root, position: 'last' })!,
    );
    // le chiavi si rovinano: tutte uguali, una vuota
    db.run(`UPDATE projects SET sort_key = 'a0' WHERE parent_uuid = ?`, [root]);
    db.run(`UPDATE projects SET sort_key = '' WHERE uuid = ?`, [ids[2]!]);
    const names = () =>
      repo
        .all()
        .filter((p) => p.parent_uuid === root)
        .map((p) => p.name);
    const idOf = (name: string) => repo.all().find((p) => p.name === name)!.uuid;
    // «Two» sale in cima: prima di questa correzione la mossa lanciava un errore e la riga restava ferma
    repo.reorder(ids[1]!, null, idOf(names()[0]!));
    expect(names()[0]).toBe('Two');
    // e poi «One» va in fondo
    const last = repo
      .all()
      .filter((p) => p.parent_uuid === root)
      .at(-1)!.uuid;
    repo.reorder(ids[0]!, last, null);
    expect(names().at(-1)).toBe('One');
    // si può ancora creare e spostare dentro
    const extra = repo.create({ name: 'Extra', parent: root, position: 'last' })!;
    expect(names().at(-1)).toBe('Extra');
    const other = repo.create({ name: 'Other' })!;
    expect(repo.move(extra, other)).toBe(true);
    expect(repo.get(extra)!.parent_uuid).toBe(other);
  });

  test('some projects each in its exact place, all or nothing, with the way back', () => {
    const { db, repo } = setup();
    const root = repo.create({ name: 'Root', color: '#111111' })!;
    const kid = (name: string, parent = root) => repo.create({ name, parent, position: 'last' })!;
    const [a, b, c] = [kid('A'), kid('B'), kid('C')];
    const inA = kid('In A', a);
    const own = repo.create({ name: 'Own', color: '#ff0000' })!;
    const tree = (parent: string): string =>
      repo
        .all()
        .filter((p) => p.parent_uuid === parent)
        .map((p) => p.name + (tree(p.uuid) ? `(${tree(p.uuid)})` : ''))
        .join(' ');
    expect(tree(root)).toBe('A(In A) B C');
    // C and B, in this order, after what is in A
    const back = repo.place([
      { id: c, parent: a, before: inA, after: null },
      { id: b, parent: a, before: c, after: null },
    ])!;
    expect(tree(root)).toBe('A(In A C B)');
    expect(repo.place(back)).not.toBeNull();
    expect(tree(root)).toBe('A(In A) B C');
    // a place with no brothers said is the last one; a colour that is not its own follows the new father
    repo.place([{ id: b, parent: own, before: null, after: null }]);
    expect(repo.get(b)).toMatchObject({ parent_uuid: own, color: '#ff0000' });
    // the second one cannot be done: not even the first is
    const sent = db.all(`SELECT * FROM outbox`).length;
    expect(
      repo.place([
        { id: c, parent: null, before: null, after: null },
        { id: a, parent: inA, before: null, after: null },
      ]),
    ).toBeNull();
    expect(tree(root)).toBe('A(In A) C');
    expect(db.all(`SELECT * FROM outbox`).length).toBe(sent);
    expect(repo.place([{ id: 'nobody', parent: root, before: null, after: null }])).toBeNull();
  });

  test('moved hundreds of times in the same point, the keys never get too long for the server', () => {
    const { repo } = setup();
    const root = repo.create({ name: 'Root' })!;
    const [a, b, c] = ['A', 'B', 'C'].map((name) =>
      repo.create({ name, parent: root, position: 'last' })!,
    ) as [string, string, string];
    const kids = () => repo.all().filter((p) => p.parent_uuid === root);
    for (let i = 0; i < 400; i++) {
      // always between the first and the other one: B, C, B, C…
      const id = i % 2 ? c : b;
      const other = i % 2 ? b : c;
      repo.place([{ id, parent: root, before: a, after: other }]);
      expect(kids().map((p) => p.uuid)).toEqual([a, id, other]);
      expect(Math.max(...kids().map((p) => p.sort_key.length))).toBeLessThanOrEqual(40);
    }
  });

  test('changing a colour passes it down to automatic children only', () => {
    const { repo } = setup();
    const root = repo.create({ name: 'Root', color: '#111111' })!;
    const auto = repo.create({ name: 'Auto', parent: root })!;
    const own = repo.create({ name: 'Own', parent: root, color: '#222222' })!;
    const deep = repo.create({ name: 'Deep', parent: auto })!;
    const deepOwn = repo.create({ name: 'DeepOwn', parent: own })!;
    repo.update(root, { color: '#AA0000' });
    expect(repo.get(auto)!.color).toBe('#AA0000');
    expect(repo.get(deep)!.color).toBe('#AA0000');
    expect(repo.get(own)!.color).toBe('#222222');
    expect(repo.get(deepOwn)!.color).toBe('#222222');
    // tornare automatico: riprende il colore del padre
    repo.update(own, { color: null });
    expect(repo.get(own)).toMatchObject({ color: '#AA0000', color_edited: 0 });
    expect(repo.get(deepOwn)!.color).toBe('#AA0000');
  });

  test('moving: no cycles, goes last under the new parent, automatic colour follows', () => {
    const { repo } = setup();
    const a = repo.create({ name: 'A', color: '#111111' })!;
    const b = repo.create({ name: 'B', color: '#222222' })!;
    const a1 = repo.create({ name: 'A1', parent: a })!;
    const a2 = repo.create({ name: 'A2', parent: a1 })!;
    expect(repo.move(a, a2)).toBe(false);
    expect(repo.move(a, a)).toBe(false);
    expect(repo.move(a1, b)).toBe(true);
    expect(repo.get(a1)).toMatchObject({ parent_uuid: b, color: '#222222' });
    expect(repo.get(a2)!.color).toBe('#222222');
    expect(repo.move(a1, null)).toBe(true);
    expect(repo.get(a1)).toMatchObject({ parent_uuid: null, color: '#8E8E93' });
  });

  test('status cycles in_progress → completed → planned and completes the whole branch, restorable', () => {
    const { repo } = setup();
    const a = repo.create({ name: 'A' })!;
    const k1 = repo.create({ name: 'K1', parent: a })!;
    const k2 = repo.create({ name: 'K2', parent: a })!;
    repo.cycleStatus(k2); // K2 → completed
    const r = repo.cycleStatus(a)!;
    expect(r.status).toBe('completed');
    expect(repo.get(k1)!.status).toBe('completed');
    expect(r.snapshot).toEqual(
      expect.arrayContaining([
        { uuid: k1, status: 'in_progress' },
        { uuid: k2, status: 'completed' },
      ]),
    );
    const out = repo.cycleStatus(a, r.snapshot)!;
    expect(out.status).toBe('planned');
    expect(repo.get(k1)!.status).toBe('in_progress');
    expect(repo.get(k2)!.status).toBe('completed');
    expect(nextStatus('planned')).toBe('in_progress');
  });

  test('edits go to the outbox as a minimal patch, and an empty name is refused', () => {
    const { db, repo } = setup();
    const a = repo.create({ name: 'A' })!;
    db.run('DELETE FROM outbox');
    expect(repo.update(a, { name: ' ' })).toBe(false);
    repo.update(a, { name: 'A2', is_favorite: true, due_date: '2030-01-01' });
    const [m] = nextBatch(db, 10);
    expect(m).toMatchObject({ table: 'projects', uuid: a, op: 'upsert' });
    // a new favourite goes after the others
    expect(m!.patch).toEqual({
      name: 'A2',
      is_favorite: true,
      fav_order: 0,
      due_date: '2030-01-01',
    });
    repo.update(a, { name: 'A2' }); // nessun cambiamento: niente di nuovo in coda
    expect(nextBatch(db, 10)).toHaveLength(0);
  });

  test('favourites: in the order they are dragged, those never dragged last by name; only what changes is sent', () => {
    const { db, repo } = setup();
    const [a, b, c] = ['A', 'B', 'C'].map((name) => repo.create({ name })!) as [
      string,
      string,
      string,
    ];
    // two favourites from before the order existed
    db.run('UPDATE projects SET is_favorite = 1 WHERE uuid IN (?, ?)', [c, b]);
    expect(repo.favourites()).toEqual([b, c]);
    repo.update(a, { is_favorite: true });
    expect(repo.favourites()).toEqual([a, b, c]);
    db.run('DELETE FROM outbox');
    repo.orderFavourites([a, c, b]);
    expect(repo.favourites()).toEqual([a, c, b]);
    expect(nextBatch(db, 10).map((m) => [m.uuid, m.patch])).toEqual([
      [c, { fav_order: 1 }],
      [b, { fav_order: 2 }],
    ]);
    repo.update(c, { is_favorite: false });
    expect(repo.get(c)!.fav_order).toBeNull();
    expect(repo.favourites()).toEqual([a, b]);
  });

  test('the wave and the seven points count the sub-projects too', () => {
    const { db, repo } = setup();
    const a = repo.create({ name: 'A' })!;
    const k = repo.create({ name: 'K', parent: a })!;
    const at = (day: string, project: string, seconds: number) =>
      upsertRow(db, 'pomodoro_sessions', {
        uuid: `${day}-${project}`,
        mode: 0,
        start_time: `${day} 10:00:00`,
        end_time: `${day} 10:25:00`,
        status: 'completato',
        resume_time: null,
        duration_seconds: seconds,
        planned_duration_min: 25,
        project_uuid: project,
        is_manual: 0,
        updated_at: null,
      });
    // Wednesday 30 December 2026: this week starts on the 28th, twelve weeks ago on the 12th of October
    at('2026-12-28', k, 600);
    at('2026-12-27', a, 60);
    at('2026-10-12', a, 5);
    at('2026-10-11', a, 9999);
    const weeks = repo.weeks('2026-12-30');
    expect(weeks.get(a)).toEqual([5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60, 600]);
    expect(weeks.get(k)!.at(-1)).toBe(600);
    const days = repo.lastDays('2026-12-30');
    expect(days.get(a)).toEqual([false, false, false, true, true, false, false]);
    expect(days.get(k)).toEqual([false, false, false, false, true, false, false]);
    expect(repo.lastWorked()).toBe(k);
  });

  test('removing sends one delete for the root; sessions stay (no project) or go away', () => {
    const { db, repo } = setup();
    const a = repo.create({ name: 'A' })!;
    const k = repo.create({ name: 'K', parent: a })!;
    const other = repo.create({ name: 'Other' })!;
    const sess = (id: string, project: string) =>
      upsertRow(db, 'pomodoro_sessions', {
        uuid: id,
        mode: 0,
        start_time: '2030-01-01 10:00:00',
        end_time: '2030-01-01 10:25:00',
        status: 'completato',
        resume_time: null,
        duration_seconds: 1500,
        planned_duration_min: 25,
        project_uuid: project,
        is_manual: 0,
        updated_at: null,
      });
    sess('s1', k);
    sess('s2', other);
    db.run('DELETE FROM outbox');
    repo.remove(a);
    expect(repo.all().map((p) => p.uuid)).toEqual([other]);
    expect(db.all('SELECT project_uuid FROM pomodoro_sessions WHERE uuid = ?', ['s1'])[0]).toEqual({
      project_uuid: null,
    });
    expect(nextBatch(db, 10)).toHaveLength(1);

    const b = repo.create({ name: 'B' })!;
    sess('s3', b);
    db.run('DELETE FROM outbox');
    repo.remove(b, true);
    expect(db.all('SELECT 1 FROM pomodoro_sessions WHERE uuid = ?', ['s3'])).toHaveLength(0);
    const tables = nextBatch(db, 10).map((m) => `${m.table}:${m.op}`);
    expect(tables).toEqual(['pomodoro_sessions:delete', 'projects:delete']);
  });
});

describe('totals', () => {
  test('time adds up the branch; only projects with sessions count as worked on', () => {
    const { db, repo } = setup();
    const a = repo.create({ name: 'A' })!;
    const k = repo.create({ name: 'K', parent: a })!;
    const other = repo.create({ name: 'Other' })!;
    const sess = (
      id: string,
      project: string,
      secs: number,
      end: string | null = '2030-01-01 10:25:00',
    ) =>
      upsertRow(db, 'pomodoro_sessions', {
        uuid: id,
        mode: 0,
        start_time: '2030-01-01 10:00:00',
        end_time: end,
        status: null,
        resume_time: null,
        duration_seconds: secs,
        planned_duration_min: 25,
        project_uuid: project,
        is_manual: 0,
        updated_at: null,
      });
    sess('s1', k, 1500);
    sess('s2', a, 600);
    sess('s3', other, 900, null); // ancora aperta: non è nei totali chiusi
    const t = repo.totals();
    expect(t.get(k)).toBe(1500);
    expect(t.get(a)).toBe(2100);
    expect(t.get(other)).toBeUndefined();
    expect([...repo.worked()].sort()).toEqual([a, k, other].sort());
  });
});

describe('logic', () => {
  const mk = (rows: [string, string | null, string?, number?][]) => {
    const { repo, db } = setup();
    for (const [uuid, parent, key = 'a0', edited = 0] of rows)
      upsertRow(db, 'projects', {
        uuid,
        parent_uuid: parent,
        name: uuid,
        notes: '',
        status: 'in_progress',
        color: edited ? '#123456' : '#8E8E93',
        color_edited: edited,
        target_date: null,
        due_date: null,
        todo_enabled: 0,
        is_favorite: 0,
        sort_key: key,
        study_event_uuid: null,
        study_start: null,
        study_end: null,
        study_pomodori_stimati: null,
        study_ripasso_di_uuid: null,
        study_ripasso_n: null,
        created_at: null,
        updated_at: null,
      });
    return repo.all();
  };

  test('inherited colour is the first hand-picked ancestor', () => {
    const all = mk([
      ['r', null, 'a0', 1],
      ['m', 'r', 'a0', 0],
      ['l', 'm', 'a0', 0],
    ]);
    expect(inheritedColor(byId(all), 'l')).toBe('#123456');
    expect(inheritedColor(byId(all), null)).toBe('#8E8E93');
    expect(inheritedColor(byId(all), 'nope')).toBe('#8E8E93');
  });

  test('subtree and cycle checks', () => {
    const all = mk([
      ['r', null],
      ['m', 'r'],
      ['l', 'm'],
      ['x', null],
    ]);
    expect(subtreeIds(all, 'r').sort()).toEqual(['l', 'm', 'r']);
    expect(wouldCycle(all, 'r', 'l')).toBe(true);
    expect(wouldCycle(all, 'm', 'x')).toBe(false);
    expect(wouldCycle(all, 'm', null)).toBe(false);
  });

  test('flatten respects order, completed and collapsed', () => {
    const all = mk([
      ['b', null, 'a1'],
      ['a', null, 'a0'],
      ['a1', 'a', 'a0'],
      ['a2', 'a', 'a1'],
    ]);
    const o = {
      showCompleted: true,
      onlyWorked: null,
      order: 'manuale',
      collapsed: new Set<string>(),
    } as const;
    expect(flatten(all, o).map((r) => `${r.depth}${r.project.uuid}`)).toEqual([
      '0a',
      '1a1',
      '1a2',
      '0b',
    ]);
    expect(flatten(all, { ...o, collapsed: new Set(['a']) }).map((r) => r.project.uuid)).toEqual([
      'a',
      'b',
    ]);
    expect(flatten(all, { ...o, order: 'alfabetico' }).map((r) => r.project.uuid)).toEqual([
      'a',
      'a1',
      'a2',
      'b',
    ]);
    // «solo quelli con pomodori»: il ramo di a2 resta (con il suo padre a), b e a1 spariscono
    expect(
      flatten(all, { ...o, onlyWorked: withSessions(all, ['a2']) }).map((r) => r.project.uuid),
    ).toEqual(['a', 'a2']);
    const done = all.map((p) => (p.uuid === 'a1' ? { ...p, status: 'completed' as const } : p));
    expect(flatten(done, { ...o, showCompleted: false }).map((r) => r.project.uuid)).toEqual([
      'a',
      'a2',
      'b',
    ]);
    expect(flatten(done, o).find((r) => r.project.uuid === 'a')).toMatchObject({
      total: 2,
      done: 1,
    });
  });
});
