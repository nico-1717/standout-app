import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { MediaQueue } from '@/core/media/mediaQueue';
import { imageFromLink } from '@/core/media/fetchImage';
import { pickImage, pickImages } from '@/core/media/pickImage';
import { FlashcardsRepo } from '@/features/flashcards/repo';

import InsertScreen from '../fc-insert';

jest.mock('@/core/media/phoneFiles', () => ({
  keepFile: jest.fn((uri: string) => `file:///docs/media_queue/${uri.split('/').pop()}`),
}));
jest.mock('@/core/media/pickImage', () => ({ pickImage: jest.fn(), pickImages: jest.fn() }));
jest.mock('@/core/media/fetchImage', () => ({ imageFromLink: jest.fn() }));
const mockTrigger = jest.fn();
let mockServices: unknown;
let mockParams: Record<string, string> = {};
const mockChanged = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({ services: mockServices, version: 0, changed: mockChanged }),
}));

function setup() {
  const db = memoryDb();
  migrate(db);
  const flashcards = new FlashcardsRepo(db);
  mockServices = {
    db,
    flashcards,
    media: new MediaQueue(
      db,
      { put: async () => ({ name: 'x.jpg' }), remove: async () => undefined },
      { delete: () => undefined },
    ),
    scheduler: { trigger: mockTrigger },
  };
  mockTrigger.mockClear();
  const deck = flashcards.createDeck({ name: 'Maths' })!;
  mockParams = { deck };
  mockChanged.mockClear();
  return { flashcards, deck, db };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;

describe('insert many cards', () => {
  test('a link column: the picture is downloaded after the cards exist and queued as the question image', async () => {
    const { flashcards, deck } = setup();
    (imageFromLink as jest.Mock).mockImplementation(async (url: string) =>
      url.endsWith('/ok.png')
        ? { uri: 'file:///docs/media_queue/ok.jpg', mime: 'image/jpeg' }
        : null,
    );
    await render(wrap(<InsertScreen />));
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Question\tAnswer\tLink\nCat\tgatto\thttps://a.b/ok.png\nDog\tcane\thttps://a.b/broken.png',
    );
    await fireEvent.press(screen.getByTestId('fci-create'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-pictures')).toHaveTextContent('Pictures added: 1 of 2'),
    );
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Cat', 'Dog']);
    const media = (mockServices as { media: MediaQueue }).media;
    expect(media.pending('fc_study_cards', cards[0]!.uuid, 'question_image')).toMatchObject({
      op: 'put',
      uri: 'file:///docs/media_queue/ok.jpg',
    });
    expect(media.pending('fc_study_cards', cards[1]!.uuid, 'question_image')).toBeNull();
    expect(mockTrigger).toHaveBeenCalled();
  });

  test('paste a table: it understands the format, a column can be changed, then it creates the cards', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Domanda\tRisposta\nCos’è un limite?\tIl valore a cui tende\nDerivata\tTasso di variazione',
    );
    expect(screen.getByTestId('fci-format')).toBeTruthy();
    expect(screen.getByText('2 cards')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-create'));
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Cos’è un limite?', 'Derivata']);
    expect(cards.map((c) => c.answer_desc)).toEqual([
      'Il valore a cui tende',
      'Tasso di variazione',
    ]);
    expect(screen.getByTestId('fci-done')).toBeTruthy();
    expect(mockChanged).toHaveBeenCalled();
  });

  test('swapping the columns swaps question and answer', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.changeText(screen.getByTestId('fci-text'), 'cold - freddo\nhot - caldo');
    // la colonna 2 diventa «domanda»: la 1 cede il campo
    await fireEvent.press(screen.getByTestId('fci-col-0')); // q -> a (la colonna 2 perde «risposta»)
    await fireEvent.press(screen.getByTestId('fci-col-1')); // ignora -> q
    await fireEvent.press(screen.getByTestId('fci-create'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['freddo', 'caldo']);
  });

  test('a broken JSON shows an error and creates nothing', async () => {
    setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.changeText(screen.getByTestId('fci-text'), '[{"q": "rotto"');
    expect(screen.getByTestId('fci-error')).toBeTruthy();
    expect(screen.getByTestId('fci-create').props.accessibilityState?.disabled).toBe(true);
  });

  test('rows mode: write rows, add and remove, save only the filled ones', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Q1');
    await fireEvent.changeText(screen.getByTestId('fci-a-0'), 'A1');
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Q3');
    await fireEvent.press(screen.getByTestId('fci-del-1'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Q1', 'Q3']);
  });

  test('rows mode: a child row becomes a sub-card of the row above, and goes with it when removed', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Father');
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Kid 1');
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Kid 2');
    // un figlio non ha il tasto «figlio»
    expect(screen.queryByTestId('fci-kid-1')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-3'), 'Other');
    await fireEvent.press(screen.getByTestId('fci-save'));
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Father', 'Other']);
    const father = cards.find((c) => c.question_desc === 'Father')!;
    expect(flashcards.subcards(father.uuid).map((k) => k.question_desc)).toEqual([
      'Kid 1',
      'Kid 2',
    ]);
  });

  test('rows mode: a photo for the question or answer goes to the queue once the card exists', async () => {
    const { flashcards, deck, db } = setup();
    (pickImage as jest.Mock)
      .mockResolvedValueOnce({ uri: 'file:///docs/q.jpg', mime: 'image/jpeg' })
      .mockResolvedValueOnce({ uri: 'file:///docs/kid.jpg', mime: 'image/jpeg' });
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    // una riga con una sola foto (niente testo) si può salvare
    await fireEvent.press(screen.getByTestId('fci-qimg-0-library'));
    expect(pickImage).toHaveBeenCalledWith('library');
    expect(screen.getByTestId('fci-qimg-0')).toBeTruthy();
    expect(screen.queryByTestId('fci-qimg-0-library')).toBeNull();
    // una figlia con la foto della risposta
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.press(screen.getByTestId('fci-aimg-1-library'));
    // togliere e rimettere non lascia nulla in giro
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [card] = flashcards.cards(deck);
    expect(card).toBeTruthy();
    const kid = flashcards.subcards(card!.uuid)[0]!;
    expect(
      db.all('SELECT tbl, row_uuid, slot, op, file FROM media_queue ORDER BY tbl DESC'),
    ).toEqual([
      {
        tbl: 'fc_study_subcards',
        row_uuid: kid.uuid,
        slot: 'answer_image',
        op: 'put',
        file: 'file:///docs/kid.jpg',
      },
      {
        tbl: 'fc_study_cards',
        row_uuid: card!.uuid,
        slot: 'question_image',
        op: 'put',
        file: 'file:///docs/q.jpg',
      },
    ]);
    expect(mockTrigger).toHaveBeenCalled();
  });

  test('rows mode: a recording for the answer is heard, kept in the row, and queued after save', async () => {
    const { flashcards, deck, db } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.press(screen.getByTestId('fci-aaud-0-record'));
    await screen.findByTestId('audio-stop');
    await fireEvent.press(screen.getByTestId('audio-stop'));
    await screen.findByTestId('fci-aaud-0-play');
    // una riga con solo il suono si può salvare
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [card] = flashcards.cards(deck);
    await waitFor(() => expect(db.all('SELECT * FROM media_queue')).toHaveLength(1));
    expect(db.all('SELECT tbl, row_uuid, slot, op, file, mime FROM media_queue')).toEqual([
      {
        tbl: 'fc_study_cards',
        row_uuid: card!.uuid,
        slot: 'answer_audio',
        op: 'put',
        file: 'file:///docs/media_queue/rec.m4a',
        mime: 'audio/mp4',
      },
    ]);
  });

  test('rows mode: a chosen photo can be removed again', async () => {
    const { flashcards, deck } = setup();
    (pickImage as jest.Mock).mockResolvedValueOnce({
      uri: 'file:///docs/z.jpg',
      mime: 'image/jpeg',
    });
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.press(screen.getByTestId('fci-qimg-0-library'));
    await fireEvent.press(screen.getByTestId('fci-qimg-del-0'));
    expect(screen.getByTestId('fci-qimg-0-library')).toBeTruthy();
    expect(screen.getByTestId('fci-save').props.accessibilityState?.disabled).toBe(true);
    expect(flashcards.cards(deck)).toHaveLength(0);
  });

  test('rows mode: removing a father removes its children; a child of an empty father is not saved', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Lonely kid');
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Real card');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Real card']);

    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    expect(screen.getByTestId('fci-q-1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-del-0'));
    expect(screen.getByTestId('fci-q-0')).toBeTruthy();
    expect(screen.queryByTestId('fci-q-1')).toBeNull();
  });

  test('rows you wrote and did not create are kept for next time, and go away once created', async () => {
    const { flashcards, deck } = setup();
    const first = await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Unsaved question');
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Unsaved kid');
    // si esce subito, prima che passi il timer: le righe si salvano comunque
    await first.unmount();
    const second = await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-q-0').props.value).toBe('Unsaved question');
    expect(screen.getByTestId('fci-q-1').props.value).toBe('Unsaved kid');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck)).toHaveLength(1);
    await second.unmount();
    await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-mode-paste')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    expect(screen.getByTestId('fci-q-0').props.value).toBe('');
  });
  describe('from images', () => {
    const pics = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        uri: `file:///docs/${prefix}${i}.jpg`,
        mime: 'image/jpeg',
      }));

    test('questions and answers are paired in order; fixing a pair by tapping changes the cards', async () => {
      const { flashcards, deck, db } = setup();
      (pickImages as jest.Mock)
        .mockResolvedValueOnce(pics('q', 3))
        .mockResolvedValueOnce(pics('a', 3));
      await render(wrap(<InsertScreen />));
      await fireEvent.press(screen.getByTestId('fci-mode-images'));
      await fireEvent.press(screen.getByTestId('fci-pics-q'));
      await fireEvent.press(screen.getByTestId('fci-pics-a'));
      expect(screen.getByTestId('fci-pics-note')).toHaveTextContent(/3 cards at most/);
      await fireEvent.press(screen.getByTestId('fci-pics-create'));
      expect(screen.getByTestId('fcm-sheet')).toBeTruthy();
      expect(screen.getByTestId('fcm-count')).toHaveTextContent('3 pairs · 0 unmatched');

      // q0 era con a0: la si libera e la si lega ad a2 (che era di q2)
      await fireEvent.press(screen.getByTestId('fcm-q-0'));
      await fireEvent.press(screen.getByTestId('fcm-a-2'));
      expect(screen.getByTestId('fcm-count')).toHaveTextContent('2 pairs · 2 unmatched');
      await fireEvent.press(screen.getByTestId('fcm-create'));

      const cards = flashcards.cards(deck);
      expect(cards).toHaveLength(4);
      const files = db.all<{ slot: string; file: string }>(
        'SELECT slot, file FROM media_queue ORDER BY file',
      );
      expect(files.map((f) => f.file.split('/').pop())).toEqual([
        'a0.jpg',
        'a1.jpg',
        'a2.jpg',
        'q0.jpg',
        'q1.jpg',
        'q2.jpg',
      ]);
      // q0 e a2 sono sulla stessa carta
      const rows = db.all<{ row_uuid: string; file: string }>(
        'SELECT row_uuid, file FROM media_queue',
      );
      const card = (name: string) => rows.find((r) => r.file.endsWith(name))!.row_uuid;
      expect(card('q0.jpg')).toBe(card('a2.jpg'));
      expect(card('q1.jpg')).toBe(card('a1.jpg'));
      expect(new Set([card('q2.jpg'), card('a0.jpg')]).size).toBe(2);
      expect(mockTrigger).toHaveBeenCalled();
      expect(screen.getByTestId('fci-done')).toHaveTextContent(/Cards created: 4/);
    });

    test('with only one group there is nothing to match: one card per picture, no sheet', async () => {
      const { flashcards, deck } = setup();
      (pickImages as jest.Mock).mockResolvedValueOnce(pics('q', 2));
      await render(wrap(<InsertScreen />));
      await fireEvent.press(screen.getByTestId('fci-mode-images'));
      await fireEvent.press(screen.getByTestId('fci-pics-q'));
      expect(screen.getByTestId('fci-pics-note')).toHaveTextContent('2 cards, one per image.');
      await fireEvent.press(screen.getByTestId('fci-pics-create'));
      expect(screen.queryByTestId('fcm-sheet')).toBeNull();
      expect(flashcards.cards(deck)).toHaveLength(2);
    });

    test('cancelling the pairing creates nothing; with no pictures chosen nothing happens', async () => {
      const { flashcards, deck } = setup();
      (pickImages as jest.Mock)
        .mockResolvedValueOnce(pics('q', 2))
        .mockResolvedValueOnce(pics('a', 2));
      await render(wrap(<InsertScreen />));
      await fireEvent.press(screen.getByTestId('fci-mode-images'));
      await fireEvent.press(screen.getByTestId('fci-pics-create'));
      expect(screen.queryByTestId('fcm-sheet')).toBeNull();
      await fireEvent.press(screen.getByTestId('fci-pics-q'));
      await fireEvent.press(screen.getByTestId('fci-pics-a'));
      await fireEvent.press(screen.getByTestId('fci-pics-create'));
      await fireEvent.press(screen.getByTestId('fcm-cancel'));
      expect(screen.queryByTestId('fcm-sheet')).toBeNull();
      expect(flashcards.cards(deck)).toHaveLength(0);
    });

    test('a choice that is cancelled in the picker keeps the previous pictures', async () => {
      setup();
      (pickImages as jest.Mock).mockResolvedValueOnce(pics('q', 2)).mockResolvedValueOnce([]);
      await render(wrap(<InsertScreen />));
      await fireEvent.press(screen.getByTestId('fci-mode-images'));
      await fireEvent.press(screen.getByTestId('fci-pics-q'));
      await fireEvent.press(screen.getByTestId('fci-pics-q'));
      expect(screen.getByTestId('fci-pics-note')).toHaveTextContent('2 cards, one per image.');
    });
  });
});

describe('Bulk entry in a language deck (as the website)', () => {
  function words() {
    const s = setup();
    const { LanguagesRepo } = jest.requireActual('@/features/languages/repo');
    const { ProjectsRepo } = jest.requireActual('@/features/projects/repo');
    const languages = new LanguagesRepo(s.db, 7, new ProjectsRepo(s.db));
    const course = languages.addCourse('it', 'en-GB', 'en') as string;
    const deck = languages.createDeck(course, { name: 'Verbs' })!;
    (mockServices as Record<string, unknown>).languages = languages;
    mockParams = { deck };
    return { languages, deck };
  }

  test('word rows: word, picture, translation, meaning, notes, examples and a sub-word', async () => {
    const { languages, deck } = words();
    (pickImage as jest.Mock).mockResolvedValueOnce({ uri: 'file:///pic.jpg', mime: 'image/jpeg' });
    await render(wrap(<InsertScreen />));
    expect(screen.getByText('Bulk entry')).toBeTruthy();
    // words: no «from images» tab
    expect(screen.queryByTestId('fci-mode-images')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-mode-rows'));
    await fireEvent.changeText(screen.getByTestId('fci-word-0'), 'give');
    await fireEvent.press(screen.getByTestId('fci-qimg-0-library'));
    await waitFor(() => expect(screen.getByTestId('fci-qimg-0')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('fci-translation-0'), 'dare');
    await fireEvent.changeText(screen.getByTestId('fci-meaning-0'), 'to hand over');
    await fireEvent.changeText(screen.getByTestId('fci-notes-0'), 'irregular');
    await fireEvent.changeText(screen.getByTestId('fci-example-0-0'), 'Give me the book.');
    await fireEvent.press(screen.getByTestId('fci-example-add-0'));
    await fireEvent.changeText(screen.getByTestId('fci-example-0-1'), 'Give it to me.');
    await fireEvent.press(screen.getByTestId('fci-kid-0'));
    await fireEvent.changeText(screen.getByTestId('fci-word-1'), 'gave');
    await fireEvent.changeText(screen.getByTestId('fci-translation-1'), 'diede');
    await fireEvent.press(screen.getByTestId('fci-save'));

    const [w] = languages.words(deck);
    expect(w).toMatchObject({
      word: 'give',
      translation: 'dare',
      meaning: 'to hand over',
      notes: 'irregular',
    });
    expect(
      languages.examples(w!.uuid).map((e: { example_text: string }) => e.example_text),
    ).toEqual(['Give me the book.', 'Give it to me.']);
    expect(languages.children(w!.uuid)).toMatchObject([{ word: 'gave', translation: 'diede' }]);
    const media = (mockServices as { media: MediaQueue }).media;
    expect(media.pending('fc_vocab_cards', w!.uuid, 'image')).toMatchObject({ op: 'put' });
    expect(screen.getByTestId('fci-done')).toBeTruthy();
  });

  test('paste: words with their translation', async () => {
    const { languages, deck } = words();
    await render(wrap(<InsertScreen />));
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Word\tTranslation\ngive\tdare\ntake\tprendere',
    );
    await fireEvent.press(screen.getByTestId('fci-create'));
    expect(
      languages
        .words(deck)
        .map((x: { word: string }) => x.word)
        .sort(),
    ).toEqual(['give', 'take']);
  });
});
