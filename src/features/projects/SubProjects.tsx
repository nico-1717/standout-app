import { useRouter } from 'expo-router';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/core/theme/ThemeProvider';
import { useFloatingDock } from '@/ui/floatingDock';
import { clock, elapsedSeconds, remainingSeconds, type Session } from '@/features/pomodoro/logic';
import { useTicker } from '@/features/pomodoro/useTicker';
import { localToday } from '@/features/tasks/groups';
import { ActionSwipe } from '@/ui/ActionSwipe';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { AddInput } from './AddInput';
import { BulkDialogs, type BulkAction } from './BulkDialogs';
import { DragItem } from './DragItem';
import { GRAB_MS, type DropPlan } from './dragLogic';
import { mix, tint } from './look';
import { subtreeIds, type Project, type TreeRow } from './logic';
import type { SubView } from './options';
import { PjIcon, StatusRing } from './PjIcons';
import { dateLabel, durationShort, shortDate } from './pjFormat';
import { PjGlyph, usePj, type Pj } from './PjLook';
import type { ProjectsRepo } from './repo';
import { RowDialogs, type RowAction } from './RowDialogs';
import { lockedIds, toggleAll, toggleSelection } from './selection';
import { SubSelectBar } from './SubSelectBar';
import { projectSwipeActions } from './swipeActions';
import { branchEnds, threadOf, type ThreadLine } from './thread';
import { useRowDrag } from './useRowDrag';

/** how much a branch goes in */
const STEP = 30;

/** A project just completed fades slowly: a few seconds to think again before it goes. */
const FADE_MS = 3600;
function FadeAway({ children }: { children: ReactNode }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.set(withTiming(0.25, { duration: FADE_MS }));
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * The sub-projects of a project, as on the website: a thread in the colour of the father joins the children, a thin line only
 * between the main branches; the grid; choosing many together; «Drag to reorder», with three lines on every row.
 */
export function SubProjects(p: {
  repo: ProjectsRepo;
  all: Project[];
  /** the project that is open: its children are the rows */
  parent: Project;
  /** the rows, in order and without the closed branches (depth 0 = its children) */
  rows: TreeRow[];
  collapsed: ReadonlySet<string>;
  onToggleBranch: (uuid: string) => void;
  /** opens or closes every branch together */
  onFoldAll?: (ids: string[], collapse: boolean) => void;
  /** the projects just completed that are about to hide */
  fading?: ReadonlySet<string>;
  swatches: string[];
  onOpen: (project: Project) => void;
  onStart: (project: Project) => void;
  onCycle: (uuid: string) => void;
  /** makes a sub-project (inside `parent`, if given) */
  onAdd: (name: string, parent?: string) => boolean;
  changed: () => void;
  /** the time of every project, with its sub-projects */
  totals?: ReadonlyMap<string, number>;
  view?: SubView;
  onView?: (view: SubView) => void;
  /** the settings of the page: what is seen and in which order */
  onOptions?: () => void;
  showTags: boolean;
  /** the order is «manual»: only then a row can change place among its brothers */
  canReorder?: boolean;
  /** the names of the linked decks */
  decks?: ReadonlyMap<string, string>;
  /** the Pomodoro that is running, and the projects above it */
  running?: { session: Session; above: ReadonlySet<string> } | null;
  /** «Drag to reorder» from the menu: three lines on every row, until «Done» */
  ordering?: boolean;
  onOrderDone?: () => void;
  /** opens the whole «New project» page */
  onNewPage?: (parent: string, name: string) => void;
}) {
  const th = useTheme();
  const c = usePj();
  const { t } = useTranslation();
  const today = localToday();
  const kids = p.all.filter((x) => x.parent_uuid === p.parent.uuid);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [action, setAction] = useState<BulkAction>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  // lo scorrimento della riga: quale è aperta, a chi si sta aggiungendo, e cosa si sposta/elimina
  const [swiped, setSwiped] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [rowAction, setRowAction] = useState<RowAction>(null);
  const ordering = !!p.ordering && !selecting;
  const grid = (p.view ?? 'list') === 'grid' && !selecting && !ordering;
  const router = useRouter();
  // «Add to …»: after the last row of every open branch
  const addAfter = new Map<string, TreeRow[]>();
  {
    const open: TreeRow[] = [];
    const close = (below: number, after: TreeRow | undefined) => {
      while (open.length && (open[open.length - 1] as TreeRow).depth >= below) {
        const parentRow = open.pop() as TreeRow;
        if (after)
          addAfter.set(after.project.uuid, [
            ...(addAfter.get(after.project.uuid) ?? []),
            parentRow,
          ]);
      }
    };
    p.rows.forEach((r, i) => {
      close(r.depth, p.rows[i - 1]);
      if (r.hasChildren && !p.collapsed.has(r.project.uuid)) open.push(r);
    });
    close(0, p.rows[p.rows.length - 1]);
  }
  const addSub = useMemo(
    () => new Set(addingTo ? subtreeIds(p.all, addingTo) : []),
    [p.all, addingTo],
  );

  // a long press on a row and it can be dragged: among its brothers it changes place, on a project it goes inside
  const parentOf = useMemo(() => new Map(p.all.map((x) => [x.uuid, x.parent_uuid])), [p.all]);
  const [notice, setNotice] = useState<{ text: string; undo: () => void } | null>(null);
  const dropped = (id: string, plan: DropPlan) => {
    const me = p.all.find((x) => x.uuid === id);
    if (!me) return;
    if (plan.kind === 'nest') {
      const was = me.parent_uuid;
      if (!p.repo.move(id, plan.id)) return;
      const dest = plan.name ?? p.all.find((x) => x.uuid === plan.id)?.name ?? '';
      const text =
        plan.id === p.parent.uuid
          ? t('progetti.spostato_primo_livello', { nome: me.name })
          : t('progetti.spostato_dentro', { nome: me.name, dove: dest });
      const note = {
        text,
        undo: () => {
          p.repo.move(id, was);
          setNotice(null);
          p.changed();
        },
      };
      setNotice(note);
      setTimeout(() => setNotice((cur) => (cur === note ? null : cur)), 6000);
      p.changed();
      return;
    }
    if (plan.kind === 'slot') {
      const all = p.rows.filter((r) => r.project.parent_uuid === me.parent_uuid);
      const sibs = all.filter((r) => r.project.uuid !== id).map((r) => r.project.uuid);
      if (plan.index === all.findIndex((r) => r.project.uuid === id)) return;
      p.repo.reorder(id, sibs[plan.index - 1] ?? null, sibs[plan.index] ?? null);
      p.changed();
    }
  };
  const drag = useRowDrag({
    rows: p.rows.map((r) => ({ id: r.project.uuid, parent: r.project.parent_uuid })),
    parentOf,
    canReorder: p.canReorder ?? true,
    onDrop: dropped,
  });
  const nestName =
    drag.ui.plan.kind === 'nest'
      ? (drag.ui.plan.name ??
        p.all.find((x) => x.uuid === (drag.ui.plan as { id: string }).id)?.name ??
        '')
      : null;
  const caption =
    drag.ui.plan.kind !== 'nest'
      ? null
      : drag.ui.plan.id === p.parent.uuid
        ? t('progetti.drop_primo_livello')
        : t('progetti.drop_dentro', { nome: nestName ?? '' });

  const stop = () => {
    setSelecting(false);
    setPicked([]);
    setAction(null);
    setHint(null);
  };
  // the rows ticked because their father is: they look chosen but cannot be touched
  const locked = lockedIds(p.all, picked);
  const toggle = (uuid: string) => {
    const next = toggleSelection(p.all, picked, uuid);
    if (!next) {
      haptic.tap();
      return;
    }
    haptic.select();
    setHint(null);
    setPicked(next);
  };
  const done = () => {
    stop();
    p.changed();
  };
  const bulk = (which: Exclude<BulkAction, null>) => {
    if (!picked.length) {
      setHint(t('progetti.seleziona_almeno_un_sotto'));
      return;
    }
    setAction(which);
  };
  const submit = () => {
    // the field stays: another one can be written
    if (p.onAdd(draft, addingTo ?? undefined)) setDraft('');
  };
  const addInside = (id: string) => {
    if (p.collapsed.has(id)) p.onToggleBranch(id);
    setAdding(false);
    setDraft('');
    setAddingTo(id);
  };

  // the branches with children, at any depth: the arrows open or close them together
  const branchIds = subtreeIds(p.all, p.parent.uuid).filter(
    (id) => id !== p.parent.uuid && p.all.some((x) => x.parent_uuid === id),
  );
  const anyOpen = branchIds.some((id) => !p.collapsed.has(id));

  // the bar of what is chosen stays still at the bottom of the screen
  useFloatingDock(
    selecting ? (
      <SubSelectBar
        count={picked.length}
        hint={hint}
        onClose={stop}
        onAll={() => {
          setHint(null);
          setPicked(
            toggleAll(
              picked,
              kids.map((k) => k.uuid),
            ),
          );
        }}
        onAction={bulk}
      />
    ) : null,
  );

  const depths = p.rows.map((r) => r.depth);
  const quiet = selecting || ordering;
  const thread = threadOf(depths, !quiet);
  const ends = branchEnds(depths);
  // «Add inside»: the field is after the last row of the branch, one step in
  const addAt = addingTo
    ? p.rows.reduce((last, r, i) => (addSub.has(r.project.uuid) ? i : last), -1)
    : -1;
  const addDepth = (p.rows.find((x) => x.project.uuid === addingTo)?.depth ?? 0) + 1;
  const field = (parent: Project, inset?: number) => (
    <AddInput
      draft={draft}
      onDraft={setDraft}
      onSubmit={submit}
      onCancel={() => {
        setAdding(false);
        setAddingTo(null);
        setDraft('');
      }}
      onOpen={
        p.onNewPage
          ? () => {
              // the field goes away first: leaving it would save the name written, and the page has it now
              setAdding(false);
              setAddingTo(null);
              setDraft('');
              p.onNewPage?.(parent.uuid, draft.trim());
            }
          : undefined
      }
      accent={parent.color}
      inset={inset}
    />
  );
  const line = (color: string) => mix(color, c.dark ? '#000000' : '#ffffff', 0.5);

  return (
    <View>
      <View ref={(v) => drag.attachZone(p.parent.uuid, p.parent.name)(v)} collapsable={false}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 44,
            marginTop: 8,
            paddingLeft: 22,
            paddingRight: 16,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ flex: 1, color: c.t3, fontSize: 13, fontWeight: '600' }}
          >
            {t(ordering ? 'prima.trascina_ora' : 'progetti.sotto_progetti')}
          </Text>
          {ordering ? (
            <Pressable
              testID="sub-order-done"
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                haptic.tap();
                p.onOrderDone?.();
              }}
              style={{
                minHeight: 36,
                justifyContent: 'center',
                paddingHorizontal: 14,
                borderRadius: 18,
                backgroundColor: c.blue,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>
                {t('prima.fine')}
              </Text>
            </Pressable>
          ) : (
            <>
              {p.onOptions && !selecting ? (
                <Pressable
                  testID="sub-options"
                  accessibilityRole="button"
                  accessibilityLabel={t('progetti.impostazioni')}
                  onPress={() => {
                    haptic.tap();
                    p.onOptions?.();
                  }}
                  hitSlop={4}
                  style={tool}
                >
                  <PjIcon name="sliders" color={c.t3} size={18} width={1.9} />
                </Pressable>
              ) : null}
              {kids.length >= 2 ? (
                <Pressable
                  testID="sub-select-toggle"
                  accessibilityRole="button"
                  accessibilityLabel={
                    selecting ? t('comune.annulla') : t('progetti.seleziona_sotto_progetti')
                  }
                  accessibilityState={{ selected: selecting }}
                  onPress={() => {
                    haptic.tap();
                    if (selecting) stop();
                    else setSelecting(true);
                  }}
                  hitSlop={4}
                  style={[tool, selecting ? { backgroundColor: c.blue } : null]}
                >
                  <PjIcon name="select" color={selecting ? '#fff' : c.t3} size={18} width={2} />
                </Pressable>
              ) : null}
              {p.onFoldAll && !grid && !selecting && kids.length && branchIds.length ? (
                <Pressable
                  testID="sub-fold-all"
                  accessibilityRole="button"
                  accessibilityLabel={
                    anyOpen ? t('progetti.chiudi_tutto') : t('progetti.apri_tutto')
                  }
                  onPress={() => p.onFoldAll?.(branchIds, anyOpen)}
                  hitSlop={4}
                  style={tool}
                >
                  <PjIcon name={anyOpen ? 'fold' : 'unfold'} color={c.t3} size={18} width={2} />
                </Pressable>
              ) : null}
              {p.onView && kids.length && !selecting ? (
                <View
                  style={{
                    flexDirection: 'row',
                    marginLeft: 7,
                    padding: 3,
                    borderRadius: 18,
                    backgroundColor: c.dark ? '#1E1E22' : c.btn,
                  }}
                >
                  {(['list', 'grid'] as const).map((v) => {
                    const on = (p.view ?? 'list') === v;
                    return (
                      <Pressable
                        key={v}
                        testID={`sub-view-${v}`}
                        accessibilityRole="button"
                        accessibilityLabel={t(v === 'list' ? 'prima.elenco' : 'prima.griglia')}
                        accessibilityState={{ selected: on }}
                        hitSlop={{ top: 7, bottom: 7 }}
                        onPress={() => {
                          if (on) return;
                          haptic.tap();
                          p.onView?.(v);
                        }}
                        style={{
                          width: 40,
                          height: 30,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 15,
                          backgroundColor: on ? '#fff' : 'transparent',
                          boxShadow: on ? '0 1px 3px rgba(0,0,0,.16)' : undefined,
                        }}
                      >
                        <PjIcon name={v} color={on ? '#000' : c.t} size={17} width={2} />
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>

      {grid ? (
        <View
          testID="sub-grid"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, paddingHorizontal: 16 }}
        >
          {kids.map((k) => (
            <GridCard
              key={k.uuid}
              kid={k}
              all={p.all}
              c={c}
              secs={p.totals?.get(k.uuid) ?? 0}
              deck={p.decks?.get(k.uuid)}
              showTags={p.showTags}
              onOpen={() => p.onOpen(k)}
            />
          ))}
        </View>
      ) : (
        <View
          testID="sub-rows"
          ref={(v) => drag.attach(v)}
          collapsable={false}
          {...drag.panHandlers}
          style={{ marginLeft: 16, marginRight: 6 }}
        >
          {p.rows.map((r, i) => {
            const k = r.project;
            const x = r.depth * STEP;
            const addLines = quiet ? [] : (addAfter.get(k.uuid) ?? []);
            const on = picked.includes(k.uuid);
            const isLocked = locked.has(k.uuid);
            const open = r.hasChildren && !p.collapsed.has(k.uuid);
            const doneRow = k.status === 'completed';
            const Fade = p.fading?.has(k.uuid) && doneRow ? FadeAway : Fragment;
            const secs = p.totals?.get(k.uuid) ?? 0;
            const deck = p.decks?.get(k.uuid);
            const meta = p.showTags
              ? [
                  dateLabel(k, t, today),
                  r.total ? t('progetti.n_di_m', { n: r.done, m: r.total }) : '',
                  deck ?? '',
                ].filter(Boolean)
              : [];
            const hasMeta = meta.length > 0 || (p.showTags && !!k.notes);
            const dragged = drag.ui.carried.has(k.uuid);
            const lineColor = (l: ThreadLine) => line(p.rows[l.father]!.project.color);
            const running = p.running?.session.project_uuid === k.uuid ? p.running.session : null;
            const words = (
              <>
                <Text
                  numberOfLines={2}
                  style={{
                    color: doneRow ? c.t3 : c.t,
                    opacity: doneRow ? 0.85 : 1,
                    fontSize: r.depth ? 15.5 : 16,
                    lineHeight: 21,
                    fontWeight: '500',
                  }}
                >
                  {k.is_favorite ? (
                    <Text style={{ color: c.star, fontSize: 12 }}>{'★ '}</Text>
                  ) : null}
                  {k.name}
                </Text>
                {hasMeta ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {meta.length ? (
                      <Text
                        numberOfLines={1}
                        style={{ flexShrink: 1, color: c.t3, fontSize: 12.5, lineHeight: 17 }}
                      >
                        {meta.join(' · ')}
                      </Text>
                    ) : null}
                    {k.notes ? <PjGlyph name="note" color={c.t3} size={12} width={2} /> : null}
                  </View>
                ) : null}
              </>
            );
            return (
              <Fragment key={k.uuid}>
                {r.depth === 0 && i ? <View style={{ height: 4 }} /> : null}
                <DragItem
                  id={k.uuid}
                  drag={drag}
                  background={c.pop}
                  caption={drag.ui.active === k.uuid ? caption : null}
                >
                  <Fade>
                    <ActionSwipe
                      id={k.uuid}
                      open={swiped === k.uuid}
                      background={dragged ? 'transparent' : c.bg}
                      disabled={quiet || drag.ui.active !== null}
                      onOpenChange={(v) => setSwiped(v ? k.uuid : null)}
                      actions={projectSwipeActions({
                        t,
                        red: th.red,
                        onAdd: () => addInside(k.uuid),
                        onMove: () => setRowAction({ kind: 'move', id: k.uuid }),
                        onDelete: () => setRowAction({ kind: 'delete', id: k.uuid }),
                      })}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          minHeight: hasMeta ? 55 : 47,
                          paddingLeft: 9 + x,
                          paddingRight: 10,
                          borderRadius: on ? 16 : 0,
                          backgroundColor: on ? mix(c.blue, c.bg, 0.14) : undefined,
                          opacity: isLocked ? 0.85 : 1,
                        }}
                      >
                        {r.hasChildren ? (
                          <Pressable
                            testID={`proj-toggle-${k.uuid}`}
                            accessibilityRole="button"
                            accessibilityLabel={t('progetti.apri_chiudi_sotto')}
                            accessibilityState={{ expanded: open }}
                            hitSlop={{ left: 8 }}
                            onPress={() => p.onToggleBranch(k.uuid)}
                            style={{ width: 32, height: 44, justifyContent: 'center' }}
                          >
                            <View
                              style={{
                                width: 17,
                                alignItems: 'center',
                                transform: [{ rotate: open ? '90deg' : '0deg' }],
                              }}
                            >
                              <PjGlyph name="right" color={c.t3} size={15} width={2.4} />
                            </View>
                          </Pressable>
                        ) : (
                          <View style={{ width: 32 }} />
                        )}
                        {selecting ? (
                          <Pressable
                            testID={`kid-${k.uuid}`}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on || isLocked, disabled: isLocked }}
                            onPress={() => toggle(k.uuid)}
                            style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                          >
                            <View
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 11,
                                borderWidth: 2,
                                borderColor: on ? c.blue : isLocked ? `${c.blue}73` : c.t3,
                                backgroundColor: on
                                  ? c.blue
                                  : isLocked
                                    ? `${c.blue}73`
                                    : 'transparent',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {on || isLocked ? (
                                <PjGlyph name="ok" color="#fff" size={13} width={3.4} />
                              ) : null}
                            </View>
                            <View style={{ flex: 1, marginLeft: 11, paddingVertical: 5 }}>
                              {words}
                            </View>
                          </Pressable>
                        ) : (
                          <>
                            <Pressable
                              testID={`proj-status-${k.uuid}`}
                              accessibilityRole="checkbox"
                              accessibilityLabel={t('progetti.cambia_stato')}
                              accessibilityState={{ checked: doneRow }}
                              hitSlop={{ top: 11, bottom: 11, left: 5, right: 5 }}
                              onPress={() => {
                                haptic.select();
                                p.onCycle(k.uuid);
                              }}
                            >
                              <StatusRing
                                status={k.status}
                                color={c.dark || doneRow ? k.color : mix(k.color, '#000000', 0.82)}
                                size={24}
                              />
                            </Pressable>
                            <Pressable
                              testID={`kid-${k.uuid}`}
                              accessibilityRole="button"
                              onPress={() => p.onOpen(k)}
                              delayLongPress={GRAB_MS}
                              onLongPress={() => drag.grab(k.uuid)}
                              onPressOut={drag.release}
                              style={{ flex: 1, marginLeft: 10, paddingVertical: 5 }}
                            >
                              {words}
                            </Pressable>
                            {ordering ? (
                              <View
                                testID={`sub-grip-${k.uuid}`}
                                accessibilityRole="adjustable"
                                accessibilityLabel={`${t('prima.trascina')}, ${k.name}`}
                                onTouchStart={() => drag.grab(k.uuid)}
                                onTouchEnd={drag.release}
                                onTouchCancel={drag.release}
                                style={{
                                  width: 44,
                                  height: 44,
                                  marginRight: -4,
                                  alignItems: 'flex-end',
                                  justifyContent: 'center',
                                  gap: 4,
                                }}
                              >
                                {[0, 1, 2].map((n) => (
                                  <View
                                    key={n}
                                    style={{
                                      width: 19,
                                      height: 2,
                                      borderRadius: 1,
                                      backgroundColor: c.t3,
                                    }}
                                  />
                                ))}
                              </View>
                            ) : running ? (
                              <RunningPill
                                session={running}
                                color={k.color}
                                c={c}
                                testID={`proj-start-${k.uuid}`}
                                onPress={() => p.onStart(k)}
                              />
                            ) : (
                              <Pressable
                                testID={`proj-start-${k.uuid}`}
                                accessibilityRole="button"
                                accessibilityLabel={t('progetti.concentrati')}
                                hitSlop={{ top: 8, bottom: 8, left: 12, right: 10 }}
                                onPress={() => p.onStart(k)}
                                style={{ minWidth: 38, alignItems: 'center' }}
                              >
                                <PjIcon
                                  name="timer"
                                  color={p.running?.above.has(k.uuid) ? k.color : c.t3}
                                  size={17}
                                />
                                {secs ? (
                                  <Text
                                    testID={`proj-time-${k.uuid}`}
                                    maxFontSizeMultiplier={1.2}
                                    style={{
                                      color: c.t3,
                                      fontSize: 10.5,
                                      lineHeight: 13,
                                      fontWeight: '600',
                                      fontVariant: ['tabular-nums'],
                                    }}
                                  >
                                    {durationShort(secs)}
                                  </Text>
                                ) : null}
                              </Pressable>
                            )}
                          </>
                        )}
                      </View>
                    </ActionSwipe>
                  </Fade>
                  {dragged || swiped === k.uuid ? null : (
                    <>
                      <Thread
                        lines={thread[i]!}
                        depth={r.depth}
                        short={r.hasChildren}
                        colorOf={lineColor}
                      />
                      {open ? (
                        <View
                          pointerEvents="none"
                          style={{
                            position: 'absolute',
                            left: x + 17,
                            top: '50%',
                            bottom: 0,
                            width: 2,
                            marginTop: 12,
                            backgroundColor: line(k.color),
                          }}
                        />
                      ) : null}
                    </>
                  )}
                </DragItem>
                {i === addAt && addingTo ? (
                  <View>
                    <Thread
                      lines={fathersOf(p.rows, i, addDepth)}
                      depth={addDepth}
                      colorOf={lineColor}
                    />
                    {field(
                      p.rows.find((q) => q.project.uuid === addingTo)?.project ?? p.parent,
                      addDepth * STEP + 32,
                    )}
                  </View>
                ) : null}
                {addLines.map((ar) =>
                  ar.project.uuid === addingTo ? null : (
                    <Pressable
                      key={`add-${ar.project.uuid}`}
                      testID={`proj-add-in-${ar.project.uuid}`}
                      accessibilityRole="button"
                      onPress={() => addInside(ar.project.uuid)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        minHeight: 44,
                        paddingLeft: (ar.depth + 1) * STEP + 41,
                        paddingRight: 10,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Thread
                        lines={fathersOf(p.rows, p.rows.indexOf(ar), ar.depth + 1)}
                        depth={ar.depth + 1}
                        colorOf={lineColor}
                      />
                      <View style={{ width: 22, marginRight: 11, alignItems: 'center' }}>
                        <PjGlyph name="plus" color={addInk(ar.project.color, c)} width={2.2} />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          color: addInk(ar.project.color, c),
                          fontSize: 14.5,
                          fontWeight: '500',
                        }}
                      >
                        {t('progetti.aggiungi_a', { nome: ar.project.name })}
                      </Text>
                    </Pressable>
                  ),
                )}
                {ends.has(i) ? (
                  <View
                    style={{
                      height: 5,
                      marginLeft: 74,
                      borderBottomWidth: 1,
                      borderBottomColor: c.row,
                    }}
                  />
                ) : null}
              </Fragment>
            );
          })}
        </View>
      )}

      {quiet ? null : (
        <View style={{ marginTop: 4, marginLeft: 16, marginRight: 6 }}>
          {adding ? (
            field(p.parent, 32)
          ) : (
            <Pressable
              testID="proj-sub-add-line"
              accessibilityRole="button"
              onPress={() => {
                haptic.tap();
                setAddingTo(null);
                setDraft('');
                setAdding(true);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 50,
                paddingLeft: 41,
                paddingRight: 10,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View style={{ width: 22, marginRight: 11, alignItems: 'center' }}>
                <PjGlyph name="plus" color={c.link} width={2.2} />
              </View>
              <Text style={{ color: c.link, fontSize: 15.5, fontWeight: '500' }}>
                {t('progetti.aggiungi_un_sotto')}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <RowDialogs
        repo={p.repo}
        all={p.all}
        action={rowAction}
        onClose={() => setRowAction(null)}
        changed={p.changed}
      />

      {notice ? (
        <View
          testID="sub-notice"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            marginTop: 10,
            marginHorizontal: 16,
            minHeight: 48,
            paddingLeft: 18,
            paddingRight: 8,
            borderRadius: 24,
            backgroundColor: c.btn,
          }}
        >
          <Text style={{ flex: 1, color: c.t, fontSize: 14.5 }}>{notice.text}</Text>
          <Pressable
            testID="sub-notice-undo"
            accessibilityRole="button"
            onPress={notice.undo}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 }}
          >
            <Text style={{ color: c.link, fontSize: 14.5, fontWeight: '700' }}>
              {t('progetti.nota_annulla')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {selecting ? <View style={{ height: 110 }} /> : null}
      <BulkDialogs
        repo={p.repo}
        all={p.all}
        picked={picked}
        action={action}
        swatches={p.swatches}
        onClose={() => setAction(null)}
        onDone={done}
        onGoPomodoros={() =>
          router.push({
            pathname: '/pomodoro-history',
            params:
              picked.length > 1
                ? { projects: picked.join(',') }
                : { project: picked[0] ?? p.parent.uuid },
          })
        }
      />
    </View>
  );
}

const tool: ViewStyle = {
  width: 36,
  height: 36,
  borderRadius: 18,
  alignItems: 'center',
  justifyContent: 'center',
};

const addInk = (color: string, c: Pj) =>
  c.dark ? mix(color, '#ffffff', 0.75) : mix(color, '#000000', 0.82);

/** The lines next to something added at the end of the branch of the row `i` (or of one of its fathers), at that depth. */
function fathersOf(rows: TreeRow[], i: number, depth: number): ThreadLine[] {
  const out: ThreadLine[] = [];
  let want = depth - 1;
  for (let k = i; k >= 0 && want >= 0; k--) {
    if (rows[k]!.depth !== want) continue;
    out.unshift({ level: want, father: k, through: want < depth - 1 });
    want--;
  }
  return out;
}

/** The thread next to a row: the lines that pass by, and the elbow that goes into it. */
function Thread({
  lines,
  depth,
  short,
  colorOf,
}: {
  lines: ThreadLine[];
  depth: number;
  /** the row has its own arrow: the elbow stops before it */
  short?: boolean;
  colorOf: (l: ThreadLine) => string;
}) {
  return (
    <>
      {lines.map((l) => (
        <Fragment key={l.level}>
          {l.through ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: l.level * STEP + 17,
                top: 0,
                bottom: 0,
                width: 2,
                backgroundColor: colorOf(l),
              }}
            />
          ) : null}
          {l.level === depth - 1 ? (
            <View
              pointerEvents="none"
              testID="thread-elbow"
              style={{
                position: 'absolute',
                left: l.level * STEP + 17,
                top: -1,
                bottom: '50%',
                marginBottom: -1,
                width: short ? 18 : 50,
                borderLeftWidth: 2,
                borderBottomWidth: 2,
                borderBottomLeftRadius: 11,
                borderColor: colorOf(l),
              }}
            />
          ) : null}
        </Fragment>
      ))}
    </>
  );
}

/** The time that is running in this project, in the place of its timer. */
function RunningPill(p: {
  session: Session;
  color: string;
  c: Pj;
  testID: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const now = useTicker(true, () => {}, 500);
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityLabel={t('progetti.in_corso')}
      hitSlop={8}
      onPress={p.onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: tint(p.color)[p.c.dark ? 'dark' : 'light'],
      }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.color }} />
      <Text
        style={{
          color: p.c.dark ? mix(p.color, '#ffffff', 0.75) : tint(p.color).ink,
          fontSize: 13,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        }}
      >
        {clock(remainingSeconds(p.session, now) ?? elapsedSeconds(p.session, now))}
      </Text>
    </Pressable>
  );
}

/** A card of the grid: the point, the name, the dates, how many are done, the time. */
function GridCard(p: {
  kid: Project;
  all: Project[];
  c: Pj;
  secs: number;
  deck?: string;
  showTags: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const { kid: k, c } = p;
  const today = localToday();
  const children = p.all.filter((x) => x.parent_uuid === k.uuid);
  const total = children.length;
  const done = children.filter((x) => x.status === 'completed').length;
  const closed = k.status === 'completed';
  const sub = p.showTags
    ? [
        k.due_date ? t('progetti.meta_scadenza', { d: shortDate(k.due_date, t, today) }) : null,
        k.target_date
          ? t('progetti.meta_obiettivo', { d: shortDate(k.target_date, t, today) })
          : null,
        p.deck ?? null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const small = { color: c.t3, fontSize: 12, fontVariant: ['tabular-nums' as const] };
  return (
    <Pressable
      testID={`kid-${k.uuid}`}
      accessibilityRole="button"
      accessibilityLabel={k.name}
      onPress={p.onOpen}
      style={({ pressed }) => ({
        flexBasis: '46%',
        flexGrow: 1,
        maxWidth: '49%',
        minHeight: 124,
        paddingTop: 13,
        paddingHorizontal: 14,
        paddingBottom: 12,
        borderRadius: 24,
        backgroundColor: c.box,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 20 }}>
        <View
          style={{
            width: 10,
            height: 10,
            marginTop: 5,
            borderRadius: 5,
            backgroundColor: closed ? 'transparent' : k.color,
            borderWidth: closed ? 2 : 0,
            borderColor: k.color,
          }}
        />
        {k.notes ? <PjGlyph name="note" color={c.t3} size={13} width={2} /> : null}
      </View>
      <Text
        numberOfLines={2}
        style={{
          paddingTop: 4,
          color: closed ? c.t3 : c.t,
          fontSize: 15,
          lineHeight: 19,
          fontWeight: '600',
        }}
      >
        {k.name}
      </Text>
      {sub ? (
        <Text numberOfLines={2} style={{ paddingTop: 4, color: c.t3, fontSize: 12 }}>
          {sub}
        </Text>
      ) : null}
      <View style={{ flex: 1 }} />
      {total > 0 ? (
        <View
          testID={`kid-bar-${k.uuid}`}
          style={{ height: 4, marginTop: 7, borderRadius: 2, backgroundColor: c.row }}
        >
          <View
            style={{
              height: 4,
              borderRadius: 2,
              width: `${Math.round((done * 100) / total)}%`,
              backgroundColor: k.color,
            }}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 7 }}>
        <Text style={small}>{durationShort(p.secs) || '–'}</Text>
        {total > 0 ? (
          <Text style={small}>{t('progetti.n_di_m', { n: done, m: total })}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}
