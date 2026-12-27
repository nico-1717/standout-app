import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { ScrollView } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { formatDuration } from '@/features/flashcards/format';
import { GameRepo } from '@/features/flashcards/game';
import { historyEntries } from '@/features/flashcards/history';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { StatsRepo } from '@/features/flashcards/stats';
import { StudyRepo } from '@/features/flashcards/study';
import { PomodoroRepo } from '@/features/pomodoro/repo';
import { ProjectsRepo } from '@/features/projects/repo';

import GameScreen from '../fc-game';
import HistoryScreen from '../fc-history';
import ResultScreen from '../fc-result';
import SetupScreen from '../fc-setup';
import StatsScreen from '../fc-stats';

let mockServices: unknown;
let mockVersion = 0;
let mockPrefs = { fcCheckpoint: 10, fcSounds: false } as Record<string, unknown>;
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
}));
const mockSpeak = jest.fn();
const mockUpdateLocal = jest.fn();
const mockVolume = jest.fn();
jest.mock('@/core/speech/speak', () => ({
  speak: (...a: unknown[]) => mockSpeak(...a),
  setReadingVolume: (...a: unknown[]) => mockVolume(...a),
  stopSpeaking: jest.fn(),
  isSpeaking: () => false,
  warmVoices: jest.fn(),
  readAloud: (...a: unknown[]) => mockRead(...a),
  stopReading: jest.fn(),
}));
const mockRead = jest.fn();
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: mockVersion,
    changed: jest.fn(),
    localPrefs: mockPrefs,
    updateLocalPrefs: (...a: unknown[]) => mockUpdateLocal(...a),
    authState: { status: 'signedIn', user: { username: 'nico' } },
  }),
}));

function setup() {
  mockVersion = 0;
  mockPrefs = { fcCheckpoint: 10, fcSounds: false, fcReadMode: 'click' };
  mockParams = {};
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  const db = memoryDb();
  migrate(db);
  const flashcards = new FlashcardsRepo(db);
  const study = new StudyRepo(db, 7);
  const games = new GameRepo(db, study);
  const projects = new ProjectsRepo(db);
  mockServices = { db, flashcards, study, games, projects, fcStats: new StatsRepo(db) };
  return { db, flashcards, study, games, projects };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

/** Un mazzo con due carte, la seconda con due sottocarte, e una partita avviata. */
function started() {
  const s = setup();
  const deck = s.flashcards.createDeck({ name: 'Maths' })!;
  const c1 = s.flashcards.addCard(deck, 'Q1', 'A1')!;
  const c2 = s.flashcards.addCard(deck, 'Q2', 'A2')!;
  const k1 = s.flashcards.addSubcard(c2, 'q21', 'a21')!;
  const k2 = s.flashcards.addSubcard(c2, 'q22', 'a22')!;
  const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
  if (r.kind !== 'started') throw new Error('empty');
  return { ...s, deck, c1, c2, k1, k2, game: r.game };
}

test('formatDuration', () => {
  expect(formatDuration(0)).toBe('0:00');
  expect(formatDuration(125)).toBe('2:05');
  expect(formatDuration(3725)).toBe('1:02:05');
});

describe('a deck without a project', () => {
  test('the game asks which one; the choice links the deck and the window goes away', async () => {
    const s = started();
    const polimi = s.projects.create({ name: 'Polimi' })!;
    mockParams = { game: s.game };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('deck-project-note')).toHaveTextContent(/Maths/);
    await fireEvent.press(screen.getAllByTestId(`project-pick-${polimi}`)[0]!);
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
    const linked = s.flashcards.linkedProject(s.deck)!;
    expect(s.projects.get(linked)).toMatchObject({ name: 'Flashcards', parent_uuid: polimi });
  });

  test('closed, it does not ask again; with no projects at all it never asks', async () => {
    const s = started();
    mockParams = { game: s.game };
    const view = await render(wrap(<GameScreen />));
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
    await view.unmount();
    s.projects.create({ name: 'Polimi' });
    const again = await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('project-sheet-close'));
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
    await again.unmount();
    await render(wrap(<GameScreen />));
    expect(screen.queryByTestId('deck-project-ask')).toBeNull();
  });
});

describe('game setup', () => {
  test('nothing to play: Play is off and says so; with cards, it starts and opens the game', async () => {
    const { flashcards, games } = setup();
    const view = await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcs-play'));
    expect(mockReplace).not.toHaveBeenCalled();

    const deck = flashcards.createDeck({ name: 'Maths' })!;
    flashcards.addCard(deck, 'Q1', 'A1');
    mockVersion += 1;
    await view.rerender(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('1 cards');
    expect(screen.getByTestId('fcs-time')).toHaveTextContent('about 1 min');
    // the live preview shows the card
    expect(screen.getByTestId('fcs-card-front')).toHaveTextContent('Q1');
    await fireEvent.press(screen.getByTestId('fcs-play'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    const call = mockReplace.mock.calls[0]![0] as { pathname: string; params: { game: string } };
    expect(call.pathname).toBe('/fc-game');
    expect(games.game(call.params.game)).not.toBeNull();
  });

  test('«Shuffle sub-cards» is a choice of its own, kept for the next game', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Maths' })!;
    flashcards.addCard(deck, 'Q1', 'A1');
    mockUpdateLocal.mockClear();
    const view = await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-kids').props.accessibilityState.checked).toBeFalsy();
    await fireEvent.press(screen.getByTestId('fcs-kids'));
    expect(mockUpdateLocal).toHaveBeenCalledWith({ fcShuffleKids: true });
    mockPrefs = { ...mockPrefs, fcShuffleKids: true };
    await view.rerender(wrap(<SetupScreen />));
    await fireEvent.press(screen.getByTestId('fcs-play'));
    const call = mockReplace.mock.calls.at(-1)![0] as { params: { game: string } };
    expect(games.game(call.params.game)!.shuffle_children).toBe(1);
  });

  test('only the favourites: from the Favourites category, every category, the starred cards', async () => {
    const { flashcards, games, study } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    const c1 = flashcards.addCard(a, 'Q1', 'A1')!;
    flashcards.addCard(a, 'Q2', 'A2');
    const c3 = flashcards.addCard(b, 'Q3', 'A3')!;
    study.setFavorite(c1, false, true);
    study.setFavorite(c3, false, true);
    mockParams = { status: 'fav' };
    await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-status-fav').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('fcs-n-fav')).toHaveTextContent('2');
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('2 cards');
    await fireEvent.press(screen.getByTestId('fcs-play'));
    const call = mockReplace.mock.calls.at(-1)![0] as { params: { game: string } };
    const order = [1, 2, 3].map((n) => games.peekCard(call.params.game, n));
    expect(new Set(order.slice(0, 2))).toEqual(new Set([c1, c3]));
    expect(order[2]).toBeNull();
    expect(games.game(call.params.game)?.card_status).toBe('fav');
    mockParams = {};
  });

  test('«Hard only» ticks the levels to review; the counts follow', async () => {
    const { db, flashcards, games } = setup();
    const d = flashcards.createDeck({ name: 'A' })!;
    const c = flashcards.addCard(d, 'Q', 'A')!;
    const view = await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-level-n-nuova')).toHaveTextContent('1');
    await fireEvent.press(screen.getByTestId('fcs-hard'));
    expect(screen.getByTestId('fcs-levels-info')).toHaveTextContent('3 of 10');
    expect(screen.getByTestId('fcs-level-difficile').props.accessibilityState.checked).toBe(true);
    // a new card is not «hard»: nothing to play
    expect(screen.getByTestId('fcs-empty')).toBeTruthy();
    for (let i = 0; i < 3; i++) {
      db.run(
        `INSERT INTO fc_study_plays (uuid, game_uuid, card_uuid, user_answer, position, play_date) VALUES (?, 'old', ?, 'Wrong', ?, ?)`,
        [`w${i}`, c, i + 1, `2026-11-0${i + 1} 10:00:00`],
      );
    }
    mockVersion += 1;
    await view.rerender(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('1 cards');
    await fireEvent.press(screen.getByTestId('fcs-play'));
    const call = mockReplace.mock.calls[0]![0] as { params: { game: string } };
    expect(games.game(call.params.game)).not.toBeNull();
    // a second tap clears the levels again
    await fireEvent.press(screen.getByTestId('fcs-hard'));
    expect(screen.getByTestId('fcs-levels-info')).toHaveTextContent('All levels');
  });

  test('categories are ticked in the sheet: the title shows them, the order ticked is the play order', async () => {
    const { flashcards, games } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    flashcards.addCard(a, 'QA', 'AA');
    flashcards.addCard(b, 'QB', 'AB');
    await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-title')).toHaveTextContent('All categories');
    await fireEvent.press(screen.getByTestId('fcs-cats'));
    await fireEvent.press(screen.getByTestId(`fcs-pick-${b}`));
    await fireEvent.press(screen.getByTestId(`fcs-pick-${a}`));
    await fireEvent.press(screen.getByTestId('fcs-sheet-done'));
    expect(screen.getByTestId('fcs-title')).toHaveTextContent('B+ A');
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('2 cards');
    await fireEvent.press(screen.getByTestId('fcs-play'));
    const call = mockReplace.mock.calls[0]![0] as { params: { game: string } };
    expect(games.gameDecks(call.params.game)).toEqual([b, a]);
  });

  test('«All categories» clears the choice', async () => {
    const { flashcards } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    flashcards.addCard(a, 'QA', 'AA');
    flashcards.addCard(b, 'QB', 'AB');
    await render(wrap(<SetupScreen />));
    await fireEvent.press(screen.getByTestId('fcs-cats'));
    await fireEvent.press(screen.getByTestId(`fcs-pick-${a}`));
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('1 cards');
    await fireEvent.press(screen.getByTestId('fcs-pick-all'));
    expect(screen.getByTestId('fcs-total')).toHaveTextContent('2 cards');
  });

  test('preselect picks the deck and plays it', async () => {
    const { flashcards, games } = setup();
    const a = flashcards.createDeck({ name: 'A' })!;
    const b = flashcards.createDeck({ name: 'B' })!;
    flashcards.addCard(a, 'QA', 'AA');
    flashcards.addCard(b, 'QB', 'AB');
    mockParams = { preselect: b };
    await render(wrap(<SetupScreen />));
    expect(screen.getByTestId('fcs-title')).toHaveTextContent('B');
    await fireEvent.press(screen.getByTestId('fcs-play'));
    const call = mockReplace.mock.calls[0]![0] as { params: { game: string } };
    expect(games.gameDecks(call.params.game)).toEqual([b]);
  });
});

describe('playing', () => {
  test('a whole game: grade a card, then a concept with two sub-cards, ends on the result', async () => {
    const { games, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(within(screen.getByTestId('fcg-question')).getByText('Q1')).toBeTruthy();
    expect(screen.queryByTestId('fcg-answer')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(within(screen.getByTestId('fcg-answer')).getByText('A1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-correct'));

    // la seconda carta: padre sbagliato, poi le due sottocarte
    expect(within(screen.getByTestId('fcg-question')).getByText('Q2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    expect(within(screen.getByTestId('fcg-question')).getByText('q21')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(within(screen.getByTestId('fcg-question')).getByText('q22')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-learnt'));

    // l'ultimo tratto chiude con la pausa dei risultati; si va alla pagina del risultato quando la si chiude
    expect(screen.getByTestId('fcg-checkpoint')).toBeTruthy();
    expect(screen.getByLabelText(/75%/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('fcg-ck-continue'));

    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-result', params: { game } });
    expect(games.tally(game)).toMatchObject({ correct: 3, wrong: 1 });
    expect(games.game(game)!.score).toBe(75);
  });

  test('with checkpoints off the last answer goes straight to the result', async () => {
    const { game } = started();
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    for (const id of ['fcg-correct', 'fcg-correct', 'fcg-correct', 'fcg-correct']) {
      await fireEvent.press(screen.getByTestId('fcg-reveal'));
      await fireEvent.press(screen.getByTestId(id));
    }
    expect(screen.queryByTestId('fcg-checkpoint')).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-result', params: { game } });
  });

  test('the checkpoint offers the boss round for the missed card; winning it, then continuing, ends the game', async () => {
    const { games, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    for (const id of ['fcg-correct', 'fcg-wrong', 'fcg-correct', 'fcg-correct']) {
      await fireEvent.press(screen.getByTestId('fcg-reveal'));
      await fireEvent.press(screen.getByTestId(id));
    }
    expect(screen.getByTestId('fcg-ck-boss')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-ck-boss'));
    expect(within(screen.getByTestId('fcg-boss-prompt')).getByText('Q2')).toBeTruthy();
    expect(screen.queryByTestId('fcg-boss-reveal')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-boss-show'));
    expect(within(screen.getByTestId('fcg-boss-reveal')).getByText('A2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-boss-yes'));
    expect(screen.getByTestId('fcg-boss-result')).toBeTruthy();
    expect(screen.getByText('Boss defeated!')).toBeTruthy();
    // il boss non cambia i voti della partita
    expect(games.tally(game)).toMatchObject({ correct: 3, wrong: 1 });
    await fireEvent.press(screen.getByTestId('fcg-boss-end'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-result', params: { game } });
  });

  test('looking at an earlier card, an arrow on the road goes back to the first card to answer', async () => {
    const { game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent(screen.getByLabelText('Game progress'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 26, x: 0, y: 0 } },
    });
    // on the card to answer there is no arrow
    expect(screen.queryByTestId('fcg-road-back')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    await fireEvent.press(screen.getByTestId('fcg-back'));
    expect(screen.getByTestId('fcg-progress')).toHaveTextContent(/^1/);
    await fireEvent.press(screen.getByTestId('fcg-road-back'));
    expect(screen.getByTestId('fcg-progress')).toHaveTextContent(/^2/);
    expect(screen.queryByTestId('fcg-road-back')).toBeNull();
  });

  test('a card missed in the boss is written as a wrong answer (its level goes down); a right one is not', async () => {
    const { games, game, db, c1 } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    await fireEvent(screen.getByLabelText('Game progress'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 26, x: 0, y: 0 } },
    });
    const before = games.histories().get(`p${c1}`)!;
    expect(before.w).toBe(1);
    // right in the boss: nothing written
    await fireEvent.press(screen.getByTestId('fcg-disc-1'));
    await fireEvent.press(screen.getByTestId('fcg-errors-boss'));
    await fireEvent.press(screen.getByTestId('fcg-boss-show'));
    await fireEvent.press(screen.getByTestId('fcg-boss-yes'));
    await fireEvent.press(screen.getByTestId('fcg-boss-end'));
    expect(games.histories().get(`p${c1}`)!.w).toBe(1);
    // missed in the boss: one more wrong, in a small «boss» game of its own
    await fireEvent.press(screen.getByTestId('fcg-disc-1'));
    await fireEvent.press(screen.getByTestId('fcg-errors-boss'));
    await fireEvent.press(screen.getByTestId('fcg-boss-show'));
    await fireEvent.press(screen.getByTestId('fcg-boss-no'));
    expect(games.histories().get(`p${c1}`)!.w).toBe(2);
    const boss = db.all<{ uuid: string; card_status: string; total_father_words: number }>(
      `SELECT uuid, card_status, total_father_words FROM fc_games WHERE card_status = 'boss'`,
    );
    expect(boss).toHaveLength(1);
    expect(boss[0]!.total_father_words).toBe(1);
    // «again» in the same boss round: a second miss goes into the same small game
    await fireEvent.press(screen.getByTestId('fcg-boss-again'));
    await fireEvent.press(screen.getByTestId('fcg-boss-show'));
    await fireEvent.press(screen.getByTestId('fcg-boss-no'));
    expect(games.histories().get(`p${c1}`)!.w).toBe(3);
    expect(db.all(`SELECT 1 FROM fc_games WHERE card_status = 'boss'`)).toHaveLength(1);
    // the game itself is untouched
    expect(games.tally(game)).toMatchObject({ correct: 0, wrong: 1 });
    // the boss round is not a game: neither in the history, nor in the games and the score of the deck
    expect(games.games().map((g) => g.uuid)).toEqual([game]);
    expect(historyEntries(games)).toHaveLength(1);
    expect([...games.answersByDay().values()]).toEqual([1]);
    expect(games.unfinished()?.game.uuid).toBe(game);
    for (const st of games.deckStats().values()) expect(st.games).toBeLessThanOrEqual(1);
  });

  test('the errors of a stretch offer its boss round again; closing it goes back to the same card', async () => {
    const { games, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    expect(screen.getByTestId('fcg-progress')).toHaveTextContent(/^2/);
    await fireEvent(screen.getByLabelText('Game progress'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 26, x: 0, y: 0 } },
    });
    await fireEvent.press(screen.getByTestId('fcg-disc-1'));
    expect(screen.getAllByTestId('fcg-error-row')).toHaveLength(1);
    expect(screen.getByTestId('fcg-errors-boss')).toHaveTextContent(/Boss round · 1/);
    await fireEvent.press(screen.getByTestId('fcg-errors-boss'));
    expect(screen.queryByTestId('fcg-errors')).toBeNull();
    expect(within(screen.getByTestId('fcg-boss-prompt')).getByText('Q1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-boss-show'));
    await fireEvent.press(screen.getByTestId('fcg-boss-yes'));
    await fireEvent.press(screen.getByTestId('fcg-boss-end'));
    expect(screen.queryByTestId('fcg-boss-prompt')).toBeNull();
    expect(screen.getByTestId('fcg-progress')).toHaveTextContent(/^2/);
    // the replay does not change the game's votes
    expect(games.tally(game)).toMatchObject({ correct: 0, wrong: 1 });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('a replay: the cards right in the previous game are locked and dimmed, or hidden from the gear', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Lists' })!;
    const father = s.flashcards.addCard(deck, 'List in memory', 'a list')!;
    s.flashcards.addSubcard(father, 'add to the end', 'append');
    s.flashcards.addSubcard(father, 'remove the last', 'pop');
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    for (const p of s.games.ensurePosition(r.game, 1)!) {
      const kid = !!p.child_uuid;
      s.games.grade(r.game, 1, (p.child_uuid ?? p.card_uuid)!, kid, kid ? 'wrong' : 'correct');
    }
    s.games.conclude(r.game);
    const rr = s.games.retry(r.game);
    if (rr.kind !== 'started') throw new Error('no replay');
    const [carriedPlay] = s.games.ensurePosition(rr.game, 1)!;
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game: rr.game, position: '1' };
    const view = await render(wrap(<GameScreen />));
    // the father, right last time: shown dimmed, with no verdict to change
    expect(screen.getByTestId(`fcg-dim-${carriedPlay!.uuid}`)).toBeTruthy();
    expect(screen.getByTestId(`fcg-carried-${carriedPlay!.uuid}`)).toHaveTextContent(
      /Right in the previous game/,
    );
    expect(screen.queryByTestId(`fcg-verdict-${carriedPlay!.uuid}`)).toBeNull();
    // the first card to answer is the first sub-card
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('add to the end');
    await view.unmount();

    mockPrefs = { fcCheckpoint: 0, fcSounds: false, fcHideCarried: true };
    await render(wrap(<GameScreen />));
    expect(screen.queryByTestId(`fcg-dim-${carriedPlay!.uuid}`)).toBeNull();
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('add to the end');
    expect(screen.getByTestId('fcg-figli')).toBeTruthy();
  });

  test('«Type the answer»: a field instead of the veil, a lenient check and the suggested verdict', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Words' })!;
    s.flashcards.addCard(deck, 'ricevere', 'receive');
    s.flashcards.addCard(deck, 'casa', 'house');
    s.flashcards.addCard(deck, 'long', 'x'.repeat(80));
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    mockPrefs = { fcCheckpoint: 0, fcSounds: false, fcTyping: true };
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.queryByTestId('fcg-reveal')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('fcg-typed-input'), 'recieve');
    await fireEvent.press(screen.getByTestId('fcg-typed-check'));
    expect(screen.getByTestId('fcg-typed-verdict')).toHaveTextContent(
      /Almost! It's receive: counted as right/,
    );
    expect(screen.getByTestId('fcg-answer')).toBeTruthy();
    expect(screen.getByTestId('fcg-correct-suggested')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    // a wrong one suggests «wrong»
    await fireEvent.changeText(screen.getByTestId('fcg-typed-input'), 'home');
    await fireEvent(screen.getByTestId('fcg-typed-input'), 'submitEditing');
    expect(screen.getByTestId('fcg-typed-verdict')).toHaveTextContent(/Not quite: it's house/);
    expect(screen.getByTestId('fcg-wrong-suggested')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    // a long answer keeps the veil
    expect(screen.getByTestId('fcg-reveal')).toBeTruthy();
    expect(screen.queryByTestId('fcg-typed-input')).toBeNull();
    const plays = [1, 2].map((p) => s.games.plays(r.game, p)[0]!.user_answer);
    expect(plays).toEqual(['Correct', 'Wrong']);
  });

  test('a card with sub-cards: all of them one under the other, with the bar of dots, like the website', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game, position: '2' };
    await render(wrap(<GameScreen />));
    const plays = games.plays(game, 2);
    expect(plays).toHaveLength(3);
    // the father and both sub-cards at once
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('Q2');
    const [, p21, p22] = plays;
    expect(screen.getByTestId(`fcg-question-${p21!.uuid}`)).toHaveTextContent('q21');
    expect(screen.getByTestId(`fcg-question-${p22!.uuid}`)).toHaveTextContent('q22');
    expect(screen.getByTestId('fcg-figli-2')).toBeTruthy();
    // revealing a sub-card further down moves the game there: it is the one answered now
    await fireEvent.press(screen.getByTestId(`fcg-reveal-${p22!.uuid}`));
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('q22');
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    // q22 stays in its place with its verdict; the father is again the one to answer
    expect(screen.getByTestId(`fcg-verdict-${p22!.uuid}`)).toHaveTextContent(/Correct/i);
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('Q2');
    expect(screen.getByTestId('fcg-figli-1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    // one card left: the bar stays, with the answered cards dimmed (as asked on 20/12/2026)
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('q21');
    expect(screen.getByTestId('fcg-figli')).toBeTruthy();
    expect(screen.getByTestId('fcg-figli-2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(games.plays(game, 2).every((p) => p.user_answer)).toBe(true);
  });

  test('after a stack of sub-cards, the next one opens from its top; inside a stack the page stays where it is', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Two stacks' })!;
    for (const q of ['P1', 'P2']) {
      const father = s.flashcards.addCard(deck, q, 'A')!;
      s.flashcards.addSubcard(father, `${q}a`, 'a');
      s.flashcards.addSubcard(father, `${q}b`, 'b');
    }
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    const scrollTo = (ScrollView as unknown as { prototype: { scrollTo: jest.Mock } }).prototype
      .scrollTo;
    const toTop = () => scrollTo.mock.calls.filter(([o]) => o.y === 0).length;
    scrollTo.mockClear();
    for (const q of ['P1', 'P1a']) {
      expect(screen.getByTestId('fcg-question')).toHaveTextContent(q);
      await fireEvent.press(screen.getByTestId('fcg-reveal'));
      await fireEvent.press(screen.getByTestId('fcg-correct'));
    }
    expect(toTop()).toBe(0);
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(screen.getByTestId('fcg-question')).toHaveTextContent('P2');
    expect(toTop()).toBe(1);
    // and going back to the cards before
    await fireEvent.press(screen.getByTestId('fcg-back'));
    expect(toTop()).toBe(2);
  });

  test('a level change shows the word and the level before → after, like the website', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Levels' })!;
    s.flashcards.addCard(deck, 'Q1', 'A1');
    // two earlier games, both wrong: «To learn»; a third wrong makes it «Hard»
    for (let k = 0; k < 2; k++) {
      const old = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
      if (old.kind !== 'started') throw new Error('empty');
      s.games.ensurePosition(old.game, 1);
      s.games.grade(old.game, 1, s.games.plays(old.game, 1)[0]!.card_uuid!, false, 'wrong');
      s.games.conclude(old.game);
    }
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    const toast = screen.getByTestId('fcg-toast');
    expect(toast).toHaveTextContent(/Marked as hard · Q1/);
    expect(within(toast).getByTestId('fcg-toast-extra')).toHaveTextContent(/To learn.*→.*Hard/i);
  });

  test('three right answers in a row celebrate the streak with a toast', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Streak' })!;
    for (let i = 1; i <= 5; i++) s.flashcards.addCard(deck, `Q${i}`, `A${i}`);
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    mockPrefs = { fcCheckpoint: 0, fcSounds: false };
    mockParams = { game: r.game, position: '1' };
    await render(wrap(<GameScreen />));
    for (let i = 0; i < 3; i++) {
      expect(screen.queryByTestId('fcg-toast')).toBeNull();
      await fireEvent.press(screen.getByTestId('fcg-reveal'));
      await fireEvent.press(screen.getByTestId('fcg-correct'));
    }
    expect(within(screen.getByTestId('fcg-toast')).getByText(/on fire/i)).toBeTruthy();
    expect(screen.getByTestId('fcg-streak')).toBeTruthy();
  });

  test('the gear opens the settings with the checkpoint steps', async () => {
    const { game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-gear'));
    expect(screen.getByTestId('fcg-settings')).toBeTruthy();
    expect(screen.getByTestId('fcg-ck-step-25')).toBeTruthy();
    expect(screen.getByTestId('fcg-sounds')).toBeTruthy();
    // la lettura ad alta voce: mai, al tocco, automatica
    expect(screen.getByTestId('fcg-read-mode-click').props.accessibilityState.selected).toBe(true);
  });

  test('the reading volume: a step is saved, used at once and heard', async () => {
    const { game } = started();
    mockParams = { game, position: '1' };
    mockPrefs = { ...mockPrefs, fcReadVolume: 1 };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-gear'));
    expect(screen.getByTestId('fcg-read-volume-1').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('fcg-read-volume-0.5'));
    expect(mockUpdateLocal).toHaveBeenCalledWith({ fcReadVolume: 0.5 });
    expect(mockVolume).toHaveBeenCalledWith(0.5);
    expect(mockSpeak).toHaveBeenCalledWith('Reading volume', expect.any(String), { once: true });
  });

  test('«Automatic» reading reads the question when it appears and the answer when it is revealed', async () => {
    const { game } = started();
    mockPrefs = { ...mockPrefs, fcReadMode: 'auto' };
    mockRead.mockClear();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(mockRead).toHaveBeenLastCalledWith([expect.objectContaining({ text: 'Q1' })]);
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(mockRead).toHaveBeenLastCalledWith([expect.objectContaining({ text: 'A1' })]);
  });

  test('a recorded audio plays from the question; the answer one shows after the reveal', async () => {
    const { db, c1, game } = started();
    db.run('UPDATE fc_study_cards SET question_audio = ?, answer_audio = ? WHERE uuid = ?', [
      'q1.m4a',
      'a1.m4a',
      c1,
    ]);
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('fcg-question-audio')).toBeTruthy();
    expect(screen.queryByTestId('fcg-answer-audio')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    expect(screen.getByTestId('fcg-answer-audio')).toBeTruthy();
  });

  test('concluding early asks first, then shows the result', async () => {
    const { games, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-wrong'));
    await fireEvent.press(screen.getByTestId('fcg-conclude'));
    await fireEvent.press(screen.getByTestId('fcg-conclude-no'));
    expect(screen.queryByTestId('fcg-conclude-yes')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('fcg-conclude'));
    await fireEvent.press(screen.getByTestId('fcg-conclude-yes'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/fc-result', params: { game } });
    expect(games.game(game)!.score).toBe(0);
  });

  test('the star marks the card as a favourite; the verdict of a graded sub-card can be changed', async () => {
    const { games, study, c1, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-favorite'));
    expect(study.isFavorite(c1)).toBe(true);
    expect(screen.getByTestId('fcg-favorite').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    // mentre si gioca le risposte date non si vedono sotto la carta nuova
    const first = games.plays(game, 1)[0]!;
    expect(screen.queryByTestId(`fcg-verdict-${first.uuid}`)).toBeNull();
    // tornando alla posizione finita, il verdetto si può cambiare
    await fireEvent.press(screen.getByTestId('fcg-back'));
    expect(first.user_answer).toBe('Correct');
    await fireEvent.press(screen.getByTestId(`fcg-verdict-${first.uuid}`));
    expect(games.plays(game, 1)[0]!.user_answer).toBe('Wrong');
  });

  test('an answered card shows its level and where it came from; the verdict changed, the level follows', async () => {
    const { games, game, c1 } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, c1, false, 'correct');
    const id = games.plays(game, 1)[0]!.uuid;
    mockParams = { game, position: '2' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-back'));
    expect(screen.getByTestId(`fcg-prev-level-${id}`)).toHaveTextContent('Seems easy');
    expect(screen.getByTestId(`fcg-prev-moved-${id}`)).toHaveTextContent('New→Seems easy');
    await fireEvent.press(screen.getByTestId(`fcg-verdict-${id}`));
    expect(screen.getByTestId(`fcg-prev-level-${id}`)).toHaveTextContent('To learn');
    expect(screen.getByTestId(`fcg-prev-moved-${id}`)).toHaveTextContent('New→To learn');
  });

  test('like the website: the pencil edits the card, «Back» goes to the previous position, the deck colour leads', async () => {
    const { flashcards, games, deck, c1, game } = started();
    flashcards.updateDeck(deck, { color: '#FF9500' });
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(games.accentAt(game, 1)).toBe('#FF9500');
    // in prima posizione non c'è niente prima
    expect(screen.queryByTestId('fcg-back')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcg-edit'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { id: c1 } });
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(within(screen.getByTestId('fcg-question')).getByText('Q2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-back'));
    // la prima è già votata: si vede col suo verdetto e il tasto «Avanti»
    expect(screen.getByTestId('fcg-next')).toBeTruthy();
    // and on it too: the star and the pencil
    const first = games.plays(game, 1)[0]!;
    mockPush.mockClear();
    await fireEvent.press(screen.getByTestId(`fcg-prev-edit-${first.uuid}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-card', params: { id: c1 } });
    await fireEvent.press(screen.getByTestId(`fcg-prev-favorite-${first.uuid}`));
    expect(
      screen.getByTestId(`fcg-prev-favorite-${first.uuid}`).props.accessibilityState.selected,
    ).toBe(true);
  });

  test('with the answer shown, the next card waits behind (the swipe preview)', async () => {
    const { game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.queryAllByText('Q2')).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    // la seconda carta c'è già, dietro, senza aver creato la sua posizione
    expect(screen.getAllByText('Q2').length).toBeGreaterThan(0);
  });

  test('resuming a position behind the first open one jumps to the open one', async () => {
    const { games, game } = started();
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-reveal'));
    await fireEvent.press(screen.getByTestId('fcg-correct'));
    expect(games.firstUnanswered(game)).toBe(2);
    expect(screen.getByTestId('fcg-progress')).toBeTruthy();
  });
});

describe('result and history', () => {
  test('tapping a game opens its details, with the mistakes button that opens the result on the mistakes', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'wrong');
    games.conclude(game);
    await render(wrap(<HistoryScreen />));
    expect(screen.queryByTestId(`fch-errors-${game}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`fch-game-${game}`));
    await fireEvent.press(screen.getByTestId(`fch-errors-${game}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-result',
      params: { game, errors: '1' },
    });
  });
  test('the details list each review: open it, or delete one left half way', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'wrong');
    games.ensurePosition(game, 2);
    games.grade(game, 2, games.plays(game, 2).find((p) => p.card_uuid)!.card_uuid!, false, 'wrong');
    games.conclude(game);
    const r = games.retry(game) as { kind: 'started'; game: string };
    games.ensurePosition(r.game, 1);
    games.grade(r.game, 1, games.plays(r.game, 1)[0]!.card_uuid!, false, 'correct');
    await render(wrap(<HistoryScreen />));
    expect(screen.queryByTestId(`fch-retries-${game}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`fch-game-${game}`));
    await fireEvent.press(screen.getByTestId(`fch-retry-${r.game}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-game',
      params: { game: r.game, position: expect.any(String) },
    });
    await fireEvent.press(screen.getByTestId(`fch-retry-del-${r.game}`));
    expect(games.game(r.game)).toBeNull();
    expect(screen.queryByTestId(`fch-retry-${r.game}`)).toBeNull();
    expect(games.game(game)).not.toBeNull();
  });
  /** Gioca tutte le posizioni di una partita: sbagliate le prime `wrongs`, giuste le altre; poi la conclude. */
  function playAll(games: ReturnType<typeof setup>['games'], game: string, wrongs: number): void {
    for (let pos = 1; pos <= games.totalPositions(game); pos++) {
      for (const p of games.ensurePosition(game, pos)!)
        games.grade(
          game,
          pos,
          (p.card_uuid ?? p.child_uuid)!,
          !!p.child_uuid,
          pos <= wrongs ? 'wrong' : 'correct',
        );
    }
    games.conclude(game);
  }
  function plain(n: number) {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Plain' })!;
    for (let i = 0; i < n; i++) s.flashcards.addCard(deck, `Q${i}`, `A${i}`);
    const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    return { games: s.games, game: r.game };
  }
  test('mistakes left: a label says how many, and "Fix N mistakes" starts a review from the last step', async () => {
    const { games, game } = plain(4);
    playAll(games, game, 2);
    mockPush.mockClear();
    await render(wrap(<HistoryScreen />));
    expect(screen.getByTestId(`fch-plate-${game}`)).toHaveTextContent(/2 mistakes to fix/);
    expect(screen.queryByTestId(`fch-gold-${game}`)).toBeNull();
    expect(screen.queryByTestId(`fch-fix-${game}`)).toBeNull(); // il tasto sta nel dettaglio
    await fireEvent.press(screen.getByTestId(`fch-game-${game}`));
    expect(screen.getByTestId(`fch-road-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fch-fix-${game}`));
    const call = mockPush.mock.calls.at(-1)![0] as { pathname: string; params: { game: string } };
    expect(call.pathname).toBe('/fc-game');
    expect(games.game(call.params.game)!.parent_uuid).toBe(game);
  });
  test('a game won by reviews is gold: star badge, plate, and no more fix button', async () => {
    const { games, game } = plain(3);
    playAll(games, game, 1);
    const r = games.retry(game) as { kind: 'started'; game: string };
    playAll(games, r.game, 0);
    await render(wrap(<HistoryScreen />));
    expect(screen.getByTestId(`fch-gold-${game}`)).toHaveTextContent('100%');
    expect(screen.getByTestId(`fch-plate-${game}`)).toHaveTextContent(/Taken to 100% in 1 review/);
    await fireEvent.press(screen.getByTestId(`fch-game-${game}`));
    expect(screen.queryByTestId(`fch-fix-${game}`)).toBeNull();
    expect(screen.getByTestId(`fch-road-${game}`)).toBeTruthy();
  });
  test('the dates button opens a from/to range and the list follows it', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    games.conclude(game);
    await render(wrap(<HistoryScreen />));
    expect(screen.queryByTestId('fch-from')).toBeNull();
    await fireEvent.press(screen.getByTestId('fch-dates'));
    expect(screen.getByTestId('fch-from')).toBeTruthy();
    expect(screen.getByTestId('fch-to')).toBeTruthy();
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-period-7'));
    expect(screen.queryByTestId('fch-from')).toBeNull();
  });
  test('tapping a review row opens its answer; tapping again closes it', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Open' })!;
    flashcards.addCard(deck, 'Capital of Italy', 'Rome');
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    const p = games.ensurePosition(r.game, 1)!;
    games.grade(r.game, 1, p[0]!.card_uuid!, false, 'wrong');
    games.conclude(r.game);
    mockParams = { game: r.game };
    await render(wrap(<ResultScreen />));
    const row = `fcr-open-${games.plays(r.game, 1)[0]!.uuid}`;
    // come sul sito la risposta è già scritta sotto la domanda; toccando la carta si apre il visore
    expect(screen.getByText('Rome')).toBeTruthy();
    expect(screen.queryByTestId('fcr-viewer')).toBeNull();
    await fireEvent.press(screen.getByTestId(row));
    expect(screen.getByTestId('fcr-viewer')).toBeTruthy();
  });
  test('result like the website: the stats row, the resume pill, the edit pencil and the page jump', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Maths' })!;
    flashcards.addCard(deck, 'One', 'Uno');
    flashcards.addCard(deck, 'Two', 'Due');
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    const p = games.ensurePosition(r.game, 1)!;
    games.grade(r.game, 1, p[0]!.card_uuid!, false, 'correct');
    mockParams = { game: r.game };
    await render(wrap(<ResultScreen />));
    expect(screen.getByTestId('fcr-pages')).toHaveTextContent(/^1 \/ 2/);
    expect(screen.getByText('Maths')).toBeTruthy();
    // la partita non è finita: si riprende dalla seconda
    await fireEvent.press(screen.getByTestId('fcr-continue'));
    expect(mockReplace).toHaveBeenLastCalledWith({
      pathname: '/fc-game',
      params: { game: r.game, position: '2' },
    });
    const play = games.plays(r.game, 1)[0]!;
    await fireEvent.press(screen.getByTestId(`fcr-edit-${play.uuid}`));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/fc-card',
      params: { id: play.card_uuid },
    });
    await fireEvent.press(screen.getByTestId('fcr-jump-1'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/fc-game',
      params: { game: r.game, position: '1' },
    });
  });

  test('the full-screen viewer flips a card, goes next and closes', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'View' })!;
    flashcards.addCard(deck, 'First question', 'First answer');
    flashcards.addCard(deck, 'Second question', 'Second answer');
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    for (const pos of [1, 2]) {
      const p = games.ensurePosition(r.game, pos)!;
      games.grade(r.game, pos, p[0]!.card_uuid!, false, 'correct');
    }
    games.conclude(r.game);
    mockParams = { game: r.game };
    await render(wrap(<ResultScreen />));
    expect(screen.queryByTestId('fcr-viewer')).toBeNull();
    await fireEvent.press(screen.getByTestId('fcr-browse'));
    expect(screen.getByTestId('fcr-viewer-count')).toHaveTextContent('1 / 2');
    expect(screen.getByTestId('fcr-viewer-question')).toHaveTextContent('First question');
    await fireEvent.press(screen.getByTestId('fcr-viewer-card'));
    expect(screen.getByTestId('fcr-viewer-answer')).toHaveTextContent('First answer');
    await fireEvent.press(screen.getByTestId('fcr-viewer-next'));
    expect(screen.getByTestId('fcr-viewer-count')).toHaveTextContent('2 / 2');
    expect(screen.getByTestId('fcr-viewer-question')).toHaveTextContent('Second question');
    await fireEvent.press(screen.getByTestId('fcr-viewer-prev'));
    expect(screen.getByTestId('fcr-viewer-count')).toHaveTextContent('1 / 2');
    await fireEvent.press(screen.getByTestId('fcr-viewer-close'));
    expect(screen.queryByTestId('fcr-viewer')).toBeNull();
  });
  test('levels in this game: moved up / down, before → after, and «play the ones that went down»', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Levels' })!;
    const cards = ['Alpha', 'Beta', 'Gamma'].map((q) => flashcards.addCard(deck, q, 'x')!);
    const play = (answers: ('correct' | 'wrong')[]) => {
      const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
      if (r.kind !== 'started') throw new Error('empty');
      answers.forEach((a, i) => {
        const p = games.ensurePosition(r.game, i + 1)!;
        games.grade(r.game, i + 1, p[0]!.card_uuid!, false, a);
      });
      games.conclude(r.game);
      return r.game;
    };
    // Alpha always right, Beta and Gamma always wrong: three games
    for (let k = 0; k < 3; k++) play(['correct', 'wrong', 'wrong']);
    // now Alpha is missed (down) and Gamma is right (up: it was hard)
    const game = play(['wrong', 'wrong', 'correct']);
    const changes = games.levelChanges(game);
    expect(changes.map((c) => [c.target, c.up])).toEqual([
      [cards[0], false],
      [cards[2], true],
    ]);
    mockParams = { game };
    await render(wrap(<ResultScreen />));
    expect(screen.getByTestId('fcr-levels-up')).toHaveTextContent(/Moved up\s*1/);
    expect(screen.getByTestId('fcr-levels-down')).toHaveTextContent(/Moved down\s*1/);
    expect(screen.getByTestId(`fcr-level-${cards[0]}`)).toHaveTextContent(/Alpha.*Easy.*→.*Tricky/);
    await fireEvent.press(screen.getByTestId('fcr-levels-play'));
    const review = games.games().find((g) => g.parent_uuid === game)!;
    expect(games.totalPositions(review.uuid)).toBe(1);
    expect(mockReplace).toHaveBeenLastCalledWith({
      pathname: '/fc-game',
      params: { game: review.uuid, position: '1' },
    });
  });

  test('levels in this game: to learn → tricky is a step up; right is never «down», missed never «up»', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Levels' })!;
    const cards = ['Alpha', 'Beta', 'Gamma'].map((q) => flashcards.addCard(deck, q, 'x')!);
    const answer = (game: string, answers: string[]) => {
      answers.forEach((a, i) => {
        const p = games.ensurePosition(game, i + 1)!;
        const ok = a === 'all wrong' ? false : a[cards.indexOf(p[0]!.card_uuid!)] === 'C';
        games.grade(game, i + 1, p[0]!.card_uuid!, false, ok ? 'correct' : 'wrong');
      });
      games.conclude(game);
      return game;
    };
    const start = () => {
      const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
      if (r.kind !== 'started') throw new Error('empty');
      return r.game;
    };
    const review = (g: string) => {
      const r = games.retry(g);
      if (r.kind !== 'started') throw new Error('empty');
      return r.game;
    };
    answer(start(), Array(3).fill('all wrong'));
    // to learn → tricky, by a right answer: up
    const first = answer(start(), Array(3).fill('CWW'));
    expect(games.levelChanges(first)).toEqual([
      expect.objectContaining({
        target: cards[0],
        before: 'da_imparare',
        after: 'insidiosa',
        up: true,
      }),
    ]);
    mockParams = { game: first };
    await render(wrap(<ResultScreen />));
    expect(screen.getByTestId('fcr-levels-up')).toHaveTextContent(/Moved up\s*1/);
    expect(screen.getByTestId('fcr-levels-down')).toHaveTextContent(/Moved down\s*0/);
    expect(screen.queryByTestId('fcr-levels-play')).toBeNull();
    // two mistakes, then right: the level goes to «hard», but a right answer is not a step down
    const second = answer(start(), Array(3).fill('CCC'));
    expect(games.levelOfCard(cards[1]!, false)).toBe('difficile');
    expect(games.levelChanges(second).filter((c) => !c.up)).toEqual([]);

    // one mistake in a game and two in its reviews: the third mistake is not a step up
    const other = flashcards.addCard(deck, 'Delta', 'x')!;
    const only = games.start({
      decks: [deck],
      status: 'all',
      order: 'in_order',
      levels: ['nuova'],
    });
    if (only.kind !== 'started') throw new Error('empty');
    const g1 = answer(only.game, ['all wrong']);
    const g2 = answer(review(g1), ['all wrong']);
    const g3 = answer(review(g2), ['all wrong']);
    expect(games.levelOfCard(other, false)).toBe('insidiosa');
    expect(games.levelChanges(g3)).toEqual([]);
  });

  test('a long review shows 20 cards and loads more on request', async () => {
    const { flashcards, games } = setup();
    const deck = flashcards.createDeck({ name: 'Big' })!;
    for (let i = 0; i < 25; i++) flashcards.addCard(deck, `Q${i}`, `A${i}`);
    const r = games.start({ decks: [deck], status: 'all', order: 'in_order' });
    if (r.kind !== 'started') throw new Error('empty');
    for (let pos = 1; pos <= 25; pos++) {
      const p = games.ensurePosition(r.game, pos)!;
      games.grade(r.game, pos, p[0]!.card_uuid!, false, 'correct');
    }
    games.conclude(r.game);
    mockParams = { game: r.game };
    await render(wrap(<ResultScreen />));
    expect(screen.getAllByText(/^Q\d+$/)).toHaveLength(20);
    expect(screen.getByTestId('fcr-more')).toHaveTextContent(/5 left/);
    await fireEvent.press(screen.getByTestId('fcr-more'));
    expect(screen.getAllByText(/^Q\d+$/)).toHaveLength(25);
    expect(screen.queryByTestId('fcr-more')).toBeNull();
  });
  test('result opened with errors=1 starts on the wrong ones', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    games.ensurePosition(game, 2);
    const p2 = games.plays(game, 2).find((p) => p.card_uuid)!;
    games.grade(game, 2, p2.card_uuid!, false, 'wrong');
    games.conclude(game);
    mockParams = { game, errors: '1' };
    await render(wrap(<ResultScreen />));
    expect(screen.queryByTestId(`fcr-verdict-${games.plays(game, 1)[0]!.uuid}`)).toBeNull();
    expect(screen.getByTestId(`fcr-verdict-${p2.uuid}`)).toBeTruthy();
  });
  test('result shows score, tally, retries the wrong ones and changes a verdict', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    games.ensurePosition(game, 2);
    const father2 = games.plays(game, 2).find((p) => p.card_uuid)!;
    games.grade(game, 2, father2.card_uuid!, false, 'wrong');
    for (const k of games.plays(game, 2).filter((p) => p.child_uuid)) {
      games.grade(game, 2, k.child_uuid!, true, 'correct');
    }
    games.conclude(game);
    mockParams = { game };
    await render(wrap(<ResultScreen />));
    expect(screen.getByTestId('fcr-score')).toHaveTextContent('75%');
    expect(screen.getByTestId('fcr-correct')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('fcr-only-wrong'));
    expect(screen.queryByTestId(`fcr-verdict-${games.plays(game, 1)[0]!.uuid}`)).toBeNull();
    expect(screen.getByTestId(`fcr-verdict-${father2.uuid}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('fcr-retry'));
    const call = mockReplace.mock.calls[0]![0] as { pathname: string; params: { game: string } };
    expect(call.pathname).toBe('/fc-game');
    expect(games.game(call.params.game)!.parent_uuid).toBe(game);

    await fireEvent.press(screen.getByTestId(`fcr-verdict-${father2.uuid}`));
    expect(games.tally(game).wrong).toBe(0);
    expect(games.game(game)!.score).toBe(100);
  });

  test('result shows the road to 100% and opens another step', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'wrong');
    games.conclude(game);
    mockParams = { game };
    await render(wrap(<ResultScreen />));
    expect(screen.getByTestId('fcr-road-title')).toBeTruthy();
    expect(screen.getByTestId('fcr-road-0')).toBeTruthy();
    expect(screen.queryByTestId('fcr-compare')).toBeNull(); // nessuna partita prima
  });

  test('result of a game that does not exist says so', async () => {
    setup();
    mockParams = { game: 'nope' };
    await render(wrap(<ResultScreen />));
    expect(screen.getByText(/not found/i)).toBeTruthy();
  });

  test('history like the website: the game to pick up again, the play button, filter chips and the numbers', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    await render(wrap(<HistoryScreen />));
    // lasciata a metà: in cima, da riprendere
    await fireEvent.press(screen.getByTestId(`fch-resume-card-${game}`));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/fc-game',
      params: { game, position: '2' },
    });
    expect(screen.getByTestId('fch-summary')).toHaveTextContent(/Games1/);
    await fireEvent.press(screen.getByTestId('fch-play'));
    expect(mockPush).toHaveBeenLastCalledWith('/fc-setup');
    // un filtro acceso diventa una pastiglia che lo toglie
    await fireEvent.press(screen.getByTestId('fch-filters'));
    await fireEvent.press(screen.getByTestId('fch-f-sort-errors'));
    await fireEvent.press(screen.getByTestId('fch-filters-done'));
    await fireEvent.press(screen.getByTestId('fch-chip-sort'));
    expect(screen.queryByTestId('fch-chip-sort')).toBeNull();
  });

  test('history lists the game, opens it and deletes it', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    games.conclude(game);
    await render(wrap(<HistoryScreen />));
    // la partita è a metà (resta la seconda carta): toccandola si apre, «Riprendi» riparte dalla posizione aperta
    await fireEvent.press(screen.getByTestId(`fch-game-${game}`));
    await fireEvent.press(screen.getByTestId(`fch-resume-${game}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-game',
      params: { game, position: '2' },
    });
    // il tasto rosso dello swipe chiede la stessa conferma
    await fireEvent.press(screen.getByTestId(`fch-swipe-${game}-del`));
    expect(screen.getByTestId(`fch-del-yes-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`fch-del-yes-${game}`));
    expect(games.game(game)).toBeNull();
    expect(screen.getByTestId('fch-empty')).toBeTruthy();
  });
});

describe('cards added after the start', () => {
  test('resuming asks about them: yes joins them at the end, no keeps the game as is', async () => {
    const { flashcards, games, deck, game } = started();
    flashcards.addCard(deck, 'Q3', 'A3');
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.getByTestId('fcg-nc-title')).toHaveTextContent('You added 1 card');
    expect(screen.getByText('Q3')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcg-nc-yes'));
    expect(games.totalPositions(game)).toBe(3);
    expect(screen.queryByTestId('fcg-nc-title')).toBeNull();
    expect(screen.getByTestId('fcg-question')).toBeTruthy();
  });
  test('no keeps the sequence and does not ask again for the same cards', async () => {
    const { flashcards, games, deck, game } = started();
    flashcards.addCard(deck, 'Q3', 'A3');
    mockParams = { game, position: '1' };
    await render(wrap(<GameScreen />));
    await fireEvent.press(screen.getByTestId('fcg-nc-no'));
    expect(games.totalPositions(game)).toBe(2);
    expect(games.newCards(game)).toEqual([]);
  });
  test('nc=1 skips the question', async () => {
    const { flashcards, deck, game } = started();
    flashcards.addCard(deck, 'Q3', 'A3');
    mockParams = { game, position: '1', nc: '1' };
    await render(wrap(<GameScreen />));
    expect(screen.queryByTestId('fcg-nc-title')).toBeNull();
  });
});

describe('history filters', () => {
  test('the filter panel narrows the list and the summary follows', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'wrong');
    games.conclude(game);
    await render(wrap(<HistoryScreen />));
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
    expect(screen.getByTestId('fch-summary')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-filters'));
    await fireEvent.press(screen.getByTestId('fch-f-kind-1')); // solo imparate: nessuna
    expect(screen.queryByTestId(`fch-game-${game}`)).toBeNull();
    expect(screen.getByTestId('fch-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-f-kind-any'));
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-f-sort-errors'));
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
  });
});

describe('history: pick up again and the subject select', () => {
  test('a paused game stays in "Pick up again" whatever the filters and the view', async () => {
    const { games, game } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    await render(wrap(<HistoryScreen />));
    await fireEvent.press(screen.getByTestId('fch-filters'));
    await fireEvent.press(screen.getByTestId('fch-f-kind-1')); // nessuna partita in elenco…
    await fireEvent.press(screen.getByTestId('fch-filters-done'));
    expect(screen.queryByTestId(`fch-game-${game}`)).toBeNull();
    expect(screen.getByTestId(`fch-resume-card-${game}`)).toBeTruthy(); // …ma resta da riprendere
    await fireEvent.press(screen.getByTestId('fch-view-subjects'));
    expect(screen.getByTestId(`fch-resume-card-${game}`)).toBeTruthy();
  });

  test('"Pick up again" shows only the games of the chosen period (30 d by default)', async () => {
    const { games, game, db } = started();
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    // the game was started two months ago
    const old = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    db.run('UPDATE fc_games SET game_date = ? WHERE uuid = ?', [`${old} 10:00:00`, game]);
    // not offered on the study page / home any more (only the last 30 days)
    expect(games.unfinished()).toBeNull();
    await render(wrap(<HistoryScreen />));
    expect(screen.queryByTestId(`fch-resume-card-${game}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fch-period-90'));
    expect(screen.getByTestId(`fch-resume-card-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-period-7'));
    expect(screen.queryByTestId(`fch-resume-card-${game}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fch-period-0'));
    expect(screen.getByTestId(`fch-resume-card-${game}`)).toBeTruthy();
  });

  test('the subject filter is a select that opens the deck tree', async () => {
    const { games, game, deck, flashcards } = started();
    const other = flashcards.createDeck({ name: 'Other' })!;
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    games.conclude(game);
    await render(wrap(<HistoryScreen />));
    await fireEvent.press(screen.getByTestId('fch-filters'));
    expect(screen.getByTestId('fch-f-subject-text')).toHaveTextContent('All subjects');
    expect(screen.queryByTestId('fch-f-subject-list')).toBeNull();
    await fireEvent.press(screen.getByTestId('fch-f-subject'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${other}`));
    expect(screen.queryByTestId('fch-f-subject-list')).toBeNull();
    expect(screen.getByTestId('fch-f-subject-text')).toHaveTextContent('Other');
    expect(screen.queryByTestId(`fch-game-${game}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('fch-f-subject'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${deck}`));
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fch-f-subject'));
    await fireEvent.press(screen.getByTestId('deck-pick-root'));
    expect(screen.getByTestId('fch-f-subject-text')).toHaveTextContent('All subjects');
  });
});

describe('history: activity and subjects', () => {
  test('the activity chart shows today; the Subjects view lists played and untouched subjects', async () => {
    const { games, game, flashcards } = started();
    flashcards.createDeck({ name: 'Untouched' });
    const other = flashcards.createDeck({ name: 'Other' })!;
    flashcards.addCard(other, 'Qo', 'Ao');
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    await render(wrap(<HistoryScreen />));
    expect(screen.getByTestId('fch-activity')).toBeTruthy();
    expect(screen.getByTestId('fch-activity-bar-0')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('fch-view-subjects'));
    expect(screen.getByTestId('fch-filters')).toBeTruthy();
    // Maths was played; Other has cards but no answers; "Untouched" has no cards, so it is hidden
    expect(screen.getByTestId('fch-subjects-summary')).toHaveTextContent(/^1 of 2 subjects/);
    // (la partita a metà resta anche qui, in «Da riprendere»: si guarda solo l'elenco delle materie)
    const list = within(screen.getByTestId('fch-subjects'));
    expect(list.getByText('Maths')).toBeTruthy();
    expect(list.getByText('Other')).toBeTruthy();
    expect(list.queryByText('Untouched')).toBeNull();
  });

  test('tapping a played subject goes to its games; Play on an untouched one opens the game setup', async () => {
    const { games, game, deck, flashcards } = started();
    const other = flashcards.createDeck({ name: 'Other' })!;
    flashcards.addCard(other, 'Qo', 'Ao');
    games.ensurePosition(game, 1);
    games.grade(game, 1, games.plays(game, 1)[0]!.card_uuid!, false, 'correct');
    await render(wrap(<HistoryScreen />));
    await fireEvent.press(screen.getByTestId('fch-view-subjects'));
    await fireEvent.press(screen.getByTestId(`fch-subject-play-${other}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-setup', params: { preselect: other } });
    await fireEvent.press(screen.getByTestId(`fch-subject-main-${deck}`));
    // back on the games view, filtered by Maths: the game is there
    expect(screen.getByTestId(`fch-game-${game}`)).toBeTruthy();
    expect(screen.getByTestId('fch-filters')).toBeTruthy();
  });
});

describe('statistics screen', () => {
  test('shows totals, streak, goal and changes the goal', async () => {
    const s = started();
    const { games, game, study } = s;
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())} 10:00:00`;
    games.ensurePosition(game, 1);
    const p1 = games.plays(game, 1)[0]!;
    games.grade(game, 1, p1.card_uuid!, false, 'correct');
    s.db.run('UPDATE fc_study_plays SET play_date = ?', [stamp]);
    await render(wrap(<StatsScreen />));
    expect(screen.getByTestId('fcst-played').props.children).toBe('1');
    expect(screen.getByTestId('fcst-accuracy').props.children).toBe('100%');
    expect(screen.getByTestId('fcst-goal').props.children.join('')).toBe('1 / 20');
    expect(screen.getByTestId('fcst-badge-10_giocate')).toBeTruthy();
    expect(screen.getByTestId('fcst-mastery-pct')).toBeTruthy();
    expect(screen.getByTestId('fcst-forecast')).toHaveTextContent(/Keep playing/);
    expect(screen.getByTestId('fcst-curve-empty')).toBeTruthy();
    expect(screen.getByTestId('fcst-mastery-tried')).toBeTruthy();
    // il calendario: il giorno di oggi ha una carta; toccandolo si leggono i numeri
    const iso = stamp.slice(0, 10);
    expect(screen.getByTestId('cal-info')).toHaveTextContent(/Tap a day/);
    await fireEvent.press(screen.getByTestId(`cal-day-${iso}`));
    expect(screen.getByTestId('cal-info')).toHaveTextContent(/1 cards, 100% accuracy/);
    await fireEvent.press(screen.getByTestId('cal-prev'));
    expect(screen.queryByTestId(`cal-day-${iso}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('cal-next'));
    expect(screen.getByTestId(`cal-day-${iso}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcst-goal-more'));
    expect(study.goal()).toBe(25);
    await fireEvent.press(screen.getByTestId('fcst-period-7'));
    expect(screen.getByTestId('fcst-played').props.children).toBe('1');
  });

  test('most missed cards and the focus on one deck', async () => {
    const s = started();
    const { games, game, db } = s;
    games.ensurePosition(game, 1);
    const card = games.plays(game, 1)[0]!.card_uuid!;
    const deck = games.gameDecks(game)[0]!;
    const put = (n: number, ans: string) =>
      db.run(
        `INSERT INTO fc_study_plays (uuid, game_uuid, card_uuid, user_answer, position, play_date) VALUES (?, ?, ?, ?, ?, ?)`,
        [`x${n}`, game, card, ans, 50 + n, `2026-11-02 09:0${n}:00`],
      );
    put(1, 'Wrong');
    put(2, 'Wrong');
    put(3, 'Correct');
    await render(wrap(<StatsScreen />));
    expect(screen.getByTestId(`fcst-missed-p${card}`)).toBeTruthy();
    expect(screen.getByTestId('fcst-retry-pct').props.children).toBe('—'); // poche ripetizioni
    await fireEvent.press(screen.getByTestId(`fcst-focus-${deck}`));
    expect(screen.getByTestId(`fcst-missed-p${card}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fcst-focus-all'));
    expect(screen.getByTestId(`fcst-missed-p${card}`)).toBeTruthy();
  });

  test('answer speed: average, trend over the games, the next-game estimate; and the linked project', async () => {
    const s = setup();
    const deck = s.flashcards.createDeck({ name: 'Speed' })!;
    s.flashcards.addCard(deck, 'Q1', 'A1');
    s.flashcards.addCard(deck, 'Q2', 'A2');
    const secs = [120, 120, 90, 60, 30, 30];
    for (const sec of secs) {
      const r = s.games.start({ decks: [deck], status: 'all', order: 'in_order' });
      if (r.kind !== 'started') throw new Error('empty');
      for (let pos = 1; pos <= s.games.totalPositions(r.game); pos++) {
        const p = s.games.ensurePosition(r.game, pos)!;
        s.games.grade(r.game, pos, p[0]!.card_uuid!, false, 'correct');
      }
      s.db.run('UPDATE fc_game_durations SET duration_seconds = ? WHERE game_uuid = ?', [
        sec,
        r.game,
      ]);
    }
    const project = s.projects.create({ name: 'Maths project' })!;
    s.flashcards.linkDeck(project, deck);
    new PomodoroRepo(s.db, 7).addManual({
      day: '2026-10-01',
      from: '09:00',
      to: '10:00',
      projectUuid: project,
    });
    await render(wrap(<StatsScreen />));
    expect(screen.getByTestId('fcst-pace')).toHaveTextContent('15s/card');
    expect(screen.getByTestId('fcst-pace-trend')).toHaveTextContent(/75% faster/);
    expect(screen.getByTestId('fcst-pace-next')).toHaveTextContent(/typical next game of 2 cards/);
    expect(screen.queryByTestId('fcst-link-pomo')).toBeNull(); // nessun mazzo scelto
    await fireEvent.press(screen.getByTestId(`fcst-focus-${deck}`));
    expect(screen.getByTestId('fcst-link-pomo')).toHaveTextContent(/Maths project: 1:00:00/);
    expect(screen.getByTestId('fcst-link-total')).toBeTruthy();
  });

  test('empty history shows the message', async () => {
    setup();
    await render(wrap(<StatsScreen />));
    expect(screen.getByTestId('fcst-empty')).toBeTruthy();
  });
});
