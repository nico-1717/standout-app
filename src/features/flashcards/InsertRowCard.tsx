import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';

import { Icon } from './game/GameUi';
import { ImageZoom } from './ImageZoom';
import type { RowStatus } from './insertRows';
import { SwipeActionsRow, type SwipeAction } from './SwipeActionsRow';

export const ROW_ICONS = {
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M6 6l1 14h10l1-14'],
  link: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  ],
  unlink: [
    'm18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'm5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71',
    'M8 2v3',
    'M2 8h3',
    'M16 22v-3',
    'M22 16h-3',
  ],
  up: 'm18 15-6-6-6 6',
  down: 'm6 9 6 6 6-6',
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  kid: ['M6 3v12a3 3 0 0 0 3 3h9', 'm14 14 4 4-4 4'],
  plus: 'M12 5v14M5 12h14',
  lock: [
    'M7 11h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z',
    'M8 11V8a4 4 0 0 1 8 0v3',
  ],
  examples: [
    'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M8 8h8M8 12h8M8 16h5',
  ],
  photo: [
    'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4z',
    'M8.5 7.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2z',
    'm4 17 4.5-4.5L12 16l3-3 5 5',
  ],
  camera: [
    'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z',
    'M12 10a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  ],
  back: 'm15 18-6-6 6-6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  compact: 'M4 7h16M4 12h16M4 17h16',
  magic: [
    'M12 3l1.8 4.6L18.5 9l-4.7 1.5L12 15l-1.8-4.5L5.5 9l4.7-1.4z',
    'M19 15l.8 2 2 .8-2 .7-.8 2-.7-2-2-.7 2-.8z',
  ],
} as const;

const GRAY = '#8E8E93';

/** The examples chip of the strip (exChipHTML): locked on a row not saved yet, then «Examples (n)» or «Add example». */
export type ExChip = { kind: 'locked' } | { kind: 'count'; n: number } | { kind: 'pending' };

/**
 * The frame of one row of Big Insert (appendRowHTML of fc_insert.php): the strip (arrows, «Concept»/«Child», «New» or
 * «Edited», the compact preview, the examples chip), the fields (`children`), the foot («Add child» / «Add sibling»),
 * the swipe buttons on the left (Delete, Child or Detach) and, once deleted, the stub with «Restore».
 */
export function InsertRowCard(p: {
  i: number;
  kid: boolean;
  status: RowStatus;
  compact: boolean;
  preview: { q: string; a: string };
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
  canJoin: boolean;
  canUnjoin: boolean;
  onDelete: () => void;
  onJoin: () => void;
  onUnjoin: () => void;
  onRestore: () => void;
  exChip: ExChip | null;
  onExamples: () => void;
  onAddKid: () => void;
  /** «Generate with AI» / «Improve with AI» in the foot (study cards) */
  ai?: { label: string; onPress: () => void };
  /** choosing a father for another row: this is the one that moves, or one that can be tapped */
  picking: 'none' | 'moving' | 'target';
  onPick: () => void;
  children: ReactNode;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const id = `fci-row-${p.i}`;
  const indent = p.kid ? 26 : 0;

  if (p.status === 'deleted')
    return (
      <View
        testID={`${id}-stub`}
        style={{
          marginLeft: indent,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 16,
          paddingHorizontal: 14,
          borderRadius: th.radiusCard,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: th.hairline2,
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: th.redSoft,
          }}
        >
          <Icon d={[...ROW_ICONS.trash]} size={16} color={th.red} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: th.text2, fontSize: 13.5, fontWeight: '600' }}>
            {p.preview.q || p.preview.a || '—'}
          </Text>
          {p.preview.q && p.preview.a ? (
            <Text numberOfLines={1} style={{ color: th.text3, fontSize: 12.5 }}>
              {p.preview.a}
            </Text>
          ) : null}
        </View>
        <Pressable
          testID={`${id}-restore`}
          accessibilityRole="button"
          onPress={p.onRestore}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 8,
            paddingHorizontal: 13,
            borderRadius: 99,
            backgroundColor: th.blueSoft,
            transform: [{ scale: pressed ? 0.93 : 1 }],
          })}
        >
          <Icon d={[...ROW_ICONS.undo]} size={14} color={th.blue} width={2.2} />
          <Text style={{ color: th.blue, fontSize: 13, fontWeight: '700' }}>
            {t('fc.befc_ripristina')}
          </Text>
        </Pressable>
      </View>
    );

  const actions: SwipeAction[] = [
    {
      key: 'del',
      label: t('comune.elimina'),
      color: th.red,
      icon: [...ROW_ICONS.trash],
      onPress: p.onDelete,
    },
  ];
  if (p.canJoin)
    actions.push({
      key: 'join',
      label: t('fc.ibf_figlio'),
      color: th.orange,
      icon: [...ROW_ICONS.link],
      onPress: p.onJoin,
    });
  if (p.canUnjoin)
    actions.push({
      key: 'unjoin',
      label: t('fc.ibf_sgancia'),
      color: GRAY,
      icon: [...ROW_ICONS.unlink],
      onPress: p.onUnjoin,
    });

  const arrow = (dir: -1 | 1) =>
    (dir < 0 ? p.canUp : p.canDown) ? (
      <Pressable
        testID={`${id}-${dir < 0 ? 'up' : 'down'}`}
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? t('fc.ibf_sposta_su') : t('fc.ibf_sposta_giu')}
        hitSlop={6}
        onPress={() => p.onMove(dir)}
        style={({ pressed }) => ({
          width: 28,
          height: 28,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? th.surface2 : 'transparent',
        })}
      >
        <Icon d={dir < 0 ? ROW_ICONS.up : ROW_ICONS.down} size={16} color={th.text3} width={2.2} />
      </Pressable>
    ) : null;

  const pill = (text: string, bg: string, color: string, dot?: string, testID?: string) => (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: 99,
        backgroundColor: bg,
      }}
    >
      {dot ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: dot }} /> : null}
      <Text
        style={{
          color,
          fontSize: 10,
          fontWeight: '800',
          letterSpacing: 0.8,
          textTransform: 'uppercase',
        }}
      >
        {text}
      </Text>
    </View>
  );

  const chip = p.exChip ? (
    <Pressable
      testID={`${id}-examples`}
      accessibilityRole="button"
      onPress={p.onExamples}
      hitSlop={4}
      style={({ pressed }) => {
        const on = p.exChip?.kind === 'count' && p.exChip.n > 0;
        const pending = p.exChip?.kind === 'pending';
        return {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingVertical: 5,
          paddingHorizontal: 10,
          borderRadius: 99,
          backgroundColor: on ? th.purple : pending ? th.purpleSoft : th.surface2,
          borderWidth: pending ? 1.5 : 0,
          borderColor: th.purple,
          opacity: p.exChip?.kind === 'locked' ? 0.65 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        };
      }}
    >
      {p.exChip.kind === 'locked' ? (
        <Icon d={[...ROW_ICONS.lock]} size={12} color={th.text3} width={2.3} />
      ) : p.exChip.kind === 'pending' ? (
        <Icon d={[...ROW_ICONS.examples]} size={12} color={th.purple} width={2.3} />
      ) : p.exChip.n > 0 ? (
        <Icon d={[...ROW_ICONS.examples]} size={12} color="#fff" width={2.3} />
      ) : null}
      <Text
        style={{
          fontSize: 11.5,
          fontWeight: '700',
          color:
            p.exChip.kind === 'locked'
              ? th.text3
              : p.exChip.kind === 'pending'
                ? th.purple
                : p.exChip.n > 0
                  ? '#fff'
                  : th.text2,
        }}
      >
        {p.exChip.kind === 'locked'
          ? t('fc.befc_esempi')
          : p.exChip.kind === 'pending'
            ? t('fc.ibfai_esempio_in_attesa')
            : p.exChip.n > 0
              ? t('fc.exm_conteggio', { n: p.exChip.n })
              : t('fc.exm_aggiungi')}
      </Text>
    </Pressable>
  ) : null;

  const strip = (
    <View
      testID={`${id}-strip`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingTop: p.compact ? 10 : 12,
        paddingBottom: p.compact ? 10 : 8,
        paddingHorizontal: 12,
      }}
    >
      {arrow(-1)}
      {arrow(1)}
      {p.compact ? (
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text
            testID={`${id}-cq`}
            numberOfLines={1}
            style={{ color: th.text, fontSize: 13.5, fontWeight: '600' }}
          >
            {p.preview.q}
          </Text>
          <Text numberOfLines={1} style={{ color: th.text2, fontSize: 12.5 }}>
            {p.preview.a}
          </Text>
        </View>
      ) : (
        <>
          {p.kid
            ? pill(t('vocab.figlio'), th.orange, '#fff', undefined, `${id}-badge`)
            : pill(t('fc.ibf_concetto'), th.surface2, th.text2, th.blue, `${id}-badge`)}
          {p.status === 'new'
            ? pill(t('vocab.mi_nuova'), th.green, '#fff', undefined, `${id}-new`)
            : p.status === 'edited'
              ? pill(t('fc.befc_modificata'), th.orangeSoft, th.orange, undefined, `${id}-edited`)
              : null}
          <View style={{ flex: 1 }} />
          {chip}
        </>
      )}
    </View>
  );

  /** Linking and detaching without finding the swipe: the same dashed pills as «Add child». */
  const footPill = (key: string, label: string, icon: readonly string[], onPress: () => void) => (
    <Pressable
      testID={`${id}-${key}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 6,
        paddingLeft: 10,
        paddingRight: 12,
        borderRadius: 99,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: pressed ? th.blue : th.hairline2,
        backgroundColor: pressed ? th.blueSoft : 'transparent',
      })}
    >
      <Icon d={[...icon]} size={15} color={th.text2} />
      <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  const foot = p.compact ? null : (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: 12,
        paddingBottom: 12,
      }}
    >
      <Pressable
        testID={`${id}-addkid`}
        accessibilityRole="button"
        onPress={p.onAddKid}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 6,
          paddingLeft: 10,
          paddingRight: 12,
          borderRadius: 99,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: pressed ? th.blue : th.hairline2,
          backgroundColor: pressed ? th.blueSoft : 'transparent',
        })}
      >
        <Icon d={p.kid ? ROW_ICONS.plus : [...ROW_ICONS.kid]} size={15} color={th.text2} />
        <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>
          {p.kid ? t('fc.ifc_aggiungi_fratello') : t('fc.ifc_aggiungi_figlio')}
        </Text>
      </Pressable>
      {p.canJoin && p.picking === 'none'
        ? footPill('link', t('fc.ibf_rendi_figlio'), ROW_ICONS.link, p.onJoin)
        : null}
      {p.canUnjoin && p.picking === 'none'
        ? footPill('detach', t('fc.ibf_sgancia'), ROW_ICONS.unlink, p.onUnjoin)
        : null}
      {p.ai ? (
        <Pressable
          testID={`${id}-ai`}
          accessibilityRole="button"
          onPress={p.ai.onPress}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 6,
            paddingLeft: 10,
            paddingRight: 12,
            borderRadius: 99,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: pressed ? th.purple : th.hairline2,
            backgroundColor: pressed ? th.purpleSoft : 'transparent',
          })}
        >
          <Icon d={[...ROW_ICONS.magic]} size={15} color={th.purple} />
          <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>{p.ai.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={{ marginLeft: indent }}>
      <SwipeActionsRow
        testID={id}
        actions={actions}
        radius={th.radiusCard}
        contentStyle={{
          backgroundColor: th.surface,
          borderRadius: th.radiusCard,
          borderWidth: p.picking === 'moving' ? 2 : 0.5,
          borderColor: p.picking === 'moving' ? th.orange : th.hairline,
        }}
        strip={strip}
      >
        {p.compact ? null : (
          <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}>{p.children}</View>
        )}
        {foot}
      </SwipeActionsRow>
      {p.picking === 'target' ? (
        <Pressable
          testID={`${id}-pick`}
          accessibilityRole="button"
          accessibilityLabel={t('fc.ibfc_tocca_padre')}
          onPress={p.onPick}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            borderRadius: th.radiusCard,
            borderWidth: 2,
            borderColor: th.blue,
            backgroundColor: 'rgba(0,122,255,0.06)',
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * A media pill of a row (.media-chip): the round thumbnail (the picture, or the icon) and its name; tap to choose.
 * With a picture a tap opens it full screen (as the website's chip), and a small ✕ takes it away.
 */
export function MediaChip(p: {
  testID: string;
  label: string;
  uri?: string;
  icon: readonly string[] | string;
  onPress: () => void;
  onClear?: () => void;
  clearLabel?: string;
}) {
  const th = useTheme();
  const [zoom, setZoom] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {p.uri ? (
        <ImageZoom
          testID={`${p.testID}-full`}
          uri={p.uri}
          visible={zoom}
          onClose={() => setZoom(false)}
        />
      ) : null}
      <Pressable
        testID={p.testID}
        accessibilityRole="button"
        accessibilityLabel={p.label}
        onPress={p.uri ? () => setZoom(true) : p.onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          paddingVertical: 6,
          paddingLeft: 6,
          paddingRight: p.label ? 12 : 6,
          borderRadius: 99,
          backgroundColor: th.surface,
          borderWidth: 0.5,
          borderColor: th.hairline2,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: th.surface2,
          }}
        >
          {p.uri ? (
            <Image
              testID={`${p.testID}-thumb`}
              source={{ uri: p.uri }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              style={{ width: 26, height: 26 }}
            />
          ) : (
            <Icon
              d={typeof p.icon === 'string' ? p.icon : [...p.icon]}
              size={13}
              color={th.text3}
            />
          )}
        </View>
        {p.label ? (
          <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '700' }}>{p.label}</Text>
        ) : null}
      </Pressable>
      {p.uri && p.onClear ? (
        <Pressable
          testID={`${p.testID}-del`}
          accessibilityRole="button"
          accessibilityLabel={p.clearLabel}
          onPress={p.onClear}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Icon d="M18 6L6 18M6 6l12 12" size={14} color={th.text3} width={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}
