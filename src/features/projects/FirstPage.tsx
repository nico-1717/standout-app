import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { dotsShown, isDone, type Family } from './family';
import type { Project } from './logic';
import { hm, mix, nameColor, tint, wave } from './look';
import { BigName, PjGlyph, PlayRound, PointDot, pointX, usePj, WaveView, type Pj } from './PjLook';

/** the space at the sides of the page */
const EDGE = 20;
const WAVE_H = 146;
const WAVE_BELOW = 46;
const NOTHING: number[] = new Array<number>(12).fill(0);

export interface FirstPageData {
  family: Family;
  roots: Project[];
  /** the seconds of every project, with its sub-projects */
  totals: ReadonlyMap<string, number>;
  weeks: ReadonlyMap<string, number[]>;
  /** studied or not, the last seven days */
  days: ReadonlyMap<string, boolean[]>;
  /** the favourites in their order */
  favourites: Project[];
}

/** The box of the star button, for the window that opens from it. */
export type Anchor = { x: number; y: number; w: number; h: number };

/**
 * The first page of the Projects, as on the website (prima.js): the big project with its wave cut into its sub-projects and the
 * point where it has got, the favourites as pills that start with a tap, and every project with its own wave.
 */
export function FirstPage(
  p: FirstPageData & {
    first: string | null;
    onOpen: (id: string) => void;
    onStart: (id: string) => void;
    onToggle: (id: string) => void;
    onStar: (from: Anchor) => void;
    onNew: () => void;
    /** where the name of a new project is written, at the end of the page */
    adding?: ReactNode;
  },
) {
  const c = usePj();
  const { t } = useTranslation();
  const win = useWindowDimensions().width;
  const [measured, setW] = useState(0);
  const W = measured || win;
  const star = useRef<ComponentRef<typeof View>>(null);
  const [bubble, setBubble] = useState<{
    id: string;
    top: number;
    x: number;
    todo: boolean;
  } | null>(null);
  const add = p.adding ?? (
    <Pressable
      testID="proj-new-line"
      accessibilityRole="button"
      onPress={p.onNew}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 10,
        minHeight: 52,
        marginTop: 12,
        marginHorizontal: EDGE,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <PjGlyph name="plus" color={c.link} size={18} width={2.4} />
      <Text style={{ color: c.link, fontSize: 16, fontWeight: '700' }}>{t('prima.nuovo')}</Text>
    </Pressable>
  );
  if (!p.roots.length) {
    return (
      <View testID="first-page">
        <Text
          style={{
            marginTop: 14,
            marginHorizontal: EDGE,
            color: c.t,
            fontSize: 17,
            fontWeight: '700',
          }}
        >
          {t('progetti.nessun_progetto_ancora')}
        </Text>
        <Text style={{ marginTop: 4, marginHorizontal: EDGE, color: c.t2, fontSize: 15 }}>
          {t('progetti.crea_il_tuo_primo_progetto')}
        </Text>
        {add}
      </View>
    );
  }
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width) || 0)} testID="first-page">
      <Slides
        {...p}
        c={c}
        W={W}
        onMove={() => setBubble(null)}
        onBubble={(b) =>
          setBubble((cur) => (cur && cur.id === b.id && cur.todo === b.todo ? null : b))
        }
      />
      <Label
        c={c}
        right={
          <Pressable
            ref={star}
            testID="fav-star"
            accessibilityRole="button"
            accessibilityLabel={t('prima.preferiti')}
            onPress={() => {
              haptic.tap();
              setBubble(null);
              anchorOf(star.current, { x: W - 54, y: 400, w: 48, h: 44 }, p.onStar);
            }}
            style={btn48}
          >
            <PjGlyph name="star" color={c.star} size={21} width={1.6} fill />
          </Pressable>
        }
      >
        {t('prima.preferiti')}
      </Label>
      {p.favourites.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: EDGE, paddingTop: 4 }}
        >
          {p.favourites.map((f) => (
            <Pill
              key={f.uuid}
              f={f}
              days={p.days.get(f.uuid)}
              c={c}
              onOpen={p.onOpen}
              onStart={p.onStart}
            />
          ))}
        </ScrollView>
      ) : (
        <Text style={{ marginHorizontal: EDGE, marginVertical: 6, color: c.t2, fontSize: 15 }}>
          {t('prima.nessun_pref')}
        </Text>
      )}
      <Label
        c={c}
        top={16}
        right={
          <Pressable
            testID="proj-new-plus"
            accessibilityRole="button"
            accessibilityLabel={t('prima.nuovo')}
            onPress={() => {
              haptic.tap();
              p.onNew();
            }}
            style={btn48}
          >
            <PjGlyph name="plus" color={c.link} size={20} width={2.4} />
          </Pressable>
        }
      >
        {t('prima.tutti')}
      </Label>
      <View style={{ gap: 13, paddingHorizontal: EDGE }}>
        {p.roots.map((r) => (
          <ProjectRow key={r.uuid} r={r} W={W - 2 * EDGE} c={c} {...p} />
        ))}
      </View>
      {add}
      {bubble ? (
        <>
          <Pressable
            testID="bubble-out"
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            onPress={() => setBubble(null)}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: -400, zIndex: 19 }}
          />
          <Bubble key={`${bubble.id}${bubble.todo}`} {...p} at={bubble} W={W} c={c} />
        </>
      ) : null}
    </View>
  );
}

/** Where a button is on the screen; `guess` when it cannot be measured. */
function anchorOf(
  view: ComponentRef<typeof View> | null,
  guess: Anchor,
  give: (a: Anchor) => void,
) {
  let known = false;
  view?.measureInWindow((x, y, w, h) => {
    known = true;
    give({ x, y, w, h });
  });
  if (!known) give(guess);
}

const btn48 = {
  width: 48,
  height: 44,
  marginVertical: -4,
  marginRight: -14,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

function Label({
  children,
  right,
  top = 4,
  c,
}: {
  children: string;
  right: ReactNode;
  top?: number;
  c: Pj;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 36,
        marginTop: top,
        paddingHorizontal: EDGE,
      }}
    >
      <Text accessibilityRole="header" style={{ color: c.t3, fontSize: 13.5, fontWeight: '700' }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

/* ---------------- the big project ---------------- */

type SlideProps = FirstPageData & {
  c: Pj;
  W: number;
  onOpen: (id: string) => void;
  onStart: (id: string) => void;
  onBubble: (b: { id: string; top: number; x: number; todo: boolean }) => void;
};

function Slides(p: SlideProps & { first: string | null; onMove: () => void }) {
  const { roots, W } = p;
  const strip = useRef<ScrollViewInstance>(null);
  const [now, setNow] = useState(() =>
    Math.max(
      0,
      roots.findIndex((r) => r.uuid === p.first),
    ),
  );
  const at = Math.min(now, roots.length - 1);
  // where the strip starts: it must not follow `at`, or the strip would jump under the finger
  const [start] = useState(at);
  useEffect(() => {
    strip.current?.scrollTo({ x: at * W, animated: false });
    // only when the page gets wider or narrower
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W]);
  // a name on two lines makes its slide higher: the strip takes the height of the one looked at
  const heights = useRef(new Map<string, number>());
  const [seen, setSeen] = useState(0);
  const h = useSharedValue(0);
  const fit = useAnimatedStyle(() => (h.get() > 0 ? { height: h.get() } : {}));
  const measure = (id: string, height: number, first: boolean) => {
    heights.current.set(id, height);
    if (id === roots[at]?.uuid) {
      h.set(first || h.get() === 0 ? height : withTiming(height, { duration: 250 }));
      setSeen(height);
    }
  };
  const go = (i: number) => {
    if (i === at) return;
    setNow(i);
    p.onMove();
    const height = heights.current.get(roots[i]?.uuid ?? '');
    if (height) {
      h.set(withTiming(height, { duration: 250 }));
      setSeen(height);
    }
  };
  return (
    <>
      <Animated.View style={[{ overflow: 'hidden' }, fit]}>
        <ScrollView
          ref={strip}
          testID="proj-slides"
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * W, y: 0 }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const i = Math.round(e.nativeEvent.contentOffset.x / W);
            if (i >= 0 && i < roots.length) go(i);
          }}
          contentContainerStyle={{ alignItems: 'flex-start' }}
        >
          {roots.map((r) => (
            <View
              key={r.uuid}
              onLayout={(e) =>
                measure(
                  r.uuid,
                  Math.round(e.nativeEvent.layout.height),
                  !heights.current.has(r.uuid),
                )
              }
              style={{ width: W }}
            >
              <Big {...p} r={r} top={(r.uuid === roots[at]?.uuid ? seen : 0) + 9} />
            </View>
          ))}
        </ScrollView>
      </Animated.View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', minHeight: 34 }}>
        {dotsShown(roots.length, at).map((i) => (
          <Pressable
            key={roots[i]!.uuid}
            testID={`proj-dot-${i}`}
            accessibilityRole="button"
            accessibilityLabel={roots[i]!.name}
            accessibilityState={{ selected: i === at }}
            onPress={() => {
              strip.current?.scrollTo({ x: i * W, animated: true });
              go(i);
            }}
            style={{ minWidth: 15, height: 34, alignItems: 'center', justifyContent: 'center' }}
          >
            <View
              style={{
                width: i === at ? 22 : 8,
                height: 8,
                marginHorizontal: i === at ? 3 : 0,
                borderRadius: 4,
                backgroundColor: i === at ? roots[i]!.color : 'rgba(120,120,128,.36)',
              }}
            />
          </Pressable>
        ))}
      </View>
    </>
  );
}

function Big(p: SlideProps & { r: Project; top: number }) {
  const { r, W, c, family } = p;
  const { t } = useTranslation();
  const weeks = p.weeks.get(r.uuid) ?? NOTHING;
  const kids = family.children(r.uuid);
  const done = kids.filter(isDone).length;
  const at = family.progress(r.uuid);
  const y = useMemo(() => wave(weeks, W, WAVE_H, WAVE_BELOW, at).y, [weeks, W, at]);
  const secs = p.totals.get(r.uuid) ?? 0;
  const week = weeks[11] ?? 0;
  const soft = c.dark ? '#B9C4D6' : '#4A5568';
  const cut = c.dark ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.7)';
  const x = pointX(W, at, 14);
  const next = kids[done];
  const rest = kids.length - done - 1;
  const doneText = t('prima.fatti', { n: done });
  const doneW = 40 + doneText.length * 8;
  const from = Math.max(at * W + 14, done ? doneW : 18);
  const right = from > W * 0.62;
  return (
    <View testID={`proj-big-${r.uuid}`}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingHorizontal: EDGE,
          paddingTop: 4,
          paddingBottom: 8,
        }}
      >
        <Pressable
          testID={`proj-big-open-${r.uuid}`}
          accessibilityRole="button"
          accessibilityLabel={r.name}
          onPress={() => p.onOpen(r.uuid)}
          style={{ flex: 1 }}
        >
          <BigName name={r.name} color={nameColor(r.color, c.dark)} room={W - 2 * EDGE - 70} />
          <Text style={{ marginTop: 3, color: c.t2, fontSize: 14.5, fontWeight: '600' }}>
            {secs
              ? week
                ? t('prima.in_tutto_sett', { a: hm(secs), b: hm(week) })
                : t('prima.in_tutto', { a: hm(secs) })
              : t('prima.mai')}
          </Text>
        </Pressable>
        <PlayRound
          testID={`proj-big-start-${r.uuid}`}
          color={r.color}
          size={56}
          label={t('prima.avvia', { n: r.name })}
          onPress={() => p.onStart(r.uuid)}
        />
      </View>
      <View style={{ height: WAVE_H, overflow: 'hidden' }}>
        <Pressable
          accessible={false}
          onPress={() => p.onOpen(r.uuid)}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
        <WaveView
          weeks={weeks}
          w={W}
          h={WAVE_H}
          below={WAVE_BELOW}
          at={at}
          color={r.color}
          stroke={2.6}
        />
        {kids.length && kids.length <= 5
          ? kids.map((k, i) => {
              const lit = isDone(k) || isDone(r);
              return (
                <Pressable
                  key={k.uuid}
                  testID={`proj-piece-${k.uuid}`}
                  accessibilityRole="button"
                  onPress={() => p.onOpen(k.uuid)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: (i * W) / kids.length,
                    width: W / kids.length,
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    justifyContent: 'center',
                    gap: 4,
                    paddingHorizontal: 5,
                    paddingBottom: 17,
                    borderLeftWidth: i ? 1.5 : 0,
                    borderLeftColor: cut,
                  }}
                >
                  {isDone(k) ? (
                    <View style={{ marginBottom: 2 }}>
                      <PjGlyph name="ok" color={lit ? '#fff' : soft} size={13} width={3.4} />
                    </View>
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{
                      flexShrink: 1,
                      color: lit ? '#fff' : soft,
                      fontSize: 14,
                      fontWeight: lit ? '800' : '700',
                    }}
                  >
                    {k.name}
                  </Text>
                </Pressable>
              );
            })
          : null}
        {kids.length > 5 ? (
          <>
            {kids.slice(1).map((k, i) => (
              <View
                key={k.uuid}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: ((i + 1) * W) / kids.length,
                  width: 1,
                  backgroundColor: c.dark ? '#000' : '#fff',
                  opacity: kids.length < 20 ? 0.5 : 0.3,
                }}
              />
            ))}
            {done ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 18,
                  bottom: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <PjGlyph name="ok" color="#fff" size={13} width={3.4} />
                <Text style={{ color: '#fff', fontSize: 14.5, fontWeight: '800' }}>{doneText}</Text>
              </View>
            ) : null}
            {next && !isDone(r) ? (
              <Pressable
                testID={`proj-next-${next.uuid}`}
                accessibilityRole="button"
                onPress={() => p.onOpen(next.uuid)}
                style={{
                  position: 'absolute',
                  bottom: 12,
                  ...(right
                    ? { right: rest ? 92 : 18, maxWidth: W - 110 - doneW, alignItems: 'flex-end' }
                    : { left: from, maxWidth: W - from - (rest ? 96 : 18) }),
                }}
              >
                <Text
                  style={{
                    color: c.dark ? '#B9C4D6' : '#5B6675',
                    fontSize: 12.5,
                    fontWeight: '700',
                  }}
                >
                  {t('prima.prossimo')}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: c.t, fontSize: 15, lineHeight: 20, fontWeight: '800' }}
                >
                  {next.name}
                </Text>
              </Pressable>
            ) : null}
            {next && !isDone(r) && rest ? (
              <Pressable
                testID={`proj-more-${r.uuid}`}
                accessibilityRole="button"
                onPress={() => p.onBubble({ id: r.uuid, top: p.top, x: W - 46, todo: true })}
                style={{
                  position: 'absolute',
                  right: 0,
                  bottom: 0,
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingLeft: 10,
                  paddingRight: 18,
                }}
              >
                <Text style={{ color: soft, fontSize: 14, fontWeight: '700' }}>
                  {t('prima.altri', { n: rest })}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
        <Pressable
          testID={`proj-point-${r.uuid}`}
          accessibilityRole="button"
          accessibilityLabel={t('prima.n_di_m', { n: done, m: kids.length })}
          disabled={!kids.length}
          onPress={() => p.onBubble({ id: r.uuid, top: p.top, x, todo: false })}
          style={{
            position: 'absolute',
            left: x - 24,
            top: y - 24,
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PointDot color={r.color} size={20} ring={5} />
        </Pressable>
      </View>
    </View>
  );
}

/* ---------------- the bubble of the point ---------------- */

/** How much time every sub-project took: the done ones and the others, to tick from here too. */
function Bubble(
  p: FirstPageData & {
    at: { id: string; top: number; x: number; todo: boolean };
    W: number;
    c: Pj;
    onOpen: (id: string) => void;
    onToggle: (id: string) => void;
  },
) {
  const { c, at, family } = p;
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [showDone, setShowDone] = useState(false);
  const me = family.get(at.id);
  if (!me) return null;
  const secs = (k: Project) => p.totals.get(k.uuid) ?? 0;
  const byTime = (a: Project, b: Project) => secs(b) - secs(a);
  const kids = family.children(at.id);
  const yes = kids.filter(isDone).sort(byTime);
  const no = kids.filter((k) => !isDone(k)).sort(byTime);
  const list = at.todo ? no : [...yes, ...no];
  const max = Math.max(0, ...list.map(secs));
  const maxDone = yes.length ? secs(yes[0]!) : 0;
  const bg = c.dark ? '#232327' : '#FFFFFF';
  const arrow = Math.max(18, Math.min(p.W - 58, at.x - EDGE));
  const row = (k: Project, most: number) => {
    const done = isDone(k);
    const s = secs(k);
    return (
      <View
        key={k.uuid}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 46 }}
      >
        <Tick
          testID={`bubble-tick-${k.uuid}`}
          label={k.name}
          on={done}
          color={me.color}
          onPress={() => {
            haptic.select();
            p.onToggle(k.uuid);
          }}
        />
        <Pressable
          testID={`bubble-open-${k.uuid}`}
          accessibilityRole="button"
          onPress={() => p.onOpen(k.uuid)}
          style={{ flex: 1 }}
        >
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: done ? c.t2 : c.t, fontSize: 15.5, fontWeight: '700' }}
            >
              {k.name}
            </Text>
            <Text style={[num, { color: done ? c.t2 : c.t, fontSize: 14, fontWeight: '700' }]}>
              {hm(s)}
            </Text>
          </View>
          <View
            style={{
              height: 3,
              marginTop: 6,
              borderRadius: 2,
              backgroundColor: 'rgba(120,120,128,.2)',
            }}
          >
            <View
              style={{
                height: 3,
                borderRadius: 2,
                width: `${s ? Math.max(1.5, (s / most) * 100) : 0}%`,
                backgroundColor: done
                  ? me.color
                  : c.dark
                    ? mix(me.color, '#ffffff', 0.6)
                    : tint(me.color).full,
              }}
            />
          </View>
        </Pressable>
      </View>
    );
  };
  return (
    <Animated.View
      testID="proj-bubble"
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(120)}
      style={{
        position: 'absolute',
        zIndex: 20,
        top: at.top,
        left: EDGE,
        right: EDGE,
        borderRadius: 24,
        backgroundColor: bg,
        boxShadow: c.dark ? '0 18px 50px rgba(0,0,0,.75)' : '0 18px 50px rgba(0,0,0,.28)',
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: arrow - 8,
          top: -7,
          width: 16,
          height: 16,
          borderRadius: 3,
          backgroundColor: bg,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        style={{ maxHeight: Math.min(430, height * 0.6), borderRadius: 24 }}
        contentContainerStyle={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 8 }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 10,
            paddingBottom: 4,
          }}
        >
          <Text style={{ color: c.t, fontSize: 14, fontWeight: '700' }}>
            {at.todo ? t('prima.da_fare') : t('prima.n_di_m', { n: yes.length, m: kids.length })}
          </Text>
          <Text style={[num, { color: c.t2, fontSize: 13.5, fontWeight: '600' }]}>
            {at.todo ? String(no.length) : hm(p.totals.get(at.id) ?? 0)}
          </Text>
        </View>
        {list.map((k) => row(k, max))}
        {at.todo && yes.length ? (
          <>
            <Pressable
              testID="bubble-done"
              accessibilityRole="button"
              accessibilityState={{ expanded: showDone }}
              onPress={() => setShowDone(!showDone)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 11,
                minHeight: 46,
                borderTopWidth: 1,
                borderTopColor: c.line,
              }}
            >
              <TickMark on color={me.color} />
              <Text style={{ flex: 1, color: c.t2, fontSize: 15.5, fontWeight: '700' }}>
                {t('prima.fatti', { n: yes.length })}
              </Text>
              <Text style={[num, { color: c.t2, fontSize: 14, fontWeight: '700' }]}>
                {hm(yes.reduce((a, k) => a + secs(k), 0))}
              </Text>
              <View style={{ transform: [{ rotate: showDone ? '180deg' : '0deg' }] }}>
                <PjGlyph name="down" color={c.t3} size={16} width={2.4} />
              </View>
            </Pressable>
            {showDone ? yes.map((k) => row(k, maxDone)) : null}
          </>
        ) : null}
      </ScrollView>
    </Animated.View>
  );
}

const num = { fontVariant: ['tabular-nums' as const] };

function TickMark({ on, color }: { on: boolean; color: string }) {
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        borderColor: color,
        backgroundColor: on ? color : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? <PjGlyph name="ok" color="#fff" size={13} width={3.6} /> : null}
    </View>
  );
}

function Tick(p: {
  testID: string;
  label: string;
  on: boolean;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="checkbox"
      accessibilityLabel={p.label}
      accessibilityState={{ checked: p.on }}
      hitSlop={12}
      onPress={p.onPress}
    >
      <TickMark on={p.on} color={p.color} />
    </Pressable>
  );
}

/* ---------------- the favourites and the rows ---------------- */

function Pill({
  f,
  days = [],
  c,
  onOpen,
  onStart,
}: {
  f: Project;
  days?: boolean[];
  c: Pj;
  onOpen: (id: string) => void;
  onStart: (id: string) => void;
}) {
  const { t } = useTranslation();
  const k = tint(f.color);
  const seven = Array.from({ length: 7 }, (_, i) => !!days[i]);
  return (
    <Pressable
      testID={`proj-fav-${f.uuid}`}
      accessibilityRole="button"
      accessibilityLabel={`${f.name}, ${t('prima.giorni7', { n: seven.filter(Boolean).length })}`}
      onPress={() => onOpen(f.uuid)}
      style={({ pressed }) => ({
        width: 92,
        height: 112,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 5,
        borderRadius: 26,
        backgroundColor: c.dark ? k.dark : k.light,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <PlayRound
        testID={`fav-start-${f.uuid}`}
        color={f.color}
        size={34}
        label={t('prima.avvia', { n: f.name })}
        onPress={() => onStart(f.uuid)}
      />
      <View style={{ height: 29, justifyContent: 'center' }}>
        <Text
          numberOfLines={2}
          maxFontSizeMultiplier={1.15}
          style={{
            color: c.dark ? '#fff' : k.ink,
            fontSize: 12.5,
            lineHeight: 14.5,
            fontWeight: '800',
            letterSpacing: -0.25,
            textAlign: 'center',
          }}
        >
          {f.name}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {seven.map((on, i) => (
          <View
            key={i}
            style={{
              width: 5,
              height: 5,
              borderRadius: 2.5,
              backgroundColor: on
                ? c.dark
                  ? mix(f.color, '#ffffff', 0.85)
                  : k.full
                : c.dark
                  ? 'rgba(255,255,255,.22)'
                  : 'rgba(0,0,0,.14)',
            }}
          />
        ))}
      </View>
    </Pressable>
  );
}

function ProjectRow({
  r,
  W,
  c,
  family,
  totals,
  weeks: allWeeks,
  onOpen,
}: FirstPageData & { r: Project; W: number; c: Pj; onOpen: (id: string) => void }) {
  const weeks = allWeeks.get(r.uuid) ?? NOTHING;
  const at = family.progress(r.uuid);
  const y = useMemo(() => wave(weeks, W, 36, 0, at).y, [weeks, W, at]);
  const secs = totals.get(r.uuid) ?? 0;
  return (
    <Pressable
      testID={`proj-row-${r.uuid}`}
      accessibilityRole="button"
      onPress={() => onOpen(r.uuid)}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{
            flex: 1,
            color: nameColor(r.color, c.dark),
            fontSize: 31,
            lineHeight: 38,
            fontWeight: '800',
            letterSpacing: -1.4,
          }}
        >
          {r.name}
        </Text>
        <Text
          maxFontSizeMultiplier={1.15}
          style={[num, { color: c.t, fontSize: 21, fontWeight: '700', letterSpacing: -0.42 }]}
        >
          {secs ? hm(secs) : '–'}
        </Text>
      </View>
      <View style={{ height: 36 }}>
        <WaveView weeks={weeks} w={W} h={36} below={0} at={at} color={r.color} stroke={2.2} />
        <View style={{ position: 'absolute', left: pointX(W, at, 7) - 8, top: y - 8 }}>
          <PointDot color={r.color} size={16} ring={4} />
        </View>
      </View>
    </Pressable>
  );
}
