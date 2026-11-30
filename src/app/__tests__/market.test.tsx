import { act, fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import type { Listing, ListingDetail, MarketHome } from '@/features/market/api';

import MarketLibraryScreen from '../market-library';
import MarketListingScreen from '../market-listing';
import MarketModScreen from '../market-mod';
import MarketSellScreen from '../market-sell';
import MarketScreen from '../market';

let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockChanged = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const React = jest.requireActual('react');
    React.useEffect(cb, [cb]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-file-system', () => {
  class File {
    uri = 'file:///cache/x.pdf';
    exists = false;
    delete() {}
    static downloadFileAsync = jest.fn(() => Promise.resolve({ uri: 'file:///cache/x.pdf' }));
  }
  return { File, Paths: { cache: '/cache' } };
});

const listing = (over: Partial<Listing> = {}): Listing => ({
  id: 1,
  code: 'abcdefghij',
  kind: 'deck',
  deck_type: 'study',
  title: 'Anatomy: the skeleton',
  description: 'All the bones.',
  tags: ['anatomy'],
  subject: 'Anatomy',
  school: 'university',
  known_lang: null,
  learn_lang: null,
  price_cents: 0,
  currency: 'EUR',
  status: 'published',
  author: 'nico',
  is_mine: false,
  with_media: true,
  cover: { url: null, color: '#FF2D55', icon: 'omino' },
  version: 1,
  cards: 27,
  decks: 2,
  media: 1,
  pages: 0,
  size: 0,
  gets: 3,
  rating: { avg: 4.5, count: 2 },
  published_at: '2026-11-29 10:00:00',
  updated_at: '2026-11-29 10:00:00',
  link: '/market/d/abcdefghij',
  previews: [],
  saved: false,
  obtained: null,
  update_available: false,
  ...over,
});

const detail = (over: Partial<ListingDetail> = {}): ListingDetail => ({
  ...listing(),
  preview: [{ q: 'What is the femur?', a: 'A bone', q_image: null, a_image: null, deck: 'Bones' }],
  contents: [
    { name: 'Anatomy', depth: 0, cards: 20, color: '#FF2D55', icon: 'omino' },
    { name: 'Bones', depth: 1, cards: 7, color: '#007AFF', icon: 'cartella' },
  ],
  versions: [{ number: 1, notes: '', cards: 27, pages: 0, published_at: '2026-11-29 10:00:00' }],
  reviews: [{ rating: 5, body: 'Great', version: 1, at: '2026-11-29 10:00:00', name: 'a•••' }],
  stars: [0, 0, 0, 1, 1],
  my_review: null,
  can_review: false,
  my_copy: null,
  also: [],
  removed_reason: null,
  can_moderate: false,
  author_blocked: false,
  ...over,
});

const home: MarketHome = {
  sections: [{ key: 'new', items: [listing()] }],
  subjects: [{ subject: 'Anatomy', n: 1 }],
  languages: [],
  total: 1,
  updates: 1,
  can_moderate: false,
};

const mockMarket = {
  home: jest.fn(() => Promise.resolve(home)),
  search: jest.fn(() => Promise.resolve({ total: 1, offset: 0, items: [listing()], more: false })),
  suggest: jest.fn(() => Promise.resolve([{ text: 'Anatomy', kind: 'subject' }])),
  listing: jest.fn(() => Promise.resolve(detail())),
  get: jest.fn(() =>
    Promise.resolve({ deck_id: 9, deck_uuid: 'u-9', course_id: null, version: 1 }),
  ),
  save: jest.fn(() => Promise.resolve(true)),
  review: jest.fn(() => Promise.resolve({})),
  deleteReview: jest.fn(() => Promise.resolve({})),
  report: jest.fn(() => Promise.resolve({})),
  library: jest.fn(() =>
    Promise.resolve({
      obtained: [
        listing({
          obtained: 1,
          update_available: true,
          version: 2,
          deck_uuid: 'u-9',
          got_at: '2026-11-29 10:00:00',
        }),
      ],
      saved: [listing({ code: 'savedcode1', saved: true })],
    }),
  ),
  mine: jest.fn(() =>
    Promise.resolve({
      listings: [listing({ code: 'minecode01', is_mine: true, source_deck: 'Anatomy' })],
      blocked: false,
    }),
  ),
  sources: jest.fn(() =>
    Promise.resolve({
      decks: [
        {
          id: 5,
          type: 'study',
          name: 'Anatomy',
          color: '#FF2D55',
          icon: 'omino',
          decks: 2,
          cards: 27,
          known_lang: null,
          learn_lang: null,
          listing: null,
          children: [
            {
              id: 7,
              type: 'study',
              name: 'Bones',
              color: '#34C759',
              icon: 'cartella',
              decks: 1,
              cards: 12,
              known_lang: null,
              learn_lang: null,
              listing: null,
              children: [],
            },
          ],
        },
        {
          id: 6,
          type: 'study',
          name: 'Maths',
          color: '#5856D6',
          icon: 'sigma',
          decks: 1,
          cards: 10,
          known_lang: null,
          learn_lang: null,
          listing: { code: 'mathscode1', status: 'published' },
        },
        {
          id: 8,
          type: 'study',
          name: 'Old Chemistry',
          color: '#FF9500',
          icon: 'cartella',
          decks: 1,
          cards: 5,
          known_lang: null,
          learn_lang: null,
          listing: null,
          archived: true,
          children: [],
        },
      ],
      blocked: false,
      author_name: 'nico',
      max_cards: 5000,
      max_pdf: 20971520,
    }),
  ),
  source: jest.fn(() =>
    Promise.resolve({
      id: 5,
      type: 'study',
      name: 'Anatomy',
      color: '#FF2D55',
      icon: 'omino',
      decks: 2,
      cards: 27,
      known_lang: null,
      learn_lang: null,
      media: 0,
      bytes: 0,
      images: [],
    }),
  ),
  publish: jest.fn(() => Promise.resolve('newcode123')),
  edit: jest.fn(() => Promise.resolve({})),
  newVersion: jest.fn(() => Promise.resolve(2)),
  withdraw: jest.fn(() => Promise.resolve({})),
  fileRequest: jest.fn(() => Promise.resolve({ url: 'https://x/file', headers: {} })),
  moderation: jest.fn(() =>
    Promise.resolve({
      reports: [
        {
          id: 3,
          reason: 'copyright',
          body: 'Copied',
          status: 'open',
          created_at: '2026-11-29 10:00:00',
          code: 'abcdefghij',
          title: 'Anatomy',
          listing_status: 'published',
          author_id: 101,
          author_username: 'nico',
          reports_total: 1,
        },
      ],
      blocked: [],
    }),
  ),
  modReport: jest.fn(() => Promise.resolve({})),
  modListing: jest.fn(() => Promise.resolve({})),
  modUser: jest.fn(() => Promise.resolve({})),
  site: (p: string) => 'https://standout.test' + p,
};
const mockServices = {
  flashcards: { deck: (u: string) => (u === 'u-9' ? { uuid: u } : null) },
  languages: { deck: () => null },
};

jest.mock('@/core/app/AppProvider', () => ({
  useApp: () => ({ market: mockMarket, services: mockServices, changed: mockChanged }),
}));

const wrap = (el: React.ReactElement) => <ThemeProvider>{el}</ThemeProvider>;
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  mockParams = {};
  mockPush.mockClear();
  mockReplace.mockClear();
  mockChanged.mockClear();
  Object.values(mockMarket).forEach(
    (f) => typeof f === 'function' && 'mockClear' in f && (f as jest.Mock).mockClear(),
  );
});

describe('Market: shop', () => {
  test('shows the sections, searches with suggestions and opens a listing', async () => {
    await render(wrap(<MarketScreen />));
    await flush();
    expect(screen.getByTestId('mk-section-new')).toBeTruthy();
    expect(screen.getByText('Anatomy: the skeleton')).toBeTruthy();
    // il pallino della libreria: c'è una versione nuova
    expect(screen.getByTestId('mk-open-library')).toHaveTextContent('1');

    await fireEvent.changeText(screen.getByTestId('mk-search'), 'anat');
    await act(() => new Promise((r) => setTimeout(r, 260)));
    expect(mockMarket.suggest).toHaveBeenCalledWith('anat');
    await fireEvent.press(screen.getByTestId('mk-sugg-Anatomy'));
    await flush();
    expect(mockMarket.search).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Anatomy' }));
    expect(screen.getByTestId('mk-results')).toHaveTextContent(/1 result/);

    await fireEvent.press(screen.getByTestId('mk-card-abcdefghij'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/market-listing',
      params: { code: 'abcdefghij' },
    });
  });

  test('type chips and the filters sheet change the search; the heart saves', async () => {
    await render(wrap(<MarketScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mk-type-notes'));
    await flush();
    expect(mockMarket.search).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'notes' }));
    await fireEvent.press(screen.getByTestId('mk-filters'));
    await fireEvent.press(screen.getByTestId('mk-f-min_rating-4'));
    await fireEvent.press(screen.getByTestId('mk-filters-ok'));
    await flush();
    expect(mockMarket.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'notes', min_rating: '4' }),
    );
    await fireEvent.press(screen.getByTestId('mk-heart-abcdefghij'));
    await flush();
    expect(mockMarket.save).toHaveBeenCalledWith('abcdefghij', true);
  });
});

describe('Market: listing', () => {
  test('get a deck, then open it; flip a preview card', async () => {
    mockParams = { code: 'abcdefghij' };
    await render(wrap(<MarketListingScreen />));
    await flush();
    expect(screen.getByTestId('mkl-title')).toHaveTextContent('Anatomy: the skeleton');
    await fireEvent.press(screen.getAllByTestId('mk-flip')[0]!);
    expect(screen.getByText('A bone')).toBeTruthy();

    mockMarket.listing.mockResolvedValueOnce(
      detail({
        my_copy: {
          version: 1,
          deck_uuid: 'u-9',
          deck_id: 9,
          course_id: null,
          at: '2026-11-29 10:00:00',
        },
        can_review: true,
      }),
    );
    await fireEvent.press(screen.getByTestId('mkl-get'));
    await flush();
    expect(mockMarket.get).toHaveBeenCalledWith('abcdefghij');
    expect(mockChanged).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('mkl-open-deck'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-deck', params: { id: 'u-9' } });

    // la recensione
    await fireEvent.press(screen.getByTestId('mkl-star-4'));
    await fireEvent.changeText(screen.getByTestId('mkl-review-text'), 'Useful');
    await fireEvent.press(screen.getByTestId('mkl-review-save'));
    await flush();
    expect(mockMarket.review).toHaveBeenCalledWith('abcdefghij', 4, 'Useful');
  });

  test('report a listing', async () => {
    mockParams = { code: 'abcdefghij' };
    await render(wrap(<MarketListingScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mkl-report'));
    await fireEvent.press(screen.getByTestId('mkl-reason-spam'));
    await fireEvent.press(screen.getByTestId('mkl-report-send'));
    await flush();
    expect(mockMarket.report).toHaveBeenCalledWith('abcdefghij', 'spam', '');
  });

  test('my own listing offers edit and new version, not get', async () => {
    mockParams = { code: 'abcdefghij' };
    mockMarket.listing.mockResolvedValueOnce(detail({ is_mine: true }));
    await render(wrap(<MarketListingScreen />));
    await flush();
    expect(screen.queryByTestId('mkl-get')).toBeNull();
    await fireEvent.press(screen.getByTestId('mkl-new-version'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/market-sell',
      params: { edit: 'abcdefghij', section: 'version' },
    });
  });
});

describe('Market: offer', () => {
  test('archived decks are grouped at the end, and the search finds decks at any depth', async () => {
    await render(wrap(<MarketSellScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mks-kind-deck'));
    expect(screen.getByTestId('mks-archived')).toBeTruthy();
    expect(screen.getByTestId('mks-deck-study-8')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('mks-deck-search'), 'bone');
    expect(screen.getByTestId('mks-deck-study-7')).toBeTruthy();
    expect(screen.getByText(/Anatomy · /)).toBeTruthy();
    expect(screen.queryByTestId('mks-deck-study-6')).toBeNull();
    expect(screen.queryByTestId('mks-archived')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('mks-deck-search'), 'zzz');
    expect(screen.getByTestId('mks-deck-none')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mks-deck-search-clear'));
    expect(screen.getByTestId('mks-deck-study-5')).toBeTruthy();
  });

  test('a deck with decks inside opens with the arrow, and one inside can be chosen', async () => {
    await render(wrap(<MarketSellScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mks-kind-deck'));
    expect(screen.getByText(/all 2 decks inside/)).toBeTruthy();
    expect(screen.queryByTestId('mks-deck-study-7')).toBeNull();
    expect(screen.queryByTestId('mks-open-study-6')).toBeNull();
    await fireEvent.press(screen.getByTestId('mks-open-study-5'));
    expect(screen.getByTestId('mks-deck-study-7')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mks-open-study-5'));
    expect(screen.queryByTestId('mks-deck-study-7')).toBeNull();
    await fireEvent.press(screen.getByTestId('mks-open-study-5'));
    await fireEvent.press(screen.getByTestId('mks-deck-study-7'));
    await flush();
    expect(mockMarket.source).toHaveBeenLastCalledWith('study', 7);
  });

  test('pick a deck, fill the details, accept and publish', async () => {
    await render(wrap(<MarketSellScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mks-kind-deck'));
    // un mazzo già nel Mercato apre il suo annuncio
    await fireEvent.press(screen.getByTestId('mks-deck-study-6'));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/market-sell',
      params: { edit: 'mathscode1', section: 'version' },
    });
    await fireEvent.press(screen.getByTestId('mks-deck-study-5'));
    await flush();
    expect(screen.getByTestId('mks-title').props.value).toBe('Anatomy');
    await fireEvent.changeText(screen.getByTestId('mks-subject'), 'Anatomy');
    await fireEvent.changeText(screen.getByTestId('mks-tag-input'), 'bones');
    await fireEvent(screen.getByTestId('mks-tag-input'), 'submitEditing');
    await fireEvent.press(screen.getByTestId('mks-next'));
    expect(screen.getByTestId('mks-publish')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('mks-consent-own'));
    await fireEvent.press(screen.getByTestId('mks-consent-stays'));
    await fireEvent.press(screen.getByTestId('mks-publish'));
    await flush();
    expect(mockMarket.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'deck',
        deck_type: 'study',
        deck_id: 5,
        title: 'Anatomy',
        subject: 'Anatomy',
        tags: ['bones'],
      }),
    );
    expect(screen.getByTestId('mks-done')).toBeTruthy();
  });

  test('edit mode saves details and publishes a new version', async () => {
    mockParams = { edit: 'abcdefghij' };
    mockMarket.listing.mockResolvedValueOnce(detail({ is_mine: true }));
    await render(wrap(<MarketSellScreen />));
    await flush();
    await fireEvent.changeText(screen.getByTestId('mks-title'), 'Anatomy 2');
    await fireEvent.press(screen.getByTestId('mks-save'));
    await flush();
    expect(mockMarket.edit).toHaveBeenCalledWith(
      'abcdefghij',
      expect.objectContaining({ title: 'Anatomy 2' }),
    );
    await fireEvent.changeText(screen.getByTestId('mks-version-notes'), '10 new cards');
    await fireEvent.press(screen.getByTestId('mks-version-publish'));
    await flush();
    expect(mockMarket.newVersion).toHaveBeenCalledWith('abcdefghij', '10 new cards', undefined);
  });
});

describe('Market: library and moderation', () => {
  test('library shows the update, gets it and opens the deck; tabs switch', async () => {
    await render(wrap(<MarketLibraryScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mkb-update-abcdefghij'));
    await flush();
    expect(mockMarket.get).toHaveBeenCalledWith('abcdefghij');
    await fireEvent.press(screen.getByTestId('mkb-open-abcdefghij'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fc-deck', params: { id: 'u-9' } });
    await fireEvent.press(screen.getByTestId('mkb-tab-saved'));
    expect(screen.getByTestId('mk-card-savedcode1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mkb-tab-mine'));
    expect(screen.getByTestId('mkb-edit-minecode01')).toBeTruthy();
  });

  test('moderation removes a listing with a reason', async () => {
    await render(wrap(<MarketModScreen />));
    await flush();
    await fireEvent.press(screen.getByTestId('mkm-remove-3'));
    await fireEvent.changeText(screen.getByTestId('mkm-reason'), 'copied photos');
    await fireEvent.press(screen.getByTestId('mkm-confirm'));
    await flush();
    expect(mockMarket.modListing).toHaveBeenCalledWith('abcdefghij', true, 'copied photos');
  });
});
