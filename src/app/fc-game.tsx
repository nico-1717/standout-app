import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { CardAudio } from '@/features/flashcards/CardAudio';
import { CardImage } from '@/features/flashcards/CardImage';
import { TypedAnswer, TypedVerdict } from '@/features/flashcards/game/TypedAnswer';
import { typableAnswer, typedCheck, type TypedResult } from '@/features/flashcards/typed';
import { DocView } from '@/features/flashcards/DocView';
import type { Grade, PlayRow } from '@/features/flashcards/game';
import {
  NEW_STATE,
  blockBestStreak,
  checkpointCount,
  checkpointDue,
  checkpointsDone,
  countsForFastest,
  finalStretch,
  levelToast,
  passedMilestone,
  readJuice,
  stepKey,
  stepOf,
  summarizeBlock,
  writeJuice,
  type BlockSummary,
  type Due,
  type JuiceState,
} from '@/features/flashcards/gameJuice';
import {
  kitForGame,
  type ExampleView,
  type PlayView,
  type VoiceSpec,
} from '@/features/flashcards/gameKit';
import { playSound, releaseSounds, type SoundName } from '@/features/flashcards/gameSounds';
import { askLater, DeckProjectAsk, notNow } from '@/features/flashcards/DeckProjectAsk';
import type { NamedDeck } from '@/features/flashcards/focusTime';
import { BossSheet, type BossControl } from '@/features/flashcards/juice/BossSheet';
import { bossCards, type BossCard } from '@/features/flashcards/juice/bossCards';
import { CheckpointSheet, type RecordLine } from '@/features/flashcards/juice/CheckpointSheet';
import { ErrorsSheet } from '@/features/flashcards/juice/ErrorsSheet';
import { GameSettingsSheet } from '@/features/flashcards/juice/GameSettingsSheet';
import { ToastHost, useToasts } from '@/features/flashcards/juice/GameToasts';
import { ROAD_ACCENT, RoadTrack } from '@/features/flashcards/juice/RoadTrack';
import { StreakPill } from '@/features/flashcards/juice/StreakPill';
import { useGameConfetti } from '@/features/flashcards/juice/useGameConfetti';
import type { VoiceAction } from '@/features/flashcards/voice/brain';
import { commandExample, VoiceIntroSheet } from '@/features/flashcards/voice/VoiceIntroSheet';
import { VoiceLayer } from '@/features/flashcards/voice/VoiceLayer';
import type { Phase } from '@/features/flashcards/voice/commands';
import { answerVariants } from '@/features/flashcards/voice/commands';
import { resolveVoiceLang } from '@/features/flashcards/voice/dicts';
import {
  DEFAULT_READING,
  answerSegments,
  parseReading,
  plainSpeech,
  questionSegments,
  type ReadableCard,
  type Segment,
} from '@/features/flashcards/voice/reading';
import {
  AnswerSlot,
  CardTitle,
  ChronoPill,
  CornerFab,
  ExampleLine,
  GameCard,
  GapBlank,
  GradeRow,
  HintBox,
  Icon,
  IconBtn,
  ICONS,
  LevelBadge,
  LevelChip,
  NavPill,
  RevealVeil,
  SectionTitle,
  WideButton,
} from '@/features/flashcards/game/GameUi';
import {
  FLY_MS,
  flyAway,
  rest,
  SwipeCard,
  SwipeOverlay,
  useSwipeState,
} from '@/features/flashcards/game/SwipeCard';
import { Confetti } from '@/features/habits/Confetti';
import { readAloud, stopReading, stopSpeaking, warmVoices } from '@/core/speech/speak';
import { NoteSlip } from '@/features/languages/VocabCardBody';
import { langFlag, langName } from '@/features/languages/langs';
import { gapParts, speakable } from '@/features/languages/gap';
import { Card, PrimaryButton, TextButton } from '@/ui/kit';
import { haptic } from '@/ui/motion';
import { SpeakButton } from '@/ui/SpeakButton';

interface Item {
  play: PlayRow;
  target: string;
  isChild: boolean;
  question: string | null;
  answer: string | null;
  questionLang?: string | null;
  answerLang?: string | null;
  questionImage: string | null;
  answerImage: string | null;
  questionAudio: string | null;
  answerAudio: string | null;
  meaning: string | null;
  examples: ExampleView[];
  word: string;
  completion?: boolean;
  questionVoice: VoiceSpec | null;
  answerVoice: VoiceSpec | null;
  exampleVoice: string | null;
  notes?: string | null;
}

/** Un checkpoint che aspetta di essere letto: il tratto, il riassunto, i record e dove si va dopo. */
interface CkState {
  due: Due;
  count: number;
  summary: BlockSummary;
  bestStreak: number;
  records: RecordLine[];
  /** la posizione a cui si va quando si chiude */
  next: number;
  phase: 'sheet' | 'boss';
  cards: BossCard[];
}

/** Il colore e il nome del voto che una riga ha adesso. */
function stateOf(a: string | null): 'open' | 'correct' | 'wrong' | 'seen' {
  if (a === 'Correct') return 'correct';
  if (a === 'Wrong') return 'wrong';
  if (a === 'Titolo' || a === 'Visione') return 'seen';
  return 'open';
}

/**
 * Si gioca (fc_game.php), versione semplice: un concetto alla volta. Si vede la domanda del concetto principale, si
 * scopre la risposta e si dà il voto (sbagliata, giusta, imparata); poi le sottocarte una per una. Dalle righe già
 * votate si può cambiare il verdetto. Le animazioni, la voce e l'IA arrivano dopo.
 * Parametri: `game` e `position` (da dove si parte; una posizione dietro la prima ancora aperta rimanda a quella).
 */
/**
 * La lettura automatica fuori dalla partita a voce («Automatica» nelle impostazioni): la domanda quando compare, la
 * risposta quando la si scopre.
 */
function AutoReader({ on, id, parts }: { on: boolean; id: string; parts: Segment[] }) {
  const latest = useRef(parts);
  useEffect(() => {
    latest.current = parts;
  });
  useEffect(() => {
    if (on) readAloud(latest.current);
  }, [on, id]);
  useEffect(() => () => stopReading(), []);
  return null;
}

export default function GameScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, localPrefs } = useApp();
  const params = useLocalSearchParams<{ game?: string; position?: string; nc?: string }>();
  const game = params.game ?? '';

  // lo studio o il corso di lingua di questa partita
  const kit = useMemo(
    () => (services && game ? kitForGame(services, game) : null),
    [services, game],
  );
  const [voiceOn, setVoiceOn] = useState(false);
  // the other words of the course, for the microphone
  const voiceOthers = useMemo(() => {
    const course = voiceOn && kit?.vocab ? services?.languages?.courseOfGame(game) : null;
    return new Set(course ? services!.languages!.wordTexts(course).flatMap(answerVariants) : []);
  }, [voiceOn, kit, services, game]);
  const [pos, setPos] = useState<number | null>(() => {
    if (!kit || !game) return null;
    const want = Math.max(1, Number(params.position) || 1);
    return kit.games.openPosition(game, want);
  });
  // carte aggiunte al mazzo dopo l'avvio: alla ripresa si chiede se giocare anche quelle (nc=1 = già risposto)
  const [added, setAdded] = useState<string[]>(() =>
    kit && game && params.nc !== '1' ? kit.games.newCards(game) : [],
  );
  // the decks of this game without a project: it is asked now, because the time played counts there
  const [homeless, setHomeless] = useState<NamedDeck[]>(() =>
    services && game ? askLater(services.flashcards.withoutProject(game)) : [],
  );
  const [shown, setShown] = useState(false);
  /* a position with sub-cards shows them all, one under the other (the website's page per position): the card
     being answered is `focus` (the first open one when null); cards revealed before moving to another stay open */
  const [focus, setFocus] = useState<string | null>(null);
  const [alsoShown, setAlsoShown] = useState<Set<string>>(new Set());
  // «Type the answer»: what was typed for a card and how it went (the website's fc_scrivi.js)
  const [typed, setTyped] = useState<Map<string, TypedResult & { text: string }>>(new Map());
  const scrollRef = useRef<ScrollViewInstance>(null);
  const stackY = useRef(0);
  const cardBox = useRef(new Map<string, { y: number; h: number }>());
  // the card to bring into view when its place is known, and the position that already had its jump
  const jumpOnLayout = useRef<string | null>(null);
  const jumpedPos = useRef('');
  const [inView, setInView] = useState(0);
  const viewportH = useRef(0);
  /* The page is the same one for the whole game: a new position opens from its top, as on the website, not from where
     the last one had been scrolled (Nico, 26/12/2026: after a tall stack of sub-cards the next one opened half way
     down). A replay that starts further down goes there right after, when its cards are laid out. */
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [pos]);
  const [tapped, setTapped] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);
  const toasts = useToasts();
  const fx = useGameConfetti();
  const [ck, setCk] = useState<CkState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // meaning and examples before the answer: changed from the gear, they apply at once (and are saved on the profile)
  const [hints, setHints] = useState(() => kit?.hints ?? null);
  const [errorsRange, setErrorsRange] = useState<[number, number] | null>(null);
  // la partita a voce: accesa o no, il foglio che la spiega, i comandi del boss e a che punto è il suo giro
  const [introOpen, setIntroOpen] = useState(false);
  const bossControl = useRef<BossControl | null>(null);
  // the small game where the misses of the boss round open now are written (one per boss round)
  const bossGame = useRef<string | null>(null);
  const bossOpen = ck?.phase === 'boss';
  useEffect(() => {
    // a new boss round: its misses go into a new small game
    if (bossOpen) bossGame.current = null;
  }, [bossOpen, ck?.due.k]);
  // how the boss round ended (read at the end, as on the website)
  const [bossEnd, setBossEnd] = useState<{ got: number; n: number } | null>(null);
  const [bossAt, setBossAt] = useState<{
    phase: 'q' | 'a' | 'over';
    index: number;
    round: number;
    card?: BossCard;
  }>({ phase: 'q', index: 0, round: 0 });
  const onBossPhase = useCallback(
    (phase: 'q' | 'a' | 'over', index: number, round: number, card?: BossCard) =>
      setBossAt((b) =>
        b.phase === phase && b.index === index && b.round === round && b.card === card
          ? b
          : { phase, index, round, card },
      ),
    [],
  );
  const onBossControl = useCallback((c: BossControl | null) => {
    bossControl.current = c;
  }, []);
  // tutte le risposte della partita (per i dischi con gli errori): si rileggono a ogni voto, non a ogni disegno
  const allPlays = useMemo(
    () => (kit && game ? kit.games.allPlays(game) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, game, tick, pos],
  );
  const perPosition = useMemo(
    () => (kit && game ? kit.games.cardsPerPosition(game) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, game, added.length],
  );

  // dove finisce l'intestazione: l'elenco degli errori si apre lì sotto
  const [headerH, setHeaderH] = useState(0);
  // lo swipe e il volo della carta a ogni voto
  // two swipe states, swapped at every vote (see rest() in SwipeCard): the next card starts on a state at rest
  const swA = useSwipeState();
  const swB = useSwipeState();
  const [swSide, setSwSide] = useState<0 | 1>(0);
  const sw = swSide === 0 ? swA : swB;
  const busy = useRef(false);
  const win = useWindowDimensions();
  // le voci del telefono si caricano subito: la prima lettura non aspetta
  useEffect(() => warmVoices(), []);
  // the sounds hold the phone's audio while the game is open: given back when it closes
  useEffect(() => releaseSounds, []);
  // il tempo già giocato quando si apre (l'orologio poi sale da solo)
  const [playedBase] = useState(() => (kit && game ? kit.games.playedSeconds(game) : 0));

  if (!services || !game || !kit) return null;
  const { games } = kit;

  const finish = () => {
    games.conclude(game);
    router.replace({ pathname: '/fc-result', params: { game } });
  };

  const go = (want: number) => {
    const p = games.openPosition(game, want);
    if (p === null) {
      finish();
      return;
    }
    setPos(p);
    setShown(false);
    setFocus(null);
    setAlsoShown(new Set());
    setInView(0);
    cardBox.current.clear();
  };

  if (added.length > 0) {
    const answer = (yes: boolean) => {
      if (yes) games.acceptNewCards(game);
      else games.declineNewCards(game);
      setAdded([]);
    };
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, justifyContent: 'center', padding: 24 }}>
        <Text
          testID="fcg-nc-title"
          style={{ color: th.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}
        >
          {t(added.length === 1 ? 'fc.nc_h_1' : 'fc.nc_h_n', { n: added.length })}
        </Text>
        <Text style={{ color: th.text2, textAlign: 'center', marginVertical: 10 }}>
          {t('fc.nc_sub')}
        </Text>
        <Card style={{ padding: 12, gap: 6, marginBottom: 16 }}>
          {added.slice(0, 5).map((c) => (
            <Text key={c} style={{ color: th.text }} numberOfLines={1}>
              {kit.preview(c).slice(0, 70) || '—'}
            </Text>
          ))}
          {added.length > 5 ? <Text style={{ color: th.text2 }}>+{added.length - 5}</Text> : null}
        </Card>
        <PrimaryButton testID="fcg-nc-yes" label={t('fc.nc_si')} onPress={() => answer(true)} />
        <TextButton testID="fcg-nc-no" label={t('fc.nc_no')} onPress={() => answer(false)} />
      </View>
    );
  }

  // la partita non c'è o è già finita: si va al risultato
  if (pos === null) {
    if (!games.game(game)) return null;
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: th.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
          {t('fc.gm_partita_finita')}
        </Text>
        <PrimaryButton testID="fcg-to-result" label={t('fc.res_risultato')} onPress={finish} />
      </View>
    );
  }

  const items: Item[] = games.plays(game, pos).map((p) => {
    const isChild = !!p.child_uuid;
    const target = (isChild ? p.child_uuid : p.card_uuid) ?? '';
    const v = kit.view(game, pos, target, isChild);
    // a title is not asked: its word, not its example to complete
    if (p.user_answer === 'Titolo' && v.completion)
      Object.assign(v, { completion: false, question: v.word });
    return { play: p, target, isChild, ...v };
  });
  const isOpen = (i: Item) => stateOf(i.play.user_answer) === 'open';
  /* A REPLAY starts with the cards already right in the game it comes from marked right (ensurePosition): they
     are not answered here, so their verdict can't be changed, they are dimmed, and the gear can hide them.
     Answered here = with a date; carried = 'Correct' without one. */
  const isReplay = !!games.game(game)?.parent_uuid;
  const carried = (i: Item) => isReplay && i.play.user_answer === 'Correct' && !i.play.play_date;
  const shownItems = localPrefs.fcHideCarried ? items.filter((i) => !carried(i)) : items;
  const openItems = items.filter(isOpen);
  const current = openItems.find((i) => i.target === focus) ?? openItems[0] ?? null;
  const total = games.totalPositions(game);
  const closed = games.closedPositions(game);

  const streak = games.streak(game);
  const record = kit.records().combo ?? 0;

  const sound = (name: SoundName, run = 0) => {
    if (localPrefs.fcSounds) playSound(name, run);
  };

  /** Il checkpoint di un tratto appena finito: il riassunto, i record battuti, la festa. */
  const openCheckpoint = (due: Due, js: JuiceState, next: number) => {
    const plays = games.allPlays(game);
    const summary = summarizeBlock(plays, due.from, due.to);
    const records: RecordLine[] = [];
    if (countsForFastest(summary) && summary.perCard !== null) {
      const r = games.bumpRecord('veloce', summary.perCard, game, true);
      if (r.changed && !r.first) {
        records.push({ icon: '⏱️', text: t('fcv.ck_record_veloce', { s: summary.perCard }) });
      }
    }
    const mastered = games.mastered();
    if (mastered > 0) {
      const r = games.bumpRecord('padroneggiate', mastered, game);
      if (passedMilestone(r.before, mastered) !== null) {
        records.push({
          icon: '⭐',
          text: t(kit.vocab ? 'fcv.ck_padroneggiate' : 'fcv.ck_padroneggiate_carte', {
            n: mastered,
          }),
        });
      }
    }
    const combo = games.saveCombo(game);
    if (combo.changed) {
      records.push({ icon: '🔥', text: t('fcv.ck_record_serie', { n: combo.value }) });
    }
    const acc =
      summary.correct + summary.wrong ? summary.correct / (summary.correct + summary.wrong) : 0;
    writeJuice(services.db, game, { ...js, ckDone: due.k });
    setCk({
      due,
      count: checkpointCount(total, js.ckEvery, due.k),
      summary,
      bestStreak: blockBestStreak(plays, due.from, due.to),
      records,
      next,
      phase: 'sheet',
      cards: bossCards(kit, game, summary.missed),
    });
    sound('checkpoint');
    haptic.success();
    if (acc >= 0.8 || records.length) fx.fire(acc === 1 ? 150 : 90);
  };

  /** The boss round of this checkpoint, from its first card (not from where the last one ended: it was read again). */
  const openBoss = () => {
    if (!ck) return;
    // the voice stops with the tap, not when the new screen is drawn
    stopSpeaking();
    setBossEnd(null);
    setBossAt({ phase: 'q', index: 0, round: 0, card: ck.cards[0] });
    setCk({ ...ck, phase: 'boss' });
  };

  /** Si chiude la pausa (o il boss) e si prosegue dove si era. */
  const proceed = () => {
    if (!ck) return;
    stopSpeaking();
    const next = ck.next;
    setCk(null);
    fx.clear();
    go(next);
  };

  const grade = (it: Item, g: Grade) => {
    const every = localPrefs.fcCheckpoint;
    const stored = readJuice(services.db, game);
    let js = stored ?? NEW_STATE;
    if (!stored || js.ckEvery !== every) {
      js = { ...js, ckEvery: every, ckDone: checkpointsDone(games.frontier(game), every) };
    }
    const before = games.levelOfCard(it.target, it.isChild);
    const prev = streak.current;
    const r = games.grade(game, pos, it.target, it.isChild, g);
    const after = games.levelOfCard(it.target, it.isChild);
    const now = games.streak(game);

    if (g === 'wrong') {
      sound('wrong');
      haptic.warning();
      if (prev >= 3) {
        // la serie si è spezzata: si salva se è un record
        games.saveCombo(game);
        toasts.push({ kind: 'lost', icon: '💔', title: t('fcv.gj_persa', { n: prev }) });
      }
    } else {
      const n = now.current;
      if (stepOf(n) > stepOf(prev)) {
        sound('step');
        haptic.success();
        toasts.push({
          kind: 'step',
          icon: '🔥',
          title: t(stepKey(stepOf(n))),
          sub: t('fcv.gj_di_fila', { n }),
        });
      } else {
        sound('right', n);
        haptic.tap();
      }
      if (record >= 3 && n > record && !js.recordHit) {
        js = { ...js, recordHit: true };
        toasts.push({ kind: 'record', icon: '🏆', title: t('fcv.gj_record_combo', { n }) });
      }
    }

    const lt = levelToast(before, after);
    if (lt) {
      // like the website: «Level up! · word» and the level before → after
      const plain = String((kit.vocab ? it.word : it.question) ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const word = plain.length > 34 ? `${plain.slice(0, 32).trim()}…` : plain;
      toasts.push({
        kind: lt.up ? 'up' : 'down',
        icon: lt.up ? '⬆️' : '⬇️',
        title: word ? `${t(lt.key)} · ${word}` : t(lt.key),
        extra: (
          <>
            <LevelChip level={before} label={t(`fcv.liv_${before}`)} />
            <Text style={{ color: '#1C1C1E', fontWeight: '800', opacity: 0.7 }}>→</Text>
            <LevelChip level={after} label={t(`fcv.liv_${after}`)} />
          </>
        ),
      });
      if (lt.up) sound('level');
      if (lt.up && after === 'la_sai') fx.fire(60);
    }

    const front = games.frontier(game);
    const fs = finalStretch(total, front);
    if (fs.on && !js.finalShown) {
      js = { ...js, finalShown: true };
      toasts.push({ kind: 'final', icon: '🏁', title: t('fcv.gj_finale', { n: fs.left }) });
    }

    // a card of the stack graded while another is being answered: that one keeps its answer open
    const wasCurrent = !current || it.target === current.target;
    if (wasCurrent) setShown(false);
    const done = r.ok && r.unanswered === 0;
    const due = done ? checkpointDue(front, total, every, js.ckDone) : null;
    if (due) {
      // la pausa passa davanti: si va avanti quando si chiude
      openCheckpoint(due, js, r.next);
      return;
    }
    writeJuice(services.db, game, js);
    if (!done && !wasCurrent) {
      const rest = new Set(alsoShown);
      rest.delete(it.target);
      setAlsoShown(rest);
    } else if (!done) {
      /* more cards to answer here: like the website, the next one still to answer BELOW comes into view (none
         below: one skipped higher up, the page stays still and the user finds it) */
      const at = items.indexOf(it);
      const below = items.slice(at + 1).find((x) => x !== it && isOpen(x));
      const next = below ?? items.find((x) => x !== it && isOpen(x)) ?? null;
      const rest = new Set(alsoShown);
      rest.delete(it.target);
      if (next && rest.has(next.target)) {
        rest.delete(next.target);
        setShown(true);
      }
      setAlsoShown(rest);
      setFocus(next?.target ?? null);
      // a jump, not a smooth scroll (as on the website: a tap during a scroll only stops the scroll)
      if (below) setTimeout(() => jumpTo(below.target), 60);
    }
    if (done) go(r.next);
    else refresh();
  };

  /** Un voto con la sua animazione (gradeFeedback del sito): la carta vola via, poi arriva quella dopo. */
  const vote = (it: Item, g: Grade, flown = false) => {
    if (busy.current) return;
    busy.current = true;
    if (!flown) flyAway(sw, g, win.width, win.height);
    const used = sw;
    const done = () => {
      busy.current = false;
      setSwSide((x) => (x === 0 ? 1 : 0));
      grade(it, g);
      // the flown state goes back to rest once the next card is drawn on the other one
      if (FLY_MS) setTimeout(() => rest(used), 120);
      else rest(used);
    };
    if (FLY_MS) setTimeout(done, FLY_MS);
    else done();
  };

  /** The question. A completion (a word with no translation) is its example, with the blank that fills with the answer. */
  const questionText = (it: PlayView, open: boolean, testID?: string) => {
    const e = it.completion ? it.examples[0] : undefined;
    if (!e)
      return (
        <DocView
          testID={testID}
          raw={it.question}
          size={kit.vocab ? 28 : 19}
          weight={kit.vocab ? '700' : undefined}
        />
      );
    return (
      <Text
        testID={testID}
        style={{ color: th.text, fontSize: 22, lineHeight: 32, fontWeight: '700' }}
      >
        {gapParts(e.text, it.word, e.gap).map((part, k) =>
          !part.hidden ? (
            part.text
          ) : open ? (
            <Text key={k} style={{ color: th.purple, fontWeight: '800' }}>
              {part.text}
            </Text>
          ) : (
            <GapBlank key={k} word={part.text} size={22} />
          ),
        )}
      </Text>
    );
  };
  /** What the speaker button of the question says: never the hidden word before the answer. */
  const questionSpeech = (it: PlayView, open: boolean): string => {
    const e = it.completion ? it.examples[0] : undefined;
    if (!e) return it.question ?? '';
    return open ? speakable(e.text, it.word) : plainSpeech(it.question);
  };

  /** Significato ed esempi (.fcv-hints): sempre («aperto»), a un tocco, o solo dopo la risposta; vista la risposta, tutti. */
  /**
   * The hints (meaning, examples). `next`: the card waiting behind the one being answered, drawn as it will be when
   * it comes (answer still hidden, nothing tapped yet), with its own testIDs.
   */
  const hintBlock = (it: Item, next = false, own?: { open: boolean; tag: string }) => {
    // `own`: a card of the stack waiting under the one being answered (its own answer, its own testIDs)
    const open = own ? own.open : next ? false : shown;
    const tid = (x: string) =>
      own ? `${x}-${own.tag}` : next ? x.replace('fcg-', 'fcg-next-') : x;
    const blocks: ReactNode[] = [];
    const isOpen = (key: 'meaning' | 'examples') => {
      const mode = (hints ?? kit.hints)[key];
      return (
        open || mode === 'aperto' || (!next && tapped.has(`${it.play.uuid}:${key}`))
          ? 'open'
          : mode === 'tocco'
            ? 'tap'
            : 'hidden'
      ) as 'open' | 'tap' | 'hidden';
    };
    const opener = (key: string) => () => setTapped(new Set([...tapped, `${it.play.uuid}:${key}`]));
    if (it.meaning && isOpen('meaning') !== 'hidden') {
      blocks.push(
        <HintBox
          key="m"
          testID={tid('fcg-hint-meaning')}
          label={t('fcv.indizio_significato')}
          open={isOpen('meaning') === 'open'}
          onOpen={opener('meaning')}
        >
          <Text style={{ color: th.text2, fontSize: 16, lineHeight: 24, fontStyle: 'italic' }}>
            {it.meaning}
          </Text>
        </HintBox>,
      );
    }
    // the first example of a completion is the question itself
    const examples = it.examples.map((e, n) => ({ e, n })).slice(it.completion ? 1 : 0);
    if (examples.length && isOpen('examples') !== 'hidden') {
      blocks.push(
        <HintBox
          key="e"
          testID={tid('fcg-hint-examples')}
          label={t('fcv.indizio_esempio')}
          open={isOpen('examples') === 'open'}
          onOpen={opener('examples')}
        >
          <View style={{ gap: 9, marginTop: 2 }}>
            {examples.map(({ e, n }) => (
              <ExampleLine key={n}>
                <Text
                  testID={tid(`fcg-example-${n}`)}
                  style={{ flex: 1, color: th.text, fontSize: 16, lineHeight: 24 }}
                >
                  {gapParts(e.text, it.word, e.gap).map((part, k) =>
                    !part.hidden ? (
                      part.text
                    ) : open ? (
                      <Text key={k} style={{ color: th.purple, fontWeight: '800' }}>
                        {part.text}
                      </Text>
                    ) : (
                      <GapBlank key={k} word={part.text} />
                    ),
                  )}
                </Text>
                {/* l'ascolto compare solo con la risposta: prima la voce direbbe proprio la parola da indovinare */}
                {open && it.exampleVoice ? (
                  <SpeakButton
                    testID={tid(`fcg-speak-example-${n}`)}
                    text={speakable(e.text, it.word)}
                    lang={it.exampleVoice}
                    once
                    look="round"
                    accent={th.purple}
                  />
                ) : null}
              </ExampleLine>
            ))}
          </View>
        </HintBox>,
      );
    }
    return blocks.length ? <View style={{ gap: 10, marginTop: 16 }}>{blocks}</View> : null;
  };

  // ---- la partita a voce: in che fase si è, cosa leggere, cosa si può dire, cosa fa ogni comando ----
  const voiceLang = resolveVoiceLang(localPrefs.fcVoiceLang, i18n.language);
  const reading = parseReading(kit.vocab ? localPrefs.fcVoiceRead : DEFAULT_READING);
  const say = (intent: string) => commandExample(voiceLang, intent);
  // the card of the boss on screen (in a round «again», one of the missed ones)
  const bossCard = ck?.phase === 'boss' ? bossAt.card : undefined;
  const segment = (text: string | null | undefined, lang: string | null): Segment[] => {
    const plain = plainSpeech(text);
    return plain && lang ? [{ text: plain, lang, once: true }] : [];
  };
  let voicePhase: Phase = 'idle';
  let voiceKey = 'idle';
  let voiceScript: Segment[] = [];
  let voiceHint: string | null = null;
  // where the microphone listens: on a word card, the language of the answer (as on the website)
  let voiceListen = voiceLang;
  let voiceExpected: string[] = [];
  // the sentences the answer is said in (the card's examples, the answer in place): told to the microphone too
  let voiceContext: string[] = [];
  // the answer of the card (or of the boss's card) on screen
  const voiceAnswer = plainSpeech(ck ? bossCard?.reveal : current?.answer);
  const sayRightWrong = () =>
    t('fc.vg_di_corretta_sbagliata', { corretta: say('corretto'), sbagliata: say('errato') });
  if (ck?.phase === 'sheet') {
    voicePhase = 'ck';
    voiceKey = `ck:${ck.due.k}`;
    const n = ck.summary.missed.length;
    const prec = Math.round(
      (ck.summary.correct / Math.max(1, ck.summary.correct + ck.summary.wrong)) * 100,
    );
    voiceScript = segment(
      t(n ? 'fc.vg_ck_errori' : 'fc.vg_ck_perfetto', { k: ck.due.k, prec, n }),
      voiceLang,
    );
    voiceHint = ck.cards.length
      ? t('fc.vg_di_continua_boss', { continua: say('continua'), boss: say('boss') })
      : t('fc.vg_di_continua', { continua: say('continua') });
  } else if (ck) {
    // il boss: una carta alla volta; a giro finito basta dire «continua»
    if (bossAt.phase === 'over' || !bossCard) {
      voicePhase = 'ck';
      voiceKey = `boss:over:${bossAt.round}`;
      const missedSome = !!bossEnd && bossEnd.got < bossEnd.n;
      voiceHint = missedSome
        ? t('fc.vg_di_continua_boss', { continua: say('continua'), boss: say('boss') })
        : t('fc.vg_di_continua', { continua: say('continua') });
      // «Boss defeated! Say continue.» / «3 out of 5. Say boss to try the missed ones again, or continue.»
      if (bossEnd)
        voiceScript = segment(
          missedSome
            ? t('fc.vg_boss_parziale_ancora', { g: bossEnd.got, n: bossEnd.n })
            : t('fc.vg_boss_vinto'),
          voiceLang,
        );
    } else if (bossAt.phase === 'q') {
      voicePhase = 'boss-q';
      voiceKey = `boss:${bossAt.round}:${bossAt.index}:q`;
      voiceScript = segment(
        bossCard.promptSpoken ?? bossCard.prompt,
        bossCard.promptLang ?? (kit.vocab ? null : voiceLang),
      );
      voiceHint = t('fc.vg_di_risposta', { risposta: say('risposta') });
      if (kit.vocab && bossCard.revealLang) voiceListen = bossCard.revealLang;
      // as on the website: the right word said in front of the boss shows it and counts it as taken
      if (kit.vocab) voiceExpected = answerVariants(bossCard.reveal);
      if (kit.vocab && bossCard.example) voiceContext = [plainSpeech(bossCard.example) ?? ''];
    } else {
      voicePhase = 'boss-a';
      voiceKey = `boss:${bossAt.round}:${bossAt.index}:a`;
      voiceScript = segment(bossCard.reveal, bossCard.revealLang ?? (kit.vocab ? null : voiceLang));
      voiceHint = sayRightWrong();
      // the same language as the question: the microphone is not switched while the answer is read
      if (kit.vocab && bossCard.revealLang) voiceListen = bossCard.revealLang;
    }
  } else if (current) {
    voicePhase = shown ? 'answer' : 'question';
    voiceKey = `${current.play.uuid}:${shown ? 'a' : 'q'}`;
    // un mazzo di studio non ha una lingua per carta: si legge nella lingua dei comandi
    const fallback: VoiceSpec = { lang: voiceLang, once: true };
    const readable: ReadableCard = kit.vocab
      ? current
      : {
          ...current,
          questionVoice: current.questionVoice ?? fallback,
          answerVoice: current.answerVoice ?? fallback,
        };
    voiceScript = shown ? answerSegments(readable, reading) : questionSegments(readable, reading);
    if (kit.vocab) {
      // a word card listens in the answer's language from the question to the vote (as on the website): the
      // microphone is not switched while the card is read
      if (current.answerVoice?.lang) voiceListen = current.answerVoice.lang;
      if (!shown) {
        voiceExpected = answerVariants(current.answer ?? '');
        voiceContext = current.examples.map((e) => plainSpeech(e.text) ?? '');
      }
    }
    voiceHint = shown ? sayRightWrong() : t('fc.vg_di_risposta', { risposta: say('risposta') });
  }

  const onVoice = (a: VoiceAction) => {
    if (ck) {
      if (ck.phase === 'sheet') {
        if (a.kind === 'continue') proceed();
        else if (a.kind === 'boss' && ck.cards.length) openBoss();
      } else if (a.kind === 'reveal') bossControl.current?.reveal();
      else if (a.kind === 'grade') {
        // never a vote on a card whose answer is still hidden
        if (bossAt.phase === 'a') bossControl.current?.answer(a.correct);
      }
      // at the end, with some missed: «boss» plays them again
      else if (a.kind === 'boss') bossControl.current?.again();
      else if (a.kind === 'continue') proceed();
      return;
    }
    if (!current) return;
    if (a.kind === 'reveal') setShown(true);
    else if (a.kind === 'grade' && shown) vote(current, a.correct ? 'correct' : 'wrong');
  };

  const label = (it: Item) => t(it.isChild ? 'fc.gm_sottoconcetto' : 'fc.gm_concetto_principale');

  const front = games.frontier(game);
  const wrongRows = allPlays.filter((p) => p.user_answer === 'Wrong');
  const everyNow = localPrefs.fcCheckpoint;
  const errorRows =
    errorsRange === null
      ? []
      : wrongRows
          .filter((p) => p.position >= errorsRange[0] && p.position <= errorsRange[1])
          .map((p) => {
            const isChild = !!p.child_uuid;
            const target = (isChild ? p.child_uuid : p.card_uuid) ?? '';
            return {
              key: p.uuid,
              position: p.position,
              label: kit.label(game, p.position, target, isChild),
              isChild,
            };
          });

  // the boss round of the stretch whose errors are open: the words missed there, to play again
  const errorsBoss =
    errorsRange === null ? null : summarizeBlock(allPlays, errorsRange[0], errorsRange[1]);
  const replayBoss = () => {
    if (!errorsRange || !errorsBoss?.missed.length) return;
    const [from, to] = errorsRange;
    const k = Math.max(1, Math.ceil(to / Math.max(1, everyNow)));
    setErrorsRange(null);
    sound('tap');
    const cards = bossCards(kit, game, errorsBoss.missed);
    setBossEnd(null);
    setBossAt({ phase: 'q', index: 0, round: 0, card: cards[0] });
    setCk({
      due: { k, from, to, end: false },
      count: checkpointCount(total, everyNow, k),
      summary: errorsBoss,
      bestStreak: blockBestStreak(allPlays, from, to),
      records: [],
      next: pos,
      phase: 'boss',
      cards,
    });
  };

  const accent = games.accentAt(game, pos) ?? ROAD_ACCENT;
  const ui = i18n.language === 'it' ? 'it' : 'en';
  const sideTag = (it: Item, side: 'q' | 'a') => {
    const code = side === 'q' ? it.questionLang : it.answerLang;
    return kit.vocab && code
      ? { flag: langFlag(code), label: langName(code, ui, false) }
      : { flag: null, label: t(side === 'q' ? 'fc.ifc_domanda' : 'fc.ifc_risposta') };
  };
  // a word is a title, its forms under it too (Nico: a sub-word looked like plain text)
  const big = (_it: Item) => kit.vocab;
  // a word's picture lives in the website's vocab_images (a study card's in flashcard_images)
  const imgFolder = kit.vocab ? 'vocab' : 'card';
  const openEdit = (it: Item) => {
    games.saveCombo(game);
    if (kit.vocab) router.push({ pathname: '/lang-word', params: { id: it.target } });
    else
      router.push({
        pathname: '/fc-card',
        params: it.isChild ? { sub: it.target } : { id: it.target },
      });
  };
  /** A card still to answer. `active`: the one being answered (it can be swiped, the voice reads it, its testIDs are
   * the plain ones); the others of the stack wait under it with their own reveal (tapping it moves the focus there). */
  const liveCard = (it: Item, active: boolean): ReactNode => {
    const open = active ? shown : alsoShown.has(it.target);
    const tid = (x: string) => (active ? x : `${x}-${it.play.uuid}`);
    // «Type the answer»: only short text answers (no picture); the others keep the veil
    const typable = localPrefs.fcTyping && !it.answerImage ? typableAnswer(it.answer) : null;
    const typedHere = typed.get(it.target);
    return (
      <GameCard
        gold={kit.isFavorite(it.target)}
        top={active && streak.current >= 2 ? <StreakPill n={streak.current} /> : null}
      >
        <CornerFab
          testID={tid('fcg-favorite')}
          label={t('fc.gm_preferiti')}
          side="left"
          gold={kit.isFavorite(it.target)}
          onPress={() => {
            kit.setFavorite(it.target, it.isChild, !kit.isFavorite(it.target));
            haptic.tap();
            refresh();
          }}
        >
          <Icon
            d={ICONS.star}
            size={16}
            color={kit.isFavorite(it.target) ? '#fff' : th.text2}
            fill={kit.isFavorite(it.target)}
            width={2}
          />
        </CornerFab>
        <CornerFab
          testID={tid('fcg-edit')}
          label={t('comune.modifica')}
          side="right"
          onPress={() => openEdit(it)}
        >
          <Icon d={ICONS.pencil} size={16} color={th.text2} />
        </CornerFab>
        <LevelBadge
          level={games.levelOfCard(it.target, it.isChild)}
          label={t(`fcv.liv_${games.levelOfCard(it.target, it.isChild)}`)}
        />
        {/* la riga della stella, del livello e della matita; sotto, se serve, «Sottoconcetto» */}
        <View style={{ height: 38 }} />
        {items.length > 1 ? <CardTitle label={label(it)} child={it.isChild} /> : null}

        {/* la domanda (.q-section) */}
        <SectionTitle {...sideTag(it, 'q')} />
        <CardImage
          testID={tid('fcg-question-image')}
          name={it.questionImage}
          folder={imgFolder}
          zoom
        />
        <CardAudio testID={tid('fcg-question-audio')} name={it.questionAudio} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {questionText(it, open, tid('fcg-question'))}
          </View>
          {it.questionVoice && localPrefs.fcReadMode !== 'no' ? (
            <SpeakButton
              testID={tid('fcg-speak-question')}
              text={questionSpeech(it, open)}
              lang={it.questionVoice.lang}
              once={it.questionVoice.once}
              look="square"
              accent={accent}
            />
          ) : null}
        </View>

        {/* il posto della risposta (.fcv-slot): velato finché non lo si tocca */}
        <View style={{ marginTop: 16 }}>
          {open && typedHere ? (
            <TypedVerdict testID={tid('fcg-typed-verdict')} typed={typedHere.text} r={typedHere} />
          ) : null}
          {!open && typable ? (
            <TypedAnswer
              testID={tid('fcg-typed')}
              onCheck={(text) => {
                if (text) {
                  const r = typedCheck(text, typable);
                  setTyped(new Map(typed).set(it.target, { ...r, text }));
                  if (r.result === 'wrong') haptic.warning();
                  else haptic.tap();
                } else haptic.tap();
                reveal(it);
              }}
            />
          ) : open ? (
            <AnswerSlot
              testID={tid('fcg-answer-slot')}
              label={<SectionTitle {...sideTag(it, 'a')} tight />}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <DocView
                    testID={tid('fcg-answer')}
                    raw={it.answer}
                    size={big(it) ? 30 : 17}
                    weight={big(it) ? '800' : undefined}
                  />
                </View>
                {it.answerVoice && localPrefs.fcReadMode !== 'no' ? (
                  <SpeakButton
                    testID={tid('fcg-speak-answer')}
                    text={it.answer ?? ''}
                    lang={it.answerVoice.lang}
                    once={it.answerVoice.once}
                    look="square"
                    accent={accent}
                  />
                ) : null}
              </View>
              <CardImage
                testID={tid('fcg-answer-image')}
                name={it.answerImage}
                folder={imgFolder}
                zoom
              />
              <CardAudio testID={tid('fcg-answer-audio')} name={it.answerAudio} />
              <NoteSlip notes={it.notes} testID={tid('fcg-notes')} style={{ marginTop: 12 }} />
            </AnswerSlot>
          ) : (
            <RevealVeil
              testID={tid('fcg-reveal')}
              label={<SectionTitle {...sideTag(it, 'a')} tight />}
              text={t('fc.gm_tocca_rivela')}
              a11y={t('fc.gm_mostra_risposta')}
              onPress={() => {
                haptic.tap();
                reveal(it);
              }}
            />
          )}
        </View>

        {kit.vocab ? hintBlock(it, false, active ? undefined : { open, tag: it.play.uuid }) : null}

        {open ? (
          <GradeRow
            wrongLabel={t('fc.vg_sbagliato')}
            rightLabel={t('fc.res_corretto')}
            learntLabel={t('fc.gm_imparato')}
            learnt={false}
            onWrong={() => pick(it, 'wrong')}
            onRight={() => pick(it, 'correct')}
            onLearnt={() => pick(it, 'learnt')}
            suggest={typedHere ? (typedHere.result === 'wrong' ? 'wrong' : 'right') : undefined}
          />
        ) : null}
      </GameCard>
    );
  };

  /* When a position opens and the first card to answer is not the first one of the page (a replay: the cards right
     in the previous game come first), the page goes to it by itself, like the website's fc_padre_saltato. */
  /* eslint-disable react-hooks/refs -- set once per position, read in the cards' onLayout: no render depends on it */
  if (jumpedPos.current !== `${game}:${pos}` && current) {
    jumpedPos.current = `${game}:${pos}`;
    jumpOnLayout.current =
      shownItems[0] && shownItems[0].target !== current.target ? current.target : null;
  }
  /* eslint-enable react-hooks/refs */

  /** Brings a card of the stack to the middle of the screen (its top, if it is taller than the screen). */
  const jumpTo = (target: string) => {
    const box = cardBox.current.get(target);
    if (!box) return;
    const y = stackY.current + box.y - Math.max(12, (viewportH.current - box.h) / 2);
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: false });
  };
  /** Which card still to answer is in the middle of the screen (the long dot of the bar). */
  const onStackScroll = (top: number) => {
    const mid = top + viewportH.current / 2 - stackY.current;
    let best = 0;
    let dist = Infinity;
    shownItems.forEach((it, i) => {
      const b = cardBox.current.get(it.target);
      if (!b) return;
      const d =
        mid >= b.y && mid <= b.y + b.h
          ? 0
          : Math.min(Math.abs(b.y - mid), Math.abs(b.y + b.h - mid));
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    if (best !== inView) setInView(best);
  };

  const reveal = (it: Item) => {
    if (current && it.target !== current.target) {
      if (shown) setAlsoShown(new Set([...alsoShown, current.target]));
      setFocus(it.target);
    }
    setShown(true);
  };
  /** A vote from a card's buttons: the card being answered flies away; another one of the stack is just graded. */
  const pick = (it: Item, g: Grade) => {
    if (!current || it.target === current.target) vote(it, g);
    else grade(it, g);
  };

  const allAnswered = items.length > 0 && !current;
  const before = games.previousPosition(game, pos - 1);

  /** La carta che arriva dopo (l'anteprima dietro lo swipe): la prossima da fare qui, o la prima della posizione dopo. */
  const nextPreview = (): ReactNode => {
    const i = current ? items.indexOf(current) : -1;
    const here = items.slice(i + 1).find((it) => stateOf(it.play.user_answer) === 'open');
    let v: Item | null = here ?? null;
    const after = v ? null : games.nextPosition(game, pos + 1);
    if (after !== null) {
      const n = games.peekFirst(game, after);
      if (n) v = { ...kit.view(game, after, n.target, n.isChild), ...n } as Item;
    }
    if (!v) return null;
    // exactly the card that will come: as tall as its own content (not as the open card in front), with the
    // question and the veiled answer, so nothing empty shows under it
    const fav = kit.isFavorite(v.target);
    const lvl = games.levelOfCard(v.target, v.isChild);
    return (
      <GameCard gold={fav}>
        {/* the same top row as when it comes: star, level, pencil (only drawn: the card in front takes the taps) */}
        <CornerFab
          testID="fcg-next-favorite"
          label={t('fc.gm_preferiti')}
          side="left"
          gold={fav}
          onPress={() => undefined}
        >
          <Icon d={ICONS.star} size={16} color={fav ? '#fff' : th.text2} fill={fav} width={2} />
        </CornerFab>
        <CornerFab
          testID="fcg-next-edit"
          label={t('comune.modifica')}
          side="right"
          onPress={() => undefined}
        >
          <Icon d={ICONS.pencil} size={16} color={th.text2} />
        </CornerFab>
        <LevelBadge level={lvl} label={t(`fcv.liv_${lvl}`)} />
        <View style={{ height: 38 }} />
        {items.length > 1 || v.isChild ? <CardTitle label={label(v)} child={v.isChild} /> : null}
        <SectionTitle {...sideTag(v, 'q')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>{questionText(v, false)}</View>
          {v.questionVoice && localPrefs.fcReadMode !== 'no' ? (
            <SpeakButton
              text={questionSpeech(v, false)}
              lang={v.questionVoice.lang}
              once={v.questionVoice.once}
              look="square"
              accent={accent}
            />
          ) : null}
        </View>
        <View style={{ marginTop: 16 }}>
          <RevealVeil
            testID="fcg-next-reveal"
            label={<SectionTitle {...sideTag(v, 'a')} tight />}
            text={t('fc.gm_tocca_rivela')}
            a11y={t('fc.gm_mostra_risposta')}
            onPress={() => undefined}
          />
        </View>
        {kit.vocab ? hintBlock(v, true) : null}
      </GameCard>
    );
  };

  /** A card of an already played position: like the open one, with the answer shown and its verdict on top of the buttons. */
  const answeredCard = (it: Item): ReactNode => {
    const st = stateOf(it.play.user_answer);
    const fromBefore = carried(it);
    const voted = !fromBefore && (st === 'correct' || st === 'wrong');
    const titleOnly = it.play.user_answer === 'Titolo';
    // the level it took with this answer and, if it moved, where it came from (Nico, 26/12/2026)
    const moved = voted ? games.answerLevels(game, it.target, it.isChild) : null;
    const level = moved?.after ?? games.levelOfCard(it.target, it.isChild);
    const card = (
      <GameCard key={it.play.uuid} gold={kit.isFavorite(it.target)}>
        {/* as on the open card (and on the website): the star and the pencil also on a card already answered */}
        <CornerFab
          testID={`fcg-prev-favorite-${it.play.uuid}`}
          label={t('fc.gm_preferiti')}
          side="left"
          gold={kit.isFavorite(it.target)}
          onPress={() => {
            kit.setFavorite(it.target, it.isChild, !kit.isFavorite(it.target));
            haptic.tap();
            refresh();
          }}
        >
          <Icon
            d={ICONS.star}
            size={16}
            color={kit.isFavorite(it.target) ? '#fff' : th.text2}
            fill={kit.isFavorite(it.target)}
            width={2}
          />
        </CornerFab>
        <CornerFab
          testID={`fcg-prev-edit-${it.play.uuid}`}
          label={t('comune.modifica')}
          side="right"
          onPress={() => openEdit(it)}
        >
          <Icon d={ICONS.pencil} size={16} color={th.text2} />
        </CornerFab>
        {titleOnly ? null : (
          <LevelBadge
            testID={`fcg-prev-level-${it.play.uuid}`}
            level={level}
            label={t(`fcv.liv_${level}`)}
          />
        )}
        <View style={{ height: 38 }} />
        {items.length > 1 || it.isChild ? <CardTitle label={label(it)} child={it.isChild} /> : null}
        <SectionTitle {...sideTag(it, 'q')} />
        <CardImage name={it.questionImage} folder={imgFolder} zoom />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {questionText(it, true, `fcg-prev-question-${it.play.uuid}`)}
          </View>
          {it.questionVoice && localPrefs.fcReadMode !== 'no' ? (
            <SpeakButton
              text={questionSpeech(it, true)}
              lang={it.questionVoice.lang}
              once={it.questionVoice.once}
              look="square"
              accent={accent}
            />
          ) : null}
        </View>
        {titleOnly ? null : (
          <View style={{ marginTop: 16 }}>
            <AnswerSlot label={<SectionTitle {...sideTag(it, 'a')} tight />}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <DocView
                    testID={`fcg-prev-answer-${it.play.uuid}`}
                    raw={it.answer}
                    size={big(it) ? 30 : 17}
                    weight={big(it) ? '800' : undefined}
                  />
                </View>
                {it.answerVoice && localPrefs.fcReadMode !== 'no' ? (
                  <SpeakButton
                    text={it.answer ?? ''}
                    lang={it.answerVoice.lang}
                    once={it.answerVoice.once}
                    look="square"
                    accent={accent}
                  />
                ) : null}
              </View>
              <CardImage name={it.answerImage} folder={imgFolder} zoom />
              <CardAudio name={it.answerAudio} />
              <NoteSlip
                notes={it.notes}
                testID={`fcg-prev-notes-${it.play.uuid}`}
                style={{ marginTop: 12 }}
              />
            </AnswerSlot>
          </View>
        )}
        {/* meaning and examples too, all open: the answer is known */}
        {kit.vocab ? hintBlock(it, false, { open: true, tag: `prev-${it.play.uuid}` }) : null}
        {voted ? (
          <Pressable
            testID={`fcg-verdict-${it.play.uuid}`}
            accessibilityRole="button"
            accessibilityLabel={t('fc.gm_cambia_verdetto')}
            onPress={() => {
              games.changeVerdict(
                game,
                pos,
                it.target,
                it.isChild,
                st === 'correct' ? 'wrong' : 'correct',
              );
              refresh();
            }}
            style={{
              alignSelf: 'flex-start',
              marginTop: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 8,
              paddingHorizontal: 14,
              borderRadius: 11,
              backgroundColor: st === 'correct' ? th.greenSoft : th.redSoft,
            }}
          >
            <Text
              style={{
                color: st === 'correct' ? th.green : th.red,
                fontSize: 13.5,
                fontWeight: '800',
              }}
            >
              {st === 'correct' ? '✓' : '✕'}{' '}
              {t(st === 'correct' ? 'fc.lbl_corretto' : 'fc.lbl_errato')}
            </Text>
          </Pressable>
        ) : fromBefore ? (
          // right in the previous game: shown, not to change here
          <View
            testID={`fcg-carried-${it.play.uuid}`}
            style={{
              alignSelf: 'flex-start',
              marginTop: 14,
              paddingVertical: 8,
              paddingHorizontal: 14,
              borderRadius: 11,
              backgroundColor: th.greenSoft,
            }}
          >
            <Text style={{ color: th.green, fontSize: 13.5, fontWeight: '800' }}>
              ✓ {t('fc.gm_giusta_prima')}
            </Text>
          </View>
        ) : st === 'seen' ? (
          <Text style={{ color: th.text2, fontSize: 13, marginTop: 14 }}>
            {t('fc.gm_solo_vista')}
          </Text>
        ) : null}
        {moved && moved.before !== moved.after ? (
          <View
            testID={`fcg-prev-moved-${it.play.uuid}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}
          >
            <LevelChip level={moved.before} label={t(`fcv.liv_${moved.before}`)} />
            <Text style={{ color: th.text3, fontWeight: '800' }}>→</Text>
            <LevelChip level={moved.after} label={t(`fcv.liv_${moved.after}`)} />
          </View>
        ) : null}
      </GameCard>
    );
    // right in the previous game: a little dark, it is not part of this replay
    return fromBefore ? (
      <View key={it.play.uuid} testID={`fcg-dim-${it.play.uuid}`} style={{ opacity: 0.5 }}>
        {card}
      </View>
    ) : (
      card
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      {/* l'intestazione (.app-header): la strada, poi anello, contatore e i tasti tondi */}
      <View
        onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}
        style={{
          paddingTop: insets.top + 8,
          paddingBottom: 10,
          paddingHorizontal: 16,
          backgroundColor: th.headerGlass,
          borderBottomWidth: 0.5,
          borderBottomColor: th.hairline,
          zIndex: 10,
        }}
      >
        <RoadTrack
          model={{ tot: total, pos, front, done: games.tally(game).played, cp: perPosition }}
          every={everyNow}
          wrong={wrongRows.map((p) => p.position)}
          accent={accent}
          onErrors={(a, b) => setErrorsRange([a, b])}
          back={games.resumePosition(game) ?? 0}
          onBack={(p) => go(p)}
          title={
            <View
              testID="fcg-progress"
              accessible
              accessibilityLabel={t('fc.gm_posizione', { n: pos, tot: total })}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: th.text,
                  fontSize: 26,
                  fontWeight: '800',
                  letterSpacing: -0.5,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {pos}
                <Text style={{ color: th.text2, fontSize: 16, fontWeight: '600' }}> / {total}</Text>
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: th.text2,
                  fontSize: 11.5,
                  marginTop: 2,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {t('fc.gm_n_concetti', { conteggio: '' }).replace(/\s*$/, ' ')}
                <Text style={{ color: th.text, fontWeight: '700' }}>
                  {closed}/{total}
                </Text>
              </Text>
            </View>
          }
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ChronoPill base={playedBase} color={accent} label={t('fc.gm_durata')} />
              <IconBtn
                testID="fcg-gear"
                label={t('fcv.gs_titolo')}
                onPress={() => setSettingsOpen(true)}
              >
                <Icon d={ICONS.gear} color={th.text2} />
              </IconBtn>
              <IconBtn
                testID="fcg-voice"
                label={t('fc.vg_titolo')}
                on={voiceOn}
                accent={accent}
                onPress={() => setIntroOpen(true)}
              >
                <Icon d={ICONS.mic} color={voiceOn ? '#fff' : th.text2} />
              </IconBtn>
            </View>
          }
        />
      </View>

      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={32}
        onScroll={(e) => onStackScroll(e.nativeEvent.contentOffset.y)}
        onLayout={(e) => {
          viewportH.current = e.nativeEvent.layout.height;
        }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 30,
          paddingBottom: insets.bottom + 40,
        }}
      >
        {record >= 3 && streak.current > record ? (
          <Text
            testID="fcg-record"
            style={{ color: th.green, fontWeight: '700', textAlign: 'center', marginBottom: 14 }}
          >
            {t('fcv.gj_record_combo', { n: streak.current })}
          </Text>
        ) : null}

        {/* the cards of the position, one under the other (the website's page): the father, then its sub-cards */}
        {!allAnswered ? (
          <View
            style={{ gap: 14 }}
            onLayout={(e) => {
              stackY.current = e.nativeEvent.layout.y;
            }}
          >
            {shownItems.map((it) => (
              <View
                key={it.play.uuid}
                onLayout={(e) => {
                  const { y, height } = e.nativeEvent.layout;
                  cardBox.current.set(it.target, { y, h: height });
                  // a position opening with cards above the first one to answer: it comes into view by itself
                  if (jumpOnLayout.current === it.target) {
                    jumpOnLayout.current = null;
                    setTimeout(() => jumpTo(it.target), 30);
                  }
                }}
              >
                {!isOpen(it) ? (
                  answeredCard(it)
                ) : current && it.target === current.target ? (
                  <SwipeCard
                    key={swSide}
                    s={sw}
                    enabled={shown}
                    onCross={() => haptic.tap()}
                    onCommit={(good) => vote(current, good ? 'correct' : 'wrong', true)}
                    behind={shown && openItems.length < 2 ? nextPreview() : null}
                  >
                    {liveCard(it, true)}
                  </SwipeCard>
                ) : (
                  liveCard(it, false)
                )}
              </View>
            ))}
          </View>
        ) : null}

        {/* a position already played: every card as it was (question, answer), each with its verdict that can be changed */}
        {allAnswered ? (
          <View style={{ gap: 14 }}>{items.map((it) => answeredCard(it))}</View>
        ) : null}

        {/* «‹ Indietro» e, a posizione finita, «Avanti ›» (.nav-row) */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 10,
            marginTop: 22,
            marginBottom: 4,
          }}
        >
          {before !== null ? (
            <NavPill testID="fcg-back" label={t('comune.indietro')} onPress={() => go(before)} />
          ) : null}
          {allAnswered ? (
            <NavPill
              testID="fcg-next"
              label={t('fc.gm_avanti')}
              forward
              onPress={() => go(pos + 1)}
            />
          ) : null}
        </View>

        {/* «Concludi» (#end-game-section) con la conferma arancione (.card-warn) */}
        <View
          style={{
            marginTop: 26,
            paddingTop: 18,
            borderTopWidth: 0.5,
            borderTopColor: th.hairline,
          }}
        >
          {confirming ? (
            <View
              style={{ backgroundColor: th.orangeSoft, borderRadius: 18, padding: 16, gap: 10 }}
            >
              <Text style={{ color: th.orange, fontSize: 14.5, fontWeight: '700' }}>
                {t('fc.gm_conferma_concludi')}
              </Text>
              <WideButton
                testID="fcg-conclude-yes"
                label={t('fc.gm_si_risultati')}
                tone="red"
                onPress={finish}
              />
              <NavPill
                testID="fcg-conclude-no"
                label={t('fc.gm_no_continua')}
                onPress={() => setConfirming(false)}
              />
            </View>
          ) : (
            <WideButton
              testID="fcg-conclude"
              label={t('fc.gm_concludi')}
              onPress={() => setConfirming(true)}
            />
          )}
          <Pressable
            testID="fcg-close"
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            onPress={() => {
              games.saveCombo(game);
              router.back();
            }}
            style={{ alignSelf: 'center', marginTop: 18, padding: 8 }}
          >
            <Text style={{ color: th.text3, fontSize: 14, fontWeight: '600' }}>
              {t('comune.chiudi')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* the bar of the cards still to answer here (.fcg-figli): the long dot is the card in view, a tap goes there */}
      {/* every card shown on the page (answered ones and those right in the previous game too, dimmed): in a replay
          with one sub-card left the bar is still there (Nico, 20/12/2026) */}
      {!allAnswered && shownItems.length >= 2 ? (
        <View
          testID="fcg-figli"
          accessibilityRole="tablist"
          style={{
            position: 'absolute',
            right: 6,
            top: '50%',
            transform: [{ translateY: -((shownItems.length * 20 + 14) / 2) }],
            paddingVertical: 7,
            paddingHorizontal: 3,
            borderRadius: 999,
            backgroundColor: th.surface + 'C7',
            boxShadow: '0 1px 6px rgba(0,0,0,.10)',
            zIndex: 30,
          }}
        >
          {shownItems.map((it, i) => {
            const on = i === Math.min(inView, shownItems.length - 1);
            const done = !isOpen(it);
            return (
              <Pressable
                key={it.play.uuid}
                testID={`fcg-figli-${i}`}
                accessibilityRole="button"
                accessibilityLabel={t('fc.gm_vai_alla_carta', { n: i + 1 })}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  jumpTo(it.target);
                  setInView(i);
                }}
                style={{ width: 22, height: 20, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 7,
                    height: on ? 16 : 7,
                    borderRadius: 99,
                    backgroundColor: on ? '#AF52DE' : th.text3 + 'B3',
                    opacity: done ? 0.35 : 1,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <SwipeOverlay s={swA} />
      <SwipeOverlay s={swB} />
      <AutoReader
        on={localPrefs.fcReadMode === 'auto' && !voiceOn && !ck && !homeless.length}
        id={voiceKey}
        parts={voiceScript}
      />
      <ToastHost toast={toasts.toast} top={insets.top + 56} />
      {/* con una pausa aperta i coriandoli li disegna il suo foglio, non questo strato */}
      {ck ? null : <Confetti bursts={fx.bursts} onDone={fx.done} />}

      {ck ? (
        <>
          <CheckpointSheet
            visible={ck.phase === 'sheet'}
            due={ck.due}
            count={ck.count}
            summary={ck.summary}
            bestStreak={ck.bestStreak}
            records={ck.records}
            labelOf={(target, isChild, position) => kit.label(game, position, target, isChild)}
            bursts={fx.bursts}
            onBurstDone={fx.done}
            onContinue={proceed}
            onBoss={() => {
              sound('tap');
              openBoss();
            }}
          />
          <BossSheet
            visible={ck.phase === 'boss'}
            cards={ck.cards}
            vocab={kit.vocab}
            bursts={fx.bursts}
            onBurstDone={fx.done}
            onRight={(got) => {
              sound('right', got + 2);
              haptic.tap();
            }}
            onWrong={(card) => {
              sound('wrong');
              haptic.warning();
              // missed even in the boss: written as a wrong answer, so the card's level goes down
              if (kit && game)
                bossGame.current = kit.games.bossMiss(
                  game,
                  bossGame.current,
                  card.target,
                  card.isChild,
                  card.father,
                );
            }}
            onFinish={(got, n) => {
              setBossEnd({ got, n });
              if (got === n) {
                sound('boss');
                haptic.success();
                fx.fire(170);
              } else sound('checkpoint');
            }}
            onClose={proceed}
            onPhase={onBossPhase}
            onControl={onBossControl}
          />
        </>
      ) : null}
      <VoiceLayer
        active={voiceOn}
        phase={voicePhase}
        vocab={kit.vocab}
        expected={voiceExpected}
        context={voiceContext}
        answer={voiceAnswer}
        others={voiceOthers}
        cardKey={
          ck?.phase === 'boss'
            ? `boss:${ck.due.k}:${bossAt.round}:${bossAt.index}`
            : (current?.play.uuid ?? ck?.due.k.toString() ?? '')
        }
        scriptKey={voiceKey}
        script={voiceScript}
        lang={voiceLang}
        listenLang={voiceListen}
        hint={voiceHint}
        onAction={onVoice}
        onStop={() => setVoiceOn(false)}
        onOpen={() => setIntroOpen(true)}
      />
      <VoiceIntroSheet
        visible={introOpen}
        active={voiceOn}
        vocab={kit.vocab}
        onStart={() => {
          setIntroOpen(false);
          setVoiceOn(true);
        }}
        onStop={() => {
          setIntroOpen(false);
          setVoiceOn(false);
        }}
        onClose={() => setIntroOpen(false)}
      />
      <ErrorsSheet
        visible={errorsRange !== null}
        from={errorsRange?.[0] ?? 0}
        to={errorsRange?.[1] ?? 0}
        rows={errorRows}
        top={headerH}
        accent={games.accentAt(game, pos) ?? ROAD_ACCENT}
        onPick={(p) => {
          setErrorsRange(null);
          go(p);
        }}
        boss={errorsBoss?.missed.length ?? 0}
        onBoss={replayBoss}
        onClose={() => setErrorsRange(null)}
      />
      {services && homeless.length ? (
        <DeckProjectAsk
          services={services}
          decks={homeless}
          onDone={() => {
            notNow(homeless);
            setHomeless([]);
          }}
        />
      ) : null}
      <GameSettingsSheet
        visible={settingsOpen}
        vocab={kit.vocab}
        hints={hints ?? kit.hints}
        onHints={(h) => {
          setHints(h);
          services.study.saveSettings({ vocab_meaning: h.meaning, vocab_examples: h.examples });
        }}
        onClose={() => setSettingsOpen(false)}
      />
    </View>
  );
}
