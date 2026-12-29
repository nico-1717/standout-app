import { useLocalSearchParams, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useToast } from '@/features/market/MarketUi';
import {
  buildCsv,
  buildXlsx,
  exportRows,
  exportStem,
  exportTitle,
} from '@/features/pomodoro/exportFile';
import { FilterSheet, SavedViewsSheet } from '@/features/pomodoro/HistoryFilter';
import { ConfirmDelete, HistSheet, LineTabs, MenuRow } from '@/features/pomodoro/HistoryKit';
import {
  addDays,
  applyFilters,
  countFilters,
  dayOf,
  lengthText,
  monday,
  monthEnd,
  monthStart,
  NO_FILTERS,
  search,
  toCheck,
  total,
  withoutPart,
  type Filters,
  type Found,
} from '@/features/pomodoro/historyLogic';
import { historyPrefs, type HistoryView } from '@/features/pomodoro/historyPrefs';
import { makeWords } from '@/features/pomodoro/historyText';
import {
  CheckBox,
  DayView,
  FoundView,
  ListView,
  MonthView,
  ProjectsView,
  WeekView,
  type ProjectPeriod,
} from '@/features/pomodoro/HistoryViews';
import type { Session } from '@/features/pomodoro/logic';
import {
  draftOf,
  lastMinutes,
  ManySheet,
  SessionSheet,
  type Draft,
} from '@/features/pomodoro/SessionSheet';
import { subtreeIds } from '@/features/projects/logic';
import { ProjectSheet } from '@/features/projects/ProjectSheet';
import { localToday } from '@/features/tasks/groups';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Dot, Ic, IconBtn, TextBtn, useThin, type ThinIcon } from '@/ui/thin';
import { useAfterClose } from '@/ui/useAfterClose';
import { WritingScroll } from '@/ui/keyboard';

/** What is open on top of the page: one window whose content changes. */
type Open =
  | { kind: 'filter' }
  | { kind: 'views' }
  | { kind: 'menu' }
  | { kind: 'export' }
  | { kind: 'span' }
  | { kind: 'edit'; original: Session }
  | { kind: 'new'; first: Draft; justDone: boolean; fromTimer: boolean }
  | { kind: 'many'; originals: Session[] }
  | { kind: 'delete'; ids: string[] };

interface Pick {
  value: string | null;
  title: string;
  take: (id: string | null) => void;
}

const one = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : null);

/**
 * The history of the pomodoros, like the website's popup (pomodoro_storico.php): one line to search and filter, five ways to look at
 * it (list by weeks, day, week, month, projects), and the sheets to correct, add on many days and edit several together.
 */
export default function PomodoroHistory() {
  const c = useThin();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, changed } = useApp();
  const [toast, say] = useToast();
  const today = localToday();
  const params = useLocalSearchParams<{
    /** opened from a project: its sessions and those of its sub-projects */
    project?: string;
    /** the minutes still to do today on that project: the Pomodoro that starts from here lasts that long */
    min?: string;
    /** opened from several sub-projects selected together */
    projects?: string;
    /** the project chosen in the timer: a new session starts from it */
    timer?: string;
    /** open straight on the correction of this session (the one the app had to close) */
    edit?: string;
  }>();
  const scope = one(params.project);
  const manyScope = one(params.projects);
  const scoped = !!scope || !!manyScope;
  const todo = Math.min(600, Math.max(0, Number(one(params.min)) || 0));

  const [view, setViewState] = useState<HistoryView>(() =>
    services ? historyPrefs.view(services.db) : 'list',
  );
  const [saved, setSavedState] = useState(() => (services ? historyPrefs.saved(services.db) : []));
  const [text, setText] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [day, setDay] = useState(today);
  const [span, setSpan] = useState<ProjectPeriod>('week');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState<Open | null>(() => {
    const id = one(params.edit);
    const s = id ? services?.pomodoro.get(id) : null;
    return s?.end_time ? { kind: 'edit', original: s } : null;
  });
  const [pick, setPick] = useState<Pick | null>(null);
  const [held, setHeld] = useState(false);
  const after = useAfterClose();

  const data = useMemo(() => {
    void version;
    if (!services) return null;
    const projects = services.projects.all();
    const all = services.pomodoro.history({}, 1_000_000, 0);
    const ids = scope
      ? new Set(subtreeIds(projects, scope))
      : manyScope
        ? new Set(manyScope.split(',').flatMap((m) => subtreeIds(projects, m)))
        : null;
    return {
      all,
      mine: ids ? all.filter((s) => s.project_uuid && ids.has(s.project_uuid)) : all,
      x: makeWords(t, i18n.language || 'it', today, projects),
    };
  }, [services, version, scope, manyScope, t, i18n.language, today]);
  const q = useMemo(() => (data ? search(text, data.x.byId, today) : null), [data, text, today]);
  const list = useMemo(
    () => (data ? applyFilters(data.mine, filters, q, data.x.projects, today) : []),
    [data, filters, q, today],
  );
  if (!services || !data) return null;
  const repo = services.pomodoro;
  const { all, mine, x } = data;

  const setView = (v: HistoryView) => {
    historyPrefs.setView(services.db, v);
    setViewState(v);
  };
  const close = () => {
    setOpen(null);
    setHeld(false);
    setPick(null);
  };
  const link = (s: Session, project: string) => {
    haptic.success();
    repo.setProjectMany([s.uuid], project);
    changed();
  };

  /* ---- opening ---- */
  const openEdit = (s: Session) => setOpen({ kind: 'edit', original: s });
  const openNew = (d?: string, start?: number) => {
    // the project is already known: the one being looked at, the one of the filter or of the search, the one of the timer
    const inFilter =
      filters.project !== 'all' && filters.project !== 'none' ? filters.project : null;
    const timer = scoped ? null : one(params.timer);
    const known = scope ?? inFilter ?? q?.project?.id ?? timer;
    const project = known && x.byId.has(known) ? known : null;
    const ready = lastMinutes(new Date(), today, project);
    const first: Draft = !d
      ? ready
      : start !== undefined
        ? { day: d, start, length: 25, project }
        : d === today
          ? ready
          : { ...ready, day: d, start: 540 };
    setOpen({
      kind: 'new',
      first,
      justDone: !d,
      fromTimer: !!project && project === timer && project !== scope && project !== inFilter,
    });
  };
  const askProject = (value: string | null, take: (p: string | null) => void, title?: string) =>
    setPick({ value, take, title: title ?? t('pomodoro.storico_collega') });
  const toggle = (s: Session) => {
    if (!picked) return openEdit(s);
    haptic.select();
    const next = new Set(picked);
    if (!next.delete(s.uuid)) next.add(s.uuid);
    setPicked(next);
  };
  const editPicked = () => {
    const chosen = all.filter((s) => picked?.has(s.uuid));
    if (chosen.length === 1) {
      setPicked(null);
      openEdit(chosen[0]!);
    } else if (chosen.length) setOpen({ kind: 'many', originals: chosen });
  };

  /** «Export»: the whole history in a file (.xlsx like the website, or .csv) to save or to share. */
  const exportFile = async (format: 'xlsx' | 'csv') => {
    try {
      const rows = exportRows(services.db);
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
        // the copy in the cache is not needed after «Share»
        try {
          if (file.exists) file.delete();
        } catch {
          /* already gone */
        }
      }
    } catch {
      Alert.alert(t('pomodoro.ph_esporta'), t('app.scarica_errore'));
    }
  };
  /** something that opens another window: it waits until the menu is gone */
  const leave = (action: () => void) => {
    close();
    after.run(action);
  };

  /* ---- what is on: the search and the filters, each with its little × ---- */
  const chips: { key: string; color: string | null; label: string; off: () => void }[] = [];
  const cut = (part: keyof Found) => () => q && setText(withoutPart(q, part));
  if (q?.project && (q.project.id || !q.project.ids))
    chips.push({
      key: 'q-project',
      color: x.color(q.project.id),
      label: x.name(q.project.id),
      off: cut('project'),
    });
  if (q?.date)
    chips.push({
      key: 'q-date',
      color: null,
      label: x.range(q.date.from, q.date.to),
      off: cut('date'),
    });
  if (q?.length)
    chips.push({
      key: 'q-length',
      color: x.color(null),
      label: q.length.words,
      off: cut('length'),
    });
  const set = (n: Partial<Filters>) => setFilters({ ...filters, ...n });
  if (filters.project !== 'all') {
    const id = filters.project === 'none' ? null : filters.project;
    chips.push({
      key: 'f-project',
      color: x.color(id),
      label: x.name(id),
      off: () => set({ project: 'all' }),
    });
  }
  if (filters.when !== 'all')
    chips.push({
      key: 'f-when',
      color: null,
      label: x.when(filters),
      off: () => set({ when: 'all', from: '', to: '' }),
    });
  if (filters.length !== 'any')
    chips.push({
      key: 'f-length',
      color: x.color(null),
      label: x.length(filters),
      off: () => set({ length: 'any' }),
    });
  if (filters.how !== 'any')
    chips.push({
      key: 'f-how',
      color: x.color(null),
      label: x.how(filters),
      off: () => set({ how: 'any' }),
    });

  const round = (testID: string, icon: ThinIcon, label: string, onPress: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.full,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Ic name={icon} color={c.t2} size={17} />
    </Pressable>
  );
  const nFilters = countFilters(filters);

  /* ---- the page ---- */
  const rows = { x, list, picked, onPress: toggle };
  const dayProps = { ...rows, day, onDay: setDay, onAdd: openNew };
  const mode = picked ? 'pick' : q ? 'found' : view;
  const spanDays: [string, string] | null =
    span === 'week'
      ? [monday(today), addDays(monday(today), 6)]
      : span === 'month'
        ? [monthStart(today), monthEnd(today)]
        : null;
  const body = () => {
    if (mode === 'found') return <FoundView {...rows} />;
    if (mode === 'day') return <DayView {...dayProps} />;
    if (mode === 'week') return <WeekView {...dayProps} />;
    if (mode === 'month') return <MonthView {...dayProps} />;
    if (mode === 'projects') {
      const fixed = filters.when === 'all' ? null : x.when(filters);
      return (
        <ProjectsView
          key={span}
          x={x}
          span={span}
          fixed={fixed}
          root={scope}
          list={
            fixed || !spanDays
              ? list
              : list.filter((s) => dayOf(s) >= spanDays[0] && dayOf(s) <= spanDays[1])
          }
          onSpan={() => setOpen({ kind: 'span' })}
          onPress={openEdit}
          onAll={(project) => {
            set({ project: project ?? 'none', ...(fixed ? {} : { when: span }) });
            setView('list');
          }}
        />
      );
    }
    return (
      <ListView
        {...rows}
        before={
          picked ? null : (
            <>
              {nFilters ? null : (
                <CheckBox
                  x={x}
                  list={toCheck(mine, today)}
                  onLink={link}
                  onAnother={({ s, guess }) => askProject(guess, (id) => id && link(s, id))}
                  onConfirm={(s) => {
                    haptic.success();
                    repo.confirm(s.uuid);
                    changed();
                  }}
                  onEdit={openEdit}
                />
              )}
            </>
          )
        }
      />
    );
  };

  const picker = (
    <ProjectSheet
      visible={!!pick}
      title={pick?.title}
      projects={x.projects}
      value={pick?.value ?? null}
      onCreate={(name, parent) => {
        const id = services.projects.create({ name, parent });
        if (id) changed();
        return id;
      }}
      onPick={(id) => {
        setPick(null);
        pick?.take(id);
      }}
      onClose={() => setPick(null)}
    />
  );
  const sheet = () => {
    switch (open?.kind) {
      case 'filter':
        return (
          <FilterSheet
            x={x}
            f={filters}
            q={q}
            list={mine}
            scoped={scoped}
            saved={saved.length}
            onChange={setFilters}
            onMore={() =>
              askProject(
                filters.project === 'none' ? null : filters.project,
                (id) => set({ project: id ?? 'none' }),
                t('pomodoro.storico_filtra_progetto'),
              )
            }
            onViews={() => setOpen({ kind: 'views' })}
            onDone={close}
          />
        );
      case 'views':
        return (
          <SavedViewsSheet
            x={x}
            f={filters}
            list={mine}
            saved={saved}
            onSaved={(l) => {
              historyPrefs.setSaved(services.db, l);
              setSavedState(l);
            }}
            onUse={setFilters}
            onBack={() => setOpen({ kind: 'filter' })}
          />
        );
      case 'menu':
        return (
          <>
            <MenuRow
              testID="hist-select"
              label={t('pomodoro.ph_seleziona')}
              onPress={() => {
                close();
                setPicked(new Set());
              }}
            />
            <MenuRow
              testID="hist-import"
              label={t('pomodoro.ph_importa')}
              onPress={() => leave(() => router.push('/pomodoro-import'))}
            />
            <MenuRow
              testID="hist-export"
              label={t('pomodoro.ph_esporta')}
              last
              onPress={() => setOpen({ kind: 'export' })}
            />
          </>
        );
      case 'export':
        return (
          <>
            <MenuRow
              testID="export-xlsx"
              label="Excel (.xlsx)"
              onPress={() => leave(() => void exportFile('xlsx'))}
            />
            <MenuRow
              testID="export-csv"
              label="CSV (.csv)"
              last
              onPress={() => leave(() => void exportFile('csv'))}
            />
          </>
        );
      case 'span':
        return (
          [
            ['week', 'pomodoro.st_questa_sett'],
            ['month', 'pomodoro.st_questo_mese'],
            ['all', 'pomodoro.st_sempre'],
          ] as const
        ).map(([v, label]) => (
          <MenuRow
            key={v}
            testID={`span-${v}`}
            label={t(label)}
            icon={v === span ? 'check' : undefined}
            last={v === 'all'}
            onPress={() => {
              setSpan(v);
              close();
            }}
          />
        ));
      case 'edit':
        return (
          <SessionSheet
            key={open.original.uuid}
            x={x}
            repo={repo}
            sessions={all}
            original={open.original}
            first={draftOf(open.original)}
            onChanged={changed}
            onPick={askProject}
            onDelete={() => setOpen({ kind: 'delete', ids: [open.original.uuid] })}
            onHold={setHeld}
            onClose={close}
            onAdded={close}
          />
        );
      case 'new':
        return (
          <SessionSheet
            x={x}
            repo={repo}
            sessions={all}
            original={null}
            first={open.first}
            justDone={open.justDone}
            fromTimer={open.fromTimer}
            onChanged={changed}
            onPick={askProject}
            onDelete={close}
            onHold={setHeld}
            onClose={close}
            onAdded={(d, n) => {
              if (d) setDay(d);
              close();
              say(
                n > 1
                  ? t('pomodoro.st_aggiunte_n', { n })
                  : t('pomodoro.storico_sessione_aggiunta'),
              );
            }}
          />
        );
      case 'many':
        return (
          <ManySheet
            x={x}
            repo={repo}
            originals={open.originals}
            sessions={all}
            onChanged={changed}
            onPick={askProject}
            onDelete={() => setOpen({ kind: 'delete', ids: open.originals.map((s) => s.uuid) })}
            onClose={() => {
              setPicked(null);
              close();
            }}
          />
        );
      case 'delete':
        return (
          <ConfirmDelete
            x={x}
            n={open.ids.length}
            onNo={close}
            onYes={() => {
              repo.removeMany(open.ids);
              changed();
              setPicked(null);
              close();
              say(t('pomodoro.st_eliminata'));
            }}
          />
        );
      default:
        return null;
    }
  };

  const nPicked = picked?.size ?? 0;
  const allPicked = nPicked > 0 && nPicked >= list.length;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* the page is a sheet: part of the safe area on top is already covered */}
      <View style={{ paddingTop: Math.max(insets.top - 20, 16), paddingHorizontal: 16 }}>
        {picked ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <TextBtn
                testID="pick-cancel"
                label={t('comune.annulla')}
                onPress={() => setPicked(null)}
              />
            </View>
            <Text testID="pick-count" style={{ color: c.t, fontSize: 17, fontWeight: '800' }}>
              {t(
                nPicked === 1 ? 'pomodoro.storico_n_selezionato' : 'pomodoro.storico_n_selezionati',
                {
                  n: nPicked,
                },
              )}
            </Text>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <TextBtn
                testID="pick-all"
                tone="blue"
                label={t(allPicked ? 'pomodoro.storico_deseleziona' : 'pomodoro.st_tutti')}
                onPress={() => setPicked(new Set(allPicked ? [] : list.map((s) => s.uuid)))}
              />
            </View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Text
                testID="hist-title"
                accessibilityRole="header"
                numberOfLines={1}
                style={{
                  flex: 1,
                  color: c.t,
                  fontSize: 20,
                  fontWeight: '800',
                  letterSpacing: -0.4,
                }}
              >
                {scope
                  ? `${t('pomodoro.storico_pomodori_sep')}${x.byId.get(scope)?.name ?? ''}`
                  : manyScope
                    ? `${t('pomodoro.storico_pomodori_sep')}${t('progetti.sotto_selezionati')}`
                    : t('pomodoro.storico_tutti')}
              </Text>
              {round('hist-add', 'plus', t('pomodoro.ph_aggiungi_manuale'), () => openNew())}
              {round('hist-menu', 'dots', t('pomodoro.st_menu'), () => setOpen({ kind: 'menu' }))}
              {round('hist-close', 'close', t('comune.chiudi'), () => router.back())}
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                minHeight: 48,
                paddingHorizontal: 4,
                borderBottomWidth: 1,
                borderBottomColor: text ? c.blue : c.line,
              }}
            >
              <Ic name="search" color={c.t3} />
              <TextInput
                testID="hist-search"
                accessibilityLabel={t('pomodoro.st_cerca')}
                value={text}
                onChangeText={setText}
                placeholder={t('pomodoro.st_cerca')}
                placeholderTextColor={c.t3}
                autoCorrect={false}
                returnKeyType="search"
                style={{
                  flex: 1,
                  color: c.t,
                  fontSize: 16.5,
                  fontWeight: '500',
                  // with no height of its own the iPhone writes the placeholder too low and cuts it
                  height: 46,
                  paddingVertical: 0,
                }}
              />
              {text ? (
                <IconBtn
                  testID="hist-search-clear"
                  icon="close"
                  label={t('pomodoro.storico_azzera')}
                  onPress={() => setText('')}
                />
              ) : null}
              <IconBtn
                testID="hist-filter"
                icon="filter"
                label={t('pomodoro.st_filtro')}
                color={nFilters ? c.blue : c.t2}
                onPress={() => setOpen({ kind: 'filter' })}
              >
                {nFilters ? (
                  <Text
                    testID="hist-filter-count"
                    style={{ color: c.blue, fontSize: 14, fontWeight: '800' }}
                  >
                    {nFilters}
                  </Text>
                ) : null}
              </IconBtn>
            </View>
            <LineTabs
              testID="hist-view"
              value={view}
              onChange={setView}
              options={[
                ['list', t('pomodoro.st_lista')],
                ['day', t('pomodoro.st_giorno')],
                ['week', t('pomodoro.st_settimana')],
                ['month', t('pomodoro.st_mese')],
                ['projects', t('pomodoro.st_progetti')],
              ]}
            />
            {chips.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ flexGrow: 0 }}
                contentContainerStyle={{
                  alignItems: 'center',
                  gap: 18,
                  paddingTop: 4,
                  paddingHorizontal: 4,
                }}
              >
                {chips.map((k) => (
                  <Pressable
                    key={k.key}
                    testID={`chip-${k.key}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('pomodoro.st_togli', { nome: k.label })}
                    onPress={k.off}
                    style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7 }}
                  >
                    {k.color ? (
                      <Dot color={k.color} />
                    ) : (
                      <Ic name="calendar" color={c.blue} size={14} />
                    )}
                    <Text style={{ color: c.t, fontSize: 14, fontWeight: '700' }}>{k.label}</Text>
                    <Ic name="close" color={c.t3} size={11} width={3} />
                  </Pressable>
                ))}
                {chips.length > 1 ? (
                  <TextBtn
                    testID="hist-reset"
                    tone="blue"
                    size={14}
                    label={t('pomodoro.storico_azzera')}
                    onPress={() => {
                      setText('');
                      setFilters(NO_FILTERS);
                    }}
                  />
                ) : null}
              </ScrollView>
            ) : null}
            {/* opened from a project: its Pomodoro starts from here, in every view */}
            {scope ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 4,
                  borderBottomWidth: 1,
                  borderBottomColor: c.line,
                }}
              >
                <View style={{ flex: 1 }}>
                  <TextBtn
                    testID="hist-go"
                    tone="blue"
                    icon="play"
                    size={15.5}
                    label={
                      todo
                        ? t('pomodoro.avvia_minuti', { d: lengthText(todo * 60) })
                        : t('pomodoro.avvia_su_questo')
                    }
                    onPress={() => {
                      haptic.tap();
                      // back to the pages with the bar: the Pomodoro is one of them
                      router.dismissTo({
                        pathname: '/pomodoro',
                        params: {
                          project: scope,
                          ...(todo ? { min: String(todo) } : {}),
                          auto: '1',
                        },
                      });
                    }}
                    style={{ minHeight: 50 }}
                  />
                </View>
                {todo ? (
                  <TextBtn
                    testID="hist-did"
                    size={15.5}
                    label={t('progetti.daily_gia_fatto')}
                    onPress={() =>
                      setOpen({
                        kind: 'new',
                        first: lastMinutes(new Date(), today, scope, todo),
                        justDone: true,
                        fromTimer: false,
                      })
                    }
                    style={{ minHeight: 50 }}
                  />
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </View>

      <WritingScroll
        key={mode}
        testID="hist-list"
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingTop: 4,
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 24,
        }}
      >
        {body()}
      </WritingScroll>

      {picked ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 8,
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 10,
            borderTopWidth: 1,
            borderTopColor: c.line,
            backgroundColor: c.sheet,
          }}
        >
          <TextBtn
            testID="pick-delete"
            tone="red"
            label={t('comune.elimina')}
            disabled={!nPicked}
            onPress={() => setOpen({ kind: 'delete', ids: [...picked] })}
          />
          <Text style={{ color: c.t3, fontSize: 13, fontWeight: '600' }}>
            {nPicked ? lengthText(total(all.filter((s) => picked.has(s.uuid)))) : ''}
          </Text>
          <TextBtn
            testID="pick-edit"
            tone="blue"
            label={
              nPicked > 1
                ? t('pomodoro.st_modifica_n', { n: nPicked })
                : t('pomodoro.st_modifica_1')
            }
            disabled={!nPicked}
            onPress={editPicked}
          />
        </View>
      ) : null}

      <HistSheet
        visible={!!open}
        locked={held}
        onDismiss={after.onDismiss}
        overlay={picker}
        onClose={() => {
          if (open?.kind === 'many') setPicked(null);
          close();
        }}
      >
        {sheet()}
      </HistSheet>
      {open ? null : picker}
      {toast}
    </View>
  );
}
