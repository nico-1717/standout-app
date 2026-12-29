import { memo, useEffect, useState } from 'react';
import { Image, Pressable, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';

import { dayOfMonth, monthOf, weekdayOf } from './dates';
import type { EventView } from './events';
import {
  ZOOMS,
  dropMinute,
  pxPerMinute,
  layoutDay,
  majorEvery,
  snapMinutes,
  type Block,
  type Zoom,
} from './layout';
import { minutesOf, timeOf } from './model';
import {
  blockBackground,
  calendarBlock,
  eventColor,
  longHex,
  type PlannerTheme,
} from './plannerTheme';
import { isPlannerThing } from './scope';
import type { Category, Calendar } from './repo';
import { useEventDrag } from './useEventDrag';
import { placeRange, useGridPlace } from './useGridPlace';
import type { WxDay, WxHour } from '@/core/account/accountApi';
import { BandMark, DayIcon } from './DateMarks';
import { eventLook } from './looks';
import { PickRing } from './PickRing';
import { LineIcon } from './PlannerIcons';
import { osmTile, PlacePopup } from './PlaceSearch';
import { wxHourIconName, type WxCtx } from './weather';
import { WxIcon } from './WeatherUi';
import { wxPalette, wxTint } from './weatherIcons';
import { Text } from '@/ui/CappedText';

/** La riga d'ora corrente: si aggiorna ogni minuto (null se non è il giorno mostrato). */
export function useNowMinutes(active: boolean): number | null {
  const calc = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const [now, setNow] = useState(calc);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(calc()), 30_000);
    return () => clearInterval(id);
  }, [active]);
  return active ? now : null;
}

interface Look {
  pt: PlannerTheme;
  categories: Category[];
  calendars: Calendar[];
  /** nel planner: i calendari che sono suoi. Quello che non è suo è un appuntamento, e si vede bianco con l'iconcina */
  own?: ReadonlySet<string>;
}
const isAppointment = (look: Look, ev: EventView) => !!look.own && !isPlannerThing(ev, look.own);

const catOf = (look: Look, ev: EventView) =>
  look.categories.find((c) => c.uuid === ev.categoryUuid) ?? null;
const calOf = (look: Look, ev: EventView) =>
  look.calendars.find((x) => x.uuid === ev.calendarUuid) ?? null;
const calColor = (look: Look, ev: EventView) => {
  const c = calOf(look, ev);
  return c && !c.is_default && c.color ? longHex(c.color, '') : null;
};

/** La casellina di un task: piena quando è fatto. */
export function CheckBox({
  color,
  done,
  pt,
  onPress,
  testID,
}: {
  color: string;
  done: boolean;
  pt: PlannerTheme;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      hitSlop={10}
      onPress={onPress}
      style={{
        width: 15,
        height: 15,
        borderRadius: 6,
        marginTop: 0.5,
        borderWidth: done ? 0 : 1.1,
        borderColor: mix(color, pt.hair2.startsWith('#') ? pt.hair2 : '#C9C2B8', 0.7),
        backgroundColor: done ? mix(color, '#FFFFFF', 0.85) : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {done ? <Text style={{ color: pt.onAccent, fontSize: 10, lineHeight: 12 }}>✓</Text> : null}
    </Pressable>
  );
}

/** il nome (16) e l'orario (1 + 13) di un blocco: il tastino del pomodoro è alto quanto loro */
const PLAY = 30;

/** il triangolo di «avvia», disegnato coi bordi: un filo a destra del centro, dove l'occhio lo vede in mezzo */
function PlayMark({ size, color }: { size: number; color: string }) {
  return (
    <View
      style={{
        width: 0,
        height: 0,
        marginLeft: size * 0.22,
        borderTopWidth: size / 2,
        borderBottomWidth: size / 2,
        borderLeftWidth: size * 0.84,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
        borderLeftColor: color,
      }}
    />
  );
}

/**
 * Un blocco nella griglia del giorno. La posizione e l'altezza seguono la densità viva (`ppm`, un valore condiviso)
 * sul thread dell'interfaccia, come `top: calc(var(--pxm) * minuti)` del sito: pizzicando non si ridisegna niente.
 * Cosa scrivere dentro (una riga o più, l'orario) si decide dallo scatto: con la densità più bassa di quello scatto.
 */
export function EventBlock(
  p: Look & {
    block: Block;
    ppm: SharedValue<number>;
    /** lo scatto di adesso (le etichette e la forma del blocco cambiano solo con lui) */
    zoom: Exclude<Zoom, 'agenda'>;
    gutter: number;
    width: number;
    snap: number;
    onOpen: (ev: EventView) => void;
    onToggle: (ev: EventView) => void;
    now?: number | null;
    onMove?: (ev: EventView, startMin: number) => void;
    onDragActive?: (active: boolean) => void;
    /** tenuto premuto e lasciato: comincia la selezione */
    onHold?: (ev: EventView) => void;
    /** in selezione: il tocco sceglie l'evento invece di aprirlo */
    onPick?: (ev: EventView) => void;
    picked?: boolean;
    /** il tastino sui blocchi di un progetto: fa partire il suo pomodoro */
    onFocus?: (ev: EventView) => void;
  },
) {
  const { pt, block, ppm } = p;
  const { t } = useTranslation();
  const [placeOpen, setPlaceOpen] = useState(false);
  // la densità di quando si è preso il blocco in mano: serve a scegliere dove cade, e non cambia durante il trascinamento
  const [dragPpm, setDragPpm] = useState(0);
  const drag = useEventDrag({
    onDrop: (dy) => {
      if (dy !== 0)
        p.onMove?.(block.ev, dropMinute(block.top, block.height, dy, dragPpm || ppm.value, p.snap));
    },
    onHold: p.onHold ? () => p.onHold?.(block.ev) : undefined,
    onActive: (a) => {
      if (a) setDragPpm(ppm.value);
      p.onDragActive?.(a);
    },
  });
  const dragging = drag.dy !== null;
  const top = dragging
    ? dropMinute(block.top, block.height, drag.dy ?? 0, dragPpm || 1, p.snap)
    : block.top;
  const ev = block.ev;
  const color = eventColor(pt, ev, catOf(p, ev), calOf(p, ev));
  const white = isAppointment(p, ev) ? calendarBlock(pt) : null;
  const cal = white ? null : calColor(p, ev);
  const colW = p.width / block.cols;
  // la forma si decide con la densità più bassa dello scatto: dentro lo scatto il blocco può solo crescere
  const base = Math.max(18, block.height * pxPerMinute(p.zoom) - 1);
  const tall = base >= 40 || dragging;
  const showBox = ev.type === 'task' || !!ev.habitUuid;
  // un posto: il tastino con il popup; con le coordinate anche la mappa di sfondo
  const placeText = ev.placeName || ev.location;
  const hasPlace = !!placeText && !p.onPick;
  const hasPoint = ev.placeLat !== null && ev.placeLon !== null;
  const pinSize = base < 28 ? 14 : 18;
  // il tastino del pomodoro: alto quanto nome e orario insieme; su un blocco basso si stringe con lui, su uno stretto
  // (più giorni affiancati) è più piccolo, e se accanto non resta posto per leggere il nome non c'è
  const focus = ev.projectUuid && !p.onPick && colW - 3 >= 96 ? p.onFocus : undefined;
  const wide = colW - 3 >= 130;
  const play = focus ? Math.min(wide ? PLAY : 22, Math.max(14, base - 4)) : 0;
  const textLeft = focus ? play + (wide ? 16 : 13) : 8;
  // accanto al tastino di un blocco stretto si va a capo in mezzo alle parole: una riga sola, e dell'orario l'inizio
  const tight = !!focus && !wide;
  const frame = useAnimatedStyle(() => ({
    transform: [{ translateY: top * ppm.value }],
    height: Math.max(18, block.height * ppm.value - 1),
  }));
  return (
    <Animated.View
      // il responder del trascinamento sta qui, sul contenitore: il Pressable sovrascrive i suoi gestori di movimento
      {...drag.panHandlers}
      style={[
        {
          position: 'absolute',
          top: 0,
          zIndex: dragging ? 20 : 0,
          // un evento già finito (oggi) si fa più leggero, come `.pl-is-past` del sito
          opacity: dragging ? 0.92 : p.now != null && block.top + block.height < p.now ? 0.52 : 1,
          left: p.gutter + colW * block.col,
          width: colW - 3,
          borderRadius: 12,
          // la spunta di un evento scelto esce dall'angolo
          overflow: p.picked ? 'visible' : 'hidden',
          backgroundColor: white?.bg ?? blockBackground(pt, color, ev.importance),
          borderWidth: cal ? 1.6 : 0.5,
          borderColor: white
            ? white.ring
            : cal
              ? mix(cal, blockBackground(pt, color, ev.importance), 0.45)
              : mix(color, pt.card.startsWith('#') ? pt.card : '#FFFDFA', 0.55),
        },
        frame,
      ]}
    >
      {hasPoint && hasPlace ? (
        <View
          testID={`ev-mapbg-${ev.uid}`}
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0.26 }}
        >
          <Image
            source={{ uri: osmTile(ev.placeLat!, ev.placeLon!, 15) }}
            resizeMode="cover"
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      ) : null}
      <Pressable
        testID={`ev-${ev.uid}`}
        accessibilityRole="button"
        onPress={() => (p.onPick ? p.onPick(ev) : p.onOpen(ev))}
        onLongPress={p.onMove && !p.onPick ? drag.arm : undefined}
        onPressOut={p.onMove && !p.onPick ? drag.release : undefined}
        delayLongPress={300}
        style={{
          flex: 1,
          paddingVertical: base < 28 ? 2 : 5,
          paddingHorizontal: 8,
          paddingLeft: textLeft,
          // su un blocco basso nome e tastino stanno insieme nel mezzo
          justifyContent: focus && !tall ? 'center' : 'flex-start',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: white ? 4 : 3,
            backgroundColor: white
              ? color
              : pt.style === 'standard'
                ? (cal ?? color)
                : mix(cal ?? color, '#FFFFFF', 0.82),
          }}
        />
        <View
          style={{
            flexDirection: 'row',
            gap: 6,
            alignItems: 'flex-start',
          }}
        >
          {showBox && !p.onPick ? (
            <CheckBox
              testID={`box-${ev.uid}`}
              color={color}
              done={ev.done}
              pt={pt}
              onPress={() => p.onToggle(ev)}
            />
          ) : null}
          <Text
            numberOfLines={tall && !tight ? 3 : 1}
            style={{
              flexGrow: hasPlace || white ? 0 : 1,
              flexShrink: 1,
              color: white ? white.ink : ev.done ? pt.ink2 : pt.ink,
              fontSize: base < 28 ? 11 : 13,
              lineHeight: base < 28 ? 13 : 16,
              fontFamily: pt.sans,
              fontWeight: pt.style === 'standard' || ev.importance === 'highest' ? '600' : '400',
              textDecorationLine: ev.done ? 'line-through' : 'none',
            }}
          >
            {ev.title}
          </Text>
          {white ? (
            <View testID={`ev-cal-${ev.uid}`} style={{ marginTop: base < 28 ? 0 : 1 }}>
              <LineIcon
                name="calendar"
                color={mix(color, '#000000', 0.62)}
                size={base < 28 ? 12 : 14}
              />
            </View>
          ) : null}
          {hasPlace ? (
            <Pressable
              testID={`ev-pin-${ev.uid}`}
              accessibilityRole="button"
              accessibilityLabel={t('planner.portami_a', { posto: placeText })}
              hitSlop={10}
              onPress={() => setPlaceOpen(true)}
              style={{
                width: pinSize,
                height: pinSize,
                marginTop: base < 28 ? 0 : -1,
                borderRadius: pinSize / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pt.card,
                borderWidth: 0.5,
                borderColor: pt.hair2,
              }}
            >
              <LineIcon name="pin" color={pt.ink2} size={pinSize < 16 ? 9 : 12} />
            </Pressable>
          ) : null}
        </View>
        {tall ? (
          <Text
            testID={`ev-time-${ev.uid}`}
            numberOfLines={tight ? 1 : undefined}
            style={{
              color: white?.ink2 ?? pt.ink2,
              fontSize: 10.5,
              lineHeight: 13,
              fontWeight: '500',
              letterSpacing: 0.42,
              marginTop: 1,
              fontFamily: pt.sans,
            }}
          >
            {tight
              ? dragging
                ? timeOf(top)
                : ev.start
              : dragging
                ? `${timeOf(top)} – ${timeOf(top + block.height)}`
                : `${ev.start} – ${ev.end}`}
          </Text>
        ) : null}
      </Pressable>
      {focus ? (
        <Pressable
          testID={`ev-pomo-${ev.uid}`}
          accessibilityRole="button"
          accessibilityLabel={t('pomodoro.avvia_su_questo')}
          onPress={() => focus(ev)}
          onLongPress={p.onMove ? drag.arm : undefined}
          onPressOut={p.onMove ? drag.release : undefined}
          delayLongPress={300}
          style={({ pressed }) => ({
            position: 'absolute',
            left: 0,
            top: 0,
            width: textLeft,
            // su un blocco alto si tocca solo in cima: il resto apre l'evento, come sempre
            height: tall ? PLAY + 10 : '100%',
            paddingLeft: 8,
            paddingTop: tall ? 5 + (PLAY - play) / 2 : 0,
            justifyContent: tall ? 'flex-start' : 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <View
            style={{
              width: play,
              height: play,
              borderRadius: play / 2,
              backgroundColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <PlayMark size={play * 0.4} color={mix(color, '#000000', 0.22)} />
          </View>
        </Pressable>
      ) : null}
      {placeOpen ? (
        <PlacePopup
          pt={pt}
          name={placeText}
          address={ev.location}
          lat={ev.placeLat}
          lon={ev.placeLon}
          onClose={() => setPlaceOpen(false)}
        />
      ) : null}
      {p.picked ? <PickRing pt={pt} radius={13} big /> : null}
    </Animated.View>
  );
}

/** La fascia in alto del giorno: eventi di tutto il giorno e di più giorni («2/4»). */
export function BandEvent(
  p: Look & {
    ev: EventView;
    day: string;
    onOpen: (ev: EventView) => void;
    onToggle: (ev: EventView) => void;
    onHold?: (ev: EventView) => void;
    onPick?: (ev: EventView) => void;
    picked?: boolean;
  },
) {
  const { pt, ev } = p;
  const mark = eventLook(ev, p);
  const color = mark.color;
  const white = isAppointment(p, ev) ? calendarBlock(pt) : null;
  const first = ev.date === p.day;
  const idx =
    Math.round(
      (Date.parse(`${p.day}T00:00:00Z`) - Date.parse(`${ev.date}T00:00:00Z`)) / 86_400_000,
    ) + 1;
  const showBox = ev.type === 'task' || !!ev.habitUuid;
  // nel calendario feste, compleanni e date dei progetti hanno la loro forma; nel planner restano bianchi, con il disegno
  if (!p.own && mark.look !== 'plain')
    return (
      <Pressable
        testID={`band-${ev.uid}`}
        accessibilityRole="button"
        accessibilityLabel={ev.title}
        onPress={() => (p.onPick ?? p.onOpen)(ev)}
        onLongPress={() => p.onHold?.(ev)}
        delayLongPress={300}
      >
        <BandMark
          pt={pt}
          title={ev.title}
          note={ev.multiday ? `${idx}/${ev.days}` : undefined}
          look={mark}
        />
        {p.picked ? <PickRing pt={pt} radius={16} big /> : null}
      </Pressable>
    );
  return (
    <Pressable
      testID={`band-${ev.uid}`}
      accessibilityRole="button"
      onPress={() => (p.onPick ?? p.onOpen)(ev)}
      onLongPress={() => p.onHold?.(ev)}
      delayLongPress={300}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 4,
        paddingHorizontal: 9,
        borderRadius: 12,
        backgroundColor: white?.bg ?? blockBackground(pt, color, ev.importance),
        borderLeftWidth: first ? (white ? 4 : 2.5) : 0,
        borderLeftColor: white ? color : mix(color, '#FFFFFF', 0.82),
      }}
    >
      {showBox ? (
        <CheckBox
          testID={`box-${ev.uid}`}
          color={color}
          done={ev.done}
          pt={pt}
          onPress={() => p.onToggle(ev)}
        />
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          flexGrow: white ? 0 : 1,
          flexShrink: 1,
          color: white ? white.ink : ev.done ? pt.ink2 : pt.ink,
          fontSize: 11.5,
          fontWeight: white ? '700' : '400',
          fontFamily: pt.sans,
          textDecorationLine: ev.done ? 'line-through' : 'none',
        }}
      >
        {ev.title}
      </Text>
      {white && mark.icon ? (
        <DayIcon name={mark.icon} color={mix(color, '#000000', 0.7)} size={14} />
      ) : white ? (
        <LineIcon name="calendar" color={mix(color, '#000000', 0.62)} size={13} />
      ) : null}
      {ev.multiday ? (
        <Text style={{ color: white?.ink2 ?? pt.ink3, fontSize: 10.5, fontWeight: '600' }}>
          {idx}/{ev.days}
        </Text>
      ) : null}
      {p.picked ? <PickRing pt={pt} radius={13} /> : null}
    </Pressable>
  );
}

const slotStarts = (slotMin: number) =>
  Array.from({ length: Math.ceil(1440 / slotMin) }, (_, i) => i * slotMin);
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Una riga d'ora: sta al suo minuto per mezzo della densità viva (`translateY`), senza passare da React. */
const HourRow = memo(function HourRow(p: {
  m: number;
  major: boolean;
  ppm: SharedValue<number>;
  gutter: number;
  pt: PlannerTheme;
  /** mentre si pizzica le righe che nascono o spariscono per il cambio di scatto sfumano, invece di comparire di colpo */
  fade: boolean;
}) {
  const { m, ppm, pt } = p;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: m * ppm.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      entering={p.fade ? FadeIn.duration(140).reduceMotion(ReduceMotion.System) : undefined}
      exiting={p.fade ? FadeOut.duration(110).reduceMotion(ReduceMotion.System) : undefined}
      style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, style]}
    >
      {p.gutter ? (
        <Text
          style={{
            position: 'absolute',
            left: 0,
            width: 41,
            textAlign: 'right',
            top: -8,
            color: p.major ? pt.ink : pt.ink2,
            fontSize: 11.5,
            fontWeight: p.major ? '600' : '500',
            fontFamily: pt.sans,
          }}
        >
          {hhmm(m)}
        </Text>
      ) : null}
      <View
        style={{
          marginLeft: p.gutter,
          height: 1,
          backgroundColor: p.major ? pt.hair2 : pt.hair,
        }}
      />
    </Animated.View>
  );
});

/**
 * Il tempo di un'ora accanto al suo orario (`renderGutterMeteo` del sito): icona e gradi sotto il numero, uno ogni
 * tanto quanto ci sta (almeno 26 px fra due, e mai più fitti degli orari scritti); sotto i 34 px per ora si toglie
 * tutto, e con gli scatti da 5 minuti restano le sole icone.
 */
const HourWx = memo(function HourWx(p: {
  hour: number;
  hourData: WxHour;
  day: WxDay | undefined;
  date: string;
  ppm: SharedValue<number>;
  pt: PlannerTheme;
  withTemp: boolean;
  onOpen: (date: string) => void;
}) {
  const { hour, ppm, pt } = p;
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: hour * 60 * ppm.value + 6 }],
    // sotto i 34 px per ora non ci sta: meglio niente meteo che un orario illeggibile
    opacity: 60 * ppm.value < 34 ? 0 : 0.95,
  }));
  const o = p.hourData;
  const icon = wxHourIconName(o.i, p.day, hour * 60, o.t);
  // i gradi hanno il colore dell'icona, un po' più verso l'inchiostro per leggersi (il giallo da solo è troppo chiaro)
  const color = mix(pt.ink, wxPalette(pt.dark)[wxTint(icon)], 0.32);
  return (
    <Animated.View
      style={[{ position: 'absolute', top: 0, left: 1, width: 40, alignItems: 'center' }, style]}
    >
      <Pressable
        testID={`wx-hour-${hour}`}
        accessibilityRole="button"
        accessibilityLabel={`${o.l} · ${hour}:00`}
        onPress={() => p.onOpen(p.date)}
        hitSlop={7}
        style={{ alignItems: 'center' }}
      >
        <WxIcon name={icon} size={18} dark={pt.dark} />
        {p.withTemp && o.t !== null ? (
          <Text
            style={{
              color,
              fontSize: 9,
              marginTop: 1,
              fontVariant: ['tabular-nums'],
              fontFamily: pt.sans,
            }}
          >
            {o.t}°
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
});

/** La riga dell'ora corrente. */
function NowLine(p: { now: number; ppm: SharedValue<number>; gutter: number; pt: PlannerTheme }) {
  const { now, ppm, pt } = p;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: now * ppm.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: p.gutter - 3,
          right: 0,
          height: 1.2,
          backgroundColor: pt.accentInk,
          opacity: 0.7,
        },
        style,
      ]}
    >
      <View
        style={{
          position: 'absolute',
          left: -2,
          top: -2.5,
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: pt.accentInk,
        }}
      />
    </Animated.View>
  );
}

/**
 * La griglia di un giorno: gli orari del passo scelto a sinistra, le righe, i blocchi, la riga dell'ora corrente.
 * `ppm` è la densità (pixel per minuto), un valore condiviso che segue le dita mentre si pizzica: righe, blocchi e
 * altezza della giornata si posizionano da lei sul thread dell'interfaccia (come `--pxm` del sito). `zoom` è lo scatto
 * che ne risulta (3 h, 1 h, 30', 15', 5'): solo quando cambia si scrivono altri orari (`renderGutter` del sito).
 */
export function DayGrid(
  p: Look & {
    day: string;
    events: EventView[];
    zoom: Exclude<Zoom, 'agenda'>;
    ppm: SharedValue<number>;
    width: number;
    now: number | null;
    /** solo le righe che cadono in questa fascia di minuti (la parte visibile e un bel po' attorno) */
    rows?: { from: number; to: number };
    /** si sta pizzicando: le righe del nuovo scatto sfumano dentro */
    pinching?: boolean;
    /** il meteo acceso: le icone dell'ora accanto agli orari */
    weather?: WxCtx;
    onOpen: (ev: EventView) => void;
    onToggle: (ev: EventView) => void;
    onEmptyTap: (minutes: number) => void;
    onMove?: (ev: EventView, startMin: number) => void;
    /** questo blocco si può trascinare? (una routine chiusa no) */
    movable?: (ev: EventView) => boolean;
    onDragActive?: (active: boolean) => void;
    /** tenuto premuto e lasciato: comincia la selezione */
    onHold?: (ev: EventView) => void;
    /** in selezione gli eventi si scelgono toccandoli (uid → scelto) */
    onPick?: (ev: EventView) => void;
    picks?: Record<string, true>;
    /** fa partire il pomodoro del progetto di un blocco */
    onFocus?: (ev: EventView) => void;
    /** cosa si sta posando col tocco lungo: colore, nome e (per un'abitudine) i minuti fissi */
    tool?: {
      color: string;
      name: string;
      icon: string | null;
      fixed: number | null;
      /** i minuti di ogni passaggio di una routine: una riga dove finisce ognuno */
      steps?: number[];
    };
    /** il dito è stato alzato dopo un tocco lungo: da quando a quando (minuti dal giorno) */
    onPlace?: (startMin: number, endMin: number) => void;
    /** la colonna delle ore a sinistra: con più giorni affiancati ce l'ha solo il primo (gli altri 0) */
    gutter?: number;
    /** l'aria a destra dei blocchi */
    air?: number;
  },
) {
  const { pt, ppm } = p;
  // 48px di ore, poi la riga verticale e la colonna del giorno (come `--gutter-w` del sito)
  const gutter = p.gutter ?? 58;
  const air = p.air ?? 8;
  const blocks = layoutDay(p.events);
  const slotMin = ZOOMS[p.zoom].slotMin;
  const every = majorEvery(p.zoom);
  const tapSlot = Math.min(slotMin, 60);
  const tap = (e: GestureResponderEvent) => {
    const m = e.nativeEvent.locationY / (ppm.value || 1);
    p.onEmptyTap(Math.max(0, Math.min(1440 - tapSlot, Math.floor(m / tapSlot) * tapSlot)));
  };
  // tocco lungo su un punto libero: compare il blocco, il dito lo muove o lo allunga, e al rilascio si posa
  const [ghostPpm, setGhostPpm] = useState(1);
  const rangeOf = (pos: { y0: number; dy: number }, scale: number) =>
    placeRange({
      ...pos,
      ppm: scale,
      fixed: p.tool?.fixed ?? null,
      snap: snapMinutes(p.zoom),
      slot: slotMin,
    });
  const place = useGridPlace({
    onDrop: (y0, dy) => {
      const r = rangeOf({ y0, dy }, ghostPpm);
      p.onPlace?.(r.start, r.end);
    },
    onActive: (a) => {
      if (a) setGhostPpm(ppm.value || 1);
      p.onDragActive?.(a);
    },
  });
  const ghost = place.pos ? rangeOf(place.pos, ghostPpm) : null;
  const ghostColor = p.tool?.color ?? pt.accent;
  // il tempo di un'ora, ogni `step` ore (mai più fitto degli orari scritti, né di 26 px)
  const wxDay = p.weather?.wx.giorni[p.day];
  const wxStep = Math.max(1, Math.ceil(26 / (60 * (ppm.value || 1))), Math.ceil(slotMin / 60));
  const byHour = new Map((wxDay?.ore ?? []).map((o) => [parseInt(o.h, 10), o] as const));
  const hourWx = p.weather
    ? Array.from({ length: 24 }, (_, h) => h)
        .filter((h) => h % wxStep === 0 && byHour.has(h))
        .map((h) => ({ hour: h, data: byHour.get(h)! }))
    : [];
  const height = useAnimatedStyle(() => ({ height: 1440 * ppm.value }));
  return (
    <Animated.View {...place.panHandlers} style={[{ width: p.width }, height]}>
      <Pressable
        testID="grid-empty"
        accessibilityRole="button"
        onPress={tap}
        onLongPress={p.onPlace ? (e) => place.arm(e.nativeEvent.locationY) : undefined}
        onPressOut={p.onPlace ? place.release : undefined}
        delayLongPress={250}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      >
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Math.max(0, gutter - 1),
            top: 0,
            bottom: 0,
            width: 1,
            backgroundColor: pt.hair,
          }}
        />
        {slotStarts(slotMin)
          .filter((m) => !p.rows || (m >= p.rows.from && m <= p.rows.to))
          .map((m) => (
            <HourRow
              key={m}
              m={m}
              major={(m / slotMin) % every === 0}
              ppm={ppm}
              gutter={gutter}
              pt={pt}
              fade={!!p.pinching}
            />
          ))}
      </Pressable>
      {hourWx.map((h) => (
        <HourWx
          key={h.hour}
          hour={h.hour}
          hourData={h.data}
          day={wxDay}
          date={p.day}
          ppm={ppm}
          pt={pt}
          withTemp={slotMin > 5}
          onOpen={p.weather!.onOpen}
        />
      ))}
      {blocks.map((b) => (
        <EventBlock
          key={b.ev.uid}
          {...p}
          block={b}
          ppm={ppm}
          gutter={gutter}
          snap={snapMinutes(p.zoom)}
          width={p.width - gutter - air}
          onOpen={p.onOpen}
          onToggle={p.onToggle}
          onMove={p.movable?.(b.ev) === false ? undefined : p.onMove}
          onDragActive={p.onDragActive}
          onHold={p.movable?.(b.ev) === false ? undefined : p.onHold}
          onPick={p.movable?.(b.ev) === false ? undefined : p.onPick}
          picked={!!p.picks?.[b.ev.uid]}
        />
      ))}
      {ghost ? (
        <View
          testID="place-ghost"
          pointerEvents="none"
          style={{
            position: 'absolute',
            zIndex: 30,
            top: ghost.start * ghostPpm,
            height: Math.max(18, (ghost.end - ghost.start) * ghostPpm - 1),
            left: gutter,
            width: p.width - gutter - air - 3,
            borderRadius: 12,
            paddingVertical: 4,
            paddingHorizontal: 9,
            overflow: 'hidden',
            opacity: 0.94,
            backgroundColor: blockBackground(pt, ghostColor, 'normal'),
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: ghostColor,
          }}
        >
          {(p.tool?.steps ?? []).slice(0, -1).map((_, i, list) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: list.slice(0, i + 1).reduce((n, m) => n + m, 0) * ghostPpm,
                height: 1,
                backgroundColor: ghostColor,
                opacity: 0.6,
              }}
            />
          ))}
          <Text
            numberOfLines={1}
            style={{ color: pt.ink, fontSize: 13, fontWeight: '600', fontFamily: pt.sans }}
          >
            {p.tool ? `${p.tool.icon ?? ''} ${p.tool.name}`.trim() : timeOf(ghost.start)}
          </Text>
          <Text
            style={{ color: pt.ink2, fontSize: 10.5, letterSpacing: 0.42, fontFamily: pt.sans }}
          >
            {`${timeOf(ghost.start)} – ${timeOf(ghost.end)}`}
          </Text>
        </View>
      ) : null}
      {p.now !== null ? <NowLine now={p.now} ppm={ppm} gutter={gutter} pt={pt} /> : null}
    </Animated.View>
  );
}

/**
 * La vista a lista («solo eventi»): la giornata diventa un elenco di carte, una sotto l'altra, tutto il giorno
 * compreso (`.pl-agenda` del sito: spazio 7, carte alte almeno 40).
 */
export function AgendaList(
  p: Look & {
    day: string;
    events: EventView[];
    onOpen: (ev: EventView) => void;
    onToggle: (ev: EventView) => void;
    onHold?: (ev: EventView) => void;
    onPick?: (ev: EventView) => void;
    picks?: Record<string, true>;
  },
) {
  const { t } = useTranslation();
  const { pt } = p;
  const sorted = [...p.events].sort((a, b) => {
    const A = a.allDay || a.multiday ? -1 : minutesOf(a.start);
    const B = b.allDay || b.multiday ? -1 : minutesOf(b.start);
    return A - B;
  });
  return (
    <View
      testID="agenda-list"
      style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 7, minHeight: 360 }}
    >
      {sorted.map((ev) => {
        const color = eventColor(pt, ev, catOf(p, ev), calOf(p, ev));
        const white = isAppointment(p, ev) ? calendarBlock(pt) : null;
        const cal = white ? null : calColor(p, ev);
        const showBox = ev.type === 'task' || !!ev.habitUuid;
        const timed = !(ev.allDay || ev.multiday);
        return (
          <Pressable
            key={ev.uid}
            testID={`ev-${ev.uid}`}
            accessibilityRole="button"
            onPress={() => (p.onPick ?? p.onOpen)(ev)}
            onLongPress={() => p.onHold?.(ev)}
            delayLongPress={300}
            style={{
              minHeight: 40,
              paddingVertical: 9,
              paddingHorizontal: 11,
              borderRadius: 12,
              overflow: p.picks?.[ev.uid] ? 'visible' : 'hidden',
              backgroundColor: white?.bg ?? blockBackground(pt, color, ev.importance),
              borderWidth: cal ? 1.6 : 0.5,
              borderColor: white
                ? white.ring
                : cal
                  ? mix(cal, blockBackground(pt, color, ev.importance), 0.45)
                  : mix(color, pt.card.startsWith('#') ? pt.card : '#FFFDFA', 0.55),
            }}
          >
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: white ? 4 : 3,
                backgroundColor: white
                  ? color
                  : pt.style === 'standard'
                    ? (cal ?? color)
                    : mix(cal ?? color, '#FFFFFF', 0.82),
              }}
            />
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
              {showBox ? (
                <CheckBox
                  testID={`box-${ev.uid}`}
                  color={color}
                  done={ev.done}
                  pt={pt}
                  onPress={() => p.onToggle(ev)}
                />
              ) : null}
              <Text
                numberOfLines={3}
                style={{
                  flexGrow: white ? 0 : 1,
                  flexShrink: 1,
                  color: white ? white.ink : ev.done ? pt.ink2 : pt.ink,
                  fontSize: 13,
                  lineHeight: 16,
                  fontFamily: pt.sans,
                  fontWeight:
                    pt.style === 'standard' || ev.importance === 'highest' ? '600' : '400',
                  textDecorationLine: ev.done ? 'line-through' : 'none',
                }}
              >
                {ev.title}
              </Text>
              {white ? (
                <LineIcon name="calendar" color={mix(color, '#000000', 0.62)} size={14} />
              ) : null}
            </View>
            {timed ? (
              <Text
                style={{
                  color: white?.ink2 ?? pt.ink2,
                  fontSize: 10.5,
                  fontWeight: '500',
                  letterSpacing: 0.42,
                  marginTop: 1,
                  fontFamily: pt.sans,
                }}
              >
                {ev.start} – {ev.end}
              </Text>
            ) : null}
            {p.picks?.[ev.uid] ? <PickRing pt={pt} radius={13} big /> : null}
          </Pressable>
        );
      })}
      {!sorted.length ? (
        <Text
          testID="agenda-empty"
          style={{
            color: pt.ink3,
            fontSize: 14,
            fontFamily: pt.serif,
            fontStyle: 'italic',
            textAlign: 'center',
            paddingTop: 60,
          }}
        >
          {t('planner.nessun_evento_in_programma')}
        </Text>
      ) : null}
    </View>
  );
}

/** I sette giorni della settimana, uno accanto all'altro, con un punto dove c'è qualcosa. */
export function WeekStrip(p: {
  pt: PlannerTheme;
  days: string[];
  selected: string;
  today: string;
  busy: Set<string>;
  onPick: (d: string) => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 8 }}>
      {p.days.map((d) => {
        const sel = d === p.selected;
        return (
          <Pressable
            key={d}
            testID={`strip-${d}`}
            accessibilityRole="button"
            onPress={() => p.onPick(d)}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 6 }}
          >
            <Text style={{ color: pt.ink3, fontSize: 10, letterSpacing: 1.2, fontFamily: pt.sans }}>
              {t(`planner.gs_${weekdayOf(d)}`)}
            </Text>
            <View
              style={{
                marginTop: 3,
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: sel ? pt.accent : 'transparent',
                borderWidth: d === p.today && !sel ? 1 : 0,
                borderColor: pt.accentInk,
              }}
            >
              <Text
                style={{ color: sel ? pt.onAccent : pt.ink, fontSize: 19, fontFamily: pt.serif }}
              >
                {dayOfMonth(d)}
              </Text>
            </View>
            <View
              style={{
                marginTop: 3,
                width: 4,
                height: 4,
                borderRadius: 2,
                backgroundColor: p.busy.has(d) ? pt.accentInk : 'transparent',
                opacity: 0.6,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** «Martedì 3 novembre» */
export function dayTitle(t: (k: string) => string, iso: string): string {
  return `${t(`planner.gg_${weekdayOf(iso)}`)} ${dayOfMonth(iso)} ${t(`planner.mese_${monthOf(iso)}`)}`;
}

export { minutesOf };
