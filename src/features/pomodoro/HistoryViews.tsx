import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/CappedText';
import { blend, Dot, Ic, IconBtn, TextBtn, useThin } from '@/ui/thin';

import { DayStrip, TurnDay } from './DaySwipe';
import { MonthCells, MonthNav } from './HistoryKit';
import {
  addDays,
  byDay,
  byMonth,
  byWeek,
  clock,
  dayOf,
  hoursText,
  lengthText,
  monday,
  monthEnd,
  monthStart,
  projectTree,
  slices,
  startOf,
  total,
  type ProjectNode,
  type ToCheck,
} from './historyLogic';
import { whenOf, type Words } from './historyText';
import type { Session } from './logic';

const nums = { fontVariant: ['tabular-nums' as const] };

/* ---------------- a session ---------------- */

export function SessionLine({
  s,
  x,
  picked,
  last,
  onPress,
}: {
  s: Session;
  x: Words;
  /** null = nobody is choosing */
  picked: boolean | null;
  last: boolean;
  onPress: () => void;
}) {
  const c = useThin();
  const above = x.above(s.project_uuid);
  return (
    <Pressable
      testID={`hist-row-${s.uuid}`}
      accessibilityRole={picked === null ? 'button' : 'checkbox'}
      accessibilityState={picked === null ? undefined : { checked: picked }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {picked === null ? null : (
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 1.5,
            borderColor: picked ? c.blue : c.t3,
            backgroundColor: picked ? c.blue : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {picked ? <Ic name="check" color="#fff" size={12} width={3.4} /> : null}
        </View>
      )}
      <View
        style={{
          width: 3,
          height: 32,
          borderRadius: 2,
          backgroundColor: x.color(s.project_uuid),
        }}
      />
      <View style={{ flex: 1, gap: 1 }}>
        <Text
          numberOfLines={1}
          style={{ color: s.project_uuid ? c.t : c.t3, fontSize: 15.5, fontWeight: '700' }}
        >
          {x.name(s.project_uuid)}
        </Text>
        {above ? (
          <Text numberOfLines={1} style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>
            {above}
          </Text>
        ) : null}
      </View>
      <Hours s={s} size={15.5} />
    </Pressable>
  );
}

function Hours({ s, size }: { s: Session; size: number }) {
  const c = useThin();
  return (
    <View style={{ alignItems: 'flex-end', gap: 1 }}>
      <Text style={[{ color: c.t, fontSize: size, fontWeight: '800' }, nums]}>
        {lengthText(s.duration_seconds)}
      </Text>
      <Text style={[{ color: c.t3, fontSize: 12.5, fontWeight: '600' }, nums]}>{hoursText(s)}</Text>
    </View>
  );
}

function DayHead({ label, secs, big }: { label: string; secs: number | null; big?: boolean }) {
  const c = useThin();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingTop: big ? 16 : 12,
        paddingBottom: 2,
      }}
    >
      <Text style={{ color: big ? c.t : c.t2, fontSize: big ? 17 : 13.5, fontWeight: '800' }}>
        {label}
      </Text>
      {secs === null ? null : (
        <Text style={{ color: c.t3, fontSize: big ? 15 : 13.5, fontWeight: '700' }}>
          {lengthText(secs)}
        </Text>
      )}
    </View>
  );
}

export function Nothing({ x }: { x: Words }) {
  const c = useThin();
  return (
    <Text
      testID="hist-empty"
      style={{
        paddingVertical: 34,
        paddingHorizontal: 10,
        textAlign: 'center',
        color: c.t2,
        fontSize: 14.5,
        fontWeight: '600',
      }}
    >
      {x.t('pomodoro.storico_nessuna')}
    </Text>
  );
}

export interface RowsProps {
  x: Words;
  list: Session[];
  picked: ReadonlySet<string> | null;
  onPress: (s: Session) => void;
}

function Rows({ list, x, picked, onPress }: RowsProps) {
  return (
    <View>
      {list.map((s, i) => (
        <SessionLine
          key={s.uuid}
          s={s}
          x={x}
          picked={picked ? picked.has(s.uuid) : null}
          last={i === list.length - 1}
          onPress={() => onPress(s)}
        />
      ))}
    </View>
  );
}

function AddHere({ x, onPress }: { x: Words; onPress: () => void }) {
  return (
    <TextBtn
      testID="hist-add-day"
      tone="blue"
      icon="plus"
      size={15}
      label={x.t('pomodoro.st_aggiungi_giorno')}
      onPress={onPress}
      style={{ justifyContent: 'center' }}
    />
  );
}

/* ---------------- list, by weeks ---------------- */

export function ListView(p: RowsProps & { before?: ReactNode }) {
  const { x } = p;
  const c = useThin();
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(12);
  const { weeks, months } = useMemo(
    () => ({ weeks: byWeek(p.list), months: byMonth(p.list) }),
    [p.list],
  );
  return (
    <View>
      {p.before}
      {weeks.length ? null : <Nothing x={x} />}
      {weeks.slice(0, shown).map((w, i) => {
        // the newest is open, the others closed: a tap turns one over
        const open = (i === 0) !== flipped.has(w.monday);
        const max = Math.max(1, ...w.bars);
        return (
          <View key={w.monday}>
            {w.month !== weeks[i - 1]?.month ? (
              <View
                testID={`hist-month-${w.month}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  gap: 12,
                  paddingTop: i || p.before ? 20 : 12,
                  paddingBottom: 4,
                }}
              >
                <Text
                  accessibilityRole="header"
                  style={{
                    flex: 1,
                    color: c.t,
                    fontSize: 24,
                    fontWeight: '800',
                    letterSpacing: -0.7,
                  }}
                >
                  {x.monthName(w.month)}
                </Text>
                <Text style={[{ color: c.t3, fontSize: 14, fontWeight: '600' }, nums]}>
                  {lengthText(months.get(w.month) ?? 0)}
                </Text>
              </View>
            ) : null}
            <Pressable
              testID={`hist-week-${w.monday}`}
              accessibilityRole="button"
              accessibilityLabel={`${x.week(w.monday)}, ${lengthText(w.secs)}`}
              accessibilityState={{ expanded: open }}
              onPress={() => {
                const next = new Set(flipped);
                if (!next.delete(w.monday)) next.add(w.monday);
                setFlipped(next);
              }}
              style={({ pressed }) => ({
                minHeight: 48,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text
                style={[
                  {
                    flex: 1,
                    color: open ? c.blue : c.t2,
                    fontSize: 16,
                    fontWeight: open ? '800' : '600',
                  },
                  nums,
                ]}
              >
                {x.weekDays(w.monday, w.month)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 22 }}>
                {w.bars.map((secs, k) => (
                  <View
                    key={k}
                    style={{
                      width: 5,
                      height: secs ? Math.max(4, (secs / max) * 22) : 2.5,
                      borderRadius: 2,
                      backgroundColor: !secs
                        ? blend(c.t, c.bg, 18)
                        : open
                          ? c.blue
                          : blend(c.blue, c.t3, 62),
                    }}
                  />
                ))}
              </View>
              <Text
                testID={`hist-week-total-${w.monday}`}
                style={[
                  {
                    minWidth: 74,
                    textAlign: 'right',
                    color: open ? c.t : c.t2,
                    fontSize: 16,
                    fontWeight: open ? '800' : '600',
                  },
                  nums,
                ]}
              >
                {lengthText(w.secs)}
              </Text>
            </Pressable>
            {open
              ? w.days.map((d) => (
                  <View key={d.day}>
                    <DayHead label={x.day(d.day)} secs={d.secs} />
                    <Rows {...p} list={d.rows} />
                  </View>
                ))
              : null}
          </View>
        );
      })}
      {weeks.length > shown ? (
        <TextBtn
          testID="hist-more"
          tone="blue"
          size={15}
          label={x.t('pomodoro.st_vecchie')}
          onPress={() => setShown(shown + 26)}
          style={{ justifyContent: 'center' }}
        />
      ) : null}
    </View>
  );
}

/** While searching: how many, how long, and the days one after the other. */
export function FoundView(p: RowsProps) {
  const { x } = p;
  const c = useThin();
  const [shown, setShown] = useState(60);
  if (!p.list.length) return <Nothing x={x} />;
  const days = byDay(p.list);
  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          paddingTop: 10,
        }}
      >
        <Text testID="found-count" style={{ color: c.t2, fontSize: 14, fontWeight: '700' }}>
          {x.sessions(p.list.length)}
        </Text>
        <Text style={{ color: c.blue, fontSize: 17, fontWeight: '800' }}>
          {lengthText(total(p.list))}
        </Text>
      </View>
      {days.slice(0, shown).map((d) => (
        <View key={d.day}>
          <DayHead label={x.day(d.day)} secs={d.secs} />
          <Rows {...p} list={d.rows} />
        </View>
      ))}
      {days.length > shown ? (
        <TextBtn
          testID="hist-more"
          tone="blue"
          size={15}
          label={x.t('pomodoro.storico_carica_altri')}
          onPress={() => setShown(shown + 120)}
          style={{ justifyContent: 'center' }}
        />
      ) : null}
    </View>
  );
}

/* ---------------- to check ---------------- */

export function CheckBox({
  list,
  x,
  onLink,
  onAnother,
  onConfirm,
  onEdit,
}: {
  list: ToCheck[];
  x: Words;
  onLink: (s: Session, project: string) => void;
  onAnother: (item: ToCheck) => void;
  onConfirm: (s: Session) => void;
  onEdit: (s: Session) => void;
}) {
  const c = useThin();
  const { t } = x;
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  return (
    <View
      style={
        open ? { paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: c.line } : undefined
      }
    >
      <Pressable
        testID="hist-check"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9 }}
      >
        <Dot color={c.orange} />
        <Text style={{ flex: 1, color: c.t, fontSize: 14, fontWeight: '700' }}>
          {t('pomodoro.st_controlla', { n: list.length })}
        </Text>
        <Ic name={open ? 'up' : 'down'} color={c.t3} size={17} />
      </Pressable>
      {open
        ? list.map((d) => {
            const { s, guess } = d;
            const stopped = d.kind === 'stopped';
            return (
              <View key={s.uuid} style={{ paddingTop: 6, paddingLeft: 18 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text
                    numberOfLines={1}
                    style={{ flexShrink: 1, color: c.t, fontSize: 14.5, fontWeight: '700' }}
                  >
                    {stopped
                      ? t('pomodoro.st_fermata', {
                          nome: x.name(s.project_uuid),
                          dur: lengthText(s.duration_seconds),
                        })
                      : x.name(null)}
                  </Text>
                  <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>
                    {whenOf(x, s, stopped)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 26 }}>
                  {stopped ? (
                    <TextBtn
                      testID={`check-ok-${s.uuid}`}
                      tone="blue"
                      icon="check"
                      size={14.5}
                      label={t('pomodoro.st_va_bene')}
                      onPress={() => onConfirm(s)}
                    />
                  ) : guess ? (
                    <TextBtn
                      testID={`check-guess-${s.uuid}`}
                      tone="blue"
                      icon="check"
                      size={14.5}
                      label={t('pomodoro.st_era', { nome: x.name(guess) })}
                      onPress={() => onLink(s, guess)}
                    />
                  ) : null}
                  <TextBtn
                    testID={`check-other-${s.uuid}`}
                    tone={stopped || guess ? 'plain' : 'blue'}
                    size={14.5}
                    label={t(
                      stopped
                        ? 'pomodoro.st_cambia'
                        : guess
                          ? 'pomodoro.st_un_altro'
                          : 'pomodoro.st_scegli',
                    )}
                    onPress={() => (stopped ? onEdit(s) : onAnother(d))}
                  />
                </View>
              </View>
            );
          })
        : null}
    </View>
  );
}

/* ---------------- day ---------------- */

const HOUR = 104;

export interface DayProps extends RowsProps {
  day: string;
  onDay: (g: string) => void;
  onAdd: (day: string, start?: number) => void;
}

export function DayView({ x, list, day, onDay, onAdd, onPress }: DayProps) {
  const c = useThin();
  const { t, today } = x;
  const rows = list.filter((s) => dayOf(s) === day);
  const full = useMemo(() => new Set(list.map(dayOf)), [list]);
  const from = rows.map(startOf);
  const to = rows.map((s, i) => from[i]! + Math.round(s.duration_seconds / 60));
  const now = new Date();
  const limit = day === today ? now.getHours() * 60 + now.getMinutes() : 1440;
  const end = to.length ? Math.max(...to) : null;
  const first = Math.floor((from.length ? Math.min(...from) : 540) / 60);
  /** the first free moment after the last session: «Add here» */
  const free = Math.ceil(((end ?? 535) + 5) / 10) * 10;
  const canAdd = free + 25 <= limit;
  const last = Math.max(first + 4, Math.ceil(Math.max(end ?? 0, canAdd ? free + 25 : 0) / 60));
  const y = (m: number) => ((m - first * 60) * HOUR) / 60 + 10;
  return (
    <View>
      <DayStrip x={x} day={day} full={full} onDay={onDay} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 6, paddingBottom: 4 }}>
        <IconBtn
          testID="day-prev"
          icon="left"
          label={t('pomodoro.st_indietro')}
          onPress={() => onDay(addDays(day, -1))}
          style={{ minWidth: 28, justifyContent: 'flex-start' }}
        />
        <Text testID="day-title" style={{ color: c.t, fontSize: 15, fontWeight: '800' }}>
          {x.dayLong(day)}
        </Text>
        <IconBtn
          testID="day-next"
          icon="right"
          label={t('pomodoro.st_avanti')}
          disabled={day >= today}
          onPress={() => onDay(addDays(day, 1))}
        />
        <Text
          style={{ marginLeft: 'auto', color: c.t, fontSize: 15, fontWeight: '800' }}
          testID="day-total"
        >
          {lengthText(total(rows))}
        </Text>
      </View>
      <TurnDay day={day} today={today} onDay={onDay}>
        <View style={{ height: (last - first) * HOUR + 24, marginTop: 6 }}>
          {Array.from({ length: last - first + 1 }, (_, i) => (
            <View key={i} style={[styles.hour, { top: i * HOUR }]}>
              <Text style={[{ color: c.t3, fontSize: 12, fontWeight: '600' }, nums]}>
                {clock((first + i) * 60)}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
            </View>
          ))}
          <View style={{ position: 'absolute', left: 56, right: 0, top: 0, bottom: 0 }}>
            {rows.map((s, i) => {
              // two at the same time stand one beside the other
              const over = (j: number) => j !== i && from[j]! < to[i]! && from[i]! < to[j]!;
              const others = rows.filter((_, j) => over(j)).length;
              const place = rows.filter((_, j) => j > i && over(j)).length;
              const height = Math.max(24, ((to[i]! - from[i]!) * HOUR) / 60);
              const low = height < 42;
              const above = x.above(s.project_uuid);
              const color = x.color(s.project_uuid);
              return (
                <Pressable
                  key={s.uuid}
                  testID={`hist-block-${s.uuid}`}
                  accessibilityRole="button"
                  onPress={() => onPress(s)}
                  style={{
                    position: 'absolute',
                    top: y(from[i]!),
                    height,
                    left: `${(100 / (others + 1)) * place}%`,
                    width: `${100 / (others + 1) - 0.6}%`,
                    borderRadius: 9,
                    borderLeftWidth: 4,
                    borderLeftColor: color,
                    backgroundColor: blend(color, c.bg, 30),
                    paddingHorizontal: 10,
                    paddingVertical: low ? 0 : 4,
                    flexDirection: low ? 'row' : 'column',
                    alignItems: low ? 'center' : 'stretch',
                    gap: low ? 8 : 1,
                    overflow: 'hidden',
                  }}
                >
                  <Text numberOfLines={1} style={{ color: c.t, fontSize: 14.5, fontWeight: '800' }}>
                    {x.name(s.project_uuid)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ flexShrink: 1, color: c.t2, fontSize: 12.5, fontWeight: '600' }}
                  >
                    {`${lengthText(s.duration_seconds)} · ${hoursText(s)}${above && !others ? ` · ${above.replace(/ · /g, ', ')}` : ''}`}
                  </Text>
                </Pressable>
              );
            })}
            {canAdd ? (
              <Pressable
                testID="day-add-here"
                accessibilityRole="button"
                onPress={() => onAdd(day, free)}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: y(free),
                  height: 44,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: c.blue,
                  borderRadius: 9,
                }}
              >
                <Ic name="plus" color={c.blue} size={16} width={2.6} />
                <Text style={{ color: c.blue, fontSize: 14, fontWeight: '700' }}>
                  {t('pomodoro.st_aggiungi_qui', { ore: x.span(free, 25) })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </TurnDay>
    </View>
  );
}

/* ---------------- week ---------------- */

export function WeekView(p: DayProps) {
  const { x, day } = p;
  const c = useThin();
  const { today } = x;
  const mon = monday(day);
  const days = Array.from({ length: 7 }, (_, i) => {
    const g = addDays(mon, i);
    const rows = p.list.filter((s) => dayOf(s) === g);
    return { g, rows, secs: total(rows) };
  });
  const max = Math.max(1, ...days.map((d) => d.secs));
  const chosen = days.find((d) => d.g === day)!;
  /** another week opens on its last day with something */
  const go = (n: number) => {
    const m = addDays(mon, n);
    if (m === monday(today)) return p.onDay(today);
    const with_ = p.list
      .map(dayOf)
      .filter((g) => monday(g) === m)
      .sort();
    p.onDay(with_[with_.length - 1] ?? m);
  };
  return (
    <View>
      <View
        style={{
          marginTop: 12,
          padding: 10,
          paddingBottom: 12,
          borderRadius: 20,
          backgroundColor: blend(c.bg, c.t, 92),
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <IconBtn
            testID="week-prev"
            icon="left"
            label={x.t('pomodoro.st_indietro')}
            onPress={() => go(-7)}
          />
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>{x.week(mon)}</Text>
            <Text testID="week-total" style={{ color: c.t, fontSize: 24, fontWeight: '800' }}>
              {lengthText(days.reduce((n, d) => n + d.secs, 0))}
            </Text>
          </View>
          <IconBtn
            testID="week-next"
            icon="right"
            label={x.t('pomodoro.st_avanti')}
            disabled={mon >= monday(today)}
            onPress={() => go(7)}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 2, marginTop: 6 }}>
          {days.map((d) => {
            const on = d.g === day;
            return (
              <Pressable
                key={d.g}
                testID={`bar-${d.g}`}
                accessibilityRole="button"
                accessibilityLabel={`${x.dayLong(d.g)}, ${lengthText(d.secs)}`}
                accessibilityState={{ selected: on, disabled: d.g > today }}
                disabled={d.g > today}
                onPress={() => p.onDay(d.g)}
                style={{
                  flex: 1,
                  height: 134,
                  paddingVertical: 8,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 8,
                  backgroundColor: on ? c.full : 'transparent',
                  opacity: d.g > today ? 0.32 : 1,
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: d.secs ? Math.max(6, (d.secs / max) * 94) : 4,
                    borderRadius: d.secs ? 6 : 2,
                    overflow: 'hidden',
                    backgroundColor: c.line,
                  }}
                >
                  {slices(d.rows).map((f) => (
                    <View
                      key={f.project ?? 'none'}
                      style={{ flex: Math.max(1, f.secs), backgroundColor: x.color(f.project) }}
                    />
                  ))}
                </View>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  style={{
                    color: on ? c.t : c.t3,
                    fontSize: 12.5,
                    fontWeight: on ? '800' : '600',
                  }}
                >
                  {x.dayShort(d.g)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <DayHead big label={x.day(day)} secs={chosen.secs} />
      <Rows {...p} list={chosen.rows} />
      <AddHere x={x} onPress={() => p.onAdd(day)} />
    </View>
  );
}

/* ---------------- month ---------------- */

export function MonthView(p: DayProps) {
  const { x, day } = p;
  const c = useThin();
  const month = monthStart(day);
  const end = monthEnd(day);
  const per = new Map<string, number>();
  for (const s of p.list) {
    const g = dayOf(s);
    if (g >= month && g <= end) per.set(g, (per.get(g) ?? 0) + s.duration_seconds);
  }
  const max = Math.max(1, ...per.values());
  const rows = p.list.filter((s) => dayOf(s) === day);
  /** another month opens on its last day with something */
  const go = (m: string) => {
    if (m === monthStart(x.today)) return p.onDay(x.today);
    const with_ = p.list
      .map(dayOf)
      .filter((g) => monthStart(g) === m)
      .sort();
    p.onDay(with_[with_.length - 1] ?? m);
  };
  return (
    <View>
      <MonthNav month={month} x={x} onChange={go} size={17} />
      <MonthCells
        month={month}
        x={x}
        cell={(g) => {
          const secs = per.get(g) ?? 0;
          const m = Math.floor(secs / 60);
          const on = g === day;
          return (
            <Pressable
              testID={`month-${g}`}
              accessibilityRole="button"
              accessibilityLabel={`${x.dayLong(g)}${secs ? `, ${lengthText(secs)}` : ''}`}
              accessibilityState={{ selected: on, disabled: g > x.today }}
              disabled={g > x.today}
              onPress={() => p.onDay(g)}
              style={{
                height: 46,
                margin: 2.5,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1,
                borderWidth: on ? 2.5 : 0,
                borderColor: c.t,
                backgroundColor: secs
                  ? blend('#0A6CD6', c.full, Math.round(24 + (66 * secs) / max))
                  : 'transparent',
                opacity: g > x.today ? 0.32 : 1,
              }}
            >
              <Text
                maxFontSizeMultiplier={1.15}
                style={{
                  color: secs ? c.t : c.t2,
                  fontSize: 14,
                  fontWeight: secs ? '800' : '600',
                }}
              >
                {+g.slice(8)}
              </Text>
              {secs ? (
                <Text
                  maxFontSizeMultiplier={1.05}
                  style={{ color: c.t, fontSize: 11, fontWeight: '700' }}
                >
                  {m < 60
                    ? `${m}m`
                    : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`}
                </Text>
              ) : null}
            </Pressable>
          );
        }}
      />
      <DayHead big label={x.day(day)} secs={rows.length ? total(rows) : null} />
      {rows.length ? <Rows {...p} list={rows} /> : <AddHere x={x} onPress={() => p.onAdd(day)} />}
    </View>
  );
}

/* ---------------- projects ---------------- */

export type ProjectPeriod = 'week' | 'month' | 'all';

export function ProjectsView({
  x,
  list,
  span,
  fixed,
  root,
  onSpan,
  onPress,
  onAll,
}: {
  x: Words;
  /** already of the right period */
  list: Session[];
  span: ProjectPeriod;
  /** the period comes from the filter: it is only written */
  fixed: string | null;
  /** opened from a project: the tree starts from it */
  root: string | null;
  onSpan: () => void;
  onPress: (s: Session) => void;
  /** «show all» of a project with many sessions */
  onAll: (project: string | null) => void;
}) {
  const c = useThin();
  const { t, today } = x;
  /** the ones touched; the others: the first project is open, and so is the only one inside another */
  const [open, setOpen] = useState<ReadonlyMap<string | null, boolean>>(new Map());
  const groups = projectTree(list, x.byId, root);
  const max = Math.max(1, ...groups.map((g) => g.secs));
  const label =
    fixed ??
    t(
      span === 'week'
        ? 'pomodoro.st_questa_sett'
        : span === 'month'
          ? 'pomodoro.st_questo_mese'
          : 'pomodoro.st_sempre',
    );
  const session = (s: Session) => {
    const d = dayOf(s);
    return (
      <Pressable
        key={s.uuid}
        testID={`hist-row-${s.uuid}`}
        accessibilityRole="button"
        onPress={() => onPress(s)}
        style={({ pressed }) => ({
          minHeight: 44,
          paddingRight: 29,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text style={{ minWidth: 46, color: c.t3, fontSize: 13, fontWeight: '700' }}>
          {d >= monday(today) ? x.dayShort(d) : x.date(d, { day: 'numeric', month: 'short' })}
        </Text>
        <Text style={[{ flex: 1, color: c.t2, fontSize: 14.5, fontWeight: '600' }, nums]}>
          {hoursText(s)}
        </Text>
        <Text style={[{ color: c.t, fontSize: 14.5, fontWeight: '800' }, nums]}>
          {lengthText(s.duration_seconds)}
        </Text>
      </Pressable>
    );
  };
  /** A project: closed, its name and its time; open, its sub-projects and then its own sessions. */
  const branch = (g: ProjectNode, level: number, already: boolean): ReactNode => {
    const isOpen = open.get(g.project) ?? already;
    const color = x.color(g.project);
    const above = !level && root ? x.above(g.project) : '';
    return (
      <View
        key={g.project ?? 'none'}
        style={level ? undefined : { borderBottomWidth: 1, borderBottomColor: c.line }}
      >
        <Pressable
          testID={`group-${g.project ?? 'none'}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          onPress={() => setOpen(new Map(open).set(g.project, !isOpen))}
          style={{
            minHeight: level ? 46 : 62,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Dot color={color} size={level ? 9 : 12} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7 }}>
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: c.t,
                  fontSize: level ? 15 : 16,
                  fontWeight: level ? '700' : '800',
                }}
              >
                {x.name(g.project)}
              </Text>
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: c.t3, fontSize: 12.5, fontWeight: '600' }}
              >
                {above}
              </Text>
              <Text
                style={{
                  color: c.t,
                  fontSize: level ? 15 : 16,
                  fontWeight: level ? '700' : '800',
                }}
              >
                {lengthText(g.secs)}
              </Text>
            </View>
            {level ? null : (
              <View style={{ height: 5, borderRadius: 3, backgroundColor: c.line }}>
                <View
                  style={{
                    width: `${Math.max(2, (g.secs / max) * 100)}%`,
                    height: 5,
                    borderRadius: 3,
                    backgroundColor: color,
                  }}
                />
              </View>
            )}
          </View>
          <Ic name={isOpen ? 'up' : 'down'} color={c.t3} size={17} />
        </Pressable>
        {isOpen ? (
          <View style={{ paddingLeft: level ? 21 : 24, paddingBottom: level ? 4 : 8 }}>
            {g.children.map((n) => branch(n, level + 1, g.children.length === 1 && !g.rows.length))}
            {g.rows.slice(0, 40).map(session)}
            {g.rows.length > 40 ? (
              <TextBtn
                testID="group-all"
                tone="blue"
                size={15}
                label={t('pomodoro.storico_carica_altri')}
                onPress={() => onAll(g.project)}
                style={{ justifyContent: 'center' }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };
  return (
    <View>
      <View
        style={{
          minHeight: 50,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          testID="projects-span"
          accessibilityRole="button"
          accessibilityLabel={`${t('pomodoro.storico_periodo')}: ${label}`}
          disabled={!!fixed}
          onPress={onSpan}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 }}
        >
          <Text style={{ color: c.t, fontSize: 17, fontWeight: '800' }}>{label}</Text>
          {fixed ? null : <Ic name="down" color={c.t3} size={16} />}
        </Pressable>
        <Text style={{ color: c.blue, fontSize: 17, fontWeight: '800' }}>
          {lengthText(total(list))}
        </Text>
      </View>
      {groups.length ? null : <Nothing x={x} />}
      {groups.map((g, i) => branch(g, 0, i === 0))}
    </View>
  );
}

const styles = StyleSheet.create({
  hour: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
