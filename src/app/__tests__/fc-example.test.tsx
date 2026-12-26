import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { MediaQueue } from '@/core/media/mediaQueue';
import { pickImage } from '@/core/media/pickImage';
import type { LocalPrefs } from '@/core/settings/localPrefs';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { parseDoc, docToPlain, stringifyDoc, plainToDoc } from '@/features/flashcards/doc';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { StudyRepo } from '@/features/flashcards/study';

import ExampleScreen from '../fc-example';

jest.mock('@/core/media/phoneFiles', () => ({
  keepFile: jest.fn((uri: string) => `file:///docs/media_queue/${uri.split('/').pop()}`),
  phoneFiles: { delete: jest.fn() },
}));
jest.mock('@/core/media/pickImage', () => ({ pickImage: jest.fn() }));
const mockTrigger = jest.fn();

let mockServices: unknown;
let mockVersion = 0;
let mockParams: Record<string, string> = {};
const mockBack = jest.fn();
const mockChanged = jest.fn(() => {
  mockVersion += 1;
});
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, replace: jest.fn() }),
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

function setup(cardText: { q: string; a: string } = { q: 'Capital of Italy?', a: 'Rome' }) {
  mockVersion = 0;
  mockPrefs = {};
  mockAccount = { fcAiExample: mockAiExample };
  mockAiExample.mockReset();
  mockBack.mockClear();
  mockTrigger.mockClear();
  const db = memoryDb();
  migrate(db);
  const flashcards = new FlashcardsRepo(db);
  const study = new StudyRepo(db, 7);
  const media = new MediaQueue(
    db,
    { put: async () => ({ name: 'x.jpg' }), remove: async () => undefined },
    { delete: () => undefined },
  );
  mockServices = { db, flashcards, study, media, scheduler: { trigger: mockTrigger } };
  const deck = flashcards.createDeck({ name: 'Geo' })!;
  const card = flashcards.addCard(deck, cardText.q, cardText.a)!;
  mockParams = { card };
  return { db, flashcards, study, media, card };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;
const plain = (raw: string | null) => docToPlain(parseDoc(raw));

describe('example page', () => {
  test('a new example is born at the first save; then the page edits it', async () => {
    const { study, card } = setup();
    await render(wrap(<ExampleScreen />));
    expect(screen.getByText('New example')).toBeTruthy();
    expect(screen.queryByTestId('fcx-delete')).toBeNull();
    // nothing written: the button answers the tap, but there is nothing to create
    await fireEvent.press(screen.getByTestId('fcx-save'));
    expect(study.examples(card)).toHaveLength(0);

    await fireEvent.changeText(screen.getByTestId('fcx-text-block-0'), 'Rome is on the Tiber');
    await fireEvent.press(screen.getByTestId('fcx-save'));

    const [ex] = study.examples(card);
    expect(plain(ex!.example_text)).toBe('Rome is on the Tiber');
    expect(screen.getByText('Edit example')).toBeTruthy();
    expect(screen.getByTestId('fcx-delete')).toBeTruthy();

    // salvando ancora non ne nasce un secondo: si modifica quello
    await fireEvent.changeText(
      screen.getByTestId('fcx-text-block-0'),
      'Rome is on the river Tiber',
    );
    await fireEvent.press(screen.getByTestId('fcx-save'));
    expect(study.examples(card)).toHaveLength(1);
    expect(plain(study.examples(card)[0]!.example_text)).toBe('Rome is on the river Tiber');
  });

  test('an existing example opens with its formatted text and its image in the Current box', async () => {
    const { study, card, media } = setup();
    const id = study.addExample(card, false, stringifyDoc(plainToDoc('Existing text')))!;
    mockParams = { card, id };
    await render(wrap(<ExampleScreen />));
    expect(screen.getByText('Existing text')).toBeTruthy();
    expect(screen.queryByTestId('fcx-img-current')).toBeNull();

    media.putFile('fc_study_examples', id, 'example_image', 'file:///x/p.jpg', 'image/jpeg');
    await act(async () => undefined);
    mockVersion += 1;
    await render(wrap(<ExampleScreen />));
    expect(screen.getAllByTestId('fcx-img-current').length).toBeGreaterThan(0);
  });

  test('a new photo is staged in the New box and attached on save', async () => {
    const { study, card, db } = setup();
    (pickImage as jest.Mock).mockResolvedValueOnce({ uri: 'file:///x/p.jpg', mime: 'image/jpeg' });
    await render(wrap(<ExampleScreen />));
    await fireEvent.press(screen.getByTestId('fcx-photo'));
    await fireEvent.press(screen.getByTestId('fcx-photo-library'));
    await screen.findByTestId('fcx-img-staged');
    // la sola immagine basta: l'esempio ha un documento vuoto, come sul sito
    await fireEvent.press(screen.getByTestId('fcx-save'));
    const [ex] = study.examples(card);
    expect(ex).toBeTruthy();
    expect(JSON.parse(ex!.example_text!).blocks[0].runs).toEqual([]);
    expect(db.all<{ slot: string }>('SELECT slot FROM media_queue').map((r) => r.slot)).toContain(
      'example_image',
    );
    expect(mockTrigger).toHaveBeenCalled();
    expect(screen.queryByTestId('fcx-img-staged')).toBeNull();
  });

  test('«Remove image» on the Current box takes the image away on save', async () => {
    const { study, card, media } = setup();
    const id = study.addExample(card, false, stringifyDoc(plainToDoc('x')))!;
    media.putFile('fc_study_examples', id, 'example_image', 'file:///x/p.jpg', 'image/jpeg');
    mockParams = { card, id };
    await render(wrap(<ExampleScreen />));
    await fireEvent.press(screen.getByTestId('fcx-img-remove'));
    await fireEvent.press(screen.getByTestId('fcx-save'));
    expect(media.pending('fc_study_examples', id, 'example_image')?.op).toBe('delete');
  });

  test('a voice note is recorded, shown as ready and attached on save', async () => {
    const { study, card, db } = setup();
    await render(wrap(<ExampleScreen />));
    expect(screen.getByTestId('fcx-audio-status').props.children).toBe('Tap to record');
    await fireEvent.press(screen.getByTestId('fcx-mic-record'));
    await fireEvent.press(await screen.findByTestId('audio-stop'));
    await waitFor(() =>
      expect(screen.getByTestId('fcx-audio-status').props.children).toBe('Recorded audio ready'),
    );
    await fireEvent.press(screen.getByTestId('fcx-save'));
    expect(study.examples(card)).toHaveLength(1);
    expect(db.all<{ slot: string }>('SELECT slot FROM media_queue').map((r) => r.slot)).toContain(
      'example_audio',
    );
  });

  test('the purple AI button opens the popup; the choices go to the server and the text is added at the end', async () => {
    setup();
    const doc = JSON.stringify({ v: 2, blocks: [{ t: 'p', runs: [{ s: 'Generated example' }] }] });
    mockAiExample.mockResolvedValueOnce({ success: true, example: doc });
    await render(wrap(<ExampleScreen />));
    await fireEvent.changeText(screen.getByTestId('fcx-text-block-0'), 'Mine');
    await fireEvent.press(screen.getByTestId('fcx-ai'));
    // le scelte del sito: impegno e quattro stili, tutto «Automatico» di partenza
    await fireEvent.press(screen.getByTestId('fcx-ai-impegno'));
    await fireEvent.press(screen.getByTestId('fcx-ai-impegno-alto'));
    await fireEvent.press(screen.getByTestId('fcx-ai-esempio'));
    await fireEvent.press(screen.getByTestId('fcx-ai-esempio-concreto'));
    await fireEvent.changeText(screen.getByTestId('fcx-ai-prompt'), 'in C++');
    await fireEvent.press(screen.getByTestId('fcx-ai-generate'));
    await waitFor(() => expect(screen.queryByTestId('fcx-ai-generate')).toBeNull());
    expect(mockAiExample).toHaveBeenCalledWith({
      q: 'Capital of Italy?',
      a: 'Rome',
      extra: 'in C++',
      stile: { esempio: 'concreto' },
      impegno: 'alto',
    });
    expect(screen.getByText('Mine')).toBeTruthy();
    expect(screen.getByText('Generated example')).toBeTruthy();
  });

  test('the AI popup shows a refusal, and says when the card is empty', async () => {
    const { flashcards, card } = setup();
    await render(wrap(<ExampleScreen />));
    await fireEvent.press(screen.getByTestId('fcx-ai'));
    mockAiExample.mockResolvedValueOnce({ success: false, message: 'No credits left' });
    await fireEvent.press(screen.getByTestId('fcx-ai-generate'));
    expect((await screen.findByTestId('fcx-ai-error')).props.children).toBe('No credits left');

    flashcards.updateCard(card, { question: null, answer: null });
    mockVersion += 1;
    await fireEvent.press(screen.getByTestId('fcx-ai-generate'));
    expect((await screen.findByTestId('fcx-ai-error')).props.children).toContain('card is empty');
  });

  test('delete asks once, then removes the example and closes the page', async () => {
    const { study, card } = setup();
    const id = study.addExample(card, false, stringifyDoc(plainToDoc('x')))!;
    mockParams = { card, id };
    await render(wrap(<ExampleScreen />));
    await fireEvent.press(screen.getByTestId('fcx-delete'));
    await fireEvent.press(screen.getByTestId('fcx-delete-cancel'));
    expect(study.examples(card)).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('fcx-delete'));
    await fireEvent.press(screen.getByTestId('fcx-delete-confirm'));
    expect(study.examples(card)).toHaveLength(0);
    expect(mockBack).toHaveBeenCalled();
  });

  test('the autosave switch is off by default and closing with unsaved changes asks first', async () => {
    setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(wrap(<ExampleScreen />));
    expect(screen.getByTestId('fcx-autosave').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('fcx-close'));
    expect(mockBack).toHaveBeenCalledTimes(1); // niente da perdere: si chiude
    await fireEvent.changeText(screen.getByTestId('fcx-text-block-0'), 'unsaved');
    await fireEvent.press(screen.getByTestId('fcx-close'));
    expect(alert).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1); // e aspetta la risposta
    await fireEvent.press(screen.getByTestId('fcx-autosave'));
    expect(mockUpdatePrefs).toHaveBeenCalledWith({ fcExAutosave: true });
    alert.mockRestore();
  });
});
