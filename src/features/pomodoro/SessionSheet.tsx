import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { blend, Dot, Ic, IconBtn, TextBtn, useThin } from '@/ui/thin';
import { WritingScroll } from '@/ui/keyboard';

import { DayLine } from './DayLine';
import { LineTabs, PickCalendar, SheetHead } from './HistoryKit';
import {
  addDays,
  clock,
  dayOf,
  lengthShort,
  lengthText,
  minus5,
  minutesOf,
  monthStart,
  overlapping,
  plus5,
  startOf,
  withEnd,
  wrapDay,
} from './historyLogic';
import type { Words } from './historyText';
import type { Session } from './logic';
import type { PomodoroRepo } from './repo';

export interface Draft {
  day: string;
  /** minutes from midnight */
  start: number;
  length: number;
  project: string | null;
}

export function draftOf(s: Session): Draft {
  const start = startOf(s);
  const end = minutesOf((s.end_time ?? s.start_time).slice(11));
  return {
    day: dayOf(s),
    start,
    length: wrapDay(end - start) || Math.max(1, Math.round(s.duration_seconds / 60)),
    project: s.project_uuid,
  };
}

/** A new session is ready to be touched up, not filled in: the last 25 minutes, that is the pomodoro just done. */
export function lastMinutes(now: Date, today: string, project: string | null, length = 25): Draft {
  const m = now.getHours() * 60 + now.getMinutes();
  return {
    day: m < length ? addDays(today, -1) : today,
    start: wrapDay(m - length),
    length,
    project,
  };
}

export const savedAt = (x: Words) =>
  x.t('pomodoro.storico_salvato_alle', { ora: new Date().toTimeString().slice(0, 8) });

export function Five({
  label,
  testID,
  size = 40,
  onPress,
}: {
  label: string;
  testID: string;
  size?: number;
  onPress: () => void;
}) {
  const c = useThin();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      hitSlop={4}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: blend(c.t, c.sheet, 22),
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Text maxFontSizeMultiplier={1.1} style={{ color: c.t2, fontSize: 14, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The three projects within reach: the chosen one and the last ones used; «More» opens the selector. */
function ProjectPills({
  x,
  value,
  first,
  note,
  onChange,
  onMore,
}: {
  x: Words;
  value: string | null;
  /** they stay in their places while one taps on them */
  first: string[];
  note: string;
  onChange: (p: string | null) => void;
  onMore: () => void;
}) {
  const c = useThin();
  const ids = value && !first.includes(value) ? [value, ...first.slice(0, 2)] : first;
  return (
    <View style={{ paddingTop: 16, paddingBottom: 4 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 8,
        }}
      >
        <Text style={{ color: c.t3, fontSize: 14, fontWeight: '700' }}>
          {x.t('pomodoro.storico_progetto')}
        </Text>
        <Text
          testID="draft-project-note"
          numberOfLines={1}
          style={{ flexShrink: 1, color: c.t3, fontSize: 13, fontWeight: '600' }}
        >
          {value ? note : x.name(null)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {ids.map((id) => {
          const on = id === value;
          return (
            <Pressable
              key={id}
              testID={`pill-${id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(on ? null : id)}
              style={{
                flexShrink: 1,
                minHeight: 44,
                paddingHorizontal: 9,
                borderRadius: 22,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: on ? blend(x.color(id), '#000000', 62) : c.full,
              }}
            >
              <Dot color={on ? '#fff' : x.color(id)} />
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: on ? '#fff' : c.t,
                  fontSize: 14.5,
                  letterSpacing: -0.15,
                  fontWeight: '700',
                }}
              >
                {x.name(id)}
              </Text>
            </Pressable>
          );
        })}
        <TextBtn
          testID="draft-project-more"
          tone="blue"
          size={15}
          label={x.t('pomodoro.st_altri_prog')}
          onPress={onMore}
          style={{ flexShrink: 0, paddingLeft: 2 }}
        />
      </View>
    </View>
  );
}

/**
 * «Edit» and «New» are the same sheet. A correction is written at once and «Reset» puts back what was there (measured seconds
 * included); a new session can go on many days with the same hours.
 */
export function SessionSheet({
  x,
  repo,
  sessions,
  original,
  first,
  justDone,
  fromTimer,
  onChanged,
  onPick,
  onDelete,
  onHold,
  onClose,
  onAdded,
}: {
  x: Words;
  repo: PomodoroRepo;
  sessions: Session[];
  /** null = a new session */
  original: Session | null;
  first: Draft;
  justDone?: boolean;
  /** the project is the one of the timer */
  fromTimer?: boolean;
  onChanged: () => void;
  onPick: (value: string | null, take: (p: string | null) => void) => void;
  onDelete: () => void;
  onHold: (held: boolean) => void;
  onClose: () => void;
  onAdded: (day: string | null, n: number) => void;
}) {
  const c = useThin();
  const th = useTheme();
  const { t, today } = x;
  const [d, setD] = useState(first);
  /** the last thing written */
  const [saved, setSaved] = useState(first);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [tab, setTab] = useState<'times' | 'day'>('times');
  const [days, setDays] = useState<string[] | null>(null);
  const [month, setMonth] = useState(monthStart(first.day));
  const [wheel, setWheel] = useState<'start' | 'end' | 'date' | null>(null);
  const [fresh, setFresh] = useState(!!justDone);
  const [timer, setTimer] = useState(!!fromTimer);
  const [near] = useState(() => {
    const ids = first.project ? [first.project] : [];
    for (const s of sessions) {
      if (ids.length >= 3) break;
      const p = s.project_uuid;
      if (p && x.byId.has(p) && !ids.includes(p)) ids.push(p);
    }
    return ids;
  });

  const put = (next: Draft) => {
    setD(next);
    setFresh(false);
    if (!original) return;
    const times =
      next.day !== saved.day || next.start !== saved.start || next.length !== saved.length;
    if (!times && next.project === saved.project) return;
    if (times) {
      const ok = repo.edit(original.uuid, {
        day: next.day,
        from: clock(next.start),
        to: clock(next.start + next.length),
        projectUuid: next.project,
      });
      if (!ok) return;
    } else repo.setProjectMany([original.uuid], next.project);
    setSaved(next);
    setTouched(true);
    setStatus(savedAt(x));
    onChanged();
  };
  const reset = () => {
    if (!original || !touched) return;
    repo.restore(original);
    haptic.success();
    const was = draftOf(original);
    setD(was);
    setSaved(was);
    setTouched(false);
    setStatus(t('pomodoro.storico_ripristinata'));
    onChanged();
  };
  const add = () => {
    const list = days ?? [d.day];
    for (const day of list)
      repo.addManual({
        day,
        from: clock(d.start),
        to: clock(d.start + d.length),
        projectUuid: d.project,
      });
    haptic.success();
    onChanged();
    onAdded(days ? null : d.day, list.length);
  };

  const setTime = (which: 'start' | 'end', m: number) =>
    put(which === 'start' ? { ...d, start: m } : { ...d, ...withEnd(d, m) });
  const openTime = (which: 'start' | 'end') => {
    if (Platform.OS === 'ios') {
      setWheel(wheel === which ? null : which);
      return;
    }
    DateTimePickerAndroid.open({
      value: at(which === 'start' ? d.start : d.start + d.length),
      mode: 'time',
      is24Hour: true,
      onValueChange: (_, v) => v && setTime(which, v.getHours() * 60 + v.getMinutes()),
    });
  };
  const at = (m: number) => {
    const v = new Date();
    v.setHours(Math.floor(wrapDay(m) / 60), wrapDay(m) % 60, 0, 0);
    return v;
  };

  const many = !!days;
  const n = days ? days.length : 1;
  const onDay = tab === 'day' && !many;
  const near2 = x.near(d.day);
  const time = (which: 'start' | 'end', m: number, label: string) => (
    <Pressable
      testID={`draft-${which}`}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${clock(m)}`}
      accessibilityState={{ expanded: wheel === which }}
      onPress={() => openTime(which)}
      style={{ minWidth: 96, minHeight: 50, alignItems: 'center', gap: 1 }}
    >
      <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>{label}</Text>
      <Text
        style={{
          color: wheel === which ? c.blue : c.t,
          fontSize: 22,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        }}
      >
        {clock(m)}
      </Text>
    </Pressable>
  );

  return (
    <View testID="session-sheet">
      {original ? (
        <SheetHead
          left={{
            testID: 'draft-reset',
            label: t('pomodoro.storico_ripristina'),
            disabled: !touched,
            onPress: reset,
          }}
          title={t('pomodoro.st_modifica_1')}
          sub={status ?? t('pomodoro.storico_salva_da_solo')}
          ok={!!status}
          right={{ testID: 'draft-done', label: t('pomodoro.storico_fatto'), onPress: onClose }}
        />
      ) : (
        <SheetHead
          left={{ testID: 'draft-cancel', label: t('comune.annulla'), onPress: onClose }}
          title={many && n !== 1 ? t('pomodoro.st_su_n_giorni', { n }) : t('pomodoro.st_nuova')}
          sub={
            many
              ? n
                ? `${x.sessions(n)} · ${lengthText(n * d.length * 60)}`
                : t('pomodoro.st_tocca_giorni')
              : onDay
                ? t('pomodoro.st_trascina')
                : fresh
                  ? t('pomodoro.st_ultimi25')
                  : undefined
          }
          right={{
            testID: 'draft-save',
            label: n > 1 ? t('pomodoro.st_aggiungi_n', { n }) : t('pomodoro.st_aggiungi'),
            disabled: !n,
            onPress: add,
          }}
        />
      )}
      {many ? null : (
        <LineTabs
          testID="draft-tab"
          center
          value={tab}
          onChange={(v) => {
            setWheel(null);
            setTab(v);
          }}
          options={[
            ['times', t('pomodoro.st_orari')],
            ['day', t('pomodoro.st_sul_giorno')],
          ]}
        />
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          paddingTop: onDay ? 14 : 20,
          paddingBottom: onDay ? 8 : 12,
        }}
      >
        <Five
          testID="draft-minus"
          label="−5"
          onPress={() => put({ ...d, length: minus5(d.length) })}
        />
        <Text
          testID="draft-length"
          maxFontSizeMultiplier={1.1}
          style={{
            minWidth: onDay ? 130 : 170,
            textAlign: 'center',
            color: c.t,
            fontSize: onDay ? 30 : 46,
            fontWeight: '700',
            letterSpacing: onDay ? -1 : -1.6,
            paddingRight: onDay ? 1 : 1.6,
            fontVariant: ['tabular-nums'],
          }}
        >
          {lengthShort(d.length * 60)}
        </Text>
        <Five
          testID="draft-plus"
          label="+5"
          onPress={() => put({ ...d, length: plus5(d.length) })}
        />
      </View>
      {onDay ? (
        <DayLine
          x={x}
          day={d.day}
          span={d}
          project={d.project}
          except={original?.uuid}
          sessions={sessions}
          onMove={(s) => setD({ ...d, ...s })}
          onDrop={(s) => put({ ...d, ...s })}
          onHold={onHold}
        />
      ) : (
        <View style={{ paddingBottom: 16 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 26,
            }}
          >
            {time('start', d.start, t('pomodoro.storico_inizio'))}
            <Ic name="arrow" color={c.t3} />
            {time('end', d.start + d.length, t('pomodoro.storico_fine'))}
          </View>
          {wheel === 'start' || wheel === 'end' ? (
            <DateTimePicker
              key={wheel}
              testID="draft-wheel"
              value={at(wheel === 'start' ? d.start : d.start + d.length)}
              mode="time"
              display="spinner"
              themeVariant={th.scheme}
              // the wheel follows the 24 hours written above it
              locale="it-IT"
              onValueChange={(_, v) => v && setTime(wheel, v.getHours() * 60 + v.getMinutes())}
            />
          ) : null}
        </View>
      )}
      {days ? (
        <PickCalendar
          x={x}
          month={month}
          onMonth={setMonth}
          mark={(g) => (days.includes(g) ? 'on' : null)}
          onDay={(g) =>
            setDays(days.includes(g) ? days.filter((o) => o !== g) : [...days, g].sort())
          }
        />
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderRadius: 16,
              backgroundColor: c.full,
            }}
          >
            <IconBtn
              testID="draft-day-prev"
              icon="left"
              color={c.t}
              label={t('pomodoro.st_giorno_prima')}
              onPress={() => put({ ...d, day: addDays(d.day, -1) })}
              style={{ width: 48, minHeight: 56 }}
            />
            <Pressable
              testID="draft-day"
              accessibilityRole="button"
              accessibilityState={{ expanded: wheel === 'date' }}
              onPress={() => {
                setMonth(monthStart(d.day));
                setWheel(wheel === 'date' ? null : 'date');
              }}
              style={{
                flex: 1,
                minHeight: 56,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1,
              }}
            >
              <Text style={{ color: c.t, fontSize: 16, fontWeight: '800' }}>
                {near2 ?? x.dayLong(d.day).split(' ')[0]}
              </Text>
              <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>
                {near2 ? x.dayLong(d.day) : x.dayLong(d.day).split(' ').slice(1).join(' ')}
              </Text>
            </Pressable>
            <IconBtn
              testID="draft-day-next"
              icon="right"
              color={c.t}
              label={t('pomodoro.st_giorno_dopo')}
              disabled={d.day >= today}
              onPress={() => put({ ...d, day: addDays(d.day, 1) })}
              style={{ width: 48, minHeight: 56 }}
            />
          </View>
          {wheel === 'date' ? (
            <PickCalendar
              x={x}
              month={month}
              onMonth={setMonth}
              mark={(g) => (g === d.day ? 'on' : null)}
              onDay={(g) => {
                put({ ...d, day: g });
                setWheel(null);
              }}
            />
          ) : null}
        </>
      )}
      {(days ?? []).map((g) => {
        const s = overlapping(sessions, g, d.start, d.length);
        return s ? (
          <View
            key={g}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              borderTopWidth: 1,
              borderTopColor: c.line,
            }}
          >
            <Dot color={c.orange} />
            <Text style={{ flex: 1, color: c.t2, fontSize: 13.5, fontWeight: '600' }}>
              {t('pomodoro.st_accavalla', {
                giorno: `${x.dayShort(g)} ${+g.slice(8)}`,
                nome: x.name(s.project_uuid),
                ore: x.hours(s),
              })}
            </Text>
            <TextBtn
              testID={`skip-${g}`}
              tone="blue"
              label={t('pomodoro.st_salta')}
              onPress={() => setDays((days ?? []).filter((o) => o !== g))}
            />
          </View>
        ) : null;
      })}
      {original ? null : (
        <TextBtn
          testID="draft-many"
          tone="blue"
          size={15}
          label={t(many ? 'pomodoro.st_un_giorno' : 'pomodoro.st_piu_giorni')}
          onPress={() => {
            setWheel(null);
            if (days) {
              setD({ ...d, day: days[days.length - 1] ?? today });
              setDays(null);
            } else {
              setMonth(monthStart(d.day));
              setDays([d.day]);
            }
          }}
          style={{ justifyContent: 'center' }}
        />
      )}
      <ProjectPills
        x={x}
        value={d.project}
        first={near}
        note={timer && !original ? t('pomodoro.st_dal_timer') : x.above(d.project)}
        onChange={(project) => {
          setTimer(false);
          put({ ...d, project });
        }}
        onMore={() =>
          onPick(d.project, (project) => {
            setTimer(false);
            put({ ...d, project });
          })
        }
      />
      {original ? (
        <TextBtn
          testID="draft-delete"
          tone="red"
          size={15}
          label={t('comune.elimina')}
          onPress={onDelete}
          style={{
            justifyContent: 'center',
            marginTop: 12,
            borderTopWidth: 1,
            borderTopColor: c.line,
          }}
        />
      ) : null}
    </View>
  );
}

/** Several sessions corrected together: what is not said, each keeps its own. */
export function ManySheet({
  x,
  repo,
  originals,
  sessions,
  onChanged,
  onPick,
  onDelete,
  onClose,
}: {
  x: Words;
  repo: PomodoroRepo;
  /** as they were when the sheet was opened */
  originals: Session[];
  sessions: Session[];
  onChanged: () => void;
  onPick: (value: string | null, take: (p: string | null) => void) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  interface Change {
    /** undefined = each its own */
    project?: string | null;
    day?: string;
    shift: number;
    stretch: number;
  }
  const NOTHING: Change = { shift: 0, stretch: 0 };
  const c = useThin();
  const { t, today } = x;
  const [ch, setCh] = useState<Change>(NOTHING);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [month, setMonth] = useState(monthStart(today));
  const n = originals.length;
  const ids = new Set(originals.map((s) => s.uuid));
  const now = sessions.filter((s) => ids.has(s.uuid));

  const put = (next: Change) => {
    setCh(next);
    repo.editMany(originals, next);
    setTouched(true);
    setStatus(savedAt(x));
    onChanged();
  };
  const reset = () => {
    repo.editMany(originals, NOTHING);
    haptic.success();
    setCh(NOTHING);
    setTouched(false);
    setDateOpen(false);
    setStatus(t('pomodoro.storico_ripristinata'));
    onChanged();
  };
  const line = {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  } as const;
  const label = (text: string) => (
    <Text style={{ width: 74, color: c.t3, fontSize: 15, fontWeight: '600' }}>{text}</Text>
  );
  const value = (text: string, still: boolean) => (
    <Text
      numberOfLines={1}
      style={{
        flex: 1,
        color: still ? c.t2 : c.t,
        fontSize: 16,
        fontWeight: still ? '600' : '700',
      }}
    >
      {text}
    </Text>
  );
  const mins = (m: number) => lengthShort(Math.abs(m) * 60);
  const fives = (key: 'shift' | 'stretch') => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Five
        size={36}
        testID={`many-${key}-minus`}
        label="−5"
        onPress={() => put({ ...ch, [key]: ch[key] - 5 })}
      />
      <Five
        size={36}
        testID={`many-${key}-plus`}
        label="+5"
        onPress={() => put({ ...ch, [key]: ch[key] + 5 })}
      />
    </View>
  );
  return (
    <View testID="many-sheet">
      <SheetHead
        left={{
          testID: 'many-reset',
          label: t('pomodoro.storico_ripristina'),
          disabled: !touched,
          onPress: reset,
        }}
        title={t('pomodoro.st_insieme', { n })}
        sub={status ?? t('pomodoro.storico_salva_da_solo')}
        ok={!!status}
        right={{ testID: 'many-done', label: t('pomodoro.storico_fatto'), onPress: onClose }}
      />
      <Pressable
        testID="many-project"
        accessibilityRole="button"
        onPress={() => onPick(ch.project ?? null, (project) => put({ ...ch, project }))}
        style={line}
      >
        {label(t('pomodoro.storico_progetto'))}
        {ch.project === undefined ? (
          value(t('pomodoro.st_tiene_prog'), true)
        ) : (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Dot color={x.color(ch.project)} />
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, color: c.t, fontSize: 16, fontWeight: '800' }}
            >
              {x.name(ch.project)}
            </Text>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, color: c.t3, fontSize: 12.5, fontWeight: '600' }}
            >
              {x.above(ch.project)}
            </Text>
          </View>
        )}
        <Ic name="right" color={c.t3} size={15} />
      </Pressable>
      <Pressable
        testID="many-date"
        accessibilityRole="button"
        accessibilityState={{ expanded: dateOpen }}
        onPress={() => {
          setMonth(monthStart(ch.day ?? today));
          setDateOpen(!dateOpen);
        }}
        style={line}
      >
        {label(t('comune.data'))}
        {ch.day
          ? value(x.near(ch.day) ?? x.day(ch.day), false)
          : value(t('pomodoro.st_tiene_giorno'), true)}
        <Ic name={dateOpen ? 'up' : 'right'} color={c.t3} size={15} />
      </Pressable>
      {dateOpen ? (
        <PickCalendar
          x={x}
          month={month}
          onMonth={setMonth}
          mark={(g) => (g === ch.day ? 'on' : null)}
          onDay={(g) => {
            put({ ...ch, day: g === ch.day ? undefined : g });
            setDateOpen(false);
          }}
        />
      ) : null}
      <View style={line}>
        {label(t('pomodoro.storico_inizio'))}
        {value(
          ch.shift
            ? t(ch.shift > 0 ? 'pomodoro.st_dopo' : 'pomodoro.st_prima', { dur: mins(ch.shift) })
            : t('pomodoro.st_tiene_ora'),
          !ch.shift,
        )}
        {fives('shift')}
      </View>
      <View style={line}>
        {label(t('pomodoro.st_lunghezza'))}
        {value(
          ch.stretch
            ? t(ch.stretch > 0 ? 'pomodoro.st_piu_lunga' : 'pomodoro.st_piu_corta', {
                dur: mins(ch.stretch),
              })
            : t('pomodoro.st_tiene_durata'),
          !ch.stretch,
        )}
        {fives('stretch')}
      </View>
      <Text
        style={{ paddingTop: 14, paddingBottom: 4, color: c.t3, fontSize: 13, fontWeight: '700' }}
      >
        {t('pomodoro.st_come_sono')}
      </Text>
      <WritingScroll nestedScrollEnabled style={{ maxHeight: 184 }}>
        {now.slice(0, 30).map((s) => (
          <View
            key={s.uuid}
            testID={`many-now-${s.uuid}`}
            style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <Text style={{ width: 58, color: c.t3, fontSize: 13.5, fontWeight: '600' }}>
              {`${x.dayShort(dayOf(s))} ${+dayOf(s).slice(8)}`}
            </Text>
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: c.t, fontSize: 14.5, fontWeight: '700' }}
            >
              {x.name(s.project_uuid)}
            </Text>
            <Text
              style={{
                color: c.t2,
                fontSize: 13.5,
                fontWeight: '600',
                fontVariant: ['tabular-nums'],
              }}
            >
              {x.hours(s)}
            </Text>
          </View>
        ))}
        {now.length > 30 ? (
          <Text style={{ color: c.t3, fontSize: 13, fontWeight: '600' }}>
            {t('pomodoro.st_e_altre', { n: now.length - 30 })}
          </Text>
        ) : null}
      </WritingScroll>
      <TextBtn
        testID="many-delete"
        tone="red"
        size={15}
        label={t('pomodoro.st_elimina_n', { n })}
        onPress={onDelete}
        style={{
          justifyContent: 'center',
          marginTop: 12,
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}
      />
    </View>
  );
}
