import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { ReorderList, reorderKeys } from '@/ui/ReorderList';

import type { Anchor } from './FirstPage';
import type { Family } from './family';
import type { Project } from './logic';
import { hm, mix, tint } from './look';
import { PjGlyph, PlayRound, usePj } from './PjLook';
import { PopWindow } from './PopWindow';
import { ProjectSheet } from './ProjectSheet';

const ROW = 66;
const GAP = 7;

/**
 * The window of the star: the favourites with the project they are in, the time left today and «start». «Edit» takes them away and
 * drags them into another order; «+» opens the usual selector, where a tap lights a star or puts it out.
 */
export function StarWindow({
  from,
  favourites,
  all,
  family,
  today,
  onOpen,
  onStart,
  onFavourite,
  onOrder,
  onClose,
}: {
  from: Anchor;
  favourites: Project[];
  all: Project[];
  family: Family;
  /** the minutes still to do today */
  today: ReadonlyMap<string, number>;
  onOpen: (id: string) => void;
  onStart: (id: string) => void;
  onFavourite: (id: string, on: boolean) => void;
  onOrder: (ids: string[]) => void;
  onClose: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [held, setHeld] = useState(false);
  const action = (testID: string, label: string, run: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        run();
      }}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
    >
      <Text style={{ color: c.link, fontSize: 15.5, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  const row = (f: Project, grip?: React.ReactNode, up?: boolean) => {
    const k = tint(f.color);
    const path = family
      .above(f.uuid)
      .map((x) => x.name)
      .join(' · ');
    const left = today.get(f.uuid);
    return (
      <View
        key={f.uuid}
        testID={`star-row-${f.uuid}`}
        style={{
          height: ROW,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          paddingLeft: 14,
          paddingRight: editing ? 3 : 11,
          borderRadius: 17,
          backgroundColor: mix(f.color, c.dark ? '#1A1A1D' : '#ffffff', c.dark ? 0.3 : 0.2),
          boxShadow: up ? '0 10px 30px rgba(0,0,0,.4)' : undefined,
        }}
      >
        {editing ? (
          <Pressable
            testID={`star-remove-${f.uuid}`}
            accessibilityRole="button"
            accessibilityLabel={t('prima.togli', { n: f.name })}
            hitSlop={9}
            onPress={() => {
              haptic.tap();
              onFavourite(f.uuid, false);
            }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#D93A32',
            }}
          >
            <View style={{ width: 13, height: 3, borderRadius: 2, backgroundColor: '#fff' }} />
          </Pressable>
        ) : null}
        <Pressable
          testID={`star-open-${f.uuid}`}
          accessibilityRole="button"
          disabled={editing}
          onPress={() => onOpen(f.uuid)}
          style={{ flex: 1, minHeight: ROW, justifyContent: 'center' }}
        >
          {path ? (
            <Text
              numberOfLines={1}
              style={{ color: c.dark ? k.light : k.ink, fontSize: 12.5, fontWeight: '600' }}
            >
              {path}
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            style={{ color: c.t, fontSize: 16.5, fontWeight: '800', letterSpacing: -0.4 }}
          >
            {f.name}
          </Text>
        </Pressable>
        {editing ? (
          grip
        ) : (
          <>
            {left ? (
              <Text
                style={{
                  color: c.t,
                  fontSize: 14.5,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {hm(left * 60)}
              </Text>
            ) : null}
            <PlayRound
              testID={`star-start-${f.uuid}`}
              color={f.color}
              size={38}
              label={t('prima.avvia', { n: f.name })}
              onPress={() => onStart(f.uuid)}
            />
          </>
        )}
      </View>
    );
  };
  return (
    <PopWindow
      from={from}
      width={366}
      padding={10}
      radius={26}
      color={c.dark ? '#1F1F23' : '#FFFFFF'}
      testID="star-window"
      label={t('prima.preferiti')}
      onClose={onClose}
    >
      {(room) => (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              minHeight: 44,
              paddingLeft: 8,
              paddingRight: 2,
              paddingBottom: 3,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{ flex: 1, color: c.t, fontSize: 17, fontWeight: '800', letterSpacing: -0.34 }}
            >
              {t(editing ? 'prima.modifica_pref' : 'prima.preferiti')}
            </Text>
            {editing ? (
              action('star-done', t('prima.fine'), () => setEditing(false))
            ) : (
              <>
                {favourites.length
                  ? action('star-edit', t('prima.modifica'), () => setEditing(true))
                  : null}
                <Pressable
                  testID="star-add"
                  accessibilityRole="button"
                  accessibilityLabel={t('prima.aggiungi_pref')}
                  onPress={() => {
                    haptic.tap();
                    setAdding(true);
                  }}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <PjGlyph name="plus" color={c.link} size={21} width={2.6} />
                </Pressable>
              </>
            )}
          </View>
          <ScrollView
            scrollEnabled={!held}
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: Math.max(120, room - 47 - (editing ? 48 : 0)) }}
          >
            {!favourites.length ? (
              <Text style={{ marginHorizontal: 8, marginVertical: 6, color: c.t2, fontSize: 15 }}>
                {t('prima.nessun_pref')}
              </Text>
            ) : editing && favourites.length > 1 ? (
              <ReorderList
                items={favourites.map((f) => ({ key: f.uuid, f }))}
                rowHeight={ROW}
                gap={GAP}
                lines={3}
                gripColor={c.dark ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.45)'}
                onHold={setHeld}
                onReorder={(a, b) => {
                  haptic.select();
                  onOrder(
                    reorderKeys(
                      favourites.map((f) => f.uuid),
                      a,
                      b,
                    ),
                  );
                }}
                renderRow={({ f }, grip, up) => row(f, grip, up)}
              />
            ) : (
              <View style={{ gap: GAP }}>{favourites.map((f) => row(f))}</View>
            )}
          </ScrollView>
          {editing || !favourites.length ? (
            <Pressable
              testID="star-add-line"
              accessibilityRole="button"
              onPress={() => setAdding(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                minHeight: 48,
              }}
            >
              <PjGlyph name="plus" color={c.link} size={17} width={2.6} />
              <Text style={{ color: c.link, fontSize: 15.5, fontWeight: '700' }}>
                {t('prima.aggiungi_pref')}
              </Text>
            </Pressable>
          ) : null}
          <ProjectSheet
            visible={adding}
            testID="star-picker"
            title={t('prima.aggiungi_pref')}
            projects={all}
            value={null}
            noneLabel={false}
            onPick={(id) => {
              const p = all.find((x) => x.uuid === id);
              if (p) onFavourite(p.uuid, !p.is_favorite);
            }}
            onClose={() => setAdding(false)}
          />
        </>
      )}
    </PopWindow>
  );
}
