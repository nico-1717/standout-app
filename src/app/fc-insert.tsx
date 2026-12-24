import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import type { MediaTable } from '@/core/media/mediaQueue';
import { pickImage, pickImages } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import { Icon } from '@/features/flashcards/game/GameUi';
import { ImageMatchSheet } from '@/features/flashcards/ImageMatchSheet';
import { needsMatching, singleCards, type ImageCard } from '@/features/flashcards/imageMatch';
import { DEFAULT_AI_OPTIONS, type AiOptions } from '@/features/flashcards/AiOptions';
import { excerptFor, textIndex } from '@/features/flashcards/aiSource';
import { ImproveSheet } from '@/features/flashcards/ImproveSheet';
import { InsertRowCard, ROW_ICONS } from '@/features/flashcards/InsertRowCard';
import { InsertSection, PanelNote, SECTION_ICONS } from '@/features/flashcards/InsertSection';
import {
  addEmptyRow,
  addKid,
  blockEnd,
  canJoin,
  canMove,
  canUnjoin,
  cardCount,
  deleteRow,
  filled,
  hasPending,
  joinRow,
  loadInsertDraft,
  type MediaKey,
  moveRow,
  restoreRow,
  type Row,
  rowSnap,
  type RowStore,
  rowStatus,
  saveInsertDraft,
  saveRows,
  syncExamples,
  type SavedExample,
  unjoinRow,
} from '@/features/flashcards/insertRows';
import { MAX_LINK_JOBS, attachLinkImages, type LinkJob } from '@/features/flashcards/linkImages';
import { plainText } from '@/features/flashcards/cardList';
import { PasteImport } from '@/features/flashcards/PasteImport';
import { SaveBox, type LeaveAct, useLeaveGuard } from '@/features/flashcards/SaveBar';
import type { ImportedCard } from '@/features/flashcards/smartImport';
import { StudyInsertFields } from '@/features/flashcards/StudyInsertFields';
import { StudyAiPanel, type AiCard, type AiContext } from '@/features/flashcards/StudyAiPanel';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { AiWordsPanel, type AiWord } from '@/features/languages/AiWordsPanel';
import { langName } from '@/features/languages/langs';
import { RoundFlag } from '@/features/languages/VocabCardBody';
import { WordInsertRow } from '@/features/languages/WordInsertRow';
import { PrimaryButton } from '@/ui/kit';

/** The website's autosave waits this long after the last change (fc_autosave_bar.js, attesa). */
const AUTOSAVE_WAIT = 1800;
const STUDY_SLOT: Record<MediaKey, string> = {
  qi: 'question_image',
  ai: 'answer_image',
  qa: 'question_audio',
  aa: 'answer_audio',
};

/** The examples of a word that have a text (one with only a picture or a sound stays on the word's page). */
const savedExamples = (
  services: NonNullable<ReturnType<typeof useApp>['services']>,
  id: string,
): SavedExample[] =>
  services.languages
    .examples(id)
    .map((e) => ({ id: e.uuid, t: (e.example_text ?? '').trim() }))
    .filter((e) => e.t);

/** Every card of the deck as saved rows (Big Edit): cards and their sub-cards, in the deck's order. */
function deckRows(
  services: NonNullable<ReturnType<typeof useApp>['services']>,
  deck: string,
  vocab: boolean,
): Row[] {
  const out: Row[] = [];
  const add = (raw: Row) => {
    const r = vocab && raw.id ? syncExamples(raw, savedExamples(services, raw.id)) : raw;
    out.push({ ...r, snap: rowSnap(r) });
  };
  const opt = (v: string | null | undefined) => (v ? v : undefined);
  if (vocab) {
    for (const w of services.languages.words(deck)) {
      add({
        q: w.word,
        a: w.translation ?? '',
        id: w.uuid,
        ...(w.meaning ? { m: w.meaning } : {}),
        ...(w.notes ? { n: w.notes } : {}),
      });
      for (const c of services.languages.children(w.uuid))
        add({
          q: c.word,
          a: c.translation ?? '',
          id: c.uuid,
          kid: true,
          wasKid: true,
          under: w.uuid,
          ...(opt(c.meaning) ? { m: c.meaning! } : {}),
          ...(opt(c.notes) ? { n: c.notes! } : {}),
        });
    }
    return out;
  }
  for (const c of services.flashcards.cards(deck)) {
    add({ q: c.question_desc ?? '', a: c.answer_desc ?? '', id: c.uuid, rich: true });
    for (const k of services.flashcards.subcards(c.uuid))
      add({
        q: k.question_desc ?? '',
        a: k.answer_desc ?? '',
        id: k.uuid,
        kid: true,
        wasKid: true,
        under: c.uuid,
        rich: true,
      });
  }
  return out;
}

/**
 * «Big Insert» (fc_insert.php with fc_ai_panel.php): many cards into a deck at once, as on the website. At the top the
 * destination category; then the sections that fill the rows (Generate with AI for the words of a language, Generate
 * from images, Import from Excel or text); then the rows themselves, which stay on the page once saved (and are
 * updated by the next save). The green button saves, the switch saves by itself; leaving with something not saved
 * asks first. Parameter `deck`.
 */
export default function InsertScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, changed, localPrefs, updateLocalPrefs } = useApp();
  const params = useLocalSearchParams<{ deck?: string; mode?: string }>();
  // «Big Edit» (fc_insert.php?modo=edit): every card of the deck in the rows, saved as they are changed
  const editing = params.mode === 'edit';
  const pageDeck = params.deck ?? '';
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);

  // a study deck, or a language deck (then the rows are words, as the website's vocabGridHTML)
  const vocabPage =
    !!services && !services.flashcards.deck(pageDeck) && !!services.languages.deck(pageDeck);
  const exists = (id: string, kid: boolean): boolean => {
    if (!services) return false;
    if (vocabPage) return kid ? !!services.languages.child(id) : !!services.languages.word(id);
    return kid ? !!services.flashcards.subcard(id) : !!services.flashcards.card(id);
  };

  const [deckId, setDeckId] = useState(pageDeck);
  // the examples saved on a word are in the fields of its row
  const withExamples = (r: Row): Row =>
    services && vocabPage && r.id ? syncExamples(r, savedExamples(services, r.id)) : r;
  const [rows, setRows] = useState<Row[]>(() =>
    !services
      ? []
      : editing
        ? deckRows(services, pageDeck, vocabPage)
        : (loadInsertDraft(services.db, pageDeck, exists) ?? []).map(withExamples),
  );
  const rowsRef = useRef(rows);
  const latest = useRef<Row[] | null>(null);
  const discarded = useRef(false);
  const [compact, setCompact] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; err?: boolean } | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  // the rows were moved (arrows, drag, Child / Detach): the next save puts the cards in the page's order
  const [reordered, setReordered] = useState(false);
  // «Generate with AI» (study): its settings (also used by «Improve with AI»), the document and concepts it read,
  // and the row being improved (a new key for each opening: a fresh sheet)
  const [aiOptions, setAiOptions] = useState<AiOptions>(DEFAULT_AI_OPTIONS);
  const aiContext = useRef<AiContext | null>(null);
  const [improve, setImprove] = useState<{ i: number; key: number } | null>(null);
  const [choosingDeck, setChoosingDeck] = useState(false);
  // «Generate from images»: the photos chosen for the questions and the answers, and the pairing sheet
  const [qPics, setQPics] = useState<string[]>([]);
  const [aPics, setAPics] = useState<string[]>([]);
  const [matching, setMatching] = useState(false);
  const [pictures, setPictures] = useState<{
    done: number;
    total: number;
    added: number | null;
  } | null>(null);
  const autosave = localPrefs.fcAutosave;
  const pending = hasPending(rows) || reordered;

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  // …also when they change elsewhere (the word's own page, a sync)
  useEffect(() => {
    if (!vocabPage) return;
    setRows((cur) => {
      const next = cur.map(withExamples);
      return next.some((r, i) => r !== cur[i]) ? next : cur;
    });
    // only when the data changes: `withExamples` reads it fresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, vocabPage]);
  // every row gets a stable key (rows move, and a rich editor keeps its own state)
  const nextKey = useRef(1);
  useEffect(() => {
    if (rows.every((r) => r.rk)) return;
    setRows((cur) => cur.map((r) => (r.rk ? r : { ...r, rk: nextKey.current++ })));
  }, [rows]);
  // Enter moves between the word fields (see enterFrom)
  const fields = useRef(new Map<string, ComponentRef<typeof TextInput> | null>());
  const focusNext = useRef<number | null>(null);
  useEffect(() => {
    const at = focusNext.current;
    const rk = at === null ? undefined : rows[at]?.rk;
    if (!rk) return;
    focusNext.current = null;
    fields.current.get(`${rk}-word`)?.focus();
  }, [rows]);
  // le righe scritte restano sul telefono mentre si scrive (fino al salvataggio)
  useEffect(() => {
    if (!services || !pageDeck || editing) return;
    latest.current = rows;
    const id = setTimeout(() => {
      if (!discarded.current) saveInsertDraft(services.db, pageDeck, rows);
      latest.current = null;
    }, 400);
    return () => clearTimeout(id);
  }, [services, pageDeck, rows, editing]);
  // uscendo dalla pagina si salva subito quello che il timer non ha ancora scritto
  useEffect(
    () => () => {
      if (services && pageDeck && latest.current && !discarded.current && !editing)
        saveInsertDraft(services.db, pageDeck, latest.current);
    },
    [services, pageDeck, editing],
  );

  const saveRef = useRef<(manual: boolean) => void>(() => undefined);
  // the switch on: saved by itself after a pause (not while a father is being chosen)
  useEffect(() => {
    if (!autosave || !pending || picking !== null) return;
    const id = setTimeout(() => saveRef.current(false), AUTOSAVE_WAIT);
    return () => clearTimeout(id);
  }, [rows, autosave, pending, picking]);

  const leaveAct = useRef<LeaveAct | null>(null);
  const { leave } = useLeaveGuard(pending, leaveAct);

  if (!services) return null;
  const studyDeck = vocabPage ? null : services.flashcards.deck(deckId);
  const langDeck = vocabPage ? services.languages.deck(deckId) : null;
  const deck = studyDeck ?? langDeck;
  if (!deck) return null;
  const course = langDeck ? services.languages.course(langDeck.course_uuid) : null;
  const vocab = !!(langDeck && course);
  const ui = i18n.language?.startsWith('it') ? 'it' : 'en';
  const learn = course ? { code: course.learn_lang, name: langName(course.learn_lang, ui) } : null;
  const known = course ? { code: course.known_lang, name: langName(course.known_lang, ui) } : null;
  const decks = langDeck
    ? services.languages.decks(langDeck.course_uuid)
    : services.flashcards.decks();

  /* ---------------- saving ---------------- */

  const save = (manual: boolean) => {
    const jobs: LinkJob[] = [];
    let files = 0;
    const fc = services.flashcards;
    const lang = services.languages;
    const table = (kid: boolean): MediaTable =>
      vocab
        ? kid
          ? 'fc_vocab_subcards'
          : 'fc_vocab_cards'
        : kid
          ? 'fc_study_subcards'
          : 'fc_study_cards';
    const slot = (key: MediaKey) => (vocab ? 'image' : STUDY_SLOT[key]);
    const text = (r: Row) => ({
      word: r.q,
      translation: r.a,
      meaning: r.m ?? null,
      notes: r.n ?? null,
    });
    const store: RowStore = vocab
      ? {
          create: (r, parent, from) =>
            parent ? lang.addChild(parent, text(r), from) : lang.addWord(deckId, text(r), from),
          update: (id, r, kid) =>
            void (kid ? lang.updateChild(id, text(r)) : lang.updateWord(id, text(r))),
          remove: (id, kid) => (kid ? lang.removeChild(id) : lang.removeWord(id)),
          addExample: (id, kid, ex) => lang.addExample(id, kid, ex),
          updateExample: (id, ex) => void lang.updateExample(id, ex),
          removeExample: (id) => lang.removeExample(id),
          media: () => undefined,
          link: () => undefined,
        }
      : {
          create: (r, parent, from) =>
            parent
              ? fc.addSubcard(parent, r.q || null, r.a || null, from)
              : fc.addCard(deckId, r.q || null, r.a || null, from),
          update: (id, r, kid) =>
            void (kid
              ? fc.updateSubcard(id, { question: r.q || null, answer: r.a || null })
              : fc.updateCard(id, { question: r.q || null, answer: r.a || null })),
          remove: (id, kid) => (kid ? fc.removeSubcard(id) : fc.removeCard(id)),
          addExample: (id, kid, ex) => void services.study.addExample(id, kid, ex),
          media: () => undefined,
          link: () => undefined,
        };
    // the files of the row (a word has only its picture) go up once the card is there
    store.media = (id, kid, key, uri) => {
      if (vocab && key !== 'qi') return;
      if (uri)
        services.media.putFile(
          table(kid),
          id,
          slot(key),
          uri,
          key === 'qa' || key === 'aa' ? 'audio/mp4' : 'image/jpeg',
        );
      else services.media.removeFile(table(kid), id, slot(key));
      files += 1;
    };
    store.link = (id, kid, url) =>
      jobs.push({ table: table(kid), uuid: id, slot: slot('qi'), url });
    store.order = (id, kid, n) => {
      if (vocab) {
        if (kid) lang.setChildOrder(id, n);
        else lang.setWordOrder(id, n);
      } else if (kid) fc.setSubcardOrder(id, n);
      else fc.setCardOrder(id, n);
    };
    const r = saveRows(rowsRef.current, store, reordered ? { base: orderBase() } : undefined);
    setReordered(false);
    rowsRef.current = r.rows;
    setRows(r.rows);
    const any = r.created + r.updated + r.removed > 0;
    if (files > 0) services.scheduler.trigger(0);
    if (any) {
      changed();
      setSavedAt(Date.now());
    }
    if (manual)
      setMessage(
        r.created > 0
          ? { text: t('fc.smi_create', { n: r.created }) }
          : any
            ? { text: t('fc.ifc_salvataggio_completato') }
            : { text: t('fc.ibf_serve_riga'), err: true },
      );
    if (jobs.length > 0) void fetchPictures(jobs);
  };
  saveRef.current = save;
  /** Where the page's cards start in the deck: after the cards of the deck that are not on the page. */
  function orderBase(): number {
    const onPage = new Set(rowsRef.current.map((r) => r.id).filter(Boolean));
    const list: { uuid: string; custom_order: number }[] = vocab
      ? services!.languages.words(deckId)
      : services!.flashcards.cards(deckId);
    return list.reduce((m, c) => (onPage.has(c.uuid) ? m : Math.max(m, c.custom_order)), 0);
  }
  /** A saved card with sub-cards of its own can't go under another one (its files, examples and answers follow it). */
  const locked = (r: Row): boolean =>
    !!r.id &&
    !r.wasKid &&
    (vocab ? services.languages.children(r.id) : services.flashcards.subcards(r.id)).length > 0;
  const restructure = (next: Row[]) => {
    setReordered(true);
    edit(next);
  };
  leaveAct.current = {
    autosave,
    save: () => save(false),
    discard: () => {
      discarded.current = true;
      latest.current = null;
      saveInsertDraft(services.db, pageDeck, []);
    },
  };
  // le immagini dei link (come sul sito: l'immagine della domanda) si scaricano dopo, una alla volta
  const fetchPictures = async (jobs: LinkJob[]) => {
    setPictures({ done: 0, total: Math.min(jobs.length, MAX_LINK_JOBS), added: null });
    const r = await attachLinkImages(services.media, jobs, (d, total) =>
      setPictures({ done: d, total, added: null }),
    );
    if (r.added > 0) services.scheduler.trigger(0);
    setPictures({ done: r.total, total: r.total, added: r.added });
    changed();
  };

  /* ---------------- the rows ---------------- */

  const edit = (next: Row[]) => {
    setMessage(null);
    setRows(next);
  };
  const append = (more: Row[]) => {
    if (more.length) edit([...rowsRef.current, ...more]);
    return more.length;
  };
  const setMedia = (i: number, key: MediaKey, uri: string | null) =>
    setRows((cur) =>
      cur.map((x, k) => {
        if (k !== i) return x;
        const { [key]: _old, ...rest } = x;
        void _old;
        return uri ? { ...rest, [key]: uri } : rest;
      }),
    );
  const choosePhoto = async (i: number, key: 'qi' | 'ai', source: 'library' | 'camera') => {
    const file = await pickImage(source);
    if (file) setMedia(i, key, file.uri);
  };
  const exampleCount = (r: Row): number =>
    r.id
      ? vocab
        ? services.languages.examples(r.id).length
        : services.study.examples(r.id).length
      : 0;
  const openExamples = (r: Row) => {
    if (!r.id) {
      Alert.alert(t('fc.befc_esempi'), t('fc.ifc_salva_prima'));
      return;
    }
    if (rowStatus(r) === 'edited') save(false);
    if (vocab) router.push({ pathname: '/lang-word', params: { id: r.id } });
    else
      router.push({
        pathname: '/fc-example',
        params: { card: r.id, ...(r.kid ? { sub: '1' } : {}) },
      });
  };

  /* Enter, as on the website: word → its translation → the next row's word (a new row at the end) */
  const enterFrom = (i: number, field: 'word' | 'translation') => {
    const cur = rowsRef.current;
    if (field === 'word') {
      fields.current.get(`${cur[i]?.rk}-translation`)?.focus();
      return;
    }
    const next = cur.findIndex((r, k) => k > i && !r.del);
    if (next >= 0) {
      fields.current.get(`${cur[next]!.rk}-word`)?.focus();
      return;
    }
    focusNext.current = cur.length;
    edit(addEmptyRow(cur));
  };

  /** The files a saved card has (shown and changed on the card itself). */
  const cardMedia = (r: Row) => {
    const c = r.wasKid ? services.flashcards.subcard(r.id!) : services.flashcards.card(r.id!);
    return {
      table: (r.wasKid ? 'fc_study_subcards' : 'fc_study_cards') as MediaTable,
      uuid: r.id!,
      names: {
        qi: c?.question_image ?? null,
        ai: c?.answer_image ?? null,
        qa: c?.question_audio ?? null,
        aa: c?.answer_audio ?? null,
      },
    };
  };
  const wordMedia = (r: Row) => {
    const w = r.wasKid ? services.languages.child(r.id!) : services.languages.word(r.id!);
    return {
      table: (r.wasKid ? 'fc_vocab_subcards' : 'fc_vocab_cards') as MediaTable,
      uuid: r.id!,
      image: w?.image ?? null,
    };
  };

  /* ---------------- what the sections add ---------------- */

  /** A new AI generation replaces the rows (website svuotaTabella): new ones go, saved ones become stubs. */
  const clearForAi = () => {
    setMessage(null);
    setRows((cur) => cur.filter((r) => r.id).map((r) => (r.del ? r : { ...r, del: true })));
  };
  /** A batch of AI cards: a card of a sub-concept goes under the row of its concept (after its kids). */
  const addAiCards = (cards: AiCard[]) =>
    setRows((cur) => {
      let out = [...cur];
      for (const c of cards) {
        const row: Row = {
          q: c.q,
          a: c.a,
          concept: c.i,
          ...(c.e ? { ex: [c.e] } : {}),
        };
        const father =
          c.p === null ? -1 : out.findIndex((r) => r.concept === c.p && !r.kid && !r.del);
        if (father >= 0) {
          const at = blockEnd(out, father);
          out = [...out.slice(0, at), { ...row, kid: true }, ...out.slice(at)];
        } else out.push(row);
      }
      return out;
    });
  /** The piece of the document a row's concept came from (for «Improve with AI»). */
  const excerptOf = (r: Row): string => {
    const ctx = aiContext.current;
    const c = r.concept !== undefined ? ctx?.concepts[r.concept] : undefined;
    return ctx && c && ctx.text ? excerptFor(textIndex(ctx.text), [c], 700) : '';
  };
  const pendingExample = (i: number, r: Row) => {
    const e = (r.ex ?? []).find((x) => x.trim()) ?? '';
    Alert.alert(t('fc.ibfai_esempio_pronto_tit'), `${e}\n\n${t('fc.ibfai_esempio_pronto_testo')}`, [
      { text: t('comune.chiudi'), style: 'cancel' },
      {
        text: t('fc.ibfai_togli_esempio'),
        style: 'destructive',
        onPress: () => edit(rowsRef.current.map((x, k) => (k === i ? { ...x, ex: [] } : x))),
      },
    ]);
  };

  const fromImport = (list: ImportedCard[]) =>
    append(
      list.map((c): Row => ({
        q: c.q,
        a: c.a,
        ...(vocab && c.m ? { m: c.m } : {}),
        ...(vocab && c.n ? { n: c.n } : {}),
        ...(vocab && c.ex ? { ex: [c.ex] } : {}),
        ...(c.imgLink ? { imgLink: c.imgLink } : {}),
      })),
    );
  const fromAi = (words: AiWord[]) =>
    append(
      words.map((w): Row => ({
        q: w.word,
        a: w.translation,
        ...(w.meaning ? { m: w.meaning } : {}),
        ...(w.example ? { ex: [w.example] } : {}),
      })),
    );
  const fromImages = (cards: ImageCard[]) => {
    setMatching(false);
    append(
      cards.map((c): Row => ({
        q: '',
        a: '',
        ...(c.q ? { qi: c.q } : {}),
        ...(c.a ? { ai: c.a } : {}),
      })),
    );
    setQPics([]);
    setAPics([]);
  };

  const count = cardCount(rows);
  const visible = rows.filter((r) => !r.del).length;

  /* ---------------- drawing ---------------- */

  const header = (
    <View
      style={{
        paddingTop: insets.top + 6,
        paddingBottom: 8,
        paddingLeft: 6,
        paddingRight: 12,
        backgroundColor: th.headerGlass,
        borderBottomWidth: 0.5,
        borderBottomColor: th.hairline,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Pressable
        testID="fci-close"
        accessibilityRole="button"
        accessibilityLabel={t('fc.ibf_torna_categoria')}
        onPress={leave}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? th.surface2 : 'transparent',
        })}
      >
        <Icon d={ROW_ICONS.back} size={22} color={th.text2} width={2.2} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={{ color: th.text, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 }}
        >
          {editing ? t('vocab.vi_big_edit') : t('fc.ibfc_big_insert')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
          {learn ? <RoundFlag code={learn.code} size={13} /> : null}
          <Text
            numberOfLines={1}
            style={{ color: th.text2, fontSize: 12, fontWeight: '600', flexShrink: 1 }}
          >
            {learn ? learn.name : t('fc.ibfc_flashcards_uni')}
          </Text>
        </View>
      </View>
      <Pressable
        testID="fci-compact"
        accessibilityRole="switch"
        accessibilityLabel={t('fc.ibf_modalita_compatta')}
        accessibilityState={{ checked: compact }}
        onPress={() => setCompact(!compact)}
        style={({ pressed }) => ({
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: compact ? th.blue : pressed ? th.hairline : th.surface2,
        })}
      >
        <Icon d={ROW_ICONS.compact} size={18} color={compact ? '#fff' : th.text2} width={2.2} />
      </Pressable>
      <SaveBox
        prefix="fci"
        autosave={autosave}
        onToggleAuto={() => updateLocalPrefs({ fcAutosave: !autosave })}
        savedAt={savedAt}
        dirty={pending}
        canSave
        onSave={() => save(true)}
      />
      <View
        testID="fci-count"
        style={{
          paddingVertical: 7,
          paddingHorizontal: 11,
          borderRadius: 99,
          backgroundColor: th.blueSoft,
        }}
      >
        <Text
          style={{
            color: th.blue,
            fontSize: 12.5,
            fontWeight: '800',
            fontVariant: ['tabular-nums'],
          }}
        >
          {count === 1
            ? t('fc.ibf_una_carta', { n: count })
            : count
              ? t('fc.ibf_n_carte_plur', { n: count })
              : t('fc.ibf_n_carte', { n: count })}
        </Text>
      </View>
    </View>
  );

  const destination = (
    <View
      style={{
        backgroundColor: th.surface,
        borderRadius: th.radiusCard,
        borderWidth: 0.5,
        borderColor: th.hairline,
        padding: 16,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 7,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: th.blueSoft,
          }}
        >
          <Icon d={ROW_ICONS.folder} size={14} color={th.blue} width={2.2} />
        </View>
        <Text
          style={{
            color: th.text2,
            fontSize: 11,
            fontWeight: '800',
            letterSpacing: 0.9,
            textTransform: 'uppercase',
          }}
        >
          {t('vocab.ib_categoria_dest')}
        </Text>
      </View>
      <Pressable
        testID="fci-deck"
        accessibilityRole="button"
        disabled={editing}
        onPress={() => setChoosingDeck(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          alignSelf: 'flex-start',
          maxWidth: '100%',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: 99,
          backgroundColor: th.orangeSoft,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        })}
      >
        <Icon d={ROW_ICONS.folder} size={16} color={th.orange} width={2.2} />
        <Text
          numberOfLines={1}
          style={{ color: th.orange, fontSize: 15, fontWeight: '700', flexShrink: 1 }}
        >
          {deck.name}
        </Text>
        <Icon d="m6 9 6 6 6-6" size={14} color={th.orange} width={2.4} />
      </Pressable>
    </View>
  );

  const picsGroup = (
    side: 'q' | 'a',
    label: string,
    pics: string[],
    setPics: (v: string[]) => void,
  ) => (
    <View key={side} style={{ gap: 6 }}>
      <Text style={{ color: th.text2, fontSize: 13, fontWeight: '600', marginTop: 8 }}>
        {label}
      </Text>
      {pics.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {pics.map((u, i) => (
            <Image
              key={u + i}
              source={{ uri: u }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              style={{ width: 44, height: 44, borderRadius: 8 }}
            />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable
          testID={`fci-pics-${side}`}
          accessibilityRole="button"
          onPress={() => {
            void pickImages().then((got) => {
              if (got.length) setPics(got.map((g) => g.uri));
            });
          }}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: 'center',
            gap: 6,
            paddingVertical: 18,
            borderRadius: 12,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: pressed ? th.blue : th.hairline2,
          })}
        >
          <Icon d={[...SECTION_ICONS.images]} size={24} color={th.text2} />
          <Text style={{ color: th.text2, fontSize: 14 }}>
            {pics.length ? `${pics.length} ✓` : label}
          </Text>
        </Pressable>
        {pics.length ? (
          <Pressable
            testID={`fci-pics-${side}-clear`}
            accessibilityRole="button"
            accessibilityLabel={t('vocab.mi_rimuovi_immagine')}
            onPress={() => setPics([])}
            hitSlop={8}
          >
            <Icon d="M18 6L6 18M6 6l12 12" size={18} color={th.red} width={2.4} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      {header}
      {picking !== null ? (
        <Pressable
          testID="fci-picking"
          accessibilityRole="button"
          accessibilityLabel={t('comune.annulla')}
          onPress={() => setPicking(null)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 12,
            paddingHorizontal: 16,
            backgroundColor: th.orange,
          }}
        >
          <Text style={{ flex: 1, color: '#fff', fontSize: 14, fontWeight: '700' }}>
            {t('fc.ibfc_tocca_padre')}
          </Text>
          <Icon d="M18 6L6 18M6 6l12 12" size={18} color="#fff" width={2.4} />
        </Pressable>
      ) : null}
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {destination}

        {vocab && course ? (
          <InsertSection
            testID="fci-sec-ai"
            icon={SECTION_ICONS.ai}
            tone="purple"
            title={t('fc.vai_titolo')}
            sub={t('fc.vai_sub')}
          >
            <AiWordsPanel
              course={course.uuid}
              exclude={() =>
                rowsRef.current.filter((r) => !r.del && r.q.trim()).map((r) => r.q.trim())
              }
              onWords={fromAi}
            />
          </InsertSection>
        ) : null}

        {!vocab ? (
          <InsertSection
            testID="fci-sec-ai"
            icon={SECTION_ICONS.ai}
            tone="purple"
            title={t('fc.ibfai_sec_ia_titolo')}
            sub={t('fc.ibfai_sec_ia_sub')}
          >
            <StudyAiPanel
              options={aiOptions}
              onOptions={setAiOptions}
              hasRows={() => rowsRef.current.some((r) => !r.del && (!!r.id || filled(r)))}
              onStart={clearForAi}
              onCards={addAiCards}
              onContext={(c) => {
                aiContext.current = c;
              }}
            />
          </InsertSection>
        ) : null}

        <InsertSection
          testID="fci-sec-images"
          icon={SECTION_ICONS.images}
          tone="blue"
          title={t('fc.ibfai_sec_img_titolo')}
          sub={vocab ? t('fcv.imm_parole_sub') : t('fc.ibfai_sec_img_sub')}
        >
          {vocab
            ? picsGroup('q', t('fcv.imm_parole'), qPics, setQPics)
            : [
                picsGroup('q', t('fc.ibfai_immagini_domande'), qPics, setQPics),
                picsGroup('a', t('fc.ibfai_immagini_risposte'), aPics, setAPics),
              ]}
          {!vocab && (qPics.length || aPics.length) ? (
            <PanelNote
              testID="fci-pics-note"
              text={
                needsMatching(qPics.length, aPics.length)
                  ? t('fc.ibfai_nota_abbinamento', { n: Math.max(qPics.length, aPics.length) })
                  : t('fc.ibfai_nota_una_immagine', { n: qPics.length || aPics.length })
              }
            />
          ) : null}
          <View style={{ marginTop: 16 }}>
            <PrimaryButton
              testID="fci-pics-create"
              label={t('fc.ibfai_crea_carte')}
              onPress={() => {
                if (!qPics.length && !aPics.length) return;
                if (vocab) fromImages(qPics.map((q) => ({ q, a: null })));
                else if (needsMatching(qPics.length, aPics.length)) setMatching(true);
                else fromImages(singleCards(qPics, aPics));
              }}
            />
          </View>
        </InsertSection>

        <InsertSection
          testID="fci-sec-import"
          icon={SECTION_ICONS.import}
          tone="green"
          title={t('fc.ibfai_sec_importa_titolo')}
          sub={t('fc.ibfai_sec_importa_sub')}
        >
          <PasteImport
            vocab={vocab && learn && known ? { learn, known } : undefined}
            onCreate={fromImport}
            onEdit={() => setMessage(null)}
          />
        </InsertSection>

        {message ? (
          <Text
            testID="fci-done"
            style={{
              color: message.err ? th.red : th.green,
              fontWeight: '700',
              paddingHorizontal: 4,
            }}
          >
            {message.text}
          </Text>
        ) : null}
        {pictures ? (
          <Text testID="fci-pictures" style={{ color: th.text2, paddingHorizontal: 4 }}>
            {pictures.added === null
              ? t('fc.smi_img_scarico', { done: pictures.done, total: pictures.total })
              : t('fc.smi_img_fatte', { n: pictures.added, total: pictures.total })}
          </Text>
        ) : null}

        <View style={{ gap: 10 }}>
          {rows.map((r, i) => {
            const status = rowStatus(r);
            const exN = exampleCount(r);
            const target =
              picking !== null && i !== picking && !r.kid && !r.del && rows[picking] !== undefined;
            return (
              <InsertRowCard
                key={i}
                i={i}
                kid={!!r.kid}
                status={status}
                compact={compact}
                preview={r.rich ? { q: plainText(r.q), a: plainText(r.a) } : { q: r.q, a: r.a }}
                canUp={canMove(rows, i, -1)}
                canDown={canMove(rows, i, 1)}
                onMove={(dir) => restructure(moveRow(rows, i, dir).rows)}
                canJoin={canJoin(rows, i, locked)}
                canUnjoin={canUnjoin(rows, i)}
                onDelete={() => edit(deleteRow(rows, i))}
                onJoin={() => setPicking(i)}
                onUnjoin={() => restructure(unjoinRow(rows, i))}
                onRestore={() => edit(restoreRow(rows, i))}
                exChip={
                  !vocab && r.ex?.some((x) => x.trim())
                    ? { kind: 'pending' }
                    : r.id
                      ? { kind: 'count', n: exN }
                      : { kind: 'locked' }
                }
                onExamples={() =>
                  !vocab && r.ex?.some((x) => x.trim()) ? pendingExample(i, r) : openExamples(r)
                }
                ai={
                  vocab
                    ? undefined
                    : {
                        label: r.a.trim()
                          ? t('fc.ibfai_migliora_con_ia_btn')
                          : t('fc.ibfai_sec_ia_titolo'),
                        onPress: () => setImprove({ i, key: Date.now() }),
                      }
                }
                onAddKid={() => edit(addKid(rows, i).rows)}
                picking={picking === i ? 'moving' : target ? 'target' : 'none'}
                onPick={() => {
                  if (picking === null) return;
                  restructure(joinRow(rows, picking, i));
                  setPicking(null);
                }}
              >
                {vocab && learn && known ? (
                  <WordInsertRow
                    i={i}
                    row={r}
                    learn={learn}
                    known={known}
                    onChange={(nr) => edit(rows.map((x, k) => (k === i ? nr : x)))}
                    onPhoto={(source) => void choosePhoto(i, 'qi', source)}
                    onClearPhoto={() => setMedia(i, 'qi', null)}
                    saved={r.id ? wordMedia(r) : undefined}
                    fieldRef={(field, el) => {
                      if (r.rk) fields.current.set(`${r.rk}-${field}`, el);
                    }}
                    onEnter={(field) => enterFrom(i, field)}
                  />
                ) : (
                  <StudyInsertFields
                    i={i}
                    row={r}
                    onChange={(nr) => edit(rows.map((x, k) => (k === i ? nr : x)))}
                    onPhoto={(key, source) => void choosePhoto(i, key, source)}
                    onMedia={(key, uri) => setMedia(i, key, uri)}
                    saved={r.id ? cardMedia(r) : undefined}
                  />
                )}
              </InsertRowCard>
            );
          })}
        </View>

        <View style={{ gap: 10, marginTop: 6 }}>
          {visible === 0 ? (
            <View
              testID="fci-empty"
              style={{
                paddingVertical: 26,
                paddingHorizontal: 18,
                borderRadius: th.radiusCard,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: th.hairline2,
              }}
            >
              <Text
                style={{ color: th.text3, fontSize: 13.5, fontWeight: '600', textAlign: 'center' }}
              >
                {t('fc.ibfc_nessuna_riga')}
              </Text>
            </View>
          ) : null}
          <PrimaryButton
            testID="fci-add-row"
            label={`+ ${t('fc.ibfc_aggiungi_riga')}`}
            onPress={() => edit(addEmptyRow(rows))}
          />
        </View>
      </ScrollView>
      {improve ? (
        <ImproveSheet
          key={improve.key}
          card={
            rows[improve.i]
              ? {
                  q: plainText(rows[improve.i]!.q),
                  a: plainText(rows[improve.i]!.a),
                  excerpt: excerptOf(rows[improve.i]!),
                }
              : null
          }
          options={aiOptions}
          onClose={() => setImprove(null)}
          onDone={(c) => {
            const at = improve.i;
            setImprove(null);
            edit(
              rowsRef.current.map((x, k) =>
                // rewritten by the AI: a new key, so a rich editor shows the new text
                k === at
                  ? {
                      ...x,
                      q: c.q,
                      a: c.a,
                      rk: undefined,
                      ...(c.e ? { ex: [c.e] } : {}),
                    }
                  : x,
              ),
            );
          }}
        />
      ) : null}
      <ImageMatchSheet
        visible={matching}
        questions={qPics}
        answers={aPics}
        onCancel={() => setMatching(false)}
        onCreate={fromImages}
      />
      {choosingDeck ? (
        <Sheet
          visible
          title={t('vocab.ib_categoria_dest')}
          th={ht}
          onClose={() => setChoosingDeck(false)}
          testID="fci-deck-sheet"
        >
          <View style={{ padding: 14, paddingBottom: 24 }}>
            <DeckPicker
              decks={decks}
              value={deckId}
              onPick={(p) => {
                if (p) setDeckId(p);
                setChoosingDeck(false);
              }}
            />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
