/**
 * Select mode of a category, as on the website (fc_view.php / fc_view.css, body.select-mode): the bar with the choices
 * on the left and the actions on the right, the line that explains Merge and Split, the cards collapsed to one row
 * each (.is-compact), and the list where a row held down is dragged to its new place.
 */
import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type HostInstance } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, SlideInLeft } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { Theme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';
import { DragItem } from '@/features/projects/DragItem';
import { GRAB_MS } from '@/features/projects/dragLogic';
import { useRowDrag, type DragRow } from '@/features/projects/useRowDrag';

import { DashedBar, Glyph, type CatTones, type GlyphName } from './deckUi';
import { Marked } from './searchMark';

/** '' = choosing cards; 'join' / 'unjoin' = the two work modes that change the rules of the list. */
export type SelectMode = '' | 'join' | 'unjoin';
export type SelectAction = 'join' | 'unjoin' | 'move' | 'delete';

const PURPLE = '#AF52DE';

/** What a row gives its card so that holding it down picks it up (nothing when it cannot be moved). */
export interface Grab {
  delayLongPress?: number;
  onLongPress?: () => void;
  onPressOut?: () => void;
}

/* ---------------- the bar ---------------- */

export function SelectBar(p: {
  th: Theme;
  tone: CatTones;
  count: number;
  mode: SelectMode;
  /** the next tap chooses the parent: only the ✕ is left */
  picking: boolean;
  compact: boolean;
  allPicked: boolean;
  onCancel: () => void;
  onAll: () => void;
  onCompact: () => void;
  onAction: (a: SelectAction) => void;
}) {
  const { th, tone } = p;
  const { t } = useTranslation();
  const sep = (key: string) => (
    <View
      key={key}
      testID={`fcd-sep-${key}`}
      style={{
        width: 1.5,
        height: 20,
        borderRadius: 2,
        marginHorizontal: 3,
        backgroundColor: th.hairline2,
        opacity: 0.7,
      }}
    />
  );
  const action = (a: SelectAction, label: string, glyph: GlyphName) => {
    // inside Merge or Split its own button waits, dimmed, until there is something to merge or split
    const own = p.mode === a;
    const off = own && p.count === 0;
    const ready = own && p.count > 0;
    const danger = a === 'delete';
    const ink = ready ? '#fff' : danger ? th.red : th.blue;
    return (
      <Pressable
        key={a}
        testID={`fcd-bulk-${a}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => p.onAction(a)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 99,
          opacity: off ? 0.42 : 1,
          backgroundColor: ready ? tone.color : danger ? rgba(th.red, 0.14) : th.blueSoft,
          boxShadow: ready ? `0 4px 12px -4px ${tone.line}` : undefined,
          transform: [{ scale: pressed ? 0.93 : 1 }],
        })}
      >
        <Glyph name={glyph} size={13} color={ink} stroke={2.3} />
        <Text style={{ color: ink, fontSize: 12.5, fontWeight: '800' }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View
      testID="fcd-select-bar"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}
    >
      <Pressable
        testID="fcd-select-cancel"
        accessibilityRole="button"
        accessibilityLabel={t('fc.vis_annulla_sel')}
        hitSlop={4}
        onPress={p.onCancel}
        style={({ pressed }) => ({
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: th.surface2,
          transform: [{ scale: pressed ? 0.85 : 1 }],
        })}
      >
        <Glyph name="close" size={15} color={th.text2} stroke={2.6} />
      </Pressable>
      {p.picking ? null : (
        <>
          <Pressable
            testID="fcd-select-all"
            accessibilityRole="button"
            onPress={p.onAll}
            style={({ pressed }) => ({
              paddingVertical: 8,
              paddingHorizontal: 13,
              borderRadius: 99,
              backgroundColor: th.surface2,
              transform: [{ scale: pressed ? 0.93 : 1 }],
            })}
          >
            <Text style={{ color: th.text, fontSize: 12.5, fontWeight: '800' }}>
              {t(p.allPicked ? 'vocab.vi_nessuna' : 'vocab.vi_tutte')}
            </Text>
          </Pressable>
          <Pressable
            testID="fcd-compact"
            accessibilityRole="switch"
            accessibilityLabel={t('fc.vis_compatta')}
            accessibilityState={{ checked: p.compact }}
            onPress={p.onCompact}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: p.compact ? tone.color : th.surface2,
              boxShadow: p.compact ? `0 4px 12px -4px ${tone.line}` : undefined,
              transform: [{ scale: pressed ? 0.9 : 1 }],
            })}
          >
            <Glyph name="lines" size={16} color={p.compact ? '#fff' : th.text2} stroke={2.2} />
          </Pressable>
        </>
      )}
      <View
        style={{
          paddingVertical: 7,
          paddingHorizontal: 12,
          borderRadius: 99,
          backgroundColor: tone.color,
          boxShadow: `0 4px 12px -4px ${tone.line}`,
        }}
      >
        <Text
          testID="fcd-picked"
          style={{
            color: '#fff',
            fontSize: 12.5,
            fontWeight: '800',
            fontVariant: ['tabular-nums'],
          }}
        >
          {p.count}
        </Text>
      </View>
      {p.picking ? null : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 6, alignItems: 'center' }}
          style={{ flex: 1 }}
        >
          {sep('actions')}
          {p.mode === 'unjoin' ? null : action('join', t('vocab.vi_unisci'), 'merge')}
          {p.mode === 'join' ? null : action('unjoin', t('vocab.vi_separa'), 'split')}
          {/* Move and Delete work on what is chosen: with nothing chosen, or inside a mode, they are not there */}
          {p.count > 0 && p.mode === '' ? (
            <>
              {sep('picked')}
              {action('move', t('vocab.cat_sposta_attr'), 'move')}
              {action('delete', t('comune.elimina'), 'trash')}
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

/** The line that says what is going on in Merge and Split. */
export function ModeBanner({ tone, text }: { tone: CatTones; text: string }) {
  return (
    <Animated.View
      entering={FadeInDown.duration(260)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: tone.color,
        boxShadow: `0 8px 20px -8px ${tone.line}`,
      }}
    >
      <Glyph name="chev" size={16} color="#fff" stroke={2.5} />
      <Text testID="fcd-mode" style={{ flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' }}>
        {text}
      </Text>
    </Animated.View>
  );
}

/* ---------------- a card in select mode ---------------- */

/** The circle to tick (.select-circle): it answers in a much larger area than it draws. */
export function SelectCircle(p: {
  th: Theme;
  uuid: string;
  color: string;
  on: boolean;
  onPress: () => void;
  /** alone on the left of a row: its area can take the whole height */
  row?: boolean;
}) {
  return (
    <Pressable
      testID={`fcd-pick-${p.uuid}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: p.on }}
      hitSlop={
        p.row
          ? { top: 22, bottom: 22, left: 16, right: 12 }
          : { top: 14, bottom: 14, left: 14, right: 10 }
      }
      onPress={p.onPress}
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: p.on ? p.color : p.th.hairline2,
        backgroundColor: p.on ? p.color : p.th.surface,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: p.on ? 1.06 : 1 }],
      }}
    >
      {p.on ? <Glyph name="check" size={14} color="#fff" stroke={3} /> : null}
    </Pressable>
  );
}

/** Up and down: one place at a time (.fc-compact-tools). */
export function MoveArrows(p: { th: Theme; uuid: string; onMove: (by: -1 | 1) => void }) {
  const { t } = useTranslation();
  const btn = (by: -1 | 1, name: 'up' | 'down', label: string) => (
    <Pressable
      testID={`fcd-${name}-${p.uuid}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 9, bottom: 9, left: by < 0 ? 8 : 1, right: by > 0 ? 8 : 1 }}
      onPress={() => p.onMove(by)}
      style={({ pressed }) => ({
        width: 26,
        height: 26,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? p.th.surface2 : 'transparent',
        transform: [{ scale: pressed ? 0.85 : 1 }],
      })}
    >
      <Glyph name={name} size={15} color={p.th.text3} stroke={2.4} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 2, alignItems: 'center' }}>
      {btn(-1, 'up', t('fc.vis_su'))}
      {btn(1, 'down', t('fc.vis_giu'))}
    </View>
  );
}

/** «3 sub-cards», only while merging: a look inside a parent before choosing it (.fc-kids-toggle). */
export function KidsToggle(p: {
  th: Theme;
  uuid: string;
  color: string;
  n: number;
  open: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={`fcd-kids-${p.uuid}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: p.open }}
      hitSlop={6}
      onPress={p.onPress}
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 6,
        paddingVertical: 5,
        paddingHorizontal: 10,
        borderRadius: 99,
        backgroundColor: p.th.surface2,
      }}
    >
      <View style={{ transform: [{ rotate: p.open ? '-90deg' : '90deg' }] }}>
        <Glyph name="chev" size={13} color={p.color} stroke={2.6} />
      </View>
      <Text style={{ color: p.color, fontSize: 11.5, fontWeight: '800' }}>
        {t('fc.vis_n_sottocarte', { n: p.n })}
      </Text>
    </Pressable>
  );
}

/** A card on one row: the question, the answer under it, the circle on the left and the arrows on the right. */
export function CompactCard(p: {
  th: Theme;
  tone: CatTones;
  uuid: string;
  color: string;
  question: string;
  answer: string;
  child: boolean;
  /** a title: only its text, with the bar of a chapter */
  title: boolean;
  learnt: boolean;
  picked: boolean;
  /** the circle (null: this card cannot be ticked now) */
  onPick: (() => void) | null;
  onOpen: () => void;
  /** the arrows (null: the order cannot be changed here) */
  onMove: ((by: -1 | 1) => void) | null;
  /** choosing the parent of a merge: a tap anywhere is the choice */
  onChoose: (() => void) | null;
  kids?: ReactNode;
  grab: Grab;
}) {
  const { th, tone, color } = p;
  const target = !!p.onChoose;
  return (
    <Pressable
      testID={`fcd-card-${p.uuid}`}
      accessibilityRole="button"
      onPress={p.onChoose ?? p.onOpen}
      {...p.grab}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 54,
        paddingVertical: 9,
        paddingRight: 12,
        paddingLeft: p.child ? 15 : 12,
        borderRadius: th.radiusCard,
        borderWidth: p.picked || target ? 0 : 0.5,
        borderColor: th.hairline,
        borderLeftWidth: p.child ? 0 : 4,
        borderLeftColor: color,
        opacity: target && p.picked ? 0.45 : 1,
        backgroundColor: p.picked
          ? tone.soft
          : p.learnt
            ? rgba(th.green, th.scheme === 'dark' ? 0.14 : 0.1)
            : pressed
              ? th.surface2
              : p.title
                ? rgba(color, 0.06)
                : th.surface,
        boxShadow:
          target && !p.picked
            ? `inset 0 0 0 1.5px ${rgba(PURPLE, 0.45)}`
            : p.picked && !target
              ? `inset 0 0 0 2px ${color}`
              : undefined,
      })}
    >
      {p.child ? <DashedBar color={color} width={3} inset={8} opacity={0.75} /> : null}
      {p.onPick ? (
        <SelectCircle row th={th} uuid={p.uuid} color={color} on={p.picked} onPress={p.onPick} />
      ) : null}
      <View
        style={[
          { flex: 1, minWidth: 0, gap: 1 },
          p.title && { paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: color },
        ]}
      >
        <Text
          testID={`fcd-row-q-${p.uuid}`}
          numberOfLines={1}
          style={{
            color: th.text,
            fontSize: 13.5,
            lineHeight: 18.5,
            fontWeight: p.title ? '800' : '600',
          }}
        >
          <Marked text={p.question || '—'} />
        </Text>
        {p.title || !p.answer ? null : (
          <Text
            testID={`fcd-row-a-${p.uuid}`}
            numberOfLines={1}
            style={{ color: th.text2, fontSize: 12.5, lineHeight: 17, fontWeight: '500' }}
          >
            <Marked text={p.answer} />
          </Text>
        )}
        {p.kids}
      </View>
      {p.onMove ? <MoveArrows th={th} uuid={p.uuid} onMove={p.onMove} /> : null}
    </Pressable>
  );
}

/* ---------------- the list ---------------- */

/**
 * The rows, parents and their sub-cards one under the other: a row held down follows the finger among its brothers
 * (a parent with its sub-cards), the others make room, and the page scrolls at the edges.
 */
export function SelectList(p: {
  rows: readonly DragRow[];
  /** dragging is allowed (choosing cards, collapsed, in the order of the category) */
  canDrag: boolean;
  color: string;
  /** just merged or split: they come in from the left and keep a ring */
  fresh: ReadonlySet<string>;
  onDrop: (uuid: string, index: number) => void;
  attachRow: (uuid: string, view: HostInstance | null) => void;
  renderRow: (uuid: string, grab: Grab) => ReactNode;
}) {
  const drag = useRowDrag({
    rows: [...p.rows],
    parentOf: new Map(p.rows.map((r) => [r.id, r.parent])),
    canReorder: p.canDrag,
    nest: false,
    onDrop: (id, plan) => {
      if (plan.kind === 'slot') p.onDrop(id, plan.index);
    },
  });
  return (
    <View
      testID="fcd-select-list"
      ref={(v) => drag.attach(v)}
      collapsable={false}
      style={{ gap: 8 }}
      {...(p.canDrag ? drag.panHandlers : {})}
    >
      {p.rows.map((r) => {
        const isNew = p.fresh.has(r.id);
        const card = p.renderRow(
          r.id,
          p.canDrag
            ? {
                delayLongPress: GRAB_MS,
                onLongPress: () => drag.grab(r.id),
                onPressOut: drag.release,
              }
            : {},
        );
        return (
          <DragItem key={r.id} id={r.id} drag={drag}>
            <View
              ref={(v) => p.attachRow(r.id, v)}
              collapsable={false}
              style={r.parent ? { marginLeft: 20, paddingLeft: 14 } : undefined}
            >
              {r.parent ? <DashedBar color={p.color} width={2} inset={-4} opacity={0.45} /> : null}
              {isNew ? (
                <Animated.View
                  testID={`fcd-fresh-${r.id}`}
                  entering={SlideInLeft.duration(420)}
                  style={{
                    borderRadius: 20,
                    boxShadow: `0 0 0 1.5px ${rgba(p.color, 0.45)}`,
                  }}
                >
                  {card}
                </Animated.View>
              ) : (
                card
              )}
            </View>
          </DragItem>
        );
      })}
    </View>
  );
}

/* ---------------- a short message at the bottom (#toast-host) ---------------- */

export function DeckToast(p: {
  th: Theme;
  text: string | null;
  bottom: number;
  onDone: () => void;
}) {
  const { text, onDone } = p;
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(onDone, 2600);
    return () => clearTimeout(id);
  }, [text, onDone]);
  if (!text) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: p.bottom, alignItems: 'center' }}
    >
      <Animated.View
        key={text}
        entering={FadeInDown.duration(240)}
        exiting={FadeOutDown.duration(200)}
        style={{
          maxWidth: '88%',
          paddingVertical: 12,
          paddingHorizontal: 18,
          borderRadius: 24,
          backgroundColor: p.th.text,
          boxShadow: '0 12px 30px rgba(0,0,0,.3)',
        }}
      >
        <Text
          testID="fcd-toast"
          accessibilityRole="alert"
          style={{ color: p.th.bg, fontSize: 13.5, fontWeight: '700', textAlign: 'center' }}
        >
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}
