import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Switch } from '@/ui/Switch';

import { CustomColor } from './CustomColor';
import type { Project } from './logic';
import { nameColor, tint } from './look';
import { longDate } from './ProjectHead';
import { PjGlyph, PlayRound, usePj, type LookIcon, type Pj } from './PjLook';
import { PopWindow } from './PopWindow';

/** The twelve colours of the menu, as on the website (progetto.js). */
export const MENU_COLORS = [
  '#0A84FF',
  '#30D158',
  '#FFD60A',
  '#FF9F0A',
  '#FF453A',
  '#FF375F',
  '#BF5AF2',
  '#5E5CE6',
  '#64D2FF',
  '#66D4CF',
  '#B3946B',
  '#8E8E93',
];

export type MenuPage = 'color' | 'deck' | 'due' | 'target' | null;

/** The deck of a project: its own, the one of the project above, or only in its sub-projects. */
export type DeckLink =
  | { kind: 'own' | 'above'; deck: string; name: string }
  /** a language course: its page */
  | { kind: 'course'; deck: string; name: string }
  | { kind: 'below' }
  | null;

/**
 * The menu of the three dots, as on the website: colour, favourite, tasks, note and flashcards in the first line, then the two dates,
 * «Move to…», «Drag to reorder» and «Delete». Colour, deck and date open inside the same window.
 */
export function MenuWindow(p: {
  me: Project;
  parent: Project | null;
  deck: DeckLink;
  /** how many cards the deck has and how many are to review (asked only when its page opens) */
  count: (deck: string) => { cards: number; review: number };
  canReorder: boolean;
  today: string;
  first?: MenuPage;
  onColor: (hex: string | null) => void;
  onFavourite: () => void;
  onDate: (which: 'due' | 'target', day: string | null) => void;
  onTasks: (() => void) | null;
  onNote: () => void;
  onLinkDeck: () => void;
  onUnlinkDeck: () => void;
  onOpenDeck: (deck: string) => void;
  onPlayDeck: (deck: string) => void;
  onCourse: (course: string) => void;
  onMove: () => void;
  onReorder: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const c = usePj();
  const { t, i18n } = useTranslation();
  const win = useWindowDimensions().width;
  const insets = useSafeAreaInsets();
  const { me } = p;
  const [page, setPage] = useState<MenuPage>(p.first ?? null);
  const lit = nameColor(me.color, c.dark);
  const locale = i18n.language || 'it';

  const openDate = (which: 'due' | 'target') => {
    const value = (which === 'due' ? me.due_date : me.target_date) ?? p.today;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: dayOf(value),
        mode: 'date',
        onValueChange: (_, d) => d && p.onDate(which, isoOf(d)),
      });
      return;
    }
    setPage(which);
  };

  const dateCard = (which: 'due' | 'target', icon: LookIcon) => {
    const v = which === 'due' ? me.due_date : me.target_date;
    const label = t(which === 'due' ? 'prima.scadenza' : 'prima.obiettivo');
    return (
      <View style={{ flex: 1 }}>
        <Pressable
          testID={`menu-${which}`}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${v ? longDate(v, locale) : t('prima.aggiungi')}`}
          onPress={() => openDate(which)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 56,
            paddingHorizontal: 13,
            borderRadius: 18,
            backgroundColor: c.btn,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <PjGlyph name={icon} color={v ? lit : c.t3} size={20} width={1.9} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.t, fontSize: 14.5, fontWeight: '600' }}>{label}</Text>
            <Text numberOfLines={1} style={{ color: v ? lit : c.t3, fontSize: 12.5 }}>
              {v ? longDate(v, locale) : t('prima.aggiungi')}
            </Text>
          </View>
        </Pressable>
        {v ? (
          <Pressable
            testID={`menu-${which}-clear`}
            accessibilityRole="button"
            accessibilityLabel={`${t('prima.togli_data')}, ${label}`}
            hitSlop={6}
            onPress={() => p.onDate(which, null)}
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              width: 32,
              height: 32,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <PjGlyph name="close" color={c.t3} size={11} width={2.6} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  const main = (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Quick testID="menu-color" c={c} label={t('prima.colore')} onPress={() => setPage('color')}>
          <View style={{ width: 23, height: 23, borderRadius: 12, backgroundColor: me.color }} />
        </Quick>
        <Quick
          testID="menu-fav"
          c={c}
          label={t('prima.preferito')}
          selected={!!me.is_favorite}
          onPress={p.onFavourite}
        >
          <PjGlyph
            name="star"
            color={me.is_favorite ? (c.dark ? '#FFD60A' : '#E0A81C') : c.t}
            size={21}
            width={1.8}
            fill={!!me.is_favorite}
          />
        </Quick>
        {p.onTasks ? (
          <Quick testID="menu-tasks" c={c} label={t('prima.attivita')} onPress={p.onTasks}>
            <PjGlyph name="tasks" color={c.t} size={21} width={1.9} />
          </Quick>
        ) : null}
        <Quick testID="menu-note" c={c} label={t('prima.nota')} onPress={p.onNote}>
          <PjGlyph name="note" color={c.t} size={21} width={1.9} />
        </Quick>
        {p.deck && p.deck.kind !== 'below' ? (
          <Quick
            testID="menu-deck"
            c={c}
            label={p.deck.name}
            fill={tint(me.color).full}
            ink={lit}
            onPress={() => {
              if (p.deck?.kind === 'course') p.onCourse(p.deck.deck);
              else setPage('deck');
            }}
          >
            <PjGlyph name="cards" color="#fff" size={21} width={2} />
          </Quick>
        ) : (
          <Quick testID="menu-deck" c={c} label={t('prima.manca')} missing onPress={p.onLinkDeck}>
            <PjGlyph name="cards" color={c.t3} size={21} width={2} />
          </Quick>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10, paddingBottom: 6 }}>
        {dateCard('due', 'calendar')}
        {dateCard('target', 'target')}
      </View>
      <Item
        testID="menu-move"
        c={c}
        icon="move"
        label={t('prima.sposta')}
        value={p.parent?.name ?? t('prima.livello')}
        onPress={p.onMove}
      />
      {p.canReorder ? (
        <Item
          testID="menu-reorder"
          c={c}
          icon="order"
          label={t('prima.trascina')}
          line
          onPress={p.onReorder}
        />
      ) : null}
      <Item
        testID="menu-delete"
        c={c}
        icon="trash"
        label={t('prima.elimina')}
        line
        red
        onPress={p.onDelete}
      />
    </>
  );

  const head = (name: string, close: () => void) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: -6,
        marginBottom: 4,
      }}
    >
      <Pressable
        testID="menu-back"
        accessibilityRole="button"
        accessibilityLabel={t('prima.indietro')}
        onPress={() => setPage(null)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 }}
      >
        <PjGlyph name="left" color={c.link} size={20} width={2.4} />
        <Text style={{ color: c.t, fontSize: 17, fontWeight: '700' }}>{name}</Text>
      </Pressable>
      <Pressable
        testID="menu-done"
        accessibilityRole="button"
        onPress={close}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}
      >
        <Text style={{ color: c.link, fontSize: 15.5, fontWeight: '700' }}>{t('prima.fine')}</Text>
      </Pressable>
    </View>
  );

  const colors = (close: () => void) => (
    <>
      {head(t('prima.colore'), close)}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, paddingBottom: 12 }}>
        {MENU_COLORS.map((x) => {
          const on = me.color.toUpperCase() === x;
          return (
            <View key={x} style={{ width: `${100 / 6}%`, alignItems: 'center' }}>
              <Pressable
                testID={`swatch-${x.slice(1)}`}
                accessibilityRole="button"
                accessibilityLabel={x}
                accessibilityState={{ selected: on }}
                hitSlop={4}
                onPress={() => {
                  haptic.select();
                  p.onColor(x);
                }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: x,
                  boxShadow: on ? `0 0 0 2.5px ${c.pop}, 0 0 0 5px ${c.t}` : undefined,
                }}
              >
                {on ? <PjGlyph name="ok" color="#fff" size={19} width={3.2} /> : null}
              </Pressable>
            </View>
          );
        })}
      </View>
      {p.parent ? (
        <Pressable
          testID="menu-color-auto"
          accessibilityRole="switch"
          accessibilityState={{ checked: !me.color_edited }}
          onPress={() => p.onColor(me.color_edited ? null : me.color)}
          style={row}
        >
          <Text style={{ flex: 1, color: c.t, fontSize: 16, fontWeight: '500' }}>
            {t('prima.come_sopra')}
          </Text>
          <Switch
            testID="proj-color-auto"
            value={!me.color_edited}
            onValueChange={(auto) => p.onColor(auto ? null : me.color)}
            trackColor={{ true: c.green }}
          />
        </Pressable>
      ) : null}
      <CustomColor
        value={me.color}
        onPick={p.onColor}
        button={(open) => (
          <Pressable
            testID="custom-color"
            accessibilityRole="button"
            onPress={open}
            style={[row, p.parent ? { borderTopWidth: 1, borderTopColor: c.row } : null]}
          >
            <Text style={{ flex: 1, color: c.t, fontSize: 16, fontWeight: '500' }}>
              {t('prima.altro_colore')}
            </Text>
            <Rainbow />
          </Pressable>
        )}
      />
    </>
  );

  const calendar = (which: 'due' | 'target', close: () => void) => {
    const v = which === 'due' ? me.due_date : me.target_date;
    return (
      <>
        {head(t(which === 'due' ? 'prima.scadenza' : 'prima.obiettivo'), close)}
        <View style={{ marginHorizontal: -10, alignItems: 'center' }}>
          <DateTimePicker
            testID={`menu-${which}-calendar`}
            value={dayOf(v ?? p.today)}
            mode="date"
            display="inline"
            accentColor={lit}
            themeVariant={c.dark ? 'dark' : 'light'}
            onValueChange={(_, d) => {
              if (d) p.onDate(which, isoOf(d));
            }}
          />
        </View>
        {v ? (
          <Item
            testID={`menu-${which}-remove`}
            c={c}
            icon="trash"
            label={t('prima.togli_data')}
            red
            onPress={() => {
              p.onDate(which, null);
              setPage(null);
            }}
          />
        ) : null}
      </>
    );
  };

  return (
    <PopWindow
      from={{ x: win - 54, y: insets.top + 10, w: 44, h: 44 }}
      width={344}
      gap={4}
      padding={{ h: 16, top: 17, bottom: 8 }}
      radius={28}
      testID="proj-menu-window"
      label={t('prima.altro')}
      onClose={p.onClose}
    >
      {(room, close) => (
        <ScrollView
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          style={{ maxHeight: room, marginHorizontal: -16 }}
          contentContainerStyle={{ paddingHorizontal: 16 }}
        >
          {page === 'color' ? (
            colors(close)
          ) : page === 'due' || page === 'target' ? (
            calendar(page, close)
          ) : page === 'deck' && (p.deck?.kind === 'own' || p.deck?.kind === 'above') ? (
            <>
              {head(t('prima.mazzi'), close)}
              <DeckPage {...p} link={p.deck} c={c} />
            </>
          ) : (
            main
          )}
        </ScrollView>
      )}
    </PopWindow>
  );
}

const row = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: 13,
  minHeight: 46,
  paddingHorizontal: 6,
};

const dayOf = (iso: string) => new Date(`${iso}T12:00:00`);
const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** One of the round buttons of the first line, with its name under it. */
function Quick({
  testID,
  c,
  label,
  onPress,
  selected,
  fill,
  ink,
  missing,
  children,
}: {
  testID: string;
  c: Pj;
  label: string;
  onPress: () => void;
  selected?: boolean;
  fill?: string;
  ink?: string;
  /** nothing linked yet: only a dashed ring */
  missing?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={{ width: 62, minHeight: 72, alignItems: 'center', gap: 6 }}
    >
      {({ pressed }) => (
        <>
          <View
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: missing ? 'transparent' : (fill ?? c.btn),
              borderWidth: missing ? 1.5 : 0,
              borderStyle: missing ? 'dashed' : 'solid',
              borderColor: c.t3,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            }}
          >
            {children}
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.1}
            style={{
              maxWidth: 72,
              color: ink ?? (missing ? c.t3 : c.t),
              fontSize: 11.5,
              fontWeight: ink ? '700' : '600',
            }}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

function Item({
  testID,
  c,
  icon,
  label,
  value,
  line,
  red,
  onPress,
}: {
  testID: string;
  c: Pj;
  icon: LookIcon;
  label: string;
  value?: string;
  /** a thin line above */
  line?: boolean;
  red?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        row,
        { borderTopWidth: line ? 1 : 0, borderTopColor: c.row, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <PjGlyph name={icon} color={red ? c.red : c.t3} size={20} width={1.9} />
      <Text style={{ flex: 1, color: red ? c.red : c.t, fontSize: 16, fontWeight: '500' }}>
        {label}
      </Text>
      {value ? (
        <Text numberOfLines={1} style={{ maxWidth: 120, color: c.t3, fontSize: 15 }}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

function DeckPage({
  me,
  link,
  c,
  count,
  onOpenDeck,
  onPlayDeck,
  onLinkDeck,
  onUnlinkDeck,
}: {
  me: Project;
  link: { kind: 'own' | 'above'; deck: string; name: string };
  c: Pj;
  count: (deck: string) => { cards: number; review: number };
  onOpenDeck: (deck: string) => void;
  onPlayDeck: (deck: string) => void;
  onLinkDeck: () => void;
  onUnlinkDeck: () => void;
}) {
  const { t } = useTranslation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const n = useMemo(() => count(link.deck), [link.deck]);
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingTop: 2,
          paddingHorizontal: 6,
          paddingBottom: 12,
          borderBottomWidth: 1,
          borderBottomColor: c.row,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text
            testID="menu-deck-name"
            style={{
              color: nameColor(me.color, c.dark),
              fontSize: 24,
              lineHeight: 28,
              fontWeight: '800',
              letterSpacing: -1.08,
            }}
          >
            {link.name}
          </Text>
          <Text style={{ color: c.t3, fontSize: 13.5, fontWeight: '500' }}>
            {t(n.review ? 'prima.mazzo_n' : 'prima.mazzo_n0', { n: n.cards, r: n.review })}
          </Text>
          {link.kind === 'above' ? (
            <Text style={{ color: c.t3, fontSize: 13.5, fontWeight: '500' }}>
              {t('prima.mazzo_su')}
            </Text>
          ) : null}
        </View>
        <PlayRound
          testID="menu-deck-play"
          color={me.color}
          size={46}
          label={t('prima.avvia', { n: link.name })}
          onPress={() => onPlayDeck(link.deck)}
        />
      </View>
      <Item
        testID="menu-deck-open"
        c={c}
        icon="folder"
        label={t('prima.apri_mazzo')}
        onPress={() => onOpenDeck(link.deck)}
      />
      {link.kind === 'own' ? (
        <>
          <Item
            testID="menu-deck-other"
            c={c}
            icon="move"
            label={t('prima.altro_mazzo')}
            line
            onPress={onLinkDeck}
          />
          <Item
            testID="menu-deck-remove"
            c={c}
            icon="trash"
            label={t('prima.togli_mazzo')}
            line
            red
            onPress={onUnlinkDeck}
          />
        </>
      ) : null}
    </>
  );
}

/** The wheel of all the colours: six slices of a circle. */
function Rainbow() {
  const slices = ['#FF453A', '#FFD60A', '#30D158', '#64D2FF', '#0A84FF', '#BF5AF2'];
  const at = (i: number) => {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    return `${(13 + 13 * Math.cos(a)).toFixed(2)} ${(13 + 13 * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      {slices.map((x, i) => (
        <Path key={x} d={`M13 13L${at(i)}A13 13 0 0 1 ${at(i + 1)}Z`} fill={x} />
      ))}
    </Svg>
  );
}
