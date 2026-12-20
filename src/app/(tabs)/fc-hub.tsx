import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { LearnedCard } from '@/features/flashcards/LearnedCard';
import { hubSummary, type HubCourse } from '@/features/flashcards/hub';
import type { OpenGame } from '@/features/flashcards/homeCards';
import { HoIcon, hoTheme, hoTitle, type Ho, type HoIconName } from '@/features/home/HomeKit';
import { localToday } from '@/features/tasks/groups';
import { Flag } from '@/features/languages/Flag';
import { Avatar } from '@/ui/Avatar';
import { GoalSheet } from '@/features/flashcards/GoalSheet';

/** Il triangolo pieno dei tasti «Gioca» e «Continua» (fill currentColor sul sito). */
function PlayGlyph({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M8 5.1v13.8a1 1 0 0 0 1.5.9l11-6.9a1 1 0 0 0 0-1.8l-11-6.9A1 1 0 0 0 8 5.1Z"
        fill={color}
      />
    </Svg>
  );
}

/** La pagina principale delle flashcard (fc_home.php): le due strade (studio, lingue) e la giornata. */
function PillButton({
  ho,
  tone,
  icon,
  label,
  onPress,
  testID,
}: {
  ho: Ho;
  tone: 'play' | 'plain';
  icon: HoIconName;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const color = tone === 'play' ? '#FFFFFF' : ho.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 8,
        paddingHorizontal: 13,
        borderRadius: 999,
        backgroundColor: tone === 'play' ? 'transparent' : ho.surface2,
        boxShadow: tone === 'play' ? undefined : `inset 0 0 0 0.5px ${ho.hair}`,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      {icon === 'play' ? (
        <PlayGlyph color={color} />
      ) : (
        <HoIcon name={icon} size={14} color={color} sw={icon === 'plus' ? 2.6 : 2} />
      )}
      <Text style={{ color, fontSize: 13.5, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function Resume({
  ho,
  accent,
  accentSoft,
  inner,
  game,
  label,
  onPress,
  testID,
}: {
  ho: Ho;
  accent: string;
  accentSoft: string;
  /** dentro la riga di una lingua il fondo è quello della carta (.course-big .go-resume) */
  inner?: boolean;
  game: OpenGame;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const pct = Math.round((game.closed / Math.max(1, game.total)) * 100);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingRight: 10,
        paddingLeft: 14,
        borderRadius: 16,
        backgroundColor: inner ? ho.surface : accentSoft,
        borderWidth: 0.5,
        borderColor: hexA(accent, 0.3),
        marginBottom: inner ? 0 : 12,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: ho.text, fontSize: 14.5, fontWeight: '800', letterSpacing: -0.15 }}>
          {t('fchub.partita_in_corso')}
        </Text>
        <Text style={{ color: ho.text2, fontSize: 12.5, fontWeight: '500' }} numberOfLines={1}>
          {game.label ? `${game.label} · ` : ''}
          {t('fchub.carte_fatte', { n: game.closed, tot: game.total })}
        </Text>
        <View
          style={{
            height: 5,
            borderRadius: 99,
            backgroundColor: hexA(accent, 0.18),
            marginTop: 5,
            overflow: 'hidden',
          }}
        >
          <View
            style={{ width: `${pct}%`, height: 5, borderRadius: 99, backgroundColor: accent }}
          />
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 13,
          borderRadius: 999,
          backgroundColor: accent,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,.25)',
        }}
      >
        <PlayGlyph color="#fff" />
        <Text style={{ color: '#fff', fontSize: 13.5, fontWeight: '700' }}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** «Due today» (.go-due on the website): how many cards to review today, and Play (a game of those cards). */
function DueRow({
  ho,
  accent,
  accentSoft,
  inner,
  n,
  onPress,
  testID,
}: {
  ho: Ho;
  accent: string;
  accentSoft: string;
  inner?: boolean;
  n: number;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingRight: 10,
        paddingLeft: 10,
        borderRadius: 16,
        backgroundColor: inner ? ho.surface : accentSoft,
        borderWidth: 0.5,
        borderColor: hexA(accent, 0.3),
        marginBottom: inner ? 0 : 12,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: hexA(accent, 0.16),
        }}
      >
        <HoIcon name="calendar" size={20} color={accent} sw={2.1} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: ho.text, fontSize: 14.5, fontWeight: '800', letterSpacing: -0.15 }}>
          {t('fchub.dovute_titolo')}
        </Text>
        <Text style={{ color: ho.text2, fontSize: 12.5, fontWeight: '500' }} numberOfLines={1}>
          {n === 1 ? t('fchub.dovute_1') : t('fchub.dovute_n', { n })}
        </Text>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 13,
          borderRadius: 999,
          backgroundColor: accent,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,.25)',
        }}
      >
        <PlayGlyph color="#fff" />
        <Text style={{ color: '#fff', fontSize: 13.5, fontWeight: '700' }}>{t('fchub.gioca')}</Text>
      </View>
    </Pressable>
  );
}

/** #RRGGBB con trasparenza (i color-mix del sito sul trasparente). */
function hexA(hex: string, a: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgba(${n(0)},${n(1)},${n(2)},${a})`;
}

function CourseRow({
  ho,
  c,
  onOpen,
  onMore,
  onPlay,
  onNew,
  onResume,
  onDue,
}: {
  ho: Ho;
  c: HubCourse;
  onOpen: () => void;
  onMore: () => void;
  onPlay: () => void;
  onNew: () => void;
  onResume: (g: OpenGame) => void;
  onDue: (course: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID={`hub-course-${c.uuid}`}
      style={{
        borderRadius: 18,
        backgroundColor: ho.surface2,
        padding: 12,
        borderWidth: 0.5,
        borderColor: ho.hair,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingBottom: 12 }}>
        <Pressable
          accessibilityRole="button"
          testID={`hub-course-open-${c.uuid}`}
          onPress={onOpen}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 2,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          {/* la bandiera grande è la lingua che impari, la piccola quella da cui parti (.lng-flags) */}
          <View style={{ width: 54, height: 50 }}>
            <View style={{ position: 'absolute', left: -2.5, top: -2.5 }}>
              <Flag lang={c.learnLang} size={44} ring={ho.surface2} shadow />
            </View>
            <View style={{ position: 'absolute', right: -2.5, bottom: -2.5 }}>
              <Flag lang={c.knownLang} size={22} ring={ho.surface2} />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ color: ho.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.36 }}
            >
              {c.name}
            </Text>
            <Text numberOfLines={1} style={{ color: ho.text2, fontSize: 13, fontWeight: '500' }}>
              {c.words} {t(c.words === 1 ? 'fchub.parola' : 'fchub.parole')} · {c.pct}%{' '}
              {t('fchub.imparate')}
            </Text>
          </View>
          <HoIcon name="right" size={18} color={ho.text3} sw={2.4} />
        </Pressable>
        {/* il menu del corso sta fuori dal tasto: un tocco qui non apre i mazzi */}
        <Pressable
          testID={`hub-course-more-${c.uuid}`}
          accessibilityRole="button"
          accessibilityLabel={t('fchub.opzioni')}
          onPress={onMore}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? ho.surface : 'transparent',
            transform: [{ scale: pressed ? 0.88 : 1 }],
          })}
        >
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Circle cx={5} cy={12} r={2} fill={ho.text2} />
            <Circle cx={12} cy={12} r={2} fill={ho.text2} />
            <Circle cx={19} cy={12} r={2} fill={ho.text2} />
          </Svg>
        </Pressable>
      </View>
      {c.open ? (
        <View style={{ marginBottom: 12 }}>
          <Resume
            ho={ho}
            accent={ho.orange}
            accentSoft={ho.orangeSoft}
            inner
            game={c.open}
            label={t('fchub.continua')}
            testID={`hub-course-resume-${c.uuid}`}
            onPress={() => onResume(c.open!)}
          />
        </View>
      ) : null}
      {c.due > 0 ? (
        <View style={{ marginBottom: 12 }}>
          <DueRow
            ho={ho}
            accent={ho.orange}
            accentSoft={ho.orangeSoft}
            inner
            n={c.due}
            testID={`hub-course-due-${c.uuid}`}
            onPress={() => onDue(c.uuid)}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {c.words > 0 ? (
          <>
            <View
              style={{
                borderRadius: 999,
                backgroundColor: c.open ? ho.surface : ho.orange,
              }}
            >
              <PillButton
                ho={{ ...ho, surface2: ho.surface }}
                tone={c.open ? 'plain' : 'play'}
                icon="play"
                label={t('fchub.gioca')}
                testID={`hub-course-play-${c.uuid}`}
                onPress={onPlay}
              />
            </View>
            <PillButton
              ho={{ ...ho, surface2: ho.surface }}
              tone="plain"
              icon="plus"
              label={t('fchub.nuova_carta')}
              testID={`hub-course-new-${c.uuid}`}
              onPress={onNew}
            />
          </>
        ) : (
          <View style={{ borderRadius: 999, backgroundColor: ho.orange }}>
            <PillButton
              ho={ho}
              tone="play"
              icon="plus"
              label={t('fchub.primo_mazzo')}
              onPress={onOpen}
            />
          </View>
        )}
      </View>
    </View>
  );
}

export default function FlashcardsHub() {
  const th = useTheme();
  const ho = hoTheme(th);
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, authState, changed } = useApp();
  const userName = authState.status === 'signedIn' ? authState.user.username : '';
  const [goalOpen, setGoalOpen] = useState(false);
  const today = localToday();
  const hub = useMemo(() => {
    void version;
    return services ? hubSummary(services, today, i18n.language === 'en' ? 'en' : 'it') : null;
  }, [services, version, today, i18n.language]);
  if (!services || !hub) return null;

  const resume = (g: OpenGame) =>
    router.push({ pathname: '/fc-game', params: { game: g.game, position: String(g.position) } });
  // «Due today»: a game of the cards to review today (study, or the course)
  const playDue = (course: string | null) => {
    const games = course ? services.languages.games(course) : services.games;
    const r = games.startDue();
    if (r.kind === 'started')
      router.push({ pathname: '/fc-game', params: { game: r.game, position: '1' } });
  };
  const pctToday = Math.min(100, Math.round((hub.today / Math.max(1, hub.goal)) * 100));
  const r = 46;
  const circ = 2 * Math.PI * r;
  const maxWeek = Math.max(1, ...hub.numbers.week.map((w) => w.n));
  const letters = ['g_lun', 'g_mar', 'g_mer', 'g_gio', 'g_ven', 'g_sab', 'g_dom'];
  const card = {
    borderRadius: 26,
    backgroundColor: ho.surface,
    boxShadow: ho.shadow,
    padding: 16,
    overflow: 'hidden' as const,
  };
  const veil = (c: string) => (
    <LinearGradient
      pointerEvents="none"
      colors={[c, 'rgba(0,0,0,0)']}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 110 }}
    />
  );
  const tile = (c: string, icon: HoIconName) => (
    <View
      style={{
        width: 52,
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c,
        boxShadow: `0 8px 20px -8px ${c}`,
      }}
    >
      <HoIcon name={icon} size={27} color="#fff" sw={1.9} />
    </View>
  );
  const stats = (a: [number | string, string][]) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {a.map(([n, l]) => (
        <Text key={l} style={{ color: ho.text2, fontSize: 13, fontWeight: '500' }}>
          <Text style={{ color: ho.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {n}
          </Text>{' '}
          {l}
        </Text>
      ))}
    </View>
  );
  const bar = (p: number, c: string) => (
    <View
      style={{
        height: 6,
        borderRadius: 3,
        backgroundColor: ho.surface2,
        marginTop: 10,
        marginBottom: 14,
        overflow: 'hidden',
      }}
    >
      <View style={{ width: `${p}%`, height: 6, borderRadius: 3, backgroundColor: c }} />
    </View>
  );
  const phrase = t(hub.phrase.key, { n: hub.phrase.n });

  return (
    <View testID="fc-hub" style={{ flex: 1, backgroundColor: ho.bg }}>
      <View
        style={{
          paddingTop: insets.top + 10,
          paddingBottom: 10,
          paddingHorizontal: 16,
          backgroundColor: th.headerGlass,
          borderBottomWidth: 0.5,
          borderBottomColor: ho.hair,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={[{ color: ho.text }, hoTitle(ho, 21)]}>
            {t('fchub.home_titolo')}
          </Text>
          <Text
            testID="hub-phrase"
            numberOfLines={1}
            style={{ color: ho.text2, fontSize: 13, fontWeight: '500', marginTop: 2 }}
          >
            {phrase}
          </Text>
        </View>
        <Pressable
          testID="hub-market"
          accessibilityRole="button"
          accessibilityLabel={t('fchub.mercato')}
          onPress={() => router.push('/market')}
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ho.surface2,
            boxShadow: `inset 0 0 0 0.5px ${ho.hair}`,
          }}
        >
          <HoIcon name="shop" size={20} color={ho.blue} sw={2.1} />
        </Pressable>
        <Pressable
          testID="hub-stats"
          accessibilityRole="button"
          accessibilityLabel={t('fchub.statistiche')}
          onPress={() => router.push('/fc-stats')}
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ho.surface2,
            boxShadow: `inset 0 0 0 0.5px ${ho.hair}`,
          }}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path
              d="M3 20h18M6.5 20v-6M12 20V5M17.5 20v-9"
              stroke={ho.blue}
              strokeWidth={2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Pressable>
        <Avatar
          letter={(userName[0] ?? '?').toUpperCase()}
          label={t('app.account')}
          onPress={() => router.push('/account')}
          testID="hub-avatar"
        />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}>
        <View testID="hub-study" style={card}>
          {veil(ho.blueSoft)}
          <Pressable
            accessibilityRole="button"
            testID="hub-study-open"
            onPress={() => router.push('/flashcards')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingBottom: 12 }}
          >
            {tile(ho.blue, 'cap')}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[{ color: ho.text }, hoTitle(ho, 21)]}>{t('fchub.studio')}</Text>
              <Text
                style={{ color: ho.text2, fontSize: 13.5, fontWeight: '500' }}
                numberOfLines={1}
              >
                {t('fchub.studio_sub')}
              </Text>
            </View>
            <HoIcon name="right" size={18} color={ho.text3} sw={2.4} />
          </Pressable>
          {stats([
            [hub.study.decks, t(hub.study.decks === 1 ? 'fchub.mazzo' : 'fchub.mazzi')],
            [hub.study.cards, t(hub.study.cards === 1 ? 'fchub.carta' : 'fchub.carte')],
            [`${hub.study.pct}%`, t('fchub.imparate')],
          ])}
          {bar(hub.study.pct, ho.blue)}
          {hub.study.open ? (
            <Resume
              ho={ho}
              accent={ho.blue}
              accentSoft={ho.blueSoft}
              game={hub.study.open}
              label={t('fchub.continua')}
              testID="hub-study-resume"
              onPress={() => resume(hub.study.open!)}
            />
          ) : null}
          {hub.study.due > 0 ? (
            <DueRow
              ho={ho}
              accent={ho.blue}
              accentSoft={ho.blueSoft}
              n={hub.study.due}
              testID="hub-study-due"
              onPress={() => playDue(null)}
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View
              style={{ borderRadius: 999, backgroundColor: hub.study.open ? ho.surface2 : ho.blue }}
            >
              <PillButton
                ho={ho}
                tone={hub.study.open ? 'plain' : 'play'}
                icon="play"
                label={t('fchub.gioca')}
                testID="hub-study-play"
                onPress={() => router.push('/fc-history')}
              />
            </View>
            <PillButton
              ho={ho}
              tone="plain"
              icon="plus"
              label={t('fchub.nuova_carta')}
              testID="hub-study-new"
              onPress={() => router.push('/fc-insert')}
            />
          </View>
        </View>

        <View testID="hub-vocab" style={card}>
          {veil(ho.orangeSoft)}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingBottom: 12 }}>
            {hub.courses.length ? (
              <View style={{ flexDirection: 'row', paddingRight: 4 }}>
                {hub.courses.slice(0, 3).map((c, i) => (
                  <View key={c.uuid} style={{ marginLeft: i ? -14 : 0 }}>
                    <Flag lang={c.learnLang} size={44} ring={ho.surface} shadow />
                  </View>
                ))}
              </View>
            ) : (
              tile(ho.orange, 'globe')
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[{ color: ho.text }, hoTitle(ho, 21)]}>{t('fchub.lingue')}</Text>
              <Text
                style={{ color: ho.text2, fontSize: 13.5, fontWeight: '500' }}
                numberOfLines={1}
              >
                {hub.courses.length
                  ? hub.courses
                      .slice(0, 3)
                      .map((c) => c.name)
                      .join(', ') + (hub.courses.length > 3 ? ` +${hub.courses.length - 3}` : '')
                  : t('fchub.lingue_sub_vuoto')}
              </Text>
            </View>
          </View>
          {hub.courses.length ? (
            <>
              {stats([
                [
                  hub.courses.length,
                  t(hub.courses.length === 1 ? 'fchub.lingua' : 'fchub.lingue_min'),
                ],
                [hub.vocab.words, t(hub.vocab.words === 1 ? 'fchub.parola' : 'fchub.parole')],
                [
                  `${hub.vocab.words ? Math.round((hub.vocab.known / hub.vocab.words) * 100) : 0}%`,
                  t('fchub.imparate'),
                ],
              ])}
              {bar(
                hub.vocab.words ? Math.round((hub.vocab.known / hub.vocab.words) * 100) : 0,
                ho.orange,
              )}
              <View style={{ gap: 12 }}>
                {hub.courses.map((c) => (
                  <CourseRow
                    key={c.uuid}
                    ho={ho}
                    c={c}
                    onOpen={() => router.push({ pathname: '/lang-course', params: { id: c.uuid } })}
                    onPlay={() =>
                      router.push({ pathname: '/fc-history', params: { course: c.uuid } })
                    }
                    onMore={() =>
                      router.push({ pathname: '/languages', params: { options: c.uuid } })
                    }
                    onNew={() => router.push({ pathname: '/lang-course', params: { id: c.uuid } })}
                    onResume={resume}
                    onDue={playDue}
                  />
                ))}
              </View>
            </>
          ) : null}
          {hub.courses.length ? (
            // .course-add: un tasto largo tratteggiato in arancio sotto le lingue
            <Pressable
              testID="hub-add-language"
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/languages', params: { add: '1' } })}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: 11,
                marginTop: 12,
                borderRadius: 16,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: hexA(ho.orange, 0.45),
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <HoIcon name="plus" size={16} color={ho.orange} sw={2.6} />
              <Text style={{ color: ho.orange, fontSize: 14.5, fontWeight: '700' }}>
                {t('fchub.aggiungi_lingua')}
              </Text>
            </Pressable>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <View style={{ borderRadius: 999, backgroundColor: ho.orange }}>
                <PillButton
                  ho={ho}
                  tone="play"
                  icon="plus"
                  label={t('fchub.aggiungi_lingua')}
                  testID="hub-add-language"
                  onPress={() => router.push({ pathname: '/languages', params: { add: '1' } })}
                />
              </View>
            </View>
          )}
        </View>

        <View testID="hub-today" style={{ ...card, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            <Pressable
              testID="hub-goal"
              accessibilityRole="button"
              accessibilityLabel={t('fchub.cambia_obiettivo')}
              onPress={() => setGoalOpen(true)}
              style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }}
            >
              <View style={{ position: 'absolute', top: 0, left: 0 }}>
                <Svg width={112} height={112} viewBox="0 0 108 108">
                  <Circle cx={54} cy={54} r={r} fill="none" stroke={ho.surface2} strokeWidth={10} />
                  <Circle
                    cx={54}
                    cy={54}
                    r={r}
                    fill="none"
                    stroke={pctToday >= 100 ? ho.green : ho.blue}
                    strokeWidth={10}
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - pctToday / 100)}
                    transform="rotate(-90 54 54)"
                  />
                </Svg>
              </View>
              <Text
                testID="hub-today-n"
                style={{
                  color: ho.text,
                  fontSize: 30,
                  lineHeight: 30,
                  fontWeight: '800',
                  letterSpacing: -0.9,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {hub.today}
              </Text>
              <Text style={{ color: ho.text2, fontSize: 12, fontWeight: '600', marginTop: 3 }}>
                {t('fchub.su_n', { n: hub.goal })}
              </Text>
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: hub.numbers.streak > 0 ? ho.orangeSoft : ho.surface2,
                  }}
                >
                  <HoIcon
                    name="flame"
                    size={19}
                    color={hub.numbers.streak > 0 ? ho.orange : ho.text3}
                    sw={1.6}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[{ color: ho.text }, hoTitle(ho, 20)]}>{hub.numbers.streak}</Text>
                  <Text style={{ color: ho.text2, fontSize: 12.5 }}>
                    {t(hub.numbers.streak === 1 ? 'fchub.giorno_di_fila' : 'fchub.giorni_di_fila')}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: ho.greenSoft,
                  }}
                >
                  <HoIcon name="target" size={19} color={ho.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[{ color: ho.text }, hoTitle(ho, 20)]}>{hub.numbers.accuracy}%</Text>
                  <Text style={{ color: ho.text2, fontSize: 12.5 }}>
                    {t('fchub.precisione_30')}
                  </Text>
                </View>
              </View>
            </View>
          </View>
          <View
            style={{
              flexDirection: 'row',
              gap: 8,
              paddingTop: 12,
              borderTopWidth: 0.5,
              borderTopColor: ho.hair,
            }}
          >
            {hub.numbers.week.map((w) => {
              const dow = new Date(`${w.day}T12:00:00Z`).getUTCDay();
              const isToday = w.day === today;
              return (
                <View key={w.day} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <View
                    style={{
                      width: '100%',
                      maxWidth: 26,
                      height: 46,
                      borderRadius: 8,
                      backgroundColor: ho.surface2,
                      justifyContent: 'flex-end',
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      testID={`hub-week-${w.day}`}
                      style={{
                        height: `${Math.round((w.n / maxWeek) * 100)}%`,
                        borderRadius: 8,
                        backgroundColor: ho.blue,
                        opacity: isToday ? 1 : 0.55,
                      }}
                    />
                  </View>
                  <Text
                    style={{
                      color: isToday ? ho.blue : ho.text3,
                      fontSize: 11,
                      fontWeight: '700',
                      textTransform: 'uppercase',
                    }}
                  >
                    {t(`dashboard.${letters[(dow + 6) % 7]}`)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <LearnedCard
          db={services.db}
          today={today}
          lang={i18n.language}
          study={hub.study.known}
          vocab={hub.courses.length ? hub.vocab.known : null}
        />
      </ScrollView>
      <GoalSheet
        visible={goalOpen}
        goal={hub.goal}
        onClose={() => setGoalOpen(false)}
        onSave={(n) => {
          if (services.study.setGoal(n)) changed();
          setGoalOpen(false);
        }}
      />
    </View>
  );
}
