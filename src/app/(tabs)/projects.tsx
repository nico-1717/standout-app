import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Dimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { localToday, visibleTasks } from '@/features/tasks/groups';
import { WritingAnimatedScroll } from '@/ui/keyboard';
import { DockHost, TopHost } from '@/ui/floatingDock';
import { addDays } from '@/features/plan/days';
import type { CalPage } from '@/features/plan/cal/api';
import { Calendar } from '@/features/plan/cal/Calendar';
import { tints, weekdayOf, weekMinutes } from '@/features/pomodoro/pageLogic';
import { daysText } from '@/features/pomodoro/repeatText';
import { RepeatWindow } from '@/features/pomodoro/RepeatWindow';
import { TrackerTab } from '@/features/tracker/TrackerTab';
import {
  PageNames,
  ProjectTop,
  SearchHead,
  SearchResults,
  searchByName,
} from '@/features/projects/PjHead';
import { FirstPage, type Anchor } from '@/features/projects/FirstPage';
import { Family, isDone } from '@/features/projects/family';
import { StarWindow } from '@/features/projects/StarWindow';
import { OptionsSheet } from '@/features/projects/OptionsSheet';
import { DropZones, DropZonesContext } from '@/features/projects/DropZones';
import { ProjectHead, type HeadData } from '@/features/projects/ProjectHead';
import { MenuWindow, type DeckLink, type MenuPage } from '@/features/projects/MenuWindow';
import { NoteTasksSheet, type NoteTab } from '@/features/projects/NoteTasksSheet';
import { SWAP_MS } from '@/features/projects/PopWindow';
import { NewProject } from '@/features/projects/NewProject';
import { RowDialogs, type RowAction } from '@/features/projects/RowDialogs';
import { SWATCHES } from '@/features/projects/look';
import { DeckLinkSheet } from '@/features/flashcards/DeckLinkSheet';
import { langName } from '@/features/languages/langs';
import {
  PageMovesContext,
  ScrollBridgeContext,
  PageMoves,
  type ScrollBridge,
} from '@/features/projects/ScrollBridge';
import { SevenDays } from '@/features/projects/SevenDays';
import { SubProjects } from '@/features/projects/SubProjects';
import {
  ancestors,
  byId,
  childrenOf,
  flatten,
  subtreeIds,
  type Project,
} from '@/features/projects/logic';
import type { ProjectOptions } from '@/features/projects/options';
import type { StatusSnapshot } from '@/features/projects/repo';

type AllTab = 'list' | 'cal';
type ProjectTab = 'list' | 'cal' | 'tracker';
const toProjectTab = (pp: string | undefined): ProjectTab =>
  pp === 'tracker' ? pp : pp === 'cal' || pp === 'plan' ? 'cal' : 'list';

/**
 * Progetti (progetti.php): in alto «Tutti» e i progetti principali come schede. «Tutti» mostra l'elenco (preferiti e
 * progetti con la barra di avanzamento) o il calendario con le penne; un progetto mostra la sua scheda grande e sotto
 * Elenco (i sotto-progetti), Calendario e Tracker. I tre puntini aprono colore, date, nota, attività, spostamento, eliminazione.
 */
const NO_WEEKS: number[] = new Array<number>(12).fill(0);
/** how long a project just completed stays before it hides (ms) */
const LINGER_MS = 4000;

export default function ProjectsScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { services, version, changed, account } = useApp();
  const params = useLocalSearchParams<{ id?: string; view?: string; pp?: string }>();

  const [sel, setSel] = useState<string | null>(typeof params.id === 'string' ? params.id : null);
  const [allTab, setAllTab] = useState<AllTab>(params.view === 'cal' ? 'cal' : 'list');
  const [projectTab, setProjectTab] = useState<ProjectTab>(toProjectTab(params.pp));
  /** the menu of the three dots: undefined = closed, null = its first page */
  const [menu, setMenu] = useState<MenuPage | undefined>(undefined);
  const [note, setNote] = useState<NoteTab | null>(null);
  const [linking, setLinking] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [pageAction, setPageAction] = useState<RowAction>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [star, setStar] = useState<Anchor | null>(null);
  const [query, setQuery] = useState('');
  /** the «New project» page: inside whom, and the name already written */
  const [making, setMaking] = useState<{ parent: string | null; name: string } | null>(null);
  // the first page starts from the project opened last
  const [last, setLast] = useState<string | null>(null);
  /** the windows of the calendar that are open, one over the other */
  const [calPages, setCalPages] = useState<CalPage[]>([]);
  /** where the page starts under its top, and how high the screen is */
  const [pageTop, setPageTop] = useState(100);
  const [screenH, setScreenH] = useState(() => Dimensions.get('window').height - 84);
  const [collapsedState, setCollapsedState] = useState<Set<string> | null>(null);
  // un progetto appena completato resta in vista qualche secondo prima di nascondersi (se i completati sono nascosti)
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const lingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swap = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (lingerTimer.current) clearTimeout(lingerTimer.current);
      if (swap.current) clearTimeout(swap.current);
    },
    [],
  );
  // lo stato di prima dei figli, per tornare indietro quando si toglie «completato»
  const snapshots = useRef(new Map<string, StatusSnapshot[]>());
  // la pagina scorre da sola ai bordi mentre una riga è in mano, e sta ferma sotto il dito
  const scroller = useRef<ScrollViewInstance>(null);
  /** where the list of the sub-projects starts */
  const listTop = useRef(0);
  const [held, setHeld] = useState(false);
  // i posti dove si può lasciare una riga trascinata: briciole e pastiglie dei progetti principali
  const [zones] = useState(() => new DropZones());
  /** how the page moves: the calendar follows it */
  const [moves] = useState(() => new PageMoves());
  /** where the calendar's part of the first page starts */
  const [calTop, setCalTop] = useState(60);
  const bridge = useMemo<ScrollBridge>(
    () => ({
      offset: () => moves.offset,
      scrollTo: (y, animated = false) => scroller.current?.scrollTo({ y, animated }),
      lock: setHeld,
    }),
    [moves],
  );

  // un collegamento da un'altra pagina («apri questo progetto») cambia la scheda aperta
  const [seenId, setSeenId] = useState(params.id);
  if (params.id !== seenId) {
    setSeenId(params.id);
    if (typeof params.id === 'string') {
      setSel(params.id);
      setProjectTab(toProjectTab(params.pp));
    }
  }

  // and so does a link to the calendar of all the projects
  const [seenView, setSeenView] = useState(params.view);
  if (params.view !== seenView) {
    setSeenView(params.view);
    if (params.view === 'cal') {
      setSel(null);
      setAllTab('cal');
    }
  }

  const data = useMemo(() => {
    void version;
    if (!services) return null;
    const toDo = services.plan?.toDo(localToday()) ?? [];
    return {
      all: services.projects.all(),
      opts: services.projectOptions.read(),
      totals: services.projects.totals(),
      worked: services.projects.worked(),
      savedBranches: services.projectOptions.collapsed(),
      subView: services.projectOptions.subView(),
      weeks: services.projects.weeks(localToday()),
      days: services.projects.lastDays(localToday()),
      favourites: services.projects.favourites(),
      lastWorked: services.projects.lastWorked(),
      today: new Map(toDo.filter((d) => d.left > 0).map((d) => [d.project, d.left])),
      todayDone: new Set(toDo.filter((d) => d.left <= 0).map((d) => d.project)),
      running: services.pomodoro?.active() ?? null,
      decks: services.flashcards?.projectDecks() ?? new Map<string, string>(),
    };
  }, [services, version]);
  if (!services || !data) return null;
  const { all, opts, totals } = data;
  const repo = services.projects;

  const me = sel ? (all.find((p) => p.uuid === sel) ?? null) : null;
  const crumbs = me ? ancestors(byId(all), me.uuid) : [];

  /** what it repeats, and what was done this week */
  const repeat = (me && services.plan?.repeats().find((r) => r.project === me.uuid)) || null;

  const family = new Family(all);
  const today = localToday();
  const children = me ? childrenOf(all, me.uuid) : [];
  const runningAbove = new Set(
    data.running?.project_uuid
      ? ancestors(byId(all), data.running.project_uuid).map((x) => x.uuid)
      : [],
  );
  const tasksLeft = me
    ? visibleTasks(services.tasks?.ofProject(me.uuid) ?? [], today).filter((x) => !x.is_done).length
    : 0;

  const parents = new Set(
    all.filter((p) => all.some((c) => c.parent_uuid === p.uuid)).map((p) => p.uuid),
  );
  const collapsed: Set<string> =
    collapsedState ??
    (opts.ricorda_rami && data.savedBranches
      ? data.savedBranches
      : // the branches of the open project start open, the ones inside them closed
        new Set([...parents].filter((id) => !me || family.get(id)?.parent_uuid !== me.uuid)));
  const setCollapsed = (next: Set<string>) => {
    setCollapsedState(next);
    if (opts.ricorda_rami) services.projectOptions.saveCollapsed(next);
  };
  const treeOpts = {
    keep: lingering,
    showCompleted: opts.completati,
    onlyWorked: opts.solo_attivi ? data.worked : null,
    order: opts.ordine,
  };
  /** the first projects are always by name: the order one chooses is for the sub-projects */
  const rootOpts = { ...treeOpts, order: 'alfabetico' as const, collapsed: parents };
  /** the projects of the same level in the order of the list: a swipe on the wave goes to them */
  const brothers = me
    ? flatten(all, {
        ...(crumbs.length ? treeOpts : rootOpts),
        // the open one is there even when the done ones are hidden
        keep: new Set([...lingering, me.uuid]),
        collapsed: parents,
        root: me.parent_uuid && family.get(me.parent_uuid) ? me.parent_uuid : null,
      }).map((r) => r.project)
    : [];
  const roots = flatten(all, rootOpts);
  const favourites = data.favourites.flatMap((id) => family.get(id) ?? []);
  const from = last ?? data.lastWorked;
  const found = searchByName(all, totals, query);
  const searching = query.trim() !== '';

  const setOpt = (patch: Partial<ProjectOptions>) => {
    services.projectOptions.write(patch);
    changed();
  };
  /** un sotto-progetto nuovo si deve vedere: il ramo si apre */
  const unfold = (parent: string) => {
    if (!collapsed.has(parent)) return;
    const n = new Set(collapsed);
    n.delete(parent);
    setCollapsed(n);
  };
  const create = (name: string, parent: string) => {
    if (!repo.create({ name, parent, position: 'last' })) return false;
    unfold(parent);
    changed();
    return true;
  };
  const cycle = (uuid: string) => {
    const r = repo.cycleStatus(uuid, snapshots.current.get(uuid));
    if (r && !opts.completati) {
      const ids = subtreeIds(all, uuid);
      if (r.status === 'completed') {
        setLingering((cur) => new Set([...cur, ...ids]));
        if (lingerTimer.current) clearTimeout(lingerTimer.current);
        lingerTimer.current = setTimeout(() => setLingering(new Set()), LINGER_MS);
      } else {
        setLingering((cur) => new Set([...cur].filter((x) => !ids.includes(x))));
      }
    }
    if (r) {
      if (r.status === 'completed') snapshots.current.set(uuid, r.snapshot);
      else snapshots.current.delete(uuid);
    }
    changed();
  };
  const open = (uuid: string) => {
    setSel(uuid);
    setLast(uuid);
    setQuery('');
    setStar(null);
    setOrdering(false);
    if (!opts.ricorda_rami) setCollapsedState(null);
    setProjectTab('list');
    scroller.current?.scrollTo({ y: 0, animated: false });
  };
  /** from the wave: another project of the same level, on the same tab */
  const brother = (uuid: string) => {
    setSel(uuid);
    setLast(uuid);
    setOrdering(false);
    if (!opts.ricorda_rami) setCollapsedState(null);
  };
  const headOf = (r: Project): HeadData => ({
    weeks: data.weeks.get(r.uuid) ?? NO_WEEKS,
    kids: family.children(r.uuid),
    running:
      data.running && (data.running.project_uuid === r.uuid || runningAbove.has(r.uuid))
        ? data.running
        : null,
    todayDone: data.todayDone.has(r.uuid),
  });
  const home = () => {
    setSel(null);
    scroller.current?.scrollTo({ y: 0, animated: false });
  };
  /** the Pomodoro starts at once, for the minutes still to do today */
  const focus = (uuid: string) => {
    const min = data.today.get(uuid);
    setStar(null);
    router.push({
      pathname: '/pomodoro',
      params: { project: uuid, ...(min ? { min: String(Math.min(600, min)) } : {}), auto: '1' },
    });
  };
  /** done or not, with one tap: the status in the middle («planned») is skipped */
  const toggleDone = (uuid: string) => {
    const p = family.get(uuid);
    if (!p) return;
    const want = !isDone(p);
    for (let i = 0; i < 3 && isDone(repo.get(uuid)!) !== want; i++) cycle(uuid);
  };
  // the timer of a row, the time and «start» of the page open the pomodoros of that project, and from there one can start
  const history = (uuid: string, min?: number) =>
    router.push({
      pathname: '/pomodoro-history',
      params: { project: uuid, ...(min ? { min: String(Math.min(600, min)) } : {}) },
    });
  const edit = (patch: Parameters<typeof repo.update>[1]) => {
    if (!me) return;
    repo.update(me.uuid, patch);
    changed();
  };
  /** the window of the note and the tasks; opening the tasks turns them on for this project */
  const openNote = (tab: NoteTab) => {
    setNote(tab);
    if (tab === 'tasks' && me && !me.todo_enabled) edit({ todo_enabled: true });
  };
  /** closes the menu, then opens something else: on the iPhone two windows cannot swap at the same moment */
  const afterMenu = (next: () => void) => {
    setMenu(undefined);
    if (swap.current) clearTimeout(swap.current);
    swap.current = setTimeout(next, SWAP_MS);
  };
  const sevenDays = () => {
    if (!me || !repeat || !services.plan) return null;
    const day = weekdayOf(new Date(`${today}T12:00:00`).getTime());
    const { overrides: free, times } = services.plan.settings();
    return (
      <SevenDays
        repeat={repeat}
        done={repo.weekMinutes(me.uuid, today)}
        rest={repeat.week.map((_, i) => {
          const d = addDays(today, i - day);
          return free[d] === 0 || times.r.includes(d);
        })}
        day={day}
        today={today}
        color={me.color}
        onPress={() => setRepeating(true)}
      />
    );
  };

  /** its own deck, its own language, or those of the ones below: as on the website */
  const deckLink = (uuid: string): DeckLink => {
    const cards = services.flashcards;
    const deck = cards?.linkedDeck(uuid);
    if (cards && deck) return { kind: 'own', deck, name: cards.deck(deck)?.name ?? '' };
    const course = services.languages?.ofProject(uuid);
    if (course)
      return {
        kind: 'course',
        deck: course.uuid,
        name: langName(course.learn_lang, i18n.language === 'en' ? 'en' : 'it', false),
      };
    return subtreeIds(all, uuid).some((id) => data.decks.has(id)) ? { kind: 'below' } : null;
  };

  const showTags = opts.mostra_tag;

  /** the top of the page. With the calendar it is a part of it, and goes away while the months scroll */
  const top = me ? (
    <ProjectTop
      crumbs={crumbs}
      favourite={!!me.is_favorite}
      onHome={home}
      onOpen={open}
      onStar={() => {
        repo.update(me.uuid, { is_favorite: !me.is_favorite });
        changed();
      }}
      onMenu={() => setMenu(null)}
    />
  ) : (
    <SearchHead
      value={query}
      onChange={setQuery}
      onGo={() => {
        if (found[0]) open(found[0].uuid);
      }}
    />
  );
  const onCalendar = me ? projectTab === 'cal' : allTab === 'cal';

  return (
    <DropZonesContext.Provider value={zones}>
      <View
        style={{ flex: 1, backgroundColor: th.bg }}
        onLayout={(e) => setScreenH(e.nativeEvent.layout.height)}
      >
        {onCalendar ? null : top}
        <ScrollBridgeContext.Provider value={bridge}>
          <PageMovesContext.Provider value={moves}>
            <WritingAnimatedScroll
              ref={scroller}
              testID="proj-page"
              scrollEnabled={!held}
              onLayout={(e) => setPageTop(e.nativeEvent.layout.y)}
              scrollEventThrottle={16}
              onScroll={moves.onScroll}
              contentContainerStyle={{
                paddingTop: me || onCalendar ? 0 : 4,
                paddingBottom: insets.bottom + 90,
              }}
              keyboardShouldPersistTaps="handled"
            >
              {onCalendar ? top : null}
              {!me && searching ? (
                <SearchResults
                  list={found}
                  query={query}
                  family={family}
                  totals={totals}
                  onOpen={open}
                />
              ) : null}
              {!me ? (
                // while something is searched the page waits underneath, on the same project
                <View
                  style={searching ? { display: 'none' } : onCalendar ? { marginTop: 4 } : null}
                  onLayout={(e) => setCalTop(e.nativeEvent.layout.y)}
                >
                  <PageNames<AllTab>
                    testID="proj-all-tab"
                    value={allTab}
                    onChange={setAllTab}
                    items={[
                      { id: 'list', label: t('cal.elenco') },
                      { id: 'cal', label: t('cal.calendario') },
                    ]}
                  />
                  {allTab === 'list' ? (
                    <FirstPage
                      family={family}
                      roots={roots.map((r) => r.project)}
                      totals={totals}
                      weeks={data.weeks}
                      days={data.days}
                      favourites={favourites}
                      first={from ? family.root(from) : null}
                      onOpen={open}
                      onStart={focus}
                      onToggle={toggleDone}
                      onStar={setStar}
                      onNew={() => setMaking({ parent: null, name: '' })}
                    />
                  ) : (
                    <Calendar
                      root={null}
                      head={pageTop + calTop}
                      screen={screenH}
                      pages={calPages}
                      onPages={setCalPages}
                    />
                  )}
                </View>
              ) : (
                <>
                  <ProjectHead
                    key={me.parent_uuid ?? 'top'}
                    me={me}
                    row={brothers}
                    data={headOf}
                    totals={totals}
                    tasksLeft={tasksLeft}
                    today={today}
                    tab={projectTab}
                    onTab={setProjectTab}
                    onBrother={brother}
                    onOpen={open}
                    onMore={() => bridge.scrollTo(listTop.current - 40, true)}
                    onRename={(name) => {
                      repo.update(me.uuid, { name });
                      changed();
                    }}
                    onCycle={() => cycle(me.uuid)}
                    onHistory={() => history(me.uuid, data.today.get(me.uuid))}
                    onRunning={() => router.push('/pomodoro')}
                    onDate={(which) => setMenu(which)}
                    onTasks={() => openNote('tasks')}
                    onNote={() => openNote('note')}
                    seven={projectTab === 'list' ? sevenDays() : null}
                  />
                  {projectTab === 'cal' ? (
                    <Calendar
                      key={`cal-${me.uuid}`}
                      root={me.uuid}
                      head={pageTop}
                      screen={screenH}
                      pages={calPages}
                      onPages={setCalPages}
                    />
                  ) : null}
                  {projectTab === 'list' ? (
                    <View onLayout={(e) => (listTop.current = e.nativeEvent.layout.y)}>
                      <SubProjects
                        key={`sub-${me.uuid}`}
                        repo={repo}
                        all={all}
                        parent={me}
                        rows={flatten(all, { ...treeOpts, collapsed, root: me.uuid })}
                        collapsed={collapsed}
                        fading={lingering}
                        onFoldAll={(ids, collapse) => {
                          const n = new Set(collapsed);
                          for (const id of ids) {
                            if (collapse) n.add(id);
                            else n.delete(id);
                          }
                          setCollapsed(n);
                        }}
                        onToggleBranch={(uuid) => {
                          const n = new Set(collapsed);
                          if (n.has(uuid)) n.delete(uuid);
                          else n.add(uuid);
                          setCollapsed(n);
                        }}
                        swatches={SWATCHES}
                        onOptions={children.length ? () => setShowOptions(true) : undefined}
                        onOpen={(k) => open(k.uuid)}
                        onStart={(k) => history(k.uuid)}
                        onCycle={cycle}
                        onAdd={(name, parent) => create(name, parent ?? me.uuid)}
                        onNewPage={(parent, name) => setMaking({ parent, name })}
                        changed={changed}
                        totals={totals}
                        view={data.subView}
                        onView={(v) => {
                          services.projectOptions.setSubView(v);
                          changed();
                        }}
                        showTags={showTags}
                        canReorder={opts.ordine === 'manuale'}
                        decks={data.decks}
                        running={
                          data.running ? { session: data.running, above: runningAbove } : null
                        }
                        ordering={ordering}
                        onOrderDone={() => setOrdering(false)}
                      />
                    </View>
                  ) : null}
                  {projectTab === 'tracker' ? (
                    <View style={{ paddingTop: 14 }}>
                      <TrackerTab
                        key={me.uuid}
                        color={me.color}
                        repo={services.tracker}
                        project={me.uuid}
                        changed={changed}
                        aiTable={(text, request) => account.trackerAiTable(text, request)}
                      />
                    </View>
                  ) : null}
                </>
              )}
            </WritingAnimatedScroll>
          </PageMovesContext.Provider>
        </ScrollBridgeContext.Provider>

        {me && menu !== undefined ? (
          <MenuWindow
            me={me}
            first={menu}
            parent={crumbs[crumbs.length - 1] ?? null}
            deck={deckLink(me.uuid)}
            count={(deck, language) => {
              if (language) return services.languages?.count(deck) ?? { cards: 0, review: 0 };
              const s = services.games?.deckStats().get(deck);
              return { cards: s?.total ?? 0, review: s?.hard ?? 0 };
            }}
            canReorder={children.length > 1}
            today={today}
            onColor={(color) => edit({ color })}
            onFavourite={() => edit({ is_favorite: !me.is_favorite })}
            onDate={(which, day) =>
              edit(which === 'due' ? { due_date: day } : { target_date: day })
            }
            onTasks={services.tasks ? () => afterMenu(() => openNote('tasks')) : null}
            onNote={() => afterMenu(() => openNote('note'))}
            repeat={
              repeat
                ? {
                    days: daysText(repeat.week, t, i18n.language).replace(/^./, (x) =>
                      x.toUpperCase(),
                    ),
                    time: weekMinutes(repeat.week),
                  }
                : null
            }
            onRepeat={() => afterMenu(() => setRepeating(true))}
            onLinkDeck={() => {
              if (deckLink(me.uuid)?.kind === 'below' && !services.languages?.courses().length) {
                Alert.alert(t('progetti.deck_nei_figli'));
                return;
              }
              afterMenu(() => setLinking(true));
            }}
            onUnlinkDeck={() => {
              const link = deckLink(me.uuid);
              if (link?.kind === 'course') services.languages?.setProject(link.deck, null);
              else services.flashcards?.linkDeck(me.uuid, null);
              setMenu(undefined);
              changed();
            }}
            onOpenDeck={(id, language) =>
              afterMenu(() =>
                router.push({ pathname: language ? '/lang-course' : '/fc-deck', params: { id } }),
              )
            }
            onPlayDeck={(id, language) =>
              afterMenu(() =>
                router.push({
                  pathname: '/fc-setup',
                  params: language ? { course: id } : { preselect: id },
                }),
              )
            }
            onMove={() => afterMenu(() => setPageAction({ kind: 'move', id: me.uuid }))}
            onReorder={() => {
              setMenu(undefined);
              setProjectTab('list');
              if (opts.ordine !== 'manuale') setOpt({ ordine: 'manuale' });
              if (data.subView === 'grid') services.projectOptions.setSubView('list');
              setOrdering(true);
              changed();
            }}
            onDelete={() => afterMenu(() => setPageAction({ kind: 'delete', id: me.uuid }))}
            onClose={() => setMenu(undefined)}
          />
        ) : null}
        {me && note ? (
          <NoteTasksSheet
            me={me}
            tab={note}
            onTab={openNote}
            tasks={services.tasks ?? null}
            version={version}
            saveNote={(text) => repo.update(me.uuid, { notes: text })}
            changed={changed}
            onClose={() => {
              setNote(null);
              // no task was written: the line stays clean
              if (me.todo_enabled && !services.tasks?.ofProject(me.uuid).length)
                edit({ todo_enabled: false });
            }}
          />
        ) : null}
        {me && repeating && services.plan ? (
          <RepeatWindow
            start={{ kind: 'edit', project: me.uuid, all: true }}
            tint={tints(me.color)}
            solid
            today={today}
            projects={all}
            recent={[]}
            repeats={() => services.plan?.repeats() ?? []}
            lengthOf={() => 60}
            above={() => crumbs.map((x) => x.name).join(', ')}
            onSave={(id, week, until, skip) => {
              services.plan?.saveRepeat(id, week, until, skip);
              changed();
            }}
            onToday={() => undefined}
            onClose={() => setRepeating(false)}
          />
        ) : null}
        {me && linking && services.flashcards ? (
          <DeckLinkSheet
            repo={services.flashcards}
            languages={services.languages ?? null}
            below={deckLink(me.uuid)?.kind === 'below'}
            projects={all}
            project={me.uuid}
            changed={changed}
            onClose={() => setLinking(false)}
          />
        ) : null}
        <RowDialogs
          repo={repo}
          all={all}
          action={pageAction}
          onClose={() => setPageAction(null)}
          changed={() => {
            // the project that was open is gone: back to the one above
            if (me && !repo.get(me.uuid)) setSel(me.parent_uuid);
            changed();
          }}
        />
        {making ? (
          <NewProject
            parent={making.parent}
            name={making.name}
            all={all}
            repos={services}
            today={today}
            readPhoto={(photos) => account.projectPhoto(photos)}
            onSaved={(uuid) => {
              setMaking(null);
              // a project opens; a sub-project stays where one was
              if (making.parent) unfold(making.parent);
              else open(uuid);
              changed();
            }}
            onClose={() => setMaking(null)}
          />
        ) : null}
        {showOptions ? (
          <OptionsSheet opts={opts} onChange={setOpt} onClose={() => setShowOptions(false)} />
        ) : null}
        {star ? (
          <StarWindow
            from={star}
            favourites={favourites}
            all={all}
            family={family}
            today={data.today}
            onOpen={open}
            onStart={focus}
            onFavourite={(id, on) => {
              repo.update(id, { is_favorite: on });
              changed();
            }}
            onOrder={(ids) => {
              repo.orderFavourites(ids);
              changed();
            }}
            onClose={() => setStar(null)}
          />
        ) : null}
        <DockHost bottom={12} />
        <TopHost />
      </View>
    </DropZonesContext.Provider>
  );
}
