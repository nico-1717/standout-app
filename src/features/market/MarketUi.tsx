import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { DeckIcon } from '@/features/flashcards/DeckIcon';
import { Flag } from '@/features/languages/Flag';
import { langName } from '@/features/languages/langs';

import type { Listing } from './api';

/**
 * I pezzi del Mercato nell'app, disegnati come public/market/market.css: la copertina (immagine, oppure il ventaglio
 * di carte col colore e l'icona del mazzo, oppure il foglio degli appunti), la carta di un annuncio, le stelle,
 * le pastiglie, la testata di vetro.
 */

export const MK_ICONS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM21 21l-4.3-4.3',
  heart: 'M19.5 12.6 12 20l-7.5-7.4A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 7.5 6Z',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  cards: [
    'M9.4 3h8.2A2.4 2.4 0 0 1 20 5.4v11.2a2.4 2.4 0 0 1-2.4 2.4H9.4A2.4 2.4 0 0 1 7 16.6V5.4A2.4 2.4 0 0 1 9.4 3Z',
    'M4 7.2V19a2 2 0 0 0 2 2h9.6',
  ],
  down: ['M12 4v12', 'm7 11 5 5 5-5', 'M5 20h14'],
  notes: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5M9 13h6M9 17h4'],
  cap: ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12.2V17c3 2.7 9 2.7 12 0v-4.8'],
  filters: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
  all: [
    'M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'M16 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'M5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z',
    'M16 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z',
  ],
  globe: [
    'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Z',
    'M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5Z',
  ],
  check: 'm5 12.5 4.5 4.5L19 7.5',
  info: ['M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Z', 'M12 11v6M12 7.5v.5'],
  plus: 'M12 5v14M5 12h14',
  refresh: [
    'M20 11a8 8 0 0 0-14.9-3.5L3 10',
    'M3 4v6h6',
    'M4 13a8 8 0 0 0 14.9 3.5L21 14',
    'M21 20v-6h-6',
  ],
  open: ['M7 17 17 7', 'M8 7h9v9'],
  eye: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
  pen: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
  person: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M4 21a8 8 0 0 1 16 0'],
  lock: [
    'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z',
    'M8 11V7a4 4 0 0 1 8 0v4',
  ],
  flag: ['M5 21V4', 'M5 4h12l-2 4 2 4H5'],
  link: [
    'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1',
    'M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  ],
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
  image: [
    'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z',
    'M9 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
    'm21 16-5-5-9 9',
  ],
  share: ['M12 3v13', 'm7 8 5-5 5 5', 'M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7'],
  library: [
    'M4 19.5V5a2 2 0 0 1 2-2h3v18H6a2 2 0 0 1-2-1.5Z',
    'M9 3h4v18H9',
    'm14.5 4.2 3.7-1 3.6 16.5-3.7 1Z',
  ],
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  back: 'm15 18-6-6 6-6',
  chev: 'm9 6 6 6-6 6',
  x: 'M18 6 6 18M6 6l12 12',
  shop: [
    'M3 9.5 5 4h14l2 5.5',
    'M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0',
    'M5 12.5V20h14v-7.5',
    'M10 20v-4.5h4V20',
  ],
} as const;

export function MkIcon({
  d,
  size = 18,
  color,
  width = 2.1,
  fill,
}: {
  d: string | readonly string[];
  size?: number;
  color: string;
  width?: number;
  fill?: boolean;
}) {
  const paths = typeof d === 'string' ? [d] : d;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {paths.map((p, i) => (
        <Path
          key={i}
          d={p}
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={fill ? color : 'none'}
        />
      ))}
    </Svg>
  );
}

/** #RRGGBB più chiaro (verso il bianco) o più scuro (verso il nero): i color-mix della copertina. */
function mix(hex: string, to: '#FFFFFF' | '#000000', w: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const a = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const b = to === '#FFFFFF' ? 255 : 0;
  return (
    '#' +
    [0, 1, 2]
      .map((i) =>
        Math.round(a(i) * w + b * (1 - w))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function useUi(): 'it' | 'en' {
  const { i18n } = useTranslation();
  return i18n.language === 'en' ? 'en' : 'it';
}

/** Il numero con il plurale: la chiave «_1» quando è uno. */
export function useTrn() {
  const { t, i18n } = useTranslation();
  return (k: string, n: number, extra: Record<string, unknown> = {}) => {
    const key = n === 1 && i18n.exists(`market.${k}_1`) ? `market.${k}_1` : `market.${k}`;
    return t(key, { n: n.toLocaleString(i18n.language === 'en' ? 'en-GB' : 'it-IT'), ...extra });
  };
}

/** La copertina di un annuncio (.mk-cop). */
export function MkCover({
  l,
  aspect = 4 / 3,
  radius = 0,
  badge = true,
  heart,
  note,
  style,
}: {
  l: Pick<
    Listing,
    | 'kind'
    | 'deck_type'
    | 'learn_lang'
    | 'cover'
    | 'saved'
    | 'code'
    | 'obtained'
    | 'update_available'
  >;
  aspect?: number;
  radius?: number;
  badge?: boolean;
  heart?: { onPress: () => void };
  note?: boolean;
  style?: ViewStyle;
}) {
  const { t } = useTranslation();
  const ui = useUi();
  const c = l.cover.color || '#5856D6';
  return (
    <View style={[{ aspectRatio: aspect, borderRadius: radius, overflow: 'hidden' }, style]}>
      <LinearGradient
        colors={[mix(c, '#FFFFFF', 0.82), c, mix(c, '#000000', 0.8)]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: 'absolute', inset: 0 }}
      />
      {l.cover.url ? (
        <Image
          source={{ uri: l.cover.url }}
          style={{ position: 'absolute', inset: 0 }}
          contentFit="cover"
          contentPosition="top"
          transition={150}
        />
      ) : l.kind === 'notes' ? (
        <View
          style={{
            position: 'absolute',
            left: '16%',
            right: '16%',
            top: '14%',
            bottom: '-6%',
            borderTopLeftRadius: 8,
            borderTopRightRadius: 8,
            backgroundColor: '#fff',
            padding: '10%',
            gap: 7,
            boxShadow: '0 12px 28px -12px rgba(0,0,0,0.45)',
          }}
        >
          {[70, 100, 85, 60, 78].map((w, i) => (
            <View
              key={i}
              style={{
                width: `${w}%`,
                height: i === 0 ? 8 : 6,
                borderRadius: 99,
                backgroundColor: i === 0 ? mix(c, '#FFFFFF', 0.7) : mix(c, '#FFFFFF', 0.3),
              }}
            />
          ))}
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              position: 'absolute',
              width: '46%',
              aspectRatio: 3 / 4,
              borderRadius: 12,
              backgroundColor: 'rgba(255,255,255,0.16)',
              transform: [{ rotate: '-9deg' }, { translateX: -14 }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: '46%',
              aspectRatio: 3 / 4,
              borderRadius: 12,
              backgroundColor: 'rgba(255,255,255,0.24)',
              transform: [{ rotate: '7deg' }, { translateX: 14 }],
            }}
          />
          <View
            style={{
              width: '40%',
              maxWidth: 86,
              aspectRatio: 1,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,255,255,0.24)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 10px 24px -10px rgba(0,0,0,0.4)',
            }}
          >
            <DeckIcon name={l.cover.icon || 'cartella'} color="#fff" size={30} stroke={1.9} />
          </View>
        </View>
      )}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            height: 24,
            paddingLeft: 7,
            paddingRight: 9,
            borderRadius: 99,
            backgroundColor: 'rgba(0,0,0,0.42)',
          }}
        >
          {l.kind === 'notes' ? (
            <MkIcon d={MK_ICONS.notes} size={13} color="#fff" />
          ) : l.deck_type === 'vocab' && l.learn_lang ? (
            <Flag lang={l.learn_lang} size={15} />
          ) : (
            <MkIcon d={MK_ICONS.cards} size={13} color="#fff" />
          )}
          <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '800' }} numberOfLines={1}>
            {l.kind === 'notes'
              ? t('market.tipo_appunti')
              : l.deck_type === 'vocab' && l.learn_lang
                ? langName(l.learn_lang, ui, false)
                : t('market.tipo_mazzo')}
          </Text>
        </View>
      ) : null}
      {heart ? (
        <Pressable
          testID={`mk-heart-${l.code}`}
          accessibilityRole="button"
          accessibilityLabel={t('market.salva')}
          accessibilityState={{ selected: !!l.saved }}
          hitSlop={6}
          onPress={heart.onPress}
          style={({ pressed }) => ({
            position: 'absolute',
            right: 8,
            top: 8,
            width: 32,
            height: 32,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: l.saved ? '#fff' : 'rgba(0,0,0,0.32)',
            transform: [{ scale: pressed ? 0.82 : 1 }],
          })}
        >
          <MkIcon
            d={MK_ICONS.heart}
            size={17}
            color={l.saved ? '#FF375F' : '#fff'}
            width={2.2}
            fill={!!l.saved}
          />
        </Pressable>
      ) : null}
      {note && (l.update_available || l.obtained) ? (
        <View
          style={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            height: 22,
            paddingHorizontal: 8,
            borderRadius: 99,
            backgroundColor: l.update_available ? '#007AFF' : '#34C759',
          }}
        >
          <MkIcon
            d={l.update_available ? MK_ICONS.refresh : MK_ICONS.check}
            size={12}
            color="#fff"
            width={2.8}
          />
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
            {t(l.update_available ? 'market.nuova_versione_breve' : 'market.in_libreria')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** La carta di un annuncio (.mk-card): copertina, titolo, autore, voto, carte, «Gratis». */
export function MkCard({
  l,
  width,
  onOpen,
  onHeart,
}: {
  l: Listing;
  width?: number;
  onOpen: () => void;
  onHeart?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const trn = useTrn();
  return (
    <Pressable
      testID={`mk-card-${l.code}`}
      accessibilityRole="link"
      accessibilityLabel={l.title}
      onPress={onOpen}
      style={({ pressed }) => ({
        width,
        flex: width ? undefined : 1,
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: th.surface,
        boxShadow:
          th.scheme === 'dark'
            ? '0 1px 1px rgba(0,0,0,.35), 0 10px 30px rgba(0,0,0,.5)'
            : '0 1px 1px rgba(0,0,0,.04), 0 10px 30px rgba(0,0,0,.07)',
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <MkCover l={l} heart={onHeart ? { onPress: onHeart } : undefined} note />
      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 3, flex: 1 }}>
        <Text
          numberOfLines={2}
          style={{
            color: th.text,
            fontSize: 15,
            fontWeight: '800',
            letterSpacing: -0.2,
            lineHeight: 18.5,
          }}
        >
          {l.title}
        </Text>
        <Text numberOfLines={1} style={{ color: th.text2, fontSize: 12.5, fontWeight: '600' }}>
          {l.author ? t('market.di_autore', { nome: l.author }) : t('market.anonimo')}
          {l.subject ? ` · ${l.subject}` : ''}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginTop: 'auto',
            paddingTop: 6,
            flexWrap: 'wrap',
          }}
        >
          {l.rating.count ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <MkIcon d={MK_ICONS.star} size={12} color="#FFB400" fill width={0} />
              <Text style={{ color: th.text2, fontSize: 12, fontWeight: '700' }}>
                {l.rating.avg} <Text style={{ color: th.text3 }}>({l.rating.count})</Text>
              </Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <MkIcon
              d={l.kind === 'notes' ? MK_ICONS.notes : MK_ICONS.cards}
              size={12}
              color={th.text2}
            />
            <Text style={{ color: th.text2, fontSize: 12, fontWeight: '700' }}>
              {l.kind === 'notes' ? trn('pagine_n', l.pages) : trn('carte_n', l.cards)}
            </Text>
          </View>
          <View
            style={{
              marginLeft: 'auto',
              height: 22,
              paddingHorizontal: 8,
              borderRadius: 99,
              justifyContent: 'center',
              backgroundColor: th.greenSoft,
            }}
          >
            <Text style={{ color: th.green, fontSize: 11.5, fontWeight: '800' }}>
              {l.price_cents > 0
                ? `${(l.price_cents / 100).toFixed(2)} ${l.currency}`
                : t('market.gratis')}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export function Stars({
  value,
  size = 14,
  color = '#FFB400',
}: {
  value: number;
  size?: number;
  color?: string;
}) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <MkIcon
          key={i}
          d={MK_ICONS.star}
          size={size}
          color={value >= i - 0.25 ? color : th.hairline2}
          fill
          width={0}
        />
      ))}
    </View>
  );
}

/** Una pastiglia (.mk-chip): accesa = nera (bianca in scuro), come sul sito. */
export function MkChip({
  testID,
  label,
  on,
  icon,
  flag,
  count,
  accent,
  badge,
  onPress,
}: {
  testID: string;
  label: string;
  on?: boolean;
  icon?: string | readonly string[];
  flag?: string;
  count?: number;
  accent?: boolean;
  badge?: number;
  onPress: () => void;
}) {
  const th = useTheme();
  const fg = on ? th.bg : accent ? th.blue : th.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 34,
        paddingHorizontal: 13,
        borderRadius: 99,
        backgroundColor: on ? th.text : accent ? th.surface2 : th.surface,
        borderWidth: on ? 0 : 0.5,
        borderColor: th.hairline2,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      {icon ? <MkIcon d={icon} size={15} color={fg} /> : null}
      {flag ? <Flag lang={flag} size={18} /> : null}
      <Text style={{ color: fg, fontSize: 13.5, fontWeight: '700' }}>{label}</Text>
      {count !== undefined ? (
        <Text
          style={{
            color: on ? fg : th.text3,
            fontSize: 11.5,
            fontWeight: '800',
            opacity: on ? 0.7 : 1,
          }}
        >
          {count}
        </Text>
      ) : null}
      {badge ? (
        <View
          style={{
            minWidth: 18,
            height: 18,
            paddingHorizontal: 5,
            borderRadius: 99,
            backgroundColor: th.blue,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Il tondo della testata (.mk-ibtn); `filled` = il «+» pieno del colore dell'account. */
export function MkRound({
  testID,
  label,
  icon,
  filled,
  on,
  dot,
  onPress,
}: {
  testID: string;
  label: string;
  icon: string | readonly string[];
  filled?: boolean;
  on?: boolean;
  dot?: number;
  onPress: () => void;
}) {
  const th = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? th.blue : th.surface2,
        borderWidth: filled ? 0 : 0.5,
        borderColor: th.hairline,
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <MkIcon
        d={icon}
        size={20}
        color={filled ? '#fff' : on ? '#FF375F' : th.blue}
        fill={on}
        width={filled ? 2.6 : 2.1}
      />
      {dot ? (
        <View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 5,
            borderRadius: 99,
            backgroundColor: th.red,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: th.bg,
          }}
        >
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{dot}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** La testata di vetro delle pagine del Mercato (.mk-hdr). */
export function MkHeader({
  title,
  sub,
  left,
  right,
}: {
  title: string;
  sub?: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  const th = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top + 10,
        paddingBottom: 10,
        paddingHorizontal: 16,
        backgroundColor: th.headerGlass,
        borderBottomWidth: 0.5,
        borderBottomColor: th.hairline,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        zIndex: 10,
      }}
    >
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ color: th.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.42 }}
        >
          {title}
        </Text>
        {sub ? (
          <Text
            numberOfLines={1}
            style={{ color: th.text2, fontSize: 13, fontWeight: '500', marginTop: 2 }}
          >
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Il tasto pieno (.mk-btn) e le sue varianti. */
export function MkButton({
  testID,
  label,
  icon,
  onPress,
  tone = 'accent',
  big,
  small,
  busy,
  disabled,
  style,
}: {
  testID: string;
  label: string;
  icon?: string | readonly string[];
  onPress: () => void;
  tone?: 'accent' | 'plain' | 'soft' | 'red' | 'white';
  big?: boolean;
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const th = useTheme();
  const bg = {
    accent: th.blue,
    plain: th.surface2,
    soft: th.blueSoft,
    red: th.redSoft,
    white: '#fff',
  }[tone];
  const fg = { accent: '#fff', plain: th.text, soft: th.blue, red: th.red, white: th.indigo }[tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          height: big ? 52 : small ? 32 : 42,
          paddingHorizontal: small ? 12 : 16,
          borderRadius: big ? 16 : 99,
          backgroundColor: bg,
          opacity: disabled ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
        style,
      ]}
    >
      {busy ? (
        <Spinner color={fg} />
      ) : (
        <>
          {icon ? <MkIcon d={icon} size={small ? 14 : 16} color={fg} width={2.3} /> : null}
          <Text
            numberOfLines={1}
            style={{ color: fg, fontSize: big ? 16.5 : small ? 13 : 14.5, fontWeight: '700' }}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

function Spinner({ color }: { color: string }) {
  return <ActivityIndicator color={color} size="small" />;
}

/** Il riquadro bianco (.mk-blocco) con il suo titolo. */
export function MkBlock({
  title,
  sub,
  children,
  testID,
  style,
}: {
  title?: string;
  sub?: string;
  children: ReactNode;
  testID?: string;
  style?: ViewStyle;
}) {
  const th = useTheme();
  return (
    <View
      testID={testID}
      style={[{ borderRadius: 22, backgroundColor: th.surface, padding: 16, gap: 10 }, style]}
    >
      {title ? (
        <Text style={{ color: th.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.25 }}>
          {title}
          {sub ? (
            <Text style={{ color: th.text2, fontSize: 13, fontWeight: '600' }}>{`  ${sub}`}</Text>
          ) : null}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** Una riga d'avviso con l'icona (.mk-prezzo-nota / .mk-stato). */
export function MkNote({
  text,
  sub,
  icon = MK_ICONS.info,
  tone = 'plain',
  testID,
}: {
  text: string;
  sub?: string;
  icon?: string | readonly string[];
  tone?: 'plain' | 'green' | 'blue' | 'red' | 'orange';
  testID?: string;
}) {
  const th = useTheme();
  const [bg, fg] = {
    plain: [th.surface2, th.text2],
    green: [th.greenSoft, th.green],
    blue: [th.blueSoft, th.blue],
    red: [th.redSoft, th.red],
    orange: [th.orangeSoft, th.orange],
  }[tone];
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        borderRadius: 13,
        backgroundColor: bg,
        alignItems: tone === 'plain' ? 'flex-start' : 'center',
      }}
    >
      <MkIcon
        d={icon}
        size={tone === 'plain' ? 16 : 20}
        color={tone === 'plain' ? th.blue : fg}
        width={tone === 'plain' ? 2.1 : 2.4}
      />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: fg,
            fontSize: tone === 'plain' ? 12.5 : 14,
            fontWeight: tone === 'plain' ? '500' : '700',
            lineHeight: tone === 'plain' ? 17 : 19,
          }}
        >
          {text}
        </Text>
        {sub ? (
          <Text
            style={{ color: fg, fontSize: 12.5, fontWeight: '500', opacity: 0.85, marginTop: 1 }}
          >
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Un piccolo avviso in basso che sparisce da solo (.mk-toast). */
export function useToast(): [ReactNode, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const show = (m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2600);
  };
  const node = msg ? (
    <View
      pointerEvents="none"
      testID="mk-toast"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: insets.bottom + 24,
        alignItems: 'center',
        zIndex: 50,
      }}
    >
      <View
        style={{
          paddingVertical: 12,
          paddingHorizontal: 18,
          borderRadius: 99,
          backgroundColor: 'rgba(28,28,30,0.92)',
          maxWidth: '90%',
        }}
      >
        <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{msg}</Text>
      </View>
    </View>
  ) : null;
  return [node, show];
}

/** Un testo d'errore dal codice del server (come errore() di market.js). */
export function errorKey(e: unknown): string {
  const er = e as { code?: string; reason?: string; status?: number } | null;
  if (er?.code === 'offline') return 'market.app_offline';
  if (er?.reason === 'blocked') return 'market.err_bloccato';
  if (er?.reason === 'payment_required') return 'market.err_pagamento';
  if (er?.reason === 'own') return 'market.err_tuo';
  if (er?.reason === 'market_not_ready') return 'market.non_pronto_tit';
  return (
    (
      {
        rate_limited: 'market.err_troppe',
        forbidden: 'market.err_permesso',
        not_found: 'market.err_non_trovato',
        validation: 'market.err_dati',
      } as Record<string, string>
    )[er?.code ?? ''] ?? 'market.err_rete'
  );
}

/** «oggi», «ieri», «3 giorni fa» o la data. */
export function useWhen() {
  const { t, i18n } = useTranslation();
  return (iso: string | null | undefined) => {
    if (!iso) return '';
    const d = new Date(String(iso).replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    const days = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (days <= 0) return t('market.oggi');
    if (days === 1) return t('market.ieri');
    if (days < 30) return t('market.giorni_fa', { n: days });
    return d.toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'it-IT', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };
}

export function bytes(b: number): string {
  if (b < 1048576) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;
}
