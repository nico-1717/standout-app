import { ApiError } from '@/core/api/httpApi';

/**
 * Il Mercato del sito (lib/market/market_api.php, /api/v1/market/*): mazzi di flashcard e appunti in PDF che le
 * persone condividono. Vive solo in rete (niente sincronizzazione): un mazzo ottenuto arriva poi nell'app con la
 * sincronizzazione normale, perché il server lo copia fra i mazzi dell'utente.
 */

export type ListingKind = 'deck' | 'notes';
export type DeckType = 'study' | 'vocab';
export type ListingStatus = 'draft' | 'published' | 'withdrawn' | 'removed';
export type School = '' | 'university' | 'high_school' | 'other';

export interface Listing {
  id: number;
  code: string;
  kind: ListingKind;
  deck_type: DeckType | null;
  title: string;
  description: string;
  tags: string[];
  subject: string;
  school: School;
  known_lang: string | null;
  learn_lang: string | null;
  price_cents: number;
  currency: string;
  status: ListingStatus;
  author: string;
  is_mine: boolean;
  with_media: boolean;
  cover: { url: string | null; color: string; icon: string };
  version: number;
  cards: number;
  decks: number;
  media: number;
  pages: number;
  size: number;
  gets: number;
  rating: { avg: number | null; count: number };
  published_at: string | null;
  updated_at: string | null;
  link: string;
  previews: string[];
  saved?: boolean;
  obtained?: number | null;
  update_available?: boolean;
  /** solo nella libreria */
  got_at?: string;
  deck_id?: number | null;
  deck_uuid?: string | null;
  course_id?: number | null;
  /** solo nei miei annunci */
  source_deck?: string | null;
  gets_week?: number;
  removed_reason?: string | null;
}

export interface PreviewCard {
  q: string;
  a: string;
  meaning?: string;
  q_image: string | null;
  a_image: string | null;
  deck: string;
}

export interface Review {
  rating: number;
  body: string;
  version: number;
  at: string;
  name: string;
}

export interface ListingDetail extends Listing {
  preview: PreviewCard[];
  contents: { name: string; depth: number; cards: number; color: string; icon: string }[];
  versions: { number: number; notes: string; cards: number; pages: number; published_at: string }[];
  reviews: Review[];
  stars: number[];
  my_review: { rating: number; body: string } | null;
  can_review: boolean;
  my_copy: {
    version: number;
    deck_uuid: string | null;
    deck_id: number | null;
    course_id: number | null;
    at: string;
  } | null;
  also: Listing[];
  removed_reason: string | null;
  can_moderate: boolean;
  author_blocked: boolean;
  author_id?: number;
}

export interface MarketHome {
  sections: { key: string; items: Listing[] }[];
  subjects: { subject: string; n: number }[];
  languages: { learn: string; n: number }[];
  total: number;
  updates: number;
  can_moderate: boolean;
}

export interface SearchResult {
  total: number;
  offset: number;
  items: Listing[];
  more: boolean;
}

export interface SourceDeck {
  id: number;
  type: DeckType;
  name: string;
  color: string;
  icon: string;
  decks: number;
  cards: number;
  known_lang: string | null;
  learn_lang: string | null;
  listing: { code: string; status: ListingStatus } | null;
  /** i sotto-mazzi: si offre il mazzo intero oppure uno dentro */
  children?: SourceDeck[];
  /** il mazzo sta in un ramo archiviato: va nella sezione "Archiviati" */
  archived?: boolean;
}

function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** I mazzi (a qualsiasi livello) il cui nome contiene tutte le parole, col percorso dei mazzi che li contengono. */
export function findSources(
  list: SourceDeck[],
  query: string,
  path: string[] = [],
): { deck: SourceDeck; path: string[] }[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list.flatMap((d) => {
    const name = plain(d.name);
    const here = words.every((w) => name.includes(w)) ? [{ deck: d, path }] : [];
    return [...here, ...findSources(d.children ?? [], query, [...path, d.name])];
  });
}

/** I mazzi dell'albero in un solo elenco (padri prima dei figli). */
export function flattenSources(list: SourceDeck[]): SourceDeck[] {
  return list.flatMap((d) => [d, ...flattenSources(d.children ?? [])]);
}

export interface SourceDetail extends Omit<SourceDeck, 'listing' | 'children'> {
  media: number;
  bytes: number;
  images: { file: string; folder: string; url: string }[];
}

export interface Report {
  id: number;
  reason: string;
  body: string;
  status: string;
  created_at: string;
  code: string;
  title: string;
  listing_status: ListingStatus;
  author_id: number;
  author_username: string | null;
  reports_total: number;
}

export type SearchFilters = Partial<
  Record<
    | 'q'
    | 'kind'
    | 'type'
    | 'learn'
    | 'known'
    | 'subject'
    | 'school'
    | 'media'
    | 'min_cards'
    | 'min_rating'
    | 'sort'
    | 'offset',
    string
  >
>;

/** Un file da caricare (React Native: uri + nome + tipo). */
export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

export interface PublishInput {
  kind: ListingKind;
  deck_type?: DeckType;
  deck_id?: number;
  title: string;
  description: string;
  subject: string;
  school: School;
  tags: string[];
  anonymous: boolean;
  with_media?: boolean;
  cover_image?: string | null;
  color?: string;
  version_notes?: string;
  file?: UploadFile;
  cover?: UploadFile;
}

/** Un errore del Mercato: il `code` del server e, se c'è, il campo e il motivo. */
export class MarketError extends ApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    public readonly field?: string,
    public readonly reason?: string,
  ) {
    super(status, code, message);
  }
}

type TokenSupplier = () => Promise<string>;

export class MarketApi {
  constructor(
    private readonly baseUrl: string,
    private readonly token: TokenSupplier,
    private readonly appVersion = '0.0.0',
    private readonly platform = 'unknown',
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  /** L'indirizzo del sito (per il link pubblico di un annuncio). */
  site(path: string): string {
    return this.baseUrl.replace(/\/$/, '') + path;
  }

  private async headers(json: boolean): Promise<Record<string, string>> {
    const h: Record<string, string> = {
      Authorization: `Bearer ${await this.token()}`,
      'X-App-Version': this.appVersion,
      'X-App-Platform': this.platform,
      Accept: 'application/json',
    };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  private async call<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    form?: FormData,
  ): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchFn(this.baseUrl.replace(/\/$/, '') + '/api/v1/market/' + path, {
        method,
        headers: await this.headers(!form),
        body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      });
    } catch {
      throw new MarketError(0, 'offline', 'No connection');
    }
    let j: Record<string, unknown> = {};
    try {
      j = (await res.json()) as Record<string, unknown>;
    } catch {
      /* pagina d'errore: resta {} */
    }
    if (!res.ok || j.ok !== true) {
      throw new MarketError(
        res.status,
        String(j.code ?? 'http_error'),
        String(j.error ?? `HTTP ${res.status}`),
        typeof j.field === 'string' ? j.field : undefined,
        typeof j.reason === 'string' ? j.reason : undefined,
      );
    }
    return j as T;
  }

  home(): Promise<MarketHome> {
    return this.call('GET', 'home');
  }

  search(f: SearchFilters): Promise<SearchResult> {
    const q = Object.entries(f)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    return this.call('GET', 'search' + (q ? '?' + q : ''));
  }

  async suggest(q: string): Promise<{ text: string; kind: string }[]> {
    const r = await this.call<{ suggestions: { text: string; kind: string }[] }>(
      'GET',
      'suggest?q=' + encodeURIComponent(q),
    );
    return r.suggestions;
  }

  async listing(code: string): Promise<ListingDetail> {
    return (await this.call<{ listing: ListingDetail }>('GET', 'listings/' + code)).listing;
  }

  get(code: string): Promise<{
    deck_id: number | null;
    deck_uuid: string | null;
    course_id: number | null;
    version: number;
  }> {
    return this.call('POST', `listings/${code}/get`, {});
  }

  review(code: string, rating: number, body: string): Promise<unknown> {
    return this.call('PUT', `listings/${code}/review`, { rating, body });
  }

  deleteReview(code: string): Promise<unknown> {
    return this.call('DELETE', `listings/${code}/review`);
  }

  report(code: string, reason: string, body: string): Promise<unknown> {
    return this.call('POST', `listings/${code}/report`, { reason, body });
  }

  async save(code: string, saved: boolean): Promise<boolean> {
    return (await this.call<{ saved: boolean }>('POST', `listings/${code}/save`, { saved })).saved;
  }

  mine(): Promise<{ listings: Listing[]; blocked: boolean }> {
    return this.call('GET', 'mine');
  }

  library(): Promise<{ obtained: Listing[]; saved: Listing[] }> {
    return this.call('GET', 'library');
  }

  sources(): Promise<{
    decks: SourceDeck[];
    blocked: boolean;
    author_name: string;
    max_cards: number;
    max_pdf: number;
  }> {
    return this.call('GET', 'sources');
  }

  async source(type: DeckType, id: number): Promise<SourceDetail> {
    return (await this.call<{ deck: SourceDetail }>('GET', `sources/${type}/${id}`)).deck;
  }

  private form(
    fields: Record<string, string>,
    files: Record<string, UploadFile | undefined>,
  ): FormData {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [k, f] of Object.entries(files)) {
      // React Native: un file si manda come { uri, name, type }
      if (f) fd.append(k, f as unknown as Blob);
    }
    return fd;
  }

  private fields(p: Partial<PublishInput>): Record<string, string> {
    const o: Record<string, string> = {};
    if (p.title !== undefined) o.title = p.title;
    if (p.description !== undefined) o.description = p.description;
    if (p.subject !== undefined) o.subject = p.subject;
    if (p.school !== undefined) o.school = p.school;
    if (p.tags !== undefined) o.tags = p.tags.join(',');
    if (p.anonymous !== undefined) o.anonymous = p.anonymous ? '1' : '0';
    if (p.color !== undefined) o.color = p.color;
    if (p.cover_image !== undefined) o.cover_image = p.cover_image ?? '';
    return o;
  }

  async publish(p: PublishInput): Promise<string> {
    const base = {
      ...this.fields(p),
      kind: p.kind,
      consent_own: '1',
      consent_stays: '1',
      version_notes: p.version_notes ?? '',
    };
    if (p.kind === 'notes') {
      const r = await this.call<{ code: string }>(
        'POST',
        'listings',
        undefined,
        this.form(base, { file: p.file, cover: p.cover }),
      );
      return r.code;
    }
    const r = await this.call<{ code: string }>('POST', 'listings', {
      ...base,
      deck_type: p.deck_type,
      deck_id: p.deck_id,
      with_media: p.with_media ? 1 : 0,
    });
    return r.code;
  }

  edit(code: string, p: Partial<PublishInput>): Promise<unknown> {
    if (p.cover)
      return this.call(
        'POST',
        `listings/${code}/edit`,
        undefined,
        this.form(this.fields(p), { cover: p.cover }),
      );
    return this.call('POST', `listings/${code}/edit`, this.fields(p));
  }

  async newVersion(code: string, notes: string, file?: UploadFile): Promise<number> {
    const r = file
      ? await this.call<{ version: number }>(
          'POST',
          `listings/${code}/versions`,
          undefined,
          this.form({ version_notes: notes }, { file }),
        )
      : await this.call<{ version: number }>('POST', `listings/${code}/versions`, {
          version_notes: notes,
        });
    return r.version;
  }

  withdraw(code: string, withdrawn: boolean): Promise<unknown> {
    return this.call('POST', `listings/${code}/withdraw`, { withdrawn });
  }

  /** L'indirizzo del PDF e le intestazioni per scaricarlo (serve il token). */
  async fileRequest(code: string): Promise<{ url: string; headers: Record<string, string> }> {
    return {
      url: this.baseUrl.replace(/\/$/, '') + `/api/v1/market/listings/${code}/file`,
      headers: await this.headers(false),
    };
  }

  moderation(status: string): Promise<{
    reports: Report[];
    blocked: { user_id: number; reason: string; blocked_at: string; username: string | null }[];
  }> {
    return this.call('GET', 'mod?status=' + encodeURIComponent(status));
  }

  modReport(id: number, status: string): Promise<unknown> {
    return this.call('POST', `mod/reports/${id}`, { status });
  }

  modListing(code: string, remove: boolean, reason: string): Promise<unknown> {
    return this.call('POST', `mod/listings/${code}`, { remove, reason });
  }

  modUser(id: number, blocked: boolean, reason: string): Promise<unknown> {
    return this.call('POST', `mod/users/${id}`, { blocked, reason });
  }
}
