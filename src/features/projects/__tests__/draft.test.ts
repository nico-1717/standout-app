import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { PlanRepo } from '@/features/plan/repo';

import { createTree, partsOf } from '../createTree';
import {
  append,
  canGoIn,
  copied,
  deckOf,
  enter,
  erase,
  insert,
  minutes,
  newDraft,
  newPart,
  partColor,
  settle,
  shift,
  similar,
  step,
  tick,
  type Part,
} from '../draft';
import { ProjectsRepo } from '../repo';

const line = (l: string) =>
  l.split(' ').map((x) => newPart({ level: Number(x[0]), name: x.slice(1) }));
const show = (p: Part[]) => p.map((x) => `${x.level}${x.name}`).join(' ');
const id = (p: Part[], name: string) => p.find((x) => x.name === name)!.id;

describe('the parts of a new project', () => {
  it('nobody is two levels further in than who comes before', () => {
    expect(show(settle(line('3a 1b 4c 5d')))).toBe('1a 1b 2c 3d');
  });

  it('a part takes along the ones inside when it goes in or out', () => {
    const p = line('1a 1b 2c 3d 1e');
    expect(canGoIn(p, id(p, 'a'))).toBe(false);
    const inside = shift(p, id(p, 'b'), 1);
    expect(show(inside)).toBe('1a 2b 3c 4d 1e');
    expect(show(shift(inside, id(inside, 'b'), -1))).toBe('1a 1b 2c 3d 1e');
    // «c» is already one level further in than «b»: it cannot go in again
    expect(shift(p, id(p, 'c'), 1)).toBe(p);
  });

  it('«return» writes the next one, inside if the part has others inside; on an empty one it goes out', () => {
    const p = line('1a 2b');
    const under = enter(p, id(p, 'a'));
    expect(show(under.parts)).toBe('1a 2 2b');
    expect(under.at).toBe(under.parts[1]!.id);
    const out = enter(under.parts, under.at);
    expect(show(out.parts)).toBe('1a 1 2b');
    expect(show(enter(p, id(p, 'b')).parts)).toBe('1a 2b 2');
  });

  it('«delete» on an empty part goes out, then takes it away', () => {
    const p = [...line('1a 2b'), newPart({ level: 2 })];
    const one = erase(p, p[2]!.id);
    expect(show(one.parts)).toBe('1a 2b 1');
    const two = erase(one.parts, one.at);
    expect(show(two.parts)).toBe('1a 2b');
    expect(two.at).toBe(id(p, 'b'));
    const only = [newPart()];
    expect(erase(only, only[0]!.id)).toEqual({ parts: only, at: 0 });
  });

  it('a list goes after the part being written, at its level, and an empty line gives it its place', () => {
    const p = line('1a 2b 1c');
    const list = [
      { name: 'x', level: 1 },
      { name: 'y', level: 2 },
    ];
    expect(show(insert(p, list, id(p, 'b')).parts)).toBe('1a 2b 2x 3y 1c');
    expect(show(insert(p, list, 0).parts)).toBe('1a 2b 1c 1x 2y');
    expect(show(insert([newPart()], list, 0).parts)).toBe('1x 2y');
    expect(show(append(p).parts)).toBe('1a 2b 1c 1');
  });

  it('the colour comes from the nearest part above that has one, then from the project', () => {
    const d = newDraft({ parent: null, name: 'P', base: '#111111', color: '#222222' });
    d.parts = line('1a 2b 3c 1d');
    d.parts[0]!.color = '#FF0000';
    expect([0, 1, 2, 3].map((i) => partColor(d, i))).toEqual([
      '#FF0000',
      '#FF0000',
      '#FF0000',
      '#222222',
    ]);
  });

  it('an exam brings its deck, unless it is inside another project or something else is said', () => {
    const d = newDraft({ parent: null, name: 'P', base: '#111111', color: null });
    expect(deckOf(d)).toBe('none');
    expect(deckOf({ ...d, kind: 'exam' })).toBe('new');
    expect(deckOf({ ...d, kind: 'exam', parent: 'x' })).toBe('none');
    expect(deckOf({ ...d, kind: 'exam', deck: 'none' })).toBe('none');
  });

  it('ticks: a part takes away the ones inside and brings back the ones above', () => {
    const p = line('1a 2b 3c 1d');
    const off = tick(p, [true, true, true, true], 0);
    expect(off).toEqual([false, false, false, true]);
    expect(tick(p, off, 2)).toEqual([true, true, true, true]);
  });

  it('what is copied: the dates move together, times and notes only if asked', () => {
    const p = { name: 'a', level: 1, color: null, date: '2026-05-30', day: 20, all: 60, note: 'n' };
    expect(copied(p, { times: false, dates: true, notes: false, days: 3 })).toMatchObject({
      date: '2026-06-02',
      day: 0,
      all: 0,
      note: '',
    });
  });

  it('times: written short, five minutes a step a day, half an hour then an hour in all', () => {
    expect([minutes(45), minutes(60), minutes(95)]).toEqual(['45m', '1h', '1h 35m']);
    expect([step('day', 0, -1), step('day', 30, 1), step('day', 600, 1)]).toEqual([0, 35, 600]);
    expect([step('all', 90, 1), step('all', 120, 1), step('all', 120, -1)]).toEqual([120, 180, 90]);
  });
});

function setup() {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const clock = () => '2026-12-28T10:00:00Z';
  return {
    db,
    projects: new ProjectsRepo(db, clock, newId),
    plan: new PlanRepo(db, 1, () => new Date(2026, 11, 28), clock, newId),
    flashcards: new FlashcardsRepo(db, clock, newId),
  };
}

describe('saving a new project', () => {
  const draft = () => {
    const d = newDraft({ parent: null, name: ' Physics ', base: '#8E8E93', color: '#FF3B30' });
    d.kind = 'exam';
    d.date = '2027-01-28';
    d.all = 600;
    d.parts = [
      newPart({ name: 'Kinematics', color: '#0A84FF', note: '<p>hi</p>' }),
      newPart({ name: 'Straight', level: 2, day: 30 }),
      newPart({ name: '  ', level: 2 }),
      newPart({ name: 'Circular', level: 2, date: '2027-01-10', day: 20, all: 120 }),
      newPart({ name: 'Dynamics' }),
    ];
    return d;
  };

  it('saves the tree, the dates, the times and the new deck of an exam', () => {
    const r = setup();
    const root = createTree(r, draft())!;
    expect(r.projects.get(root)).toMatchObject({
      name: 'Physics',
      color: '#FF3B30',
      due_date: '2027-01-28',
    });
    expect(partsOf(r, root)).toEqual([
      {
        name: 'Kinematics',
        level: 1,
        color: '#0A84FF',
        date: null,
        day: 0,
        all: 0,
        note: '<p>hi</p>',
      },
      { name: 'Straight', level: 2, color: null, date: null, day: 30, all: 0, note: '' },
      { name: 'Circular', level: 2, color: null, date: '2027-01-10', day: 20, all: 120, note: '' },
      { name: 'Dynamics', level: 1, color: null, date: null, day: 0, all: 0, note: '' },
    ]);
    const straight = r.projects.all().find((p) => p.name === 'Straight')!;
    expect(straight.color).toBe('#0A84FF');
    expect(r.plan.goals().get(straight.uuid)).toMatchObject({ kind: 'daily', minutes: 30 });
    expect(r.plan.goals().get(root)).toMatchObject({ kind: 'plain', minutes: 600 });
    const deck = r.flashcards.linkedDeck(root)!;
    expect(r.flashcards.decks().find((x) => x.uuid === deck)).toMatchObject({
      name: 'Physics',
      exam_date: '2027-01-28',
      color: '#FF3B30',
    });
  });

  it('without a name nothing is saved; a free project keeps no date and no deck', () => {
    const r = setup();
    expect(createTree(r, { ...draft(), name: '  ' })).toBeNull();
    expect(r.projects.all()).toHaveLength(0);
    const root = createTree(r, { ...draft(), kind: 'free' })!;
    expect(r.projects.get(root)!.due_date).toBeNull();
    expect(r.flashcards.decks()).toHaveLength(0);
  });

  it('a sub-project goes last among its brothers and takes the colour of who is above', () => {
    const r = setup();
    const top = r.projects.create({ name: 'Top', color: '#30D158' })!;
    r.projects.create({ name: 'First', parent: top });
    const d = newDraft({ parent: top, name: 'Second', base: '#30D158', color: null });
    d.kind = 'exam';
    const uuid = createTree(r, d)!;
    expect(r.projects.get(uuid)).toMatchObject({ color: '#30D158', color_edited: 0 });
    expect(partsOf(r, top).map((x) => x.name)).toEqual(['First', 'Second']);
    expect(r.flashcards.decks()).toHaveLength(0);
  });

  it('the brothers with the most parts come first to copy from', () => {
    const r = setup();
    const make = (name: string, kids: number) => {
      const u = r.projects.create({ name })!;
      for (let i = 0; i < kids; i++) r.projects.create({ name: `${name}${i}`, parent: u });
      return u;
    };
    const [, b, c, d] = [make('a', 0), make('b', 1), make('c', 3), make('d', 2)];
    expect(similar(r.projects.all(), null)).toEqual([c, d]);
    expect(similar(r.projects.all(), b)).toEqual([]);
  });
});
