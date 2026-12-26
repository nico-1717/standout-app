import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { DeckIcon } from '@/features/flashcards/DeckIcon';
import { docToPlain, parseDoc } from '@/features/flashcards/doc';
import type { Direction, GameOrder, GameStatus } from '@/features/flashcards/game';
import { kitForCourse } from '@/features/flashcards/gameKit';
import { LEVEL_CHOICES, LEVEL_COLORS, needsReview, type Level } from '@/features/flashcards/levels';
import { deckBranch, deckIcon, flattenDecks, type Deck } from '@/features/flashcards/logic';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';
import { gapParts } from '@/features/languages/gap';
import { langName } from '@/features/languages/langs';
import { RoundFlag } from '@/features/languages/VocabCardBody';
import { Header } from '@/ui/kit';

/** «Solo difficili»: the levels to review (the same as «only the hard ones» of the deck). */
const HARD: Level[] = LEVEL_CHOICES.filter(needsReview);
/** for «about N min» (the website uses the same) */
const SECONDS_A_CARD = 10;

const svg = (body: string, w = 2.4) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const IC = {
  shuffle: svg('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
  bulb: svg('<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/>'),
  flame: svg('<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 3 3 0-3-1-5 0-8Z"/>'),
  grid: svg(
    '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M17.5 14v7M14 17.5h7"/>',
    2.2,
  ),
  again: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', 2.6),
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8Z" fill="COLOR"/></svg>',
  globe: svg(
    '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18"/>',
    2,
  ),
  chev: svg('<path d="m9 6 6 6-6 6"/>'),
  tick: svg('<path d="m5 12 5 5 9-10"/>', 3),
  swap: svg('<path d="M7 7h13l-4-4M17 17H4l4 4"/>'),
};
const Icon = ({ xml, color, size = 19 }: { xml: string; color: string; size?: number }) => (
  <SvgXml xml={xml.replace(/COLOR/g, color)} width={size} height={size} />
);
/** text on the user's colour (every accent is a strong colour: white reads on all of them) */
const ON_TEXT = '#fff';
/** text on the light level colours (Tricky, You know it) */
const ON_LIGHT = '#1A0E00';

/** A few cards in a random order (the preview): they stay while nothing changes. */
function samplePick<T>(all: T[], n: number): T[] {
  const pick = all.slice();
  for (let i = pick.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pick[i], pick[j]] = [pick[j]!, pick[i]!];
  }
  return pick.slice(0, n);
}

interface PreviewCard {
  level: Level;
  front: string;
  back: string;
  meaning: string;
  example: { text: string; hidden: boolean }[];
}

/**
 * New game (fc_game_setup.php): the chosen categories are the title, «Categories · Change» opens the list to tick them
 * (the order they are ticked is the play order). A real card of the game shows how it will look (direction under it,
 * hints open or covered; a tap shows another). Tiles: Shuffle, Hints, Hard only. Then the card status and the levels
 * with their counts, and at the bottom the cards, the time and Play.
 * Parameter `preselect`: a deck chosen at the start (the Play button of a deck).
 */
export default function GameSetupScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, localPrefs, updateLocalPrefs } = useApp();
  // `status=fav`: from the Favourites category (only the cards with the star, of every category)
  const params = useLocalSearchParams<{ preselect?: string; course?: string; status?: string }>();
  const kit = useMemo(
    () => (services ? kitForCourse(services, params.course) : null),
    [services, params.course],
  );
  const vocab = !!kit?.vocab;
  // as on the website: words start from the translation, and shuffled
  // the direction (option B): the side shown first, and «Mixed» on top of it
  const [base, setBase] = useState<'t2w' | 'w2t'>('t2w');
  const [mixed, setMixed] = useState(false);
  const direction: Direction = mixed ? 'mix' : base;
  const [order, setOrder] = useState<GameOrder>(() => (vocab ? 'random' : 'in_order'));
  const [status, setStatus] = useState<GameStatus>(() => (params.status === 'fav' ? 'fav' : '0'));
  const [levels, setLevels] = useState<Level[]>([]);
  // meaning and examples already open on the card (fcvIndiziAperti): a choice saved on the profile
  const [hintsOpen, setHintsOpen] = useState(() => {
    const st = services?.study.settings();
    return !st || (st.vocab_meaning === 'aperto' && st.vocab_examples === 'aperto');
  });
  /** the ticked categories, in the order they were ticked (none = all) */
  const [chosen, setChosen] = useState<string[]>(() =>
    params.preselect ? [params.preselect] : [],
  );
  const [sheet, setSheet] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(0);

  const decks = useMemo(() => {
    void version;
    return kit ? kit.decks() : [];
  }, [kit, version]);
  const byId = useMemo(() => new Map(decks.map((d) => [d.uuid, d])), [decks]);
  const live = chosen.filter((c) => byId.has(c));
  /** the decks of the game: each ticked one with everything under it, in the order ticked */
  const gameDecks = useMemo(() => {
    const out: string[] = [];
    for (const c of live) for (const d of deckBranch(decks, c)) if (!out.includes(d)) out.push(d);
    return out;
  }, [live, decks]);

  const summary = useMemo(() => {
    void version;
    return kit ? kit.games.setupSummary(gameDecks, status, levels) : null;
  }, [kit, version, gameDecks, status, levels]);
  // a few cards of the game, in a random order that stays while nothing changes
  const sample = useMemo(() => samplePick(summary?.cards ?? [], 8), [summary]);
  const counts = useMemo(() => {
    void version;
    return kit ? kit.games.deckCounts(status) : null;
  }, [kit, version, status]);

  if (!services || !kit || !summary || !counts) return null;
  const total = summary.cards.length;
  const ht = habitsTheme(th.scheme, th.brand, th.style);
  // the preview card: white in the light, dark in the dark (as the cards of the game)
  const cc =
    th.scheme === 'dark'
      ? {
          bg: th.surface2,
          text: th.text,
          sub: th.text2,
          faint: th.text3,
          ex: th.purple,
          bar: 'rgba(255,255,255,0.12)',
          live: th.green,
          liveText: th.green,
        }
      : {
          bg: '#FFFFFF',
          text: '#1C1C1E',
          sub: '#6E6E73',
          faint: '#8E8E93',
          ex: '#8E44AD',
          bar: '#E5E5EA',
          live: '#30D158',
          liveText: '#248A3D',
        };

  const card = ((): PreviewCard | null => {
    const c = sample.length ? sample[shown % sample.length]! : null;
    if (!c) return null;
    if (vocab) {
      // only a sub-card is played: the preview shows it, not its card
      const w = c.child ? services.languages.child(c.child) : services.languages.word(c.uuid);
      const ex = services.languages.examples(c.child ?? c.uuid)[0];
      return {
        level: c.level,
        front: w?.word ?? '',
        back: w?.translation ?? '',
        meaning: w?.meaning ?? '',
        example: ex?.example_text
          ? gapParts(ex.example_text, w?.word ?? '', ex.gap_text).map((p) => ({
              text: p.text,
              hidden: p.hidden,
            }))
          : [],
      };
    }
    const row = c.child ? services.flashcards.subcard(c.child) : services.flashcards.card(c.uuid);
    const plain = (raw: string | null | undefined) =>
      docToPlain(parseDoc(raw ?? null))
        .replace(/\n{2,}/g, '\n')
        .trim();
    return {
      level: c.level,
      front: plain(row?.question_desc),
      back: plain(row?.answer_desc),
      meaning: '',
      example: [],
    };
  })();

  const play = () => {
    if (!total) return;
    const r = kit.games.start({
      decks: gameDecks,
      direction: vocab ? direction : undefined,
      status,
      order,
      shuffleChildren: localPrefs.fcShuffleKids,
      levels: levels.length ? levels : undefined,
    });
    if (r.kind === 'started')
      router.replace({ pathname: '/fc-game', params: { game: r.game, position: '1' } });
  };

  const toggleLevel = (lv: Level) =>
    setLevels(levels.includes(lv) ? levels.filter((x) => x !== lv) : [...levels, lv]);
  const hardOn = levels.length === HARD.length && HARD.every((h) => levels.includes(h));
  const titleNames = live.map((c) => byId.get(c)!.name);

  /* ---------------- pieces ---------------- */
  const surface = {
    backgroundColor: th.surface,
    borderRadius: 22,
    borderWidth: 0.5,
    borderColor: th.hairline,
  } as const;

  const tile = (id: string, label: string, icon: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={id}
      testID={`fcs-${id}`}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        height: 60,
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        backgroundColor: on ? th.brand : th.surface,
        borderWidth: on ? 0 : 0.5,
        borderColor: th.hairline,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Icon xml={icon} color={on ? ON_TEXT : id === 'hard' ? th.red : th.text2} />
      <Text
        style={{
          flexShrink: 1,
          color: on ? ON_TEXT : th.text2,
          fontSize: 13,
          fontWeight: '800',
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const hardTile = tile('hard', t('fc.cg_solo_difficili'), IC.flame, hardOn, () =>
    setLevels(hardOn ? [] : HARD),
  );

  const seg = <V extends string>(
    id: string,
    value: V,
    options: { value: V; label: ReactNode; a11y: string }[],
    onChange: (v: V) => void,
    strong: boolean,
  ) => (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={`fcs-${id}-${o.value}`}
            accessibilityRole="radio"
            accessibilityLabel={o.a11y}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 40,
              borderRadius: 17,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 4,
              backgroundColor: on ? (strong ? th.brand : th.surface2) : 'transparent',
              transform: [{ scale: pressed ? 0.96 : 1 }],
            })}
          >
            {typeof o.label === 'string' ? (
              <Text
                style={{
                  color: on ? (strong ? ON_TEXT : th.text) : th.text2,
                  fontSize: 13.5,
                  fontWeight: on ? '800' : '700',
                }}
              >
                {o.label}
              </Text>
            ) : (
              o.label
            )}
          </Pressable>
        );
      })}
    </View>
  );

  const statusLabel = (key: GameStatus, label: string) => (
    <Text
      style={{
        color: status === key ? th.text : th.text2,
        fontSize: 13.5,
        fontWeight: status === key ? '800' : '700',
      }}
    >
      {label}{' '}
      <Text
        testID={`fcs-n-${key}`}
        style={{ color: status === key ? th.brand : th.text3, fontWeight: '800' }}
      >
        {summary.status[key]}
      </Text>
    </Text>
  );

  /* the card as the game will show it: the side asked, and the hints (open or covered) */
  const cardBody = (() => {
    if (!card)
      return (
        <Text style={{ color: cc.faint, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>
          {t('fc.cg_nessuna_carta')}
        </Text>
      );
    const wordSide = vocab && (direction === 'w2t' || (direction === 'mix' && shown % 2 === 1));
    // no translation: the card asks to complete its example, in either direction
    const blank = (w: string) => '_'.repeat(Math.max(3, Math.min(10, w.length)));
    const completion = vocab && !card.back.trim() && card.example.length > 0;
    const front = completion
      ? card.example.map((p) => (p.hidden ? blank(p.text) : p.text)).join('')
      : vocab
        ? wordSide
          ? card.front
          : card.back || card.front
        : card.front || card.back;
    const bar = (w: string) => (
      <View
        style={{
          width: w as `${number}%`,
          height: 11,
          borderRadius: 6,
          backgroundColor: cc.bar,
        }}
      />
    );
    return (
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text
          testID="fcs-card-front"
          numberOfLines={4}
          style={{
            color: cc.text,
            fontSize: 26,
            fontWeight: '900',
            letterSpacing: -0.6,
            textAlign: 'center',
          }}
        >
          {front}
        </Text>
        {vocab && card.meaning ? (
          hintsOpen ? (
            <Text style={{ color: cc.sub, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>
              {card.meaning}
            </Text>
          ) : (
            bar('62%')
          )
        ) : null}
        {vocab && card.example.length && !completion ? (
          hintsOpen ? (
            <Text
              testID="fcs-card-example"
              style={{
                color: cc.ex,
                fontSize: 13,
                fontWeight: '600',
                fontStyle: 'italic',
                textAlign: 'center',
              }}
            >
              “
              {card.example.map((p, k) =>
                !p.hidden ? (
                  p.text
                ) : wordSide ? (
                  <Text key={k} style={{ fontWeight: '800', fontStyle: 'normal' }}>
                    {p.text}
                  </Text>
                ) : (
                  blank(p.text)
                ),
              )}
              ”
            </Text>
          ) : (
            bar('44%')
          )
        ) : null}
      </View>
    );
  })();

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Header
        top={insets.top}
        title={t('fc.cg_nuova_partita')}
        right={
          <Pressable
            testID="fcs-close"
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            onPress={() => router.back()}
          >
            <Text style={{ color: th.brand, fontSize: 17 }}>✕</Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: insets.bottom + 110,
          gap: 10,
        }}
      >
        {/* the title: the chosen categories (none = all) */}
        <View testID="fcs-title" style={{ marginHorizontal: 2, marginBottom: 2 }}>
          <Text style={{ color: th.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.6 }}>
            {titleNames[0] ?? t('fc.cg_tutte')}
          </Text>
          {titleNames.slice(1).map((n, i) => (
            <Text
              key={i}
              style={{ color: th.text2, fontSize: 26, fontWeight: '900', letterSpacing: -0.6 }}
            >
              + {n}
            </Text>
          ))}
        </View>

        <Pressable
          testID="fcs-cats"
          accessibilityRole="button"
          onPress={() => setSheet(true)}
          style={({ pressed }) => [
            surface,
            {
              minHeight: 52,
              paddingLeft: 14,
              paddingRight: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              transform: [{ scale: pressed ? 0.985 : 1 }],
            },
          ]}
        >
          <Icon xml={IC.grid} color={th.text} />
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: th.text, fontSize: 14.5, fontWeight: '800' }}
          >
            {t('fc.cg_categorie')}{' '}
            <Text style={{ color: th.text2, fontWeight: '600' }}>
              · {t('fc.cg_n_di', { n: live.length || decks.length, tot: decks.length })}
            </Text>
          </Text>
          <View
            style={{
              height: 36,
              paddingHorizontal: 15,
              borderRadius: 18,
              justifyContent: 'center',
              backgroundColor: th.brand,
            }}
          >
            <Text style={{ color: ON_TEXT, fontSize: 13.5, fontWeight: '900' }}>
              {t('fc.cg_cambia')}
            </Text>
          </View>
        </Pressable>

        {/* the live preview: a real card of the game; a tap shows another */}
        <View style={[surface, { borderRadius: 26, padding: 6, gap: 6 }]}>
          <Pressable
            testID="fcs-card"
            accessibilityRole="button"
            accessibilityLabel={t('fc.cg_altra_carta')}
            onPress={() => setShown(shown + 1)}
            style={({ pressed }) => ({
              minHeight: 178,
              borderRadius: 21,
              backgroundColor: cc.bg,
              paddingTop: 13,
              paddingHorizontal: 15,
              paddingBottom: 10,
              transform: [{ scale: pressed ? 0.985 : 1 }],
            })}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              {card ? (
                <View
                  testID="fcs-card-level"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    borderRadius: 9,
                    backgroundColor: `${LEVEL_COLORS[card.level]}24`,
                  }}
                >
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: LEVEL_COLORS[card.level],
                    }}
                  />
                  <Text
                    style={{ color: LEVEL_COLORS[card.level], fontSize: 11, fontWeight: '800' }}
                  >
                    {t(`fcv.liv_${card.level}`)}
                  </Text>
                </View>
              ) : (
                <View />
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: cc.live }} />
                <Text
                  style={{
                    color: cc.liveText,
                    fontSize: 10.5,
                    fontWeight: '800',
                    letterSpacing: 0.6,
                    textTransform: 'uppercase',
                  }}
                >
                  {t('fc.cg_anteprima')}
                </Text>
              </View>
            </View>
            <View style={{ flex: 1, justifyContent: 'center', paddingVertical: 10 }}>
              {cardBody}
            </View>
            {card && sample.length > 1 ? (
              <View
                style={{ flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 5 }}
              >
                <Icon xml={IC.again} color={cc.faint} size={12} />
                <Text style={{ color: cc.faint, fontSize: 11.5, fontWeight: '700' }}>
                  {t('fc.cg_altra_carta')}
                </Text>
              </View>
            ) : null}
          </Pressable>
          {vocab && kit.course ? (
            <DirectionSwap
              course={services.languages.course(kit.course)}
              base={base}
              mixed={mixed}
              onSwap={() => {
                setBase(base === 't2w' ? 'w2t' : 't2w');
                setMixed(false);
              }}
              onMixed={() => setMixed(!mixed)}
            />
          ) : null}
        </View>

        {/* words: two rows of two; study cards: one row of three (they have no hints), as on the website */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {tile('shuffle', t('fc.cg_mescola'), IC.shuffle, order === 'random', () =>
            setOrder(order === 'random' ? 'in_order' : 'random'),
          )}
          {tile('kids', t('fc.cg_mescola_figlie'), IC.shuffle, localPrefs.fcShuffleKids, () =>
            updateLocalPrefs({ fcShuffleKids: !localPrefs.fcShuffleKids }),
          )}
          {vocab ? null : hardTile}
        </View>
        {vocab ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {tile('hints', t('fc.cg_indizi'), IC.bulb, hintsOpen, () => {
              const v = !hintsOpen;
              setHintsOpen(v);
              const mode = v ? 'aperto' : 'tocco';
              services.study.saveSettings({ vocab_meaning: mode, vocab_examples: mode });
            })}
            {hardTile}
          </View>
        ) : null}

        <View style={[surface, { padding: 4 }]}>
          {seg(
            'status',
            status,
            [
              {
                value: '0',
                label: statusLabel('0', t('fc.cg_to_learn')),
                a11y: t('fc.cg_to_learn'),
              },
              { value: '1', label: statusLabel('1', t('fc.cg_learnt')), a11y: t('fc.cg_learnt') },
              {
                value: 'all',
                label: statusLabel('all', t('fc.cg_tutti_stati')),
                a11y: t('fc.cg_tutti_stati'),
              },
              // the favourites (★): only the cards with the star
              { value: 'fav', label: statusLabel('fav', '★'), a11y: t('fc.gm_preferiti') },
            ],
            setStatus,
            false,
          )}
        </View>

        {/* the levels: nothing ticked = all */}
        <View style={[surface, { paddingTop: 11, paddingHorizontal: 12, paddingBottom: 12 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: th.text2, fontSize: 12, fontWeight: '700' }}>
              {t('fc.cg_livelli')}
            </Text>
            <Text
              testID="fcs-levels-info"
              style={{ color: th.text, fontSize: 12, fontWeight: '800' }}
            >
              {levels.length
                ? t('fc.cg_n_di', { n: levels.length, tot: LEVEL_CHOICES.length })
                : t('fc.cg_tutti_livelli')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 9, marginTop: 10 }}>
            {LEVEL_CHOICES.map((lv) => {
              const on = levels.includes(lv);
              const c = LEVEL_COLORS[lv];
              return (
                <Pressable
                  key={lv}
                  testID={`fcs-level-${lv}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t(`fcv.liv_${lv}`)}
                  accessibilityState={{ checked: on }}
                  onPress={() => toggleLevel(lv)}
                  style={{ width: '20%', alignItems: 'center', gap: 4 }}
                >
                  {({ pressed }) => (
                    <>
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: on ? c : `${c}33`,
                          transform: [{ scale: pressed ? 0.9 : 1 }],
                          shadowColor: c,
                          shadowOpacity: on ? 0.55 : 0,
                          shadowRadius: 7,
                          shadowOffset: { width: 0, height: 0 },
                        }}
                      >
                        <Text
                          testID={`fcs-level-n-${lv}`}
                          style={{
                            color: on
                              ? lv === 'insidiosa' || lv === 'la_sai'
                                ? ON_LIGHT
                                : '#fff'
                              : c,
                            fontSize: 12.5,
                            fontWeight: '800',
                          }}
                        >
                          {summary.levels[lv]}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={2}
                        style={{
                          color: on ? th.text : th.text3,
                          fontSize: 10.5,
                          fontWeight: '700',
                          textAlign: 'center',
                        }}
                      >
                        {t(`fcv.liv_${lv}`)}
                      </Text>
                    </>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* the recap and Play */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: 'row',
          gap: 10,
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: insets.bottom + 14,
          backgroundColor: th.bg,
        }}
      >
        <View
          style={[
            surface,
            {
              flex: 1,
              height: 62,
              borderRadius: 31,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <Text testID="fcs-total" style={{ color: th.text, fontSize: 18, fontWeight: '900' }}>
            {t('fc.cg_n_carte', { n: total })}
          </Text>
          <Text
            testID={total ? 'fcs-time' : 'fcs-empty'}
            style={{ color: th.text2, fontSize: 11.5, fontWeight: '700', marginTop: 2 }}
          >
            {total
              ? t('fc.cg_minuti', { n: Math.max(1, Math.ceil((total * SECONDS_A_CARD) / 60)) })
              : t('fc.cg_nessuna_carta')}
          </Text>
        </View>
        <Pressable
          testID="fcs-play"
          accessibilityRole="button"
          accessibilityState={{ disabled: !total }}
          disabled={!total}
          onPress={play}
          style={({ pressed }) => ({
            flex: 1.4,
            height: 62,
            borderRadius: 31,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            backgroundColor: th.brand,
            opacity: total ? 1 : 0.4,
            transform: [{ scale: pressed ? 0.97 : 1 }],
            shadowColor: th.brand,
            shadowOpacity: total ? 0.38 : 0,
            shadowRadius: 15,
            shadowOffset: { width: 0, height: 12 },
          })}
        >
          <Icon xml={IC.play} color={ON_TEXT} size={16} />
          <Text style={{ color: ON_TEXT, fontSize: 18, fontWeight: '900' }}>
            {t('fc.cg_gioca')}
          </Text>
        </Pressable>
      </View>

      <CategorySheet
        visible={sheet}
        onClose={() => setSheet(false)}
        th={th}
        ht={ht}
        decks={decks}
        chosen={live}
        setChosen={setChosen}
        open={open}
        setOpen={setOpen}
        counts={counts}
        showOrder={live.length > 1 && order === 'in_order'}
      />
    </View>
  );
}

/** The list of the categories: tick them (the number = their place in the game), «All categories» clears them. */
function CategorySheet(p: {
  visible: boolean;
  onClose: () => void;
  th: ReturnType<typeof useTheme>;
  ht: ReturnType<typeof habitsTheme>;
  decks: Deck[];
  chosen: string[];
  setChosen: (c: string[]) => void;
  open: Set<string>;
  setOpen: (s: Set<string>) => void;
  counts: { all: number; byDeck: Map<string, number> };
  showOrder: boolean;
}) {
  const { t } = useTranslation();
  const { th } = p;
  // closed folders: everything that is not open
  const closed = new Set(p.decks.map((d) => d.uuid).filter((u) => !p.open.has(u)));
  const rows = [
    ...flattenDecks(p.decks, 'active', closed),
    ...flattenDecks(p.decks, 'archived', closed),
  ];
  const branchCount = (id: string): number =>
    deckBranch(p.decks, id).reduce((n, x) => n + (p.counts.byDeck.get(x) ?? 0), 0);

  const check = (on: boolean, n: number | null) => (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: on ? 0 : 2,
        borderColor: th.hairline2,
        backgroundColor: on ? th.brand : 'transparent',
      }}
    >
      {on ? (
        n ? (
          <Text style={{ color: ON_TEXT, fontSize: 12.5, fontWeight: '900' }}>{n}</Text>
        ) : (
          <Icon xml={IC.tick} color={ON_TEXT} size={14} />
        )
      ) : null}
    </View>
  );

  const row = (
    key: string,
    testID: string,
    onPress: () => void,
    on: boolean,
    n: number | null,
    icon: ReactNode,
    name: string,
    count: number,
    depth: number,
    arrow: ReactNode,
  ) => (
    <Pressable
      key={key}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: depth ? 44 : 50,
        paddingVertical: 6,
        paddingRight: 8,
        paddingLeft: 10 + depth * 22,
        borderRadius: 14,
        backgroundColor: pressed ? th.surface2 : 'transparent',
      })}
    >
      {arrow}
      {icon}
      <Text
        numberOfLines={1}
        style={{ flex: 1, color: th.text, fontSize: 15.5, fontWeight: depth ? '600' : '800' }}
      >
        {name}
      </Text>
      <View
        style={{
          paddingHorizontal: 9,
          paddingVertical: 3,
          borderRadius: 99,
          backgroundColor: th.surface2,
        }}
      >
        <Text style={{ color: th.text2, fontSize: 12, fontWeight: '700' }}>{count}</Text>
      </View>
      {check(on, n)}
    </Pressable>
  );

  return (
    <Sheet
      visible={p.visible}
      title={t('fc.cg_scegli_categorie')}
      th={p.ht}
      onClose={p.onClose}
      testID="fcs-sheet"
      footer={
        <View style={{ flex: 1, gap: 10 }}>
          {p.showOrder ? (
            <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '600' }}>
              {t('fc.cg_ordine_scelta')}
            </Text>
          ) : null}
          <Pressable
            testID="fcs-sheet-done"
            accessibilityRole="button"
            onPress={p.onClose}
            style={({ pressed }) => ({
              height: 48,
              borderRadius: 24,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: th.brand,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <Text style={{ color: ON_TEXT, fontSize: 16, fontWeight: '900' }}>
              {t('fc.cg_fatto')}
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 10 }}>
        {row(
          'all',
          'fcs-pick-all',
          () => p.setChosen([]),
          !p.chosen.length,
          null,
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: `${th.brand}29`,
            }}
          >
            <Icon xml={IC.globe} color={th.brand} size={17} />
          </View>,
          t('fc.cg_tutte'),
          p.counts.all,
          0,
          <View style={{ width: 24 }} />,
        )}
        <View style={{ height: 0.5, backgroundColor: th.hairline, marginVertical: 4 }} />
        {rows.map((r) => {
          const d = r.deck;
          const i = p.chosen.indexOf(d.uuid);
          const on = i >= 0;
          const isOpen = p.open.has(d.uuid);
          return row(
            d.uuid,
            `fcs-pick-${d.uuid}`,
            () => p.setChosen(on ? p.chosen.filter((c) => c !== d.uuid) : [...p.chosen, d.uuid]),
            on,
            on && p.chosen.length > 1 ? i + 1 : null,
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: `${d.color}29`,
              }}
            >
              <DeckIcon name={deckIcon(d)} color={d.color} size={17} />
            </View>,
            d.name,
            branchCount(d.uuid),
            r.depth,
            r.hasChildren ? (
              <Pressable
                testID={`fcs-toggle-${d.uuid}`}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                hitSlop={8}
                onPress={() => {
                  const n = new Set(p.open);
                  if (isOpen) n.delete(d.uuid);
                  else n.add(d.uuid);
                  p.setOpen(n);
                }}
                style={{
                  width: 24,
                  height: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ rotate: isOpen ? '90deg' : '0deg' }],
                }}
              >
                <Icon xml={IC.chev} color={isOpen ? d.color : th.text3} size={16} />
              </Pressable>
            ) : (
              <View style={{ width: 24 }} />
            ),
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/**
 * The direction (option B): the language the card shows, the button to swap them, the language to answer in; «Mixed»
 * beside it (on top of the swap, which then looks off). As on the website.
 */
function DirectionSwap(p: {
  course: { learn_lang: string; known_lang: string } | null;
  base: 't2w' | 'w2t';
  mixed: boolean;
  onSwap: () => void;
  onMixed: () => void;
}) {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const ui = i18n.language.startsWith('en') ? 'en' : 'it';
  const learn = p.course?.learn_lang ?? 'en-GB';
  const known = p.course?.known_lang ?? 'it';
  const [shownCode, answerCode] = p.base === 't2w' ? [known, learn] : [learn, known];
  const side = (code: string, flagFirst: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      {flagFirst ? <RoundFlag code={code} size={20} /> : null}
      <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>
        {langName(code, ui, false)}
      </Text>
      {flagFirst ? null : <RoundFlag code={code} size={20} />}
    </View>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        marginVertical: 2,
      }}
    >
      <View
        testID="fcs-direction"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 5,
          paddingHorizontal: 12,
          borderRadius: 24,
          backgroundColor: th.surface2,
          borderWidth: 0.5,
          borderColor: th.hairline,
          opacity: p.mixed ? 0.45 : 1,
        }}
      >
        {side(shownCode, true)}
        <Pressable
          testID="fcs-swap"
          accessibilityRole="button"
          accessibilityLabel={`${t('fcv.verso')}: ${t(p.base === 't2w' ? 'fcv.verso_t2w' : 'fcv.verso_w2t')}`}
          onPress={p.onSwap}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: th.brand,
            transform: [{ scale: pressed ? 0.9 : 1 }],
          })}
        >
          <Icon xml={IC.swap} color={ON_TEXT} size={18} />
        </Pressable>
        {side(answerCode, false)}
      </View>
      <Pressable
        testID="fcs-mixed"
        accessibilityRole="switch"
        accessibilityState={{ checked: p.mixed }}
        onPress={p.onMixed}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          height: 38,
          paddingHorizontal: 13,
          borderRadius: 19,
          backgroundColor: p.mixed ? th.brand : 'transparent',
          borderWidth: p.mixed ? 0 : 0.5,
          borderColor: th.hairline2,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <Icon xml={IC.shuffle} color={p.mixed ? ON_TEXT : th.text2} size={15} />
        <Text style={{ color: p.mixed ? ON_TEXT : th.text2, fontSize: 13.5, fontWeight: '700' }}>
          {t('fcv.verso_mix')}
        </Text>
      </Pressable>
    </View>
  );
}
