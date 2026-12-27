import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import type { LocalPrefs } from '@/core/settings/localPrefs';
import { MediaQueue } from '@/core/media/mediaQueue';
import { pickImage } from '@/core/media/pickImage';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { stringifyDoc } from '@/features/flashcards/doc';
import { GameRepo } from '@/features/flashcards/game';
import { knowledgeOf } from '@/features/flashcards/knowledge';
import { KnowledgeSheet } from '@/features/flashcards/KnowledgeSheets';
import { LEVELS, type Level } from '@/features/flashcards/levels';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { StatsRepo } from '@/features/flashcards/stats';
import { StudyRepo } from '@/features/flashcards/study';
import { LanguagesRepo } from '@/features/languages/repo';
import { ProjectsRepo } from '@/features/projects/repo';

import CardScreen from '../fc-card';
import DeckScreen from '../fc-deck';
import FlashcardsScreen from '../flashcards';

jest.mock('@/core/media/phoneFiles', () => ({
  keepFile: jest.fn((uri: string) => `file:///docs/media_queue/${uri.split('/').pop()}`),
  phoneFiles: { delete: jest.fn() },
}));
jest.mock('@/core/media/pickImage', () => ({ pickImage: jest.fn() }));
const mockExportPdf = jest.fn(async (_html: string, _name: string) => undefined);
let mockCanPdf = true;
const mockSharePdf = jest.fn(async (_uri: string) => undefined);
const mockExportText = jest.fn((_text: string, _name: string) => undefined);
const mockShareText = jest.fn(async (_uri: string) => undefined);
jest.mock('@/features/flashcards/exportDeckPdf', () => ({
  canMakePdf: () => mockCanPdf,
  makeDeckPdf: async (html: string, name: string) => {
    await mockExportPdf(html, name);
    return 'file:///cache/Chem.pdf';
  },
  shareDeckPdf: (uri: string) => mockSharePdf(uri),
  makeDeckText: (text: string, name: string) => {
    mockExportText(text, name);
    return 'file:///cache/Chem.txt';
  },
  shareDeckText: (uri: string) => mockShareText(uri),
}));
const mockTrigger = jest.fn();

let mockServices: unknown;
let mockVersion = 0;
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockPrefs: Partial<LocalPrefs> = {};
const mockAiExample = jest.fn();
let mockAccount: { fcAiExample: jest.Mock } | null = null;
const mockUpdatePrefs = jest.fn((patch: Partial<LocalPrefs>) => {
  mockPrefs = { ...mockPrefs, ...patch };
  mockVersion += 1;
});
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    account: mockAccount,
    version: mockVersion,
    changed: mockChanged,
    localPrefs: {
      ...jest.requireActual('@/core/settings/localPrefs').DEFAULT_LOCAL_PREFS,
      ...mockPrefs,
    },
    updateLocalPrefs: mockUpdatePrefs,
  }),
}));

function setup() {
  mockVersion = 0;
  mockPrefs = {};
  mockAccount = { fcAiExample: mockAiExample };
  mockAiExample.mockReset();
  mockParams = {};
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  const db = memoryDb();
  migrate(db);
  const flashcards = new FlashcardsRepo(db);
  const study = new StudyRepo(db, 7);
  const projects = new ProjectsRepo(db);
  mockServices = {
    db,
    flashcards,
    study,
    projects,
    languages: new LanguagesRepo(db, 7, projects),
    games: new GameRepo(db, study),
    fcStats: new StatsRepo(db),
    media: new MediaQueue(
      db,
      { put: async () => ({ name: 'x.jpg' }), remove: async () => undefined },
      { delete: () => undefined },
    ),
    scheduler: { trigger: mockTrigger },
  };
  return {
    db,
    flashcards,
    study,
    projects,
    languages: (mockServices as { languages: LanguagesRepo }).languages,
  };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

describe('categories list', () => {
  test('a deck row shows «never played» until a game exists; Play opens the setup', async () => {
    const { flashcards } = setup();
    const d = flashcards.createDeck({ name: 'Physics' })!;
    flashcards.addCard(d, 'Q', 'A');
    await render(wrap(<FlashcardsScreen />));
    expect(screen.getByTestId(`fc-stats-${d}`)).toBeTruthy();
    expect(screen.getByText('Never played')).toBeTruthy();
    // come sul sito, il tasto in alto a destra porta allo storico (da lì si gioca)
    await fireEvent.press(screen.getByTestId('fc-play'));
    expect(mockPush).toHaveBeenCalledWith('/fc-history');
  });

  test('the eye shows how well each category is known, and is remembered', async () => {
    const { flashcards } = setup();
    const d = flashcards.createDeck({ name: 'Physics' })!;
    flashcards.addCard(d, 'Q', 'A');
    flashcards.addCard(d, 'Q2', 'A2');
    const view = await render(wrap(<FlashcardsScreen />));
    expect(screen.queryByTestId(`fc-score-${d}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fc-kv'));
    expect(mockUpdatePrefs).toHaveBeenCalledWith({ fcKnowledge: { study: true, vocab: false } });
    await view.rerender(wrap(<FlashcardsScreen />));
    // never played: no score yet, the cards are all new
    expect(screen.getByTestId(`fc-score-${d}`)).toHaveTextContent(/—/);
    expect(screen.getByTestId(`fc-kv-${d}-line`)).toHaveTextContent('Never played');
    expect(screen.getByTestId(`fc-score-${d}-count`)).toHaveTextContent('2 cards');
    expect(screen.getByText('New 100%')).toBeTruthy();
    expect(screen.queryByTestId(`fc-stats-${d}`)).toBeNull();
    // the bar opens the cards per level, the score its explanation; the deck itself does not open
    mockPush.mockClear();
    await fireEvent.press(screen.getByTestId(`fc-kv-${d}-bar`));
    expect(screen.getByTestId('fc-kv-level-nuova')).toHaveTextContent('New2');
    expect(screen.getByTestId('fc-kv-level-difficile')).toHaveTextContent('Hard0');
    await fireEvent.press(screen.getByTestId(`fc-score-${d}-open`));
    expect(screen.getByTestId('fc-kv-headline')).toHaveTextContent(
      "You haven't answered any of these cards yet",
    );
    expect(screen.queryByTestId('fc-kv-worth')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('the score explained: what the levels are worth, what the late reviews took away', async () => {
    const levels = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;
    const k = knowledgeOf(
      {
        levels: { ...levels, facile: 2 },
        total: 2,
        points: 37.5,
        worth: 150,
        late: 2,
        answers: 6,
        games: 8,
        last: '2026-10-21',
        lastScore: 100,
      },
      '2026-12-24',
    );
    await render(wrap(<KnowledgeSheet kind="score" name="Clothes" k={k} onClose={() => {}} />));
    expect(screen.getByTestId('fc-kv-headline')).toHaveTextContent(
      "You know these cards, but it's time to review",
    );
    expect(screen.getByTestId('fc-kv-worth')).toHaveTextContent(/75$/);
    expect(screen.getByTestId('fc-kv-lost')).toHaveTextContent(/−56$/);
    expect(screen.getByTestId('fc-kv-total')).toHaveTextContent(/19$/);
    expect(screen.getByTestId('fc-kv-stat-late')).toHaveTextContent(/^2 of 2/);
    expect(screen.getByTestId('fc-kv-stat-days')).toHaveTextContent(/^64 days/);
  });

  test('empty message, then adds a subject; a sub-category opens its branch', async () => {
    const { flashcards } = setup();
    const view = await render(wrap(<FlashcardsScreen />));
    expect(screen.getByText(/Create your first subject/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('fc-new'), 'Physics');
    await fireEvent.press(screen.getByTestId('fc-new-add'));
    expect(flashcards.decks().map((d) => d.name)).toEqual(['Physics']);
    await view.rerender(wrap(<FlashcardsScreen />));
    expect(screen.getByText('Physics')).toBeTruthy();
    const id = flashcards.decks()[0]!.uuid;
    await fireEvent.press(screen.getByTestId(`fc-add-${id}`));
    await fireEvent.changeText(screen.getByTestId('fc-sub-input'), 'Optics');
    await fireEvent(screen.getByTestId('fc-sub-input'), 'submitEditing');
    await view.rerender(wrap(<FlashcardsScreen />));
    expect(screen.getByText('Optics')).toBeTruthy();
  });

  test('a new main deck asks for its project at once; a sub-deck does not', async () => {
    const { flashcards, projects } = setup();
    const polimi = projects.create({ name: 'Polimi' })!;
    const view = await render(wrap(<FlashcardsScreen />));
    await fireEvent.changeText(screen.getByTestId('fc-new'), 'Physics');
    await fireEvent.press(screen.getByTestId('fc-new-add'));
    expect(screen.getByTestId('deck-project-note')).toHaveTextContent(/Physics/);
    await fireEvent.press(screen.getAllByTestId(`project-pick-${polimi}`)[0]!);
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
    const deck = flashcards.decks()[0]!.uuid;
    expect(projects.get(flashcards.linkedProject(deck)!)).toMatchObject({
      name: 'Flashcards',
      parent_uuid: polimi,
    });
    await view.rerender(wrap(<FlashcardsScreen />));
    await fireEvent.press(screen.getByTestId(`fc-add-${deck}`));
    await fireEvent.changeText(screen.getByTestId('fc-sub-input'), 'Optics');
    await fireEvent(screen.getByTestId('fc-sub-input'), 'submitEditing');
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
  });

  test('toggle hides children; archive tab shows archived branch; search finds with path', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'Maths' })!;
    flashcards.createDeck({ name: 'Algebra', parent: a });
    const old = flashcards.createDeck({ name: 'Old' })!;
    flashcards.setArchived(old, true);
    const view = await render(wrap(<FlashcardsScreen />));
    // come sul sito: i rami partono chiusi
    expect(screen.queryByText('Algebra')).toBeNull();
    expect(screen.queryByText('Old')).toBeNull();
    await fireEvent.press(screen.getByTestId(`fc-toggle-${a}`));
    expect(screen.getByText('Algebra')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fc-collapse'));
    expect(screen.queryByText('Algebra')).toBeNull();
    await fireEvent.press(screen.getByTestId('fc-collapse'));
    expect(screen.getByText('Algebra')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fc-toggle-${a}`));
    expect(screen.queryByText('Algebra')).toBeNull();
    await fireEvent.press(screen.getByTestId('fc-scope-archived'));
    expect(screen.getByText('Old')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fc-scope-active'));
    await fireEvent.changeText(screen.getByTestId('fc-search'), 'algebr');
    await view.rerender(wrap(<FlashcardsScreen />));
    expect(screen.getByText('Maths')).toBeTruthy(); // il percorso
    await fireEvent.press(
      screen.getByTestId(`fc-row-${flashcards.decks().find((d) => d.name === 'Algebra')!.uuid}`),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-deck',
      params: { id: flashcards.decks().find((d) => d.name === 'Algebra')!.uuid },
    });
  });
});

describe('favourites', () => {
  test('the Favourites category: on top of the list when there are some, opens every starred card', async () => {
    const { flashcards, study } = setup();
    const a = flashcards.createDeck({ name: 'Chem' })!;
    const b = flashcards.createDeck({ name: 'Bio' })!;
    const c1 = flashcards.addCard(a, 'Acid?', 'pH < 7')!;
    flashcards.addCard(a, 'Base?', 'pH > 7');
    const c3 = flashcards.addCard(b, 'Cell?', 'Unit of life')!;
    await render(wrap(<FlashcardsScreen />));
    expect(screen.queryByTestId('fc-favorites')).toBeNull();
    study.setFavorite(c1, false, true);
    study.setFavorite(c3, false, true);
    mockVersion += 1;
    await screen.rerender(wrap(<FlashcardsScreen />));
    expect(screen.getByTestId('fc-favorites-count')).toHaveTextContent('2');
    await fireEvent.press(screen.getByTestId('fc-favorites'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-deck', params: { id: 'fav:' } });

    mockParams = { id: 'fav:' };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId('fcd-crumb-current')).toHaveTextContent('Favorites');
    expect(screen.getByTestId(`fcd-card-${c1}`)).toBeTruthy();
    expect(screen.getByTestId(`fcd-card-${c3}`)).toBeTruthy();
    expect(screen.getAllByTestId(/^fcd-card-/)).toHaveLength(2);
    // nothing to add, rename or note here
    expect(screen.queryByTestId('fcd-add-card')).toBeNull();
    expect(screen.queryByTestId('fcd-crumb-edit')).toBeNull();
    expect(screen.queryByTestId('fcd-sub-new')).toBeNull();
    expect(screen.queryByTestId('fcd-note-add')).toBeNull();
    // Play: every category, only the favourites
    await fireEvent.press(screen.getByTestId('fcd-play'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/fc-setup', params: { status: 'fav' } });
  });

  test('the deck filter has the favourites', async () => {
    const { flashcards, study } = setup();
    const a = flashcards.createDeck({ name: 'Chem' })!;
    const c1 = flashcards.addCard(a, 'Acid?', 'pH < 7')!;
    const c2 = flashcards.addCard(a, 'Base?', 'pH > 7')!;
    study.setFavorite(c2, false, true);
    mockParams = { id: a };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-status'));
    await fireEvent.press(screen.getByTestId('fcd-status-fav'));
    expect(mockUpdatePrefs).toHaveBeenLastCalledWith({ fcViewStatus: 'fav' });
    await screen.rerender(wrap(<DeckScreen />));
    expect(screen.queryByTestId(`fcd-card-${c1}`)).toBeNull();
    expect(screen.getByTestId(`fcd-card-${c2}`)).toBeTruthy();
    mockUpdatePrefs({ fcViewStatus: 'all' });
  });
});

describe('grid view', () => {
  test('the toggle shows folder squares; a square with kids goes down, the arrow opens it', async () => {
    const { flashcards } = setup();
    const maths = flashcards.createDeck({ name: 'Maths' })!;
    const algebra = flashcards.createDeck({ name: 'Algebra', parent: maths })!;
    const view = await render(wrap(<FlashcardsScreen />));
    await fireEvent.press(screen.getByTestId('fc-view'));
    expect(mockUpdatePrefs).toHaveBeenCalledWith({ fcTreeView: 'grid' });
    await view.rerender(wrap(<FlashcardsScreen />));
    expect(screen.getByTestId(`fc-gcard-${maths}`)).toBeTruthy();
    expect(screen.queryByTestId(`fc-gcard-${algebra}`)).toBeNull();
    // the arrow opens the category itself
    await fireEvent.press(screen.getByTestId(`fc-gopen-${maths}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-deck', params: { id: maths } });
    // the square goes one level down; the crumb brings us back
    await fireEvent.press(screen.getByTestId(`fc-gcard-${maths}`));
    expect(screen.getByTestId(`fc-gcard-${algebra}`)).toBeTruthy();
    expect(screen.queryByTestId(`fc-gcard-${maths}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fc-crumb--1'));
    expect(screen.getByTestId(`fc-gcard-${maths}`)).toBeTruthy();
    // a folder with nothing inside opens straight away
    await fireEvent.press(screen.getByTestId(`fc-gcard-${maths}`));
    await fireEvent.press(screen.getByTestId(`fc-gcard-${algebra}`));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/fc-deck', params: { id: algebra } });
  });

  test('a new category made inside a folder goes under that folder', async () => {
    const { flashcards } = setup();
    mockPrefs = { fcTreeView: 'grid' };
    const maths = flashcards.createDeck({ name: 'Maths' })!;
    flashcards.createDeck({ name: 'Algebra', parent: maths });
    await render(wrap(<FlashcardsScreen />));
    await fireEvent.press(screen.getByTestId(`fc-gcard-${maths}`));
    await fireEvent.changeText(screen.getByTestId('fc-new'), 'Geometry');
    await fireEvent.press(screen.getByTestId('fc-new-add'));
    expect(flashcards.decks().find((d) => d.name === 'Geometry')!.parent_uuid).toBe(maths);
  });
});

describe('selecting several decks', () => {
  const pick = async (...ids: string[]) => {
    await fireEvent.press(screen.getByTestId('fc-select'));
    for (const id of ids) await fireEvent.press(screen.getByTestId(`fc-row-${id}`));
  };

  test('moves the picked decks under another one, and not into themselves', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    const c = flashcards.createDeck({ name: 'C' })!;
    await render(wrap(<FlashcardsScreen />));
    await pick(a, b);
    expect(screen.getByTestId('fc-sel-count')).toHaveTextContent('2 selected');
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('fc-sel-move'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${c}`));
    expect(flashcards.deck(a)!.parent_uuid).toBe(c);
    expect(flashcards.deck(b)!.parent_uuid).toBe(c);
    expect(screen.queryByTestId('fc-sel-count')).toBeNull();
  });

  test('colours the picked decks, or puts them back to automatic', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    await render(wrap(<FlashcardsScreen />));
    await pick(a, b);
    await fireEvent.press(screen.getByTestId('fc-sel-color'));
    await fireEvent.press(screen.getByTestId('fc-sel-color-FF3B30'));
    expect(flashcards.deck(a)).toMatchObject({ color: '#FF3B30', color_edited: 1 });
    expect(flashcards.deck(b)).toMatchObject({ color: '#FF3B30', color_edited: 1 });
    await pick(a);
    await fireEvent.press(screen.getByTestId('fc-sel-color'));
    await fireEvent.press(screen.getByTestId('fc-sel-color-auto'));
    expect(flashcards.deck(a)!.color_edited).toBeFalsy();
    expect(flashcards.deck(b)!.color_edited).toBeTruthy();
  });

  test('archives the picked decks', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    await render(wrap(<FlashcardsScreen />));
    await pick(a);
    await fireEvent.press(screen.getByTestId('fc-sel-archive'));
    expect(flashcards.deck(a)!.archived).toBeTruthy();
    expect(flashcards.deck(b)!.archived).toBeFalsy();
  });

  test('deletes only the empty ones, and a father goes with its empty children', async () => {
    const { flashcards } = setup();
    const father = flashcards.createDeck({ name: 'Father' })!;
    const kid = flashcards.createDeck({ name: 'Kid', parent: father })!;
    const full = flashcards.createDeck({ name: 'Full' })!;
    flashcards.addCard(full, 'q', 'a');
    await render(wrap(<FlashcardsScreen />));
    await fireEvent.press(screen.getByTestId(`fc-toggle-${father}`));
    await pick(father, kid, full);
    await fireEvent.press(screen.getByTestId('fc-sel-delete'));
    await fireEvent.press(screen.getByTestId('fc-sel-delete-confirm'));
    expect(flashcards.deck(father)).toBeNull();
    expect(flashcards.deck(kid)).toBeNull();
    expect(flashcards.deck(full)).not.toBeNull();
    expect(screen.getByTestId('fc-sel-note')).toHaveTextContent(/Only the empty ones/);
  });
});

describe('card text search', () => {
  test('the Card text chip searches inside the cards and opens one', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(deck, 'Oxygen symbol', 'O')!;
    flashcards.addCard(deck, 'Helium symbol', 'He');
    const s = flashcards.addSubcard(a, 'Oxygen number', '8')!;
    await render(wrap(<FlashcardsScreen />));
    await fireEvent.changeText(screen.getByTestId('fc-search'), 'oxyg');
    expect(screen.queryByTestId(`fc-hit-${a}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fc-search-cards'));
    expect(screen.getByTestId('fc-hits-count')).toHaveTextContent('2 cards found');
    await fireEvent.press(screen.getByTestId(`fc-hit-${s}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { sub: s } });
    await fireEvent.press(screen.getByTestId(`fc-hit-${a}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { id: a } });
  });
});

describe('category page', () => {
  test('cards show their level and the learnt filter hides the others', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'QA', 'AA')!;
    const b = flashcards.addCard(id, 'QB', 'AB')!;
    study.setLearnt(a, false, true);
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-level-${a}`)).toBeTruthy();
    expect(screen.getByTestId(`fcd-learnt-${a}`)).toBeTruthy();
    expect(screen.queryByTestId(`fcd-learnt-${b}`)).toBeNull();
    // il filtro sta nelle impostazioni della vista, come sul sito
    expect(screen.queryByTestId('fcd-filter-1')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-status'));
    await fireEvent.press(screen.getByTestId('fcd-status-1'));
    await view.rerender(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-card-${a}`)).toBeTruthy();
    expect(screen.queryByTestId(`fcd-card-${b}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-status'));
    await fireEvent.press(screen.getByTestId('fcd-status-0'));
    await view.rerender(wrap(<DeckScreen />));
    expect(screen.queryByTestId(`fcd-card-${a}`)).toBeNull();
    expect(screen.getByTestId(`fcd-card-${b}`)).toBeTruthy();
  });

  test('the cards are drawn formatted (bold, lists), with their image, and «full cards» removes the height cap', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const q = stringifyDoc({
      v: 2,
      blocks: [
        { t: 'p', runs: [{ s: 'Water ', m: { b: true } }, { s: 'is wet' }] },
        { t: 'li', lvl: 1, runs: [{ s: 'H2O' }] },
      ],
    });
    const a = flashcards.addCard(id, q, 'plain answer')!;
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    // niente testo JSON grezzo: il grassetto è un pezzo di testo in grassetto, l'elenco ha il suo pallino
    expect(screen.queryByText(/"blocks"/)).toBeNull();
    const bold = screen.getByText('Water ');
    expect(bold).toHaveStyle({ fontWeight: '700' });
    expect(screen.getByText('•')).toBeTruthy();
    expect(screen.getByText('plain answer')).toBeTruthy();
    expect(screen.getByTestId(`fcd-q-${a}-scroll`)).toBeTruthy();
    mockPrefs = { fcFullCards: true };
    mockVersion += 1;
    await view.rerender(wrap(<DeckScreen />));
    expect(screen.queryByTestId(`fcd-q-${a}-scroll`)).toBeNull();
    expect(screen.getByText('Water ')).toBeTruthy();
  });

  test('the view settings sheet: filter incl. duplicates, full cards, full examples, Big Edit', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const other = flashcards.createDeck({ name: 'Bio' })!;
    const a = flashcards.addCard(id, 'Same question', 'A1')!;
    const b = flashcards.addCard(id, 'Unique', 'A2')!;
    flashcards.addCard(other, ' same QUESTION ', 'A3');
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    expect(screen.queryByTestId('fcd-settings-dot')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    expect(screen.getByText('View settings')).toBeTruthy();
    expect(screen.getByText('Which cards')).toBeTruthy();
    expect(screen.getByText('How to show them')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcd-status'));
    await fireEvent.press(screen.getByTestId('fcd-status-dup'));
    await view.rerender(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-card-${a}`)).toBeTruthy();
    expect(screen.queryByTestId(`fcd-card-${b}`)).toBeNull();
    expect(screen.getByTestId('fcd-settings-dot')).toBeTruthy();
    await fireEvent(screen.getByTestId('fcd-full-cards'), 'valueChange', true);
    await fireEvent(screen.getByTestId('fcd-full-examples'), 'valueChange', true);
    expect(mockPrefs).toMatchObject({
      fcViewStatus: 'dup',
      fcFullCards: true,
      fcFullExamples: true,
    });
    await fireEvent.press(screen.getByTestId('fcd-bigedit'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-insert',
      params: { deck: id, mode: 'edit' },
    });
  });

  test('child cards sit under their father, marked as sub-cards, with their own star and learnt tick', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const father = flashcards.addCard(id, 'Father q', 'Father a')!;
    const kid = flashcards.addSubcard(father, 'Kid q', 'Kid a')!;
    flashcards.addCard(id, 'Other q', 'Other a');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    const group = screen.getByTestId(`fcd-children-${father}`);
    expect(group).toBeTruthy();
    expect(screen.getByTestId(`fcd-child-tag-${kid}`)).toHaveTextContent(/Sub-card/);
    expect(screen.getByTestId(`fcd-card-${kid}`)).toBeTruthy();
    expect(screen.queryByTestId(`fcd-children-${kid}`)).toBeNull();
    // il figlio ha la sua stella e la sua casella: toccarle non tocca il padre
    await fireEvent.press(screen.getByTestId(`fcd-fav-${kid}`));
    expect(study.isFavorite(kid)).toBe(true);
    expect(study.isFavorite(father)).toBe(false);
    await fireEvent.press(screen.getByTestId(`fcd-learn-toggle-${kid}`));
    expect(study.isLearnt(kid)).toBe(true);
    expect(study.isLearnt(father)).toBe(false);
    // un tocco sul figlio apre la sua pagina (sub), non quella del padre
    await fireEvent.press(screen.getByTestId(`fcd-card-${kid}`));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/fc-card', params: { sub: kid } });
  });

  test('examples show under the answer as a carousel with dots, for cards and for child cards', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(id, 'Q', 'A')!;
    const kid = flashcards.addSubcard(c, 'Kid q', 'Kid a')!;
    flashcards.addCard(id, 'No examples', 'x');
    study.addExample(c, false, 'First example');
    study.addExample(c, false, 'Second example');
    study.addExample(kid, true, 'Kid example');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-ex-${c}`)).toHaveTextContent(/Examples \(2\)/);
    expect(screen.getByTestId(`fcd-ex-${c}`)).toHaveTextContent(/First example/);
    expect(screen.getByTestId(`fcd-ex-${c}-dot-1`)).toBeTruthy();
    // un solo esempio: niente pallini
    expect(screen.getByTestId(`fcd-ex-${kid}`)).toHaveTextContent(/Examples \(1\)/);
    expect(screen.queryByTestId(`fcd-ex-${kid}-dots`)).toBeNull();
    expect(screen.getAllByText(/Examples \(/)).toHaveLength(2);
  });

  test('a father card with an empty answer shows as a group title', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const t = flashcards.addCard(id, 'Chapter one', '')!;
    flashcards.addSubcard(t, 'child q', 'child a');
    const n = flashcards.addCard(id, 'Normal q', 'normal a')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-title-${t}`)).toHaveTextContent(/1 sub-cards/);
    expect(screen.queryByTestId(`fcd-level-${t}`)).toBeNull();
    expect(screen.queryByTestId(`fcd-title-${n}`)).toBeNull();
    expect(screen.getByTestId(`fcd-level-${n}`)).toBeTruthy();
    // il visore non mostra i titoli, ma sì le loro sotto-carte (come il sito)
    await fireEvent.press(screen.getByTestId('fcd-view'));
    expect(screen.getByTestId('fcd-viewer-count')).toHaveTextContent('1 / 2');
    expect(screen.getByTestId('fcd-viewer-question')).toHaveTextContent('child q');
    await fireEvent.press(screen.getByTestId('fcd-viewer-next'));
    expect(screen.getByTestId('fcd-viewer-question')).toHaveTextContent('Normal q');
  });

  test('the viewer: sub-cards follow their parent, long text scrolls, the pencil edits, play opens the game', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const long = Array.from({ length: 80 }, (_, i) => `line ${i}`).join('\n');
    const a = flashcards.addCard(id, long, 'short answer')!;
    const s = flashcards.addSubcard(a, 'sub q', 'sub a')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-view'));
    expect(screen.getByTestId('fcd-viewer-count')).toHaveTextContent('1 / 2');
    // il testo lungo sta in una zona che scorre, non in una che si taglia
    const scroll = screen.getByTestId('fcd-viewer-question-scroll');
    expect(scroll.props.showsVerticalScrollIndicator).toBe(true);
    expect(StyleSheet.flatten(scroll.props.style).flex).toBe(1);
    // la barra di avanzamento segue la posizione
    expect(StyleSheet.flatten(screen.getByTestId('fcd-viewer-bar-fill').props.style).width).toBe(
      '50%',
    );
    await fireEvent.press(screen.getByTestId('fcd-viewer-prev')); // già alla prima: non fa nulla
    expect(screen.getByTestId('fcd-viewer-count')).toHaveTextContent('1 / 2');
    // toccando il testo la carta si gira (il tocco sta DENTRO la zona che scorre, così lo scorrimento non viene rubato)
    await fireEvent.press(screen.getByTestId('fcd-viewer-card'));
    expect(screen.getByTestId('fcd-viewer-answer')).toHaveTextContent('short answer');
    const back = screen.getByTestId('fcd-viewer-answer-scroll');
    expect(back.props.showsVerticalScrollIndicator).toBe(true);
    expect(screen.getByTestId('fcd-viewer-answer-tap')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcd-viewer-next'));
    expect(screen.getByTestId('fcd-viewer-count')).toHaveTextContent('2 / 2');
    expect(screen.getByTestId('fcd-viewer-question')).toHaveTextContent('sub q');
    expect(StyleSheet.flatten(screen.getByTestId('fcd-viewer-bar-fill').props.style).width).toBe(
      '100%',
    );
    await fireEvent.press(screen.getByTestId('fcd-viewer-edit'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { sub: s } });
    expect(screen.queryByTestId('fcd-viewer')).toBeNull();

    await fireEvent.press(screen.getByTestId('fcd-view'));
    await fireEvent.press(screen.getByTestId('fcd-viewer-edit'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { id: a } });
    await fireEvent.press(screen.getByTestId('fcd-view'));
    await fireEvent.press(screen.getByTestId('fcd-viewer-play'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-setup', params: { preselect: id } });
    expect(screen.queryByTestId('fcd-viewer')).toBeNull();
  });

  test('text search narrows the list and the counter follows', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'Oxygen symbol', 'O')!;
    const b = flashcards.addCard(id, 'Helium symbol', 'He')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId('fcd-shown')).toHaveTextContent(/2 cards shown/);
    await fireEvent.changeText(screen.getByTestId('fcd-search'), 'heli');
    expect(screen.queryByTestId(`fcd-card-${a}`)).toBeNull();
    expect(screen.getByTestId(`fcd-card-${b}`)).toBeTruthy();
    expect(screen.getByTestId('fcd-shown')).toHaveTextContent(/1 card shown/);
  });

  test('the search also filters the sub-categories by name and finds the cards in the sub-folders, like the website', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Verbs' })!;
    const usedTo = flashcards.createDeck({ name: 'used to', parent: id })!;
    const after = flashcards.createDeck({ name: 'After the verb', parent: id })!;
    const deeper = flashcards.createDeck({ name: 'Patterns', parent: after })!;
    flashcards.addCard(id, 'go', 'andare');
    const refused = flashcards.addCard(after, 'refused to pay', 'si è rifiutato di pagare')!;
    const accused = flashcards.addCard(deeper, 'accused him of lying', 'lo accusarono di mentire')!;
    flashcards.addCard(after, 'want', 'volere');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-kid-${after}`)).toBeTruthy();
    expect(screen.queryByTestId('fcd-deep')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('fcd-search'), 'Use');
    // only «used to» has «use» in its name, and there it is highlighted
    expect(screen.getByTestId(`fcd-kid-${usedTo}`)).toBeTruthy();
    expect(
      within(screen.getByTestId(`fcd-kid-${usedTo}`)).getByTestId('search-mark'),
    ).toHaveTextContent('use');
    expect(
      within(screen.getByTestId(`fcd-card-${refused}`)).getByTestId('search-mark'),
    ).toHaveTextContent('use');
    expect(screen.queryByTestId(`fcd-kid-${after}`)).toBeNull();
    // refUSEd and accUSEd, each under its folder with the path from here
    expect(screen.getByTestId('fcd-deep')).toHaveTextContent(/2 also in subfolders/);
    expect(screen.getByTestId(`fcd-deep-${after}`)).toHaveTextContent(/After the verb/);
    expect(screen.getByTestId(`fcd-deep-${deeper}`)).toHaveTextContent(/After the verb › Patterns/);
    expect(screen.getByTestId(`fcd-card-${refused}`)).toBeTruthy();
    expect(screen.getByTestId(`fcd-card-${accused}`)).toBeTruthy();
    // a tap on the folder's row closes it; › opens the folder
    await fireEvent.press(screen.getByTestId(`fcd-deep-toggle-${after}`));
    expect(screen.queryByTestId(`fcd-card-${refused}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`fcd-deep-open-${deeper}`));
    expect(mockPush).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ id: deeper }) }),
    );
  });

  test('the viewer button flips through the shown cards only', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.addCard(id, 'Oxygen symbol', 'O');
    flashcards.addCard(id, 'Helium symbol', 'He');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.changeText(screen.getByTestId('fcd-search'), 'heli');
    await fireEvent.press(screen.getByTestId('fcd-view'));
    expect(screen.getByTestId('fcd-viewer-count')).toHaveTextContent('1 / 1');
    expect(screen.getByTestId('fcd-viewer-question')).toHaveTextContent('Helium symbol');
    await fireEvent.press(screen.getByTestId('fcd-viewer-card'));
    expect(screen.getByTestId('fcd-viewer-answer')).toHaveTextContent('He');
    await fireEvent.press(screen.getByTestId('fcd-viewer-close'));
    expect(screen.queryByTestId('fcd-viewer')).toBeNull();
  });

  test('the sort menu lists the orders and the level menu filters; a card star is a favourite', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const first = flashcards.addCard(id, 'B card', 'x')!;
    flashcards.addCard(id, 'A card', 'y');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId('fcd-sort')).toHaveProp(
      'accessibilityLabel',
      expect.stringMatching(/Position/),
    );
    await fireEvent.press(screen.getByTestId('fcd-sort'));
    await fireEvent.press(screen.getByTestId('fcd-sort-newest'));
    expect(screen.getByTestId('fcd-sort')).toHaveProp(
      'accessibilityLabel',
      expect.stringMatching(/Newest first/),
    );
    // il livello è un menu a tendina, come sul sito
    await fireEvent.press(screen.getByTestId('fcd-level'));
    expect(screen.getByTestId('fcd-level-filter-all')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcd-level-filter-all'));
    // la stellina è sempre visibile e mette la carta fra le preferite
    expect(study.isFavorite(first)).toBe(false);
    await fireEvent.press(screen.getByTestId(`fcd-fav-${first}`));
    expect(study.isFavorite(first)).toBe(true);
  });

  test('select mode: pick cards, move them to another category, then delete one', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const other = flashcards.createDeck({ name: 'Physics' })!;
    const a = flashcards.addCard(id, 'QA', 'AA')!;
    const b = flashcards.addCard(id, 'QB', 'AB')!;
    const c = flashcards.addCard(id, 'QC', 'AC')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-select'));
    // every card on one row; Move and Delete come only with something chosen
    expect(screen.getByTestId(`fcd-row-q-${a}`)).toHaveTextContent('QA');
    expect(screen.queryByTestId('fcd-bulk-move')).toBeNull();
    await fireEvent.press(screen.getByTestId(`fcd-pick-${a}`));
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByTestId('fcd-picked')).toHaveTextContent('1');
    await fireEvent.press(screen.getByTestId('fcd-select-all'));
    expect(screen.getByTestId('fcd-picked')).toHaveTextContent('3');
    expect(screen.getByTestId('fcd-select-all')).toHaveTextContent('None');
    await fireEvent.press(screen.getByTestId('fcd-select-all'));
    expect(screen.getByTestId('fcd-picked')).toHaveTextContent('0');
    await fireEvent.press(screen.getByTestId(`fcd-pick-${a}`));
    await fireEvent.press(screen.getByTestId('fcd-bulk-move'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${other}`));
    // the category is confirmed before moving
    expect(flashcards.card(a)?.category_uuid).toBe(id);
    expect(screen.getByTestId('fcd-move-dest')).toHaveTextContent('Physics');
    await fireEvent.press(screen.getByTestId('fcd-bulk-move-confirm'));
    expect(flashcards.card(a)?.category_uuid).toBe(other);
    expect(flashcards.card(b)?.category_uuid).toBe(id);
    expect(screen.getByTestId('fcd-toast')).toHaveTextContent('Card moved to “Physics”');
    // we stay in select mode, with nothing chosen
    expect(screen.getByTestId('fcd-picked')).toHaveTextContent('0');
    await fireEvent.press(screen.getByTestId(`fcd-pick-${b}`));
    await fireEvent.press(screen.getByTestId('fcd-bulk-delete'));
    await fireEvent.press(screen.getByTestId('fcd-bulk-delete-confirm'));
    expect(flashcards.card(b)).toBeFalsy();
    expect(flashcards.card(c)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcd-select-cancel'));
    expect(screen.queryByTestId('fcd-picked')).toBeNull();
  });

  test('holding a card down starts select mode: everything collapsed, that card chosen and open', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'QA', 'AA')!;
    const b = flashcards.addCard(id, 'QB', 'AB')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent(screen.getByTestId(`fcd-card-${b}`), 'longPress', {
      nativeEvent: { pageY: 400 },
    });
    expect(screen.getByTestId('fcd-picked')).toHaveTextContent('1');
    expect(screen.getByTestId(`fcd-pick-${b}`)).toHaveProp('accessibilityState', { checked: true });
    expect(screen.getByTestId(`fcd-row-q-${a}`)).toBeTruthy();
    expect(screen.queryByTestId(`fcd-row-q-${b}`)).toBeNull();
    expect(screen.getByTestId(`fcd-q-${b}`)).toBeTruthy();
    // a tap on a row opens it, another one closes it; it never opens the card's page
    await fireEvent.press(screen.getByTestId(`fcd-card-${a}`));
    expect(screen.getByTestId(`fcd-q-${a}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fcd-card-${a}`));
    expect(screen.getByTestId(`fcd-row-q-${a}`)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    // the three lines show the whole cards again
    await fireEvent.press(screen.getByTestId('fcd-compact'));
    expect(screen.getByTestId(`fcd-q-${a}`)).toBeTruthy();
  });

  test('the arrows change the order, and are not there with another sorting', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const [a, b, c] = ['A', 'B', 'C'].map((q) => flashcards.addCard(id, q, 'x')!);
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-select'));
    await fireEvent.press(screen.getByTestId(`fcd-down-${a}`));
    expect(flashcards.cards(id).map((x) => x.question_desc)).toEqual(['B', 'A', 'C']);
    await view.rerender(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId(`fcd-up-${c}`));
    expect(flashcards.cards(id).map((x) => x.question_desc)).toEqual(['B', 'C', 'A']);
    await view.rerender(wrap(<DeckScreen />));
    // the first one has nowhere to go
    await fireEvent.press(screen.getByTestId(`fcd-up-${b}`));
    expect(flashcards.cards(id).map((x) => x.question_desc)).toEqual(['B', 'C', 'A']);
    await fireEvent.press(screen.getByTestId('fcd-sort'));
    await fireEvent.press(screen.getByTestId('fcd-sort-question'));
    expect(screen.queryByTestId(`fcd-up-${a}`)).toBeNull();
  });

  test('merge: the chosen cards go under the parent that is tapped; split gives them back', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const father = flashcards.addCard(id, 'Parent', 'PA')!;
    const a = flashcards.addCard(id, 'Child A', 'AA')!;
    const b = flashcards.addCard(id, 'Child B', 'AB')!;
    const alone = flashcards.addCard(id, 'Alone', 'x')!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-select'));
    // Merge with nothing chosen opens its mode: no Split, no Delete, and its button waits
    await fireEvent.press(screen.getByTestId('fcd-bulk-join'));
    expect(screen.getByTestId('fcd-mode')).toHaveTextContent(/will become a sub-card/);
    expect(screen.queryByTestId('fcd-bulk-unjoin')).toBeNull();
    await fireEvent.press(screen.getByTestId(`fcd-pick-${a}`));
    await fireEvent.press(screen.getByTestId(`fcd-pick-${b}`));
    expect(screen.queryByTestId('fcd-bulk-delete')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-bulk-join'));
    expect(screen.getByTestId('fcd-mode')).toHaveTextContent(/become the parent/);
    // one of the chosen cards cannot be the parent
    await fireEvent.press(screen.getByTestId(`fcd-card-${a}`));
    expect(screen.getByTestId('fcd-toast')).toHaveTextContent(/already one of those/);
    await fireEvent.press(screen.getByTestId(`fcd-card-${father}`));
    const kids = flashcards.subcards(father);
    expect(kids.map((x) => x.question_desc)).toEqual(['Child A', 'Child B']);
    expect(flashcards.card(a)).toBeNull();
    // still merging, with that parent open to show the result
    expect(screen.getByTestId(`fcd-fresh-${kids[0]!.uuid}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fcd-kids-${father}`));
    expect(screen.queryByTestId(`fcd-card-${kids[1]!.uuid}`)).toBeNull();
    // the ✕ goes back one step: to the plain selection
    await fireEvent.press(screen.getByTestId('fcd-select-cancel'));
    expect(screen.queryByTestId('fcd-mode')).toBeNull();
    // Split: only parents with their sub-cards, and only the sub-cards can be ticked
    await fireEvent.press(screen.getByTestId('fcd-bulk-unjoin'));
    expect(screen.queryByTestId(`fcd-card-${alone}`)).toBeNull();
    expect(screen.queryByTestId(`fcd-pick-${father}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`fcd-pick-${kids[0]!.uuid}`));
    await fireEvent.press(screen.getByTestId('fcd-bulk-unjoin'));
    expect(flashcards.cards(id).map((x) => x.question_desc)).toEqual([
      'Parent',
      'Child A',
      'Alone',
    ]);
    expect(flashcards.subcards(father).map((x) => x.question_desc)).toEqual(['Child B']);
  });

  test('the header counts the cards of the whole branch; the clock opens the history; the pencil moves it', async () => {
    const { flashcards } = setup();
    const father = flashcards.createDeck({ name: 'Maths' })!;
    const kid = flashcards.createDeck({ name: 'Algebra', parent: father })!;
    flashcards.addCard(father, 'q1', 'a1');
    flashcards.addCard(kid, 'q2', 'a2');
    flashcards.addCard(kid, 'q3', 'a3');
    mockParams = { id: father };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId('fcd-count')).toHaveTextContent(/^3 cards$/);
    await fireEvent.press(screen.getByTestId('fcd-history'));
    expect(mockPush).toHaveBeenCalledWith('/fc-history');
    await fireEvent.press(screen.getByTestId('fcd-crumb-edit'));
    expect(screen.getByTestId('fcd-parent-sheet')).toBeTruthy();
  });

  test('the hero shows the linked project (also from a parent) and opens it; without one it offers to link', async () => {
    const { flashcards, projects } = setup();
    const father = flashcards.createDeck({ name: 'Maths' })!;
    const kid = flashcards.createDeck({ name: 'Algebra', parent: father })!;
    const course = projects.create({ name: 'PeS' })!;
    mockParams = { id: kid };
    const view = await render(wrap(<DeckScreen />));
    // senza progetto: il chip tratteggiato apre la scelta, che collega il mazzo
    expect(screen.queryByTestId('fcd-project')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-project-link'));
    expect(screen.getByTestId('fcd-link-sheet')).toBeTruthy();
    flashcards.linkDeck(course, father);
    await view.unmount();
    await render(wrap(<DeckScreen />));
    // il figlio eredita il progetto del padre
    await fireEvent.press(screen.getByTestId('fcd-project'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/projects', params: { id: course } });
    expect(screen.getByTestId('fcd-project')).toHaveTextContent('PeS');
    expect(screen.queryByTestId('fcd-close')).toBeNull();
  });

  test('rename, colour, pin, archive and exam date are saved', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    // the website's «Edit category» sheet: nothing changes until Save
    expect(screen.getByTestId('fcd-edit-sheet')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('fcd-name'), 'Chemistry');
    await fireEvent.press(screen.getByTestId('fcd-color-FF3B30'));
    expect(screen.getByTestId('fcd-edit-sheet')).toHaveTextContent(/Custom colour/);
    expect(flashcards.deck(id)!.name).toBe('Chem');
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(screen.queryByTestId('fcd-edit-sheet')).toBeNull();
    expect(flashcards.deck(id)).toMatchObject({
      name: 'Chemistry',
      color: '#FF3B30',
      color_edited: 1,
    });

    // Cancel keeps the deck as it was
    await view.rerender(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.changeText(screen.getByTestId('fcd-name'), 'Nope');
    await fireEvent.press(screen.getByTestId('fcd-edit-cancel'));
    expect(flashcards.deck(id)!.name).toBe('Chemistry');

    // «More»: pin and archive act at once
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.press(screen.getByTestId('fcd-pin'));
    await fireEvent.press(screen.getByTestId('fcd-archive'));
    expect(flashcards.deck(id)).toMatchObject({ pinned: 1, archived: 1 });
    await fireEvent.press(screen.getByTestId('fcd-color-auto'));
    expect(screen.getByTestId('fcd-edit-sheet')).toHaveTextContent(/Automatic \(inherited/);
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(flashcards.deck(id)).toMatchObject({ color: '#A0A0A0', color_edited: 0 });

    // the exam date (optional) can be removed
    flashcards.updateDeck(id, { exam_date: '2027-01-20' });
    mockVersion += 1;
    await view.rerender(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.press(screen.getByTestId('fcd-exam-clear'));
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(flashcards.deck(id)!.exam_date).toBeNull();
  });

  test('the header edits the deck as on the website: name in place, pill → colour, icon → icon, pencil → parent', async () => {
    const { flashcards } = setup();
    const top = flashcards.createDeck({ name: 'Science' })!;
    const id = flashcards.createDeck({ name: 'Chem' })!;
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    const again = async () => {
      mockVersion += 1;
      await view.rerender(wrap(<DeckScreen />));
    };

    // the name: tap it, write, done
    await fireEvent.press(screen.getByTestId('fcd-hero-name'));
    await fireEvent.changeText(screen.getByTestId('fcd-hero-name-input'), 'Chemistry');
    await fireEvent(screen.getByTestId('fcd-hero-name-input'), 'submitEditing');
    expect(flashcards.deck(id)!.name).toBe('Chemistry');
    await again();
    expect(screen.getByTestId('fcd-hero-name')).toHaveTextContent('Chemistry');
    // an empty name changes nothing
    await fireEvent.press(screen.getByTestId('fcd-hero-name'));
    await fireEvent.changeText(screen.getByTestId('fcd-hero-name-input'), '  ');
    await fireEvent(screen.getByTestId('fcd-hero-name-input'), 'blur');
    expect(flashcards.deck(id)!.name).toBe('Chemistry');

    // the pill: the colour sheet; Cancel changes nothing, Save does
    await fireEvent.press(screen.getByTestId('fcd-hero-tap'));
    expect(screen.getByTestId('fcd-color-sheet')).toHaveTextContent(/Default colour/);
    await fireEvent.press(screen.getByTestId('fcd-color-FF3B30'));
    expect(screen.getByTestId('fcd-color-sheet')).toHaveTextContent(/Custom colour/);
    await fireEvent.press(screen.getByTestId('fcd-quick-cancel'));
    expect(flashcards.deck(id)!.color_edited).toBe(0);
    await fireEvent.press(screen.getByTestId('fcd-hero-tap'));
    await fireEvent.press(screen.getByTestId('fcd-color-FF3B30'));
    await fireEvent.press(screen.getByTestId('fcd-quick-save'));
    expect(flashcards.deck(id)).toMatchObject({ color: '#FF3B30', color_edited: 1 });
    expect(screen.queryByTestId('fcd-color-sheet')).toBeNull();

    // the icon: the icon sheet
    await again();
    await fireEvent.press(screen.getByTestId('fcd-hero-icon'));
    expect(screen.queryByTestId('fcd-color-sheet')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-icon-atomo'));
    await fireEvent.press(screen.getByTestId('fcd-quick-save'));
    expect(flashcards.deck(id)!.icon).toBe('atomo');

    // the pencil next to the path: the parent, moved at once
    await again();
    await fireEvent.press(screen.getByTestId('fcd-crumb-edit'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${top}`));
    expect(flashcards.deck(id)!.parent_uuid).toBe(top);
    expect(screen.queryByTestId('fcd-parent-sheet')).toBeNull();
  });

  test('icon picker sets and clears the icon', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.press(screen.getByTestId('fcd-icon-atomo'));
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(flashcards.deck(id)!.icon).toBe('atomo');
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.press(screen.getByTestId('fcd-icon-_auto'));
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(flashcards.deck(id)!.icon).toBeNull();
  });

  test('delete only when empty; a deck with a card shows the hint', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const card = flashcards.addCard(id, 'q', 'a')!;
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    expect(screen.getByTestId('fcd-delete-hint')).toBeTruthy();
    expect(screen.queryByTestId('fcd-delete')).toBeNull();
    flashcards.removeCard(card);
    mockVersion += 1;
    await view.rerender(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-delete'));
    await fireEvent.press(screen.getByTestId('fcd-delete-confirm'));
    expect(flashcards.decks()).toHaveLength(0);
    expect(mockBack).toHaveBeenCalled();
  });

  test('note, sub-category and learnt tick work from the page', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const card = flashcards.addCard(id, 'q', 'a')!;
    mockParams = { id };
    const view = await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-note-add'));
    await fireEvent.changeText(screen.getByTestId('fcd-note'), 'Exam on Monday');
    await fireEvent(screen.getByTestId('fcd-note'), 'blur');
    expect(flashcards.deck(id)!.notes).toBe('Exam on Monday');
    await fireEvent.press(screen.getByTestId('fcd-sub-new'));
    await fireEvent.changeText(screen.getByTestId('fcd-sub-input'), 'Organic');
    await fireEvent.press(screen.getByTestId('fcd-sub-add'));
    expect(flashcards.decks().some((d) => d.name === 'Organic' && d.parent_uuid === id)).toBe(true);
    await fireEvent.press(screen.getByTestId(`fcd-learn-toggle-${card}`));
    expect(study.isLearnt(card)).toBe(true);
    await view.rerender(wrap(<DeckScreen />));
    expect(screen.getByTestId(`fcd-learnt-${card}`)).toBeTruthy();
  });

  test('a long deck note is shortened with «Show all»; the pencil edits it', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.updateDeck(id, { notes: 'line\n'.repeat(20).trim() });
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.queryByTestId('fcd-note')).toBeNull();
    expect(screen.queryByTestId('fcd-note-more')).toBeNull();
    await fireEvent(screen.getByTestId('fcd-note-text'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 420 } },
    });
    // cut to 120 pt, the text measures short: it must stay shortened (it used to flip back and forth)
    await fireEvent(screen.getByTestId('fcd-note-text'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 120 } },
    });
    expect(screen.getByTestId('fcd-note-more')).toBeTruthy();
    // shortened, it scrolls inside its box
    expect(screen.getByTestId('fcd-note-scroll').props.scrollEnabled).toBe(true);
    await fireEvent.press(screen.getByTestId('fcd-note-more'));
    expect(screen.queryByTestId('fcd-note-more')).toBeNull();
    expect(screen.getByTestId('fcd-note-scroll').props.scrollEnabled).toBe(false);
    // and it closes again
    await fireEvent.press(screen.getByTestId('fcd-note-less'));
    expect(screen.getByTestId('fcd-note-more')).toBeTruthy();
    expect(screen.queryByTestId('fcd-note-less')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-note-edit'));
    await fireEvent.changeText(screen.getByTestId('fcd-note'), 'Short now');
    await fireEvent(screen.getByTestId('fcd-note'), 'blur');
    expect(flashcards.deck(id)!.notes).toBe('Short now');
    expect(screen.getByTestId('fcd-note-text')).toHaveTextContent('Short now');
  });

  test('a short deck note has no «Show all»', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.updateDeck(id, { notes: 'Exam on Monday' });
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent(screen.getByTestId('fcd-note-text'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 21 } },
    });
    expect(screen.queryByTestId('fcd-note-more')).toBeNull();
  });

  test('Export as PDF: from the settings, the cards of the choices, as they look', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'Acid?', 'pH < 7')!;
    flashcards.addCard(id, 'Base?', 'pH > 7')!;
    study.setLearnt(a, false, true);
    mockParams = { id };
    mockCanPdf = true;
    mockExportPdf.mockClear();
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-pdf'));
    expect(screen.getByTestId('fcd-pdf-sheet')).toBeTruthy();
    expect(screen.getByTestId('fcd-pdf-create')).toHaveTextContent('Create the PDF · 2 cards');
    // no deck notes: no choice about them
    expect(screen.queryByTestId('fcd-pdf-show-deckNote')).toBeNull();
    // only the learnt ones
    await fireEvent.press(screen.getByTestId('fcd-pdf-status-1'));
    expect(screen.getByTestId('fcd-pdf-create')).toHaveTextContent('Create the PDF · 1 card');
    await fireEvent(screen.getByTestId('fcd-pdf-show-answer'), 'valueChange', false);
    await fireEvent.press(screen.getByTestId('fcd-pdf-paper-white'));
    await fireEvent.press(screen.getByTestId('fcd-pdf-create'));
    expect(mockExportPdf).toHaveBeenCalledTimes(1);
    const [html, name] = mockExportPdf.mock.calls[0]!;
    expect(name).toBe('Chem');
    expect(html).toContain('Acid?');
    expect(html).not.toContain('Base?');
    expect(html).not.toContain('pH &lt; 7');
    expect(html).toContain('background: #FFFFFF');
    // the sheet closes, then the share sheet opens with the file
    expect(screen.queryByTestId('fcd-pdf-sheet')).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 500));
    });
    expect(mockSharePdf).toHaveBeenCalledWith('file:///cache/Chem.pdf');
  });

  test('a status filter is in sight: its chip, and the cards it hides from the search, with a way back to all', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'Acid?', 'pH < 7')!;
    flashcards.addCard(id, 'Acetone?', 'a solvent');
    study.setFavorite(a, false, true);
    mockParams = { id };
    mockPrefs = { fcViewStatus: 'fav' };
    await render(wrap(<DeckScreen />));
    expect(screen.getByTestId('fcd-filter-chip')).toHaveTextContent(/Favorites/);
    expect(screen.getByTestId('fcd-hidden')).toHaveTextContent(
      '1 card is hidden by the filter · All cards',
    );
    await fireEvent.changeText(screen.getByTestId('fcd-search'), 'Acetone');
    expect(screen.getByTestId('fcd-empty')).not.toHaveTextContent(/No cards in this category yet/);
    await fireEvent.press(screen.getByTestId('fcd-hidden'));
    expect(mockPrefs.fcViewStatus).toBe('all');
  });

  test('Export as text: every card with its answer, as a .txt shared after the sheet closes', async () => {
    const { flashcards, study } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const a = flashcards.addCard(id, 'Acid?', 'pH < 7')!;
    flashcards.addCard(id, 'Base?', 'pH > 7');
    study.setLearnt(a, false, true);
    mockParams = { id };
    mockCanPdf = false; // the text file does not need the PDF maker
    mockExportText.mockClear();
    mockShareText.mockClear();
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-txt'));
    expect(screen.getByTestId('fcd-pdf-sheet')).toBeTruthy();
    expect(screen.queryByTestId('fcd-pdf-paper-white')).toBeNull();
    expect(screen.queryByTestId('fcd-pdf-show-images')).toBeNull();
    expect(screen.getByTestId('fcd-pdf-create')).toHaveTextContent(
      'Create the text file · 2 cards',
    );
    await fireEvent.press(screen.getByTestId('fcd-pdf-create'));
    expect(mockExportText).toHaveBeenCalledTimes(1);
    const [text, name] = mockExportText.mock.calls[0]!;
    expect(name).toBe('Chem');
    expect(text).toContain('1. Acid?');
    expect(text).toContain('Answer: pH < 7');
    expect(text).toContain('Learned');
    expect(text).toContain('2. Base?');
    expect(screen.queryByTestId('fcd-pdf-sheet')).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 500));
    });
    expect(mockShareText).toHaveBeenCalledWith('file:///cache/Chem.txt');
    mockCanPdf = true;
  });

  test('Export as PDF: the deck notes can be left out', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.addCard(id, 'Acid?', 'pH < 7');
    flashcards.updateDeck(id, { notes: 'Exam on Monday' });
    mockParams = { id };
    mockCanPdf = true;
    mockExportPdf.mockClear();
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-pdf'));
    await fireEvent(screen.getByTestId('fcd-pdf-show-deckNote'), 'valueChange', false);
    await fireEvent.press(screen.getByTestId('fcd-pdf-create'));
    expect(mockExportPdf.mock.calls[0]![0]).toContain('Acid?');
    expect(mockExportPdf.mock.calls[0]![0]).not.toContain('Exam on Monday');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 500));
    });
  });

  test('Export as PDF: what went wrong is shown under the button', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.addCard(id, 'Acid?', 'pH < 7');
    mockParams = { id };
    mockExportPdf.mockRejectedValueOnce(new Error('WebKit said no'));
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-pdf'));
    await fireEvent.press(screen.getByTestId('fcd-pdf-create'));
    expect(screen.getByTestId('fcd-pdf-failed')).toHaveTextContent(/WebKit said no/);
  });

  test('the level filter: several levels at once', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.addCard(id, 'Acid?', 'pH < 7');
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-level'));
    await fireEvent.press(screen.getByTestId('fcd-level-filter-nuova'));
    // the menu stays open to tick more
    expect(screen.getByTestId('fcd-level-filter-nuova').props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByTestId('fcd-level-filter-all').props.accessibilityState.selected).toBe(
      false,
    );
    await fireEvent.press(screen.getByTestId('fcd-level-menu-done'));
    expect(screen.getByTestId('fcd-level-label')).toHaveTextContent('New');
  });

  test('Export as PDF on an app without the PDF maker: it says to install the new version', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    flashcards.addCard(id, 'Acid?', 'pH < 7');
    mockParams = { id };
    mockCanPdf = false;
    mockExportPdf.mockClear();
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-pdf'));
    expect(screen.getByTestId('fcd-pdf-update')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcd-pdf-create'));
    expect(mockExportPdf).not.toHaveBeenCalled();
    mockCanPdf = true;
  });

  test('move to another parent skips its own branch', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B', parent: a })!;
    const c = flashcards.createDeck({ name: 'C' })!;
    mockParams = { id: a };
    await render(wrap(<DeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.press(screen.getByTestId('fcd-parent'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${b}`)); // disabled: own child
    expect(flashcards.deck(a)!.parent_uuid).toBeNull();
    await fireEvent.press(screen.getByTestId(`deck-pick-${c}`));
    expect(screen.getByTestId('fcd-parent')).toHaveTextContent('C');
    expect(flashcards.deck(a)!.parent_uuid).toBeNull();
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(flashcards.deck(a)!.parent_uuid).toBe(c);
  });

  test('cards are listed and the add button opens a new card', async () => {
    const { flashcards } = setup();
    const id = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(
      id,
      stringifyDoc({ v: 2, blocks: [{ t: 'p', runs: [{ s: 'What is H2O?' }] }] }),
      'Water',
    )!;
    mockParams = { id };
    await render(wrap(<DeckScreen />));
    expect(screen.getByText('What is H2O?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fcd-card-${c}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { id: c } });
    await fireEvent.press(screen.getByTestId('fcd-add-card'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { deck: id } });
  });
});

describe('card page', () => {
  test('edit a card: choose a photo for the question, see it at once, then remove it', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    (pickImage as jest.Mock).mockResolvedValueOnce({
      uri: 'file:///docs/photo.jpg',
      mime: 'image/jpeg',
    });
    const view = await render(wrap(<CardScreen />));
    expect(screen.queryByTestId('fcc-q-imgfield-remove')).toBeNull();
    // una sola icona foto: il tocco mostra «libreria» e «scatta»
    expect(screen.queryByTestId('fcc-q-imgfield-library')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcc-q-imgfield'));
    expect(screen.getByTestId('fcc-q-imgfield-camera')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcc-q-imgfield-library'));
    expect(pickImage).toHaveBeenCalledWith('library');
    expect(db.all('SELECT tbl, row_uuid, slot, op, file FROM media_queue')).toEqual([
      {
        tbl: 'fc_study_cards',
        row_uuid: c,
        slot: 'question_image',
        op: 'put',
        file: 'file:///docs/photo.jpg',
      },
    ]);
    expect(mockTrigger).toHaveBeenCalled();
    await view.rerender(wrap(<CardScreen />));
    expect(screen.getByTestId('fcc-q-imgfield-local')).toBeTruthy();
    expect(screen.getByTestId('fcc-q-imgfield-waiting')).toBeTruthy();
    expect(screen.queryByTestId('fcc-a-imgfield-local')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcc-q-imgfield-remove'));
    await view.rerender(wrap(<CardScreen />));
    expect(screen.queryByTestId('fcc-q-imgfield-local')).toBeNull();
    expect(db.all<{ op: string }>('SELECT op FROM media_queue')).toEqual([{ op: 'delete' }]);
  });

  test('edit a card: record the answer audio, stop, and it waits in the upload queue', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    const view = await render(wrap(<CardScreen />));
    expect(screen.queryByTestId('fcc-a-audfield-remove')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcc-a-audfield-record'));
    await screen.findByTestId('audio-stop');
    await fireEvent.press(screen.getByTestId('audio-stop'));
    await waitFor(() => expect(db.all('SELECT * FROM media_queue')).toHaveLength(1));
    expect(db.all('SELECT tbl, row_uuid, slot, op, file, mime FROM media_queue')).toEqual([
      {
        tbl: 'fc_study_cards',
        row_uuid: c,
        slot: 'answer_audio',
        op: 'put',
        file: 'file:///docs/media_queue/rec.m4a',
        mime: 'audio/mp4',
      },
    ]);
    await view.rerender(wrap(<CardScreen />));
    expect(screen.getByTestId('fcc-a-audfield-waiting')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcc-a-audfield-remove'));
    expect(db.all<{ op: string }>('SELECT op FROM media_queue')).toEqual([{ op: 'delete' }]);
  });

  test('edit a card: no microphone permission shows a message and keeps nothing', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    const audio = jest.requireMock('expo-audio');
    audio.requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-q-audfield-record'));
    await screen.findByTestId('fcc-q-audfield-error');
    expect(db.all('SELECT * FROM media_queue')).toEqual([]);
  });

  test('edit a card: a cancelled photo choice changes nothing', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    (pickImage as jest.Mock).mockResolvedValueOnce(null);
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-a-imgfield'));
    await fireEvent.press(screen.getByTestId('fcc-a-imgfield-camera'));
    expect(pickImage).toHaveBeenCalledWith('camera');
    expect(db.all('SELECT * FROM media_queue')).toEqual([]);
  });

  test('a tap on a card opens the editor at once; the format bar sticks to the bottom while typing', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    // niente pagina di sola lettura: i campi sono già scrivibili e non c'è il tasto «modifica»
    expect(screen.queryByTestId('fcc-edit')).toBeNull();
    expect(screen.queryByTestId('bar-dock')).toBeNull();
    await fireEvent(screen.getByTestId('fcc-q-block-0'), 'focus');
    expect(screen.getByTestId('bar-dock')).toBeTruthy();
    expect(screen.getByTestId('fcc-q-bar')).toBeTruthy();
    expect(screen.queryByTestId('fcc-cancel')).toBeNull(); // niente barra Annulla/Salva in basso
    await fireEvent.press(screen.getByTestId('fcc-close'));
    expect(mockBack).toHaveBeenCalled();
  });

  test('new card: save needs some text, then the card goes in the deck', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    mockParams = { deck };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-save')); // spento: non fa niente
    expect(flashcards.cards(deck)).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'Capital of Italy?');
    await fireEvent.changeText(screen.getByTestId('fcc-a-block-0'), 'Rome');
    await fireEvent.press(screen.getByTestId('fcc-save'));
    const cards = flashcards.cards(deck);
    expect(cards).toHaveLength(1);
    expect(JSON.parse(cards[0]!.question_desc!).blocks[0].runs[0].s).toBe('Capital of Italy?');
    // si resta sulla pagina: la barra dice quando è stato salvato
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByTestId('fcc-last-saved').props.children).toBeTruthy();
    expect(screen.queryByTestId('fcc-dirty')).toBeNull();
  });

  test('autosave: a pause in typing saves the card by itself; the switch turns it off', async () => {
    jest.useFakeTimers();
    try {
      const { flashcards } = setup();
      const deck = flashcards.createDeck({ name: 'Chem' })!;
      const c = flashcards.addCard(deck, 'old q', 'old a')!;
      mockParams = { id: c };
      await render(wrap(<CardScreen />));
      await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'typed q');
      expect(screen.getByTestId('fcc-dirty')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(1200);
      });
      expect(JSON.parse(flashcards.card(c)!.question_desc!).blocks[0].runs[0].s).toBe('typed q');
      expect(screen.queryByTestId('fcc-dirty')).toBeNull();
      // spento: nessun salvataggio da solo
      await fireEvent.press(screen.getByTestId('fcc-autosave'));
      await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'not saved');
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(JSON.parse(flashcards.card(c)!.question_desc!).blocks[0].runs[0].s).toBe('typed q');
      await fireEvent.press(screen.getByTestId('fcc-save'));
      expect(JSON.parse(flashcards.card(c)!.question_desc!).blocks[0].runs[0].s).toBe('not saved');
    } finally {
      jest.useRealTimers();
    }
  });

  test('examples written on the website show formatted text, never the JSON; an image-only one shows no text', async () => {
    const { flashcards, study } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    const doc = (s: string) =>
      JSON.stringify({ v: 2, blocks: [{ t: 'p', runs: s ? [{ s }] : [] }] });
    const rich = study.addExample(c, false, doc('Formatted example'))!;
    study.addExample(c, false, doc(''));
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    expect(screen.getByText('Formatted example')).toBeTruthy();
    expect(screen.queryByText(/"blocks"/)).toBeNull();
    await fireEvent.press(screen.getByTestId(`fcc-ex-edit-${rich}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-example',
      params: { card: c, id: rich },
    });
  });

  test('delete sits in the save bar and asks once before removing the card', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-delete'));
    await fireEvent.press(screen.getByTestId('fcc-delete-cancel'));
    expect(flashcards.card(c)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcc-delete'));
    await fireEvent.press(screen.getByTestId('fcc-delete-confirm'));
    expect(flashcards.card(c)).toBeFalsy();
  });

  test('edit a card: the untouched formatted side stays as it is; editing it keeps the formatting', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const rich = stringifyDoc({ v: 2, blocks: [{ t: 'p', runs: [{ s: 'Bold', m: { b: 1 } }] }] });
    const c = flashcards.addCard(deck, 'plain question', rich)!;
    mockParams = { id: c };
    const view = await render(wrap(<CardScreen />));
    await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'new question');
    await fireEvent.press(screen.getByTestId('fcc-save'));
    await view.rerender(wrap(<CardScreen />));
    expect(JSON.parse(flashcards.card(c)!.question_desc!).blocks[0].runs[0].s).toBe('new question');
    expect(flashcards.card(c)!.answer_desc).toBe(rich); // intatta
    await fireEvent.changeText(screen.getByTestId('fcc-a-block-0'), 'Bolder');
    await fireEvent.press(screen.getByTestId('fcc-save'));
    expect(JSON.parse(flashcards.card(c)!.answer_desc!).blocks[0].runs[0]).toEqual({
      s: 'Bolder',
      m: { b: 1 },
    });
  });

  test('card images from the website show on the card page', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    db.run('UPDATE fc_study_cards SET question_image = ?, answer_image = ? WHERE uuid = ?', [
      'q1.png',
      'a1.png',
      c,
    ]);
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    expect(screen.getByTestId('fcc-q-imgfield-remote')).toBeTruthy();
    expect(screen.getByTestId('fcc-a-imgfield-remote')).toBeTruthy();
  });

  test('recorded audio shows a play button on each side that has a file', async () => {
    const { flashcards, db } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    db.run('UPDATE fc_study_cards SET question_audio = ? WHERE uuid = ?', ['q1.m4a', c]);
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    expect(screen.getByTestId('fcc-q-audfield-play')).toBeTruthy();
    expect(screen.queryByTestId('fcc-a-audfield-play')).toBeNull();
  });

  test('clearing a side saves it as empty', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    await fireEvent.changeText(screen.getByTestId('fcc-a-block-0'), '');
    await fireEvent.press(screen.getByTestId('fcc-save'));
    expect(flashcards.card(c)!.answer_desc).toBeNull();
  });

  test('«Choose existing cards»: the chosen card becomes a child card of this one', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    const one = flashcards.addCard(deck, 'acid', 'gives H+')!;
    const two = flashcards.addCard(deck, 'base', 'takes H+')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-pick-sub'));
    await fireEvent.press(screen.getByTestId(`fcc-pick-${two}`));
    // tapping again takes it away
    await fireEvent.press(screen.getByTestId(`fcc-pick-${one}`));
    await fireEvent.press(screen.getByTestId(`fcc-pick-${one}`));
    expect(screen.getByTestId('fcc-pick-ok')).toHaveTextContent('Add 1 sub-card');
    await fireEvent.press(screen.getByTestId('fcc-pick-ok'));
    expect(flashcards.subcards(c).map((s) => s.question_desc)).toEqual(['base']);
    expect(flashcards.cards(deck).map((x) => x.uuid)).toEqual([c, one]);
  });

  test('child cards: add, open, delete; the parent becomes a father', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    mockParams = { parent: c };
    const first = await render(wrap(<CardScreen />));
    await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'child q');
    await fireEvent.press(screen.getByTestId('fcc-save'));
    await first.unmount();
    expect(flashcards.subcards(c)).toHaveLength(1);
    expect(flashcards.card(c)!.is_father).toBe(1);

    const s = flashcards.subcards(c)[0]!.uuid;
    mockParams = { id: c };
    mockVersion += 1;
    const view = await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId(`fcc-sub-${s}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { sub: s } });
    await view.unmount();

    mockParams = { sub: s };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-delete'));
    await fireEvent.press(screen.getByTestId('fcc-delete-confirm'));
    expect(flashcards.subcards(c)).toHaveLength(0);
    expect(flashcards.card(c)!.is_father).toBe(0);
  });

  test('a sub-card can be split back into a card of the deck', async () => {
    const { flashcards } = setup();
    const deck = flashcards.createDeck({ name: 'Chem' })!;
    const c = flashcards.addCard(deck, 'q', 'a')!;
    const s = flashcards.addSubcard(c, 'child q', 'child a')!;
    mockParams = { sub: s };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-split'));
    expect(flashcards.subcard(s)).toBeNull();
    expect(flashcards.cards(deck).map((x) => x.question_desc)).toContain('child q');
    expect(flashcards.card(c)!.is_father).toBeFalsy();
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/fc-card',
      params: { id: expect.any(String) },
    });
  });

  test('move a card to another deck and delete it', async () => {
    const { flashcards } = setup();
    const d1 = flashcards.createDeck({ name: 'D1' })!;
    const d2 = flashcards.createDeck({ name: 'D2' })!;
    const c = flashcards.addCard(d1, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    expect(screen.queryByTestId('fcc-move-sheet')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcc-move'));
    expect(screen.getByTestId('fcc-move-sheet')).toBeTruthy(); // il selettore si apre come un foglio
    await fireEvent.press(screen.getByTestId(`deck-pick-${d2}`));
    expect(flashcards.card(c)!.category_uuid).toBe(d2);
    await fireEvent.press(screen.getByTestId('fcc-delete'));
    await fireEvent.press(screen.getByTestId('fcc-delete-confirm'));
    expect(flashcards.card(c)).toBeNull();
    expect(mockBack).toHaveBeenCalled();
  });
  test('move a card to a deck made on the spot (top level or under the current one)', async () => {
    const { flashcards } = setup();
    const d1 = flashcards.createDeck({ name: 'D1' })!;
    const c = flashcards.addCard(d1, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-move'));
    await fireEvent.press(screen.getByTestId('deck-pick-new'));
    await fireEvent.press(screen.getByTestId('deck-pick-new-save')); // senza nome
    expect(screen.getByTestId('deck-pick-new-error')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('deck-pick-new-name'), 'Fresh');
    await fireEvent.press(screen.getByTestId('deck-pick-new-parent-under'));
    await fireEvent.press(screen.getByTestId('deck-pick-new-save'));
    const moved = flashcards.card(c)!;
    const fresh = flashcards.decks().find((d) => d.name === 'Fresh')!;
    expect(moved.category_uuid).toBe(fresh.uuid);
    expect(fresh.parent_uuid).toBe(d1);
  });

  test('the deck picker search narrows a long list', async () => {
    const { flashcards } = setup();
    const ids = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta'].map((n) =>
      flashcards.createDeck({ name: n })!,
    );
    const c = flashcards.addCard(ids[0]!, 'q', 'a')!;
    mockParams = { id: c };
    await render(wrap(<CardScreen />));
    await fireEvent.press(screen.getByTestId('fcc-move'));
    await fireEvent.changeText(screen.getByTestId('deck-pick-search'), 'eps');
    expect(screen.getByTestId(`deck-pick-${ids[4]}`)).toBeTruthy();
    expect(screen.queryByTestId(`deck-pick-${ids[1]}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('deck-pick-search'), 'zzz');
    expect(screen.getByTestId('deck-pick-none')).toBeTruthy();
  });

  test('a new card has photo, audio, switches and examples from the start; they save the card first', async () => {
    const { flashcards, study } = setup();
    const d = flashcards.createDeck({ name: 'D' })!;
    mockParams = { deck: d };
    await render(wrap(<CardScreen />));
    // tutto c'è da subito, anche prima del primo salvataggio, più l'inserimento di molte carte
    expect(screen.getByTestId('fcc-q-imgfield')).toBeTruthy();
    expect(screen.getByTestId('fcc-q-audfield-record')).toBeTruthy();
    expect(screen.getByTestId('fcc-a-imgfield')).toBeTruthy();
    expect(screen.getByTestId('fcc-learnt')).toBeTruthy();
    expect(screen.getByTestId('fcc-favorite')).toBeTruthy();
    expect(screen.getByTestId('fcc-ex-add')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcc-bulk'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-insert', params: { deck: d } });

    // una carta vuota non si salva da un esempio: dice di scrivere prima
    await fireEvent.press(screen.getByTestId('fcc-ex-add'));
    expect(screen.getByTestId('fcc-need-text')).toBeTruthy();
    expect(flashcards.cards(d)).toHaveLength(0);
    expect(mockPush).not.toHaveBeenCalled();

    // con un testo, «aggiungi esempio» salva la carta e apre la pagina dell'esempio su di lei
    await fireEvent.changeText(screen.getByTestId('fcc-q-block-0'), 'What is H2O?');
    await fireEvent.press(screen.getByTestId('fcc-ex-add'));
    const [card] = flashcards.cards(d);
    expect(card!.question_desc).toContain('What is H2O?');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-example',
      params: { card: card!.uuid },
    });
    // la carta ora è nata: gli interruttori valgono su di lei
    await fireEvent(screen.getByTestId('fcc-favorite'), 'valueChange', true);
    expect(study.isFavorite(card!.uuid)).toBe(true);
  });

  test('learnt and favourite switches; an example opens its page and can be removed from the list', async () => {
    const { flashcards, study } = setup();
    const d = flashcards.createDeck({ name: 'D' })!;
    const c = flashcards.addCard(d, 'q', 'a')!;
    mockParams = { id: c };
    const view = await render(wrap(<CardScreen />));
    await fireEvent(screen.getByTestId('fcc-learnt'), 'valueChange', true);
    await fireEvent(screen.getByTestId('fcc-favorite'), 'valueChange', true);
    expect(study.isLearnt(c)).toBe(true);
    expect(study.isFavorite(c)).toBe(true);

    await fireEvent.press(screen.getByTestId('fcc-ex-add'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-example', params: { card: c } });

    study.addExample(c, false, 'A real example');
    const ex = study.examples(c)[0]!;
    await view.rerender(wrap(<CardScreen />));
    expect(screen.getByText('A real example')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fcc-ex-delete-${ex.uuid}`));
    expect(study.examples(c)).toHaveLength(0);
    await fireEvent(screen.getByTestId('fcc-learnt'), 'valueChange', false);
    expect(study.isLearnt(c)).toBe(false);
  });
});
