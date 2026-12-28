import { memo, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { hoursText, wordColor, type CalModel, type InkDraft, type Pen } from '../calModel';
import { useCal } from './api';
import { Bottle, FullPen, InkClock, Stripes } from './Ink';
import { useCl, type Cl } from './look';
import { Choice, Head, Link } from './parts';
import { UndoHere } from './UndoHere';

/** the hours go one by one */
const HOUR = 60;

/** One pen that is filled and emptied with a finger. A tap opens its parts. */
const InkPen = memo(function InkPen({
  pen,
  minutes,
  cap,
  w,
  h,
  note,
  repeats,
  live,
  c,
  /** minutes for each point of the finger */
  scale,
  min,
  max,
  onLive,
  onDrag,
  onDrop,
  onTap,
}: {
  pen: Pen;
  minutes: number;
  cap: number;
  w: number;
  h: number;
  note: string;
  /** how much of it is for what repeats */
  repeats: number;
  live: boolean;
  c: Cl;
  scale: number;
  /** what repeats in it: it does not go under that */
  min: number;
  max: number;
  onLive: (id: string | null) => void;
  onDrag: (id: string, minutes: number) => void;
  onDrop: (id: string) => void;
  onTap: (id: string) => void;
}) {
  // what it had when the finger took it
  const [grip, setGrip] = useState<{ minutes: number; scale: number; max: number } | null>(null);
  const at = grip ?? { minutes, scale, max };
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    activeOffsetY: [-6, 6],
    failOffsetX: [-10, 10],
    onActivate: () => {
      setGrip({ minutes, scale, max });
      onLive(pen.id);
    },
    onUpdate: (e) => {
      const m = at.minutes - e.translationY * at.scale;
      onDrag(pen.id, Math.max(min, Math.min(at.max, Math.round(m / HOUR) * HOUR)));
    },
    onDeactivate: () => {
      setGrip(null);
      onDrop(pen.id);
    },
  });
  const step = (by: 1 | -1) => {
    const m = minutes + by * HOUR;
    if (m < 0 || m > max) return;
    onDrag(pen.id, m);
    onDrop(pen.id);
  };
  return (
    <GestureDetector gesture={pan}>
      <Pressable
        testID={`cal-ink-${pen.id}`}
        accessibilityRole="adjustable"
        accessibilityLabel={pen.name}
        accessibilityValue={{ text: hoursText(minutes) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        onPress={() => onTap(pen.id)}
        style={{ alignItems: 'center', gap: 2 }}
      >
        <FullPen
          color={pen.color}
          minutes={minutes}
          cap={cap}
          w={w}
          h={h}
          font={15}
          handle
          repeats={repeats}
          live={live}
          dark={c.dark}
          text={c.t}
        />
        <Text
          numberOfLines={1}
          style={{
            maxWidth: w,
            color: wordColor(pen.color, c.dark),
            fontSize: 12.5,
            fontWeight: '700',
            letterSpacing: -0.25,
          }}
        >
          {pen.name}
        </Text>
        <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '500' }}>{note || ' '}</Text>
      </Pressable>
    </GestureDetector>
  );
});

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

/**
 * The ink. The bottle is the time one has up to a day, the pens are the hours left to the projects: a pen dragged up takes ink from
 * the bottle. Inside a project (`of`) it is the project that is shared among its parts.
 */
export function InkWindow({ of }: { of: string | null }) {
  const { model, act, words, back, swap, open } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // the hours while a pen is dragged; once they are saved they are in the model, and these are no longer looked at
  const [moving, setMoving] = useState<{ hours: InkDraft; of: CalModel } | null>(null);
  const latest = useRef<InkDraft | null>(null);
  const draft = moving?.of === model ? moving.hours : undefined;
  const [live, setLive] = useState<string | null>(null);

  const inside = model.children(of);
  const total = of ? model.inPen(of, draft) : model.allTime();
  const spare = of ? model.toGive(of, draft) : model.spare(draft);
  /** what the days take gives way to the hours given by hand */
  const soft = model.daysInside(of);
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
  const sub = me
    ? t('cal.ink_di_sub', { n: me.name, h: hoursText(total) })
    : even
      ? t('cal.ink_sub_zero', { h: hoursText(total) })
      : t(spare < 0 ? 'cal.ink_sub_troppo' : 'cal.ink_sub');

  const drag = (id: string, minutes: number) => {
    if (minutes === model.inPen(id, draft)) return;
    if (minutes % 300 === 0) haptic.select();
    latest.current = model.fill(id, minutes);
    setMoving({ hours: latest.current, of: model });
  };
  const drop = () => {
    setLive(null);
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
    <UndoHere kind="ink" testID="cal-ink-undo" top={of ? 0 : -3} onUndo={() => setMoving(null)} />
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
              const m = model.inPen(id, draft);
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
                  min={again}
                  max={model.inPen(id) + Math.max(0, spare) + soft - model.fromDays(id)}
                  note={
                    m && !model.left(id, draft)
                      ? model.fromDays(id, draft) < 1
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
