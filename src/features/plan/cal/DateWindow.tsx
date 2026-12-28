import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { strokePath } from '../calGrid';
import { hm, hoursText, I, N, strokeColor, wordColor, type CalModel } from '../calModel';
import { useCal, type CalPage } from './api';
import { Flag, RED, useCl, YELLOW } from './look';
import { Choice, Head, Ic, Link } from './parts';
import { askAndroid, clock, isoOf, noon, Picker } from './pickers';

/** The important dates: events of the planner, linked to a project, and the deadlines of the projects. */

/** How many lines `DatesOn` has on a day. */
export const datesOn = (model: CalModel, day: number) =>
  model.eventsOn(day).length +
  [...model.pens.values()].reduce((n, p) => n + +(p.due === day) + +(p.target === day), 0);

/** The dates of a day, to be touched to change them. The flag is empty and dashed until the date is of a project. */
export function DatesOn({ day, project }: { day: number; project: string | null }) {
  const { model, open } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const line = (o: {
    id: string;
    high: boolean;
    alone?: boolean;
    name: string;
    sub: string;
    color: string;
    onPress: () => void;
  }) => (
    <Pressable
      key={o.id}
      testID={`cal-event-${o.id}`}
      accessibilityRole="button"
      onPress={o.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 70,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Flag high={o.high} alone={o.alone} size={44} bg="transparent" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          style={{ color: c.t, fontSize: 17, fontWeight: '700', letterSpacing: -0.34 }}
        >
          {o.name}
        </Text>
        {o.sub ? (
          <Text numberOfLines={1} style={{ color: o.color, fontSize: 14, fontWeight: '600' }}>
            {o.sub}
          </Text>
        ) : null}
      </View>
      <Ic name="right" size={16} color={c.t2} />
    </Pressable>
  );
  return (
    <>
      {model.eventsOn(day).map((e) => {
        const p = e.project ? model.pens.get(e.project) : undefined;
        return line({
          id: e.id,
          high: e.high,
          alone: !p,
          name: e.title,
          sub: `${p?.name ?? t('cal.collega_p')}${e.time ? `, ${e.time}` : ''}`,
          color: p ? wordColor(p.own, c.dark) : c.call,
          onPress: () => open({ kind: 'date', day, project, event: e }),
        });
      })}
      {[...model.pens.values()].flatMap((p) =>
        (['due', 'target'] as const)
          .filter((which) => p[which] === day)
          .map((which) =>
            line({
              id: `${which}-${p.id}`,
              high: which === 'due',
              name: p.name,
              sub: model.where(p.id) || t(which === 'due' ? 'cal.scadenza' : 'cal.obiettivo'),
              color: wordColor(p.own, c.dark),
              onPress: () => open({ kind: 'deadline', id: p.id, which }),
            }),
          ),
      )}
    </>
  );
}

const NAME_H = 50;

/** The name of a date under the highlighter of its project; without one, the dashed outline that waits for it. */
function MarkedName({
  value,
  placeholder,
  color,
  sweep,
  focus,
  onChange,
  onDone,
}: {
  value: string;
  placeholder: string;
  /** null = no project yet */
  color: string | null;
  /** goes up each time the highlighter has to pass */
  sweep: number;
  focus: boolean;
  onChange: (v: string) => void;
  onDone: () => void;
}) {
  const c = useCl();
  const still = useReducedMotion();
  const [room, setRoom] = useState(0);
  const [text, setText] = useState(0);
  const w = Math.min(room, Math.ceil(text) + 44);
  const seen = useSharedValue(1);
  useEffect(() => {
    if (!sweep || still) return;
    seen.set(0);
    seen.set(withTiming(1, { duration: 500, easing: Easing.bezier(0.3, 0.1, 0.2, 1) }));
  }, [sweep, still, seen]);
  const cut = useAnimatedStyle(() => ({ width: (w + 4) * seen.get() }), [w]);
  const letters = { fontSize: 21, fontWeight: '700', letterSpacing: -0.42 } as const;
  return (
    <View
      onLayout={(e) => setRoom(e.nativeEvent.layout.width)}
      style={{ height: NAME_H, marginTop: 14, marginHorizontal: -4 }}
    >
      {w > 44 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { position: 'absolute', left: -2, top: -2, height: NAME_H + 4, overflow: 'hidden' },
            cut,
          ]}
        >
          <Svg width={w + 4} height={NAME_H + 4} viewBox={`-2 -2 ${w + 4} ${NAME_H + 4}`}>
            <Path
              testID={color ? 'cal-date-marked' : 'cal-date-waiting'}
              d={strokePath(w, NAME_H, 7)}
              fill={color ?? 'none'}
              stroke={color ?? c.t3}
              strokeWidth={color ? 3 : 2}
              strokeDasharray={color ? undefined : [6, 6]}
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      ) : null}
      {/* how long the name is */}
      <View pointerEvents="none" style={{ position: 'absolute', width: 2000, opacity: 0 }}>
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onLayout={(e) => setText(e.nativeEvent.layout.width)}
          style={[letters, { alignSelf: 'flex-start' }]}
        >
          {value || placeholder}
        </Text>
      </View>
      <TextInput
        testID="cal-date-title"
        accessibilityLabel={placeholder}
        autoFocus={focus}
        value={value}
        maxLength={180}
        onChangeText={onChange}
        onSubmitEditing={onDone}
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={color ? 'rgba(255,255,255,.75)' : c.t3}
        style={[
          letters,
          {
            zIndex: 1,
            height: NAME_H,
            paddingVertical: 0,
            paddingHorizontal: 20,
            color: color ? '#fff' : c.t,
          },
        ]}
      />
    </View>
  );
}

/** «43 days left». */
const awayText = (n: number, t: (k: string, v?: Record<string, unknown>) => string) =>
  n === 0
    ? t('cal.oggi_stesso').replace(/^./, (x) => x.toUpperCase())
    : n === 1
      ? t('cal.manca_uno')
      : n > 0
        ? t('cal.mancano', { n })
        : `${-n} ${t(n === -1 ? 'cal.giorno_fa' : 'cal.fa')}`;

/** A new important date, or one to change. A day that has some already shows them over the new one. */
export function DateWindow({ day, project, event, only }: Extract<CalPage, { kind: 'date' }>) {
  const { model, act, words, back, open, swap } = useCal();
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
  const [sweep, setSweep] = useState(0);
  const [picking, setPicking] = useState<'date' | 'time' | null>(null);
  const p = v.project ? model.pens.get(v.project) : undefined;
  const others = event || only ? 0 : datesOn(model, N(v.day));
  const keep = () => {
    if (!v.title.trim()) return false;
    act.saveDate({ ...v, title: v.title.trim() }, event ?? null);
    return true;
  };
  const save = () => {
    // nothing written under the dates of the day: one was only looking at them
    if (keep() || others) back();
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
  const link = () =>
    open({
      kind: 'pick',
      none: true,
      value: v.project,
      like: v.title,
      onPick: (id) => {
        if (id && id !== v.project) {
          haptic.success();
          setSweep((n) => n + 1);
        }
        setV((x) => ({ ...x, project: id }));
      },
    });
  const left = p ? model.dailyFor(p.id, N(v.day)) : null;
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
      <Head
        title={words.date(N(v.day))}
        sub={awayText(N(v.day) - model.today, (k, x) => String(t(k as 'cal.fa', x as never)))}
        button={t('cal.salva')}
        onButton={save}
      />
      {others ? (
        <View style={{ marginTop: 8 }}>
          <DatesOn day={N(v.day)} project={project} />
        </View>
      ) : null}
      <MarkedName
        value={v.title}
        placeholder={t(others ? 'cal.altra_data' : 'cal.ev_nome')}
        color={p ? strokeColor(p.own) : null}
        sweep={sweep}
        focus={!event && !others}
        onChange={(title) => setV({ ...v, title })}
        onDone={save}
      />
      {others && !v.title ? (
        <View style={{ height: 14 }} />
      ) : (
        <Pressable
          testID="cal-date-project"
          accessibilityRole="button"
          onPress={link}
          style={({ pressed }) => ({
            minHeight: 44,
            marginTop: 4,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          {p ? null : <Ic name="link" size={17} width={2.3} color={c.call} />}
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              color: p ? wordColor(p.own, c.dark) : c.call,
              fontSize: 16,
              fontWeight: '700',
            }}
          >
            {p?.name ?? t('cal.data_sola')}
          </Text>
          {left ? (
            <Text style={{ color: c.t2, fontSize: 14.5, fontWeight: '500' }}>
              {left.day
                ? t('cal.per_data', { h: hoursText(left.all), g: hm(left.day) })
                : t('cal.per_data0', { h: hoursText(left.all) })}
            </Text>
          ) : null}
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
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
        {event
          ? null
          : button({
              testID: 'cal-date-time',
              label: v.time ?? t('cal.tutto_g'),
              icon: <Ic name="clock" size={18} width={2.2} color={c.t} />,
              wide: true,
              onPress: () => ask('time'),
            })}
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
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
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
          />
          <Link
            testID="cal-date-another"
            icon="plus"
            label={t('cal.altra')}
            onPress={() => {
              keep();
              swap({ kind: 'date', day: N(event.from), project: null });
            }}
          />
        </View>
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
        color={wordColor(p.own, c.dark)}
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
