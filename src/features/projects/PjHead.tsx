import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { Avatar } from '@/ui/Avatar';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { useDropZone } from './DropZones';
import type { Family } from './family';
import type { Project } from './logic';
import { hm } from './look';
import { PjIcon } from './PjIcons';
import { PjGlyph, usePj } from './PjLook';
import { fold } from './search';

/* The top of the Projects pages, as on the website: the search on the first page, the way back on the page of a project. */

/** The first page: the search, the settings, the account. */
export function SearchHead({
  value,
  onChange,
  onGo,
  onOptions,
}: {
  value: string;
  onChange: (v: string) => void;
  /** «go» on the keyboard: the first result */
  onGo: () => void;
  onOptions: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { authState } = useApp();
  const name = authState.status === 'signedIn' ? authState.user.username : '';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingTop: insets.top + 8,
        paddingLeft: 20,
        paddingRight: 14,
        backgroundColor: c.bg,
      }}
    >
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 11,
          height: 48,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
        }}
      >
        <PjGlyph name="search" color={c.t3} size={19} width={2.2} />
        <TextInput
          testID="proj-search"
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onGo}
          placeholder={t('prima.cerca')}
          placeholderTextColor={c.t3}
          accessibilityLabel={t('prima.cerca')}
          autoCorrect={false}
          returnKeyType="go"
          clearButtonMode="while-editing"
          style={{
            flex: 1,
            minWidth: 0,
            height: 48,
            padding: 0,
            color: c.t,
            fontSize: 18,
            fontWeight: '600',
            letterSpacing: -0.18,
          }}
        />
      </View>
      <Tool testID="proj-options" label={t('progetti.impostazioni')} onPress={onOptions}>
        <PjIcon name="gear" color={c.t} size={20} />
      </Tool>
      <Avatar
        testID="proj-avatar"
        letter={(name.trim().charAt(0) || '·').toUpperCase()}
        label={t('app.account')}
        onPress={() => router.push('/account')}
      />
    </View>
  );
}

function Tool({
  testID,
  label,
  onPress,
  selected,
  children,
}: {
  testID: string;
  label: string;
  onPress: () => void;
  selected?: boolean;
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
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/** «List · Calendar», the title of the first page. */
export function PageNames<T extends string>({
  items,
  value,
  onChange,
  testID,
  links,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
  /** what else can be opened from here, at the right */
  links?: { id: string; label: string; onPress: () => void }[];
}) {
  const c = usePj();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20 }}
    >
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable
            key={it.id}
            testID={`${testID}-${it.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onChange(it.id);
            }}
            style={{ paddingVertical: 8 }}
          >
            <Text
              style={{
                color: on ? c.t : c.t3,
                opacity: on ? 1 : 0.72,
                fontSize: 23,
                lineHeight: 28,
                fontWeight: '800',
                letterSpacing: -1,
              }}
            >
              {it.label}
            </Text>
          </Pressable>
        );
      })}
      <View style={{ flex: 1 }} />
      {links?.map((l) => (
        <Pressable
          key={l.id}
          testID={`${testID}-${l.id}`}
          accessibilityRole="button"
          onPress={l.onPress}
          style={({ pressed }) => ({
            minHeight: 44,
            justifyContent: 'center',
            opacity: pressed ? 0.55 : 1,
          })}
        >
          <Text style={{ color: c.link, fontSize: 15, fontWeight: '600' }}>{l.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The projects with a name that contains what is written: where the word starts first, then the ones still open. */
export function searchByName(
  all: Project[],
  totals: ReadonlyMap<string, number>,
  query: string,
): Project[] {
  const q = fold(query.trim());
  if (!q) return [];
  return all
    .map((p) => ({ p, at: fold(p.name).indexOf(q), done: p.status === 'completed' ? 1 : 0 }))
    .filter((x) => x.at >= 0)
    .sort(
      (a, b) =>
        a.at - b.at || a.done - b.done || (totals.get(b.p.uuid) ?? 0) - (totals.get(a.p.uuid) ?? 0),
    )
    .slice(0, 60)
    .map((x) => x.p);
}

/** The results, in the place of the page. */
export function SearchResults({
  list,
  query,
  family,
  totals,
  onOpen,
}: {
  list: Project[];
  query: string;
  family: Family;
  totals: ReadonlyMap<string, number>;
  onOpen: (id: string) => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const q = fold(query.trim());
  if (!list.length) {
    return (
      <Text
        testID="proj-search-none"
        style={{ marginHorizontal: 20, marginVertical: 16, color: c.t2, fontSize: 15 }}
      >
        {t('prima.nessuno')}
      </Text>
    );
  }
  return (
    <View style={{ paddingHorizontal: 20 }}>
      {list.map((p) => {
        const at = fold(p.name).indexOf(q);
        const path = family
          .above(p.uuid)
          .map((x) => x.name)
          .join(' · ');
        const secs = totals.get(p.uuid) ?? 0;
        return (
          <Pressable
            key={p.uuid}
            testID={`proj-found-${p.uuid}`}
            accessibilityRole="button"
            onPress={() => onOpen(p.uuid)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 13,
              minHeight: 58,
              borderBottomWidth: 1,
              borderBottomColor: c.line,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: p.color }} />
            <View style={{ flex: 1 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: c.t,
                  opacity: p.status === 'completed' ? 0.55 : 1,
                  fontSize: 18,
                  fontWeight: '700',
                  letterSpacing: -0.36,
                }}
              >
                {p.name.slice(0, at)}
                <Text style={{ color: c.link }}>{p.name.slice(at, at + q.length)}</Text>
                {p.name.slice(at + q.length)}
              </Text>
              {path ? (
                <Text numberOfLines={1} style={{ color: c.t3, fontSize: 13, fontWeight: '500' }}>
                  {path}
                </Text>
              ) : null}
            </View>
            {secs ? (
              <Text
                style={{
                  color: c.t3,
                  fontSize: 14.5,
                  fontWeight: '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {hm(secs)}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------------- the page of a project ---------------- */

/**
 * The arrow that goes up one level, who is above in small («Projects», or «Polimi / 2 anno»), the star and the three dots. The
 * projects above are also where a dragged row can be left: it goes inside them. The brothers are under it (BrotherTabs).
 */
export function ProjectTop({
  crumbs,
  favourite,
  onHome,
  onOpen,
  onStar,
  onMenu,
}: {
  crumbs: Project[];
  favourite: boolean;
  onHome: () => void;
  onOpen: (id: string) => void;
  onStar: () => void;
  onMenu: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const up = crumbs[crumbs.length - 1];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingTop: insets.top + 8,
        paddingLeft: 8,
        paddingRight: 10,
        backgroundColor: c.bg,
      }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center', gap: 7, height: 40 }}
      >
        <Pressable
          testID="proj-back"
          accessibilityRole="button"
          accessibilityLabel={`${t('prima.indietro')}, ${up?.name ?? t('prima.progetti')}`}
          onPress={() => (up ? onOpen(up.uuid) : onHome())}
          style={{ width: 34, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <PjGlyph name="left" color={c.t} size={20} width={2.4} />
        </Pressable>
        {up ? null : (
          <Pressable
            testID="proj-home"
            accessibilityRole="button"
            onPress={onHome}
            style={{ height: 40, justifyContent: 'center' }}
          >
            <Text style={crumbText(c.t3)}>{t('prima.progetti')}</Text>
          </Pressable>
        )}
        {crumbs.map((x, i) => (
          <Crumb key={x.uuid} x={x} first={!i} last={x === up} onOpen={onOpen} />
        ))}
      </ScrollView>
      <Tool testID="proj-star" label={t('prima.preferito')} selected={favourite} onPress={onStar}>
        <PjGlyph
          name="star"
          color={favourite ? c.star : c.t}
          size={21}
          width={1.8}
          fill={favourite}
        />
      </Tool>
      <Tool testID="proj-menu" label={t('prima.altro')} onPress={onMenu}>
        <PjGlyph name="dots" color={c.t} size={22} width={3.8} />
      </Tool>
    </View>
  );
}

const crumbText = (color: string) => ({
  color,
  fontSize: 14.5,
  fontWeight: '700' as const,
});

function Crumb({
  x,
  first,
  last,
  onOpen,
}: {
  x: Project;
  first: boolean;
  last: boolean;
  onOpen: (id: string) => void;
}) {
  const c = usePj();
  const { lit, attach } = useDropZone(`crumb:${x.uuid}`, x.uuid, x.name, true);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      {first ? null : (
        <Text style={{ color: c.t3, opacity: 0.6, fontSize: 14.5, fontWeight: '500' }}>/</Text>
      )}
      <Pressable
        ref={attach}
        collapsable={false}
        testID={last ? 'proj-crumb' : `proj-crumb-${x.uuid}`}
        accessibilityRole="button"
        onPress={() => onOpen(x.uuid)}
        style={{
          minHeight: 44,
          justifyContent: 'center',
          transform: [{ scale: lit ? 1.08 : 1 }],
        }}
      >
        <Text style={crumbText(lit ? c.link : c.t3)}>{x.name}</Text>
      </Pressable>
    </View>
  );
}
