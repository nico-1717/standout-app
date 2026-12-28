import { useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { Avatar } from '@/ui/Avatar';
import { Text } from '@/ui/CappedText';

import { addDaysIso, addMonths, dayOfMonth, monthOf, weekdayOf, yearOf } from './dates';
import { LineIcon, ToolButton } from './PlannerIcons';
import type { PlannerTheme } from './plannerTheme';
import type { WxCtx } from './weather';
import { WxTag } from './WeatherUi';
import { monthGrid } from './Views';

/** `days`: tre giorni affiancati (solo nel planner). */
export type PlannerView = 'day' | 'days' | 'week' | 'month';
/** Quanti giorni affiancati. */
export const DAYS_SHOWN = 3;

export const viewName = (
  t: (k: string, o?: Record<string, unknown>) => string,
  v: PlannerView,
): string =>
  v === 'month'
    ? t('planner.mese')
    : v === 'week'
      ? t('planner.settimana_2')
      : v === 'days'
        ? t('planner.n_giorni_vista', { n: DAYS_SHOWN })
        : t('planner.giorno');

/** Sei settimane intere (il sito le disegna sempre tutte e sei, anche quando il mese ne usa cinque). */
export function sixWeeks(date: string): string[][] {
  const weeks = monthGrid(date);
  while (weeks.length < 6) {
    const last = weeks[weeks.length - 1]![6]!;
    weeks.push(Array.from({ length: 7 }, (_, i) => addDaysIso(last, i + 1)));
  }
  return weeks;
}

/** Il sito scrive il giorno della settimana per intero, in maiuscolo («SUNDAY»). */
const upper = (s: string) => s.toLocaleUpperCase();

/** La pastiglia con il numero della settimana (.pl-week): «3 SETT.». */
function WeekPill(p: { pt: PlannerTheme; n: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <Pressable
      testID="planner-week"
      accessibilityRole="button"
      accessibilityLabel={t('planner.la_settimana')}
      onPress={p.onPress}
      style={({ pressed }) => ({
        height: 29,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingLeft: 8,
        paddingRight: 9,
        borderRadius: 999,
        backgroundColor: pt.pill,
        borderWidth: 0.5,
        borderColor: pt.pillRing,
        boxShadow: '0 1px 2px rgba(0,0,0,.06)',
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Text
        testID="week-number"
        style={{
          color: pt.ink,
          fontSize: 19,
          lineHeight: 19,
          fontWeight: pt.style === 'standard' ? '700' : '400',
          fontFamily: pt.serif,
        }}
      >
        {p.n}
      </Text>
      <Text
        style={{
          color: pt.ink3,
          fontSize: 9.5,
          letterSpacing: 0.19,
          fontFamily: pt.sans,
        }}
      >
        {upper(t('planner.settimana_breve'))}
      </Text>
    </Pressable>
  );
}

/** «Vai a oggi» come un foglietto di calendario: il mese su una fascia rossa, il numero sotto (.pl-today). */
function TodayTile(p: { pt: PlannerTheme; month: string; day: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <Pressable
      testID="planner-today"
      accessibilityRole="button"
      accessibilityLabel={t('planner.vai_a_oggi')}
      onPress={p.onPress}
      style={({ pressed }) => ({
        width: 32,
        height: 33,
        borderRadius: 9,
        overflow: 'hidden',
        backgroundColor: pt.pill,
        borderWidth: 0.5,
        borderColor: pt.pillRing,
        boxShadow: '0 1px 2px rgba(0,0,0,.06)',
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <View style={{ height: 10, backgroundColor: pt.tileRed, justifyContent: 'center' }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: 6.5,
            lineHeight: 7,
            fontWeight: '700',
            letterSpacing: 0.52,
            textAlign: 'center',
          }}
        >
          {upper(p.month)}
        </Text>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text
          style={{
            color: pt.ink,
            fontSize: 15,
            lineHeight: 17,
            fontWeight: '700',
            letterSpacing: -0.3,
            fontFamily: pt.serif,
          }}
        >
          {p.day}
        </Text>
      </View>
    </Pressable>
  );
}

/** Il calendarietto del mese in piccolo (.pl-mini-static): la settimana in corso è evidenziata. */
function MiniMonth(p: {
  pt: PlannerTheme;
  date: string;
  today: string;
  week: string[];
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const weeks = sixWeeks(p.date);
  const month = monthOf(p.date);
  return (
    <Pressable
      testID="planner-mini"
      accessibilityRole="button"
      accessibilityLabel={t('planner.calendario_del_mese')}
      onPress={p.onPress}
      style={{
        width: 94,
        height: 75,
        paddingTop: 4,
        paddingBottom: 3,
        paddingHorizontal: 5,
        borderRadius: 9,
        backgroundColor: pt.pill,
        borderWidth: 0.5,
        borderColor: pt.pillRing,
        boxShadow: '0 1px 2px rgba(0,0,0,.06)',
      }}
    >
      <View style={{ flexDirection: 'row' }}>
        {weeks[0]!.map((d) => (
          <Text
            key={d}
            style={{
              width: 12,
              textAlign: 'center',
              color: pt.ink2,
              opacity: 0.7,
              fontSize: 7,
              lineHeight: 9.3,
              fontFamily: pt.sans,
            }}
          >
            {t(`planner.gs_${weekdayOf(d)}`)}
          </Text>
        ))}
      </View>
      {weeks.map((w) => (
        <View key={w[0]} style={{ flexDirection: 'row', marginTop: 0.4 }}>
          {w.map((d) => {
            const inWeek = p.week.includes(d);
            const out = monthOf(d) !== month;
            return (
              <Text
                key={d}
                style={{
                  width: 12,
                  height: 9.3,
                  textAlign: 'center',
                  borderRadius: 2,
                  overflow: 'hidden',
                  fontSize: 7,
                  lineHeight: 9.3,
                  fontWeight: d === p.today ? '600' : '400',
                  color: pt.ink2,
                  opacity: out ? 0.35 : 1,
                  backgroundColor: inWeek ? pt.accentSoft : 'transparent',
                  fontFamily: pt.sans,
                }}
              >
                {dayOfMonth(d)}
              </Text>
            );
          })}
        </View>
      ))}
    </Pressable>
  );
}

/** Il calendario a comparsa del mese (.pl-mini): si tocca un giorno e ci si va. */
export function MonthPopup(p: {
  pt: PlannerTheme;
  top: number;
  date: string;
  today: string;
  onPick: (d: string) => void;
  onMonth: (delta: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const weeks = sixWeeks(p.date);
  const month = monthOf(p.date);
  const week = weeks.find((w) => w.includes(p.date)) ?? [];
  const arrow = (delta: number, name: 'left' | 'right') => (
    <Pressable
      testID={delta < 0 ? 'mini-prev' : 'mini-next'}
      accessibilityRole="button"
      accessibilityLabel={t(delta < 0 ? 'planner.giorno_precedente' : 'planner.giorno_successivo')}
      onPress={() => p.onMonth(delta)}
      hitSlop={8}
      style={{ width: 30, height: 24, alignItems: 'center', justifyContent: 'center' }}
    >
      <LineIcon name={name} color={pt.ink2} size={18} />
    </Pressable>
  );
  return (
    <View
      testID="month-popup"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 40 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('comune.chiudi')}
        onPress={p.onClose}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View
        style={{
          position: 'absolute',
          left: 12,
          right: 12,
          top: p.top,
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 12,
          borderRadius: 22,
          backgroundColor: pt.pill,
          borderWidth: 0.5,
          borderColor: pt.fieldRing,
          boxShadow: '0 18px 40px -12px rgba(0,0,0,.45)',
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          {arrow(-1, 'left')}
          <Text style={{ color: pt.ink, fontSize: 15, fontFamily: pt.serif }}>
            {t(`planner.mese_${month}`)} {yearOf(p.date)}
          </Text>
          {arrow(1, 'right')}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          {weeks[0]!.map((d) => (
            <Text
              key={d}
              style={{
                flex: 1,
                textAlign: 'center',
                color: pt.ink3,
                fontSize: 12,
                fontFamily: pt.sans,
              }}
            >
              {t(`planner.gs_${weekdayOf(d)}`)}
            </Text>
          ))}
        </View>
        {weeks.map((w) => (
          <View key={w[0]} style={{ flexDirection: 'row', marginTop: 2 }}>
            {w.map((d) => {
              const inWeek = week.includes(d);
              const isToday = d === p.today;
              const out = monthOf(d) !== month;
              return (
                <Pressable
                  key={d}
                  testID={`mini-${d}`}
                  accessibilityRole="button"
                  onPress={() => p.onPick(d)}
                  style={{
                    flex: 1,
                    height: 31,
                    marginHorizontal: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 10,
                    backgroundColor: inWeek ? pt.accentWash : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      color: inWeek ? pt.accentInk : out ? pt.ink3 : pt.ink,
                      opacity: out && !inWeek ? 0.45 : 1,
                      fontSize: 17,
                      fontWeight: isToday ? '700' : '400',
                      fontFamily: pt.sans,
                    }}
                  >
                    {dayOfMonth(d)}
                  </Text>
                  {isToday ? (
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        width: 3,
                        height: 3,
                        borderRadius: 1.5,
                        backgroundColor: pt.accentInk,
                      }}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Il menu delle viste (.pl-viewmenu): quelle della sezione in cui si è. */
export function ViewMenu(p: {
  pt: PlannerTheme;
  left: number;
  top: number;
  view: PlannerView;
  views: readonly PlannerView[];
  onPick: (v: PlannerView) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const items = p.views.map((id) => ({ id, label: viewName(t, id) }));
  return (
    <View
      testID="view-menu"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('comune.chiudi')}
        onPress={p.onClose}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View
        accessibilityRole="menu"
        style={{
          position: 'absolute',
          left: p.left,
          top: p.top,
          minWidth: 68,
          padding: 4,
          gap: 2,
          borderRadius: 18,
          backgroundColor: pt.pill,
          borderWidth: 0.5,
          borderColor: pt.fieldRing,
          boxShadow: '0 14px 34px -10px rgba(0,0,0,.5)',
        }}
      >
        {items.map((i) => {
          const on = i.id === p.view;
          return (
            <Pressable
              key={i.id}
              testID={`mode-${i.id}`}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: on }}
              onPress={() => p.onPick(i.id)}
              style={{
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 14,
                backgroundColor: on ? pt.accentSoft : 'transparent',
              }}
            >
              <Text
                style={{
                  color: on ? pt.accentInk : pt.ink,
                  fontSize: 15,
                  fontWeight: on ? '600' : '400',
                  fontFamily: pt.sans,
                }}
              >
                {i.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** La fila dei mesi (.pl-months-bar): tre anni di mesi, quello di adesso in colore; scorre di lato. */
function MonthChips(p: { pt: PlannerTheme; date: string; onPick: (date: string) => void }) {
  const { t } = useTranslation();
  const { pt } = p;
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const base = `${p.date.slice(0, 7)}-01`;
  const items = Array.from({ length: 37 }, (_, i) => {
    const d = addMonths(base, i - 18);
    const sameYear = yearOf(d) === yearOf(base);
    return {
      d,
      on: i === 18,
      label:
        t(`planner.mese_${monthOf(d)}`).slice(0, 3) +
        (sameYear ? '' : ` ${String(yearOf(d)).slice(2)}`),
    };
  });
  return (
    <ScrollView
      ref={scroller}
      testID="months-bar"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 8 }}
      contentContainerStyle={{ gap: 6, paddingHorizontal: 2 }}
    >
      {items.map((i) => (
        <Pressable
          key={i.d}
          testID={`month-chip-${i.d.slice(0, 7)}`}
          accessibilityRole="button"
          onPress={() => p.onPick(i.d)}
          onLayout={
            i.on
              ? (e) =>
                  scroller.current?.scrollTo({
                    x: e.nativeEvent.layout.x - width / 2 + e.nativeEvent.layout.width / 2,
                    animated: false,
                  })
              : undefined
          }
          style={{
            paddingVertical: 6,
            paddingHorizontal: 14,
            borderRadius: 999,
            backgroundColor: i.on ? pt.accentSoft : pt.field,
          }}
        >
          <Text
            style={{
              color: i.on ? pt.accentInk : pt.ink2,
              fontSize: 12.5,
              fontWeight: i.on ? '500' : '400',
              fontFamily: pt.sans,
            }}
          >
            {i.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * La barra in alto del planner, come quella del sito: riga 1 (settimana, oggi, vista · impostazioni, profilo),
 * l'affermazione, riga 2 (cerca e filtro sopra il numero del giorno · mese e anno · calendarietto).
 */
export function PlannerTopbar(p: {
  pt: PlannerTheme;
  inset: number;
  date: string;
  today: string;
  weekNo: number;
  week: string[];
  view: PlannerView;
  viewLabel: string;
  letter: string;
  affirmation: string | null;
  ambient?: ReactNode;
  weather?: WxCtx;
  onViewPress: (x: number) => void;
  onToday: () => void;
  onWeek: () => void;
  onSettings: () => void;
  onAvatar: () => void;
  onSearch: () => void;
  onFilter: () => void;
  onMini: () => void;
  /** nella vista mese: il nome del mese apre/chiude la fila dei mesi, un mese scelto porta lì */
  monthsOpen?: boolean;
  onMonthName?: () => void;
  onMonthPick?: (date: string) => void;
  /** nel mese, al posto del nome: quanti mesi insieme */
  months?: ReactNode;
  onHeight?: (h: number) => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const [viewX, setViewX] = useState(0);
  const inMonth = p.view === 'month';
  const month = t(`planner.mese_${monthOf(p.today)}`);
  const standard = pt.style === 'standard';
  return (
    <View
      testID="planner-topbar"
      onLayout={(e) => p.onHeight?.(e.nativeEvent.layout.height)}
      style={{
        paddingTop: p.inset + 8,
        paddingHorizontal: 14,
        paddingBottom: 9,
        backgroundColor: pt.bar,
        borderBottomWidth: 0.5,
        borderBottomColor: pt.hair,
        overflow: 'hidden',
      }}
    >
      {p.ambient}
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 34, gap: 5 }}>
        <WeekPill pt={pt} n={p.weekNo} onPress={p.onWeek} />
        <TodayTile
          pt={pt}
          month={month.slice(0, 3)}
          day={dayOfMonth(p.today)}
          onPress={p.onToday}
        />
        <Pressable
          testID="planner-view"
          accessibilityRole="button"
          accessibilityLabel={t('planner.scegli_la_vista')}
          onLayout={(e) => setViewX(e.nativeEvent.layout.x)}
          onPress={() => p.onViewPress(viewX + 14)}
          style={({ pressed }) => ({
            height: 32,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            borderRadius: 999,
            backgroundColor: pt.pill,
            borderWidth: 0.5,
            borderColor: pt.pillRing,
            boxShadow: '0 1px 2px rgba(0,0,0,.06)',
            transform: [{ scale: pressed ? 0.96 : 1 }],
          })}
        >
          <LineIcon name="calendar" color={pt.ink} size={16} />
          <Text
            testID="view-label"
            style={{ color: pt.ink, fontSize: 13, fontWeight: '600', fontFamily: pt.sans }}
          >
            {p.viewLabel}
          </Text>
          <LineIcon name="chevDown" color={pt.ink2} size={12} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <ToolButton
          pt={pt}
          testID="planner-settings"
          label={t('planner.impostazioni')}
          onPress={p.onSettings}
        >
          <LineIcon name="gear" color={pt.ink} size={16} />
        </ToolButton>
        <Avatar
          letter={p.letter}
          label={t('app.account')}
          onPress={p.onAvatar}
          testID="planner-avatar"
        />
      </View>

      {p.affirmation ? (
        <Text
          testID="week-affirmation"
          numberOfLines={2}
          style={{
            color: pt.ink2,
            fontSize: 14,
            lineHeight: 18,
            fontWeight: '500',
            fontStyle: standard ? 'normal' : 'italic',
            fontFamily: pt.serif,
            textAlign: 'center',
            marginTop: 8,
            marginHorizontal: 2,
            marginBottom: 2,
          }}
        >
          {p.affirmation}
        </Text>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          marginTop: inMonth ? 8 : 9,
          minHeight: inMonth ? 34 : 78,
          gap: 10,
        }}
      >
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', gap: 5 }}>
            <ToolButton
              pt={pt}
              testID="planner-search"
              label={t('planner.cerca')}
              onPress={p.onSearch}
            >
              <LineIcon name="search" color={pt.ink} size={16} />
            </ToolButton>
            <ToolButton
              pt={pt}
              testID="planner-manage"
              label={`${t('planner.calendari')} · ${t('planner.categorie')}`}
              onPress={p.onFilter}
            >
              <LineIcon name="filter" color={pt.ink} size={16} />
            </ToolButton>
          </View>
          {p.view === 'days' ? (
            <Pressable
              testID="planner-day"
              accessibilityRole="button"
              onPress={p.onToday}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 5, paddingBottom: 3 }}
            >
              {[p.date, addDaysIso(p.date, DAYS_SHOWN - 1)].map((d, i) => (
                <View key={d} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 5 }}>
                  {i ? (
                    <Text style={{ color: pt.ink3, fontSize: 20, lineHeight: 28 }}>–</Text>
                  ) : null}
                  <Text
                    testID={i ? 'day-title-to' : 'day-title'}
                    style={{
                      color: pt.ink,
                      fontSize: 30,
                      lineHeight: 34,
                      fontWeight: standard ? '700' : '400',
                      letterSpacing: -1.2,
                      fontFamily: pt.serif,
                    }}
                  >
                    {dayOfMonth(d)}
                  </Text>
                  <Text
                    style={{
                      color: pt.ink2,
                      fontSize: 12,
                      lineHeight: 22,
                      fontWeight: '600',
                      fontFamily: pt.sans,
                    }}
                  >
                    {upper(t(`planner.gg_${weekdayOf(d)}`).slice(0, 3))}
                  </Text>
                </View>
              ))}
            </Pressable>
          ) : inMonth ? null : (
            <Pressable
              testID="planner-day"
              accessibilityRole="button"
              onPress={p.onToday}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}
            >
              <Text
                testID="day-title"
                style={{
                  color: pt.ink,
                  fontSize: 43,
                  // la riga più alta del carattere: con 39 la cima delle cifre veniva tagliata su iPhone
                  lineHeight: 50,
                  marginTop: -11,
                  fontWeight: standard ? '700' : '400',
                  letterSpacing: -1.5,
                  fontFamily: pt.serif,
                }}
              >
                {dayOfMonth(p.date)}
              </Text>
              {/* come sul sito: il meteo sopra e il nome del giorno sotto, così il nome si legge sempre intero */}
              <View style={{ flexShrink: 1, alignItems: 'flex-start', gap: 4, paddingBottom: 3 }}>
                {p.weather?.wx.giorni[p.date] ? (
                  <WxTag
                    pt={pt}
                    date={p.date}
                    day={p.weather.wx.giorni[p.date]}
                    today={p.date === p.today}
                    nowTemp={p.weather.nowTemp}
                    single
                    onPress={p.weather.onOpen}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={{
                    color: pt.ink2,
                    fontSize: 13,
                    fontWeight: '600',
                    letterSpacing: 0.13,
                    fontFamily: pt.sans,
                  }}
                >
                  {upper(t(`planner.gg_${weekdayOf(p.date)}`))}
                </Text>
              </View>
            </Pressable>
          )}
        </View>
        {inMonth && p.months ? (
          p.months
        ) : (
          <Pressable
            testID="planner-month-name"
            accessibilityRole="button"
            disabled={!inMonth}
            onPress={p.onMonthName}
            style={{
              alignItems: 'flex-end',
              justifyContent: 'flex-start',
              paddingTop: 1,
              marginRight: inMonth ? 10 : 0,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: pt.ink,
                fontSize: 22,
                lineHeight: 23,
                fontWeight: standard ? '700' : '400',
                letterSpacing: -0.44,
                fontFamily: pt.serif,
              }}
            >
              {t(`planner.mese_${monthOf(p.date)}`)}
            </Text>
            <Text
              style={{
                color: pt.ink3,
                fontSize: 10,
                letterSpacing: standard ? 0.1 : 2,
                fontFamily: pt.sans,
              }}
            >
              {yearOf(p.date)}
            </Text>
          </Pressable>
        )}
        {inMonth ? null : (
          <MiniMonth pt={pt} date={p.date} today={p.today} week={p.week} onPress={p.onMini} />
        )}
      </View>
      {inMonth && p.monthsOpen ? (
        <MonthChips pt={pt} date={p.date} onPick={(d) => p.onMonthPick?.(d)} />
      ) : null}
    </View>
  );
}
