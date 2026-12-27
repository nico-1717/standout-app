import { useLocalSearchParams, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { TrashIcon } from '@/features/grades/parts';
import { useToast } from '@/features/market/MarketUi';
import { ChoiceSheet } from '@/features/pomodoro/ChoiceSheet';
import {
  buildCsv,
  buildXlsx,
  exportRows,
  exportStem,
  exportTitle,
} from '@/features/pomodoro/exportFile';
import { HistBtn, HistBtnRow, HistChip } from '@/features/pomodoro/HistoryParts';
import { InsightsCarousel } from '@/features/pomodoro/InsightsCarousel';
import type { Session } from '@/features/pomodoro/logic';
import type { HistoryFilter } from '@/features/pomodoro/repo';
import { PanelField, SessionPanel } from '@/features/pomodoro/SessionPanel';
import { SessionRow } from '@/features/pomodoro/SessionRow';
import { draftOf, justDone, shortTime, type SessionDraft } from '@/features/pomodoro/times';
import { ancestors, subtreeIds } from '@/features/projects/logic';
import { ProjectSheet } from '@/features/projects/ProjectSheet';
import { localToday } from '@/features/tasks/groups';
import { ActionSwipe } from '@/ui/ActionSwipe';
import { Text } from '@/ui/CappedText';
import { DateTimeField } from '@/ui/DateTimeField';

const PAGE = 20;
const GREY = '#8A8A8E';

type Sort = NonNullable<HistoryFilter['sort']>;

/** The panel on top of the list: a new session, or the correction of `original` (what «Reset» puts back). */
interface Panel {
  draft: SessionDraft;
  original: Session | null;
  /** something was written since it was opened */
  touched: boolean;
  status: string | null;
}

/** What the project sheet is open for. */
type Pick =
  { for: 'filter' } | { for: 'bulk' } | { for: 'panel' } | { for: 'row'; session: Session };

const one = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : null);

/**
 * The history of the pomodoros, like the website's popup (pomodoro_storico.php): filters that stay in sight, the overview cards, the
 * sessions day by day. Adding starts from the project you come from; a correction saves by itself and «Reset» undoes it.
 */
export default function PomodoroHistory() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, changed } = useApp();
  const [toast, say] = useToast();
  const today = localToday();
  const params = useLocalSearchParams<{
    /** opened from a project: its sessions and those of its sub-projects */
    project?: string;
    /** opened from several sub-projects selected together */
    projects?: string;
    /** the project chosen in the timer: a new session starts from it */
    timer?: string;
    /** open straight on the correction of this session (the one the app had to close) */
    edit?: string;
  }>();

  const [scope, setScope] = useState<string | null>(one(params.project));
  const [many, setMany] = useState<string[] | null>(one(params.projects)?.split(',') ?? null);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [periodOpen, setPeriodOpen] = useState(false);
  const [pages, setPages] = useState(1);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState<Panel | null>(() => {
    const s = one(params.edit) ? services?.pomodoro.get(one(params.edit)!) : null;
    return s?.end_time ? { draft: draftOf(s), original: s, touched: false, status: null } : null;
  });
  const [pick, setPick] = useState<Pick | null>(null);
  const [exporting, setExporting] = useState(false);
  const [swiped, setSwiped] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<string[] | null>(null);
  const win = useWindowDimensions();
  const list = useRef<ScrollViewInstance>(null);
  const place = useRef({ offset: 0, height: 0, tapY: null as number | null });
  /** The panel opens over the list and pushes it down: the row just tapped comes to the middle of what is left. */
  const onListLayout = (e: LayoutChangeEvent) => {
    const { height } = e.nativeEvent.layout;
    const { offset, height: was, tapY } = place.current;
    place.current.height = height;
    if (tapY === null || was <= height) return;
    place.current.tapY = null;
    const rowY = tapY + (was - height);
    const y = Math.max(0, offset + rowY - (win.height - height / 2));
    list.current?.scrollTo({ y, animated: true });
  };

  const filter: HistoryFilter = useMemo(() => {
    void version;
    const all = services?.projects.all() ?? [];
    return {
      projects: scope
        ? subtreeIds(all, scope)
        : many
          ? [...new Set(many.flatMap((m) => subtreeIds(all, m)))]
          : undefined,
      project: projectFilter === 'all' ? undefined : projectFilter,
      from: from || undefined,
      to: to || undefined,
      sort,
    };
  }, [scope, many, services, version, projectFilter, from, to, sort]);

  const data = useMemo(() => {
    void version;
    if (!services) return null;
    const p = services.pomodoro;
    const projects = services.projects.all();
    return {
      list: p.history(filter, PAGE * pages, 0),
      more: p.history(filter, 1, PAGE * pages).length > 0,
      totals: p.dayTotals(filter),
      insights: p.insights(today),
      projects,
      byId: new Map(projects.map((x) => [x.uuid, x])),
    };
  }, [services, version, filter, pages, today]);
  if (!services || !data) return null;
  const repo = services.pomodoro;

  const nameOf = (id: string | null) => (id ? (data.byId.get(id)?.name ?? null) : null);
  const colorOf = (id: string | null) => (id ? data.byId.get(id)?.color : null) || GREY;
  const pathOf = (id: string | null) =>
    id && data.byId.has(id)
      ? [...ancestors(data.byId, id), data.byId.get(id)!].slice(-3).map((x) => x.name)
      : [];
  const inScope = !!scope || !!many;
  const title = scope
    ? `${t('pomodoro.storico_pomodori_sep')}${nameOf(scope) ?? ''}`
    : many
      ? `${t('pomodoro.storico_pomodori_sep')}${t('progetti.sotto_selezionati')}`
      : t('pomodoro.storico_tutti');

  const dayLabel = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language || 'it', {
      day: 'numeric',
      month: 'long',
      year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    });
  const shortDay = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '…');
  const groups: { day: string; rows: Session[] }[] = [];
  for (const s of data.list) {
    const day = s.start_time.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(s);
    else groups.push({ day, rows: [s] });
  }

  /* ---- adding and correcting ---- */
  const openNew = () => {
    if (panel && !panel.original) {
      setPanel(null);
      return;
    }
    // the project is already known: the one being looked at, the one of the filter, the one of the timer
    const known =
      scope ??
      (projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : null) ??
      (inScope ? null : one(params.timer));
    setSwiped(null);
    setPanel({
      draft: justDone(new Date(), known && data.byId.has(known) ? known : null),
      original: null,
      touched: false,
      status: null,
    });
  };
  const openEdit = (s: Session, tapY: number | null = null) => {
    place.current.tapY = tapY;
    setSwiped(null);
    setPanel({ draft: draftOf(s), original: s, touched: false, status: null });
  };
  /** Every change of a correction is written at once; with only the project changed the measured times stay as they are. */
  const change = (draft: SessionDraft) => {
    if (!panel) return;
    const o = panel.original;
    if (!o) {
      setPanel({ ...panel, draft });
      return;
    }
    const d = panel.draft;
    const times = draft.day !== d.day || draft.from !== d.from || draft.to !== d.to;
    if (!times && draft.project === d.project) return;
    if (times) {
      const ok = repo.edit(o.uuid, {
        day: draft.day,
        from: draft.from,
        to: draft.to,
        projectUuid: draft.project,
      });
      if (!ok) return;
    } else repo.setProjectMany([o.uuid], draft.project);
    setPanel({
      draft,
      original: o,
      touched: true,
      status: t('pomodoro.storico_salvato_alle', { ora: new Date().toTimeString().slice(0, 8) }),
    });
    changed();
  };
  const reset = () => {
    if (!panel?.original || !panel.touched) return;
    repo.restore(panel.original);
    setPanel({
      draft: draftOf(panel.original),
      original: panel.original,
      touched: false,
      status: t('pomodoro.storico_ripristinata'),
    });
    changed();
  };
  const add = () => {
    if (!panel) return;
    const { draft } = panel;
    const ok = repo.addManual({
      day: draft.day,
      from: draft.from,
      to: draft.to,
      projectUuid: draft.project,
    });
    if (!ok) {
      say(t('pomodoro.storico_compila'));
      return;
    }
    setPanel(null);
    changed();
    say(t('pomodoro.storico_sessione_aggiunta'));
  };

  /** «Esporta»: tutto lo storico in un file (.xlsx come il sito, o .csv) da salvare o condividere. */
  async function exportFile(format: 'xlsx' | 'csv') {
    setExporting(false);
    try {
      const rows = exportRows(services!.db);
      if (!rows.length) {
        Alert.alert(t('pomodoro.ph_esporta'), t('pomodoro.storico_nessuna'));
        return;
      }
      const title = exportTitle(rows);
      const file = new File(Paths.cache, `${exportStem()}.${format}`);
      file.create({ overwrite: true });
      if (format === 'xlsx') file.write(buildXlsx(rows, title));
      else file.write(buildCsv(rows, title));
      try {
        await Sharing.shareAsync(file.uri, {
          mimeType:
            format === 'xlsx'
              ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
              : 'text/csv',
        });
      } finally {
        // la copia nella cache non serve più dopo «Condividi»
        try {
          if (file.exists) file.delete();
        } catch {
          /* già sparita */
        }
      }
    } catch {
      Alert.alert(t('pomodoro.ph_esporta'), t('app.scarica_errore'));
    }
  }

  /* ---- selecting several ---- */
  const toggle = (id: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const bulkIds = [...selected];
  const withSome = (run: () => void) => () =>
    bulkIds.length ? run() : say(t('pomodoro.storico_serve_sessione'));

  const onPicked = (id: string | null) => {
    if (!pick) return;
    if (pick.for === 'filter') {
      setProjectFilter(id ?? 'all');
      setPages(1);
    } else if (pick.for === 'panel') {
      if (panel) change({ ...panel.draft, project: id });
    } else if (pick.for === 'bulk') {
      repo.setProjectMany(bulkIds, id);
      stopSelecting();
      changed();
      say(t('pomodoro.storico_progetto_assegnato'));
    } else {
      repo.setProjectMany([pick.session.uuid], id);
      changed();
    }
    setPick(null);
  };

  const filtered = !!(from || to) || projectFilter !== 'all' || sort !== 'recent';
  const chip = (testID: string, label: string, on: boolean, onPress: () => void) => (
    <HistChip testID={testID} label={label} on={on} onPress={onPress} />
  );
  const bulk = (
    testID: string,
    label: string,
    onPress: () => void,
    tone: 'plain' | 'accent' | 'danger' = 'plain',
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 11,
        backgroundColor:
          tone === 'accent' ? th.brandSoft : tone === 'danger' ? th.redSoft : th.surface2,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <Text
        style={{
          color: tone === 'accent' ? th.brand : tone === 'danger' ? th.red : th.text,
          fontSize: 12,
          fontWeight: '700',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: th.surface }}>
      {/* the page is a sheet: part of the safe area on top is already covered */}
      <View
        style={{
          paddingTop: Math.max(insets.top - 20, 16),
          paddingBottom: 8,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Text
          testID="hist-title"
          accessibilityRole="header"
          numberOfLines={1}
          style={{ flex: 1, color: th.text, fontSize: 17, fontWeight: '800' }}
        >
          {title}
        </Text>
        <HistBtnRow>
          <HistBtn
            testID="hist-select"
            icon="select"
            label={t('pomodoro.ph_seleziona')}
            active={selecting}
            onPress={() => {
              if (selecting) stopSelecting();
              else {
                setPanel(null);
                setSelecting(true);
              }
            }}
          />
          <HistBtn
            testID="hist-add"
            icon="add"
            label={t('pomodoro.ph_aggiungi_manuale')}
            active={!!panel && !panel.original}
            onPress={openNew}
          />
          <HistBtn
            testID="hist-import"
            icon="import"
            label={t('pomodoro.ph_importa')}
            onPress={() => router.push('/pomodoro-import')}
          />
          <HistBtn
            testID="hist-export"
            icon="export"
            label={t('pomodoro.ph_esporta')}
            onPress={() => setExporting(true)}
          />
          <HistBtn
            testID="hist-close"
            icon="close"
            label={t('comune.chiudi')}
            onPress={() => router.back()}
          />
        </HistBtnRow>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 }}
      >
        {filtered
          ? chip('hist-reset', `↺ ${t('pomodoro.storico_azzera')}`, false, () => {
              setFrom('');
              setTo('');
              setProjectFilter('all');
              setSort('recent');
              setPeriodOpen(false);
              setPages(1);
            })
          : null}
        {chip('sort-recent', t('pomodoro.storico_recenti'), sort === 'recent', () =>
          setSort('recent'),
        )}
        {chip('sort-oldest', t('pomodoro.storico_vecchi'), sort === 'oldest', () =>
          setSort('oldest'),
        )}
        {chip('sort-duration', t('pomodoro.durata'), sort === 'duration', () =>
          setSort('duration'),
        )}
        {chip(
          'hist-period',
          from || to
            ? `${t('pomodoro.storico_periodo')}: ${shortDay(from)}–${shortDay(to)}`
            : t('pomodoro.storico_periodo'),
          !!(from || to),
          () => setPeriodOpen(!periodOpen),
        )}
        {inScope
          ? chip('hist-scope-clear', t('pomodoro.storico_tutti'), false, () => {
              setScope(null);
              setMany(null);
              setPages(1);
            })
          : chip(
              'hist-filter-project',
              projectFilter === 'all'
                ? t('pomodoro.ph_progetto_tutti')
                : projectFilter === 'none'
                  ? t('pomodoro.ph_progetto_nessuno')
                  : t('pomodoro.ph_progetto_nome', { nome: nameOf(projectFilter) ?? '' }),
              projectFilter !== 'all',
              () => setPick({ for: 'filter' }),
            )}
      </ScrollView>
      {periodOpen ? (
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12 }}>
          <PanelField label={t('pomodoro.storico_dal')}>
            <DateTimeField
              kind="date"
              testID="hist-from"
              value={from}
              fallback={today}
              placeholder="—"
              clearable
              onChange={(v) => {
                setFrom(v);
                setPages(1);
              }}
            />
          </PanelField>
          <PanelField label={t('pomodoro.storico_al')}>
            <DateTimeField
              kind="date"
              testID="hist-to"
              value={to}
              fallback={today}
              placeholder="—"
              clearable
              onChange={(v) => {
                setTo(v);
                setPages(1);
              }}
            />
          </PanelField>
        </View>
      ) : null}

      {selecting ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0, borderTopWidth: 0.5, borderTopColor: th.hairline }}
          contentContainerStyle={{
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 8,
          }}
        >
          <Text
            testID="bulk-count"
            style={{ color: th.text2, fontSize: 12.5, fontWeight: '700', marginRight: 6 }}
          >
            {t(
              bulkIds.length === 1
                ? 'pomodoro.storico_n_selezionato'
                : 'pomodoro.storico_n_selezionati',
              { n: bulkIds.length },
            )}
          </Text>
          {bulk(
            'bulk-all',
            bulkIds.length
              ? t('pomodoro.storico_deseleziona')
              : t('pomodoro.storico_seleziona_tutti'),
            () => setSelected(new Set(bulkIds.length ? [] : repo.historyIds(filter))),
            'accent',
          )}
          {bulk(
            'bulk-unlink',
            t('pomodoro.storico_scollega'),
            withSome(() => {
              repo.setProjectMany(bulkIds, null);
              stopSelecting();
              changed();
              say(t('pomodoro.storico_fatto'));
            }),
          )}
          {bulk(
            'bulk-set',
            t('pomodoro.storico_assegna'),
            withSome(() => setPick({ for: 'bulk' })),
          )}
          {bulk(
            'bulk-delete',
            t('comune.elimina'),
            withSome(() => setToDelete(bulkIds)),
            'danger',
          )}
        </ScrollView>
      ) : null}

      {panel ? (
        <SessionPanel
          draft={panel.draft}
          editing={!!panel.original}
          today={today}
          project={
            panel.draft.project
              ? { name: nameOf(panel.draft.project) ?? '', color: colorOf(panel.draft.project) }
              : null
          }
          status={panel.status}
          canReset={panel.touched}
          onChange={change}
          onProject={() => setPick({ for: 'panel' })}
          onReset={reset}
          onDone={() => setPanel(null)}
          onAdd={add}
          onDelete={() => panel.original && setToDelete([panel.original.uuid])}
        />
      ) : null}

      <ScrollView
        ref={list}
        testID="hist-list"
        onLayout={onListLayout}
        scrollEventThrottle={32}
        onScroll={(e) => {
          place.current.offset = e.nativeEvent.contentOffset.y;
        }}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 24 }}
      >
        <InsightsCarousel ins={data.insights} today={today} nameOf={nameOf} colorOf={colorOf} />
        <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
          {scope ? (
            <Pressable
              testID="hist-go"
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/pomodoro', params: { project: scope } })}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginTop: 4,
                marginBottom: 10,
                padding: 12,
                borderRadius: 14,
                backgroundColor: th.brand,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: 'rgba(255,255,255,.22)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Svg width={15} height={15} viewBox="0 0 24 24">
                  <Path
                    d="M8.4 5.2a1 1 0 0 1 1.53-.85l8.2 5.15a1 1 0 0 1 0 1.7l-8.2 5.15a1 1 0 0 1-1.53-.85z"
                    transform="translate(-1.2 1)"
                    fill="#fff"
                  />
                </Svg>
              </View>
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>
                {t('pomodoro.avvia_su_questo')}
              </Text>
            </Pressable>
          ) : null}

          {groups.length === 0 ? (
            <Text
              style={{
                color: th.text2,
                fontSize: 14,
                textAlign: 'center',
                paddingVertical: 40,
                paddingHorizontal: 16,
              }}
            >
              {t('pomodoro.storico_nessuna')}
            </Text>
          ) : null}
          {groups.map((g) => (
            <View key={`${g.day}-${g.rows[0]!.uuid}`}>
              <Text
                style={{
                  color: th.text2,
                  fontSize: 12,
                  fontWeight: '800',
                  letterSpacing: 0.4,
                  paddingHorizontal: 8,
                  paddingTop: 14,
                  paddingBottom: 6,
                }}
              >
                {dayLabel(g.day).toUpperCase()}{' '}
                <Text testID={`hist-total-${g.day}`} style={{ color: th.text3, fontWeight: '600' }}>
                  {shortTime(data.totals[g.day] ?? 0)}
                </Text>
              </Text>
              {g.rows.map((s) => {
                const editing = panel?.original?.uuid === s.uuid;
                const locked = !!panel?.original && !editing;
                return (
                  <View
                    key={s.uuid}
                    style={{
                      marginBottom: 6,
                      borderRadius: 14,
                      overflow: 'hidden',
                      borderWidth: editing ? 1.5 : 0,
                      borderColor: th.brand,
                    }}
                  >
                    <ActionSwipe
                      id={s.uuid}
                      open={swiped === s.uuid}
                      disabled={selecting || !!panel?.original}
                      onOpenChange={(o) => setSwiped(o ? s.uuid : null)}
                      buttonWidth={70}
                      background={th.surface2}
                      actions={[
                        {
                          key: 'edit',
                          color: th.brand,
                          label: t('comune.modifica'),
                          icon: (
                            <Svg width={17} height={17} viewBox="0 0 24 24">
                              <Path
                                d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"
                                stroke="#fff"
                                strokeWidth={2.2}
                                fill="none"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </Svg>
                          ),
                          run: () => openEdit(s),
                        },
                        {
                          key: 'delete',
                          color: th.red,
                          label: t('comune.elimina'),
                          icon: <TrashIcon size={17} />,
                          run: () => setToDelete([s.uuid]),
                        },
                      ]}
                    >
                      <SessionRow
                        s={s}
                        color={colorOf(s.project_uuid)}
                        path={pathOf(s.project_uuid)}
                        selecting={selecting}
                        selected={selected.has(s.uuid)}
                        editing={editing}
                        locked={locked}
                        onPress={(y) => (selecting ? toggle(s.uuid) : openEdit(s, y))}
                        onProject={() => setPick({ for: 'row', session: s })}
                      />
                    </ActionSwipe>
                  </View>
                );
              })}
            </View>
          ))}
          {data.more ? (
            <Pressable
              testID="hist-more"
              accessibilityRole="button"
              onPress={() => setPages(pages + 1)}
              style={{
                marginTop: 6,
                padding: 12,
                borderRadius: 13,
                alignItems: 'center',
                backgroundColor: th.surface2,
              }}
            >
              <Text style={{ color: th.brand, fontSize: 13.5, fontWeight: '700' }}>
                {t('pomodoro.storico_carica_altri')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <ProjectSheet
        visible={!!pick}
        title={
          pick?.for === 'filter'
            ? t('pomodoro.storico_filtra_progetto')
            : t('pomodoro.storico_collega')
        }
        projects={data.projects}
        value={
          pick?.for === 'filter'
            ? projectFilter
            : pick?.for === 'panel'
              ? (panel?.draft.project ?? null)
              : pick?.for === 'row'
                ? pick.session.project_uuid
                : null
        }
        noneLabel={pick?.for === 'filter' ? false : t('pomodoro.storico_nessun_progetto')}
        extras={
          pick?.for === 'filter'
            ? [
                { id: 'all', label: t('pomodoro.storico_tutti_progetti') },
                { id: 'none', label: t('pomodoro.storico_senza_progetto') },
              ]
            : undefined
        }
        onPick={onPicked}
        onClose={() => setPick(null)}
      />
      {exporting ? (
        <ChoiceSheet
          testID="export-choice"
          accent={th.brand}
          title={t('pomodoro.ph_esporta')}
          text={t('import.formati')}
          options={[
            { key: 'xlsx', label: 'Excel (.xlsx)', icon: 'down', primary: true },
            { key: 'csv', label: 'CSV (.csv)', icon: 'down' },
          ]}
          onChoose={(k) => (k === 'xlsx' || k === 'csv' ? void exportFile(k) : setExporting(false))}
        />
      ) : null}
      {toDelete ? (
        <ChoiceSheet
          testID="row-delete-choice"
          accent={th.brand}
          title={
            toDelete.length > 1
              ? t('pomodoro.storico_n_selezionati', { n: toDelete.length })
              : t('pomodoro.scarta_titolo')
          }
          text={t('pomodoro.scarta_testo')}
          options={[
            { key: 'cancel', label: t('comune.annulla'), icon: 'back', primary: true },
            { key: 'yes', label: t('pomodoro.scarta_si'), icon: 'trash' },
          ]}
          onChoose={(k) => {
            if (k === 'yes') {
              repo.removeMany(toDelete);
              if (panel?.original && toDelete.includes(panel.original.uuid)) setPanel(null);
              if (selecting) stopSelecting();
              changed();
            }
            setToDelete(null);
          }}
        />
      ) : null}
      {toast}
    </View>
  );
}
