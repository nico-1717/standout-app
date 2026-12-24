import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';

import {
  canJoin,
  canUnjoin,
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
  rowSnap,
  syncExamples,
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

  test('a father moves with its kids; a kid only among its siblings; saved rows move too', () => {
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
    expect(canMove(saved, 1, -1)).toBe(true);
    expect(canMove([r('A', { del: true, id: 'x' }), r('B')], 0, 1)).toBe(false);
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
      addExample: (id, _k, text) => void log.push(`example ${id} ${text}`),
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
    // after saving the photo lives on the card (the row no longer has it): nothing to send for it
    expect(log).toEqual(['update id1 A2', 'remove id2']);
    expect(second).toMatchObject({ updated: 1, removed: 1, created: 0 });
    expect(second.rows.map((x) => x.q)).toEqual(['A2', '']);
  });

  test('saved cards: renumbered in the page order, joined under a father, detached, moved to a new father', () => {
    const log: string[] = [];
    let n = 0;
    const store: RowStore = {
      create: (x, parent, from) => {
        n += 1;
        log.push(`create ${x.q}${parent ? ` under ${parent}` : ''}${from ? ` from ${from}` : ''}`);
        return `n${n}`;
      },
      update: (id, x) => log.push(`update ${id} ${x.q}`),
      remove: (id, kid) => log.push(`remove ${id}${kid ? ' (kid)' : ''}`),
      addExample: () => undefined,
      media: () => undefined,
      link: () => undefined,
      order: (id, kid, k) => log.push(`order ${id}${kid ? ' (kid)' : ''} ${k}`),
    };
    const first = saveRows([r('A'), r('B'), r('b1', { kid: true }), r('b2', { kid: true })], store);
    expect(first.rows.map((x) => [x.q, x.id, x.wasKid ?? false, x.under ?? ''])).toEqual([
      ['A', 'n1', false, ''],
      ['B', 'n2', false, ''],
      ['b1', 'n3', true, 'n2'],
      ['b2', 'n4', true, 'n2'],
    ]);
    // B goes before A: only the order changes
    log.length = 0;
    const moved = moveRow(first.rows, 1, -1).rows;
    saveRows(moved, store, { base: 10 });
    expect(log).toEqual(['order n2 11', 'order n3 (kid) 1', 'order n4 (kid) 2', 'order n1 12']);
    // b1 detached: it becomes a card taking what it had (`from`), and b2 stays with its father
    log.length = 0;
    const detached = unjoinRow(first.rows, 2);
    const after = saveRows(detached, store);
    expect(log).toEqual(['create b1 from n3', 'remove n3 (kid)']);
    expect(after.rows.map((x) => [x.q, x.id, !!x.kid])).toEqual([
      ['A', 'n1', false],
      ['B', 'n2', false],
      ['b2', 'n4', true],
      ['b1', 'n5', false],
    ]);
    // A joined under B: a sub-card takes its place
    log.length = 0;
    saveRows(joinRow(after.rows, 0, 1), store);
    expect(log).toEqual(['create A under n2 from n1', 'remove n1']);
    // a card with saved sub-cards of its own cannot go under another one
    expect(canJoin(after.rows, 0, (x) => x.id === 'n1')).toBe(false);
    expect(canUnjoin(after.rows, 2)).toBe(true);
    expect(canUnjoin(after.rows, 3)).toBe(false);
  });

  test('the examples of a word stay in the row: changed, added and deleted by the next save', () => {
    const log: string[] = [];
    let n = 0;
    const store: RowStore = {
      create: () => 'w1',
      update: () => undefined,
      remove: () => undefined,
      addExample: (_id, _k, text) => {
        n += 1;
        log.push(`add ${text}`);
        return `e${n}`;
      },
      updateExample: (id, text) => log.push(`update ${id} ${text}`),
      removeExample: (id) => log.push(`remove ${id}`),
      media: () => undefined,
      link: () => undefined,
    };
    const first = saveRows([r('give', { ex: ['one ', '', 'two'] })], store).rows[0]!;
    // the same fields, in the same places (the keyboard stays where it is)
    expect(first).toMatchObject({ ex: ['one ', '', 'two'], exId: ['e1', '', 'e2'] });
    expect(rowStatus(first)).toBe('clean');
    log.length = 0;
    const changed = { ...first, ex: ['one more', 'three', ''] };
    expect(rowStatus(changed)).toBe('edited');
    const second = saveRows([changed], store).rows[0]!;
    expect(log).toEqual(['update e1 one more', 'add three', 'remove e2']);
    expect(second).toMatchObject({ exId: ['e1', 'e3', ''] });
    expect(rowStatus(second)).toBe('clean');
    log.length = 0;
    expect(saveRows([second], store).rows[0]).toBe(second);
    expect(log).toEqual([]);
    // taken away with the bin
    saveRows([{ ...second, ex: ['three'], exId: ['e3'] }], store);
    expect(log).toEqual(['remove e1']);
  });

  test('examples changed elsewhere come into the row; what is being written here stays', () => {
    const base = r('give', { id: 'w1' });
    const row = syncExamples({ ...base, snap: rowSnap(base) }, [
      { id: 'a', t: 'one' },
      { id: 'b', t: 'two' },
    ]);
    expect(row).toMatchObject({ ex: ['one', 'two'], exId: ['a', 'b'] });
    expect(rowStatus(row)).toBe('clean');
    expect(syncExamples(row, row.exSaved!)).toBe(row);
    // «one» is being changed here, «two» was deleted and «three» added on the word's page
    const now = syncExamples({ ...row, ex: ['one here', 'two'] }, [
      { id: 'a', t: 'one there' },
      { id: 'c', t: 'three' },
    ]);
    expect(now).toMatchObject({ ex: ['one here', 'three'], exId: ['a', 'c'] });
    expect(rowStatus(now)).toBe('edited');
    // a space still being typed is not taken away
    const typing = { ...row, ex: ['one ', 'two'] };
    expect(syncExamples(typing, [...row.exSaved!])).toBe(typing);
  });
});
