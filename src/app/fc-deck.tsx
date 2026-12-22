import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme, type Theme } from '@/core/theme/ThemeProvider';
import { CardViewer } from '@/features/flashcards/CardViewer';
import { isFavDeck, sourceForDeck } from '@/features/flashcards/deckSource';
import { PasteImport } from '@/features/flashcards/PasteImport';
import { MAX_LINK_JOBS, attachLinkImages, type LinkJob } from '@/features/flashcards/linkImages';
import type { ImportedCard } from '@/features/flashcards/smartImport';
import { langEntry, langFlag, langName } from '@/features/languages/langs';
import { VocabCardBody } from '@/features/languages/VocabCardBody';
import { DeckIcon } from '@/features/flashcards/DeckIcon';
import { DeckEditSheet } from '@/features/flashcards/DeckEditSheet';
import {
  DeckColorSheet,
  DeckIconSheet,
  DeckParentSheet,
} from '@/features/flashcards/DeckQuickSheets';
import {
  DashedBar,
  Glyph,
  LevelPill,
  RoundBtn,
  catTones,
  type GlyphName,
} from '@/features/flashcards/deckUi';
import {
  CARD_SORTS,
  filterCards,
  isDuplicateCard,
  levelCounts,
  plainText,
  type CardSort,
  deepSearch,
  deckNameMatches,
  type DeepGroup,
} from '@/features/flashcards/cardList';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import { DocView } from '@/features/flashcards/DocView';
import { DeckCardSide } from '@/features/flashcards/DeckCardSide';
import { DeckExamples } from '@/features/flashcards/DeckExamples';
import {
  CompactCard,
  DeckToast,
  KidsToggle,
  ModeBanner,
  MoveArrows,
  SelectBar,
  SelectCircle,
  SelectList,
  type Grab,
  type SelectAction,
  type SelectMode,
} from '@/features/flashcards/DeckSelect';
import { DeckViewSheet, STATUS_LABELS } from '@/features/flashcards/DeckViewSheet';
import { DEFAULT_PDF_SHOW, DeckPdfSheet, type PdfChoice } from '@/features/flashcards/DeckPdfSheet';
import { deckPdfHtml, type PdfCard, type PdfDeck } from '@/features/flashcards/deckPdf';
import { deckText, type TextWords } from '@/features/flashcards/deckText';
import { onAskPaste } from '@/features/flashcards/deckEvents';
import {
  canMakePdf,
  makeDeckPdf,
  makeDeckText,
  shareDeckPdf,
  shareDeckText,
} from '@/features/flashcards/exportDeckPdf';
import { cardImageUrl, exampleImageUrl, vocabImageUrl } from '@/features/flashcards/media';
import { pdfLook } from '@/features/flashcards/pdfLook';
import { FLAG_SVGS } from '@/features/languages/flagSvgs';
import { OptionMenu } from '@/features/flashcards/OptionMenu';
import { CONFLICT_KEY } from '@/features/flashcards/ProjectDeckCard';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { GRAB_MS } from '@/features/projects/dragLogic';
import { ProjectPicker } from '@/features/projects/ProjectPicker';
import { ScrollBridgeContext, type ScrollBridge } from '@/features/projects/ScrollBridge';
import { studyView } from '@/features/flashcards/gameKit';
import { isTitleCard } from '@/features/flashcards/game';
import { LEVEL_COLORS, LEVELS, type Level } from '@/features/flashcards/levels';
import {
  compareDecks,
  daysToExam,
  deckBranch,
  deckIcon,
  deckIconSvg,
  deckMap,
  deckPath,
  iconFromName,
  type Deck,
  type SubCard,
} from '@/features/flashcards/logic';
import { rgba } from '@/features/grades/ui';
import { isRichNote, noteText } from '@/features/projects/notes';
import { HoIcon } from '@/features/home/HomeKit';
import { localToday } from '@/features/tasks/groups';
import { PrimaryButton, TextButton } from '@/ui/kit';
import { haptic } from '@/ui/motion';
import { Marked, markWords, SearchMarkContext } from '@/features/flashcards/searchMark';

const preview = (raw: string | null): string => {
  const t = plainText(raw);
  return t.length > 110 ? t.slice(0, 110) + '…' : t;
};

const SORT_LABELS: Record<CardSort, string> = {
  position: 'fc.vis_posizione',
  newest: 'fc.vis_id_recenti',
  oldest: 'fc.vis_id_meno_recenti',
  question: 'fc.vis_domanda_az',
  hardest: 'fcv.vis_piu_difficili',
};

/** La scheda di una categoria: nome, padre, colore, icona, esame, fissata/archiviata, note; sottocategorie e carte. */
export default function DeckScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const uiLang = i18n.language.startsWith('en') ? 'en' : 'it';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { services, version, changed, localPrefs, updateLocalPrefs } = useApp();

  const [note, setNote] = useState<string | null>(null);
  const [sub, setSub] = useState('');
  // editing from the header, as on the website: the pill → colour, the icon → icon, the path's pencil → parent
  const [quick, setQuick] = useState<'color' | 'icon' | 'parent' | null>(null);
  // the name renamed in place (in the header)
  const [renaming, setRenaming] = useState<string | null>(null);
  const [text, setText] = useState('');
  // the levels to show (none = all); several can be ticked
  const [level, setLevel] = useState<Level[]>([]);
  const [sort, setSort] = useState<CardSort>('position');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // the selection of the website (fc_view.php): the cards collapsed to a row, the ones opened by hand, the work mode
  // (Merge / Split), whether the next tap is the parent, the parents whose sub-cards are shown while merging
  const [compact, setCompact] = useState(true);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<SelectMode>('');
  const [picking, setPicking] = useState(false);
  const [kidsOpen, setKidsOpen] = useState<Set<string>>(new Set());
  // the cards just merged or split: they stay in the list and are marked, whatever the mode shows
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<'move' | 'delete' | null>(null);
  const [dest, setDest] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  // the page: it scrolls by itself while a row is dragged, and to the card that must stay in sight
  const { height: windowH } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(0);
  const [held, setHeld] = useState(false);
  const bridge = useMemo<ScrollBridge>(
    () => ({
      offset: () => scrolled.current,
      scrollTo: (y) => scroller.current?.scrollTo({ y, animated: false }),
      lock: setHeld,
    }),
    [],
  );
  const rowViews = useRef(new Map<string, HostInstance>());
  const anchor = useRef<{ uuid: string; top: number } | null>(null);
  useEffect(() => {
    const a = anchor.current;
    if (!a) return;
    // once the list is drawn again (collapsed, or after a merge): the card goes where the eyes are
    const frame = requestAnimationFrame(() => {
      anchor.current = null;
      rowViews.current.get(a.uuid)?.measureInWindow?.((_x, y) => {
        scroller.current?.scrollTo({
          y: Math.max(0, scrolled.current + y - a.top),
          animated: false,
        });
      });
    });
    return () => cancelAnimationFrame(frame);
  });
  const [viewing, setViewing] = useState(false);
  const [sheet, setSheet] = useState(false);
  // «Export as PDF»: the choices it opens with (the deck as it is on screen when it is opened)
  const [pdfFrom, setPdfFrom] = useState<PdfChoice | null>(null);
  const [settings, setSettings] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  // a long note is shortened with «Show all», as on the website (more than ~5 lines)
  // which note text was measured as long: a new text is measured again. Only «long» is ever recorded from the
  // measure: once cut to 120 pt the text measures short, and turning that back into «short» made it flip forever
  const [longNote, setLongNote] = useState<string | null>(null);
  const [noteAll, setNoteAll] = useState(false);
  // scrolled to the end inside the shortened note: no fade over the last lines
  const [noteAtEnd, setNoteAtEnd] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [menu, setMenu] = useState<'level' | 'sort' | null>(null);
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  // language categories: the + adds a word here, «insert» pastes a list of words
  const [pasting, setPasting] = useState(false);
  // «Add many cards at once» from the new word page: it goes back here and the import sheet opens
  useEffect(
    () =>
      onAskPaste((deck) => {
        if (deck === id) setPasting(true);
      }),
    [id],
  );
  const [imported, setImported] = useState<number | null>(null);
  const [pictures, setPictures] = useState<{
    done: number;
    total: number;
    added: number | null;
  } | null>(null);

  // a language category is shown by this same page (as on the website): only where the data comes from changes
  const src = useMemo(
    () => (services && typeof id === 'string' ? sourceForDeck(services, id) : null),
    [services, id],
  );
  const data = useMemo(() => {
    void version;
    if (!services || !src || typeof id !== 'string') return null;
    const repo = src;
    const deck = repo.deck(id);
    if (!deck) return null;
    const decks = repo.decks();
    const cards = repo.cards(id);
    const childCounts = repo.childCounts(id);
    // le carte figlie di ogni padre, mostrate sotto di lui come sul sito
    const subs = new Map(
      cards
        .filter((c) => (childCounts.get(c.uuid) ?? 0) > 0)
        .map((c) => [c.uuid, repo.subcards(c.uuid)] as const),
    );
    return {
      deck,
      decks,
      subs,
      examples: repo.examplesFor([
        ...cards.map((c) => c.uuid),
        ...[...subs.values()].flat().map((k) => k.uuid),
      ]),
      subLevels: repo.games.childLevels([...subs.values()].flat().map((k) => k.uuid)),
      kids: decks.filter((d) => d.parent_uuid === id).sort(compareDecks),
      cards,
      counts: repo.cardCounts(),
      canDelete: repo.canDeleteDeck(id),
      levels: repo.games.cardLevels(cards),
      childCounts,
      learnt: repo.learnt(),
      favorites: repo.favorites(),
      questions: repo.questionCounts(),
      branchCards: repo.branchCardCount(id),
      games: repo.games.deckStats().get(id)?.games ?? 0,
    };
  }, [services, src, version, id]);
  // «N also in subfolders» (the website's fc_deep_search): the cards of the folders under this one that match the
  // search, grouped by folder, with what each card needs to be drawn (levels, sub-card counts, examples)
  const deep = useMemo(() => {
    void version;
    if (!src || !data || typeof id !== 'string' || text.trim().length < 2) return null;
    const repo = src;
    const withKids = new Set<string>();
    const childCountsAll = new Map<string, number>();
    const groups: DeepGroup[] = deepSearch(
      data.decks,
      id,
      text,
      (deckId) => {
        for (const [k, n] of repo.childCounts(deckId)) {
          childCountsAll.set(k, n);
          if (n > 0) withKids.add(k);
        }
        return repo.cards(deckId);
      },
      (card) => (withKids.has(card) ? repo.subcards(card) : []),
    );
    if (!groups.length) return null;
    const cards = groups.flatMap((g) => g.cards);
    const subs = groups.flatMap((g) => g.subs);
    return {
      groups,
      total: cards.length + subs.length,
      ctx: {
        levels: repo.games.cardLevels(cards),
        subLevels: repo.games.childLevels(subs.map((k) => k.uuid)),
        childCounts: childCountsAll,
        examples: repo.examplesFor([...cards.map((c) => c.uuid), ...subs.map((k) => k.uuid)]),
      },
    };
  }, [src, data, version, id, text]);
  const [deepClosed, setDeepClosed] = useState<Set<string>>(new Set());

  if (!services || !src || typeof id !== 'string') return null;
  if (!data) {
    // la categoria non c'è (più): si torna indietro
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top + 40, padding: 24 }}>
        <TextButton
          testID="fcd-gone-back"
          label={t('comune.indietro')}
          onPress={() => router.back()}
        />
      </View>
    );
  }
  const {
    deck,
    decks,
    kids,
    counts,
    levels,
    learnt,
    favorites,
    childCounts,
    subs,
    subLevels,
    examples,
  } = data;
  // the Favourites category: every card with the star; nothing to rename, add or delete here
  const virtual = isFavDeck(id);
  const deckName = virtual ? t('fc.gm_preferiti') : deck.name;
  const filter = localPrefs.fcViewStatus;
  const passes =
    filter === 'dup'
      ? (c: (typeof data.cards)[number]) => isDuplicateCard(c, data.questions)
      : src.games.cardFilter(filter);
  const byStatus = filter === 'all' ? data.cards : data.cards.filter(passes);
  const cards = filterCards(byStatus, levels, { text, level, sort });
  // the cards the status filter hides from this search (a new card is easy to miss with «Favourites» on)
  const hidden =
    filter === 'all'
      ? 0
      : filterCards(data.cards, levels, { text, level, sort }).length - cards.length;
  const perLevel = levelCounts(byStatus, levels);
  // the sub-categories follow the search like the cards: only those whose name has the text (the website's filter)
  const shownKids = kids.filter((k) => deckNameMatches(k.name, text));
  // il visore, come sul sito: ogni carta (i titoli no) seguita dalle sue sotto-carte
  const viewerDeck = viewing
    ? cards.flatMap((c) => [
        ...(isTitleCard(c, childCounts.get(c.uuid) ?? 0)
          ? []
          : [{ uuid: c.uuid, sub: false, parent: c.uuid, view: studyView(c) }]),
        ...src
          .subcards(c.uuid)
          .map((sc) => ({ uuid: sc.uuid, sub: true, parent: c.uuid, view: studyView(sc) })),
      ])
    : [];
  const repo = src;
  const vocab = src.vocab;

  // ---- select mode, with the rules of the website (aggiornaBarraSelezione, cardMatches, onBulkActionPick) ----
  const allKids = [...subs.values()].flat();
  const parentOfKid = new Map(allKids.map((k) => [k.uuid, k.parent_uuid]));
  const pickedKids = allKids.filter((k) => picked.has(k.uuid)).map((k) => k.uuid);
  const pickedCards = data.cards.filter((c) => picked.has(c.uuid)).map((c) => c.uuid);
  const hasKids = (uuid: string) => (subs.get(uuid)?.length ?? 0) > 0;
  /** the order can be changed only where it is the category's own */
  const canOrder = sort === 'position' && !virtual;
  // the chosen cards, and the ones just changed, stay in the list even when the search does not find them; while
  // splitting only the parents with their sub-cards have something to do here
  const inView = new Set(cards.map((c) => c.uuid));
  const keep = (c: (typeof data.cards)[number]) => {
    const kids = subs.get(c.uuid) ?? [];
    if (fresh.has(c.uuid) || picked.has(c.uuid)) return true;
    if (kids.some((k) => picked.has(k.uuid) || fresh.has(k.uuid))) return true;
    return inView.has(c.uuid) && (mode !== 'unjoin' || kids.length > 0);
  };
  const selCards = selecting
    ? filterCards(data.cards.filter(keep), levels, { text: '', level: [], sort })
    : cards;
  const kidsShown = (uuid: string) => mode !== 'join' || kidsOpen.has(uuid);
  const rows = selecting
    ? selCards.flatMap((c) => [
        { id: c.uuid, parent: null as string | null },
        ...(kidsShown(c.uuid) ? (subs.get(c.uuid) ?? []) : []).map((k) => ({
          id: k.uuid,
          parent: c.uuid as string | null,
        })),
      ])
    : [];
  /** the circles «All» works on: the ones in sight that make sense in this mode */
  const boxes = rows
    .filter((r) => (mode === 'unjoin' ? r.parent : mode === 'join' ? !r.parent : true))
    .map((r) => r.id);
  const allPicked = boxes.length > 0 && boxes.every((u) => picked.has(u));

  const enterSelect = (uuid?: string, e?: GestureResponderEvent) => {
    haptic.select();
    setCompact(true);
    setOpened(new Set(uuid ? [uuid] : []));
    setPicked(new Set(uuid ? [uuid] : []));
    setMode('');
    setPicking(false);
    setFresh(new Set());
    setKidsOpen(new Set());
    const y = e?.nativeEvent?.pageY;
    // held down: everything collapses around it, but that card stays under the finger
    if (uuid && typeof y === 'number') anchor.current = { uuid, top: Math.max(220, y - 40) };
    setSelecting(true);
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
    setOpened(new Set());
    setMode('');
    setPicking(false);
    setKidsOpen(new Set());
    setFresh(new Set());
    setBulk(null);
    setDest(null);
  };
  const closeMode = () => {
    setMode('');
    setPicking(false);
    setKidsOpen(new Set());
    setPicked(new Set());
    setFresh(new Set());
  };
  /** the ✕ undoes one step at a time: choosing the parent, then the mode, then the selection */
  const cancelSelect = () => {
    haptic.tap();
    if (picking) setPicking(false);
    else if (mode) closeMode();
    else stopSelecting();
  };
  const togglePick = (uuid: string) => {
    haptic.tap();
    const next = new Set(picked);
    if (!next.delete(uuid)) next.add(uuid);
    setPicked(next);
  };
  const toggleOpen = (uuid: string) => {
    haptic.tap();
    const next = new Set(opened);
    if (!next.delete(uuid)) next.add(uuid);
    setOpened(next);
  };
  /** After an action: the list is new, nothing is chosen, and we stay where we were (same mode, same view). */
  const settle = (made: string[] = [], show?: string) => {
    setPicked(new Set());
    setOpened(new Set());
    setFresh(new Set(made));
    if (show) anchor.current = { uuid: show, top: windowH / 2 - 40 };
    changed();
  };
  const openMode = (m: SelectMode, keepPicked: boolean) => {
    haptic.select();
    setMode(m);
    setCompact(true);
    setFresh(new Set());
    if (!keepPicked) setPicked(new Set());
  };
  const onSelectAction = (a: SelectAction) => {
    const n = picked.size;
    // Merge and Split with nothing chosen open their mode; with something chosen they do it
    if ((a === 'join' || a === 'unjoin') && mode !== a && n === 0) {
      openMode(a, false);
      return;
    }
    if (n === 0) {
      setToast(t('fc.vis_serve_carta'));
      return;
    }
    if (a === 'delete') {
      setBulk('delete');
    } else if (a === 'move') {
      if (!pickedCards.length) setToast(t('fc.vis_sposta_solo_figlie'));
      else {
        setDest(null);
        setBulk('move');
      }
    } else if (a === 'unjoin') {
      if (pickedCards.length) {
        setToast(t('fc.vis_solo_sottocarte'));
        return;
      }
      haptic.success();
      const made = repo.unjoin(pickedKids);
      settle(made, made[0]);
    } else {
      if (pickedCards.some(hasKids)) setToast(t('fc.vis_no_padre_con_figli'));
      else if (pickedKids.length) setToast(t('fc.vis_no_figlie'));
      else {
        if (mode !== 'join') openMode('join', true);
        else haptic.select();
        setPicking(true);
      }
    }
  };
  /** the parent is chosen by touching it, and that is all */
  const chooseParent = (uuid: string) => {
    if (picked.has(uuid)) {
      setToast(t('fc.vis_padre_e_scelta'));
      return;
    }
    haptic.success();
    const r = repo.join(uuid, pickedCards);
    if (r.skipped) setToast(t('fc.app_unite_saltate', { n: r.skipped }));
    setPicking(false);
    // inside Merge the sub-cards are closed: this parent opens, or the result would not be seen
    setKidsOpen(new Set([...kidsOpen, uuid]));
    settle(r.made, uuid);
  };
  /** `index`: the place among its brothers in sight, without itself (as the drag says it) */
  const reorder = (uuid: string, index: number) => {
    const parent = parentOfKid.get(uuid);
    const full = (parent ? (subs.get(parent) ?? []) : data.cards).map((c) => c.uuid);
    const seen = rows
      .filter((r) => r.parent === (parent ?? null) && r.id !== uuid)
      .map((r) => r.id);
    const rest = full.filter((u) => u !== uuid);
    const next = seen[index];
    const last = seen[seen.length - 1];
    const at = next ? rest.indexOf(next) : last ? rest.indexOf(last) + 1 : 0;
    rest.splice(at, 0, uuid);
    if (rest.every((u, i) => u === full[i])) return;
    repo.setOrder(rest, !!parent);
    changed();
  };
  const moveBy = (uuid: string, by: -1 | 1) => {
    const parent = parentOfKid.get(uuid) ?? null;
    const seen = rows.filter((r) => r.parent === parent).map((r) => r.id);
    const to = seen.indexOf(uuid) + by;
    if (to < 0 || to >= seen.length) return;
    haptic.tap();
    reorder(uuid, to);
  };
  const course = src.course;
  const map = deckMap(decks);
  const crumbs = deckPath(map, id);
  const rich = !!deck.notes && isRichNote(deck.notes);
  // the note's paper: 10% yellow over the page (solid, so the fade at the end of a long note matches it)
  const noteLong = longNote !== null && longNote === (deck.notes ?? '');
  const noteBg = th.scheme === 'dark' ? mixHex(th.bg, '#FFD60A', 0.1) : '#FFF8DB';
  const today = localToday();
  const exam = daysToExam(deck.exam_date, today);

  // il progetto collegato alla categoria (o al primo antenato collegato), come il sito
  const prjChain = [id, ...[...crumbs].reverse().map((c) => c.uuid)];
  // a language course has one project of its own, not one per category: no project chip there
  const prjLink = vocab
    ? undefined
    : prjChain
        .map((u) => ({ via: u !== id, uuid: services.flashcards.linkedProject(u) }))
        .find((x) => x.uuid !== null);
  const prjRow = prjLink?.uuid ? services.projects.get(prjLink.uuid) : null;
  const prjParent = prjRow?.parent_uuid ? services.projects.get(prjRow.parent_uuid) : null;
  const linkedPrj = prjRow
    ? { uuid: prjRow.uuid, leaf: prjRow.name, anc: prjParent?.name ?? '', via: !!prjLink?.via }
    : null;
  const chipStyle = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    gap: 5,
    marginTop: 5,
    maxWidth: '100%' as const,
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,.24)',
  };
  const chipText = { color: '#fff', fontSize: 11, fontWeight: '800' as const };
  const pickProject = (uuid: string | null) => {
    if (!uuid) return;
    const c = services.flashcards.deckLinkConflict(id, uuid);
    if (c) {
      setLinkProblem(
        t(CONFLICT_KEY[c.kind], {
          materia: map.get(c.deck)?.name ?? '',
          progetto: services.projects.get(c.project)?.name ?? '',
        }),
      );
      return;
    }
    if (services.flashcards.linkDeck(uuid, id)) {
      changed();
      setLinkOpen(false);
    }
  };

  const saveNote = () => {
    if (note !== null && !rich) repo.updateDeck(id, { notes: note });
    setNote(null);
    changed();
  };
  const open = (d: Deck) =>
    router.push({ pathname: vocab ? '/lang-deck' : '/fc-deck', params: { id: d.uuid } });
  // where a card opens: the card page for study, the word page for a language
  const openCard = (uuid: string, child: boolean, parent?: string) => {
    if (vocab) {
      // a sub-word is edited on its parent word's page
      router.push({ pathname: '/lang-word', params: { id: child && parent ? parent : uuid } });
      return;
    }
    router.push({ pathname: '/fc-card', params: child ? { sub: uuid } : { id: uuid } });
  };
  const playHere = () =>
    router.push({
      pathname: '/fc-setup',
      // the Favourites: every category, only the cards with the star
      params: virtual
        ? course
          ? { status: 'fav', course }
          : { status: 'fav' }
        : course
          ? { preselect: id, course }
          : { preselect: id },
    });
  const autoIcon = iconFromName(deck.name);
  /** the name renamed in the header: an empty or unchanged name changes nothing */
  const saveRename = () => {
    if (renaming === null) return;
    const v = renaming.trim();
    setRenaming(null);
    if (v && v !== deck.name) {
      repo.updateDeck(id, { name: v });
      changed();
    }
  };
  // the colour it would inherit (automatic)
  const inheritedColor = deck.color_edited
    ? ((deck.parent_uuid ? map.get(deck.parent_uuid)?.color : null) ?? '#A0A0A0')
    : deck.color;

  const tone = catTones(deck.color);
  // the two sides: question and answer for study, the two languages (with their flags) for a language course
  const langCourse = course ? services.languages.course(course) : null;
  const sideLabel = (side: 'q' | 'a') => {
    if (!langCourse) return t(side === 'q' ? 'fc.ifc_domanda' : 'fc.ifc_risposta');
    const code = side === 'q' ? langCourse.learn_lang : langCourse.known_lang;
    return `${langFlag(code)} ${langName(code, uiLang, false)}`;
  };
  const vocabOptions = langCourse
    ? {
        learn: { name: langName(langCourse.learn_lang, uiLang), code: langCourse.learn_lang },
        known: { name: langName(langCourse.known_lang, uiLang), code: langCourse.known_lang },
      }
    : undefined;
  const importWords = (list: ImportedCard[]) => {
    let n = 0;
    const jobs: LinkJob[] = [];
    for (const c of list) {
      const uuid = services.languages.addWord(id, {
        word: c.q,
        translation: c.a,
        meaning: c.m,
        notes: c.n,
      });
      if (!uuid) continue;
      if (c.ex) services.languages.addExample(uuid, false, c.ex);
      if (c.imgLink) jobs.push({ table: 'fc_vocab_cards', uuid, slot: 'image', url: c.imgLink });
      n += 1;
    }
    if (n > 0) changed();
    setImported(n);
    if (jobs.length > 0) void fetchPictures(jobs);
    return n;
  };
  // the pictures of the links come after, one at a time: the words are already there
  const fetchPictures = async (jobs: LinkJob[]) => {
    setPictures({ done: 0, total: Math.min(jobs.length, MAX_LINK_JOBS), added: null });
    const r = await attachLinkImages(services.media, jobs, (done, total) =>
      setPictures({ done, total, added: null }),
    );
    if (r.added > 0) services.scheduler.trigger(0);
    setPictures({ done: r.total, total: r.total, added: r.added });
    changed();
  };
  const toggleLearnt = (uuid: string, isChild = false) => {
    repo.setLearnt(uuid, isChild, !learnt.has(uuid));
    changed();
  };
  const addSub = () => {
    if (repo.createDeck({ name: sub, parent: id })) {
      setSub('');
      setSubOpen(false);
      changed();
    }
  };
  const hasNote = !!(deck.notes && deck.notes.trim());
  const examLine =
    exam === null
      ? ''
      : exam === 0
        ? t('fc.dk_esame_oggi')
        : exam === 1
          ? t('fc.dk_esame_domani')
          : t('fc.dk_esame_tra', { n: exam });
  const tag = (text: string) => (
    <Text
      style={{
        color: th.text3,
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 1,
        textTransform: 'uppercase',
      }}
    >
      {text}
    </Text>
  );
  const shadow = th.scheme === 'dark' ? undefined : '0 1px 3px rgba(0,0,0,.08)';

  // ---- «Export as PDF»: the same cards as the list, with the choices of the sheet
  const pdfCards = (c: PdfChoice) => {
    const pass =
      c.status === 'dup'
        ? (x: (typeof data.cards)[number]) => isDuplicateCard(x, data.questions)
        : src.games.cardFilter(c.status);
    const base = c.status === 'all' ? data.cards : data.cards.filter(pass);
    return filterCards(base, levels, { text, level: c.level, sort: c.sort });
  };
  const toPdfCard = (c: (typeof data.cards)[number] | SubCard, child: boolean): PdfCard => {
    const word = !!(vocab && langCourse);
    const title = !child && 'is_father' in c && isTitleCard(c, childCounts.get(c.uuid) ?? 0);
    const extra = word ? repo.extra(c.uuid) : null;
    const kids = !child ? (subs.get(c.uuid) ?? []) : [];
    return {
      uuid: c.uuid,
      kind: title ? 'title' : word ? 'word' : 'study',
      learnt: learnt.has(c.uuid),
      fav: favorites.has(c.uuid),
      level: (child ? subLevels.get(c.uuid) : levels.get(c.uuid)) ?? null,
      subCount: !child && 'is_father' in c && c.is_father ? (childCounts.get(c.uuid) ?? 0) : 0,
      question: word ? plainText(c.question_desc) : c.question_desc,
      answer: c.answer_desc,
      questionImage: word ? vocabImageUrl(c.question_image) : cardImageUrl(c.question_image),
      answerImage: cardImageUrl(c.answer_image),
      meaning: extra?.meaning ?? null,
      notes: extra?.notes ?? null,
      examples: (examples.get(c.uuid) ?? []).map((e) => ({
        uuid: e.uuid,
        text: e.example_text,
        gap: 'gap_text' in e ? (e.gap_text as string | null) : null,
        image: exampleImageUrl(e.example_image),
      })),
      kids: kids.map((k) => toPdfCard(k, true)),
    };
  };
  const pdfDeck = (c: PdfChoice): PdfDeck => {
    const flag = (code: string) => FLAG_SVGS[langEntry(code)?.flag ?? ''] ?? '';
    return {
      name: deckName,
      color: deck.color,
      iconSvg: deckIconSvg(deckIcon(deck)),
      notes: deck.notes ? (rich ? noteText(deck.notes) : deck.notes) : '',
      lang: langCourse
        ? {
            learn: {
              name: langName(langCourse.learn_lang, uiLang, false),
              flagSvg: flag(langCourse.learn_lang),
            },
            known: {
              name: langName(langCourse.known_lang, uiLang, false),
              flagSvg: flag(langCourse.known_lang),
            },
          }
        : null,
      sides: { q: sideLabel('q'), a: sideLabel('a') },
      cards: pdfCards(c).map((x) => toPdfCard(x, false)),
    };
  };
  const pdfWords = (): TextWords => ({
    category: t('vocab.cat_categoria'),
    cards: (n) => (n === 1 ? t('fc.vis_una_carta_n') : t('fc.vis_n_carte', { n })),
    notesTitle: t('fc.dn_titolo'),
    learnt: t('fc.cg_learnt'),
    title: t('fc.vis_titolo'),
    subcard: t('fc.vis_sotto_carta'),
    subCount: (n) => t('fc.vis_n_sottocarte', { n }),
    examples: (n) => t('fc.vis_n_esempi', { n }),
    meaning: t('fcv.indizio_significato'),
    level: (l) => t(`fcv.liv_${l}`),
    footer: t('fc.pdf_piede', { data: new Date().toLocaleDateString(i18n.language) }),
    notes: t('fcv.note'),
    favourite: t('fchub.app_preferita'),
  });
  const makePdf = async (c: PdfChoice): Promise<string> => {
    if (c.format === 'txt') return makeText(c);
    try {
      const html = deckPdfHtml(pdfDeck(c), pdfLook(th, c.paper), pdfWords(), c.show);
      const uri = await makeDeckPdf(html, deckName);
      // the share sheet opens once this sheet has gone (iOS shows one sheet at a time)
      setPdfFrom(null);
      setTimeout(() => {
        shareDeckPdf(uri).catch((e: unknown) =>
          Alert.alert(t('fc.pdf_errore'), String((e as Error)?.message ?? e)),
        );
      }, 450);
      return '';
    } catch (e) {
      return String((e as Error)?.message ?? e).slice(0, 300);
    }
  };
  const makeText = (c: PdfChoice): Promise<string> => {
    try {
      const uri = makeDeckText(deckText(pdfDeck(c), pdfWords(), c.show), deckName);
      setPdfFrom(null);
      setTimeout(() => {
        shareDeckText(uri).catch((e: unknown) =>
          Alert.alert(t('fc.txt_errore'), String((e as Error)?.message ?? e)),
        );
      }, 450);
      return Promise.resolve('');
    } catch (e) {
      return Promise.resolve(String((e as Error)?.message ?? e).slice(0, 300));
    }
  };

  /** A card of the list; `x`: a card of a sub-folder found by the search (its own levels, counts, examples, colour). */
  const renderCard = (
    c: (typeof data.cards)[number] | SubCard,
    child: boolean,
    x?: {
      levels: typeof levels;
      subLevels: typeof subLevels;
      childCounts: typeof childCounts;
      examples: typeof examples;
      color: string;
    },
    grab: Grab = {},
  ) => {
    const lvMap = x?.levels ?? levels;
    const subLv = x?.subLevels ?? subLevels;
    const cc = x?.childCounts ?? childCounts;
    const ex = x?.examples ?? examples;
    const color = x?.color ?? deck.color;
    const title = !child && 'is_father' in c && isTitleCard(c, cc.get(c.uuid) ?? 0);
    const isLearnt = learnt.has(c.uuid);
    const isFav = favorites.has(c.uuid);
    const inSelection = selecting && !x;
    const isPicked = inSelection && picked.has(c.uuid);
    const lvl = child ? subLv.get(c.uuid) : lvMap.get(c.uuid);
    /** the circle: not on a parent while splitting, not on a sub-card while merging, on nobody while choosing */
    const canPick =
      inSelection && !picking && (mode === 'unjoin' ? child : mode === 'join' ? !child : true);
    const choose = inSelection && picking && !child ? () => chooseParent(c.uuid) : null;
    const onMove = inSelection && canOrder && !picking ? (by: -1 | 1) => moveBy(c.uuid, by) : null;
    const nKids = cc.get(c.uuid) ?? 0;
    const kidsToggle =
      inSelection && mode === 'join' && !child && nKids > 0 ? (
        <KidsToggle
          th={th}
          uuid={c.uuid}
          color={color}
          n={nKids}
          open={kidsOpen.has(c.uuid)}
          onPress={() => {
            haptic.tap();
            const next = new Set(kidsOpen);
            if (!next.delete(c.uuid)) next.add(c.uuid);
            setKidsOpen(next);
          }}
        />
      ) : null;
    const pressCard = () => {
      if (choose) choose();
      else if (inSelection) {
        // collapsed view: a tap opens and closes the card; with the whole cards in sight it ticks it
        if (compact) toggleOpen(c.uuid);
        else if (canPick) togglePick(c.uuid);
      } else openCard(c.uuid, child, 'parent_uuid' in c ? c.parent_uuid : undefined);
    };
    if (inSelection && compact && !opened.has(c.uuid)) {
      return (
        <CompactCard
          key={c.uuid}
          th={th}
          tone={tone}
          uuid={c.uuid}
          color={color}
          question={plainText(c.question_desc)}
          answer={plainText(c.answer_desc)}
          child={child}
          title={title}
          learnt={isLearnt}
          picked={isPicked}
          onPick={canPick ? () => togglePick(c.uuid) : null}
          onOpen={() => toggleOpen(c.uuid)}
          onMove={onMove}
          onChoose={choose}
          kids={kidsToggle}
          grab={grab}
        />
      );
    }
    // held down: select mode starts with this card (the results of the sub-folders cannot be selected)
    const hold = selecting
      ? grab
      : x
        ? {}
        : {
            delayLongPress: GRAB_MS,
            onLongPress: (e: GestureResponderEvent) => enterSelect(c.uuid, e),
          };
    return (
      <Pressable
        key={c.uuid}
        testID={`fcd-card-${c.uuid}`}
        accessibilityRole="button"
        onPress={pressCard}
        {...hold}
        accessibilityState={inSelection ? { checked: picked.has(c.uuid) } : undefined}
        style={{
          borderRadius: th.radiusCard,
          borderWidth: isPicked ? 0 : 0.5,
          borderColor: th.hairline,
          borderLeftWidth: child ? 0 : 4,
          borderLeftColor: color,
          paddingTop: 12,
          paddingBottom: 12,
          paddingLeft: child ? 17 : 14,
          paddingRight: 14,
          gap: 10,
          backgroundColor: isPicked
            ? tone.soft
            : isLearnt
              ? rgba(th.green, th.scheme === 'dark' ? 0.14 : 0.1)
              : title
                ? rgba(color, 0.06)
                : th.surface,
          boxShadow: isPicked ? `inset 0 0 0 2px ${color}` : shadow,
        }}
      >
        {child ? <DashedBar color={color} width={3} inset={8} opacity={0.75} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
          {child && !inSelection ? (
            <Text
              testID={`fcd-child-tag-${c.uuid}`}
              style={{
                color: rgba(color, 0.9),
                fontSize: 11.5,
                fontWeight: '800',
              }}
            >
              ↳ {t('fc.vis_sotto_carta')}
            </Text>
          ) : null}
          {inSelection ? (
            canPick ? (
              <SelectCircle
                th={th}
                uuid={c.uuid}
                color={color}
                on={isPicked}
                onPress={() => togglePick(c.uuid)}
              />
            ) : null
          ) : (
            <Pressable
              testID={`fcd-learn-toggle-${c.uuid}`}
              accessibilityRole="checkbox"
              accessibilityLabel={t('fc.cg_learnt')}
              accessibilityState={{ checked: isLearnt }}
              hitSlop={6}
              onPress={() => toggleLearnt(c.uuid, child)}
              style={{
                width: 30,
                height: 30,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isLearnt ? (
                <Glyph name="check" size={24} color={th.green} stroke={3.4} />
              ) : (
                <Text style={{ fontSize: 21 }}>🧐</Text>
              )}
            </Pressable>
          )}
          {!inSelection ? (
            <Pressable
              testID={`fcd-fav-${c.uuid}`}
              accessibilityRole="button"
              accessibilityLabel={t('fc.gm_preferiti')}
              accessibilityState={{ selected: isFav }}
              hitSlop={6}
              onPress={() => {
                repo.setFavorite(c.uuid, child, !isFav);
                changed();
              }}
              style={{
                width: 30,
                height: 30,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Glyph
                name="star"
                size={19}
                color={isFav ? '#FFB800' : rgba(th.text3, 0.7)}
                fill={isFav ? '#FFB800' : undefined}
                stroke={2}
              />
            </Pressable>
          ) : null}
          {isLearnt && !inSelection ? (
            <Text
              testID={`fcd-learnt-${c.uuid}`}
              style={{ color: th.green, fontSize: 12, fontWeight: '800' }}
            >
              {t('fc.cg_learnt')}
            </Text>
          ) : null}
          <View style={{ flex: 1 }} />
          {'is_father' in c && c.is_father && !title ? (
            <Text style={{ color: th.text3, fontSize: 11.5, fontWeight: '700' }}>
              {t('fc.vis_n_sottocarte', { n: cc.get(c.uuid) ?? 0 })}
            </Text>
          ) : null}
          {lvl ? (
            <LevelPill testID={`fcd-level-${c.uuid}`} level={lvl} label={t(`fcv.liv_${lvl}`)} />
          ) : null}
          {compact && onMove ? <MoveArrows th={th} uuid={c.uuid} onMove={onMove} /> : null}
        </View>

        {title && (preview(c.question_desc) || '').length > 0 ? (
          <View
            testID={`fcd-title-${c.uuid}`}
            style={{
              gap: 5,
              paddingVertical: 4,
              paddingLeft: 12,
              borderLeftWidth: 3,
              borderLeftColor: color,
            }}
          >
            <Text
              style={{
                color: color,
                opacity: 0.75,
                fontSize: 10,
                fontWeight: '800',
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {t('fc.vis_titolo')}
            </Text>
            <DocView raw={c.question_desc} size={16.5} weight="800" />
            <Text style={{ color: th.text3, fontSize: 11.5, fontWeight: '700' }}>
              {t('fc.vis_n_sottocarte', { n: cc.get(c.uuid) ?? 0 })}
            </Text>
          </View>
        ) : vocab && langCourse ? (
          <VocabCardBody
            testID={`fcd-w-${c.uuid}`}
            word={plainText(c.question_desc)}
            translation={c.answer_desc}
            image={c.question_image}
            meaning={repo.extra(c.uuid)?.meaning ?? null}
            notes={repo.extra(c.uuid)?.notes ?? null}
            examples={(ex.get(c.uuid) ?? []).map((e) => ({
              uuid: e.uuid,
              example_text: e.example_text,
              gap_text: 'gap_text' in e ? (e.gap_text as string | null) : null,
              example_image: e.example_image,
            }))}
            learn={langCourse.learn_lang}
            known={langCourse.known_lang}
            onPress={pressCard}
            {...hold}
          />
        ) : (
          <>
            <DeckCardSide
              testID={`fcd-q-${c.uuid}`}
              label={sideLabel('q')}
              raw={c.question_desc}
              image={c.question_image}
              audio={c.question_audio}
              full={localPrefs.fcFullCards}
              onPress={pressCard}
              {...hold}
              question
            />
            <DeckCardSide
              testID={`fcd-a-${c.uuid}`}
              label={sideLabel('a')}
              raw={c.answer_desc}
              image={c.answer_image}
              audio={c.answer_audio}
              full={localPrefs.fcFullCards}
              onPress={pressCard}
              {...hold}
            />
            <DeckExamples
              testID={`fcd-ex-${c.uuid}`}
              examples={ex.get(c.uuid) ?? []}
              full={localPrefs.fcFullExamples}
              onPress={pressCard}
              {...hold}
            />
          </>
        )}
        {kidsToggle}
      </Pressable>
    );
  };

  return (
    // the searched words are highlighted in the cards and folder names below (the website's fcEvidenziaIn)
    <SearchMarkContext.Provider value={markWords(text)}>
      <View style={{ flex: 1, backgroundColor: th.bg }}>
        <View
          style={{
            // la pagina è un foglio: l'area sicura in alto è già in parte coperta, non va contata due volte
            paddingTop: Math.max(insets.top - 20, 12),
            paddingBottom: 10,
            paddingHorizontal: 14,
            gap: 10,
            backgroundColor: th.headerGlass,
            borderBottomWidth: 0.5,
            borderBottomColor: th.hairline,
          }}
        >
          <Pressable
            testID="fcd-hero-tap"
            accessibilityRole={virtual ? undefined : 'button'}
            accessibilityLabel={virtual ? undefined : t('fc.vis_colore_categoria')}
            disabled={virtual}
            onPress={() => setQuick('color')}
          >
            <LinearGradient
              testID="fcd-hero"
              colors={[tone.light, tone.color, tone.dark]}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                alignSelf: 'stretch',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 8,
                paddingHorizontal: 14,
                borderRadius: 16,
                boxShadow: `0 8px 20px -8px ${tone.line}, inset 0 1px 0 rgba(255,255,255,.25)`,
              }}
            >
              <Pressable
                testID="fcd-hero-icon"
                accessibilityRole={virtual ? undefined : 'button'}
                accessibilityLabel={virtual ? undefined : t('fc.dk_icona')}
                disabled={virtual}
                hitSlop={6}
                onPress={() => setQuick('icon')}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(255,255,255,.22)',
                }}
              >
                <DeckIcon name={deckIcon(deck)} color="#fff" size={19} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    color: 'rgba(255,255,255,.78)',
                    fontSize: 10,
                    fontWeight: '800',
                    letterSpacing: 1,
                    textTransform: 'uppercase',
                  }}
                >
                  {t('vocab.cat_categoria')}
                  {examLine ? `  ·  ${examLine}` : ''}
                </Text>
                {renaming !== null ? (
                  <TextInput
                    testID="fcd-hero-name-input"
                    value={renaming}
                    onChangeText={setRenaming}
                    autoFocus
                    selectTextOnFocus
                    maxLength={120}
                    returnKeyType="done"
                    onSubmitEditing={saveRename}
                    onBlur={saveRename}
                    style={{
                      color: '#fff',
                      fontSize: 16,
                      fontWeight: '800',
                      letterSpacing: -0.2,
                      padding: 0,
                      paddingHorizontal: 4,
                      marginHorizontal: -4,
                      borderRadius: 6,
                      backgroundColor: 'rgba(255,255,255,.18)',
                    }}
                  />
                ) : (
                  <Text
                    testID="fcd-hero-name"
                    numberOfLines={1}
                    accessibilityRole={virtual ? undefined : 'button'}
                    accessibilityHint={virtual ? undefined : t('fc.vis_rinomina')}
                    onPress={virtual ? undefined : () => setRenaming(deck.name)}
                    style={{ color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: -0.2 }}
                  >
                    {deckName}
                  </Text>
                )}
                {virtual ? null : linkedPrj ? (
                  <Pressable
                    testID="fcd-project"
                    accessibilityRole="button"
                    accessibilityLabel={linkedPrj.leaf}
                    onPress={() =>
                      router.push({ pathname: '/projects', params: { id: linkedPrj.uuid } })
                    }
                    style={{ ...chipStyle, opacity: linkedPrj.via ? 0.85 : 1 }}
                  >
                    <Glyph name="folder" size={11} color="#fff" stroke={2.6} />
                    {linkedPrj.anc ? (
                      <Text numberOfLines={1} style={{ ...chipText, opacity: 0.72, flexShrink: 1 }}>
                        {linkedPrj.anc}
                        {'  •'}
                      </Text>
                    ) : null}
                    <Text numberOfLines={1} style={{ ...chipText, flexShrink: 1 }}>
                      {linkedPrj.leaf}
                    </Text>
                  </Pressable>
                ) : vocab ? null : (
                  <Pressable
                    testID="fcd-project-link"
                    accessibilityRole="button"
                    onPress={() => {
                      setLinkProblem(null);
                      setLinkOpen(true);
                    }}
                    style={{
                      ...chipStyle,
                      borderWidth: 1,
                      borderStyle: 'dashed',
                      borderColor: 'rgba(255,255,255,.55)',
                      backgroundColor: 'rgba(255,255,255,.16)',
                    }}
                  >
                    <Glyph name="plus" size={11} color="#fff" stroke={2.6} />
                    <Text style={chipText}>{t('fc.vis_collega_progetto')}</Text>
                  </Pressable>
                )}
              </View>
              <View
                style={{
                  paddingVertical: 5,
                  paddingHorizontal: 10,
                  borderRadius: 99,
                  backgroundColor: 'rgba(255,255,255,.22)',
                }}
              >
                <Text
                  testID="fcd-count"
                  style={{
                    color: '#fff',
                    fontSize: 11.5,
                    fontWeight: '800',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {data.branchCards === 1
                    ? t('fc.vis_una_carta_n')
                    : t('fc.vis_n_carte', { n: data.branchCards })}
                </Text>
              </View>
              <Pressable
                testID="fcd-history"
                accessibilityRole="button"
                accessibilityLabel={t('fc.vis_partite_mazzo')}
                hitSlop={6}
                onPress={() =>
                  router.push(
                    course ? { pathname: '/fc-history', params: { course } } : '/fc-history',
                  )
                }
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(255,255,255,.22)',
                  borderWidth: 0.5,
                  borderColor: 'rgba(255,255,255,.35)',
                }}
              >
                <Glyph name="clock" size={19} color="#fff" stroke={2.2} />
                {data.games > 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -7,
                      right: -7,
                      minWidth: 20,
                      height: 20,
                      borderRadius: 10,
                      paddingHorizontal: 5,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: '#FF9F0A',
                      borderWidth: 1.5,
                      borderColor: tone.color,
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                      {data.games > 99 ? '99+' : data.games}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </LinearGradient>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'center', gap: 3, paddingRight: 8 }}
              style={{ flex: 1 }}
            >
              <Pressable
                testID="fcd-crumb-home"
                accessibilityRole="button"
                accessibilityLabel={t('fc.cfc_tutte')}
                hitSlop={6}
                onPress={() =>
                  course
                    ? router.dismissTo({ pathname: '/lang-course', params: { id: course } })
                    : router.dismissTo('/flashcards')
                }
                style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}
              >
                <Glyph name="home" size={15} color={th.text2} />
              </Pressable>
              {crumbs.map((c) => (
                <View key={c.uuid} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Text style={{ color: th.text3, fontSize: 13, fontWeight: '600' }}>›</Text>
                  <Pressable
                    testID={`fcd-crumb-${c.uuid}`}
                    accessibilityRole="button"
                    onPress={() => open(c)}
                  >
                    <Text
                      style={{
                        color: rgba(c.color, 1),
                        fontSize: 13.5,
                        fontWeight: '800',
                        paddingVertical: 5,
                        paddingHorizontal: 4,
                      }}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                </View>
              ))}
              <Text style={{ color: th.text3, fontSize: 13, fontWeight: '600' }}>›</Text>
              <View
                style={{
                  paddingVertical: 5,
                  paddingHorizontal: 11,
                  borderRadius: 99,
                  backgroundColor: tone.soft,
                }}
              >
                <Text
                  testID="fcd-crumb-current"
                  style={{ color: tone.color, fontSize: 13.5, fontWeight: '800' }}
                >
                  {deckName}
                </Text>
              </View>
              {virtual ? null : (
                <Pressable
                  testID="fcd-crumb-edit"
                  accessibilityRole="button"
                  accessibilityLabel={t('fc.vis_cambia_padre')}
                  hitSlop={6}
                  onPress={() => setQuick('parent')}
                  style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Glyph name="pencil" size={16} color={th.text2} stroke={2.2} />
                </Pressable>
              )}
            </ScrollView>
            <RoundBtn
              th={th}
              testID="fcd-settings"
              label={t('fc.vis_impostazioni')}
              glyph="gear"
              active={sheet}
              dot={
                localPrefs.fcFullCards || localPrefs.fcFullExamples || filter !== 'all'
                  ? tone.color
                  : undefined
              }
              onPress={() => setSheet(true)}
            />
            {virtual ? null : (
              <RoundBtn
                th={th}
                testID="fcd-add-card"
                label={t('fc.app_aggiungi_carta')}
                glyph="plus"
                tone={{ from: '#FFAA4D', to: '#FF6B2C', shadow: 'rgba(255,122,26,.6)' }}
                onPress={() =>
                  // a word is added in the same page as its editing, as on the website
                  vocab
                    ? router.push({ pathname: '/lang-word', params: { deck: id } })
                    : router.push({ pathname: '/fc-card', params: { deck: id } })
                }
              />
            )}
            <RoundBtn
              th={th}
              testID="fcd-play"
              label={t('fc.cg_gioca')}
              tone={{ from: tone.light, to: tone.dark, shadow: tone.line }}
              onPress={playHere}
            >
              <Glyph name="play" size={16} color="#fff" fill="#fff" stroke={1.5} />
            </RoundBtn>
          </View>

          {selecting ? (
            <SelectBar
              th={th}
              tone={tone}
              count={picked.size}
              mode={mode}
              picking={picking}
              compact={compact}
              allPicked={allPicked}
              onCancel={cancelSelect}
              onAll={() => {
                haptic.tap();
                const next = new Set(picked);
                for (const u of boxes) {
                  if (allPicked) next.delete(u);
                  else next.add(u);
                }
                setPicked(next);
              }}
              onCompact={() => {
                haptic.tap();
                if (compact) setOpened(new Set());
                setCompact(!compact);
              }}
              onAction={onSelectAction}
            />
          ) : null}
          {selecting && mode ? (
            <ModeBanner
              tone={tone}
              text={t(
                picking
                  ? 'fc.vis_tocca_padre'
                  : mode === 'join'
                    ? 'fc.vis_modo_unisci'
                    : 'fc.vis_modo_separa',
              )}
            />
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: th.surface2,
                borderRadius: 18,
                height: 36,
                paddingHorizontal: 12,
              }}
            >
              <Glyph name="search" size={15} color={th.text3} stroke={2.3} />
              <TextInput
                testID="fcd-search"
                value={text}
                onChangeText={setText}
                placeholder={t('fc.vis_cerca')}
                placeholderTextColor={th.text3}
                autoCorrect={false}
                clearButtonMode="while-editing"
                style={{
                  flex: 1,
                  color: th.text,
                  fontSize: 14,
                  fontWeight: '600',
                  paddingVertical: 0,
                }}
              />
            </View>
            {perLevel.size && !selecting ? (
              <Pressable
                testID="fcd-level"
                accessibilityRole="button"
                accessibilityLabel={t('fcv.vis_livello')}
                onPress={() => setMenu('level')}
                style={{
                  maxWidth: 140,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  height: 36,
                  paddingLeft: 12,
                  paddingRight: 11,
                  borderRadius: 18,
                  backgroundColor: th.surface2,
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: level.length === 1 ? LEVEL_COLORS[level[0]!] : 'transparent',
                    marginLeft: -2,
                    display: level.length === 1 ? 'flex' : 'none',
                  }}
                />
                {level.length > 1 ? (
                  <View style={{ flexDirection: 'row', marginLeft: -2 }}>
                    {level.slice(0, 3).map((l, i) => (
                      <View
                        key={l}
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          marginLeft: i ? -2 : 0,
                          backgroundColor: LEVEL_COLORS[l],
                        }}
                      />
                    ))}
                  </View>
                ) : null}
                <Text
                  testID="fcd-level-label"
                  numberOfLines={1}
                  style={{ flexShrink: 1, color: th.text, fontSize: 13, fontWeight: '700' }}
                >
                  {level.length === 1
                    ? t(`fcv.liv_${level[0]}`)
                    : level.length
                      ? t('fc.vis_n_livelli', { n: level.length })
                      : t('fc.vis_tutti_livelli')}
                </Text>
                <View style={{ transform: [{ rotate: '90deg' }] }}>
                  <Glyph name="chev" size={12} color={th.text2} stroke={2.6} />
                </View>
              </Pressable>
            ) : null}
            {selecting ? (
              // while selecting the order is written out (the website's select): it matters for moving the cards
              <Pressable
                testID="fcd-sort"
                accessibilityRole="button"
                accessibilityLabel={`${t('fc.vis_ordina')}: ${t(SORT_LABELS[sort])}`}
                onPress={() => setMenu('sort')}
                style={{
                  maxWidth: 150,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  height: 36,
                  paddingLeft: 12,
                  paddingRight: 11,
                  borderRadius: 18,
                  backgroundColor: th.surface2,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ flexShrink: 1, color: th.text, fontSize: 13, fontWeight: '700' }}
                >
                  {t(SORT_LABELS[sort])}
                </Text>
                <View style={{ transform: [{ rotate: '90deg' }] }}>
                  <Glyph name="chev" size={12} color={th.text2} stroke={2.6} />
                </View>
              </Pressable>
            ) : (
              <>
                <ToolBtn
                  th={th}
                  testID="fcd-sort"
                  label={`${t('fc.vis_ordina')}: ${t(SORT_LABELS[sort])}`}
                  glyph="sort"
                  dot={sort !== 'position' ? tone.color : undefined}
                  onPress={() => setMenu('sort')}
                />
                <ToolBtn
                  th={th}
                  testID="fcd-select"
                  label={t('vocab.vi_seleziona')}
                  glyph="checkbox"
                  onPress={() => enterSelect()}
                />
              </>
            )}
          </View>
        </View>

        <ScrollView
          ref={scroller}
          scrollEnabled={!held}
          scrollEventThrottle={16}
          onScroll={(e) => {
            scrolled.current = e.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 96, gap: 14 }}
          keyboardShouldPersistTaps="handled"
        >
          {virtual || selecting ? null : noteOpen || hasNote ? (
            <View
              testID="fcd-note-card"
              style={{
                padding: 14,
                paddingTop: 12,
                borderRadius: 16,
                gap: 6,
                backgroundColor: noteBg,
                borderWidth: 0.75,
                borderColor: 'rgba(224,168,0,.32)',
                boxShadow: '0 6px 18px -12px rgba(0,0,0,.25)',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: 'rgba(224,168,0,.2)',
                  }}
                >
                  <Glyph name="note" size={15} color="#B38600" />
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: '#B38600',
                    fontSize: 12,
                    fontWeight: '800',
                    letterSpacing: 0.5,
                    textTransform: 'uppercase',
                  }}
                >
                  {t('fc.dn_titolo')}
                </Text>
                {hasNote && !noteOpen && !rich ? (
                  <Pressable
                    testID="fcd-note-edit"
                    accessibilityRole="button"
                    accessibilityLabel={t('comune.modifica')}
                    hitSlop={8}
                    onPress={() => setNoteOpen(true)}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 15,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Glyph name="pencil" size={16} color={th.text2} stroke={2.2} />
                  </Pressable>
                ) : null}
              </View>
              {rich || (hasNote && !noteOpen) ? (
                <>
                  {rich ? (
                    <Text testID="fcd-note-rich" style={{ color: th.text2, fontSize: 13 }}>
                      {t('fc.app_note_ricche')}
                    </Text>
                  ) : null}
                  {/* shortened, the note scrolls inside its box (no need to open it all) */}
                  <View>
                    <ScrollView
                      testID="fcd-note-scroll"
                      style={noteLong && !noteAll ? { maxHeight: NOTE_SHORT_H } : null}
                      scrollEnabled={noteLong && !noteAll}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator={noteLong && !noteAll}
                      scrollEventThrottle={32}
                      onScroll={(e) => {
                        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                        setNoteAtEnd(
                          contentOffset.y + layoutMeasurement.height >= contentSize.height - 4,
                        );
                      }}
                    >
                      <Text
                        testID="fcd-note-text"
                        onPress={rich ? undefined : () => setNoteOpen(true)}
                        onLayout={(e) => {
                          if (e.nativeEvent.layout.height > NOTE_SHORT_H + 12)
                            setLongNote(deck.notes ?? '');
                        }}
                        style={{ color: th.text, fontSize: 14.5, lineHeight: 21 }}
                      >
                        {rich ? noteText(deck.notes ?? '') : (deck.notes ?? '')}
                      </Text>
                    </ScrollView>
                    {noteLong && !noteAll && !noteAtEnd ? (
                      <LinearGradient
                        pointerEvents="none"
                        colors={[rgba(noteBg, 0), noteBg]}
                        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 48 }}
                      />
                    ) : null}
                  </View>
                  {noteLong ? (
                    <Pressable
                      testID={noteAll ? 'fcd-note-less' : 'fcd-note-more'}
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        setNoteAll(!noteAll);
                        setNoteAtEnd(false);
                      }}
                      style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
                    >
                      <Text style={{ color: '#B38600', fontSize: 13, fontWeight: '800' }}>
                        {t(noteAll ? 'fc.dn_mostra_meno' : 'fc.dn_mostra_tutto')}
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <TextInput
                  testID="fcd-note"
                  value={note ?? deck.notes ?? ''}
                  onChangeText={setNote}
                  onBlur={() => {
                    saveNote();
                    setNoteOpen(false);
                  }}
                  multiline
                  autoFocus={!hasNote}
                  placeholder={t('fc.dn_placeholder')}
                  placeholderTextColor={th.text3}
                  style={{
                    color: th.text,
                    fontSize: 14.5,
                    lineHeight: 21,
                    minHeight: 44,
                    textAlignVertical: 'top',
                  }}
                />
              )}
            </View>
          ) : (
            <Pressable
              testID="fcd-note-add"
              accessibilityRole="button"
              onPress={() => setNoteOpen(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 14,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: rgba(deck.color, 0.4),
              }}
            >
              <Glyph name="note" size={18} color={deck.color} />
              <Text style={{ color: th.text2, fontSize: 13.5, fontWeight: '700' }}>
                {t('fc.dn_aggiungi')}
              </Text>
            </Pressable>
          )}

          {shownKids.length || subOpen ? (
            <View style={{ gap: 10 }}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}
              >
                <Glyph name="folder" size={13} color={th.text3} />
                {tag(t('fc.cfc_f_sottocategorie'))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {shownKids.map((k) => (
                  <Pressable
                    key={k.uuid}
                    testID={`fcd-kid-${k.uuid}`}
                    accessibilityRole="button"
                    onPress={() => open(k)}
                    style={({ pressed }) => ({
                      width: '48%',
                      flexGrow: 1,
                      borderRadius: 16,
                      overflow: 'hidden',
                      backgroundColor: th.surface,
                      paddingHorizontal: 14,
                      paddingTop: 18,
                      paddingBottom: 12,
                      boxShadow: shadow,
                      transform: [{ scale: pressed ? 0.96 : 1 }],
                    })}
                  >
                    <View
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 4,
                        backgroundColor: k.color,
                      }}
                    />
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: rgba(k.color, 0.16),
                        marginBottom: 10,
                      }}
                    >
                      <DeckIcon name={deckIcon(k)} color={k.color} size={16} />
                    </View>
                    <Text
                      numberOfLines={2}
                      style={{
                        color: th.text,
                        fontSize: 14.5,
                        fontWeight: '800',
                        letterSpacing: -0.15,
                        minHeight: 37,
                        marginBottom: 9,
                      }}
                    >
                      <Marked text={k.name} />
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Glyph name="card" size={12} color={th.text2} />
                      <Text
                        style={{
                          color: th.text2,
                          fontSize: 11.5,
                          fontWeight: '700',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {counts.get(k.uuid) ?? 0}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
              {subOpen ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    testID="fcd-sub-input"
                    autoFocus
                    value={sub}
                    onChangeText={setSub}
                    placeholder={t('fc.cfc_aggiungi_sottocategoria')}
                    placeholderTextColor={th.text3}
                    returnKeyType="done"
                    onSubmitEditing={addSub}
                    style={{
                      flex: 1,
                      backgroundColor: th.surface,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: th.hairline,
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      color: th.text,
                      fontSize: 16,
                    }}
                  />
                  <View style={{ width: 96 }}>
                    <PrimaryButton
                      testID="fcd-sub-add"
                      label={t('vocab.cat_aggiungi')}
                      disabled={!sub.trim()}
                      onPress={addSub}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
          {!subOpen && !virtual && !selecting ? (
            <Pressable
              testID="fcd-sub-new"
              accessibilityRole="button"
              onPress={() => setSubOpen(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}
            >
              <Glyph name="plus" size={14} color={tone.color} />
              <Text style={{ color: tone.color, fontSize: 13, fontWeight: '800' }}>
                {t('fc.cfc_sotto_categoria')}
              </Text>
            </Pressable>
          ) : null}

          <View style={{ gap: 10 }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.color }} />
              <Text
                testID="fcd-shown"
                style={{ flex: 1, color: th.text2, fontSize: 13, fontWeight: '700' }}
              >
                {t(
                  selCards.length === 1 ? 'fc.vis_una_carta_mostrata' : 'fc.vis_n_carte_mostrate',
                  { n: selCards.length },
                ).replace(/<[^>]+>/g, '')}
              </Text>
              {filter !== 'all' && !virtual ? (
                // the filter chosen in the settings, in sight: a tap shows every card again
                <Pressable
                  testID="fcd-filter-chip"
                  accessibilityRole="button"
                  accessibilityHint={t('fc.vis_tutte_carte')}
                  onPress={() => updateLocalPrefs({ fcViewStatus: 'all' })}
                  hitSlop={6}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: 5,
                    paddingHorizontal: 10,
                    borderRadius: 999,
                    backgroundColor: `${tone.color}26`,
                  }}
                >
                  <Text style={{ color: tone.color, fontSize: 13, fontWeight: '800' }}>
                    {t(STATUS_LABELS[filter])}
                  </Text>
                  <Text style={{ color: tone.color, fontSize: 13, fontWeight: '800' }}>✕</Text>
                </Pressable>
              ) : null}
            </View>
            {hidden > 0 ? (
              <Pressable
                testID="fcd-hidden"
                accessibilityRole="button"
                onPress={() => updateLocalPrefs({ fcViewStatus: 'all' })}
                style={{ paddingHorizontal: 4 }}
              >
                <Text style={{ color: th.text2, fontSize: 13 }}>
                  {hidden === 1
                    ? t('fc.vis_nascosta_filtro')
                    : t('fc.vis_nascoste_filtro', { n: hidden })}
                  {' · '}
                  <Text style={{ color: tone.color, fontWeight: '800' }}>
                    {t('fc.vis_tutte_carte')}
                  </Text>
                </Text>
              </Pressable>
            ) : null}
            {viewing ? (
              <CardViewer
                testID="fcd-viewer"
                tone={tone}
                imageFolder={vocab ? 'vocab' : 'card'}
                onClose={() => setViewing(false)}
                cards={viewerDeck.map((v) => v.view)}
                onEdit={(i) => {
                  const v = viewerDeck[i];
                  if (!v) return;
                  setViewing(false);
                  openCard(v.uuid, v.sub, v.parent);
                }}
                onPlay={() => {
                  setViewing(false);
                  playHere();
                }}
              />
            ) : null}
            {selecting && selCards.length ? (
              <ScrollBridgeContext.Provider value={bridge}>
                <SelectList
                  rows={rows}
                  // as on the website: collapsed, choosing cards (not inside Merge or Split), in the category's order
                  canDrag={compact && mode === '' && canOrder}
                  color={deck.color}
                  fresh={fresh}
                  onDrop={(uuid, index) => {
                    haptic.tap();
                    reorder(uuid, index);
                  }}
                  attachRow={(uuid, view) => {
                    if (view) rowViews.current.set(uuid, view);
                    else rowViews.current.delete(uuid);
                  }}
                  renderRow={(uuid, grab) => {
                    const kid = allKids.find((k) => k.uuid === uuid);
                    const c = kid ?? data.cards.find((x) => x.uuid === uuid);
                    return c ? renderCard(c, !!kid, undefined, grab) : null;
                  }}
                />
              </ScrollBridgeContext.Provider>
            ) : cards.length ? (
              <View style={{ gap: 10 }}>
                {cards.map((c) => {
                  const kids = subs.get(c.uuid) ?? [];
                  return (
                    <View key={c.uuid} style={{ gap: 8 }}>
                      {renderCard(c, false)}
                      {kids.length ? (
                        <View
                          testID={`fcd-children-${c.uuid}`}
                          style={{ marginLeft: 20, paddingLeft: 14, gap: 8 }}
                        >
                          <DashedBar color={deck.color} width={2} opacity={0.45} />
                          {kids.map((k) => renderCard(k, true))}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : (
              <View
                testID="fcd-empty"
                style={{ alignItems: 'center', paddingVertical: 48, gap: 6 }}
              >
                <Text style={{ fontSize: 44, marginBottom: 6 }}>🗂️</Text>
                <Text style={{ color: th.text, fontSize: 17, fontWeight: '800' }}>
                  {t('fc.vis_nessuna_carta')}
                </Text>
                {hidden > 0 || text.trim() ? null : (
                  <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center' }}>
                    {t('fc.app_nessuna_carta')}
                  </Text>
                )}
              </View>
            )}

            {/* «N also in subfolders» (the website's .fc-deep): the matching cards of the folders under this one,
              one group per folder with its path (tap: close/open it; ›: open the folder). Not while selecting:
              the bulk actions don't touch them. */}
            {deep && !selecting ? (
              <View testID="fcd-deep" style={{ gap: 10, marginTop: 18 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 4,
                  }}
                >
                  <Glyph name="folder" size={13} color={th.text3} />
                  {tag(t('fc.vis_anche_sottocartelle', { n: deep.total }))}
                </View>
                {deep.groups.map((g) => {
                  const closed = deepClosed.has(g.deck.uuid);
                  const n = g.cards.length + g.subs.length;
                  const ctx = { ...deep.ctx, color: g.deck.color };
                  return (
                    <View key={g.deck.uuid} testID={`fcd-deep-${g.deck.uuid}`} style={{ gap: 10 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'stretch',
                          borderRadius: 16,
                          overflow: 'hidden',
                          backgroundColor: th.surface,
                          borderWidth: 0.5,
                          borderColor: th.hairline,
                          borderLeftWidth: 4,
                          borderLeftColor: g.deck.color,
                        }}
                      >
                        <Pressable
                          testID={`fcd-deep-toggle-${g.deck.uuid}`}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: !closed }}
                          onPress={() => {
                            haptic.tap();
                            const next = new Set(deepClosed);
                            if (closed) next.delete(g.deck.uuid);
                            else next.add(g.deck.uuid);
                            setDeepClosed(next);
                          }}
                          style={{
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            paddingVertical: 13,
                            paddingLeft: 14,
                            paddingRight: 10,
                          }}
                        >
                          <View style={{ transform: [{ rotate: closed ? '0deg' : '90deg' }] }}>
                            <Glyph name="chev" size={16} color={th.text3} stroke={2.6} />
                          </View>
                          <Text
                            style={{
                              flex: 1,
                              minWidth: 0,
                              color: g.deck.color,
                              fontSize: 16,
                              fontWeight: '800',
                            }}
                            numberOfLines={1}
                          >
                            {g.path.join(' › ')}
                          </Text>
                          <View
                            style={{
                              minWidth: 26,
                              paddingHorizontal: 8,
                              height: 24,
                              borderRadius: 12,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: g.deck.color,
                            }}
                          >
                            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>
                              {n}
                            </Text>
                          </View>
                        </Pressable>
                        <Pressable
                          testID={`fcd-deep-open-${g.deck.uuid}`}
                          accessibilityRole="button"
                          accessibilityLabel={t('fc.vis_apri_cartella')}
                          onPress={() => open(g.deck)}
                          style={{
                            width: 48,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderLeftWidth: 0.5,
                            borderLeftColor: th.hairline,
                          }}
                        >
                          <Glyph name="chev" size={16} color={th.text3} stroke={2.4} />
                        </Pressable>
                      </View>
                      {closed ? null : (
                        <View style={{ gap: 10 }}>
                          {g.cards.map((c) => (
                            <Fragment key={c.uuid}>{renderCard(c, false, ctx)}</Fragment>
                          ))}
                          {g.subs.map((k) => (
                            <Fragment key={k.uuid}>{renderCard(k, true, ctx)}</Fragment>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        </ScrollView>

        {vocab ? (
          <Sheet
            visible={pasting}
            title={t('fc.ibfai_sec_importa_titolo')}
            th={ht}
            onClose={() => {
              setPasting(false);
              setImported(null);
              setPictures(null);
            }}
            testID="fcd-paste-sheet"
          >
            <View style={{ gap: 10 }}>
              {imported !== null ? (
                <Text testID="fcd-paste-done" style={{ color: th.green, fontWeight: '700' }}>
                  {t('fc.smi_create', { n: imported })}
                </Text>
              ) : null}
              {pictures ? (
                <Text testID="fcd-paste-pictures" style={{ color: th.text2 }}>
                  {pictures.added === null
                    ? t('fc.smi_img_scarico', { done: pictures.done, total: pictures.total })
                    : t('fc.smi_img_fatte', { n: pictures.added, total: pictures.total })}
                </Text>
              ) : null}
              <PasteImport
                testPrefix="fcdi"
                vocab={vocabOptions}
                onCreate={importWords}
                onEdit={() => setImported(null)}
              />
            </View>
          </Sheet>
        ) : null}

        {virtual || quick !== 'color' ? null : (
          <DeckColorSheet
            deck={deck}
            inherited={inheritedColor}
            onClose={() => setQuick(null)}
            onSave={(c) => {
              repo.updateDeck(id, { color: c });
              setQuick(null);
              changed();
            }}
          />
        )}
        {virtual || quick !== 'icon' ? null : (
          <DeckIconSheet
            deck={deck}
            autoIcon={autoIcon}
            onClose={() => setQuick(null)}
            onSave={(k) => {
              repo.updateDeck(id, { icon: k });
              setQuick(null);
              changed();
            }}
          />
        )}
        {virtual || quick !== 'parent' ? null : (
          <DeckParentSheet
            deck={deck}
            decks={decks}
            branch={new Set(deckBranch(decks, id))}
            onClose={() => setQuick(null)}
            onPick={(p) => {
              if (p !== deck.parent_uuid) repo.moveDeck(id, p);
              setQuick(null);
              changed();
            }}
          />
        )}
        {virtual || !settings ? null : (
          <DeckEditSheet
            visible
            deck={deck}
            decks={decks}
            branch={new Set(deckBranch(decks, id))}
            autoIcon={autoIcon}
            canDelete={!!data.canDelete}
            onClose={() => {
              setSettings(false);
            }}
            onSave={(e) => {
              repo.updateDeck(id, {
                name: e.name,
                color: e.color,
                icon: e.icon,
                exam_date: e.exam_date,
              });
              if (e.parent !== deck.parent_uuid) repo.moveDeck(id, e.parent);
              setSettings(false);
              changed();
            }}
            onPin={(v) => {
              repo.setPinned(id, v);
              changed();
            }}
            onArchive={(v) => {
              repo.setArchived(id, v);
              changed();
            }}
            onAddSub={() => {
              setSettings(false);
              setSubOpen(true);
            }}
            onDelete={() => {
              repo.removeDeck(id);
              changed();
              router.back();
            }}
          />
        )}
        <DeckViewSheet
          visible={sheet}
          color={deck.color}
          status={filter}
          fullCards={localPrefs.fcFullCards}
          fullExamples={localPrefs.fcFullExamples}
          onStatus={(v) => updateLocalPrefs({ fcViewStatus: v })}
          onFullCards={(v) => updateLocalPrefs({ fcFullCards: v })}
          onFullExamples={(v) => updateLocalPrefs({ fcFullExamples: v })}
          onBigEdit={
            virtual
              ? undefined
              : () => {
                  setSheet(false);
                  // study: «Big Edit», every card of the deck in Big Insert's rows (fc_insert.php?modo=edit)
                  if (vocab) setPasting(true);
                  else router.push({ pathname: '/fc-insert', params: { deck: id, mode: 'edit' } });
                }
          }
          onEditDeck={
            virtual
              ? undefined
              : () => {
                  setSheet(false);
                  setSettings(true);
                }
          }
          onPdf={() => {
            setSheet(false);
            setPdfFrom({
              status: filter,
              level,
              sort,
              show: DEFAULT_PDF_SHOW,
              paper: 'screen',
              format: 'pdf',
            });
          }}
          onText={() => {
            setSheet(false);
            setPdfFrom({
              status: filter,
              level,
              sort,
              show: DEFAULT_PDF_SHOW,
              paper: 'screen',
              format: 'txt',
            });
          }}
          onClose={() => setSheet(false)}
        />
        {pdfFrom ? (
          <DeckPdfSheet
            visible
            color={deck.color}
            vocab={!!(vocab && langCourse)}
            hasNote={!!(deck.notes && deck.notes.trim())}
            initial={pdfFrom}
            count={(c) => pdfCards(c).length}
            available={canMakePdf()}
            onCreate={makePdf}
            onClose={() => setPdfFrom(null)}
          />
        ) : null}

        {!selecting && !viewing ? (
          <Pressable
            testID="fcd-view"
            accessibilityRole="button"
            accessibilityLabel={t('fc.vis_fcv_apri')}
            onPress={() => setViewing(true)}
            style={({ pressed }) => ({
              position: 'absolute',
              right: 16,
              bottom: insets.bottom + 18,
              width: 52,
              height: 52,
              borderRadius: 26,
              transform: [{ scale: pressed ? 0.9 : 1 }],
              boxShadow: `0 10px 26px -8px ${tone.line}, inset 0 1px 0 rgba(255,255,255,.28)`,
            })}
          >
            <LinearGradient
              colors={[tone.light, tone.color, tone.dark]}
              locations={[0, 0.55, 1]}
              style={{ flex: 1, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }}
            >
              <HoIcon name="cards" color="#FFFFFF" size={25} sw={2.2} />
            </LinearGradient>
          </Pressable>
        ) : null}
        {selecting && bulk ? (
          <Sheet
            visible
            th={ht}
            testID="fcd-bulk-sheet"
            title={
              bulk === 'delete'
                ? picked.size === 1
                  ? t('fc.vis_eliminare_carta')
                  : t('fc.vis_eliminare_n_carte', { n: picked.size })
                : dest
                  ? pickedCards.length === 1
                    ? t('fc.vis_sposta_c1')
                    : t('fc.vis_sposta_cn', { n: pickedCards.length })
                  : t('vocab.cat_sposta_attr')
            }
            onClose={() => setBulk(null)}
            footer={
              bulk === 'delete' || dest ? (
                <>
                  <View style={{ flex: 1 }}>
                    <TextButton
                      testID={`fcd-bulk-${bulk}-cancel`}
                      label={t('comune.annulla')}
                      onPress={() => (dest ? setDest(null) : setBulk(null))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      testID={`fcd-bulk-${bulk}-confirm`}
                      danger={bulk === 'delete'}
                      label={bulk === 'delete' ? t('comune.elimina') : t('fc.vis_sposta_ok')}
                      onPress={() => {
                        const n = bulk === 'delete' ? picked.size : pickedCards.length;
                        if (bulk === 'delete') {
                          for (const u of pickedCards) repo.removeCard(u);
                          // a sub-card whose parent went away with it is already gone
                          for (const u of pickedKids) repo.removeSubcard(u);
                          setToast(
                            n === 1 ? t('fc.vis_eliminata_1') : t('fc.vis_eliminate_n', { n }),
                          );
                        } else if (dest) {
                          for (const u of pickedCards) repo.moveCard(u, dest);
                          const cat = map.get(dest)?.name ?? '';
                          setToast(
                            n === 1
                              ? t('fc.vis_spostate_1', { cat })
                              : t('fc.vis_spostate_n', { n, cat }),
                          );
                        }
                        setBulk(null);
                        setDest(null);
                        settle();
                      }}
                    />
                  </View>
                </>
              ) : undefined
            }
          >
            <View style={{ paddingHorizontal: 20, paddingBottom: 20, gap: 14 }}>
              {bulk === 'delete' ? (
                <Text style={{ color: th.text2, fontSize: 14 }}>{t('fc.vis_non_annullabile')}</Text>
              ) : dest ? (
                <>
                  <Text style={{ color: th.text2, fontSize: 13.5, fontWeight: '500' }}>
                    {t('fc.vis_sposta_c_sub')}
                  </Text>
                  <View
                    testID="fcd-move-dest"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: rgba(map.get(dest)?.color ?? th.blue, 0.3),
                      backgroundColor: rgba(map.get(dest)?.color ?? th.blue, 0.13),
                    }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: map.get(dest)?.color ?? th.blue,
                      }}
                    >
                      <DeckIcon
                        name={deckIcon(map.get(dest) ?? { icon: null, name: '' })}
                        color="#fff"
                        size={21}
                      />
                    </View>
                    <Text style={{ flex: 1, color: th.text, fontSize: 17, fontWeight: '800' }}>
                      {map.get(dest)?.name ?? ''}
                    </Text>
                  </View>
                  {pickedKids.length ? (
                    <Text
                      style={{
                        color: '#FF9F0A',
                        fontSize: 12.5,
                        fontWeight: '700',
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        backgroundColor: rgba('#FF9F0A', 0.14),
                      }}
                    >
                      {t('fc.vis_sposta_c_figlie')}
                    </Text>
                  ) : null}
                </>
              ) : (
                <DeckPicker
                  decks={decks}
                  value={virtual ? null : id}
                  exclude={new Set([id])}
                  onCreate={(name, parent) => repo.createDeck({ name, parent })}
                  onPick={(d) => {
                    if (d) setDest(d);
                  }}
                />
              )}
            </View>
          </Sheet>
        ) : null}
        <DeckToast th={th} text={toast} bottom={insets.bottom + 24} onDone={clearToast} />
        {menu === 'level' ? (
          <OptionMenu
            testID="fcd-level-menu"
            title={t('fcv.vis_livello')}
            value=""
            values={level}
            doneLabel={t('fc.cg_fatto')}
            options={[
              {
                value: '',
                label: t('fc.vis_tutti_livelli'),
                testID: 'fcd-level-filter-all',
              },
              ...LEVELS.filter((l) => perLevel.has(l)).map((l) => ({
                value: l,
                label: `${t(`fcv.liv_${l}`)} (${perLevel.get(l) ?? 0})`,
                dot: LEVEL_COLORS[l],
                testID: `fcd-level-filter-${l}`,
              })),
            ]}
            onPick={(v) => {
              const l = LEVELS.find((x) => x === v);
              if (!l) setLevel([]);
              else setLevel(level.includes(l) ? level.filter((x) => x !== l) : [...level, l]);
            }}
            onClose={() => setMenu(null)}
          />
        ) : null}
        {menu === 'sort' ? (
          <OptionMenu
            testID="fcd-sort-menu"
            title={t('fc.vis_ordina')}
            value={sort}
            options={CARD_SORTS.map((k) => ({
              value: k,
              label: t(SORT_LABELS[k]),
              testID: `fcd-sort-${k}`,
            }))}
            onPick={(v) => setSort(CARD_SORTS.find((k) => k === v) ?? 'position')}
            onClose={() => setMenu(null)}
          />
        ) : null}
        {linkOpen ? (
          <Sheet
            visible
            title={t('fc.vis_collega_progetto')}
            th={ht}
            onClose={() => setLinkOpen(false)}
            testID="fcd-link-sheet"
          >
            <View style={{ padding: 20, gap: 12 }}>
              {linkProblem ? (
                <Text testID="fcd-link-problem" style={{ color: '#FF3B30' }}>
                  {linkProblem}
                </Text>
              ) : null}
              <ProjectPicker
                projects={services.projects.all()}
                value={null}
                hideNone
                onPick={pickProject}
              />
            </View>
          </Sheet>
        ) : null}
      </View>
    </SearchMarkContext.Provider>
  );
}

/** Il tondo accanto alla ricerca (`.tb-icon-btn` del sito): 36 px, fondo grigio, pallino se qualcosa non è come di solito. */
function ToolBtn({
  th,
  glyph,
  label,
  testID,
  onPress,
  active,
  dot,
}: {
  th: Theme;
  glyph: GlyphName;
  label: string;
  testID: string;
  onPress: () => void;
  active?: boolean;
  dot?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? th.brandSoft : th.surface2,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Glyph name={glyph} size={17} color={active ? th.brand : th.text2} stroke={2.3} />
      {dot ? (
        <View
          testID={`${testID}-dot`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 3,
            right: 3,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: dot,
            borderWidth: 1.5,
            borderColor: th.bg,
          }}
        />
      ) : null}
    </Pressable>
  );
}

/** a long deck note shows this much (the website's 120px) until «Show all» */
const NOTE_SHORT_H = 120;

/** `a` with `w` (0..1) of `b` on top: a solid colour (only for #rrggbb; anything else stays `a`) */
function mixHex(a: string, b: string, w: number): string {
  const rgb = (h: string) =>
    /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null;
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return a;
  return `#${x
    .map((v, i) =>
      Math.round(v * (1 - w) + y[i]! * w)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
