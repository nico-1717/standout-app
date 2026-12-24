import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { ApiError } from '@/core/api/httpApi';
import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { MediaQueue } from '@/core/media/mediaQueue';
import { imageFromLink } from '@/core/media/fetchImage';
import { pickImage, pickImages } from '@/core/media/pickImage';
import { pickDocument } from '@/core/media/pickFile';
import { plainText } from '@/features/flashcards/cardList';
import { FlashcardsRepo } from '@/features/flashcards/repo';
import { loadInsertDraft } from '@/features/flashcards/insertRows';
import { StudyRepo } from '@/features/flashcards/study';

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
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockPrefs = { fcAutosave: false };
const mockUpdatePrefs = jest.fn((p: Partial<typeof mockPrefs>) => {
  mockPrefs = { ...mockPrefs, ...p };
});
const mockAiWords = jest.fn();
const mockFcAi = jest.fn();
jest.mock('@/core/media/pickFile', () => ({ pickDocument: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({
    services: mockServices,
    version: 0,
    changed: mockChanged,
    localPrefs: mockPrefs,
    updateLocalPrefs: mockUpdatePrefs,
    account: { vocabAiWords: mockAiWords, fcAi: mockFcAi },
  }),
}));

function setup() {
  const db = memoryDb();
  migrate(db);
  const flashcards = new FlashcardsRepo(db);
  const study = new StudyRepo(db, 7);
  mockServices = {
    db,
    flashcards,
    study,
    media: new MediaQueue(
      db,
      { put: async () => ({ name: 'x.jpg' }), remove: async () => undefined },
      { delete: () => undefined },
    ),
    scheduler: { trigger: mockTrigger },
  };
  mockTrigger.mockClear();
  mockPush.mockClear();
  mockBack.mockClear();
  mockAiWords.mockReset();
  mockFcAi.mockReset();
  mockPrefs = { fcAutosave: false };
  const deck = flashcards.createDeck({ name: 'Maths' })!;
  mockParams = { deck };
  mockChanged.mockClear();
  return { flashcards, study, deck, db };
}
const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;
const open = async (section: 'ai' | 'images' | 'import') =>
  fireEvent.press(screen.getByTestId(`fci-sec-${section}-head`));
const media = () => (mockServices as { media: MediaQueue }).media;

describe('Big Insert: the page', () => {
  test('header as the website: back, Big Insert, compact, save, the cards chip; then the destination', async () => {
    setup();
    await render(wrap(<InsertScreen />));
    expect(screen.getByText('Big Insert')).toBeTruthy();
    expect(screen.getByText('University flashcards')).toBeTruthy();
    expect(screen.getByTestId('fci-count')).toHaveTextContent('0 cards');
    expect(screen.getByTestId('fci-deck')).toHaveTextContent('Maths');
    // no rows yet: the hint, and «Add empty row»
    expect(screen.getByTestId('fci-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    expect(screen.queryByTestId('fci-empty')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Q');
    expect(screen.getByTestId('fci-count')).toHaveTextContent('1 card');
    expect(screen.getByTestId('fci-row-0-new')).toBeTruthy();
    expect(screen.getByTestId('fci-row-0-badge')).toHaveTextContent('Concept');
  });

  test('the sections are closed until tapped (study: AI, images and import)', async () => {
    setup();
    await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-sec-ai')).toBeTruthy();
    expect(screen.queryByTestId('fci-ai-find')).toBeNull();
    expect(screen.queryByTestId('fci-text')).toBeNull();
    await open('import');
    expect(screen.getByTestId('fci-text')).toBeTruthy();
    await open('import');
    expect(screen.queryByTestId('fci-text')).toBeNull();
  });

  test('the destination can be changed: new rows go to the deck chosen', async () => {
    const { flashcards, deck } = setup();
    const other = flashcards.createDeck({ name: 'Physics' })!;
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-deck'));
    await fireEvent.press(screen.getByTestId(`deck-pick-${other}`));
    expect(screen.getByTestId('fci-deck')).toHaveTextContent('Physics');
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Force');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck)).toHaveLength(0);
    expect(flashcards.cards(other).map((c) => c.question_desc)).toEqual(['Force']);
  });

  test('compact mode: one line per card, the fields hidden', async () => {
    setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'What is a limit?');
    await fireEvent.press(screen.getByTestId('fci-compact'));
    expect(screen.queryByTestId('fci-q-0')).toBeNull();
    expect(screen.getByTestId('fci-row-0-cq')).toHaveTextContent('What is a limit?');
    await fireEvent.press(screen.getByTestId('fci-compact'));
    expect(screen.getByTestId('fci-q-0')).toBeTruthy();
  });
});

describe('Big Insert: import', () => {
  test('a link column: the rows get the link, the picture is downloaded after saving', async () => {
    const { flashcards, deck } = setup();
    (imageFromLink as jest.Mock).mockImplementation(async (url: string) =>
      url.endsWith('/ok.png')
        ? { uri: 'file:///docs/media_queue/ok.jpg', mime: 'image/jpeg' }
        : null,
    );
    await render(wrap(<InsertScreen />));
    await open('import');
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Question\tAnswer\tLink\nCat\tgatto\thttps://a.b/ok.png\nDog\tcane\thttps://a.b/broken.png',
    );
    await fireEvent.press(screen.getByTestId('fci-create'));
    // as on the website the import fills the rows: nothing is created yet
    expect(flashcards.cards(deck)).toHaveLength(0);
    expect(screen.getByTestId('fci-q-0').props.value).toBe('Cat');
    await fireEvent.press(screen.getByTestId('fci-save'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-pictures')).toHaveTextContent('Pictures added: 1 of 2'),
    );
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Cat', 'Dog']);
    expect(media().pending('fc_study_cards', cards[0]!.uuid, 'question_image')).toMatchObject({
      op: 'put',
      uri: 'file:///docs/media_queue/ok.jpg',
    });
    expect(media().pending('fc_study_cards', cards[1]!.uuid, 'question_image')).toBeNull();
    expect(mockTrigger).toHaveBeenCalled();
  });

  test('paste a table: it understands the format, the rows come, the save creates the cards', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await open('import');
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Domanda\tRisposta\nCos’è un limite?\tIl valore a cui tende\nDerivata\tTasso di variazione',
    );
    expect(screen.getByTestId('fci-format')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-create'));
    expect(screen.getByTestId('fci-count')).toHaveTextContent('2 cards');
    await fireEvent.press(screen.getByTestId('fci-save'));
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Cos’è un limite?', 'Derivata']);
    expect(cards.map((c) => c.answer_desc)).toEqual([
      'Il valore a cui tende',
      'Tasso di variazione',
    ]);
    expect(screen.getByTestId('fci-done')).toHaveTextContent(/Cards created: 2/);
    expect(mockChanged).toHaveBeenCalled();
  });

  test('swapping the columns swaps question and answer', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await open('import');
    await fireEvent.changeText(screen.getByTestId('fci-text'), 'cold - freddo\nhot - caldo');
    await fireEvent.press(screen.getByTestId('fci-col-0'));
    await fireEvent.press(screen.getByTestId('fci-col-1'));
    await fireEvent.press(screen.getByTestId('fci-create'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['freddo', 'caldo']);
  });

  test('a broken JSON shows an error and adds nothing', async () => {
    setup();
    await render(wrap(<InsertScreen />));
    await open('import');
    await fireEvent.changeText(screen.getByTestId('fci-text'), '[{"q": "rotto"');
    expect(screen.getByTestId('fci-error')).toBeTruthy();
    expect(screen.getByTestId('fci-create').props.accessibilityState?.disabled).toBe(true);
  });
});

describe('Big Insert: the rows', () => {
  test('write rows, delete a new one (it goes at once), save only the filled ones', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    for (let k = 0; k < 4; k += 1) await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Q1');
    await fireEvent.changeText(screen.getByTestId('fci-a-0'), 'A1');
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'gone');
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Q3');
    await fireEvent.press(screen.getByTestId('fci-row-1-del'));
    expect(screen.getByTestId('fci-q-1').props.value).toBe('Q3');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Q1', 'Q3']);
    // the rows stay, saved: no «New» any more
    expect(screen.getByTestId('fci-q-0').props.value).toBe('Q1');
    expect(screen.queryByTestId('fci-row-0-new')).toBeNull();
  });

  test('a saved row edited shows «Edited» and the next save updates the same card', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Limit');
    await fireEvent.press(screen.getByTestId('fci-save'));
    await fireEvent.changeText(screen.getByTestId('fci-a-0'), 'The value it tends to');
    expect(screen.getByTestId('fci-row-0-edited')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => [c.question_desc, c.answer_desc])).toEqual([
      ['Limit', 'The value it tends to'],
    ]);
    expect(screen.queryByTestId('fci-row-0-edited')).toBeNull();
    expect(screen.getByTestId('fci-done')).toHaveTextContent('Saved');
  });

  test('a saved row deleted becomes a stub that can be restored; deleted for real at the next save', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Father');
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Kid');
    await fireEvent.press(screen.getByTestId('fci-save'));
    // the father takes its kid with it, and gives it back
    await fireEvent.press(screen.getByTestId('fci-row-0-del'));
    expect(screen.getByTestId('fci-row-0-stub')).toBeTruthy();
    expect(screen.getByTestId('fci-row-1-stub')).toBeTruthy();
    expect(screen.getByTestId('fci-count')).toHaveTextContent('0 cards');
    await fireEvent.press(screen.getByTestId('fci-row-0-restore'));
    expect(screen.getByTestId('fci-q-1').props.value).toBe('Kid');
    await fireEvent.press(screen.getByTestId('fci-row-0-del'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck)).toHaveLength(0);
    expect(screen.queryByTestId('fci-row-0-stub')).toBeNull();
  });

  test('a child row becomes a sub-card of the row above; «Add sibling» on a kid adds the next one', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Father');
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
    expect(screen.getByTestId('fci-row-0-addkid')).toHaveTextContent('Add child');
    expect(screen.getByTestId('fci-row-1-addkid')).toHaveTextContent('Add sibling');
    expect(screen.getByTestId('fci-row-1-badge')).toHaveTextContent('↳ Child');
    await fireEvent.press(screen.getByTestId('fci-row-1-addkid'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Kid 1');
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Kid 2');
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-3'), 'Other');
    await fireEvent.press(screen.getByTestId('fci-save'));
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Father', 'Other']);
    expect(flashcards.subcards(cards[0]!.uuid).map((k) => k.question_desc)).toEqual([
      'Kid 1',
      'Kid 2',
    ]);
  });

  test('a child of an empty father is not saved; deleting a father removes its new kids', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Lonely kid');
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Real card');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Real card']);
    await fireEvent.press(screen.getByTestId('fci-row-0-del'));
    expect(screen.getByTestId('fci-q-0').props.value).toBe('Real card');
    expect(screen.queryByTestId('fci-q-1')).toBeNull();
  });

  test('the arrows move rows (a father with its kids); saved cards keep the new order', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'A');
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'B');
    await fireEvent.press(screen.getByTestId('fci-row-1-addkid'));
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'B kid');
    expect(screen.queryByTestId('fci-row-0-up')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-row-1-up'));
    expect(
      ['fci-q-0', 'fci-q-1', 'fci-q-2'].map((id) => screen.getByTestId(id).props.value),
    ).toEqual(['B', 'B kid', 'A']);
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['B', 'A']);
    // saved: A back on top, and the deck follows
    await fireEvent.press(screen.getByTestId('fci-row-2-up'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['A', 'B']);
  });

  test('swipe «Child»: tap the father it goes under; «Detach» makes it a card again', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Animals');
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Plants');
    await fireEvent.changeText(screen.getByTestId('fci-q-2'), 'Cat');
    await fireEvent.press(screen.getByTestId('fci-row-2-join'));
    expect(screen.getByTestId('fci-picking')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-row-0-pick'));
    expect(screen.queryByTestId('fci-picking')).toBeNull();
    expect(screen.getByTestId('fci-q-1').props.value).toBe('Cat');
    expect(screen.getByTestId('fci-row-1-badge')).toHaveTextContent('↳ Child');
    // a kid has «Detach», not «Child»
    expect(screen.queryByTestId('fci-row-1-join')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-row-1-unjoin'));
    expect(screen.getByTestId('fci-row-1-badge')).toHaveTextContent('Concept');
    await fireEvent.press(screen.getByTestId('fci-row-1-join'));
    await fireEvent.press(screen.getByTestId('fci-row-0-pick'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    const cards = flashcards.cards(deck);
    expect(cards.map((c) => c.question_desc)).toEqual(['Animals', 'Plants']);
    expect(flashcards.subcards(cards[0]!.uuid).map((k) => k.question_desc)).toEqual(['Cat']);
  });

  test('a photo for the question or answer goes to the queue once the card exists; taking it away later removes it', async () => {
    const { flashcards, deck, db } = setup();
    (pickImage as jest.Mock)
      .mockResolvedValueOnce({ uri: 'file:///docs/q.jpg', mime: 'image/jpeg' })
      .mockResolvedValueOnce({ uri: 'file:///docs/kid.jpg', mime: 'image/jpeg' });
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-qimg-0-library'));
    expect(pickImage).toHaveBeenCalledWith('library');
    await waitFor(() => expect(screen.getByTestId('fci-qimg-0-library-thumb')).toBeTruthy());
    expect(screen.queryByTestId('fci-qimg-0-camera')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
    await fireEvent.press(screen.getByTestId('fci-aimg-1-library'));
    await waitFor(() => expect(screen.getByTestId('fci-aimg-1-library-thumb')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [card] = flashcards.cards(deck);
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
    // once saved, the photo lives on the card: taking it away goes to the queue at once
    await fireEvent.press(screen.getByTestId('fci-qimg-0-field-remove'));
    expect(media().pending('fc_study_cards', card!.uuid, 'question_image')).toMatchObject({
      op: 'delete',
    });
  });

  test('a recording for the answer is kept in the row and queued after save', async () => {
    const { flashcards, deck, db } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-aaud-0-record'));
    await screen.findByTestId('audio-stop');
    await fireEvent.press(screen.getByTestId('audio-stop'));
    await screen.findByTestId('fci-aaud-0-play');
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

  test('nothing written: saving says to add a row first', async () => {
    const { flashcards, deck } = setup();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(screen.getByTestId('fci-done')).toHaveTextContent('Add at least one row before saving.');
    expect(flashcards.cards(deck)).toHaveLength(0);
  });

  test('the examples chip: locked on a new row, then it opens the examples of the card', async () => {
    const { flashcards, deck, study } = setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Limit');
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('Examples');
    await fireEvent.press(screen.getByTestId('fci-row-0-examples'));
    expect(alert).toHaveBeenCalledWith('Examples', expect.stringMatching(/Save the card first/));
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [card] = flashcards.cards(deck);
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('Add example');
    await fireEvent.press(screen.getByTestId('fci-row-0-examples'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/fc-example',
      params: { card: card!.uuid },
    });
    study.addExample(card!.uuid, false, 'lim x→0');
    await fireEvent.changeText(screen.getByTestId('fci-a-0'), 'x');
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('Examples (1)');
    alert.mockRestore();
  });
});

describe('Big Insert: saving by itself, the draft, leaving', () => {
  afterEach(() => jest.useRealTimers());

  test('with the switch on the rows are saved after a pause, once', async () => {
    const { flashcards, deck } = setup();
    mockPrefs = { fcAutosave: true };
    jest.useFakeTimers();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Auto');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(flashcards.cards(deck)).toHaveLength(0);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Auto']);
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Auto 2');
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Auto 2']);
  });

  test('rows not saved are kept for next time, and go away once saved', async () => {
    const { flashcards, deck } = setup();
    const first = await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Unsaved question');
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
    await fireEvent.changeText(screen.getByTestId('fci-q-1'), 'Unsaved kid');
    await first.unmount();
    const second = await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-q-0').props.value).toBe('Unsaved question');
    expect(screen.getByTestId('fci-q-1').props.value).toBe('Unsaved kid');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck)).toHaveLength(1);
    await second.unmount();
    await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-empty')).toBeTruthy();
  });

  test('leaving with nothing to save just goes back', async () => {
    setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(wrap(<InsertScreen />));
    // nothing written: it just goes back
    await fireEvent.press(screen.getByTestId('fci-close'));
    expect(alert).not.toHaveBeenCalled();
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    alert.mockRestore();
  });

  test('leaving with something not saved asks: Exit anyway throws it away, Save and exit saves', async () => {
    const { flashcards, deck, db } = setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Keep me?');
    await fireEvent.press(screen.getByTestId('fci-close'));
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, text, buttons] = alert.mock.calls[0]!;
    expect(title).toBe('Save before leaving?');
    expect(text).toBe('You have unsaved changes.');
    expect(buttons!.map((b) => b.text)).toEqual(['Cancel', 'Exit anyway', 'Save and exit']);
    // Save and exit
    await act(async () => buttons![2]!.onPress!());
    expect(flashcards.cards(deck).map((c) => c.question_desc)).toEqual(['Keep me?']);
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await view.unmount();

    // Exit anyway: what was written is gone, also from the draft
    alert.mockClear();
    mockBack.mockClear();
    const again = await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Throw me');
    await fireEvent.press(screen.getByTestId('fci-close'));
    const exit = alert.mock.calls[0]![2]!;
    await act(async () => exit[1]!.onPress!());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await again.unmount();
    expect(loadInsertDraft(db, deck)).toBeNull();
    expect(flashcards.cards(deck)).toHaveLength(1);
    alert.mockRestore();
  });
});

describe('Big Insert: from images', () => {
  const pics = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      uri: `file:///docs/${prefix}${i}.jpg`,
      mime: 'image/jpeg',
    }));

  test('questions and answers are paired in order; fixing a pair by tapping changes the rows', async () => {
    const { flashcards, deck, db } = setup();
    (pickImages as jest.Mock)
      .mockResolvedValueOnce(pics('q', 3))
      .mockResolvedValueOnce(pics('a', 3));
    await render(wrap(<InsertScreen />));
    await open('images');
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    await fireEvent.press(screen.getByTestId('fci-pics-a'));
    expect(screen.getByTestId('fci-pics-note')).toHaveTextContent(/3 cards at most/);
    await fireEvent.press(screen.getByTestId('fci-pics-create'));
    expect(screen.getByTestId('fcm-count')).toHaveTextContent('3 pairs · 0 unmatched');
    await fireEvent.press(screen.getByTestId('fcm-q-0'));
    await fireEvent.press(screen.getByTestId('fcm-a-2'));
    expect(screen.getByTestId('fcm-count')).toHaveTextContent('2 pairs · 2 unmatched');
    await fireEvent.press(screen.getByTestId('fcm-create'));
    expect(screen.getByTestId('fci-count')).toHaveTextContent('4 cards');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(flashcards.cards(deck)).toHaveLength(4);
    const rows = db.all<{ row_uuid: string; file: string }>(
      'SELECT row_uuid, file FROM media_queue',
    );
    expect(rows).toHaveLength(6);
    const card = (name: string) => rows.find((r) => r.file.endsWith(name))!.row_uuid;
    expect(card('q0.jpg')).toBe(card('a2.jpg'));
    expect(card('q1.jpg')).toBe(card('a1.jpg'));
    expect(new Set([card('q2.jpg'), card('a0.jpg')]).size).toBe(2);
    expect(screen.getByTestId('fci-done')).toHaveTextContent(/Cards created: 4/);
  });

  test('with only one group there is nothing to match: one row per picture, no sheet', async () => {
    setup();
    (pickImages as jest.Mock).mockResolvedValueOnce(pics('q', 2));
    await render(wrap(<InsertScreen />));
    await open('images');
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    expect(screen.getByTestId('fci-pics-note')).toHaveTextContent('2 cards, one per image.');
    await fireEvent.press(screen.getByTestId('fci-pics-create'));
    expect(screen.queryByTestId('fcm-sheet')).toBeNull();
    expect(screen.getByTestId('fci-count')).toHaveTextContent('2 cards');
  });

  test('cancelling the pairing adds nothing; with no pictures chosen nothing happens', async () => {
    setup();
    (pickImages as jest.Mock)
      .mockResolvedValueOnce(pics('q', 2))
      .mockResolvedValueOnce(pics('a', 2));
    await render(wrap(<InsertScreen />));
    await open('images');
    await fireEvent.press(screen.getByTestId('fci-pics-create'));
    expect(screen.queryByTestId('fcm-sheet')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    await fireEvent.press(screen.getByTestId('fci-pics-a'));
    await fireEvent.press(screen.getByTestId('fci-pics-create'));
    await fireEvent.press(screen.getByTestId('fcm-cancel'));
    expect(screen.queryByTestId('fcm-sheet')).toBeNull();
    expect(screen.getByTestId('fci-empty')).toBeTruthy();
  });

  test('a choice cancelled in the picker keeps the previous pictures', async () => {
    setup();
    (pickImages as jest.Mock).mockResolvedValueOnce(pics('q', 2)).mockResolvedValueOnce([]);
    await render(wrap(<InsertScreen />));
    await open('images');
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    expect(screen.getByTestId('fci-pics-note')).toHaveTextContent('2 cards, one per image.');
  });
});

describe('Big Insert in a language deck (as the website)', () => {
  function words() {
    const s = setup();
    const { LanguagesRepo } = jest.requireActual('@/features/languages/repo');
    const { ProjectsRepo } = jest.requireActual('@/features/projects/repo');
    const languages = new LanguagesRepo(s.db, 7, new ProjectsRepo(s.db));
    const course = languages.addCourse('it', 'en-GB', 'en') as string;
    const deck = languages.createDeck(course, { name: 'Verbs' })!;
    (mockServices as Record<string, unknown>).languages = languages;
    mockParams = { deck };
    return { languages, deck, course };
  }

  test('Enter: in the last translation it opens a new row', async () => {
    words();
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-word-0'), 'give');
    await fireEvent(screen.getByTestId('fci-word-0'), 'submitEditing');
    expect(screen.queryByTestId('fci-word-1')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('fci-translation-0'), 'dare');
    await fireEvent(screen.getByTestId('fci-translation-0'), 'submitEditing');
    expect(screen.getByTestId('fci-word-1')).toBeTruthy();
  });

  test('word rows: word, picture, translation, meaning, notes, examples and a sub-word', async () => {
    const { languages, deck } = words();
    (pickImage as jest.Mock).mockResolvedValueOnce({ uri: 'file:///pic.jpg', mime: 'image/jpeg' });
    await render(wrap(<InsertScreen />));
    expect(screen.getByText('Big Insert')).toBeTruthy();
    expect(screen.getByTestId('fci-sec-ai')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-word-0'), 'give');
    await fireEvent.press(screen.getByTestId('fci-qimg-0-library'));
    await waitFor(() => expect(screen.getByTestId('fci-qimg-0-library-thumb')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('fci-translation-0'), 'dare');
    await fireEvent.changeText(screen.getByTestId('fci-meaning-0'), 'to hand over');
    await fireEvent.changeText(screen.getByTestId('fci-notes-0'), 'irregular');
    await fireEvent.changeText(screen.getByTestId('fci-example-0-0'), 'Give me the book.');
    await fireEvent.press(screen.getByTestId('fci-example-add-0'));
    await fireEvent.changeText(screen.getByTestId('fci-example-0-1'), 'Give it to me.');
    await fireEvent.press(screen.getByTestId('fci-row-0-addkid'));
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
    expect(media().pending('fc_vocab_cards', w!.uuid, 'image')).toMatchObject({ op: 'put' });
    // the examples now belong to the word: the chip counts them, and they stay in their fields
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('Examples (2)');
    expect(screen.getByTestId('fci-example-0-0').props.value).toBe('Give me the book.');
    expect(screen.getByTestId('fci-example-0-1').props.value).toBe('Give it to me.');
    // changed there, and the first one deleted: the same examples, not new ones
    const ids = languages.examples(w!.uuid).map((e: { uuid: string }) => e.uuid);
    await fireEvent.changeText(screen.getByTestId('fci-example-0-1'), 'Give it back.');
    await fireEvent.press(screen.getByTestId('fci-example-del-0-0'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(
      languages
        .examples(w!.uuid)
        .map((e: { uuid: string; example_text: string }) => [e.uuid, e.example_text]),
    ).toEqual([[ids[1], 'Give it back.']]);
    await fireEvent.press(screen.getByTestId('fci-row-0-examples'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/lang-word', params: { id: w!.uuid } });
    // edited again: updated, no new word
    await fireEvent.changeText(screen.getByTestId('fci-translation-0'), 'consegnare');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(languages.words(deck).map((x: { translation: string }) => x.translation)).toEqual([
      'consegnare',
    ]);
  });

  test('a saved word with an example and answers goes under another one, and back: nothing is lost', async () => {
    const { languages, deck } = words();
    const give = languages.addWord(deck, { word: 'give', translation: 'dare' })!;
    const up = languages.addWord(deck, { word: 'give up', translation: 'smettere' })!;
    const ex = languages.addExample(up, false, 'I gave up smoking.')!;
    const db = (mockServices as { db: ReturnType<typeof setup>['db'] }).db;
    db.run(
      `INSERT INTO fc_vocab_plays (uuid, game_uuid, card_uuid, user_answer) VALUES ('p1', 'g1', ?, 'Correct')`,
      [up],
    );
    // the website already knows them (a card never sent has no answers there)
    db.run('DELETE FROM outbox');
    mockParams = { deck, mode: 'edit' };
    await render(wrap(<InsertScreen />));
    expect(screen.getByTestId('fci-example-1-0').props.value).toBe('I gave up smoking.');
    // the buttons in the foot of the row: no swipe needed
    await fireEvent.press(screen.getByTestId('fci-row-1-link'));
    expect(screen.queryByTestId('fci-row-0-link')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-row-0-pick'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [kid] = languages.children(give);
    expect(kid).toMatchObject({ word: 'give up' });
    expect(languages.word(up)).toBeNull();
    const text = (id: string) =>
      languages
        .examples(id)
        .map((e: { uuid: string; example_text: string }) => [e.uuid, e.example_text]);
    expect(text(kid.uuid)).toEqual([[ex, 'I gave up smoking.']]);
    const play = () =>
      db.all(`SELECT card_uuid AS c, child_uuid AS k FROM fc_vocab_plays WHERE uuid = 'p1'`)[0];
    expect(play()).toEqual({ c: null, k: kid.uuid });
    expect(screen.getByTestId('fci-example-1-0').props.value).toBe('I gave up smoking.');
    await fireEvent.press(screen.getByTestId('fci-row-1-detach'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    const back = languages.words(deck).find((w: { word: string }) => w.word === 'give up')!;
    expect(text(back.uuid)).toEqual([[ex, 'I gave up smoking.']]);
    expect(languages.children(give)).toEqual([]);
  });

  test('paste: words with their translation become rows', async () => {
    const { languages, deck } = words();
    await render(wrap(<InsertScreen />));
    await open('import');
    await fireEvent.changeText(
      screen.getByTestId('fci-text'),
      'Word\tTranslation\ngive\tdare\ntake\tprendere',
    );
    await fireEvent.press(screen.getByTestId('fci-create'));
    expect(screen.getByTestId('fci-word-1').props.value).toBe('take');
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(
      languages
        .words(deck)
        .map((x: { word: string }) => x.word)
        .sort(),
    ).toEqual(['give', 'take']);
  });

  test('Generate with AI: the words come as rows at the end; those already written are left out', async () => {
    const { course } = words();
    mockAiWords.mockResolvedValueOnce({
      words: [
        {
          word: 'menu',
          translation: 'menù',
          meaning: 'the list of dishes',
          example: 'Can I see the menu?',
        },
        { word: 'bill', translation: 'conto', meaning: '', example: '' },
      ],
      credits: 3,
    });
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-word-0'), 'waiter');
    await open('ai');
    // nothing to work from
    await fireEvent.press(screen.getByTestId('fci-ai-generate'));
    expect(screen.getByTestId('fci-ai-note')).toHaveTextContent(
      'Write a topic or paste some words.',
    );
    await fireEvent.changeText(screen.getByTestId('fci-ai-topic'), 'at the restaurant');
    await fireEvent.press(screen.getByTestId('fci-ai-level-b1'));
    await fireEvent.press(screen.getByTestId('fci-ai-count-10'));
    await fireEvent.press(screen.getByTestId('fci-ai-example'));
    await fireEvent.press(screen.getByTestId('fci-ai-generate'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-ai-note')).toHaveTextContent(
        '2 words added at the end · 3 credits',
      ),
    );
    expect(mockAiWords).toHaveBeenCalledWith({
      course,
      topic: 'at the restaurant',
      words: [],
      level: 'b1',
      count: 10,
      meaning: true,
      example: false,
      directions: '',
      exclude: ['waiter'],
    });
    expect(screen.getByTestId('fci-word-1').props.value).toBe('menu');
    expect(screen.getByTestId('fci-meaning-1').props.value).toBe('the list of dishes');
    expect(screen.getByTestId('fci-example-1-0').props.value).toBe('Can I see the menu?');
    expect(screen.getByTestId('fci-word-2').props.value).toBe('bill');
  });

  test('Generate with AI: a list to complete; no credits left says so', async () => {
    words();
    mockAiWords.mockRejectedValueOnce(
      new ApiError(402, 'forbidden', 'no', { reason: 'plan_limit' }),
    );
    await render(wrap(<InsertScreen />));
    await open('ai');
    await fireEvent.press(screen.getByTestId('fci-ai-mode-list'));
    await fireEvent.changeText(screen.getByTestId('fci-ai-list'), 'cat\n\ndog');
    await fireEvent.press(screen.getByTestId('fci-ai-generate'));
    await waitFor(() => expect(screen.getByTestId('fci-ai-note')).toHaveTextContent(/credits/i));
    expect(mockAiWords.mock.calls[0]![0]).toMatchObject({ topic: '', words: ['cat', 'dog'] });
    expect(screen.getByTestId('fci-empty')).toBeTruthy();
  });

  test('from images: each picture becomes a word row with that picture', async () => {
    words();
    (pickImages as jest.Mock).mockResolvedValueOnce([
      { uri: 'file:///w0.jpg', mime: 'image/jpeg' },
      { uri: 'file:///w1.jpg', mime: 'image/jpeg' },
    ]);
    await render(wrap(<InsertScreen />));
    await open('images');
    expect(screen.queryByTestId('fci-pics-a')).toBeNull();
    await fireEvent.press(screen.getByTestId('fci-pics-q'));
    await fireEvent.press(screen.getByTestId('fci-pics-create'));
    expect(screen.getByTestId('fci-qimg-1-library-thumb')).toBeTruthy();
    expect(screen.getByTestId('fci-word-1').props.value).toBe('');
  });
});

describe('Big Insert: Generate with AI (study)', () => {
  const concepts = [
    { t: 'Bayes theorem', a: 'Bayes', p: null, e: 1 },
    { t: 'Prior', a: 'prior', p: 0, e: 0 },
    { t: 'Something useless', a: '', p: null, e: 0 },
    { t: 'Posterior', a: 'posterior', p: 0, e: 0 },
  ];

  test('from a topic: concepts found, one struck out, cards written in order under their concept, example waiting', async () => {
    const { flashcards, deck, study } = setup();
    mockFcAi.mockImplementation(async (action: string, body: Record<string, unknown>) => {
      if (action === 'concetti') return { concetti: concepts, token: 2 };
      if (action === 'carte') {
        const list = body.concetti as { i: number; t: string }[];
        return {
          carte: list.map((c) => ({
            i: c.i,
            q: `Q ${c.t}`,
            a: `A ${c.t}`,
            ...(c.i === 0 ? { e: 'An urn with balls' } : {}),
          })),
          mancanti: [],
          token: 5,
        };
      }
      return {};
    });
    await render(wrap(<InsertScreen />));
    await open('ai');
    await fireEvent.press(screen.getByTestId('fci-ai-source-topic'));
    await fireEvent.changeText(screen.getByTestId('fci-ai-topic-study'), 'Conditional probability');
    await fireEvent.press(screen.getByTestId('fci-ai-find'));
    await waitFor(() => expect(screen.getByTestId('fci-ai-concepts')).toBeTruthy());
    expect(mockFcAi.mock.calls[0]![1]).toMatchObject({
      fonte: 'argomento',
      titolo: 'Conditional probability',
    });
    await fireEvent.press(screen.getByTestId('fci-ai-concept-2-on'));
    await fireEvent.press(screen.getByTestId('fci-ai-generate-cards'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-ai-study-note')).toHaveTextContent('3 cards generated.'),
    );
    const sent = mockFcAi.mock.calls[1]![1] as {
      concetti: { i: number; t: string; p: number | null; e: number }[];
    };
    expect(sent.concetti).toEqual([
      { i: 0, t: 'Bayes theorem', e: 1, p: null },
      { i: 1, t: 'Prior', e: 0, p: 0 },
      { i: 2, t: 'Posterior', e: 0, p: 0 },
    ]);
    expect(
      ['fci-q-0', 'fci-q-1', 'fci-q-2'].map((id) => screen.getByTestId(id).props.value),
    ).toEqual(['Q Bayes theorem', 'Q Prior', 'Q Posterior']);
    expect(screen.getByTestId('fci-row-1-badge')).toHaveTextContent('↳ Child');
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('1 example pending');
    await fireEvent.press(screen.getByTestId('fci-save'));
    const [card] = flashcards.cards(deck);
    expect(card!.question_desc).toBe('Q Bayes theorem');
    expect(flashcards.subcards(card!.uuid).map((k) => k.question_desc)).toEqual([
      'Q Prior',
      'Q Posterior',
    ]);
    expect(study.examples(card!.uuid).map((e) => e.example_text)).toEqual(['An urn with balls']);
  });

  test('from a file: its text and the concepts it found; fewer concepts merges them', async () => {
    setup();
    (pickDocument as jest.Mock).mockResolvedValueOnce({
      name: 'notes.txt',
      bytes: new TextEncoder().encode('Bayes theorem says something. '.repeat(20)),
    });
    mockFcAi.mockImplementation(async (action: string) => {
      if (action === 'concetti') return { concetti: concepts, token: 2 };
      if (action === 'densita')
        return {
          verso: 'meno',
          modificato: true,
          fusioni: [[1, 3]],
          titoli: ['Prior and posterior'],
        };
      return {};
    });
    await render(wrap(<InsertScreen />));
    await open('ai');
    await fireEvent.press(screen.getByTestId('fci-ai-file'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-ai-file-info')).toHaveTextContent(/notes\.txt/),
    );
    await fireEvent.press(screen.getByTestId('fci-ai-find'));
    await waitFor(() => expect(screen.getByTestId('fci-ai-concepts')).toBeTruthy());
    expect(mockFcAi.mock.calls[0]![1]).toMatchObject({
      fonte: 'file',
      testo: expect.stringContaining('Bayes theorem'),
    });
    await fireEvent.press(screen.getByTestId('fci-ai-fewer'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-ai-concept-1').props.value).toBe('Prior and posterior'),
    );
    expect(screen.queryByTestId('fci-ai-concept-3')).toBeNull();
  });

  test('a new generation replaces the rows there are, after asking', async () => {
    setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockFcAi.mockImplementation(async (action: string, body: Record<string, unknown>) =>
      action === 'concetti'
        ? { concetti: [{ t: 'One', a: '', p: null, e: 0 }] }
        : {
            carte: (body.concetti as { i: number }[]).map((c) => ({
              i: c.i,
              q: 'New Q',
              a: 'New A',
            })),
          },
    );
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'Old');
    await open('ai');
    await fireEvent.press(screen.getByTestId('fci-ai-source-list'));
    await fireEvent.changeText(screen.getByTestId('fci-ai-list-text'), 'One');
    await fireEvent.press(screen.getByTestId('fci-ai-find'));
    await waitFor(() => expect(screen.getByTestId('fci-ai-concepts')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('fci-ai-generate-cards'));
    expect(alert.mock.calls[0]![0]).toBe('Recreate the table?');
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    await waitFor(() => expect(screen.getByTestId('fci-q-0').props.value).toBe('New Q'));
    expect(screen.queryByTestId('fci-q-1')).toBeNull();
    alert.mockRestore();
  });

  test('Improve with AI: a question alone gets its answer written', async () => {
    setup();
    mockFcAi.mockResolvedValueOnce({
      carta: { q: 'What is a limit?', a: 'The value f tends to.', e: 'lim 1/x = 0' },
    });
    await render(wrap(<InsertScreen />));
    await fireEvent.press(screen.getByTestId('fci-add-row'));
    await fireEvent.changeText(screen.getByTestId('fci-q-0'), 'What is a limit?');
    expect(screen.getByTestId('fci-row-0-ai')).toHaveTextContent('Generate with AI');
    await fireEvent.press(screen.getByTestId('fci-row-0-ai'));
    expect(screen.getByText('Generate the answer')).toBeTruthy();
    await fireEvent(screen.getByTestId('fci-improve-example'), 'valueChange', true);
    await fireEvent.press(screen.getByTestId('fci-improve-go'));
    await waitFor(() =>
      expect(screen.getByTestId('fci-a-0').props.value).toBe('The value f tends to.'),
    );
    expect(mockFcAi).toHaveBeenCalledWith(
      'migliora',
      expect.objectContaining({ domanda: 'What is a limit?', risposta: '' }),
    );
    expect(mockFcAi.mock.calls[0]![1]).toMatchObject({
      opzioni: { esempi: true, impegno: 'medio' },
    });
    expect(screen.getByTestId('fci-row-0-examples')).toHaveTextContent('1 example pending');
    expect(screen.getByTestId('fci-row-0-ai')).toHaveTextContent('Improve with AI');
  });
});

describe('Big Edit (fc_insert.php?modo=edit)', () => {
  test('the deck cards are the rows: a change and a removal are saved, nothing is kept as a draft', async () => {
    const { flashcards, deck, db } = setup();
    const a = flashcards.addCard(deck, 'Limit', 'The value f tends to')!;
    const b = flashcards.addCard(deck, 'Derivative', 'The slope')!;
    const kid = flashcards.addSubcard(b, 'Of x²', '2x')!;
    mockParams = { deck, mode: 'edit' };
    await render(wrap(<InsertScreen />));
    expect(screen.getByText('Big Edit')).toBeTruthy();
    expect(screen.getByTestId('fci-q-0-block-0')).toHaveTextContent('Limit');
    expect(screen.getByTestId('fci-q-2-block-0')).toHaveTextContent('Of x²');
    expect(screen.getByTestId('fci-row-2-badge')).toHaveTextContent('↳ Child');
    expect(screen.queryByTestId('fci-row-0-edited')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('fci-a-0-block-0'), 'Where f goes');
    expect(screen.getByTestId('fci-row-0-edited')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fci-row-2-del'));
    await fireEvent.press(screen.getByTestId('fci-save'));
    expect(plainText(flashcards.card(a)!.answer_desc)).toBe('Where f goes');
    expect(flashcards.card(b)).toBeTruthy();
    expect(flashcards.subcard(kid)).toBeNull();
    expect(loadInsertDraft(db, deck)).toBeNull();
  });
});
