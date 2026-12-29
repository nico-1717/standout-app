import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import type { CalendarLook, DayIconName, EventLook } from './looks';
import type { PlannerTheme } from './plannerTheme';

/** Disegni pieni, di un colore solo, 24×24. */
const DRAWN: Record<DayIconName, string> = {
  cake: 'M12 2.2c1.5 1.5 1.8 2.9.4 4-.3.2-.5.2-.8 0-1.4-1.1-1.1-2.5.4-4zM11 7.3h2v2.2h3.8a3.2 3.2 0 013.2 3.2v1.1c-1 1-2.3 1-3.3 0-.4-.4-1-.4-1.4 0-1 1-2.3 1-3.3 0-.4-.4-1-.4-1.4 0-1 1-2.3 1-3.3 0-.4-.4-1-.4-1.4 0-.6.6-1.2.8-1.9.7v-1.8a3.2 3.2 0 013.2-3.2H11zM4 16.3c1.2.1 2.2-.2 3-.8 1.5 1.2 3.5 1.2 5 0 1.5 1.2 3.5 1.2 5 0 .9.7 1.900 1 3 .8V19a2 2 0 01-2 2H6a2 2 0 01-2-2z',
  tree: 'M12 1.8L17 8h-2.3l3.8 4.7h-2.6l4.6 5.3h-7.2v3.5h-2.6V18H3.5l4.6-5.300H5.500L9.300 8H7z',
  gift: 'M8.3 3.2c1.7-.4 3 .8 3.7 2.4.7-1.6 2-2.8 3.7-2.4 2 .5 2.2 2.9.8 4.300H20a1 1 0 011 1V11h-8V7.500h-2V11H3V8.500a1 1 0 011-1h3.500C6.100 6.100 6.300 3.700 8.300 3.200zM4.300 12.500H11V21H6a1.700 1.700 0 01-1.700-1.700zM13 12.500h6.700v6.800A1.700 1.700 0 0118 21h-5z',
  star: 'M12 2.5l2.9 6 6.600.9-4.800 4.600 1.200 6.500-5.900-3.100-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.9z',
  burst:
    'M11 2h2v5.500h-2zM11 16.500h2V22h-2zM2 11h5.500v2H2zM16.500 11H22v2h-5.500zM5.600 4.200l3.900 3.900-1.400 1.400-3.900-3.900zM15.900 14.500l3.900 3.900-1.400 1.400-3.900-3.900zM18.400 4.200l1.400 1.400-3.900 3.900-1.400-1.400zM8.100 14.500l1.400 1.400-3.900 3.900-1.400-1.400zM12 10a2 2 0 110 4 2 2 0 010-4z',
  flag: 'M5 2.500h2V4c4-1.700 7 2 12-.2V14c-5 2.200-8-1.500-12 .2v7.300H5z',
  case: 'M9 3h6a2 2 0 012 2v2h2a2 2 0 012 2v9.500a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2h2V5a2 2 0 012-2zM9 5v2h6V5z',
  brief:
    'M9.500 4h5A2.500 2.500 0 0117 6.500V8h2a2 2 0 012 2v3l-7 1.500V13h-4v1.500L3 13v-3a2 2 0 012-2h2V6.500A2.500 2.500 0 019.500 4zM9 8h6V6.500a.5.5 0 00-.5-.5h-5a.5.5 0 00-.5.5zM3 14.800l7 1.500V17h4v-.7l7-1.500V18a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  plane:
    'M12 2c1 0 1.700 1.400 1.700 3v4.200l7.300 4.600v2l-7.300-2.300v4.300l2.300 1.700V21l-4-1.100L8 21v-1.500l2.300-1.700v-4.300L3 15.800v-2l7.300-4.600V5c0-1.600.7-3 1.700-3z',
  sun: 'M12 7a5 5 0 110 10 5 5 0 010-10zM11 1.500h2v3.500h-2zM11 19h2v3.500h-2zM1.500 11H5v2H1.500zM19 11h3.500v2H19zM5.300 3.900l2.400 2.400-1.400 1.400-2.400-2.400zM17.700 16.300l2.400 2.400-1.400 1.400-2.400-2.400zM18.700 3.900l1.400 1.400-2.400 2.400-1.400-1.400zM6.300 16.300l1.400 1.400-2.400 2.400-1.400-1.400z',
  heart:
    'M12 20.500C6.500 16.500 3 13.200 3 9.200 3 6.300 5.200 4.200 7.800 4.200c1.700 0 3.200.9 4.200 2.300 1-1.400 2.500-2.300 4.200-2.300 2.600 0 4.800 2.100 4.800 5 0 4-3.500 7.300-9 11.300z',
  home: 'M12 3l9.500 8.200-1.300 1.500-1.200-1V20a1 1 0 01-1 1h-4v-6h-4v6H6a1 1 0 01-1-1v-8.300l-1.200 1-1.300-1.500z',
};

export const DayIcon = (p: { name: DayIconName; color: string; size: number }) => (
  <Svg width={p.size} height={p.size} viewBox="0 0 24 24">
    <Path d={DRAWN[p.name]} fill={p.color} fillRule="evenodd" />
  </Svg>
);

/** Le tinte di un segno: il fondo, e la scritta che ci si legge sopra in chiaro e in scuro. */
export const markInk = (pt: PlannerTheme, color: string, much = 0.5) =>
  mix(color, pt.dark ? '#FFFFFF' : '#000000', pt.dark ? 1 - much : 0.62);
/** Il fondo di un giorno di festa. */
export const dayFill = (pt: PlannerTheme, color: string) =>
  mix(color, pt.card, pt.dark ? 0.2 : 0.17);
export const dayEdge = (pt: PlannerTheme, color: string) => mix(color, pt.card, 0.6);
/** Sulla torta e sulle icone dentro un cerchio pieno. */
const onSolid = (color: string) => mix(color, '#000000', 0.24);

/** Un cerchio pieno con il disegno dentro. */
export const RoundIcon = (p: { name: DayIconName; color: string; size: number }) => (
  <View
    style={{
      width: p.size,
      height: p.size,
      borderRadius: p.size / 2,
      backgroundColor: p.color,
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <DayIcon name={p.name} color={onSolid(p.color)} size={p.size * 0.62} />
  </View>
);

/** La bandierina: un'asta chiara e il drappo con la coda a V. */
export function Flag(p: {
  pt: PlannerTheme;
  color: string;
  height: number;
  pole: number;
  children: ReactNode;
}) {
  const wide = Math.max(1.6, p.height / 16);
  return (
    <View style={{ flexDirection: 'row' }}>
      <View
        style={{
          width: wide,
          height: p.pole,
          borderRadius: 1,
          backgroundColor: p.pt.dark ? '#D5D5DA' : '#8E8E93',
        }}
      />
      <View style={{ flex: 1, height: p.height, justifyContent: 'center' }}>
        <Svg
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
          width="100%"
          height="100%"
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
        >
          <Path
            d="M0 0H100L91 5L100 10H0Z"
            fill={mix(p.color, p.pt.card, p.pt.dark ? 0.45 : 0.4)}
          />
        </Svg>
        {p.children}
      </View>
    </View>
  );
}

/** Una riga della casella del mese. */
export function MonthMark(p: { pt: PlannerTheme; title: string; look: EventLook }) {
  const { pt, title } = p;
  const { look, icon, color } = p.look;
  const text = { fontSize: 8, lineHeight: 11, fontFamily: pt.sans } as const;
  if (look === 'day')
    return (
      <View style={{ alignItems: 'center', gap: 1 }}>
        {icon ? <DayIcon name={icon} color={color} size={14} /> : null}
        <Text
          numberOfLines={1}
          style={{ ...text, color: markInk(pt, color, 0.35), fontWeight: '600' }}
        >
          {title}
        </Text>
      </View>
    );
  if (look === 'birthday')
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 3,
          height: 14,
          paddingRight: 4,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: mix(color, pt.card, 0.75),
        }}
      >
        <View style={{ margin: -1 }}>
          <RoundIcon name={icon ?? 'cake'} color={color} size={14} />
        </View>
        <Text
          numberOfLines={1}
          style={{ ...text, flex: 1, color: markInk(pt, color), fontWeight: '600' }}
        >
          {shortBirthday(title)}
        </Text>
      </View>
    );
  if (look === 'flag')
    return (
      <Flag pt={pt} color={color} height={13} pole={16}>
        <Text
          numberOfLines={1}
          style={{ ...text, color: pt.ink, fontWeight: '700', paddingLeft: 3, paddingRight: 6 }}
        >
          {title}
        </Text>
      </Flag>
    );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        borderRadius: 4,
        paddingHorizontal: 3,
        paddingVertical: 1,
        backgroundColor: mix(color, pt.card, 0.34),
      }}
    >
      {icon ? <DayIcon name={icon} color={markInk(pt, color)} size={8} /> : null}
      <Text numberOfLines={1} style={{ ...text, color: pt.ink, flexShrink: 1 }}>
        {title}
      </Text>
    </View>
  );
}

/** Nella casella del mese c'è posto per il nome soltanto: la torta dice già che è un compleanno. */
export const shortBirthday = (title: string): string => {
  const name = title
    .replace(/\b(happy birthday|birthday|buon compleanno|compleanno)\b/giu, ' ')
    .replace(/(['’]s)(?=\s|$)|(^|\s)(di|of)(?=\s)/giu, ' ')
    .replace(/[\s:·,!()–-]+/g, ' ')
    .trim();
  return name || title;
};

/** Nella settimana: la festa scritta sulla colonna colorata, il compleanno in un riquadro tondo, la bandierina grande. */
export function WeekMark(p: {
  pt: PlannerTheme;
  title: string;
  time: string | null;
  look: EventLook;
  /** quanto è grande la scritta, perché una parola lunga stia nella colonna */
  size: number;
}) {
  const { pt, title, time } = p;
  const { look, icon, color } = p.look;
  const text = {
    fontSize: p.size,
    lineHeight: 13.5,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontFamily: pt.sans,
  } as const;
  if (look === 'flag')
    return (
      <Flag pt={pt} color={color} height={time ? 50 : 42} pole={time ? 64 : 56}>
        <View style={{ paddingLeft: 3, paddingRight: 5 }}>
          {time ? (
            <Text style={{ ...text, fontSize: 10, color: pt.ink, opacity: 0.86 }}>{time}</Text>
          ) : null}
          <Text numberOfLines={time ? 2 : 3} style={{ ...text, color: pt.ink }}>
            {title}
          </Text>
        </View>
      </Flag>
    );
  const pill = look === 'birthday';
  return (
    <View
      style={{
        alignItems: 'center',
        gap: 4,
        paddingTop: 4,
        paddingBottom: 7,
        paddingHorizontal: 1,
        borderRadius: 14,
        borderWidth: pill ? 1.2 : 0,
        borderColor: mix(color, pt.card, 0.8),
      }}
    >
      {icon && pill ? <RoundIcon name={icon} color={color} size={24} /> : null}
      {icon && !pill ? <DayIcon name={icon} color={color} size={23} /> : null}
      <Text
        numberOfLines={4}
        style={{ ...text, color: markInk(pt, color, 0.4), textAlign: 'center' }}
      >
        {title}
      </Text>
    </View>
  );
}

/** In cima al giorno: la stessa forma, lunga quanto la pagina. */
export function BandMark(p: { pt: PlannerTheme; title: string; note?: string; look: EventLook }) {
  const { pt, title } = p;
  const { look, icon, color } = p.look;
  const text = { fontSize: 14, fontWeight: '600', fontFamily: pt.sans } as const;
  const note = p.note ? (
    <Text style={{ color: pt.ink3, fontSize: 11.5, fontWeight: '600', fontFamily: pt.sans }}>
      {p.note}
    </Text>
  ) : null;
  if (look === 'flag')
    return (
      <Flag pt={pt} color={color} height={31} pole={38}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingLeft: 10,
            paddingRight: 34,
          }}
        >
          <Text numberOfLines={1} style={{ ...text, flex: 1, color: pt.ink, fontWeight: '700' }}>
            {title}
          </Text>
          {note}
        </View>
      </Flag>
    );
  const pill = look === 'birthday';
  return (
    <View
      style={{
        height: 34,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        paddingLeft: pill ? 3 : 11,
        paddingRight: 13,
        borderRadius: pill ? 17 : 12,
        borderWidth: pill ? 1.2 : 0,
        borderColor: mix(color, pt.card, 0.8),
        backgroundColor: pill ? 'transparent' : dayFill(pt, color),
      }}
    >
      {icon && pill ? <RoundIcon name={icon} color={color} size={26} /> : null}
      {icon && !pill ? <DayIcon name={icon} color={color} size={18} /> : null}
      <Text
        numberOfLines={1}
        style={{ ...text, flex: 1, color: markInk(pt, color, pill ? 0.6 : 0.5) }}
      >
        {title}
      </Text>
      {note}
    </View>
  );
}

/** La casella di un giorno con dentro un evento di quel calendario: com'è nel mese, in piccolo. */
export function LookCell(p: {
  pt: PlannerTheme;
  look: CalendarLook;
  icon: DayIconName | null;
  color: string;
  size?: number;
}) {
  const { pt, color } = p;
  const s = p.size ?? 56;
  const full = p.look === 'day';
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: s * 0.2,
        paddingHorizontal: 3,
        justifyContent: 'center',
        backgroundColor: full ? dayFill(pt, color) : pt.card,
        borderWidth: full ? 1 : 0.5,
        borderColor: full ? dayEdge(pt, color) : pt.hair2,
      }}
    >
      <MonthMark pt={pt} title="Abc" look={{ look: p.look, icon: p.icon, color }} />
    </View>
  );
}
