import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { MediaQueue } from '@/core/media/mediaQueue';
import { imageFromBytes, imageFromLink } from '@/core/media/fetchImage';
import { pickImage } from '@/core/media/pickImage';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { askPaste } from '@/features/flashcards/deckEvents';
import { LanguagesRepo } from '@/features/languages/repo';
import { ProjectsRepo } from '@/features/projects/repo';

import LangCourseScreen from '../lang-course';
import LangDeckScreen from '../lang-deck';
import LangWordScreen from '../lang-word';
import LanguagesScreen from '../(tabs)/languages';

jest.mock('@/core/media/pickImage', () => ({ pickImage: jest.fn() }));
jest.mock('@/core/media/fetchImage', () => ({
  imageFromLink: jest.fn(),
  imageFromBytes: jest.fn(),
  base64Bytes: jest.fn(() => new Uint8Array([1])),
}));
const mockAccount = { vocabAiFill: jest.fn(), vocabAiImage: jest.fn() };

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
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, dismissTo: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockPrefs: Record<string, unknown> = {};
const mockUpdatePrefs = jest.fn((patch: Record<string, unknown>) => {
  mockPrefs = { ...mockPrefs, ...patch };
  mockVersion += 1;
});
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: mockVersion,
    changed: mockChanged,
    localPrefs: {
      ...jest.requireActual('@/core/settings/localPrefs').DEFAULT_LOCAL_PREFS,
      ...mockPrefs,
    },
    updateLocalPrefs: mockUpdatePrefs,
    account: mockAccount,
  }),
}));

function setup() {
  mockVersion = 0;
  mockPrefs = {};
  mockParams = {};
  mockPush.mockClear();
  mockBack.mockClear();
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const languages = new LanguagesRepo(db, 7, projects);
  const media = new MediaQueue(
    db,
    { put: async () => ({ name: 'x.jpg' }), remove: async () => undefined },
    { delete: () => undefined },
  );
  mockServices = { db, languages, projects, media, scheduler: { trigger: jest.fn() } };
  return { db, languages, projects };
}
/** Il telefono è cambiato fuori dallo schermo: lo schermo deve rileggere. */
const bump = () => {
  mockVersion += 1;
};
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

describe('Languages hub', () => {
  test('empty: the picker is open; picking a language makes the course and opens it', async () => {
    const { languages, projects } = setup();
    await render(wrap(<LanguagesScreen />));
    expect(screen.getByText('Which language do you want to learn?')).toBeTruthy();
    // chi parla inglese non può imparare l'inglese
    expect(screen.queryByTestId('lang-pick-en-GB')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('lang-search'), 'germ');
    await fireEvent.press(screen.getByTestId('lang-pick-de'));
    const [course] = languages.courses();
    expect(course).toMatchObject({ known_lang: 'en', learn_lang: 'de' });
    expect(projects.get(course!.project_uuid!)!.name).toBe('German');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/lang-course',
      params: { id: course!.uuid },
    });
  });

  test('another known language changes the choices; a language you have is greyed out', async () => {
    const { languages } = setup();
    languages.addCourse('it', 'de', 'en');
    const view = await render(wrap(<LanguagesScreen />));
    await fireEvent.press(screen.getByTestId('lang-add'));
    await fireEvent.press(screen.getByTestId('lang-known'));
    await fireEvent.press(screen.getByTestId('lang-known-it'));
    expect(screen.queryByTestId('lang-pick-it')).toBeNull();
    expect(screen.getByTestId('lang-pick-de').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('lang-pick-de'));
    expect(languages.courses()).toHaveLength(1); // niente doppioni
    await view.rerender(wrap(<LanguagesScreen />));
    await fireEvent.press(screen.getByTestId('lang-pick-fr-FR'));
    expect(languages.courses().map((c) => c.learn_lang)).toEqual(['de', 'fr-FR']);
  });

  test('card shows the progress; accent, order and delete work', async () => {
    const { languages } = setup();
    const a = languages.addCourse('it', 'en-GB', 'en') as string;
    const b = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(a, { name: 'Food' })!;
    const w = languages.addWord(deck, { word: 'bread' })!;
    languages.addWord(deck, { word: 'milk' });
    languages.setLearnt(w, false, true);
    const view = await render(wrap(<LanguagesScreen />));
    expect(screen.getByTestId(`lang-stats-${a}`).props.children).toBe('1 of 2 words learnt');
    expect(screen.getByTestId(`lang-stats-${b}`).props.children).toBe('No words yet');
    const again = () => view.rerender(wrap(<LanguagesScreen />));

    await fireEvent.press(screen.getByTestId(`lang-options-${a}`));
    await fireEvent.press(screen.getByTestId(`lang-variant-${a}`));
    await fireEvent.press(screen.getByTestId(`lang-variant-${a}-en-US`));
    expect(languages.course(a)!.learn_lang).toBe('en-US');
    await again();

    await fireEvent.press(screen.getByTestId(`lang-down-${a}`));
    expect(languages.courses().map((c) => c.uuid)).toEqual([b, a]);
    await again();

    await fireEvent.press(screen.getByTestId(`lang-delete-${a}`));
    expect(screen.getByText(/2 words will be deleted/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`lang-delete-confirm-${a}`));
    expect(languages.course(a)).toBeNull();
    expect(languages.word(w)).toBeNull();
  });

  test('a language is linked to the project chosen, and then says which', async () => {
    const { languages, projects, db } = setup();
    const a = languages.addCourse('it', 'en-GB', 'en') as string;
    const b = languages.addCourse('it', 'de', 'en') as string;
    // un corso arrivato dal sito senza progetto
    db.run('UPDATE fc_vocab_courses SET project_uuid = NULL WHERE uuid = ?', [a]);
    const view = await render(wrap(<LanguagesScreen />));
    await fireEvent.press(screen.getByTestId(`lang-options-${a}`));
    expect(screen.getByTestId(`lang-project-${a}`)).toHaveTextContent('Link to a project');
    const mine = projects.create({ name: 'Certificate' })!;
    await fireEvent.press(screen.getByTestId(`lang-project-${a}`));
    await fireEvent.press(screen.getByTestId(`project-pick-${mine}`));
    expect(languages.course(a)!.project_uuid).toBe(mine);
    expect(screen.queryByTestId('lang-project-sheet')).toBeNull();
    await view.rerender(wrap(<LanguagesScreen />));
    expect(screen.getByTestId(`lang-project-${a}`)).toHaveTextContent('Project: Certificate');

    // another language cannot take the same project: it says which one has it
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByTestId(`lang-options-${b}`));
    await fireEvent.press(screen.getByTestId(`lang-project-${b}`));
    await fireEvent.press(screen.getByTestId(`project-pick-${mine}`));
    expect(alert).toHaveBeenCalledWith('English is already linked to this project');
    expect(languages.course(b)!.project_uuid).not.toBe(mine);
    alert.mockRestore();
  });

  test('a course opens its page', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    await render(wrap(<LanguagesScreen />));
    await fireEvent.press(screen.getByTestId(`lang-course-${c}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-course', params: { id: c } });
  });
});

describe('Course page', () => {
  test('adds decks and sub-decks, archives, searches words across decks', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    mockParams = { id: c };
    const view = await render(wrap(<LangCourseScreen />));
    const again = () => view.rerender(wrap(<LangCourseScreen />));
    await fireEvent.changeText(screen.getByTestId('lcourse-new'), 'Food');
    await fireEvent.press(screen.getByTestId('lcourse-new-add'));
    const food = languages.decks(c)[0]!;
    expect(food.name).toBe('Food');
    await again();
    await fireEvent.press(screen.getByTestId(`lcourse-add-${food.uuid}`));
    await fireEvent.changeText(screen.getByTestId('lcourse-sub-input'), 'Fruit');
    await fireEvent(screen.getByTestId('lcourse-sub-input'), 'submitEditing');
    const fruit = languages.decks(c).find((d) => d.name === 'Fruit')!;
    expect(fruit.parent_uuid).toBe(food.uuid);
    languages.addWord(fruit.uuid, { word: 'Apfel', translation: 'mela' });
    bump();
    await again();
    expect(screen.getByText('Fruit')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`lcourse-toggle-${food.uuid}`));
    await again();
    expect(screen.queryByText('Fruit')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('lcourse-search'), 'mela');
    const w = languages.courseWords(c)[0]!;
    await fireEvent.press(screen.getByTestId(`lcourse-word-${w.uuid}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: w.uuid } });
    await fireEvent.changeText(screen.getByTestId('lcourse-search'), 'zzz');
    expect(screen.getByText('No results')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('lcourse-search'), '');
    languages.setArchived(food.uuid, true);
    bump();
    await again();
    await fireEvent.press(screen.getByTestId('lcourse-scope-archived'));
    expect(screen.getByTestId(`lcourse-deck-${food.uuid}`)).toBeTruthy();
  });

  test('grid view: squares per folder, one level down, the arrow opens the deck', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    mockParams = { id: c };
    const food = languages.createDeck(c, { name: 'Food' })!;
    const fruit = languages.createDeck(c, { name: 'Fruit', parent: food })!;
    const view = await render(wrap(<LangCourseScreen />));
    // the tree starts closed, like the website
    expect(screen.queryByText('Fruit')).toBeNull();
    await fireEvent.press(screen.getByTestId('lcourse-view'));
    expect(mockUpdatePrefs).toHaveBeenCalledWith({ fcTreeView: 'grid' });
    await view.rerender(wrap(<LangCourseScreen />));
    await fireEvent.press(screen.getByTestId(`lcourse-gopen-${food}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-deck', params: { id: food } });
    await fireEvent.press(screen.getByTestId(`lcourse-gcard-${food}`));
    expect(screen.getByTestId(`lcourse-gcard-${fruit}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lcourse-crumb--1'));
    expect(screen.getByTestId(`lcourse-gcard-${food}`)).toBeTruthy();
  });

  test('a missing course shows a back button', async () => {
    setup();
    mockParams = { id: 'nope' };
    await render(wrap(<LangCourseScreen />));
    await fireEvent.press(screen.getByTestId('lcourse-gone-back'));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('Deck page (the same page as a study category)', () => {
  test('the sides are the two languages; add a word, tick learnt, star, open it', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(c, { name: 'Food' })!;
    mockParams = { id: deck };
    const view = await render(wrap(<LangDeckScreen />));
    const again = () => view.rerender(wrap(<LangDeckScreen />));
    expect(screen.getByTestId('fcd-hero')).toBeTruthy();
    expect(screen.getByTestId('fcd-empty')).toBeTruthy();

    // «+» opens the word page in insert mode, as on the website
    await fireEvent.press(screen.getByTestId('fcd-add-card'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { deck } });
    languages.addWord(deck, { word: 'Brot', translation: 'pane' });
    bump();
    const w = languages.words(deck)[0]!;
    await again();

    // the two sides carry the languages' names, like the website
    expect(screen.getByTestId(`fcd-w-${w.uuid}`)).toHaveTextContent(/German/);
    expect(screen.getByTestId(`fcd-w-${w.uuid}`)).toHaveTextContent(/Italian/);
    expect(screen.getByTestId(`fcd-w-${w.uuid}-word`)).toHaveTextContent('Brot');
    expect(screen.getByTestId(`fcd-w-${w.uuid}-translation`)).toHaveTextContent('pane');
    // a button to hear each side
    expect(screen.getByTestId(`fcd-w-${w.uuid}-speak-q`)).toBeTruthy();
    expect(screen.getByTestId(`fcd-w-${w.uuid}-speak-a`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`fcd-learn-toggle-${w.uuid}`));
    await fireEvent.press(screen.getByTestId(`fcd-fav-${w.uuid}`));
    expect(languages.learnt().has(w.uuid)).toBe(true);
    expect(languages.favorites().has(w.uuid)).toBe(true);
    await fireEvent.press(screen.getByTestId(`fcd-card-${w.uuid}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: w.uuid } });

    // play opens the game of this course with this category chosen
    await fireEvent.press(screen.getByTestId('fcd-play'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-setup',
      params: { preselect: deck, course: c },
    });
    // a language course has no project chip per category
    expect(screen.queryByTestId('fcd-project-link')).toBeNull();
  });

  test('rename, colour, pin and delete only when empty', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(c, { name: 'Food' })!;
    const w = languages.addWord(deck, { word: 'Brot', translation: 'pane' })!;
    mockParams = { id: deck };
    const view = await render(wrap(<LangDeckScreen />));
    const again = () => view.rerender(wrap(<LangDeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    await fireEvent.changeText(screen.getByTestId('fcd-name'), 'Eat');
    await fireEvent.press(screen.getByTestId('fcd-color-FF3B30'));
    await fireEvent.press(screen.getByTestId('fcd-pin'));
    expect(languages.deck(deck)!.pinned).toBe(1);
    await fireEvent.press(screen.getByTestId('fcd-edit-save'));
    expect(languages.deck(deck)!.name).toBe('Eat');
    expect(languages.deck(deck)).toMatchObject({ color: '#FF3B30', color_edited: 1 });

    // with a word inside it cannot be deleted
    await again();
    await fireEvent.press(screen.getByTestId('fcd-settings'));
    await fireEvent.press(screen.getByTestId('fcd-edit-deck'));
    expect(screen.getByTestId('fcd-delete-hint')).toBeTruthy();
    expect(screen.queryByTestId('fcd-delete')).toBeNull();
    languages.removeWord(w);
    bump();
    await again();
    await fireEvent.press(screen.getByTestId('fcd-delete'));
    await fireEvent.press(screen.getByTestId('fcd-delete-confirm'));
    expect(languages.deck(deck)).toBeNull();
    expect(mockBack).toHaveBeenCalled();
  });

  test('pasted words with a picture link get their picture after they are created', async () => {
    const { languages } = setup();
    (imageFromLink as jest.Mock).mockResolvedValue({
      uri: 'file:///docs/media_queue/p.jpg',
      mime: 'image/jpeg',
    });
    const c = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(c, { name: 'Animals' })!;
    mockParams = { id: deck };
    await render(wrap(<LangDeckScreen />));
    // «Add many cards at once» on the new word page goes back here and opens the import
    await act(async () => askPaste(deck));
    await fireEvent.changeText(
      screen.getByTestId('fcdi-text'),
      'Word\tTranslation\tLink\nKatze\tgatto\thttps://a.b/k.png',
    );
    await fireEvent.press(screen.getByTestId('fcdi-create'));
    await waitFor(() =>
      expect(screen.getByTestId('fcd-paste-pictures')).toHaveTextContent('Pictures added: 1 of 1'),
    );
    const w = languages.words(deck)[0]!;
    const media = (mockServices as { media: MediaQueue }).media;
    expect(media.pending('fc_vocab_cards', w.uuid, 'image')).toMatchObject({
      op: 'put',
      uri: 'file:///docs/media_queue/p.jpg',
    });
  });

  test('pastes many words with meaning, example and notes; meaning shows under the translation', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(c, { name: 'Food' })!;
    mockParams = { id: deck };
    const view = await render(wrap(<LangDeckScreen />));
    // «Add many cards at once» on the new word page goes back here and opens the import
    await act(async () => askPaste(deck));
    await fireEvent.changeText(
      screen.getByTestId('fcdi-text'),
      'Word\tTranslation\tMeaning\tExample\tNotes\nBrot\tpane\tfood from flour\tIch esse Brot\tneuter\nKäse\tformaggio\t\t\t',
    );
    expect(screen.getByTestId('fcdi-count')).toHaveTextContent('2 cards');
    await fireEvent.press(screen.getByTestId('fcdi-create'));
    expect(screen.getByTestId('fcd-paste-done')).toHaveTextContent(/Cards created: 2/);
    const words = languages.words(deck);
    expect(words.map((w) => w.word)).toEqual(['Brot', 'Käse']);
    expect(words[0]).toMatchObject({
      translation: 'pane',
      meaning: 'food from flour',
      notes: 'neuter',
    });
    expect(languages.examples(words[0]!.uuid).map((e) => e.example_text)).toEqual([
      'Ich esse Brot',
    ]);
    await view.rerender(wrap(<LangDeckScreen />));
    const first = words[0]!.uuid;
    expect(screen.getByTestId(`fcd-w-${first}-meaning`)).toHaveTextContent(/food from flour/);
    // every example is shown, with the word in evidence
    expect(screen.getByTestId(`fcd-w-${first}-examples`)).toHaveTextContent(/Examples \(1\)/i);
    expect(screen.getByTestId(`fcd-w-${first}-examples`)).toHaveTextContent(/Ich esse Brot/);
  });

  test('adds a sub-category', async () => {
    const { languages } = setup();
    const c = languages.addCourse('it', 'de', 'en') as string;
    const deck = languages.createDeck(c, { name: 'Food' })!;
    mockParams = { id: deck };
    await render(wrap(<LangDeckScreen />));
    await fireEvent.press(screen.getByTestId('fcd-sub-new'));
    await fireEvent.changeText(screen.getByTestId('fcd-sub-input'), 'Fruit');
    await fireEvent.press(screen.getByTestId('fcd-sub-add'));
    expect(languages.decks(c).find((d) => d.name === 'Fruit')!.parent_uuid).toBe(deck);
  });
});

test('the save button always answers: with the autosave on and nothing new it saves again and says when', async () => {
  const { languages } = setup();
  const c = languages.addCourse('it', 'de', 'en') as string;
  const deck = languages.createDeck(c, { name: 'Food' })!;
  const id = languages.addWord(deck, { word: 'Brot', translation: 'pane' })!;
  mockParams = { id };
  await render(wrap(<LangWordScreen />));
  expect(screen.queryByTestId('lw-dirty')).toBeNull();
  await fireEvent.press(screen.getByTestId('lw-save'));
  expect(screen.getByTestId('lw-last-saved')).toHaveTextContent('saving…');
  // the wheel turns in the button, as on the website
  expect(screen.getByTestId('lw-saving')).toBeTruthy();
  await waitFor(() =>
    expect(screen.getByTestId('lw-last-saved')).toHaveTextContent(/^\d\d:\d\d:\d\d$/),
  );
  expect(screen.queryByTestId('lw-saving')).toBeNull();
});

describe('New word page (insert mode, as the website)', () => {
  function newWord() {
    const s = setup();
    const c = s.languages.addCourse('it', 'de', 'en') as string;
    const deck = s.languages.createDeck(c, { name: 'Food' })!;
    const other = s.languages.createDeck(c, { name: 'Drinks' })!;
    mockParams = { deck };
    return { ...s, c, deck, other };
  }

  test('nothing is created until saved; the save creates the word with its examples, then it is its editor', async () => {
    const { languages, deck } = newWord();
    await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-savebar')).toHaveTextContent(/New word/);
    expect(screen.getByTestId('lw-bulk')).toBeTruthy();
    expect(screen.getByTestId('lw-category')).toHaveTextContent('Food');
    // no sub-cards, no «another card», no delete until it exists
    expect(screen.queryByTestId('lw-kids')).toBeNull();
    expect(screen.queryByTestId('lw-add-sibling')).toBeNull();
    expect(screen.queryByTestId('lw-delete')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Brot');
    await fireEvent(screen.getByTestId('lw-word'), 'blur');
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'pane');
    await fireEvent(screen.getByTestId('lw-translation'), 'blur');
    await fireEvent.changeText(screen.getByTestId('lw-notes'), 'das Brot');
    await fireEvent.changeText(screen.getByTestId('lw-ex-new'), 'Ich esse Brot.');
    await fireEvent.press(screen.getByTestId('lw-ex-add'));
    expect(screen.getByText(/Ich esse/)).toBeTruthy();
    expect(languages.words(deck)).toHaveLength(0);

    await fireEvent.press(screen.getByTestId('lw-save'));
    const [w] = languages.words(deck);
    expect(w).toMatchObject({ word: 'Brot', translation: 'pane', notes: 'das Brot' });
    expect(languages.examples(w!.uuid).map((e) => e.example_text)).toEqual(['Ich esse Brot.']);
    // now it is the word's editor: sub-cards, delete, and saving again changes the same word
    expect(screen.getByTestId('lw-savebar')).toHaveTextContent(/Edit word/);
    expect(screen.getByTestId('lw-kid-add')).toBeTruthy();
    expect(screen.getByTestId('lw-delete')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('lw-meaning'), 'baked food');
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(languages.words(deck)).toHaveLength(1);
    expect(languages.word(w!.uuid)!.meaning).toBe('baked food');
  });

  test('automatic saving, as on the website: the new word is created 1.8 s after you stop writing, then kept up to date', async () => {
    const { languages, deck } = newWord();
    await render(wrap(<LangWordScreen />));
    const pause = (ms: number) =>
      act(async () => {
        await new Promise((r) => setTimeout(r, ms));
      });
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'pane');
    await pause(1900);
    // no word yet: nothing to create
    expect(languages.words(deck)).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Brot');
    await pause(1000);
    expect(languages.words(deck)).toHaveLength(0);
    await pause(1000);
    const [w] = languages.words(deck);
    expect(w).toMatchObject({ word: 'Brot', translation: 'pane' });
    expect(screen.getByTestId('lw-savebar')).toHaveTextContent(/Edit word/);
    // editing goes on saving by itself, without leaving the field
    await fireEvent.changeText(screen.getByTestId('lw-meaning'), 'baked food');
    await pause(1900);
    expect(languages.word(w!.uuid)!.meaning).toBe('baked food');
    expect(languages.words(deck)).toHaveLength(1);
  }, 20_000);

  test('a word already in the course is pointed out, with a way to open it', async () => {
    const { languages, deck, other } = newWord();
    const there = languages.addWord(other, { word: 'Give me', translation: 'dammi' })!;
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'give me ');
    expect(screen.getByTestId(`lw-same-${there}`)).toHaveTextContent(/Already in Drinks/);
    expect(screen.getByTestId(`lw-same-${there}`)).toHaveTextContent(/Give me — dammi/);
    await fireEvent.press(screen.getByTestId(`lw-same-${there}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: there } });
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'give it');
    expect(screen.queryByTestId(`lw-same-${there}`)).toBeNull();
    expect(languages.words(deck)).toHaveLength(0);
  });

  test('with automatic saving off, only the save button creates it', async () => {
    const { languages, deck } = newWord();
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Brot');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1900));
    });
    expect(languages.words(deck)).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(languages.words(deck)).toHaveLength(1);
  });

  test('the category can be changed before saving; closing with only blanks creates nothing', async () => {
    const { languages, deck, other } = newWord();
    const view = await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-category'));
    await fireEvent.press(screen.getByText('Drinks'));
    expect(screen.getByTestId('lw-category')).toHaveTextContent('Drinks');
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Wasser');
    await fireEvent.press(screen.getByTestId('lw-close'));
    expect(languages.words(other).map((x) => x.word)).toEqual(['Wasser']);
    expect(languages.words(deck)).toHaveLength(0);
    await view.unmount();

    mockParams = { deck };
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-close'));
    expect(languages.words(deck)).toHaveLength(0);
    expect(mockBack).toHaveBeenCalled();
  });

  test('autosave off: closing with a word not saved asks first (Keep editing / Leave without saving), and saves nothing', async () => {
    const { languages, deck } = newWord();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Brot');
    await fireEvent.press(screen.getByTestId('lw-close'));
    expect(alert).toHaveBeenCalledWith(
      'Unsaved changes',
      'If you leave now you’ll lose what you wrote.',
      [
        expect.objectContaining({ text: 'Keep editing', style: 'cancel' }),
        expect.objectContaining({ text: 'Leave without saving', style: 'destructive' }),
      ],
    );
    expect(mockBack).not.toHaveBeenCalled();
    // «Leave without saving»: back, and the word is not there
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons[1]!.onPress!());
    expect(mockBack).toHaveBeenCalled();
    expect(languages.words(deck)).toHaveLength(0);
    alert.mockRestore();
  });

  test('«Add many cards at once» opens the Bulk entry page of the deck', async () => {
    const { deck } = newWord();
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-bulk'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-insert', params: { deck } });
  });
});

/** The bin asks first, as on the website; here the answer is yes. */
async function confirmDelete() {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await fireEvent.press(screen.getByTestId('lw-delete'));
  expect(alert).toHaveBeenCalledWith('Delete permanently?', undefined, expect.anything());
  const buttons = alert.mock.calls[0]![2]!;
  alert.mockRestore();
  await act(async () => buttons[1]!.onPress!());
}

describe('Word page', () => {
  function word() {
    const s = setup();
    const c = s.languages.addCourse('it', 'de', 'en') as string;
    const deck = s.languages.createDeck(c, { name: 'Food' })!;
    const other = s.languages.createDeck(c, { name: 'Drinks' })!;
    const w = s.languages.addWord(deck, { word: 'Brot', translation: 'pane' })!;
    mockParams = { id: w };
    return { ...s, c, deck, other, w };
  }

  test('edits save when you leave the field; an empty word is refused and comes back', async () => {
    const { languages, w } = word();
    const view = await render(wrap(<LangWordScreen />));
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'bread');
    await fireEvent(screen.getByTestId('lw-translation'), 'blur');
    await fireEvent.changeText(screen.getByTestId('lw-meaning'), 'baked food');
    await fireEvent(screen.getByTestId('lw-meaning'), 'blur');
    await fireEvent.changeText(screen.getByTestId('lw-notes'), 'neuter? no: das Brot');
    await fireEvent(screen.getByTestId('lw-notes'), 'blur');
    expect(languages.word(w)).toMatchObject({
      translation: 'bread',
      meaning: 'baked food',
      notes: 'neuter? no: das Brot',
    });
    await fireEvent.changeText(screen.getByTestId('lw-word'), '  ');
    await fireEvent(screen.getByTestId('lw-word'), 'blur');
    expect(languages.word(w)!.word).toBe('Brot');
    expect(screen.getByTestId('lw-error')).toBeTruthy();
    await view.rerender(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-word').props.value).toBe('Brot');
  });

  test('a photo for the word goes to the upload queue with the vocab slot', async () => {
    const { db, w } = word();
    (pickImage as jest.Mock).mockResolvedValueOnce({
      uri: 'file:///docs/bread.jpg',
      mime: 'image/jpeg',
    });
    db.run(`UPDATE fc_vocab_cards SET image = 'old.jpg' WHERE uuid = ?`, [w]);
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-imgfield-open'));
    expect(screen.getByTestId('lw-imgfield-current')).toHaveTextContent(/Current/);
    (pickImage as jest.Mock).mockClear();
    await fireEvent.press(screen.getByTestId('lw-imgfield-library'));
    // on the iPhone the library must wait for the menu to be gone, or it never opens
    expect(screen.queryByTestId('lw-imgfield-menu')).toBeNull();
    expect(pickImage).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(db.all('SELECT tbl, row_uuid, slot, op FROM media_queue')).toEqual([
        { tbl: 'fc_vocab_cards', row_uuid: w, slot: 'image', op: 'put' },
      ]),
    );
    expect(pickImage).toHaveBeenCalledTimes(1);
  });

  test('the picture counts from the save: chosen shows in «New», «Remove image» marks the current one', async () => {
    const { db, w } = word();
    db.run(`UPDATE fc_vocab_cards SET image = 'old.jpg' WHERE uuid = ?`, [w]);
    const queue = () => db.all('SELECT slot, op FROM media_queue');
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-autosave'));

    await fireEvent.press(screen.getByTestId('lw-imgfield-remove'));
    expect(screen.getByTestId('lw-imgfield-remove').props.accessibilityState.checked).toBe(true);
    expect(queue()).toEqual([]);

    // choosing another one takes the mark away: the new one replaces it
    (pickImage as jest.Mock).mockResolvedValueOnce({ uri: 'file:///new.jpg', mime: 'image/jpeg' });
    await fireEvent.press(screen.getByTestId('lw-imgfield-open'));
    await fireEvent.press(screen.getByTestId('lw-imgfield-library'));
    await waitFor(() => expect(screen.getByTestId('lw-imgfield-picked')).toBeTruthy());
    expect(screen.getByTestId('lw-imgfield-remove').props.accessibilityState.checked).toBe(false);
    expect(queue()).toEqual([]);
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(queue()).toEqual([{ slot: 'image', op: 'put' }]);
    expect(screen.queryByTestId('lw-imgfield-picked')).toBeNull();

    await fireEvent.press(screen.getByTestId('lw-imgfield-remove'));
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(queue()).toEqual([{ slot: 'image', op: 'delete' }]);
    expect(screen.queryByTestId('lw-imgfield-current')).toBeNull();
  });

  test('a sentence written and not added yet is saved by the save button, never by itself', async () => {
    const { languages, w } = word();
    await render(wrap(<LangWordScreen />));
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'bread');
    await fireEvent.changeText(screen.getByTestId('lw-ex-new'), 'Ich esse');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1900));
    });
    expect(languages.word(w)!.translation).toBe('bread');
    expect(languages.examples(w)).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId('lw-ex-new'), 'Ich esse Brot.');
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(languages.examples(w).map((e) => e.example_text)).toEqual(['Ich esse Brot.']);
    expect(screen.getByTestId('lw-ex-new').props.value).toBe('');
  });

  test('examples: add, edit, remove', async () => {
    const { languages, w } = word();
    const view = await render(wrap(<LangWordScreen />));
    const again = () => view.rerender(wrap(<LangWordScreen />));
    await fireEvent.changeText(screen.getByTestId('lw-ex-new'), 'Ich esse Brot.');
    await fireEvent.press(screen.getByTestId('lw-ex-add'));
    const [e] = languages.examples(w);
    expect(e!.example_text).toBe('Ich esse Brot.');
    await again();
    await fireEvent.press(screen.getByTestId(`lw-ex-edit-${e!.uuid}`));
    await fireEvent.changeText(
      screen.getByTestId(`lw-ex-input-${e!.uuid}`),
      'Das Brot ist frisch.',
    );
    await fireEvent.press(screen.getByTestId(`lw-ex-save-${e!.uuid}`));
    expect(languages.examples(w)[0]!.example_text).toBe('Das Brot ist frisch.');
    await again();
    await fireEvent.press(screen.getByTestId(`lw-ex-del-${e!.uuid}`));
    await fireEvent.press(screen.getByTestId(`lw-ex-del-yes-${e!.uuid}`));
    expect(languages.examples(w)).toHaveLength(0);
  });

  test('AI assistant: «Fill in» fills the empty fields and adds the example, as on the website', async () => {
    const { languages, w, c } = word();
    languages.updateWord(w, { translation: '' });
    mockAccount.vocabAiFill.mockResolvedValueOnce({
      word: 'Brot',
      translation: 'pane',
      meaning: 'Ein Lebensmittel aus Mehl',
      example: 'Ich esse Brot.',
    });
    const view = await render(wrap(<LangWordScreen />));
    await fireEvent.changeText(screen.getByTestId('lw-ai-directions'), 'simple words');
    await fireEvent.press(screen.getByTestId('lw-ai-fill'));
    await waitFor(() => expect(screen.getByTestId('lw-ai-status')).toHaveTextContent(/Done/));
    expect(mockAccount.vocabAiFill).toHaveBeenCalledWith({
      course: c,
      word: 'Brot',
      translation: '',
      directions: 'simple words',
    });
    // automatic saving is on by default: saved at once
    expect(languages.word(w)).toMatchObject({
      translation: 'pane',
      meaning: 'Ein Lebensmittel aus Mehl',
    });
    expect(languages.examples(w).map((e) => e.example_text)).toEqual(['Ich esse Brot.']);
    await view.rerender(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-translation').props.value).toBe('pane');
  });

  test('AI assistant: «Generate image» attaches the picture as the word image; no credits says so', async () => {
    const { languages, w, c } = word();
    languages.addExample(w, false, 'Ich esse Brot.');
    mockAccount.vocabAiImage.mockResolvedValueOnce({ mime: 'image/png', data: 'AAAA' });
    (imageFromBytes as jest.Mock).mockResolvedValueOnce({
      uri: 'file:///ai.jpg',
      mime: 'image/jpeg',
    });
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-ai-use-example'));
    await fireEvent.press(screen.getByTestId('lw-ai-vector'));
    await fireEvent.press(screen.getByTestId('lw-ai-image'));
    await waitFor(() =>
      expect(screen.getByTestId('lw-ai-status')).toHaveTextContent(/Image generated/),
    );
    expect(mockAccount.vocabAiImage).toHaveBeenCalledWith(
      expect.objectContaining({
        course: c,
        word: 'Brot',
        example: 'Ich esse Brot.',
        use_example: true,
        vector: true,
      }),
    );
    const services = mockServices as { media: MediaQueue };
    expect(services.media.pending('fc_vocab_cards', w, 'image')).toMatchObject({
      op: 'put',
      uri: 'file:///ai.jpg',
    });

    const { ApiError } = jest.requireActual('@/core/api/httpApi');
    mockAccount.vocabAiFill.mockRejectedValueOnce(new ApiError(402, 'forbidden', 'no'));
    await fireEvent.press(screen.getByTestId('lw-ai-fill'));
    await waitFor(() => expect(screen.getByTestId('lw-ai-status')).toHaveTextContent(/credits/));

    // Google's own credit has run out: said as it is, not «try again shortly»
    mockAccount.vocabAiFill.mockRejectedValueOnce(
      new ApiError(503, 'server_error', 'x', { reason: 'ai_credit' }),
    );
    await fireEvent.press(screen.getByTestId('lw-ai-fill'));
    await waitFor(() =>
      expect(screen.getByTestId('lw-ai-status')).toHaveTextContent(
        'AI unavailable right now (the AI credit has run out).',
      ),
    );
  });

  test('sub-cards: each row opens its page, saving what was written first; «Add a sub-card» opens a new one', async () => {
    const { languages, w } = word();
    const k = languages.addChild(w, { word: 'Brote', translation: 'pani' })!;
    await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-kids')).toHaveTextContent('1 sub-card');
    expect(screen.getByTestId(`lw-kid-${k}`)).toHaveTextContent(/Brote.*pani/);
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'bread');
    await fireEvent.press(screen.getByTestId(`lw-kid-${k}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: k } });
    expect(languages.word(w)!.translation).toBe('bread');
    await fireEvent.press(screen.getByTestId('lw-kid-add'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { parent: w } });
    // the section opens and closes
    await fireEvent.press(screen.getByTestId('lw-kids'));
    expect(screen.queryByTestId('lw-kid-add')).toBeNull();
  });

  test('«Choose existing cards»: several words, from any deck, become sub-cards in the order they were tapped', async () => {
    const { languages, w, deck } = word();
    const course = languages.deck(deck)!.course_uuid;
    const other = languages.createDeck(course, { name: 'Bakery' })!;
    const near = languages.addWord(deck, { word: 'Brötchen', translation: 'panino' })!;
    const mother = languages.addWord(deck, { word: 'Käse', translation: 'formaggio' })!;
    languages.addChild(mother, { word: 'Käsebrot', translation: 'panino al formaggio' });
    const long = languages.addWord(deck, { word: 'lang', translation: 'x'.repeat(256) })!;
    const far = languages.addWord(other, { word: 'Vollkornbrot', translation: 'pane integrale' })!;
    languages.addExample(far, false, 'Ein Vollkornbrot, bitte.');
    await render(wrap(<LangWordScreen />));
    await fireEvent.changeText(screen.getByTestId('lw-meaning'), 'not saved yet');
    await fireEvent.press(screen.getByTestId('lw-kid-pick'));

    // this deck only, without the card itself; those that cannot be chosen say why
    expect(screen.getByTestId(`lw-pick-${near}`)).toBeTruthy();
    expect(screen.queryByTestId(`lw-pick-${w}`)).toBeNull();
    expect(screen.queryByTestId(`lw-pick-${far}`)).toBeNull();
    expect(screen.getByTestId(`lw-pick-${mother}`)).toBeDisabled();
    expect(screen.getByTestId(`lw-pick-${mother}`)).toHaveTextContent(/Has its own sub-cards/);
    expect(screen.getByTestId(`lw-pick-${long}`)).toBeDisabled();
    expect(screen.getByTestId('lw-pick-ok')).toBeDisabled();

    // searching looks in every deck, accents aside
    await fireEvent.changeText(screen.getByTestId('lw-pick-search'), 'BROT');
    await fireEvent.press(screen.getByTestId(`lw-pick-${far}`));
    await fireEvent.press(screen.getByTestId(`lw-pick-${near}`));
    expect(screen.getByTestId('lw-pick-ok')).toHaveTextContent('Add 2 sub-cards');
    // the one of the other deck stays in sight when the search is cleared
    await fireEvent.changeText(screen.getByTestId('lw-pick-search'), '');
    expect(screen.getByTestId(`lw-pick-${far}`)).toBeChecked();
    await fireEvent.changeText(screen.getByTestId('lw-pick-search'), 'zzz');
    expect(screen.getByTestId('lw-pick-none')).toHaveTextContent('No card found');

    await fireEvent.press(screen.getByTestId('lw-pick-ok'));
    expect(screen.queryByTestId('lw-pick-list')).toBeNull();
    const kids = languages.children(w);
    expect(kids.map((k) => k.word)).toEqual(['Vollkornbrot', 'Brötchen']);
    expect(languages.examples(kids[0]!.uuid)).toHaveLength(1);
    expect(languages.word(near)).toBeNull();
    expect(languages.word(far)).toBeNull();
    expect(languages.word(mother)).toBeTruthy();
    // what was being written is still there
    expect(screen.getByTestId('lw-meaning').props.value).toBe('not saved yet');
  });

  test('«Sibling card»: what was written is saved, then an empty card of the same deck takes its place', async () => {
    const { languages, w, deck } = word();
    mockReplace.mockClear();
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'bread');
    expect(screen.queryByTestId('lw-add-in-deck')).toBeNull();
    await fireEvent.press(screen.getByTestId('lw-add-sibling'));
    expect(languages.word(w)!.translation).toBe('bread');
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/lang-word',
      params: { deck, n: expect.any(String) },
    });
  });

  test('a sub-card shows its father and siblings, with itself marked, and the two ways to add another', async () => {
    const { languages, w, deck } = word();
    const a = languages.addChild(w, { word: 'Brote', translation: 'pani' })!;
    const b = languages.addChild(w, { word: 'Brötchen', translation: 'panino' })!;
    mockParams = { id: b };
    mockReplace.mockClear();
    const view = await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-family')).toHaveTextContent(/2 sub-cards/);
    expect(screen.getByTestId('lw-family-father')).toHaveTextContent(/Brot.*pane/);
    expect(screen.getByTestId(`lw-family-${b}`)).toHaveTextContent(/This one/);
    expect(screen.queryByTestId('lw-kids')).toBeNull();
    expect(screen.getByTestId('lw-category-inherited')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`lw-family-${a}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: a } });
    await fireEvent.press(screen.getByTestId('lw-add-in-deck'));
    expect(mockReplace).toHaveBeenLastCalledWith({
      pathname: '/lang-word',
      params: { deck, n: expect.any(String) },
    });
    await fireEvent.press(screen.getByTestId('lw-add-sibling'));
    expect(mockReplace).toHaveBeenLastCalledWith({
      pathname: '/lang-word',
      params: { parent: w, n: expect.any(String) },
    });
    await view.unmount();

    // a new one is the last row
    mockParams = { parent: w };
    await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-family-new')).toHaveTextContent(/New sub-card.*This one/);
  });

  test('a new sub-card: its own page with the way back to its word; saving makes it, then it is its editor', async () => {
    const { languages, w } = word();
    mockParams = { parent: w };
    await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-savebar')).toHaveTextContent(/New sub-card/);
    expect(screen.getByTestId('lw-father')).toHaveTextContent(/Parent card/);
    // no category, no bulk entry, no forms of its own
    expect(screen.queryByTestId('lw-category')).toBeNull();
    expect(screen.queryByTestId('lw-bulk')).toBeNull();
    await fireEvent.press(screen.getByTestId('lw-autosave'));
    await fireEvent.changeText(screen.getByTestId('lw-word'), 'Brote');
    await fireEvent.changeText(screen.getByTestId('lw-translation'), 'pani');
    await fireEvent.changeText(screen.getByTestId('lw-ex-new'), 'Zwei Brote.');
    await fireEvent.press(screen.getByTestId('lw-ex-add'));
    expect(languages.children(w)).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('lw-save'));
    const [k] = languages.children(w);
    expect(k).toMatchObject({ word: 'Brote', translation: 'pani' });
    expect(languages.examples(k!.uuid).map((e) => e.example_text)).toEqual(['Zwei Brote.']);
    expect(screen.getByTestId('lw-savebar')).toHaveTextContent(/Edit word/);
    expect(screen.queryByTestId('lw-kid-add')).toBeNull();
    expect(screen.queryByTestId('lw-move')).toBeNull();
    // edited like a word, and marked among its siblings
    await fireEvent.changeText(screen.getByTestId('lw-meaning'), 'more than one');
    await fireEvent.press(screen.getByTestId('lw-save'));
    expect(languages.child(k!.uuid)!.meaning).toBe('more than one');
    expect(screen.getByTestId(`lw-family-${k!.uuid}`)).toHaveTextContent(/This one/);
    // the way back: the word it came from
    await fireEvent.press(screen.getByTestId('lw-father'));
    expect(mockBack).toHaveBeenCalled();
  });

  test('a sub-card opened by its id (from the game) is edited in the same page; delete removes only it', async () => {
    const { languages, w } = word();
    const k = languages.addChild(w, { word: 'Brote', translation: 'pani' })!;
    mockParams = { id: k };
    await render(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-word').props.value).toBe('Brote');
    await fireEvent.press(screen.getByTestId('lw-father'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: w } });
    await confirmDelete();
    expect(languages.child(k)).toBeNull();
    expect(languages.word(w)).not.toBeNull();
  });

  test('move to another deck, then delete', async () => {
    const { languages, w, other } = word();
    const view = await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-category'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${other}`));
    expect(languages.word(w)!.category_uuid).toBe(other);
    await view.rerender(wrap(<LangWordScreen />));
    expect(screen.getByTestId('lw-category')).toHaveTextContent('Drinks');
    await confirmDelete();
    expect(languages.word(w)).toBeNull();
    expect(mockBack).toHaveBeenCalled();
  });

  test('a missing word shows a back button', async () => {
    setup();
    mockParams = { id: 'nope' };
    await render(wrap(<LangWordScreen />));
    await fireEvent.press(screen.getByTestId('lw-gone-back'));
    expect(mockBack).toHaveBeenCalled();
  });
});
