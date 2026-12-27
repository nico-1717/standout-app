import { fireEvent, render, screen } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';

import { ProjectPicker } from '../ProjectPicker';
import { ProjectTree } from '../ProjectTree';
import type { Project } from '../logic';
import { pickPrefs } from '../search';

const make = (
  uuid: string,
  name: string,
  parent: string | null,
  rest: Partial<Project> = {},
): Project =>
  ({
    uuid,
    parent_uuid: parent,
    name,
    notes: '',
    status: 'active',
    color: '#FF9500',
    color_edited: 0,
    target_date: null,
    due_date: null,
    todo_enabled: 0,
    is_favorite: 0,
    sort_key: uuid,
    ...rest,
  }) as Project;

// Tesi › Capitolo 1 › Paragrafo A ; Tesi › Capitolo 2 ; Palestra (preferito)
const tree = [
  make('a', 'Tesi', null),
  make('b', 'Capitolo 1', 'a'),
  make('c', 'Paragrafo A', 'b'),
  make('d', 'Capitolo 2', 'a'),
  make('e', 'Palestra', null, { is_favorite: 1 }),
];
const many = Array.from({ length: 14 }, (_, i) => make(`z${10 + i}`, `Extra ${i + 1}`, null));
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

const mockUpdate = jest.fn((..._a: unknown[]) => true);
const mockChanged = jest.fn();
let mockDb: ReturnType<typeof memoryDb>;
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: { db: mockDb, projects: { update: mockUpdate } },
    changed: mockChanged,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockDb = memoryDb();
  migrate(mockDb);
});

describe('the project selector (the same as the website)', () => {
  test('few projects: the tree is all open; the arrow closes a branch', async () => {
    await render(wrap(<ProjectTree projects={tree} value={null} onPick={jest.fn()} />));
    expect(screen.getByTestId('project-pick-c')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('project-arrow-a'));
    expect(screen.queryByTestId('project-pick-b')).toBeNull();
  });

  test('many projects: open only down to the chosen one, and one level under it', async () => {
    const first = await render(
      wrap(<ProjectTree projects={[...tree, ...many]} value="b" onPick={jest.fn()} />),
    );
    expect(screen.getByTestId('project-pick-c')).toBeTruthy();
    expect(screen.getByTestId('project-pick-d')).toBeTruthy();
    await first.unmount();
    await render(
      wrap(<ProjectTree projects={[...tree, ...many]} value={null} onPick={jest.fn()} />),
    );
    expect(screen.queryByTestId('project-pick-b')).toBeNull();
  });

  test('favourites and recent ones first, with their path; the star changes the favourite', async () => {
    const onPick = jest.fn();
    const all = [...tree, make('f', 'Squat', 'e', { is_favorite: 1 })];
    pickPrefs.addRecent(mockDb, 'c');
    pickPrefs.addRecent(mockDb, 'e');
    await render(wrap(<ProjectTree projects={all} value={null} onPick={onPick} />));
    expect(screen.getByTestId('project-fav-f')).toHaveTextContent('SquatPalestra');
    expect(screen.getByTestId('project-recent-c')).toHaveTextContent(
      'Paragrafo ATesi · Capitolo 1',
    );
    // a favourite is not repeated among the recent ones
    expect(screen.queryByTestId('project-recent-e')).toBeNull();
    await fireEvent.press(screen.getAllByTestId('project-star-d')[0]!);
    expect(mockUpdate).toHaveBeenCalledWith('d', { is_favorite: true });
    expect(mockChanged).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('project-recent-c'));
    expect(onPick).toHaveBeenCalledWith('c');
    expect(pickPrefs.recent(mockDb)).toEqual(['c', 'e']);
  });

  test('the first answer is «no project», another one, or nothing', async () => {
    const onPick = jest.fn();
    const first = await render(wrap(<ProjectTree projects={tree} value={null} onPick={onPick} />));
    await fireEvent.press(screen.getByTestId('project-pick-none'));
    expect(onPick).toHaveBeenCalledWith(null);
    await first.unmount();
    const extras = [{ id: 'root', label: 'Top level' }];
    const second = await render(
      wrap(<ProjectPicker projects={tree} value="root" extras={extras} onPick={onPick} />),
    );
    expect(screen.queryByTestId('project-pick-none')).toBeNull();
    await fireEvent.press(screen.getByTestId('project-pick-root'));
    expect(onPick).toHaveBeenCalledWith('root');
    await second.unmount();
    await render(
      wrap(<ProjectTree projects={tree} value={null} noneLabel={false} onPick={onPick} />),
    );
    expect(screen.queryByTestId('project-pick-none')).toBeNull();
  });

  test('the search looks in the name and in the path; Enter takes the first', async () => {
    const onPick = jest.fn();
    await render(wrap(<ProjectTree projects={tree} value={null} onPick={onPick} />));
    await fireEvent.changeText(screen.getByTestId('project-search'), 'tesi par');
    expect(screen.getByTestId('project-pick-c')).toBeTruthy();
    expect(screen.queryByTestId('project-pick-b')).toBeNull();
    await fireEvent(screen.getByTestId('project-search'), 'submitEditing');
    expect(onPick).toHaveBeenCalledWith('c');
    await fireEvent.changeText(screen.getByTestId('project-search'), 'zzz');
    expect(screen.getByText('No project found')).toBeTruthy();
  });

  test('what was searched becomes the name of a new project, inside the one chosen', async () => {
    const onCreate = jest.fn(() => 'new1');
    const onPick = jest.fn();
    await render(
      wrap(<ProjectTree projects={tree} value="a" onPick={onPick} onCreate={onCreate} />),
    );
    await fireEvent.changeText(screen.getByTestId('project-search'), 'Zumba');
    expect(screen.getByTestId('project-new')).toHaveTextContent('Create "Zumba"');
    await fireEvent.press(screen.getByTestId('project-new'));
    expect(screen.getByTestId('project-new-parent')).toHaveTextContent('Tesi');
    await fireEvent.press(screen.getByTestId('project-new-save'));
    expect(onCreate).toHaveBeenCalledWith('Zumba', 'a');
    expect(onPick).toHaveBeenCalledWith('new1');
  });

  test('the father of a new project can be changed', async () => {
    const onCreate = jest.fn(() => 'new2');
    await render(
      wrap(<ProjectTree projects={tree} value={null} onPick={jest.fn()} onCreate={onCreate} />),
    );
    await fireEvent.press(screen.getByTestId('project-new'));
    expect(screen.getByTestId('project-new-save').props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId('project-new-name'), '  Nuovo  ');
    await fireEvent.press(screen.getByTestId('project-new-parent'));
    await fireEvent.press(screen.getByTestId('project-parent-e'));
    await fireEvent.press(screen.getByTestId('project-new-save'));
    expect(onCreate).toHaveBeenCalledWith('Nuovo', 'e');
  });

  test('circles: one level under the other; «Done» takes the one we stand on; the choice is remembered', async () => {
    const onPick = jest.fn();
    const onClose = jest.fn();
    const el = wrap(
      <ProjectTree projects={tree} value={null} title="Link" onPick={onPick} onClose={onClose} />,
    );
    const first = await render(el);
    await fireEvent.press(screen.getByTestId('project-view-circles'));
    expect(screen.queryByTestId('project-pick-a')).toBeNull();
    await fireEvent.press(screen.getByTestId('project-circle-a'));
    expect(screen.getByTestId('project-level-a')).toHaveTextContent(/^Inside Tesi/);
    // «Capitolo 1, Capitolo 2»: in the circle the number says more
    expect(screen.getByTestId('project-circle-d')).toHaveTextContent('2Capitolo 2');
    await fireEvent.press(screen.getByTestId('project-circle-b'));
    expect(screen.getByTestId('project-steps')).toHaveTextContent('TesiCapitolo 1');
    expect(onPick).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('project-sheet-close'));
    expect(onPick).toHaveBeenLastCalledWith('b');
    expect(onClose).not.toHaveBeenCalled();
    await first.unmount();

    await render(el);
    await fireEvent.press(screen.getByTestId('project-circle-a'));
    await fireEvent.press(screen.getByTestId('project-circle-b'));
    // the last level: a tap is enough
    await fireEvent.press(screen.getByTestId('project-circle-c'));
    expect(onPick).toHaveBeenLastCalledWith('c');
  });
});
