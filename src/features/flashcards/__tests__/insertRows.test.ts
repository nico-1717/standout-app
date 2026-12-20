import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';

import {
  canJoin,
  canMove,
  deleteRow,
  joinRow,
  loadInsertDraft,
  moveRow,
  restoreRow,
  type Row,
  type RowStore,
  rowStatus,
  rowsToCreate,
  saveInsertDraft,
  saveRows,
  unjoinRow,
} from '../insertRows';

describe('insert rows', () => {
  test('a row with only a photo counts; an empty one does not', () => {
    expect(
      rowsToCreate([
        { q: '', a: '' },
        { q: '', a: '', qi: 'file:///a.jpg' },
        { q: ' ', a: '', ai: 'file:///b.jpg' },
      ]),
    ).toEqual([
      { q: '', a: '', kid: false, qi: 'file:///a.jpg' },
      { q: ' ', a: '', kid: false, ai: 'file:///b.jpg' },
    ]);
  });

  test('a child needs a father that has something (text or photo)', () => {
    expect(
      rowsToCreate([
        { q: '', a: '' },
        { q: 'kid', a: '', kid: true },
        { q: '', a: '', qi: 'file:///p.jpg' },
        { q: '', a: '', kid: true, ai: 'file:///k.jpg' },
      ]),
    ).toEqual([
      { q: '', a: '', kid: false, qi: 'file:///p.jpg' },
      { q: '', a: '', kid: true, ai: 'file:///k.jpg' },
    ]);
  });

  test('photos survive in the draft; a draft of only empty rows is dropped', () => {
    const db = memoryDb();
    migrate(db);
    saveInsertDraft(db, 'd1', [
      { q: '', a: '', qi: 'file:///a.jpg' },
      { q: 'x', a: 'y', kid: true },
    ]);
    expect(loadInsertDraft(db, 'd1')).toEqual([
      { q: '', a: '', qi: 'file:///a.jpg' },
      { q: 'x', a: 'y', kid: true },
    ]);
    saveInsertDraft(db, 'd1', [{ q: '', a: '' }]);
    expect(loadInsertDraft(db, 'd1')).toBeNull();
  });

  test('the draft keeps saved rows (id, what was saved, deleted) and drops those whose card is gone', () => {
    const db = memoryDb();
    migrate(db);
    saveInsertDraft(db, 'd2', [
      { q: 'saved', a: '', id: 'c1', snap: 'x' },
      { q: 'gone', a: '', id: 'c2', snap: 'y', del: true },
      { q: 'new', a: '', imgLink: 'https://a.b/c.png' },
    ]);
    expect(loadInsertDraft(db, 'd2', (id) => id === 'c1')).toEqual([
      { q: 'saved', a: '', id: 'c1', snap: 'x' },
      { q: 'new', a: '', imgLink: 'https://a.b/c.png' },
    ]);
    // nothing to save any more: the draft goes
    const clean: Row = { q: 'saved', a: '', id: 'c1' };
    saveInsertDraft(db, 'd2', [
      { ...clean, snap: JSON.stringify(['saved', '', '', '', [], '', '', '', '']) },
    ]);
    expect(loadInsertDraft(db, 'd2')).toBeNull();
  });
});

describe('the structure of the rows', () => {
  const r = (q: string, extra: Partial<Row> = {}): Row => ({ q, a: '', ...extra });
  const names = (rows: Row[]) => rows.map((x) => (x.kid ? `-${x.q}` : x.q));

  test('a father moves with its kids; a kid only among its siblings; saved rows stay', () => {
    const rows = [
      r('A'),
      r('a1', { kid: true }),
      r('B'),
      r('b1', { kid: true }),
      r('b2', { kid: true }),
    ];
    expect(names(moveRow(rows, 2, -1).rows)).toEqual(['B', '-b1', '-b2', 'A', '-a1']);
    expect(names(moveRow(rows, 0, 1).rows)).toEqual(['B', '-b1', '-b2', 'A', '-a1']);
    expect(names(moveRow(rows, 4, -1).rows)).toEqual(['A', '-a1', 'B', '-b2', '-b1']);
    expect(canMove(rows, 1, 1)).toBe(false); // a1 has no sibling below
    expect(canMove(rows, 0, -1)).toBe(false);
    const saved = [r('A', { id: 'x' }), r('B')];
    expect(canMove(saved, 1, -1)).toBe(false);
  });

  test('join: a father and its kids go under another father; detach: a kid becomes a card', () => {
    const rows = [r('A'), r('a1', { kid: true }), r('B'), r('b1', { kid: true })];
    expect(names(joinRow(rows, 2, 0))).toEqual(['A', '-a1', '-B', '-b1']);
    expect(names(joinRow(rows, 0, 2))).toEqual(['B', '-b1', '-A', '-a1']);
    expect(canJoin([r('A')], 0)).toBe(false); // no other father
    expect(names(unjoinRow(rows, 3))).toEqual(['A', '-a1', 'B', 'b1']);
  });

  test('delete: new rows go, saved ones become stubs; restore brings the kids back', () => {
    const rows = [
      r('A', { id: 'a' }),
      r('a1', { kid: true, id: 'k' }),
      r('a2', { kid: true }),
      r('B'),
    ];
    const del = deleteRow(rows, 0);
    expect(del.map((x) => [x.q, !!x.del, !!x.cascade])).toEqual([
      ['A', true, false],
      ['a1', true, true],
      ['B', false, false],
    ]);
    expect(restoreRow(del, 0).map((x) => [x.q, !!x.del])).toEqual([
      ['A', false],
      ['a1', false],
      ['B', false],
    ]);
  });

  test('save: create, then update only what changed, remove the deleted', () => {
    const log: string[] = [];
    let n = 0;
    const store: RowStore = {
      create: (x, parent) => {
        n += 1;
        log.push(`create ${x.q}${parent ? ` under ${parent}` : ''}`);
        return `id${n}`;
      },
      update: (id, x) => log.push(`update ${id} ${x.q}`),
      remove: (id) => log.push(`remove ${id}`),
      addExample: (id, _k, text) => log.push(`example ${id} ${text}`),
      media: (id, _k, key, uri) => log.push(`media ${id} ${key} ${uri ?? 'none'}`),
      link: (id, _k, url) => log.push(`link ${id} ${url}`),
    };
    const first = saveRows(
      [
        r('A', { ex: ['e1', ' '], qi: 'file:///p.jpg' }),
        r('a1', { kid: true, imgLink: 'https://l' }),
        r(''),
      ],
      store,
    );
    expect(log).toEqual([
      'create A',
      'example id1 e1',
      'media id1 qi file:///p.jpg',
      'create a1 under id1',
      'link id2 https://l',
    ]);
    expect(first.created).toBe(2);
    expect(first.rows.map(rowStatus)).toEqual(['clean', 'clean', 'empty']);
    expect(first.rows[0]!.ex).toBeUndefined();
    log.length = 0;
    const edited = first.rows.map((x, i) => (i === 0 ? { ...x, q: 'A2', qi: undefined } : x));
    const second = saveRows(deleteRow(edited, 1), store);
    expect(log).toEqual(['update id1 A2', 'media id1 qi none', 'remove id2']);
    expect(second).toMatchObject({ updated: 1, removed: 1, created: 0 });
    expect(second.rows.map((x) => x.q)).toEqual(['A2', '']);
  });
});
