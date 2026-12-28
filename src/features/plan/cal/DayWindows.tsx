import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Switch } from '@/ui/Switch';

import { hm, I, N, nextStep, wordColor } from '../calModel';
import type { CalEvent } from '../calendar';
import { addDays } from '../days';
import { useCal } from './api';
import { RED, useCl, YELLOW } from './look';
import { Choice, Go, Head, Ic, Link, Nothing, Pill, Row, Segment, Step } from './parts';

/* ---------------- today ---------------- */

/** What is still to do today, and what was left behind yesterday. */
export function TodayWindow() {
  const { model, act, words, back, show, start } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const list = model.todo();
  const sum = (f: 'goal' | 'done' | 'left') => list.reduce((n, x) => n + x[f], 0);
  const left = sum('left');
  return (
    <View testID="cal-today">
      <Head
        title={
          !list.length
            ? t('cal.oggi_niente')
            : left
              ? t('cal.resta_oggi', { h: hm(left) })
              : t('cal.oggi_fatto')
        }
        sub={list.length ? t('cal.oggi_x_di_y', { a: hm(sum('done')), b: hm(sum('goal')) }) : ''}
        button={t('cal.fatto')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        {list.map((x, i) => (
          <Row
            key={x.project}
            first={!i}
            testID={`cal-today-${x.project}`}
            name={x.pen.name}
            sub={model.where(x.project)}
            color={wordColor(x.pen.color, c.dark)}
            faded={!x.left}
            onPress={() => show(x.project, model.today)}
          >
            <Text
              style={{ color: c.t, fontSize: 16, fontWeight: '700', opacity: x.left ? 1 : 0.5 }}
            >
              {hm(x.left || x.goal)}
            </Text>
            {x.left ? (
              <Go
                testID={`cal-today-go-${x.project}`}
                color={x.pen.color}
                label={t('cal.avvia', { n: x.pen.name })}
                onPress={() => start(x.project, x.left)}
              />
            ) : (
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: `${x.pen.color}8C`,
                }}
              >
                <Ic name="ok" size={18} width={3} color="#fff" />
              </View>
            )}
          </Row>
        ))}
      </View>
      {model.data.skipped.map((s) => {
        const p = model.pens.get(s.project);
        if (!p) return null;
        const day =
          s.to === null
            ? ''
            : N(s.to) === model.today
              ? t('cal.oggi_stesso')
              : words.write(N(s.to), { weekday: 'long' });
        return (
          <View
            key={s.project}
            testID={`cal-skipped-${s.project}`}
            style={{ marginTop: 8, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}
          >
            <Text style={{ color: c.t2, fontSize: 14.5, lineHeight: 20 }}>
              {t('cal.saltato', { h: hm(s.missing) })}{' '}
              <Text style={{ color: c.t, fontWeight: '700' }}>{p.name}</Text>.{' '}
              {day ? t('cal.c_posto', { d: day }) : ''}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {s.to ? (
                <Pill
                  blue
                  testID={`cal-move-${s.project}`}
                  label={t('cal.sposta_a', { d: day })}
                  onPress={() => act.skipped(s.project, s.to)}
                />
              ) : null}
              <Pill
                testID={`cal-leave-${s.project}`}
                label={t('cal.lascia')}
                onPress={() => act.skipped(s.project, null)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* ---------------- one day ---------------- */

const MOST_FREE = 960;

/** A day: what there is on it, with the minutes one can change, the dates, and the free hours of that day. */
export function DayWindow({ day }: { day: number }) {
  const { model, act, words, sel, back, open, start, say } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const past = day < model.today;
  const agenda = model.agenda(day);
  // the lines stay in their place while the minutes change
  const [order, setOrder] = useState(() => agenda.map((x) => x.id));
  const fresh = agenda.filter((x) => !order.includes(x.id)).map((x) => x.id);
  if (fresh.length) setOrder([...order, ...fresh]);
  const rows = order.flatMap((id) => agenda.find((x) => x.id === id) ?? []);
  const used = agenda.reduce((n, x) => n + x.minutes, 0);
  const free = model.freeOn(day);
  const busy = model.busyOn(day);
  const own = model.data.settings.overrides[I(day)] !== undefined;
  const rest = !past && model.rest.has(day);
  const events = model.eventsOn(day);
  const due = [...model.pens.values()].filter((p) => p.due === day || p.target === day);

  const less = (id: string, now: number) => {
    const m = nextStep(now, -1);
    if (m > 0) {
      act.minutes(id, day, m);
      return;
    }
    // what repeats cannot be taken away from one day here
    if (model.repeatsOn(id, day)) {
      say(t('cal.si_ripete', { n: model.pen(id).name }));
      return;
    }
    if (!act.mark(id, [day], false)) act.minutes(id, day, null);
  };
  const add = () =>
    open({
      kind: 'pick',
      onPick: (id) => {
        if (!id) return;
        act.mark(id, [day], true);
        if (!model.left(id)) act.minutes(id, day, 30);
      },
    });

  let n = 0;
  const first = () => n++ === 0;
  return (
    <View testID="cal-day">
      <Head
        title={words.day(day)}
        sub={
          past
            ? used
              ? t('cal.fatte', { h: hm(used) })
              : ''
            : rest
              ? t('cal.giorno_riposo')
              : t('cal.di_liberi', { a: hm(Math.max(0, free - used)), b: hm(free) })
        }
        button={t('cal.fatto')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        {events.map((e) => (
          <Row
            key={e.id}
            first={first()}
            testID={`cal-event-${e.id}`}
            name={e.title}
            sub={[e.project ? (model.pens.get(e.project)?.name ?? '') : '', e.time ?? '']
              .filter(Boolean)
              .join(', ')}
            left={<Ic name="flag" size={18} color={e.high ? RED : YELLOW} />}
            onPress={() => open({ kind: 'date', day, project: e.project, event: e })}
          >
            <Ic name="right" size={16} color={c.t2} />
          </Row>
        ))}
        {due.map((p) => (
          <Row
            key={`due-${p.id}`}
            first={first()}
            name={p.name}
            color={wordColor(p.color, c.dark)}
            sub={t(p.due === day ? 'cal.scadenza' : 'cal.obiettivo')}
            left={<Ic name="flag" size={18} color={p.due === day ? RED : YELLOW} />}
          />
        ))}
        {rows.map((x) => {
          const p = model.pen(x.id);
          return (
            <Row
              key={x.id}
              first={first()}
              name={p.name}
              color={wordColor(p.color, c.dark)}
              sub={model.where(x.id)}
            >
              {past ? (
                <Text style={{ color: c.t, fontSize: 16, fontWeight: '700' }}>{hm(x.minutes)}</Text>
              ) : (
                <>
                  <Step
                    testID={`cal-min-${x.id}`}
                    text={x.minutes ? hm(x.minutes) : '–'}
                    onLess={() => less(x.id, x.minutes)}
                    onMore={() => act.minutes(x.id, day, nextStep(x.minutes, 1))}
                  />
                  {day === model.today ? (
                    <Go
                      testID={`cal-day-go-${x.id}`}
                      color={p.color}
                      label={t('cal.avvia', { n: p.name })}
                      onPress={() => start(x.id, x.minutes)}
                    />
                  ) : null}
                </>
              )}
            </Row>
          );
        })}
        {rest ? (
          <Nothing>{t('cal.giorno_riposo_s')}</Nothing>
        ) : n === 0 ? (
          <Nothing>{t('cal.nulla_giorno')}</Nothing>
        ) : null}
      </View>
      {past ? null : (
        <>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 4,
              paddingVertical: 4,
              borderTopWidth: 1,
              borderTopColor: c.line,
            }}
          >
            {rest ? (
              <View />
            ) : (
              <Link
                testID="cal-day-add"
                icon="plus"
                label={t('cal.aggiungi_p')}
                size={15.5}
                weight="600"
                onPress={add}
              />
            )}
            <Link
              testID="cal-day-date"
              icon="flag"
              iconColor={RED}
              label={t('cal.aggiungi_d')}
              size={15.5}
              weight="600"
              onPress={() => open({ kind: 'date', day, project: sel })}
            />
          </View>
          {rest ? null : (
            <Row
              plain
              name={t('cal.ore_libere')}
              sub={busy && !own ? t('cal.planner_h', { h: hm(busy) }) : ''}
            >
              <Step
                testID="cal-free"
                text={hm(free)}
                onLess={() => act.free(day, Math.max(0, Math.ceil(free / 30) * 30 - 30))}
                onMore={() => act.free(day, Math.min(MOST_FREE, Math.floor(free / 30) * 30 + 30))}
              />
            </Row>
          )}
          <Row plain name={t('cal.giorno_libero')}>
            <Switch
              testID="cal-day-off"
              accessibilityLabel={t('cal.giorno_libero')}
              value={own && free === 0}
              onValueChange={(on) => act.free(day, on ? 0 : null)}
              trackColor={{ true: '#34C759' }}
            />
          </Row>
        </>
      )}
    </View>
  );
}

/* ---------------- choosing a project ---------------- */

/** The projects as a tree one opens, or found by name. */
export function PickWindow({
  none,
  onPick,
}: {
  /** «No project» is an answer too */
  none?: boolean;
  onPick: (id: string | null) => void;
}) {
  const { model, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const q = query.trim().toLowerCase();
  const found = useMemo(
    () =>
      q
        ? [...model.pens.values()]
            .filter((p) => p.name.toLowerCase().includes(q))
            .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q))
            .slice(0, 60)
        : [],
    [model, q],
  );
  const pick = (id: string | null) => {
    haptic.tap();
    onPick(id);
    back();
  };
  const line = (id: string | null, deep: number, sub: string, inside: boolean) => {
    const p = id ? model.pen(id) : null;
    return (
      <View
        key={id ?? 'none'}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: deep * 22,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
        }}
      >
        <Pressable
          testID={`cal-pick-${id ?? 'none'}`}
          accessibilityRole="button"
          onPress={() => pick(id)}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <View
            style={{
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: p?.color ?? '#8E8E93',
            }}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: c.t, fontSize: 16.5, fontWeight: '600' }}>
              {p?.name ?? t('cal.senza_progetto')}
            </Text>
            {sub ? (
              <Text numberOfLines={1} style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>
                {sub}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {inside && id ? (
          <Pressable
            testID={`cal-pick-open-${id}`}
            accessibilityRole="button"
            accessibilityLabel={p!.name}
            accessibilityState={{ expanded: open.has(id) }}
            onPress={() => {
              const next = new Set(open);
              if (!next.delete(id)) next.add(id);
              setOpen(next);
            }}
            style={{ width: 48, height: 52, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ic name={open.has(id) ? 'down' : 'right'} size={17} color={c.t2} />
          </Pressable>
        ) : null}
      </View>
    );
  };
  const tree = (parent: string | null, deep: number): ReactNode[] =>
    model
      .children(parent)
      .flatMap((id) => [
        line(id, deep, '', model.children(id).length > 0),
        ...(open.has(id) ? tree(id, deep + 1) : []),
      ]);
  return (
    <View testID="cal-pick">
      <Head title={t('cal.quale_progetto')} button={t('cal.annulla')} onButton={back} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          marginTop: 12,
          marginBottom: 4,
          paddingHorizontal: 14,
          borderRadius: 18,
          backgroundColor: c.key,
        }}
      >
        <Ic name="search" size={18} width={2.2} color={c.t2} />
        <TextInput
          testID="cal-pick-search"
          accessibilityLabel={t('cal.cerca')}
          value={query}
          onChangeText={setQuery}
          placeholder={t('cal.cerca')}
          placeholderTextColor={c.t2}
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, minWidth: 0, height: 46, padding: 0, color: c.t, fontSize: 17 }}
        />
      </View>
      {q ? (
        found.length ? (
          found.map((p) => line(p.id, 0, model.where(p.id), false))
        ) : (
          <Nothing>{t('cal.nessuno')}</Nothing>
        )
      ) : (
        <>
          {none ? line(null, 0, '', false) : null}
          {tree(null, 0)}
        </>
      )}
    </View>
  );
}

/* ---------------- an important date ---------------- */

const clock = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const noon = (iso: string) => new Date(`${iso}T12:00:00`);

/** The system's picker of a day or of an hour, inside a window; Android opens its own. */
function Picker({
  testID,
  mode,
  value,
  min,
  onChange,
}: {
  testID: string;
  mode: 'date' | 'time';
  value: Date;
  min?: Date;
  onChange: (d: Date) => void;
}) {
  const c = useCl();
  return (
    <View style={{ alignItems: 'center', marginTop: 8, marginHorizontal: -8 }}>
      <DateTimePicker
        testID={testID}
        value={value}
        mode={mode}
        minimumDate={min}
        display={mode === 'date' ? 'inline' : 'spinner'}
        themeVariant={c.dark ? 'dark' : 'light'}
        onValueChange={(_, d) => {
          if (d) onChange(d);
        }}
      />
    </View>
  );
}
const askAndroid = (mode: 'date' | 'time', value: Date, onChange: (d: Date) => void, min?: Date) =>
  DateTimePickerAndroid.open({
    value,
    mode,
    is24Hour: true,
    minimumDate: min,
    onValueChange: (_, d) => d && onChange(d),
  });

/** A new important date, or one to change: it is an event of the planner. */
export function DateWindow({
  day,
  project,
  event,
}: {
  day: number;
  project: string | null;
  event?: CalEvent;
}) {
  const { model, act, words, back, open } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const [v, setV] = useState({
    title: event?.title ?? '',
    day: event ? event.from : I(day),
    high: event?.high ?? true,
    project: event ? event.project : project,
    time: event?.time ?? null,
  });
  const [sure, setSure] = useState(false);
  const [picking, setPicking] = useState<'date' | 'time' | null>(null);
  const p = v.project ? model.pens.get(v.project) : undefined;
  const save = () => {
    if (!v.title.trim()) return;
    act.saveDate({ ...v, title: v.title.trim() }, event ?? null);
    back();
  };
  const ask = (mode: 'date' | 'time') => {
    const value = mode === 'date' ? noon(v.day) : new Date(`${v.day}T${v.time ?? '09:00'}:00`);
    const put = (d: Date) =>
      setV((x) => (mode === 'date' ? { ...x, day: isoOf(d) } : { ...x, time: clock(d) }));
    if (Platform.OS === 'android') askAndroid(mode, value, put);
    else {
      if (mode === 'time' && !v.time) setV({ ...v, time: '09:00' });
      setPicking(picking === mode ? null : mode);
    }
  };
  const button = (o: {
    testID: string;
    label: string;
    icon: ReactNode;
    bg?: string;
    ink?: string;
    wide?: boolean;
    on?: boolean;
    onPress: () => void;
  }) => (
    <Pressable
      testID={o.testID}
      accessibilityRole="button"
      accessibilityState={o.on === undefined ? undefined : { selected: o.on }}
      onPress={o.onPress}
      style={{
        flexGrow: 1,
        flexBasis: o.wide ? '100%' : '46%',
        minWidth: 0,
        minHeight: 50,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        paddingHorizontal: 14,
        borderRadius: 25,
        backgroundColor: o.bg ?? c.key,
      }}
    >
      {o.icon}
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, color: o.ink ?? c.t, fontSize: 15.5, fontWeight: '600' }}
      >
        {o.label}
      </Text>
    </Pressable>
  );
  return (
    <View testID="cal-date">
      <Head title={words.date(N(v.day))} button={t('cal.salva')} onButton={save} />
      <TextInput
        testID="cal-date-title"
        accessibilityLabel={t('cal.ev_nome')}
        autoFocus={!event}
        value={v.title}
        maxLength={180}
        onChangeText={(title) => setV({ ...v, title })}
        onSubmitEditing={save}
        returnKeyType="done"
        placeholder={t('cal.ev_nome')}
        placeholderTextColor={c.t3}
        style={{
          marginTop: 10,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
          color: c.t,
          fontSize: 20,
          fontWeight: '600',
          letterSpacing: -0.4,
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 16 }}>
        {button({
          testID: 'cal-date-high',
          label: t('cal.molto_imp'),
          icon: <Ic name="flag" size={18} color={v.high ? '#fff' : RED} />,
          bg: v.high ? '#C9302C' : undefined,
          ink: v.high ? '#fff' : undefined,
          on: v.high,
          onPress: () => setV({ ...v, high: true }),
        })}
        {button({
          testID: 'cal-date-low',
          label: t('cal.imp'),
          icon: <Ic name="flag" size={18} color={v.high ? YELLOW : '#1C1908'} />,
          bg: v.high ? undefined : '#F2B807',
          ink: v.high ? undefined : '#1C1908',
          on: !v.high,
          onPress: () => setV({ ...v, high: false }),
        })}
        {event ? null : (
          <>
            {button({
              testID: 'cal-date-project',
              label: p?.name ?? t('cal.senza_progetto'),
              icon: (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: p?.color ?? '#8E8E93',
                  }}
                />
              ),
              onPress: () =>
                open({
                  kind: 'pick',
                  none: true,
                  onPick: (id) => setV((x) => ({ ...x, project: id })),
                }),
            })}
            {button({
              testID: 'cal-date-time',
              label: v.time ?? t('cal.tutto_g'),
              icon: <Ic name="clock" size={18} width={2.2} color={c.t} />,
              onPress: () => ask('time'),
            })}
          </>
        )}
        {event && !event.repeats
          ? button({
              testID: 'cal-date-day',
              label: words.date(N(v.day)),
              icon: <Ic name="flag" size={18} width={2.2} color={c.t} />,
              wide: true,
              onPress: () => ask('date'),
            })
          : null}
      </View>
      {picking ? (
        <Picker
          testID="cal-date-picker"
          mode={picking}
          value={picking === 'date' ? noon(v.day) : new Date(`${v.day}T${v.time ?? '09:00'}:00`)}
          onChange={(d) =>
            setV((x) => (picking === 'date' ? { ...x, day: isoOf(d) } : { ...x, time: clock(d) }))
          }
        />
      ) : null}
      {picking === 'time' ? (
        <Link
          testID="cal-date-allday"
          label={t('cal.tutto_g')}
          onPress={() => {
            setPicking(null);
            setV({ ...v, time: null });
          }}
          style={{ alignSelf: 'center' }}
        />
      ) : null}
      {event ? (
        <Link
          testID="cal-date-remove"
          label={t(sure ? 'cal.sicuro' : 'cal.togli')}
          color={c.no}
          onPress={() => {
            if (!sure) {
              setSure(true);
              return;
            }
            act.removeDate(event);
            back();
          }}
          style={{ marginTop: 10 }}
        />
      ) : null}
    </View>
  );
}

/** The deadline or the target of a project. */
export function DeadlineWindow({ id, which }: { id: string; which: 'due' | 'target' }) {
  const { model, act, words, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const p = model.pens.get(id);
  const [open, setOpen] = useState(false);
  if (!p) return null;
  const now = p[which];
  const value = noon(I(now ?? model.today));
  const put = (d: Date) => {
    act.deadline(id, which, isoOf(d));
    back();
  };
  return (
    <View testID="cal-deadline">
      <Head
        title={p.name}
        color={wordColor(p.color, c.dark)}
        sub={t(which === 'due' ? 'cal.scadenza' : 'cal.obiettivo')}
        button={t('cal.indietro')}
        onButton={back}
      />
      <View style={{ marginTop: 10 }}>
        <Choice
          first
          testID="cal-deadline-day"
          icon="flag"
          iconColor={which === 'due' ? RED : YELLOW}
          name={now === null ? t('cal.senza_data') : words.date(now)}
          onPress={() =>
            Platform.OS === 'android' ? askAndroid('date', value, put) : setOpen(!open)
          }
        />
      </View>
      {open ? (
        <Picker testID="cal-deadline-picker" mode="date" value={value} onChange={put} />
      ) : null}
      {now === null ? null : (
        <Link
          testID="cal-deadline-remove"
          label={t('cal.togli_data')}
          color={c.no}
          onPress={() => {
            act.deadline(id, which, null);
            back();
          }}
          style={{ marginTop: 10 }}
        />
      )}
    </View>
  );
}

/* ---------------- up to when, and what comes first ---------------- */

/** Up to when the ink is looked at. */
export function UntilWindow() {
  const { model, act, words, back } = useCal();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const d = model.data;
  const [y, m] = d.today.split('-').map(Number);
  const endOf = (k: number) => isoOf(new Date(y!, m! - 1 + k + 1, 0, 12));
  const chosen = d.untilChosen ? d.until : null;
  const put = (day: string | null) => {
    act.times((x) => ({ ...x, until: day }));
    back();
  };
  const min = noon(d.today);
  const pick = (x: Date) => {
    if (isoOf(x) >= d.today) put(isoOf(x));
  };
  return (
    <View testID="cal-until">
      <Head
        title={t('cal.fino_t')}
        sub={t('cal.fino_s')}
        button={t('cal.indietro')}
        onButton={back}
      />
      <View style={{ marginTop: 10 }}>
        <Choice
          first
          testID="cal-until-auto"
          name={t('cal.fino_auto')}
          sub={t('cal.fino_auto_s')}
          on={chosen === null}
          onPress={() => put(null)}
        />
        {[0, 1].map((k) => (
          <Choice
            key={k}
            testID={`cal-until-month-${k}`}
            name={t(k ? 'cal.fino_mese2' : 'cal.fino_mese')}
            sub={words.date(N(endOf(k)))}
            on={chosen === endOf(k)}
            onPress={() => put(endOf(k))}
          />
        ))}
        <Choice
          testID="cal-until-day"
          name={t('cal.fino_giorno')}
          sub={chosen ? words.date(N(chosen)) : ''}
          onPress={() =>
            Platform.OS === 'android'
              ? askAndroid('date', noon(d.until), pick, min)
              : setOpen(!open)
          }
        />
      </View>
      {open ? (
        <Picker
          testID="cal-until-picker"
          mode="date"
          value={noon(d.until < d.today ? addDays(d.today, 1) : d.until)}
          min={min}
          onChange={pick}
        />
      ) : null}
    </View>
  );
}

/** What is a must, and what can wait. */
export function PriorityWindow() {
  const { model, act, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  return (
    <View testID="cal-priority">
      <Head
        title={t('cal.pm_prima')}
        sub={t('cal.pm_prima_s')}
        button={t('cal.indietro')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        {model
          .roots()
          .filter((id) => model.left(id) || model.pen(id).week)
          .map((id, i) => {
            const p = model.pen(id);
            return (
              <View
                key={id}
                style={{
                  paddingVertical: 12,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: c.line,
                }}
              >
                <Text
                  style={{ color: wordColor(p.color, c.dark), fontSize: 17, fontWeight: '700' }}
                >
                  {p.name}
                </Text>
                <Segment
                  testID={`cal-prio-${id}`}
                  value={p.prio}
                  items={[
                    { id: 'must', label: t('cal.obbligo') },
                    { id: 'should', label: t('cal.normale') },
                    { id: 'nice', label: t('cal.aspetta') },
                  ]}
                  onChange={(prio) => act.priority(id, prio)}
                />
              </View>
            );
          })}
      </View>
    </View>
  );
}
