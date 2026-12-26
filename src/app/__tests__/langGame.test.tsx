import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { GameRepo } from '@/features/flashcards/game';
import { StudyRepo } from '@/features/flashcards/study';
import { LanguagesRepo } from '@/features/languages/repo';
import { ProjectsRepo } from '@/features/projects/repo';

import LangCourseScreen from '../lang-course';
import GameScreen from '../fc-game';
import SetupScreen from '../fc-setup';
import ResultScreen from '../fc-result';

let mockServices: unknown;
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));
const mockSpeak = jest.fn();
jest.mock('@/core/speech/speak', () => ({
  speak: (...a: unknown[]) => mockSpeak(...a),
  stopSpeaking: jest.fn(),
  isSpeaking: () => false,
  warmVoices: jest.fn(),
  readAloud: jest.fn(),
  stopReading: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: 0,
    changed: jest.fn(),
    localPrefs: {
      ...jest.requireActual('@/core/settings/localPrefs').DEFAULT_LOCAL_PREFS,
      fcCheckpoint: 10,
      fcSounds: false,
    },
    updateLocalPrefs: jest.fn(),
  }),
}));

function setup() {
  mockParams = {};
  mockPush.mockClear();
  mockReplace.mockClear();
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const languages = new LanguagesRepo(db, 7, projects);
  const study = new StudyRepo(db, 7);
  mockServices = {
    db,
    languages,
    projects,
    study,
    flashcards: new FlashcardsRepo(db),
    games: new GameRepo(db, study),
  };
  const course = languages.addCourse('fr', 'en-GB', 'en') as string;
  const deck = languages.createDeck(course, { name: 'Home' })!;
  const word = languages.addWord(deck, {
    word: 'house',
    translation: 'maison',
    meaning: 'a building',
  })!;
  languages.addWord(deck, { word: 'run', translation: 'courir' });
  return { db, languages, course, deck, word };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

describe('language game screens', () => {
  test('on the course page, Play and History both open the course history', async () => {
    const { course } = setup();
    mockParams = { id: course };
    await render(wrap(<LangCourseScreen />));
    await fireEvent.press(screen.getByTestId('lcourse-play'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-history', params: { course } });
    await fireEvent.press(screen.getByTestId('lcourse-history'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-history', params: { course } });
  });

  test('setup: pick a direction and play; the game belongs to the course', async () => {
    const { languages, course } = setup();
    mockParams = { course };
    await render(wrap(<SetupScreen />));
    // from the translation by default: the swap flips it, «Mixed» goes on top
    expect(screen.getByTestId('fcs-direction')).toHaveTextContent('FrenchEnglish');
    await fireEvent.press(screen.getByTestId('fcs-swap'));
    expect(screen.getByTestId('fcs-direction')).toHaveTextContent('EnglishFrench');
    await fireEvent.press(screen.getByTestId('fcs-mixed'));
    expect(screen.getByTestId('fcs-mixed').props.accessibilityState.checked).toBe(true);
    // a swap turns «Mixed» off again
    await fireEvent.press(screen.getByTestId('fcs-swap'));
    expect(screen.getByTestId('fcs-mixed').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('fcs-status-all'));
    await fireEvent.press(screen.getByTestId('fcs-play'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    const arg = mockReplace.mock.calls[0]![0] as { params: { game: string } };
    const g = languages.games(course).game(arg.params.game)!;
    // swapped twice: back from the translation
    expect(g).toMatchObject({ kind: 'vocab', course_uuid: course, type: 't2w' });
  });

  test('setup: the live preview shows a real card as the game will ask it', async () => {
    const { languages, course, deck } = setup();
    // only one card, to know which one shows
    for (const w of languages.words(deck)) if (w.word === 'run') languages.removeWord(w.uuid);
    const house = languages.words(deck)[0]!.uuid;
    languages.addExample(house, false, 'The house is big');
    mockParams = { course };
    await render(wrap(<SetupScreen />));
    // from the translation (the website's default): the word is hidden in the example
    expect(screen.getByTestId('fcs-card-front')).toHaveTextContent('maison');
    expect(screen.getByTestId('fcs-card-example')).toHaveTextContent('“The _____ is big”');
    expect(screen.getByTestId('fcs-card-level')).toHaveTextContent('New');
    await fireEvent.press(screen.getByTestId('fcs-swap'));
    expect(screen.getByTestId('fcs-card-front')).toHaveTextContent('house');
    expect(screen.getByTestId('fcs-card-example')).toHaveTextContent('“The house is big”');
  });

  test('a card already answered shows everything: notes with their lines, meaning and examples open', async () => {
    const { languages, course, deck, word } = setup();
    languages.updateWord(word, { notes: 'first line\nsecond line' });
    languages.addExample(word, false, 'The house is big');
    const games = languages.games(course);
    const r = games.start({ decks: [deck], direction: 't2w', status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('not started');
    games.ensurePosition(r.game, 1);
    games.grade(r.game, 1, word, false, 'correct');
    const id = games.plays(r.game, 1)[0]!.uuid;
    mockParams = { game: r.game, position: '2' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-back'));
    expect(screen.getByTestId(`fcg-prev-notes-${id}`)).toBeTruthy();
    expect(screen.getByText('first line\nsecond line', { normalizer: (x) => x })).toBeTruthy();
    expect(screen.getByTestId(`fcg-hint-meaning-prev-${id}`)).toHaveTextContent(/a building/);
    expect(screen.getByTestId(`fcg-example-0-prev-${id}`)).toHaveTextContent('The house is big');
    expect(screen.getByTestId(`fcg-prev-moved-${id}`)).toHaveTextContent('New→Seems easy');
  });

  test('no translation: the example with its blank is the question, in both directions; the blank fills with the answer', async () => {
    for (const dir of ['w2t', 't2w'] as const) {
      const { languages, course, deck } = setup();
      for (const w of languages.words(deck)) languages.removeWord(w.uuid);
      const die = languages.addWord(deck, { word: 'die', translation: '' })!;
      languages.addExample(die, false, 'My uncle died last year');
      languages.addExample(die, false, 'She will die one day');
      mockParams = { course };
      const setupScreen = await render(wrap(<SetupScreen />));
      expect(screen.getByTestId('fcs-card-front')).toHaveTextContent('My uncle ____ last year');
      expect(screen.queryByTestId('fcs-card-example')).toBeNull();
      await setupScreen.unmount();
      const r = languages
        .games(course)
        .start({ decks: [deck], direction: dir, status: 'all', order: 'in_order' });
      if (r.kind !== 'started') throw new Error('not started');
      mockParams = { game: r.game, position: '1' };
      mockSpeak.mockClear();
      const gameScreen = await render(wrap(<GameScreen />));
      expect(screen.getByTestId('fcg-question')).toHaveTextContent('My uncle ____ last year');
      // not said twice: only the second example is a hint
      expect(screen.queryByTestId('fcg-example-0')).toBeNull();
      await fireEvent.press(screen.getByTestId('fcg-speak-question'));
      expect(mockSpeak.mock.calls[0]![0]).toBe('My uncle … last year');
      await fireEvent.press(screen.getByTestId('fcg-reveal'));
      expect(screen.getByTestId('fcg-question')).toHaveTextContent('My uncle died last year');
      expect(screen.getByTestId('fcg-answer')).toHaveTextContent('die');
      expect(screen.getByTestId('fcg-example-1')).toHaveTextContent('She will die one day');
      await gameScreen.unmount();
    }
  });

  test('setup: «meaning and examples already visible» is a saved choice, on by default', async () => {
    const { course } = setup();
    mockParams = { course };
    await render(wrap(<SetupScreen />));
    const study = (mockServices as { study: StudyRepo }).study;
    expect(screen.getByTestId('fcs-hints').props.accessibilityState.checked).toBe(true);
    // the preview shows the example (hints open), with the word hidden (from the translation)
    await fireEvent.press(screen.getByTestId('fcs-hints'));
    expect(study.settings()).toMatchObject({ vocab_meaning: 'tocco', vocab_examples: 'tocco' });
    await fireEvent.press(screen.getByTestId('fcs-hints'));
    expect(study.settings()).toMatchObject({ vocab_meaning: 'aperto', vocab_examples: 'aperto' });
  });

  test('play: the translation is the question, the word is the answer; finishing goes to the result', async () => {
    const { languages, course, deck, word } = setup();
    languages.updateWord(word, { notes: 'Like «maison» in French' });
    const games = languages.games(course);
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order', direction: 't2w' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('fcg-question')).toBeTruthy();
    expect(screen.getByText('maison')).toBeTruthy();
    expect(screen.queryByText('house')).toBeNull();
    // the notes come with the answer (as on the website), not before
    expect(screen.queryByTestId('fcg-notes')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(screen.getByText('house')).toBeTruthy();
    expect(screen.getByTestId('fcg-notes')).toHaveTextContent('Like «maison» in French');
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(games.tally(r.game).correct).toBe(1);
  });

  async function startGame(mode?: 'aperto' | 'tocco' | 'dopo') {
    const { languages, course, deck } = setup();
    if (mode) (mockServices as { study: StudyRepo }).study.saveSettings({ vocab_meaning: mode });
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
  }

  test('a word merged while playing leaves a gap: the game goes on to the next word, not to the results', async () => {
    const { languages, course, deck } = setup();
    languages.addWord(deck, { word: 'tree', translation: 'arbre' });
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 't2w' });
    if (r.kind !== 'started') throw new Error('not started');
    const second = languages.words(deck).find((w) => w.word === 'run')!.uuid;
    languages.removeWord(second);
    mockParams = { game: r.game, position: '1' };
    mockReplace.mockClear();
    jest.useFakeTimers();
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    await act(async () => jest.advanceTimersByTime(2000));
    jest.useRealTimers();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('arbre');
  });

  test('hints: open at once by default', async () => {
    await startGame();
    expect(screen.getByTestId('fcg-hint-meaning')).toHaveTextContent(/a building/);
  });

  test('hints: on a tap', async () => {
    await startGame('tocco');
    expect(screen.queryByTestId('fcg-hint-meaning')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-hint-meaning-show'));
    expect(screen.getByTestId('fcg-hint-meaning')).toBeTruthy();
  });

  test('hints: only after the answer', async () => {
    await startGame('dopo');
    expect(screen.queryByTestId('fcg-hint-meaning')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(screen.getByTestId('fcg-hint-meaning')).toBeTruthy();
  });

  test('hints: changed from the gear, at once on this card, and saved on the profile', async () => {
    await startGame();
    expect(screen.getByTestId('fcg-hint-meaning')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-gear'));
    expect(screen.getByTestId('fcg-hint-mode-meaning-aperto')).toBeSelected();
    await fireEvent.press(screen.getByTestId('fcg-hint-mode-meaning-dopo'));
    expect(screen.getByTestId('fcg-hint-mode-meaning-hint')).toHaveTextContent(
      'Hidden until you see the answer.',
    );
    expect(screen.queryByTestId('fcg-hint-meaning')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-hint-mode-examples-tocco'));
    const st = (mockServices as { study: StudyRepo }).study.settings();
    expect(st?.vocab_meaning).toBe('dopo');
    expect(st?.vocab_examples).toBe('tocco');
  });

  test('examples: the word is blank until the answer, then filled in (also another form of it)', async () => {
    const { languages, course, deck, word } = setup();
    languages.addExample(word, false, 'The house is big');
    languages.addExample(word, false, 'Two houses here');
    (mockServices as { study: StudyRepo }).study.saveSettings({ vocab_examples: 'aperto' });
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('fcg-example-0')).toHaveTextContent('The ________ is big');
    expect(screen.getByTestId('fcg-example-1')).toHaveTextContent('Two ________ here');
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(screen.getByTestId('fcg-example-0')).toHaveTextContent('The house is big');
    expect(screen.getByTestId('fcg-example-1')).toHaveTextContent('Two houses here');
  });

  test("a word's picture comes from the website's vocab_images (not the study cards' folder)", async () => {
    const { languages, course, deck, db } = setup();
    expect(languages.words(deck).length).toBeGreaterThan(0);
    db.run('UPDATE fc_vocab_cards SET image = ? WHERE category_uuid = ?', ['run.jpg', deck]);
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    // with the question, before the answer is shown
    const img = screen.getByTestId('fcg-question-image');
    expect(screen.queryByTestId('fcg-answer')).toBeNull();
    expect(String(img.props.source?.uri ?? img.props.source?.[0]?.uri)).toContain(
      'vocab_images/run.jpg',
    );
  });

  test('the card waiting behind is drawn as it will come: star, level, pencil and its examples still blank', async () => {
    const { languages, course, deck } = setup();
    const run = languages.words(deck).find((w) => w.word === 'run')!.uuid;
    languages.addExample(run, false, 'I run every day');
    (mockServices as { study: StudyRepo }).study.saveSettings({ vocab_examples: 'aperto' });
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.queryByTestId('fcg-next-reveal')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    // behind the revealed card: the next one, with its top row and its example, the word still hidden
    expect(screen.getByTestId('fcg-next-reveal')).toBeTruthy();
    expect(screen.getByTestId('fcg-next-favorite')).toBeTruthy();
    expect(screen.getByTestId('fcg-next-edit')).toBeTruthy();
    expect(screen.getByTestId('fcg-next-example-0')).toHaveTextContent('I ____ every day');
    expect(screen.queryByTestId('fcg-next-hint-meaning')).toBeNull();
  });

  test('examples: a hand-picked hidden part wins over the automatic one', async () => {
    const { languages, course, deck, word } = setup();
    const ex = languages.addExample(word, false, 'The house is big')!;
    languages.setExampleGap(ex, 'is big');
    (mockServices as { study: StudyRepo }).study.saveSettings({ vocab_examples: 'aperto' });
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('fcg-example-0')).toHaveTextContent('The house ________');
  });

  test('listen: the word in the studied language, the meaning in the known one, examples only after the answer', async () => {
    mockSpeak.mockClear();
    const { languages, course, deck, word } = setup();
    languages.addExample(word, false, 'The house is big');
    const r = languages
      .games(course)
      .start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    // before the answer: only the question can be heard, never the example (it holds the word to guess)
    expect(screen.queryByTestId('fcg-speak-example-0')).toBeNull();
    expect(screen.queryByTestId('fcg-speak-answer')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-speak-question'));
    expect(mockSpeak).toHaveBeenLastCalledWith(
      'house',
      'en-GB',
      expect.objectContaining({ once: false }),
    );
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-speak-answer'));
    expect(mockSpeak).toHaveBeenLastCalledWith(
      'maison',
      'fr-FR',
      expect.objectContaining({ once: true }),
    );
    await fireEvent.press(screen.getByTestId('fcg-speak-example-0'));
    expect(mockSpeak).toHaveBeenLastCalledWith(
      'The house is big',
      'en-GB',
      expect.objectContaining({ once: true }),
    );
  });

  test('result: shows the course words', async () => {
    const { languages, course, deck } = setup();
    const games = languages.games(course);
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order', direction: 'w2t' });
    if (r.kind !== 'started') throw new Error('not started');
    const plays = games.ensurePosition(r.game, 1)!;
    games.grade(r.game, 1, plays[0]!.card_uuid!, false, 'wrong');
    mockParams = { game: r.game };
    await render(wrap(<ResultScreen />));
    // come sul sito: la parola come domanda e la traduzione nella risposta
    expect(screen.getAllByText('house').length).toBeGreaterThan(0);
    expect(screen.getAllByText('maison').length).toBeGreaterThan(0);
    const play = games.allPlays(r.game).find((x) => x.card_uuid)!;
    await fireEvent.press(screen.getByTestId(`fcr-speak-q-${play.uuid}`));
    expect(mockSpeak).toHaveBeenLastCalledWith('house', 'en-GB', expect.anything());
    expect(screen.getByTestId(`fcr-speak-a-${play.uuid}`)).toBeTruthy();
  });
});
