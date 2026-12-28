import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { pickToRead } from '@/core/media/pickImage';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { LanguagesRepo } from '@/features/languages/repo';
import { PlanRepo } from '@/features/plan/repo';

import { partsOf } from '../createTree';
import { NewProject } from '../NewProject';
import { ProjectsRepo } from '../repo';

let mockDb: unknown;
let mockProjects: unknown;
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({ services: { db: mockDb, projects: mockProjects }, changed: jest.fn() }),
}));
jest.mock('@/core/media/pickImage', () => ({ pickToRead: jest.fn() }));

const TODAY = '2026-12-28';

function setup() {
  const db = memoryDb();
  migrate(db);
  const r = {
    db,
    projects: new ProjectsRepo(db),
    plan: new PlanRepo(db, 7, () => new Date(2026, 11, 28)),
    flashcards: new FlashcardsRepo(db),
  };
  mockDb = db;
  mockProjects = r.projects;
  return r;
}
type Repos = ReturnType<typeof setup>;

async function open(r: Repos, more: Partial<Parameters<typeof NewProject>[0]> = {}) {
  const onSaved = jest.fn();
  const onClose = jest.fn();
  await render(
    <ThemeProvider>
      <NewProject
        parent={null}
        all={r.projects.all()}
        repos={r}
        today={TODAY}
        readPhoto={jest.fn()}
        onSaved={onSaved}
        onClose={onClose}
        {...more}
      />
    </ThemeProvider>,
  );
  return { onSaved, onClose };
}

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
/** the names of the parts, in order */
const names = () => screen.getAllByLabelText('Part').map((x) => x.props.value as string);
const field = (i: number) => screen.getAllByLabelText('Part')[i]!;
async function write(i: number, text: string) {
  await fireEvent(field(i), 'focus');
  await fireEvent.changeText(field(i), text);
}
const enter = (i: number) => fireEvent(field(i), 'submitEditing');
const backspace = (i: number) =>
  fireEvent(field(i), 'keyPress', { nativeEvent: { key: 'Backspace' } });

describe('the «New project» page', () => {
  test('one line, one part: «return» writes the next one, the arrows change the level, all is saved together', async () => {
    const r = setup();
    const { onSaved } = await open(r);
    await fireEvent.changeText(screen.getByTestId('new-name'), 'Physics');
    await press('new-kind-exam');
    expect(screen.getByText('New deck')).toBeTruthy();
    expect(screen.getByTestId('new-offer-copy')).toBeTruthy();
    await write(0, 'Kinematics');
    // the three offers go away as soon as something is written
    expect(screen.queryByTestId('new-offer-copy')).toBeNull();
    await enter(0);
    await write(1, 'Straight');
    await press('new-tool-in');
    await enter(1);
    await write(2, 'Circular');
    await enter(2);
    // «return» on the empty line comes out of the level, «delete» takes it away
    await enter(3);
    await backspace(3);
    expect(names()).toEqual(['Kinematics', 'Straight', 'Circular']);
    await press('new-done');
    const root = onSaved.mock.calls[0]![0] as string;
    expect(partsOf(r, root).map((p) => `${p.level}${p.name}`)).toEqual([
      '1Kinematics',
      '2Straight',
      '2Circular',
    ]);
    expect(r.flashcards.decks().map((d) => d.name)).toEqual(['Physics']);
  });

  test('time and colour of the part being written; the ones inside follow its colour', async () => {
    const r = setup();
    const { onSaved } = await open(r, { name: 'Physics' });
    await write(0, 'Kinematics');
    await press('new-tool-time');
    expect(screen.getByText('Time for Kinematics')).toBeTruthy();
    await press('new-time-day-30');
    await press('new-time-day-more');
    await press('new-time-all-600');
    await press('new-sheet-done');
    expect(screen.getByText('35m a day · 10h')).toBeTruthy();
    await press('new-tool-color');
    await press('new-color-#30D158');
    await press('new-sheet-done');
    await press('new-done');
    expect(partsOf(r, onSaved.mock.calls[0]![0])).toMatchObject([
      { name: 'Kinematics', color: '#30D158', day: 35, all: 600 },
    ]);
  });

  test('«every day» starts from half an hour; without a name it is not saved', async () => {
    const r = setup();
    const { onSaved } = await open(r);
    await press('new-kind-daily');
    expect(screen.getByText('30m a day')).toBeTruthy();
    await press('new-done');
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText('Give it a name first')).toBeTruthy();
  });

  test('a pasted list is read, some parts are taken away, the rest enters the project', async () => {
    const r = setup();
    await open(r, { name: 'Physics' });
    await press('new-offer-paste');
    await fireEvent.changeText(
      screen.getByTestId('new-paste'),
      '1. Kinematics\n   1.1 Straight 30m a day\n2. Dynamics   10/01\n   - Newton (6h)',
    );
    await press('new-read');
    expect(screen.getByText('4 parts found')).toBeTruthy();
    await press('new-tick-0');
    expect(screen.getByText('Add 2 parts')).toBeTruthy();
    await press('new-ticks-add');
    expect(names()).toEqual(['Dynamics', 'Newton']);
    expect(screen.getByText('10 Jan')).toBeTruthy();
    expect(screen.getByText('6h')).toBeTruthy();
  });

  test('copying: the similar ones come first, the dates move to the new exam, the notes only if asked', async () => {
    const r = setup();
    const old = r.projects.create({ name: 'Physics 1', due_date: '2026-06-10' })!;
    const part = r.projects.create({ name: 'Kinematics', parent: old, due_date: '2026-06-01' })!;
    r.projects.update(part, { notes: '<p>old</p>' });
    r.plan.saveGoal(part, { minutes: 120, kind: 'plain' });
    await open(r, { all: r.projects.all(), name: 'Physics 2' });
    await press('new-kind-due');
    await press('new-date-field');
    await fireEvent(screen.getByTestId('new-date'), 'valueChange', {}, new Date(2027, 5, 10));
    await press('new-sheet-done');
    await press('new-offer-copy');
    expect(screen.getByText('Similar to this one')).toBeTruthy();
    await press(`project-top-${old}`);
    expect(screen.getByText('goes into Physics 2')).toBeTruthy();
    expect(screen.getByText('1 Jun')).toBeTruthy();
    await press('new-ticks-add');
    expect(names()).toEqual(['Kinematics']);
    await press('new-done');
    const made = r.projects.all().find((p) => p.name === 'Physics 2')!;
    expect(partsOf(r, made.uuid)).toMatchObject([{ date: '2027-06-01', all: 120, note: '' }]);
  });

  test('a photo: the server reads it, its title becomes the name; an error can be tried again', async () => {
    const r = setup();
    jest.mocked(pickToRead).mockResolvedValue([{ uri: 'file:///p.jpg', data: 'QUJD' }]);
    const readPhoto = jest
      .fn()
      .mockRejectedValueOnce(new Error('No list found'))
      .mockResolvedValueOnce({
        title: 'Physics II',
        parts: [{ name: 'Electrostatics', level: 1, date: null, day: 0, all: 600 }],
      });
    jest.useFakeTimers();
    try {
      await open(r, { readPhoto });
      const choose = async () => {
        await press('new-photo-library');
        // the library waits for the sheet to be gone
        await act(async () => {
          await jest.advanceTimersByTimeAsync(700);
        });
      };
      await press('new-offer-photo');
      await choose();
      expect(readPhoto).toHaveBeenCalledWith(['QUJD']);
      expect(screen.getByTestId('new-photo-problem').props.children).toBe('No list found');
      await press('new-photo-again');
      await choose();
      expect(screen.getByText('1 part found')).toBeTruthy();
      expect(screen.getByText('the hours of the course become the goal')).toBeTruthy();
      await press('new-ticks-add');
      expect(names()).toEqual(['Electrostatics']);
      expect(screen.getByTestId('new-name').props.value).toBe('Physics II');
    } finally {
      jest.useRealTimers();
    }
  });

  test('a deck of another project is taken only after a question; one that is free is linked', async () => {
    const r = setup();
    const other = r.projects.create({ name: 'Other' })!;
    const taken = r.flashcards.createDeck({ name: 'Taken' })!;
    const free = r.flashcards.createDeck({ name: 'Free one' })!;
    r.flashcards.linkDeck(other, taken);
    const { onSaved } = await open(r, { all: r.projects.all(), name: 'Physics' });
    await press('new-deck-field');
    await press('new-deck-choose');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByText('Taken'));
    expect(alert.mock.calls[0]![0]).toBe('“Taken” is linked to “Other”');
    await fireEvent.press(screen.getByText('Free one'));
    await press('new-done');
    expect(r.flashcards.linkedDeck(onSaved.mock.calls[0]![0])).toBe(free);
    expect(r.flashcards.linkedDeck(other)).toBe(taken);
    alert.mockRestore();
  });

  test('and with «Move it here» it leaves the project it had, when the new one is saved', async () => {
    const r = setup();
    const other = r.projects.create({ name: 'Other' })!;
    const taken = r.flashcards.createDeck({ name: 'Taken' })!;
    r.flashcards.linkDeck(other, taken);
    const { onSaved } = await open(r, { all: r.projects.all(), name: 'Physics' });
    await press('new-deck-field');
    await press('new-deck-choose');
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons![1]!.onPress!());
    await fireEvent.press(screen.getByText('Taken'));
    expect(r.flashcards.linkedDeck(other)).toBe(taken);
    await press('new-done');
    expect(r.flashcards.linkedDeck(onSaved.mock.calls[0]![0])).toBe(taken);
    expect(r.flashcards.linkedDeck(other)).toBeNull();
    alert.mockRestore();
  });

  test('a language can be its flashcards: it asks, then it leaves the project it had', async () => {
    const r = setup();
    const languages = new LanguagesRepo(r.db, 7, r.projects);
    const de = languages.addCourse('it', 'de', 'en') as string;
    const { onSaved } = await open(Object.assign(r, { languages }), {
      all: r.projects.all(),
      name: 'Certificate',
    });
    await press('new-deck-field');
    await press('new-deck-choose');
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons![1]!.onPress!());
    await fireEvent.press(screen.getByTestId(`deck-pick-${de}`));
    expect(alert.mock.calls[0]![0]).toBe('“German” is linked to “German”');
    expect(screen.getByTestId('new-deck-field')).toHaveTextContent('German');
    await press('new-done');
    expect(languages.course(de)!.project_uuid).toBe(onSaved.mock.calls[0]![0]);
    alert.mockRestore();
  });

  test('leaving asks first, if something is written', async () => {
    const r = setup();
    const { onClose } = await open(r);
    await write(0, 'x');
    await press('new-cancel');
    expect(onClose).not.toHaveBeenCalled();
    await press('new-stay');
    await press('new-cancel');
    await press('new-leave-yes');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
