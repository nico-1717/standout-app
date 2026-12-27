import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Text } from '@/ui/CappedText';

import { withAlpha } from './colors';
import type { Insights } from './repo';
import { shortTime } from './times';

const PIE_C = 2 * Math.PI * 34;
const GAP = 12;
/** the neighbour card peeks out on both sides (width: calc(100% - 60px) on the website) */
const PEEK = 30;
const AUTO_MS = 5000;
const IDLE_MS = 6000;

/** Hours on the week's ruler, four characters at most (phOreCompatte). */
function compactHours(secs: number): string {
  const h = secs / 3600;
  if (h >= 10) return `${Math.round(h)}h`;
  if (h >= 1) return `${Math.round(h * 10) / 10}h`;
  return `${Math.round(secs / 60)}m`;
}

/**
 * The overview on top of the history (.ph-insights): six cards to swipe, day, week, month, today, best hours and the project of the
 * week. They move on by themselves every five seconds until touched, and never end: a copy of the last card stands before the first
 * and one of the first after the last. Always the whole picture, whatever the filter below.
 */
export function InsightsCarousel(p: {
  ins: Insights;
  today: string;
  nameOf: (uuid: string | null) => string | null;
  colorOf: (uuid: string | null) => string;
}) {
  const win = useWindowDimensions();
  const [width, setWidth] = useState(win.width);
  const reduce = useReducedMotion();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = useRef(1);
  const [dot, setDot] = useState(0);
  const auto = useRef<ReturnType<typeof setInterval> | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const th = useTheme();

  const cardW = width - PEEK * 2;
  const step = cardW + GAP;
  const height = Math.round(win.height * 0.45);
  const cards = [DayCard, WeekCard, MonthCard, TodayCard, HoursCard, ProjectCard];
  const n = cards.length;

  const stop = useCallback(() => {
    if (auto.current) clearInterval(auto.current);
    if (idle.current) clearTimeout(idle.current);
    auto.current = null;
    idle.current = null;
  }, []);
  const go = useCallback(() => {
    stop();
    if (reduce) return;
    auto.current = setInterval(() => {
      at.current += 1;
      ref.current?.scrollTo({ x: at.current * step, animated: true });
    }, AUTO_MS);
  }, [reduce, step, stop]);
  useEffect(() => {
    go();
    return stop;
  }, [go, stop]);

  /** Come to rest: on a copy, jump without animation to the real card, which looks the same. */
  const settle = (x: number) => {
    let i = Math.round(x / step);
    if (i <= 0) i = n;
    else if (i >= n + 1) i = 1;
    if (Math.abs(x - i * step) > 1) ref.current?.scrollTo({ x: i * step, animated: false });
    at.current = i;
    setDot(i - 1);
  };

  const order = [n - 1, ...cards.keys(), 0];
  return (
    <View testID="ins-carousel" onLayout={(e) => setWidth(e.nativeEvent.layout.width || win.width)}>
      <ScrollView
        ref={ref}
        testID="ins-track"
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        // the first real card: before it stands the copy of the last
        contentOffset={{ x: step, y: 0 }}
        onContentSizeChange={() => ref.current?.scrollTo({ x: at.current * step, animated: false })}
        contentContainerStyle={{ paddingHorizontal: PEEK, gap: GAP }}
        onScrollBeginDrag={stop}
        onScrollEndDrag={() => {
          if (idle.current) clearTimeout(idle.current);
          idle.current = setTimeout(go, IDLE_MS);
        }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
      >
        {order.map((c, i) => {
          const CardOf = cards[c]!;
          const copy = i === 0 || i === order.length - 1;
          return (
            <View
              key={i}
              accessibilityElementsHidden={copy}
              importantForAccessibility={copy ? 'no-hide-descendants' : 'auto'}
              style={{
                width: cardW,
                height,
                borderRadius: 16,
                backgroundColor: th.surface2,
                paddingTop: 16,
                paddingHorizontal: 18,
                paddingBottom: 18,
                gap: 4,
                overflow: 'hidden',
              }}
            >
              <CardOf {...p} id={copy ? null : 'ins'} />
            </View>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 9 }}>
        {cards.map((_, i) => (
          <View
            key={i}
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: i === dot ? th.brand : th.hairline2,
              transform: [{ scale: i === dot ? 1.35 : 1 }],
            }}
          />
        ))}
      </View>
    </View>
  );
}

interface CardProps {
  ins: Insights;
  today: string;
  nameOf: (uuid: string | null) => string | null;
  colorOf: (uuid: string | null) => string;
  /** prefix of the testIDs; null on the two copies */
  id: string | null;
}

function Frame({ label, children }: { label: string; children: ReactNode }) {
  const th = useTheme();
  return (
    <>
      <Text
        style={{
          color: th.text2,
          fontSize: 12,
          fontWeight: '800',
          letterSpacing: 0.5,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </Text>
      <View
        style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 8 }}
      >
        {children}
      </View>
    </>
  );
}

function Empty({ text }: { text: string }) {
  const th = useTheme();
  return <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center' }}>{text}</Text>;
}

function Caption({ text, testID }: { text: string; testID?: string }) {
  const th = useTheme();
  return (
    <Text
      testID={testID}
      numberOfLines={1}
      style={{ color: th.text2, fontSize: 13, fontWeight: '700', textAlign: 'center' }}
    >
      {text}
    </Text>
  );
}

const tid = (p: CardProps, name: string) => (p.id ? `${p.id}-${name}` : undefined);

function DayCard(p: CardProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const rows = p.ins.todayProjects;
  const total = rows.reduce((n, r) => n + r.secs, 0);
  const label = t('pomodoro.storico_panoramica_giorno');
  if (!total)
    return (
      <Frame label={label}>
        <Empty text={t('pomodoro.storico_oggi_vuoto')} />
      </Frame>
    );
  const arcs = rows.map((r, i) => ({
    key: r.uuid ?? 'none',
    color: p.colorOf(r.uuid),
    len: PIE_C * (r.secs / total),
    from: PIE_C * (rows.slice(0, i).reduce((n, x) => n + x.secs, 0) / total),
  }));
  const first = p.nameOf(rows[0]!.uuid) ?? t('pomodoro.storico_nessun_progetto');
  const caption =
    rows.length > 1
      ? t('pomodoro.storico_torta_e_altri', { progetto: first, n: rows.length - 1 })
      : first;
  return (
    <Frame label={label}>
      <View
        testID={tid(p, 'pie')}
        accessible
        accessibilityLabel={`${caption} · ${shortTime(total)}`}
        style={{ width: '60%', maxWidth: 190, aspectRatio: 1 }}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 80 80"
          style={{ transform: [{ rotate: '-90deg' }] }}
        >
          <Circle cx={40} cy={40} r={34} fill="none" stroke={th.hairline} strokeWidth={5} />
          {arcs.map((a) => (
            <Circle
              key={a.key}
              cx={40}
              cy={40}
              r={34}
              fill="none"
              stroke={a.color}
              strokeWidth={5}
              strokeDasharray={`${a.len} ${PIE_C - a.len}`}
              strokeDashoffset={-a.from}
            />
          ))}
        </Svg>
        <View
          style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: th.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 }}>
            {shortTime(total)}
          </Text>
        </View>
      </View>
      <Caption testID={tid(p, 'pie-caption')} text={caption} />
    </Frame>
  );
}

function WeekCard(p: CardProps) {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const max = Math.max(0, ...p.ins.week.map((d) => d.secs));
  const label = t('pomodoro.storico_panoramica_settimana');
  if (!max)
    return (
      <Frame label={label}>
        <Empty text={t('pomodoro.storico_settimana_vuota')} />
      </Frame>
    );
  const weekday = (day: string) =>
    new Date(`${day}T12:00:00`)
      .toLocaleDateString(i18n.language || 'it', { weekday: 'short' })
      .replace('.', '');
  const ruler = { color: th.text3, fontSize: 10, fontWeight: '700', textAlign: 'right' } as const;
  return (
    <Frame label={label}>
      <View style={{ flex: 1, flexDirection: 'row', gap: 12, alignSelf: 'stretch' }}>
        <View style={{ justifyContent: 'space-between', paddingBottom: 22 }}>
          <Text style={ruler}>{compactHours(max)}</Text>
          <Text style={ruler}>{compactHours(max / 2)}</Text>
          <Text style={ruler}>0</Text>
        </View>
        <View style={{ flex: 1, flexDirection: 'row', gap: 7 }}>
          {p.ins.week.map((d) => (
            <View
              key={d.day}
              accessible
              accessibilityLabel={`${weekday(d.day)}: ${shortTime(d.secs)}`}
              style={{ flex: 1, alignItems: 'center' }}
            >
              <View style={{ flex: 1, alignSelf: 'stretch', justifyContent: 'flex-end' }}>
                <View
                  testID={tid(p, `bar-${d.day}`)}
                  style={{
                    height: `${Math.max(1.5, (d.secs / max) * 100)}%`,
                    width: '100%',
                    maxWidth: 26,
                    alignSelf: 'center',
                    borderRadius: 5,
                    overflow: 'hidden',
                    flexDirection: 'column-reverse',
                    backgroundColor: th.hairline,
                  }}
                >
                  {(p.ins.weekProjects[d.day] ?? []).map((x) => (
                    <View
                      key={x.uuid ?? 'none'}
                      style={{ flex: x.secs / d.secs, backgroundColor: p.colorOf(x.uuid) }}
                    />
                  ))}
                </View>
              </View>
              <Text
                numberOfLines={1}
                style={{
                  height: 22,
                  lineHeight: 22,
                  color: d.day === p.today ? th.brand : th.text3,
                  fontSize: 10.5,
                  fontWeight: d.day === p.today ? '800' : '700',
                  textTransform: 'uppercase',
                }}
              >
                {weekday(d.day)}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </Frame>
  );
}

function MonthCard(p: CardProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const label = t('pomodoro.storico_panoramica_mese');
  const max = Math.max(0, ...Object.values(p.ins.month).map((d) => d.secs));
  if (!max)
    return (
      <Frame label={label}>
        <Empty text={t('pomodoro.storico_mese_vuoto')} />
      </Frame>
    );
  const [y, m] = p.today.split('-').map(Number);
  const days = new Date(y!, m!, 0).getDate();
  const lead = (new Date(y!, m! - 1, 1).getDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from(
      { length: days },
      (_, i) => `${p.today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`,
    ),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return (
    <Frame label={label}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={shortTime(Object.values(p.ins.month).reduce((n, d) => n + d.secs, 0))}
        style={{ width: '100%', maxWidth: 230, gap: 5 }}
      >
        {weeks.map((w, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 5 }}>
            {w.map((day, j) => {
              const v = day ? p.ins.month[day] : undefined;
              return (
                <View
                  key={day ?? `e${j}`}
                  style={{
                    flex: 1,
                    aspectRatio: 1,
                    borderRadius: 4,
                    overflow: 'hidden',
                    backgroundColor: day ? th.hairline : 'transparent',
                    borderWidth: day === p.today ? 1.5 : 0,
                    borderColor: th.brand,
                  }}
                >
                  {v ? (
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: withAlpha(th.brand, Math.max(0.16, v.secs / max)),
                      }}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </Frame>
  );
}

function TodayCard(p: CardProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const { today, yesterday, streak } = p.ins;
  const diff = today.n - yesterday.n;
  return (
    <>
      <Frame label={t('pomodoro.storico_panoramica_oggi')}>
        {today.n ? (
          <>
            <Text
              testID={tid(p, 'today')}
              style={{ color: th.text, fontSize: 52, fontWeight: '800', letterSpacing: -1.5 }}
            >
              {today.n}
            </Text>
            <Caption testID={tid(p, 'today-time')} text={shortTime(today.secs)} />
            <Text
              style={{
                color: diff > 0 ? th.green : diff < 0 ? th.red : th.text3,
                fontSize: 13.5,
                fontWeight: '700',
              }}
            >
              {diff > 0
                ? t('pomodoro.storico_oggi_in_piu', { n: diff })
                : diff < 0
                  ? t('pomodoro.storico_oggi_in_meno', { n: -diff })
                  : t('pomodoro.storico_uguale_a_ieri')}
            </Text>
          </>
        ) : (
          <Empty text={t('pomodoro.storico_oggi_vuoto')} />
        )}
      </Frame>
      {streak > 0 ? (
        <Text
          testID={tid(p, 'streak')}
          style={{
            color: th.text2,
            fontSize: 12.5,
            fontWeight: '600',
            textAlign: 'center',
            paddingTop: 10,
            borderTopWidth: 0.5,
            borderTopColor: th.hairline,
          }}
        >
          🔥 <Text style={{ color: th.text, fontWeight: '800' }}>{streak}</Text>{' '}
          {t(
            streak === 1
              ? 'pomodoro.storico_serie_unita_uno'
              : 'pomodoro.storico_serie_unita_altri',
          )}
        </Text>
      ) : null}
    </>
  );
}

function HoursCard(p: CardProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const label = t('pomodoro.storico_panoramica_ora_top');
  const max = Math.max(0, ...p.ins.hours);
  const top = p.ins.topHour;
  if (!max || top === null)
    return (
      <Frame label={label}>
        <Empty text={t('pomodoro.storico_ora_top_vuoto')} />
      </Frame>
    );
  const oclock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return (
    <Frame label={label}>
      <View
        style={{
          flex: 1,
          alignSelf: 'stretch',
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 3,
        }}
      >
        {p.ins.hours.map((v, h) => (
          <View
            key={h}
            style={{
              flex: 1,
              height: `${Math.max(1.5, (v / max) * 100)}%`,
              borderRadius: 2,
              backgroundColor: h === top ? th.brand : th.hairline,
            }}
          />
        ))}
      </View>
      <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' }}>
        {['00', '06', '12', '18', '24'].map((h) => (
          <Text key={h} style={{ color: th.text3, fontSize: 9.5, fontWeight: '700' }}>
            {h}
          </Text>
        ))}
      </View>
      <Caption text={`${oclock(top)}–${oclock(top + 1)}`} />
    </Frame>
  );
}

function ProjectCard(p: CardProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const w = p.ins.weekProject;
  return (
    <Frame label={t('pomodoro.storico_panoramica_progetto_settimana')}>
      {w ? (
        <>
          <View
            style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.colorOf(w.uuid) }}
          />
          <Text style={{ color: th.text, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
            {p.nameOf(w.uuid) ?? ''}
          </Text>
          <Caption text={shortTime(w.secs)} />
        </>
      ) : (
        <Empty text={t('pomodoro.storico_progetto_settimana_vuoto')} />
      )}
    </Frame>
  );
}
