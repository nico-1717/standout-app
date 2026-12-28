import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { hoursText, wordColor, type CalModel, type InkDraft } from '../calModel';
import { glassesOf, roomOf, widen, type Glass } from '../share';
import { useCal } from './api';
import { Bottle, FullPen, InkClock, Stripes } from './Ink';
import { InkPen } from './InkPen';
import { useCl, type Cl } from './look';
import { Choice, Head, Link } from './parts';
import { ShareInk } from './ShareInk';
import { UndoHere } from './UndoHere';

/** How much goes to what repeats, and to whom: the total in words, and a striped bar shared by the projects. */
function Repeating({ model, c }: { model: CalModel; c: Cl }) {
  const { t } = useTranslation();
  const [w, setW] = useState(0);
  const list = model.repeatShares();
  const all = list.reduce((n, x) => n + x.minutes, 0);
  if (!all) return null;
  const room = w - 3 * (list.length - 1);
  return (
    <View testID="cal-ink-repeats" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Text style={{ marginTop: 12, color: c.t2, fontSize: 15.5, fontWeight: '600' }}>
        <Text style={{ color: c.t, fontWeight: '800' }}>{hoursText(all)}</Text>{' '}
        {t('cal.per_ripeti')}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          height: 14,
          marginTop: 9,
          borderRadius: 7,
          overflow: 'hidden',
        }}
      >
        {w
          ? list.map(({ pen, minutes }) => (
              <View key={pen.id} style={{ flex: minutes / all, minWidth: 12, overflow: 'hidden' }}>
                <Stripes w={Math.max(12, (room * minutes) / all)} h={14} color={pen.own} />
              </View>
            ))
          : null}
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: 14,
          rowGap: 2,
          marginTop: 6,
          justifyContent: list.length === 2 ? 'space-between' : 'flex-start',
        }}
      >
        {list.map(({ pen, minutes }) => (
          <Text
            key={pen.id}
            numberOfLines={1}
            style={{ color: wordColor(pen.own, c.dark), fontSize: 14, fontWeight: '700' }}
          >
            {`${hoursText(minutes)} ${pen.name}`}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The ink of everybody, or of a project among its parts: when they have days to come, it is the time of those days. */
export function InkWindow({ of }: { of: string | null }) {
  const { model } = useCal();
  const glasses = useMemo(
    () => (of && model.children(of).length ? glassesOf(model, of) : []),
    [model, of],
  );
  return of && glasses.length ? (
    <ShareInk key={of} of={of} glasses={glasses} />
  ) : (
    <HourInk of={of} />
  );
}

/**
 * The ink. The bottle is the time one has up to a day, the pens are the hours left to the projects: a pen dragged up takes ink from
 * the bottle. Inside a project (`of`) it is the project that is shared among its parts.
 */
function HourInk({ of }: { of: string | null }) {
  const { model, act, words, back, swap, open } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // the hours while a pen is dragged; once they are saved they are in the model, and these are no longer looked at
  const [moving, setMoving] = useState<{ hours: InkDraft; of: CalModel } | null>(null);
  const latest = useRef<InkDraft | null>(null);
  const draft = moving?.of === model ? moving.hours : undefined;
  const [live, setLive] = useState<string | null>(null);
  // who has highlighted days has the time of those days: its pen gives some of it back, or takes it again
  const glasses = useMemo(() => (of ? [] : glassesOf(model, null)), [model, of]);
  const byDays = (id: string) => glasses.some((g) => g.own.has(id));
  const [pulled, setPulled] = useState<{ id: string; minutes: number; of: CalModel } | null>(null);
  const pull = pulled?.of === model ? pulled : null;
  const next = useRef<Glass[] | null>(null);
  /** a pen that was pulled more than its days hold */
  const [full, setFull] = useState<string | null>(null);
  const inPen = (id: string) => (pull?.id === id ? pull.minutes : model.inPen(id, draft));

  const inside = model.children(of);
  const total = of ? model.inPen(of, draft) : model.allTime();
  const spare = of
    ? model.toGive(of, draft)
    : model.spare(draft) + (pull ? model.inPen(pull.id) - pull.minutes : 0);
  // the ones with hours first, then the empty ones
  const list = of
    ? inside
    : [...inside].sort((a, b) => Number(model.inPen(b) > 0) - Number(model.inPen(a) > 0));
  const h = of ? 206 : 232;
  const most = Math.max(0, ...list.map((id) => model.inPen(id)));
  const cap = of ? Math.max(60, model.inPen(of)) : Math.max(1800, most * 1.35);
  const penW = Math.max(
    46,
    Math.min(
      of ? 62 : 54,
      (Math.min(520, width) - (of ? 152 : 164) - 6 * (list.length - 1)) / Math.max(1, list.length),
    ),
  );
  const even = Math.abs(spare) < 30;
  const me = of ? model.pen(of) : null;

  const title = me
    ? even || spare <= 0
      ? t('cal.ink_di_zero', { n: me.name })
      : t('cal.ink_di', { n: me.name, h: hoursText(spare) })
    : even
      ? t('cal.ink_zero')
      : spare < 0
        ? t('cal.ink_troppo', { h: hoursText(-spare) })
        : t('cal.ink_resta', { h: hoursText(spare) });
  const sub = full
    ? t('cal.dai_piena', { n: model.pen(full).name, h: hoursText(inPen(full)) })
    : me
      ? t('cal.ink_di_sub', { n: me.name, h: hoursText(total) })
      : even
        ? t('cal.ink_sub_zero', { h: hoursText(total) })
        : t(spare < 0 ? 'cal.ink_sub_troppo' : 'cal.ink_sub');

  const drag = (id: string, minutes: number, over?: boolean) => {
    const more = over && byDays(id);
    if (more && full !== id) haptic.warning();
    setFull(more ? id : null);
    if (Math.abs(minutes - inPen(id)) < 0.5) return;
    if (minutes % 300 === 0) haptic.select();
    if (byDays(id)) {
      next.current = widen(glasses, id, model.fromDays(id) + minutes - model.inPen(id));
      setPulled({ id, minutes, of: model });
      return;
    }
    latest.current = model.fill(id, minutes);
    setMoving({ hours: latest.current, of: model });
  };
  const drop = () => {
    setLive(null);
    const days = next.current;
    next.current = null;
    if (days) act.share(null, days);
    const hours = latest.current;
    latest.current = null;
    if (hours && !act.ink(hours)) setMoving(null);
  };
  const halves = () => {
    const all = model.inPen(of!);
    const each = Math.floor(all / list.length / 30) * 30;
    let d: InkDraft = new Map();
    list.forEach((id, i) => (d = model.fill(id, i ? each : all - each * (list.length - 1), d)));
    act.ink(d);
  };

  /** only what was just changed in here */
  const undo = (
    <UndoHere
      kind="ink"
      testID="cal-ink-undo"
      top={of ? 0 : -3}
      onUndo={() => {
        setMoving(null);
        setPulled(null);
        setFull(null);
      }}
    />
  );

  return (
    <InkClock>
      <View testID="cal-ink">
        <Head
          title={title}
          sub={sub}
          button={t('cal.fatto')}
          onButton={back}
          // inside a project the title is long: the button is at the bottom, between the links
          beside={of ? null : undo}
        />
        {of ? null : <Repeating model={model} c={c} />}
        {of ? null : (
          <Link
            testID="cal-ink-until"
            label={t('cal.fino', { d: words.date(model.until) })}
            after="down"
            size={15}
            onPress={() => open({ kind: 'until' })}
            style={{ alignSelf: 'center', marginTop: 6 }}
          />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: 12 }}>
          {me ? (
            <Pressable
              testID="cal-ink-up"
              accessibilityRole="button"
              accessibilityLabel={t('cal.tutte_penne')}
              onPress={() => swap({ kind: 'ink', of: model.parent(of) })}
              style={{ alignItems: 'center', gap: 2 }}
            >
              <FullPen
                color={me.color}
                minutes={total}
                cap={Math.max(cap, 1800)}
                w={96}
                h={250}
                font={27}
                dark={c.dark}
                text={c.t}
              />
              <Text
                numberOfLines={1}
                style={{
                  maxWidth: 112,
                  color: wordColor(me.color, c.dark),
                  fontSize: 14,
                  fontWeight: '700',
                }}
              >
                {me.name}
              </Text>
              <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '500' }}>
                {t('cal.da_dare', { h: hoursText(Math.max(0, spare)) })}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              testID="cal-ink-time"
              accessibilityRole="button"
              onPress={() => open({ kind: 'free' })}
              style={{ alignItems: 'center', gap: 2 }}
            >
              <Bottle
                minutes={Math.max(0, spare)}
                cap={Math.max(60, total) * 0.5}
                w={108}
                h={186}
                font={28}
                dark={c.dark}
                text={c.t}
              />
              <Text style={{ color: c.t, fontSize: 14, fontWeight: '700' }}>
                {t('cal.tuo_tempo')}
              </Text>
              <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '500' }}>
                {t('cal.in_tutto', { h: hoursText(total) })}
              </Text>
            </Pressable>
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: 'flex-end',
              alignItems: 'flex-end',
              gap: 6,
            }}
          >
            {list.map((id) => {
              const pen = model.pen(id);
              const m = inPen(id);
              const [least, most] = byDays(id) ? roomOf(glasses, id) : [0, 0];
              const fixed = model.inPen(id) - model.fromDays(id);
              const done = pen.hours ? pen.done : 0;
              const again = model.repeatedIn(id, undefined, true);
              const days = model.daysToCome(id).length;
              return (
                <InkPen
                  key={id}
                  pen={pen}
                  minutes={m}
                  cap={cap}
                  w={penW}
                  h={h}
                  live={live === id}
                  c={c}
                  scale={cap / (h * 0.8)}
                  repeats={again}
                  min={most ? fixed + least : again}
                  max={most ? fixed + most : model.inPen(id) + Math.max(0, spare)}
                  note={
                    m && !model.left(id, draft)
                      ? model.fromDays(id) < 1
                        ? t('cal.ogni_di')
                        : days === 1
                          ? t('cal.un_g')
                          : t('cal.n_g', { n: days })
                      : m && again >= 30
                        ? t('cal.di_cui_ogni', { h: hoursText(again) })
                        : model.children(id).length && m
                          ? t('cal.sue_parti')
                          : done >= 30
                            ? t('cal.fatte', { h: hoursText(done) })
                            : ''
                  }
                  onLive={setLive}
                  onDrag={drag}
                  onDrop={drop}
                  onTap={(x) => {
                    if (model.children(x).length) swap({ kind: 'ink', of: x });
                  }}
                />
              );
            })}
          </ScrollView>
        </View>
        {of ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 4,
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: c.line,
            }}
          >
            <Link
              testID="cal-ink-all"
              label={t('cal.tutte_penne')}
              size={15.5}
              weight="600"
              onPress={() => swap({ kind: 'ink', of: model.parent(of) })}
            />
            {undo}
            {list.length > 1 ? (
              <Link
                testID="cal-ink-even"
                label={t('cal.parti_uguali')}
                size={15.5}
                weight="600"
                onPress={halves}
              />
            ) : null}
          </View>
        ) : spare < 30 ? (
          <View style={{ marginTop: 10 }}>
            <Choice
              first
              testID="cal-ink-more"
              icon="clock"
              name={t('cal.piu_tempo')}
              sub={t('cal.piu_tempo_s')}
              onPress={() => open({ kind: 'free' })}
            />
          </View>
        ) : null}
      </View>
    </InkClock>
  );
}
