import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { Alert, AppState, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { localToday } from '@/features/tasks/groups';
import {
  addDaysIso,
  addMonths,
  dayOfMonth,
  mondayOf,
  monthOf,
  weekdayOf,
  yearOf,
} from '@/features/planner/dates';
import { getState, setState } from '@/core/sync/engine';
import type { EventView } from '@/features/planner/events';
import type { Priority, Routine } from '@/features/planner/repo';
import { SmartBar, SmartReport, type SmartNote } from '@/features/planner/SmartBar';
import { PriorityStrip, PrioritySheet } from '@/features/planner/DayBar';
import { SideFabs } from '@/features/planner/SideFabs';
import { DayPager } from '@/features/planner/DayPager';
import {
  DAYS_SHOWN,
  MonthPopup,
  PlannerTopbar,
  ViewMenu,
  viewName,
  type PlannerView,
} from '@/features/planner/Topbar';
import { EventWeek } from '@/features/planner/EventWeek';
import { SectionWords, WORDS_H } from '@/features/planner/SectionWords';
import { ProjectsSection } from '@/features/planner/ProjectsSection';
import { SECTIONS, type Section } from '@/features/planner/scope';
import { dayProjects } from '@/features/planner/dayProjects';
import { smartEvent, smartParse, type SmartParsed } from '@/features/planner/smart';
import {
  smartAsk,
  smartKeepNumber,
  smartRewrite,
  type SmartChoice,
} from '@/features/planner/smartAsk';
import { SmartAskSheet } from '@/features/planner/SmartAskSheet';
import { SmartPendingStore, type SmartPendingItem } from '@/features/planner/smartPending';
import { cancelAsk, scheduleAsk } from '@/features/planner/smartPendingNotify';
import { RoutineBar, routineBlocks } from '@/features/planner/DayExtras';
import { LineIcon } from '@/features/planner/PlannerIcons';

import { addDays, dayProgress, isoWeekday } from '@/features/habits/logic';
import { SearchSheet } from '@/features/planner/SearchSheet';
import { ArmSheet } from '@/features/planner/ArmSheet';
import {
  armedFromCategory,
  armedFromRoutine,
  armedMinutes,
  type Armed,
} from '@/features/planner/armed';
import { CategoryTray } from '@/features/planner/CategoryTray';
import { askRemove, RoutineBlockSheet } from '@/features/planner/RoutineBlockSheet';
import { RoutineEdit } from '@/features/planner/RoutineEdit';
import { routineCards, type RoutineCard } from '@/features/planner/routineFacts';
import { RoutineTray } from '@/features/planner/RoutineTray';
import { TRAY_H } from '@/features/planner/Tray';
import type { Habit, HabitLog } from '@/features/habits/logic';
import { PillNotices } from '@/features/planner/PillNotices';
import { EventSheet, type SheetTarget } from '@/features/planner/EventSheet';
import {
  AgendaList,
  BandEvent,
  DayGrid,
  dayTitle,
  useNowMinutes,
} from '@/features/planner/PlannerParts';
import { minutesOf, timeOf, type EventInput } from '@/features/planner/model';
import { planTools } from '@/features/planner/planTools';
import { weekPhraseId } from '@/features/planner/phrases';
import { MonthScene } from '@/features/planner/ambient/MonthScene';
import { WeatherScene } from '@/features/planner/ambient/WeatherScene';
import { wxSceneInput } from '@/features/planner/ambient/wxScene';
import { ambientOpacity } from '@/features/planner/ambient/scene';
import { longHex, plannerTheme } from '@/features/planner/plannerTheme';
import { MonthAgenda } from '@/features/planner/Views';
import { MonthRoll, MonthsSwitch } from '@/features/planner/MonthRoll';
import {
  asMonthsSeen,
  DiaryDays,
  firstDay,
  lastDay,
  monthIndex,
  type MonthsSeen,
} from '@/features/planner/monthsLogic';
import { SelectBar } from '@/features/planner/SelectBar';
import { canSwap, changeAll, movedDays, shiftedView } from '@/features/planner/bulk';
import { ZOOMS, isBand, windowHalfSpan } from '@/features/planner/layout';
import { haptic } from '@/ui/motion';
import { useZoomEngine } from '@/features/planner/zoomEngine';
import { WxIcon, WxPopup } from '@/features/planner/WeatherUi';
import { useWeather } from '@/features/planner/useWeather';
import { wxIconName, type WxCtx } from '@/features/planner/weather';
import { ZoomDial } from '@/features/planner/ZoomDial';

/** Le viste di ogni sezione; la prima è quella da cui parte. */
const VIEWS: Record<Section, readonly PlannerView[]> = {
  calendar: ['month', 'week', 'day'],
  planner: ['day', 'days'],
  projects: [],
};
const SECTION_KEY = 'planner_section';
const DAYS_KEY = 'planner_days';
const MONTHS_KEY = 'calendar_months';
/** davanti al gruppo: l'uid del blocco che fa le veci di una routine chiusa */
const FOLDED = 'routine-';
const isFolded = (ev: EventView) => ev.uid.startsWith(FOLDED);

/**
 * Una pagina, tre sezioni (`SectionWords`): il Calendario mostra solo gli eventi (mese, settimana, giorno); il Planner è la
 * giornata con abitudini, routine e progetti, un giorno o tre affiancati, e ci si vedono anche gli eventi del calendario, in
 * bianco; Progetti è il calendario dei progetti. Di chi è un evento lo dice scope.ts.
 */
export default function PlannerScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, height: screenH } = useWindowDimensions();
  const {
    services,
    version,
    changed,
    uiStyle,
    plannerSettings,
    updatePlannerSettings,
    authState,
    account,
    reminders,
    updateReminders,
  } = useApp();
  const userId = authState?.status === 'signedIn' ? authState.user.id : 0;
  const userName = authState?.status === 'signedIn' ? authState.user.username : '';
  // sempre lo stesso finché non cambia l'aspetto: i mesi disegnati si ridisegnano solo quando serve
  const { palette, contrast_level: contrast } = plannerSettings;
  const pt = useMemo(
    () => plannerTheme(uiStyle, th, palette, contrast),
    [uiStyle, th, palette, contrast],
  );
  const today = localToday();
  const weather = useWeather();
  const [wxDate, setWxDate] = useState<string | null>(null);
  // il meteo si ricarica ogni volta che si apre il planner (al massimo ogni 10 minuti)
  const loadWeather = weather.load;
  useEffect(() => {
    void loadWeather();
  }, [loadWeather]);
  const [date, setDate] = useState(today);
  // l'ultima sezione aperta la ricorda il telefono; la prima volta è il calendario, dal mese
  const state = services?.db ?? null;
  const [section, setSection] = useState<Section>('calendar');
  const [mode, setModeRaw] = useState<PlannerView>('month');
  const [months, setMonths] = useState<MonthsSeen>(1);
  const [read, setRead] = useState(false);
  if (state && !read) {
    setRead(true);
    const kept = getState(state, SECTION_KEY);
    const s = SECTIONS.find((x) => x === kept) ?? 'calendar';
    setSection(s);
    setMonths(asMonthsSeen(getState(state, MONTHS_KEY)));
    setModeRaw(
      s === 'planner' && getState(state, DAYS_KEY) === '1' ? 'days' : (VIEWS[s][0] ?? 'day'),
    );
  }
  const setMode = (v: PlannerView) => {
    finishPicking();
    setModeRaw(v);
    if (state && section === 'planner') setState(state, DAYS_KEY, v === 'days' ? '1' : '0');
  };
  // opened from the calendar widget's + (type) or microphone (speak): today, day view, the smart bar ready
  const { smart: smartParam, new: newParam } = useLocalSearchParams<{
    smart?: string;
    new?: string;
  }>();
  const [wake, setWake] = useState<'type' | 'mic' | null>(null);
  const [seenSmart, setSeenSmart] = useState<string | undefined>(undefined);
  if (smartParam !== seenSmart) {
    setSeenSmart(smartParam);
    if (smartParam === 'type' || smartParam === 'mic') {
      // dal widget si scrive un evento: nel calendario, a meno di essere già nel planner
      if (section === 'projects') setSection('calendar');
      setModeRaw('day');
      setDate(localToday());
      setWake(smartParam);
    }
  }
  useEffect(() => {
    // the link is used once: the next tap on the widget works again
    if (smartParam) router.setParams({ smart: undefined });
  }, [smartParam, router]);
  const [note, setNote] = useState<SmartNote | null>(null);
  const [unclear, setUnclear] = useState(false);
  const noteSeq = useRef(0);
  // le frasi della barra che aspettano una risposta (data o ora?): restano anche se l'app si chiude
  const db = services?.db;
  const pendingStore = useMemo(() => (db ? new SmartPendingStore(db) : null), [db]);
  // `pendingTick` cresce a ogni cambiamento della coda (e quando l'app torna davanti): la coda si rilegge
  const [pendingTick, setPendingTick] = useState(0);
  const [laterAt, setLaterAt] = useState(-1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pending = useMemo(() => pendingStore?.list() ?? [], [pendingStore, pendingTick]);
  const askLater = laterAt === pendingTick;
  useEffect(() => {
    // ogni volta che l'app torna davanti la domanda si riapre
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setPendingTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  const [searching, setSearching] = useState(false);
  const [viewMenu, setViewMenu] = useState<number | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [prioOpen, setPrioOpen] = useState(false);
  // la selezione: si comincia tenendo premuto un evento (o dal tastino dell'orologio, per anticipare e posticipare)
  const [picks, setPicks] = useState<Record<string, EventView> | null>(null);
  /** di quanto si stanno spostando quelli scelti (minuti): si vede subito, si salva uscendo */
  const [shift, setShift] = useState(0);
  const [pickingDay, setPickingDay] = useState(false);
  const stopPicking = () => {
    setPicks(null);
    setShift(0);
    setPickingDay(false);
  };
  const [monthsOpen, setMonthsOpen] = useState(false);
  const [agendaFrom, setAgendaFrom] = useState<string | null>(null);
  const [topH, setTopH] = useState(0);
  const [barH, setBarH] = useState(0);
  // cosa mettere in agenda: i dati si leggono solo all'apertura del foglio; poi la voce scelta resta «armata»
  const [arming, setArming] = useState<{
    habits: Habit[];
    logs: HabitLog[];
  } | null>(null);
  // l'elenco dei progetti del giorno, aperto sotto il suo tastino
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [armed, setArmed] = useState<Armed | null>(null);
  // le routine: il mezzo foglio sotto la giornata, quella che si cambia, e quella toccata in un giorno
  const [tray, setTray] = useState<
    { kind: 'routine'; placed: { name: string; time: string } | null } | { kind: 'category' } | null
  >(null);
  const [routineEdit, setRoutineEdit] = useState<{ card: RoutineCard | null } | null>(null);
  const [routineBlock, setRoutineBlock] = useState<{ group: string; day: string } | null>(null);
  // dopo una scelta il foglio sparisce subito (senza la discesa), alla riapertura torna a salire
  const [armPicked, setArmPicked] = useState(false);
  const [sheet, setSheet] = useState<{ key: number; target: SheetTarget } | null>(null);
  // i progetti a cui si può collegare un evento: letti una volta per foglio aperto
  const sheetKey = sheet?.key;
  const sheetProjects = useMemo(
    () => (sheetKey === undefined ? [] : (services?.projects?.all() ?? [])),
    [sheetKey, services],
  );
  const sheetPlan = useMemo(
    () => (sheetKey === undefined || !services?.plan ? undefined : planTools(services.plan)),
    [sheetKey, services],
  );
  /** il telefono ha detto di no: il permesso si dà dalle sue impostazioni */
  const told = (ok: boolean) => {
    if (!ok) Alert.alert(t('app.promemoria_t'), t('app.promemoria_negato'));
  };
  const zoom = plannerSettings.zoom;
  // un evento tenuto in mano e trascinato: la pagina non scorre né si pizzica finché non lo si lascia
  const [dragging, setDragging] = useState(false);
  // lo zoom come quello del sito: la densità è un valore solo sul thread dell'interfaccia (vedi `useZoomEngine`)
  const zoomer = useZoomEngine({
    zoom,
    save: (z) => updatePlannerSettings?.({ zoom: z }),
    enabled: !dragging,
    // un errore dentro il gesto non chiude l'app: lo dice, e basta una foto di questo avviso per capire dov'era
    onError: (message) => Alert.alert('Zoom', message),
  });
  const { step, pinching } = zoomer;
  const scroller = zoomer.scrollRef;
  const viewH = useRef(0);
  const agendaView = step === 'agenda';

  const repo = services?.planner ?? null;
  const weekStart = useMemo(() => mondayOf(date), [date]);
  // la frase e l'affermazione della settimana: stesse del sito (si calcolano, non si salvano)
  const quote = t(`planner.fr_${weekPhraseId('quotes', weekStart, userId)}`);
  const pillsRepo = services?.pills ?? null;
  const week = useMemo(() => {
    const m = mondayOf(date);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(m, i));
  }, [date]);

  // nel calendario si vedono solo gli eventi; nel planner tutto
  const only = section === 'calendar' ? ('calendar' as const) : undefined;
  // il calendario delle cose del planner nasce la prima volta che la pagina si apre con i dati arrivati dal sito
  useEffect(() => {
    if (repo?.ensurePlannerCalendar()) changed();
  }, [repo, version, changed]);
  const own = useMemo(() => {
    void version;
    return section === 'planner' ? repo?.plannerCalendars() : undefined;
  }, [repo, version, section]);
  const { events, calendars, categories, priorities, routines, weekNo } = useMemo(() => {
    void version;
    if (!repo) {
      return {
        events: [] as EventView[],
        calendars: [],
        categories: [],
        priorities: [] as Priority[],
        routines: [] as Routine[],
        weekNo: 1,
      };
    }
    return {
      events: mode === 'day' ? repo.visibleEventsInRange(date, date, only) : [],
      calendars: repo.calendars(),
      categories: repo.categories(),
      priorities: repo.priorities(date),
      routines: repo.routines(),
      weekNo: repo.weekNumber(week[0]!, plannerSettings),
    };
  }, [repo, version, date, week, mode, plannerSettings, only]);

  // la settimana e l'elenco del mese chiedono da sé gli eventi che servono
  const load = useCallback(
    (from: string, to: string) => (repo ? repo.visibleEventsInRange(from, to, only) : []),
    [repo, only],
  );
  // i giorni di un mese che hanno qualcosa scritto nel diario (il segnalibro nella casella)
  const diary = services?.diary;
  const diaryDays = useMemo(() => {
    void version;
    return new DiaryDays((month) => diary?.month(month).days ?? {});
  }, [diary, version]);

  // le pastiglie la cui ora è passata e nessuno ha risposto (solo nella vista giorno, come sul sito)
  const dueDoses = useMemo(() => {
    void version;
    return pillsRepo ? pillsRepo.due() : [];
  }, [pillsRepo, version]);

  // l'anello delle abitudini di oggi e i progetti del giorno (i due tastini sul bordo destro)
  const { ringProgress, projectsOfDay } = useMemo(() => {
    void version;
    if (!services || section !== 'planner') return { ringProgress: 0, projectsOfDay: [] };
    const habits = services.habits?.list() ?? [];
    const logs = new Map<string, HabitLog>();
    for (const l of services.habits?.logsBetween(date, date) ?? [])
      logs.set(`${l.habit_uuid}|${l.log_date}`, l);
    return {
      ringProgress: dayProgress(habits, date, logs, today).pct,
      projectsOfDay: dayProjects({
        toDo: services.plan?.toDo(date) ?? [],
        projects: services.projects?.all() ?? [],
        events: repo?.eventsInRange(date, date) ?? [],
      }),
    };
  }, [services, repo, version, date, today, section]);

  // un cambio di giorno fatto strisciando tiene la pagina all'altezza a cui era (come sul sito)
  const keepScroll = useRef(false);
  const swipeY = useRef<number | null>(null);
  // la pagina vicina che diventa quella di adesso riparte dall'altezza di prima, prima che si veda
  useLayoutEffect(() => {
    if (swipeY.current === null) return;
    scroller.current?.scrollTo({ y: swipeY.current, animated: false });
    swipeY.current = null;
  }, [date, scroller]);
  // le altezze della barra in alto e della fascia di ogni giorno disegnato (anche le pagine vicine): quando una
  // pagina vicina diventa quella di adesso non rifà il suo layout, quindi le misure si ricordano per giorno
  const sizes = useRef<Record<string, { top: number; bar: number }>>({});
  const shownDate = useRef(date);
  const measured = (d: string, key: 'top' | 'bar', h: number) => {
    const s = (sizes.current[d] ??= { top: 0, bar: 0 });
    s[key] = h;
    if (d !== shownDate.current) return;
    if (key === 'top') setTopH(h);
    else setBarH(h);
  };
  useLayoutEffect(() => {
    shownDate.current = date;
    const s = sizes.current[date];
    if (s) {
      setTopH(s.top);
      setBarH(s.bar);
    }
    for (const k of Object.keys(sizes.current))
      if (Math.abs(Date.parse(k) - Date.parse(date)) > (DAYS_SHOWN + 1) * 86_400_000)
        delete sizes.current[k];
  }, [date]);
  // la griglia delle ore è in pagina: nasce passando dal mese, dalla settimana o dai progetti al giorno
  const hours = section !== 'projects' && (mode === 'day' || mode === 'days') ? mode : null;
  useEffect(() => {
    if (keepScroll.current) {
      keepScroll.current = false;
      return;
    }
    // all'apertura: si parte un'ora prima di adesso (o dalle 6 se non è oggi)
    const d = new Date();
    const startMin =
      date === today
        ? Math.max(0, d.getHours() * 60 + d.getMinutes() - 60)
        : plannerSettings.day_start_hour * 60;
    scroller.current?.scrollTo({ y: startMin * zoomer.getPpm(), animated: false });
    // solo quando cambia il giorno mostrato, o quando la griglia compare
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, hours]);
  // tre giorni affiancati non hanno la forma a lista: si parte dalle ore
  const chooseZoom = zoomer.choose;
  useEffect(() => {
    if (hours === 'days' && agendaView && !pinching) chooseZoom('h1');
  }, [hours, agendaView, pinching, chooseZoom]);

  const now = useNowMinutes(true);
  const open = useCallback(
    (ev: EventView) => setSheet({ key: Date.now(), target: { mode: 'edit', view: ev } }),
    [setSheet],
  );
  const openNew = useCallback(
    (target: SheetTarget) => setSheet({ key: Date.now(), target }),
    [setSheet],
  );
  const newDone = useRef<string | undefined>(undefined);
  useEffect(() => {
    // the widget's + opens the new event popup for today, once
    if (!newParam) {
      newDone.current = undefined;
      return;
    }
    if (newDone.current === newParam) return;
    newDone.current = newParam;
    const day = localToday();
    setSection((s) => (s === 'projects' ? 'calendar' : s));
    setModeRaw('day');
    setDate(day);
    openNew({ mode: 'new', date: day });
    router.setParams({ new: undefined });
  }, [newParam, openNew, router]);
  const pickMonths = (n: MonthsSeen) => {
    setMonths(n);
    if (state) setState(state, MONTHS_KEY, String(n));
  };
  const toDay = (d: string) => {
    setDate(d);
    setModeRaw('day');
  };
  /** Cambia sezione: ognuna si apre dalla sua prima vista, il giorno resta quello che si guardava. */
  const goSection = (s: Section) => {
    finishPicking();
    setSection(s);
    if (state) setState(state, SECTION_KEY, s);
    if (s !== 'projects')
      setModeRaw(
        s === 'planner' && state && getState(state, DAYS_KEY) === '1' ? 'days' : VIEWS[s][0]!,
      );
    setViewMenu(null);
    setMonthOpen(false);
    setMonthsOpen(false);
    setAgendaFrom(null);
    setProjectsOpen(false);
    setArmed(null);
    setTray(null);
  };
  const moveEvent = useCallback(
    (ev: EventView, startMin: number) => {
      const moved = isFolded(ev)
        ? repo?.moveRoutineBlock(
            repo.eventsInRange(ev.date, ev.date).filter((e) => e.routineGroup === ev.routineGroup),
            startMin,
          )
        : repo?.moveTo(ev, startMin);
      if (moved) changed();
    },
    [repo, changed],
  );
  const toggle = useCallback(
    (ev: EventView) => {
      repo?.toggleDone(ev);
      changed();
    },
    [repo, changed],
  );

  if (!repo) return null;
  /** Dalla frase letta all'evento: lo crea, va al suo giorno e mostra cosa ha capito. */
  const smartCreate = (parsed: SmartParsed) => {
    const book = services?.book ?? null;
    const input = smartEvent(parsed, repo.eventsInRange(parsed.date, parsed.date));
    // quello che si scrive nel planner resta nel planner
    const uuid = repo.create(
      section === 'planner' ? { ...input, calendarUuid: repo.plannerCalendar() } : input,
    );
    if (book && parsed.guests.length)
      book.setGuests(
        uuid,
        parsed.guests.map((g) => ({ email: g.email, name: g.name })),
      );
    changed();
    // dal mese e dalla settimana si resta lì, sul periodo dell'evento
    setDate(parsed.date);
    setNote({
      key: (noteSeq.current += 1),
      parsed,
      start: input.start ?? '',
      end: input.end ?? '',
      when: dayTitle(t, parsed.date),
      onOpen: () => {
        const view = repo.eventsInRange(parsed.date, parsed.date).find((v) => v.uuid === uuid);
        if (view) open(view);
      },
    });
  };
  const smartSubmit = (text: string): boolean => {
    const book = services?.book ?? null;
    const ctx = { today, focusDate: date, contacts: book?.contacts() };
    const parsed = smartParse(text, ctx);
    if (!parsed.title) {
      setUnclear(true);
      return false;
    }
    setUnclear(false);
    // «19 doccia»: giorno o ora? Si chiede, e intanto la frase aspetta in coda (anche a app chiusa)
    const ask = pendingStore ? smartAsk(text, ctx) : null;
    if (pendingStore && ask) {
      const item = pendingStore.add(text, date);
      setPendingTick((n) => n + 1);
      void scheduleAsk(item.id, {
        channel: t('app.promemoria_t'),
        title: t('planner.smart_attesa_t'),
        body: t('planner.smart_attesa_b', { frase: text, n: ask.n }),
      });
      return true;
    }
    smartCreate(parsed);
    return true;
  };
  // la prima frase in coda che ha ancora qualcosa da chiedere (null = niente da chiedere)
  const asked = askLater || sheet ? [] : pending;
  let asking: SmartPendingItem | null = null;
  let askNow: ReturnType<typeof smartAsk> = null;
  for (const item of asked) {
    const found = smartAsk(item.text, { today, focusDate: item.focusDate });
    if (found) {
      asking = item;
      askNow = found;
      break;
    }
  }
  const askCtx = asking ? { today, focusDate: asking.focusDate } : null;
  const answerAsk = (c: SmartChoice) => {
    if (!asking || !askCtx || !askNow || !pendingStore) return;
    const contacts = services?.book?.contacts();
    const finish = (parsed: SmartParsed) => {
      pendingStore.remove(asking.id);
      void cancelAsk(asking.id);
      setPendingTick((n) => n + 1);
      smartCreate(parsed);
    };
    if (c === 'text') return finish(smartKeepNumber(asking.text, askNow, { ...askCtx, contacts }));
    const text = smartRewrite(asking.text, askNow, c);
    if (smartAsk(text, askCtx)) {
      // c'è un altro numero da chiarire: la stessa frase torna in coda riscritta
      pendingStore.setText(asking.id, text);
      setPendingTick((n) => n + 1);
      return;
    }
    finish(smartParse(text, { ...askCtx, contacts }));
  };
  const blocks = routineBlocks(events, routines);
  const closed = new Set(blocks.filter((b) => b.collapsed).map((b) => b.group));
  const shown = events.filter((e) => !(e.routineGroup && closed.has(e.routineGroup)));
  const bands = shown.filter(isBand);
  const grid = shown.filter((e) => !isBand(e));
  const openArm = () => {
    if (!services) return;
    const monday = addDays(date, -(isoWeekday(date) - 1));
    setArmPicked(false);
    setArming({
      habits: services.habits.list(),
      logs: services.habits.logsBetween(monday, addDays(monday, 6)),
    });
  };
  // un tastino già armato si ritocca per posarlo; altrimenti apre l'elenco da cui scegliere
  const armTap = () => {
    setTray(null);
    if (armed?.kind === 'habit') setArmed(null);
    else openArm();
  };
  // si disarma uscendo dalla vista giorno (o entrando nella lista): non c'è più una griglia dove appoggiarlo
  if (armed && (mode !== 'day' || agendaView)) setArmed(null);
  if (projectsOpen && mode !== 'day') setProjectsOpen(false);
  if (tray && (mode !== 'day' || agendaView)) setTray(null);
  const cardOf = (uuid: string | null | undefined) =>
    routineCards(repo.routines(), repo.routineItems(), repo.routineStarts()).find(
      (c) => c.routine.uuid === uuid,
    ) ?? null;
  const toggleTray = (kind: 'routine' | 'category') => {
    setArmed(null);
    setProjectsOpen(false);
    setTray(tray?.kind === kind ? null : kind === 'routine' ? { kind, placed: null } : { kind });
  };
  /** posa quello che è scelto; una routine lascia aperto il suo foglio, per metterne un'altra */
  const placeArmed = (
    a: Exclude<Armed, { kind: 'category' }>,
    d: string,
    at: string,
    min: number,
  ) => {
    if (a.kind === 'routine') {
      repo.insertRoutine(a.uuid, d, at);
      setTray({ kind: 'routine', placed: { name: a.name, time: at } });
    } else repo.placeLinked(a, d, at, min);
    setArmed(null);
    haptic.tap();
    changed();
  };
  /** il tocco su un punto libero della griglia: con un attrezzo armato si posa lì, altrimenti si apre il foglio */
  const tapGrid = (d: string, minutes: number) => {
    const h = String(Math.floor(minutes / 60)).padStart(2, '0');
    const m = String(minutes % 60).padStart(2, '0');
    if (armed && armed.kind !== 'category') {
      placeArmed(armed, d, `${h}:${m}`, armedMinutes(armed, ZOOMS[step].slotMin));
      return;
    }
    openNew({
      mode: 'new',
      date: d,
      start: `${h}:${m}`,
      category: armed?.kind === 'category' ? armed.uuid : undefined,
    });
  };
  /** tocco lungo + dito: il blocco si posa da `start` a `end` (come il rilascio del trascinamento sul sito) */
  const placeGrid = (d: string, start: number, end: number) => {
    if (picks) return;
    const startAt = timeOf(start);
    if (armed && armed.kind !== 'category') {
      placeArmed(armed, d, startAt, Math.max(1, end - start));
      return;
    }
    openNew({
      mode: 'new',
      date: d,
      start: startAt,
      end: timeOf(Math.min(1439, end)),
      category: armed?.kind === 'category' ? armed.uuid : undefined,
    });
  };
  const inPlanner = section === 'planner';
  // i pezzi della routine toccata, riletti a ogni cambio (l'ora si sposta dal suo foglio)
  const blockPieces = routineBlock
    ? repo
        .eventsInRange(routineBlock.day, routineBlock.day)
        .filter((e) => e.routineGroup === routineBlock.group)
    : [];
  const picked = picks ? Object.values(picks) : [];
  // anche il blocco di una routine chiusa ha il segno, quando sono scelti i suoi passaggi
  const pickMarks: Record<string, true> | null = picks
    ? Object.fromEntries(
        picked.flatMap((e) => [
          [e.uid, true as const],
          ...(e.routineGroup ? [[`${FOLDED}${e.routineGroup}`, true as const] as const] : []),
        ]),
      )
    : null;
  /** sceglie o toglie un evento; il primo apre la selezione. Una routine chiusa vale tutti i suoi passaggi */
  const pickEvent = (ev: EventView) => {
    setArmed(null);
    setTray(null);
    setProjectsOpen(false);
    if (isFolded(ev)) {
      pickMany(
        repo.eventsInRange(ev.date, ev.date).filter((e) => e.routineGroup === ev.routineGroup),
      );
      return;
    }
    haptic.tap();
    setPicks((cur) => {
      const next = { ...cur };
      if (next[ev.uid]) delete next[ev.uid];
      else next[ev.uid] = ev;
      return next;
    });
  };
  const pickMany = (list: EventView[]) => {
    haptic.tap();
    setPicks((cur) => {
      const next = { ...cur };
      const all = list.every((e) => next[e.uid]);
      for (const e of list) {
        if (all) delete next[e.uid];
        else next[e.uid] = e;
      }
      return next;
    });
  };
  /** un evento scelto si vede già al suo nuovo orario */
  const live = (e: EventView) => (picks?.[e.uid] ? shiftedView(e, shift) : e);
  const shiftOf = (e: EventView) => {
    const v = shiftedView(e, shift);
    return v === e ? {} : { start: v.start, end: v.end };
  };
  /** cambia quelli scelti (con il nuovo orario, se si stavano anticipando) e chiude la selezione */
  const changePicked = (changes: (e: EventView) => Partial<EventInput> | null) => {
    const n = changeAll(repo, services?.book, picked, (e) => {
      const c = changes(e);
      return c || shift ? { ...shiftOf(e), ...c } : null;
    });
    stopPicking();
    if (n.size) changed();
  };
  const finishPicking = () => {
    if (picks && shift) changePicked((e) => shiftOf(e));
    else if (picks) stopPicking();
  };
  const deletePicked = () => {
    const repeats = picked.some((e) => e.isOccurrence);
    Alert.alert(
      picked.length === 1
        ? t('planner.sel_elimina_uno')
        : t('planner.sel_elimina_n', { n: picked.length }),
      repeats ? t('planner.sel_ripetuti') : undefined,
      [
        { text: t('comune.annulla'), style: 'cancel' },
        {
          text: t('planner.elimina'),
          style: 'destructive',
          onPress: () => {
            for (const e of picked) repo.remove(e, 'one');
            stopPicking();
            changed();
          },
        },
      ],
    );
  };
  const firstPicked = picked
    .filter((e) => !e.allDay && !e.multiday)
    .sort((a, b) => a.date.localeCompare(b.date) || minutesOf(a.start) - minutesOf(b.start))[0];
  /** nel planner «tutti dopo le 10», il giorno del primo scelto; altrimenti tutto quello che si vede */
  const allLabel =
    inPlanner && firstPicked
      ? t('planner.sel_tutti_dopo', { ora: firstPicked.start })
      : t('planner.sel_tutti');
  const pickAll = () => {
    let list: EventView[];
    if (inPlanner) {
      const d = firstPicked?.date ?? date;
      list = partsOf(d).events.filter(
        (e) =>
          !firstPicked ||
          (!e.allDay && !e.multiday && minutesOf(e.start) >= minutesOf(firstPicked.start)),
      );
    } else {
      const m = monthIndex(date);
      const [from, to] =
        mode === 'month'
          ? [firstDay(m), lastDay(m + months - 1)]
          : mode === 'week'
            ? [week[0]!, week[6]!]
            : [date, date];
      list = load(from, to);
    }
    setPicks(Object.fromEntries(list.map((e) => [e.uid, e])));
  };
  const viewLabel = viewName(t, mode);
  const wxCtx: WxCtx | undefined =
    weather.wx?.enabled === true
      ? {
          wx: weather.wx,
          nowTemp: weather.wx.adesso?.temp ?? null,
          onOpen: setWxDate,
        }
      : undefined;
  // la scena racconta il tempo di *un* giorno: vale dove se ne guarda uno (non nel mese)
  const barTop = topH + barH;
  const wordsH = insets.top + WORDS_H;
  const agendaH = Math.round(screenH * 0.58);

  // gli eventi di un giorno, divisi come per quello scelto (la pagina vicina, durante lo scorrimento, ne disegna uno suo)
  const partsOf = (d: string) => {
    if (d === date && mode === 'day')
      return { events, blocks, shown, bands, grid: picks && shift ? grid.map(live) : grid };
    const ev = repo.visibleEventsInRange(d, d, only);
    const bl = routineBlocks(ev, routines);
    const shut = new Set(bl.filter((b) => b.collapsed).map((b) => b.group));
    const sh = ev.filter((e) => !(e.routineGroup && shut.has(e.routineGroup)));
    return {
      events: ev,
      blocks: bl,
      shown: sh,
      bands: sh.filter(isBand),
      grid: sh.filter((e) => !isBand(e)).map(live),
    };
  };
  // la barra in alto di un giorno: i dati (numero, nome del giorno, mese, meteo, settimana) sono di quel giorno
  const topbarOf = (d: string, cur: boolean) => {
    const wk = d === date ? week : Array.from({ length: 7 }, (_, i) => addDaysIso(mondayOf(d), i));
    const scene = mode === 'month' ? null : wxSceneInput(weather.wx, d, today, new Date());
    return (
      <PlannerTopbar
        pt={pt}
        // l'orologio del telefono sta già sopra le tre parole
        inset={-2}
        date={d}
        today={today}
        weekNo={d === date ? weekNo : repo.weekNumber(wk[0]!, plannerSettings)}
        week={wk}
        view={mode}
        viewLabel={viewLabel}
        letter={(userName || '?').slice(0, 1).toUpperCase()}
        affirmation={
          plannerSettings.show_affirmations && inPlanner
            ? t(`planner.fr_${weekPhraseId('affirmations', mondayOf(d), userId)}`)
            : null
        }
        weather={wxCtx}
        ambient={
          uiStyle === 'paper' && plannerSettings.ambient_enabled ? (
            <>
              <MonthScene
                month={monthOf(d)}
                opacity={ambientOpacity(plannerSettings.ambient_opacity)}
                page={pt.page}
                sky={!pt.dark}
                bare={scene !== null}
              />
              {scene ? <WeatherScene input={scene} /> : null}
            </>
          ) : null
        }
        onHeight={(h) => measured(d, 'top', h)}
        onViewPress={(x) => setViewMenu(x)}
        onToday={() => setDate(today)}
        onWeek={() => router.push({ pathname: '/planner-week', params: { date } })}
        onSettings={() => router.push('/planner-settings')}
        onAvatar={() => router.push('/account')}
        onSearch={() => setSearching(true)}
        onFilter={() => router.push('/planner-manage')}
        onMini={() => setMonthOpen(true)}
        monthsOpen={monthsOpen}
        months={<MonthsSwitch pt={pt} value={months} onChange={pickMonths} />}
        onMonthName={() => setMonthsOpen((v) => !v)}
        onMonthPick={(x) => {
          const delta = yearOf(x) * 12 + monthOf(x) - (yearOf(date) * 12 + monthOf(date));
          setDate(addMonths(date, delta));
          setMonthsOpen(false);
        }}
      />
    );
  };
  // la fascia sotto la barra (scrivi e priorità): sulla pagina vicina il campo è vuoto e le priorità sono le sue
  const dayBarOf = (d: string, cur: boolean) => (
    <View
      testID={cur ? 'day-bar' : undefined}
      onLayout={(e) => measured(d, 'bar', e.nativeEvent.layout.height)}
      style={{ paddingHorizontal: 12, paddingBottom: 6, backgroundColor: pt.page }}
    >
      <SmartBar
        pt={pt}
        onSubmit={smartSubmit}
        wake={cur ? wake : null}
        onWoken={() => setWake(null)}
      />
      {cur && unclear ? (
        <Text
          testID="smart-unclear"
          style={{ color: pt.ink2, fontSize: 12, textAlign: 'center', marginTop: 4 }}
        >
          {t('planner.non_ho_capito_cosa_scrivere')}
        </Text>
      ) : null}
      {inPlanner && mode === 'day' ? (
        <PriorityStrip
          pt={pt}
          items={d === date ? priorities : repo.priorities(d)}
          onToggle={(pos, text, done) => {
            repo.setPriority(d, pos, text, done);
            changed();
          }}
          onOpen={() => setPrioOpen(true)}
          onLists={() => router.push({ pathname: '/planner-week', params: { date: d } })}
        />
      ) : null}
    </View>
  );
  // le righe delle ore si disegnano solo attorno alla parte visibile (in minuti: la densità cambia sotto le dita)
  const half = windowHalfSpan(step === 'agenda' ? 'h3' : step, 900);
  const rowWindow = { from: zoomer.center - half, to: zoomer.center + half };
  /** la routine chiusa è un blocco solo, alla sua ora, come sul sito */
  const foldedOf = (dp: ReturnType<typeof partsOf>) =>
    dp.blocks
      .filter((b) => b.collapsed)
      .map((b): EventView => {
        const pieces = dp.events
          .filter((e) => e.routineGroup === b.group)
          .sort((x, y) => x.start.localeCompare(y.start))
          .map(live);
        return {
          ...pieces[0]!,
          uid: `${FOLDED}${b.group}`,
          title: b.name,
          start: pieces[0]!.start,
          end: pieces[pieces.length - 1]!.end,
          // è la routine intera, non il suo primo passaggio: niente casella
          habitUuid: null,
          type: 'event',
        };
      });
  const columnOf = (d: string) => {
    const dp = partsOf(d);
    return { bands: dp.bands, grid: [...dp.grid, ...foldedOf(dp)] };
  };
  /** il tastino di un blocco di progetto: il suo pomodoro parte subito, con la lunghezza solita di quel progetto */
  const startFocus = (ev: EventView) => {
    if (ev.projectUuid)
      router.push({ pathname: '/pomodoro', params: { project: ev.projectUuid, auto: 'pomo' } });
  };
  const openAny = (ev: EventView) =>
    isFolded(ev) ? setRoutineBlock({ group: ev.routineGroup!, day: ev.date }) : open(ev);
  const renderDays = (first: string, cur: boolean, startY: number) => {
    const list = Array.from({ length: DAYS_SHOWN }, (_, i) => addDaysIso(first, i));
    const gutter = 50;
    const colW = (width - gutter) / DAYS_SHOWN;
    const zoomStep = step === 'agenda' ? 'h1' : step;
    return (
      <View
        style={{ flex: 1 }}
        pointerEvents={cur ? 'auto' : 'none'}
        importantForAccessibility={cur ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!cur}
      >
        {topbarOf(first, cur)}
        {dayBarOf(first, cur)}
        <View
          style={{
            flexDirection: 'row',
            paddingLeft: gutter,
            borderBottomWidth: 0.5,
            borderBottomColor: pt.hair2,
          }}
        >
          {list.map((d) => {
            const wx = weather.wx?.enabled ? weather.wx.giorni[d] : undefined;
            const isToday = d === today;
            return (
              <View
                key={d}
                style={{
                  width: colW,
                  borderLeftWidth: 0.5,
                  borderLeftColor: pt.hair,
                  paddingHorizontal: 3,
                  paddingBottom: 4,
                  gap: 3,
                }}
              >
                <Pressable
                  testID={cur ? `days-head-${d}` : undefined}
                  accessibilityRole="button"
                  onPress={() => toDay(d)}
                  style={{
                    height: 32,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <Text
                    style={{
                      color: isToday ? pt.accentInk : pt.ink,
                      fontSize: 19,
                      fontWeight: '700',
                      fontFamily: pt.serif,
                    }}
                  >
                    {dayOfMonth(d)}
                  </Text>
                  <Text
                    style={{
                      color: isToday ? pt.accentInk : pt.ink3,
                      fontSize: 11,
                      fontWeight: '600',
                      textTransform: 'uppercase',
                      fontFamily: pt.sans,
                    }}
                  >
                    {t(`planner.gg_${weekdayOf(d)}`).slice(0, 3)}
                  </Text>
                  {wx ? (
                    <WxIcon
                      name={wxIconName(wx.icon, wx, isToday, new Date(), wx.tmax)}
                      size={13}
                      dark={pt.dark}
                    />
                  ) : null}
                </Pressable>
                {columnOf(d).bands.map((e) => (
                  <BandEvent
                    key={e.uid}
                    pt={pt}
                    categories={categories}
                    calendars={calendars}
                    own={own}
                    ev={e}
                    day={d}
                    onOpen={open}
                    onToggle={toggle}
                    onHold={pickEvent}
                    onPick={picks ? pickEvent : undefined}
                    picked={!!picks?.[e.uid]}
                  />
                ))}
              </View>
            );
          })}
        </View>
        <GestureDetector gesture={cur ? zoomer.gesture : zoomer.idle}>
          <Animated.ScrollView
            ref={cur ? scroller : undefined}
            testID={cur ? 'days-scroll' : undefined}
            scrollEnabled={cur && !dragging && !zoomer.pinching}
            contentOffset={cur ? undefined : { x: 0, y: startY }}
            scrollEventThrottle={16}
            onScroll={cur ? zoomer.onScroll : undefined}
            onLayout={
              cur
                ? (e) => {
                    viewH.current = e.nativeEvent.layout.height;
                    zoomer.setLayout(e.nativeEvent.layout.height, 0);
                  }
                : undefined
            }
            contentContainerStyle={{ paddingBottom: 120, flexDirection: 'row' }}
          >
            {list.map((d, i) => (
              <View
                key={d}
                testID={cur ? `days-col-${d}` : undefined}
                style={{
                  borderLeftWidth: i ? 0.5 : 0,
                  borderLeftColor: pt.hair2,
                }}
              >
                <DayGrid
                  gutter={i ? 0 : gutter}
                  air={1}
                  rows={rowWindow}
                  pinching={pinching}
                  ppm={zoomer.ppm}
                  pt={pt}
                  categories={categories}
                  calendars={calendars}
                  own={own}
                  day={d}
                  events={columnOf(d).grid}
                  zoom={zoomStep}
                  width={i ? colW : colW + gutter}
                  now={d === today ? now : null}
                  onOpen={openAny}
                  onToggle={toggle}
                  onHold={pickEvent}
                  onPick={picks ? pickEvent : undefined}
                  picks={pickMarks ?? undefined}
                  onFocus={startFocus}
                  onMove={moveEvent}
                  onDragActive={setDragging}
                  onEmptyTap={(minutes) => (picks ? undefined : tapGrid(d, minutes))}
                  onPlace={(start, end) => placeGrid(d, start, end)}
                />
              </View>
            ))}
          </Animated.ScrollView>
        </GestureDetector>
      </View>
    );
  };
  const renderDay = (d: string, cur: boolean, startY: number) => {
    const dp = partsOf(d);
    // nell'orario una routine chiusa è un blocco: la riga in alto serve a richiudere quelle aperte (e nell'elenco a tutte)
    const bars = inPlanner ? dp.blocks.filter((b) => agendaView || !b.collapsed) : [];
    return (
      <View
        style={{ flex: 1 }}
        pointerEvents={cur ? 'auto' : 'none'}
        importantForAccessibility={cur ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!cur}
      >
        {topbarOf(d, cur)}
        {dayBarOf(d, cur)}
        {/* nel calendario feste, compleanni e viaggi restano in cima mentre le ore scorrono */}
        {!inPlanner && dp.bands.length && !agendaView ? (
          <View style={{ gap: 4, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4 }}>
            {dp.bands.map((e) => (
              <BandEvent
                key={e.uid}
                pt={pt}
                categories={categories}
                calendars={calendars}
                own={own}
                ev={e}
                day={d}
                onOpen={open}
                onToggle={toggle}
                onHold={pickEvent}
                onPick={picks ? pickEvent : undefined}
                picked={!!picks?.[e.uid]}
              />
            ))}
          </View>
        ) : null}
        <GestureDetector gesture={cur ? zoomer.gesture : zoomer.idle}>
          <Animated.ScrollView
            ref={cur ? scroller : undefined}
            testID={cur ? 'day-scroll' : `day-scroll-${d}`}
            scrollEnabled={cur && !dragging && !zoomer.pinching}
            contentOffset={cur ? undefined : { x: 0, y: startY }}
            scrollEventThrottle={16}
            onScroll={cur ? zoomer.onScroll : undefined}
            onLayout={
              cur
                ? (e) => {
                    viewH.current = e.nativeEvent.layout.height;
                    zoomer.setLayout(e.nativeEvent.layout.height, null);
                  }
                : undefined
            }
            contentContainerStyle={{ paddingBottom: tray ? TRAY_H + 40 : 120 }}
          >
            {bars.length ? (
              <View style={{ gap: 4, paddingHorizontal: 10, paddingTop: 8 }}>
                {bars.map((b) => (
                  <RoutineBar
                    key={b.group}
                    pt={pt}
                    block={b}
                    onToggle={(x) => {
                      repo.setRoutineCollapsed(x.group, !x.collapsed);
                      changed();
                    }}
                    onDelete={() =>
                      askRemove(t, () => {
                        repo.removeRoutineBlock(b.group);
                        changed();
                      })
                    }
                  />
                ))}
              </View>
            ) : null}
            {inPlanner && dp.bands.length && !agendaView ? (
              <View style={{ gap: 4, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4 }}>
                {dp.bands.map((e) => (
                  <BandEvent
                    key={e.uid}
                    pt={pt}
                    categories={categories}
                    calendars={calendars}
                    own={own}
                    ev={e}
                    day={d}
                    onOpen={open}
                    onToggle={toggle}
                    onHold={pickEvent}
                    onPick={picks ? pickEvent : undefined}
                    picked={!!picks?.[e.uid]}
                  />
                ))}
              </View>
            ) : null}
            {agendaView ? (
              <AgendaList
                pt={pt}
                categories={categories}
                calendars={calendars}
                own={own}
                day={d}
                events={dp.shown}
                onOpen={open}
                onToggle={toggle}
                onHold={pickEvent}
                onPick={picks ? pickEvent : undefined}
                picks={pickMarks ?? undefined}
              />
            ) : (
              <View
                onLayout={
                  cur ? (e) => zoomer.setLayout(viewH.current, e.nativeEvent.layout.y) : undefined
                }
              >
                <DayGrid
                  rows={rowWindow}
                  pinching={pinching}
                  ppm={zoomer.ppm}
                  pt={pt}
                  categories={categories}
                  calendars={calendars}
                  own={own}
                  day={d}
                  events={inPlanner ? [...dp.grid, ...foldedOf(dp)] : dp.grid}
                  weather={mode === 'day' ? wxCtx : undefined}
                  zoom={step}
                  width={width}
                  now={d === today ? now : null}
                  onOpen={openAny}
                  onToggle={toggle}
                  onHold={pickEvent}
                  onPick={picks ? pickEvent : undefined}
                  picks={pickMarks ?? undefined}
                  onFocus={startFocus}
                  onMove={moveEvent}
                  onDragActive={setDragging}
                  onEmptyTap={(minutes) => (picks ? undefined : tapGrid(d, minutes))}
                  tool={
                    armed
                      ? {
                          color: armed.color,
                          name: armed.name,
                          icon: armed.icon,
                          fixed:
                            armed.kind === 'habit' || armed.kind === 'routine'
                              ? armedMinutes(armed, ZOOMS[step].slotMin)
                              : null,
                          steps: armed.kind === 'routine' ? armed.steps : undefined,
                        }
                      : undefined
                  }
                  onPlace={(start, end) => placeGrid(d, start, end)}
                />
              </View>
            )}
            {!dp.events.length && !agendaView ? (
              <Text
                testID="day-empty"
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 160,
                  alignSelf: 'center',
                  color: pt.ink3,
                  fontSize: 14,
                  fontFamily: pt.sans,
                }}
              >
                {t('planner.questo_giorno_e_vuoto')}
              </Text>
            ) : null}
          </Animated.ScrollView>
        </GestureDetector>
      </View>
    );
  };

  const words = (
    <SectionWords
      pt={pt}
      inset={insets.top}
      value={section}
      onChange={goSection}
      onAgain={() => {
        if (agendaFrom) setAgendaFrom(null);
        else if (section === 'calendar') setModeRaw('month');
        else if (inPlanner) setDate(today);
      }}
    />
  );
  if (section === 'projects')
    return (
      <View style={{ flex: 1, backgroundColor: pt.page }}>
        <ProjectsSection under={wordsH} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>{words}</View>
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: pt.page }}>
      {words}
      <View style={{ flex: 1 }}>
        {mode === 'day' || mode === 'days' ? (
          <DayPager
            key={mode}
            date={date}
            width={width}
            span={mode === 'days' ? DAYS_SHOWN : 1}
            enabled={!dragging && !pinching && !agendaFrom}
            scrollY={zoomer.getScrollY}
            onStep={(delta, y) => {
              keepScroll.current = true;
              swipeY.current = y;
              setDate((d) => addDaysIso(d, mode === 'days' ? delta * DAYS_SHOWN : delta));
            }}
            render={mode === 'days' ? renderDays : renderDay}
          />
        ) : (
          <>
            <View style={{ display: agendaFrom ? 'none' : 'flex' }}>
              {topbarOf(date, true)}
              {dayBarOf(date, true)}
            </View>
            <View
              style={{
                flex: 1,
                marginBottom: agendaFrom ? agendaH : 0,
                paddingTop: agendaFrom ? 6 : 0,
              }}
            >
              {mode === 'week' ? (
                <EventWeek
                  pt={pt}
                  categories={categories}
                  calendars={calendars}
                  date={date}
                  today={today}
                  version={version}
                  load={load}
                  bottomPad={picks ? 230 : 90}
                  weather={wxCtx}
                  onStep={(w) => setDate((d) => addDaysIso(d, 7 * w))}
                  onPickDay={toDay}
                  onOpen={open}
                  onHold={pickEvent}
                  picks={pickMarks}
                  onCreate={(d) =>
                    picks ? undefined : openNew({ mode: 'new', date: d, start: '09:00' })
                  }
                />
              ) : (
                <MonthRoll
                  pt={pt}
                  categories={categories}
                  calendars={calendars}
                  per={months}
                  date={date}
                  today={today}
                  version={version}
                  load={load}
                  diary={diaryDays.of}
                  bottomPad={agendaFrom ? 6 : picks ? 230 : 96}
                  pullHidden={!!agendaFrom || !!picks}
                  picks={pickMarks}
                  onPickDay={(d, list) => {
                    if (picks) return pickMany(list);
                    if (agendaFrom) {
                      setAgendaFrom(null);
                      return;
                    }
                    toDay(d);
                  }}
                  onHold={pickEvent}
                  onOpenDiary={(d) => router.push({ pathname: '/diary', params: { data: d } })}
                  // il giorno scelto segue i mesi: oggi se si torna al suo mese, altrimenti il primo
                  onMonth={(first) =>
                    setDate(first.slice(0, 7) === today.slice(0, 7) ? today : first)
                  }
                  onOpenMonth={(first) => {
                    pickMonths(1);
                    setDate(first.slice(0, 7) === today.slice(0, 7) ? today : first);
                  }}
                  onName={() => setMonthsOpen((v) => !v)}
                  onPull={() => {
                    const first = `${date.slice(0, 7)}-01`;
                    setAgendaFrom(today.slice(0, 7) === date.slice(0, 7) ? today : first);
                  }}
                />
              )}
            </View>
          </>
        )}

        {plannerSettings.show_motivational && inPlanner && !tray ? (
          <Text
            testID="week-quote"
            numberOfLines={3}
            style={{
              color: pt.ink2,
              fontSize: 14,
              lineHeight: 19,
              fontStyle: pt.style === 'standard' ? 'normal' : 'italic',
              fontFamily: pt.serif,
              textAlign: 'center',
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderTopWidth: 0.5,
              borderTopColor: pt.hair,
              backgroundColor: pt.page,
            }}
          >
            {quote}
          </Text>
        ) : null}

        {(mode === 'day' || mode === 'days') && (pinching || (agendaView && mode === 'day')) ? (
          <ZoomDial
            pt={pt}
            step={step}
            top={barTop + 6}
            right={inPlanner && mode === 'day' ? 56 : 12}
            onPick={(z) => zoomer.choose(z)}
          />
        ) : null}

        {inPlanner && mode === 'day' && !picks ? (
          <SideFabs
            pt={pt}
            top={barTop + 6}
            open={plannerSettings.fabs_open}
            progress={ringProgress}
            projectsLeft={projectsOfDay.filter((x) => x.left > 0).length}
            projects={projectsOpen ? projectsOfDay : null}
            // dalla barra al «+», meno l'anello e i tre tastini sopra l'elenco e la barra delle schede
            room={screenH - wordsH - barTop - 84 - 190 - 116}
            onPickProject={(a) => {
              haptic.tap();
              setProjectsOpen(false);
              setArmed(a);
            }}
            shiftOn={!!picks}
            onToggle={() => updatePlannerSettings?.({ fabs_open: !plannerSettings.fabs_open })}
            armed={armed}
            onDisarm={() => setArmed(null)}
            onRing={armTap}
            tray={tray?.kind ?? null}
            onRoutine={() => toggleTray('routine')}
            onCategory={() => toggleTray('category')}
            onProjects={() => {
              setTray(null);
              if (armed?.kind === 'project') setArmed(null);
              else setProjectsOpen((v) => !v);
            }}
            onShift={() => (picks ? finishPicking() : setPicks({}))}
          />
        ) : null}

        {picks || tray ? null : (
          <Pressable
            testID="planner-add"
            accessibilityRole="button"
            accessibilityLabel={t('planner.nuovo_evento')}
            onPress={() => {
              const d = new Date();
              const start =
                date === today
                  ? `${String(Math.min(23, d.getHours() + (d.getMinutes() > 30 ? 1 : 0))).padStart(2, '0')}:${d.getMinutes() > 0 && d.getMinutes() <= 30 ? '30' : '00'}`
                  : '09:00';
              setSheet({ key: Date.now(), target: { mode: 'new', date, start } });
            }}
            style={({ pressed }) => ({
              position: 'absolute',
              right: 14,
              bottom: inPlanner ? 54 : 14,
              width: 54,
              height: 54,
              borderRadius: 27,
              backgroundColor: pt.accent,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow:
                pt.style === 'paper'
                  ? '0 6px 18px rgba(76,70,63,.22)'
                  : `0 6px 20px ${pt.dark ? 'rgba(10,132,255,.45)' : 'rgba(0,122,255,.38)'}`,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            })}
          >
            <LineIcon name="plus" color={pt.onAccent} size={26} />
          </Pressable>
        )}

        {inPlanner && mode === 'day' ? (
          <PillNotices
            doses={dueDoses}
            today={today}
            pt={pt}
            bottom={18}
            onAnswer={(uuid, status) => {
              pillsRepo?.setStatus(uuid, status);
              changed();
            }}
            onAnswerAll={(uuids) => {
              pillsRepo?.markAll(uuids, 'on_time');
              changed();
            }}
            onReview={() => router.navigate('/pills')}
          />
        ) : null}

        {mode === 'month' && agendaFrom ? (
          <MonthAgenda
            pt={pt}
            categories={categories}
            calendars={calendars}
            from={agendaFrom}
            today={today}
            version={version}
            height={agendaH}
            load={load}
            onOpen={open}
            onGoDay={(d) => {
              setAgendaFrom(null);
              toDay(d);
            }}
            onClose={() => setAgendaFrom(null)}
          />
        ) : null}

        <SmartReport pt={pt} note={note} onHide={() => setNote(null)} />
        {asking && askNow ? (
          <SmartAskSheet
            pt={pt}
            phrase={asking.text}
            ask={askNow}
            labels={{
              date: t('planner.smart_come_data', { giorno: dayTitle(t, askNow.dateIso) }),
              time: t('planner.smart_come_ora', {
                ora: `${String(askNow.n).padStart(2, '0')}:00`,
                giorno:
                  asking.focusDate === today
                    ? t('comune.oggi').toLowerCase()
                    : dayTitle(t, asking.focusDate),
              }),
            }}
            onChoose={answerAsk}
            onLater={() => setLaterAt(pendingTick)}
          />
        ) : null}

        {viewMenu !== null ? (
          <ViewMenu
            pt={pt}
            left={viewMenu}
            top={45}
            view={mode}
            views={VIEWS[section]}
            onPick={(v) => {
              setMode(v);
              setViewMenu(null);
              setMonthsOpen(false);
              setAgendaFrom(null);
            }}
            onClose={() => setViewMenu(null)}
          />
        ) : null}
        {monthOpen ? (
          <MonthPopup
            pt={pt}
            top={topH + 6}
            date={date}
            today={today}
            onPick={(d) => {
              setDate(d);
              setMonthOpen(false);
            }}
            onMonth={(delta) => setDate(addMonths(date, delta))}
            onClose={() => setMonthOpen(false)}
          />
        ) : null}
        {prioOpen ? (
          <PrioritySheet
            pt={pt}
            date={date}
            items={priorities}
            onSave={(pos, text, done) => {
              repo.setPriority(date, pos, text, done);
              changed();
            }}
            onClose={() => setPrioOpen(false)}
          />
        ) : null}
        {picks ? (
          <SelectBar
            pt={pt}
            inPlanner={inPlanner}
            picked={picked}
            shift={shift}
            onShift={setShift}
            allLabel={allLabel}
            onAll={pickAll}
            onDone={finishPicking}
            onDays={(n) => changePicked((e) => movedDays(e, n))}
            onPickDay={() => setPickingDay(true)}
            calendars={repo.realCalendars().filter((c) => c.role !== 'study')}
            onCalendar={(uuid) => changePicked(() => ({ calendarUuid: uuid }))}
            categories={categories}
            onCategory={(uuid) => changePicked(() => ({ categoryUuid: uuid, color: null }))}
            onSwap={() => {
              const main = calendars.find((c) => c.is_default)?.uuid ?? null;
              const own = repo.plannerCalendar();
              changePicked((e) =>
                !inPlanner
                  ? { calendarUuid: own }
                  : canSwap(e)
                    ? { calendarUuid: main, type: 'event' }
                    : null,
              );
            }}
            onTick={() => {
              // chi si stava anche spostando ha una riga nuova: si spunta quella
              const ids = shift ? changeAll(repo, services?.book, picked, shiftOf) : null;
              for (const e of picked) {
                const id = ids?.get(e.uid);
                const now = id ? repo.eventsInRange(e.date, e.date).find((v) => v.uuid === id) : e;
                if (now && !now.done) repo.toggleDone(now);
              }
              stopPicking();
              changed();
            }}
            onDelete={deletePicked}
          />
        ) : null}
        {pickingDay ? (
          <MonthPopup
            pt={pt}
            top={topH + 6}
            date={date}
            today={today}
            onPick={(d) => {
              const from = picked.map((e) => e.date).sort()[0] ?? d;
              const days = Math.round((Date.parse(d) - Date.parse(from)) / 86_400_000);
              changePicked((e) => movedDays(e, days));
              setDate(d);
            }}
            onMonth={(delta) => setDate(addMonths(date, delta))}
            onClose={() => setPickingDay(false)}
          />
        ) : null}

        {tray?.kind === 'category' ? (
          <CategoryTray
            page={pt}
            categories={[...categories].sort((a, b) =>
              a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
            )}
            chosen={armed?.kind === 'category' ? armed.uuid : null}
            short={screenH < 740}
            onChoose={(c) =>
              setArmed(
                armed?.uuid === c.uuid ? null : armedFromCategory(c, longHex(c.color, pt.accent)),
              )
            }
            onManage={() => router.push('/planner-manage?view=categories')}
            onClose={() => toggleTray('category')}
          />
        ) : null}
        {tray?.kind === 'routine' ? (
          <RoutineTray
            page={pt}
            cards={routineCards(routines, repo.routineItems(), repo.routineStarts())}
            chosen={armed?.kind === 'routine' ? armed.uuid : null}
            placed={tray.placed}
            short={screenH < 740}
            onChoose={(c) => setArmed(armedFromRoutine(c))}
            onEdit={(card) => setRoutineEdit({ card })}
            onClose={() => toggleTray('routine')}
          />
        ) : null}
        {blockPieces.length ? (
          <RoutineBlockSheet
            page={pt}
            name={
              routines.find((r) => r.uuid === blockPieces[0]!.routineUuid)?.name ??
              blockPieces[0]!.title
            }
            pieces={blockPieces}
            onChange={
              routines.some((r) => r.uuid === blockPieces[0]!.routineUuid)
                ? () => {
                    setRoutineEdit({ card: cardOf(blockPieces[0]!.routineUuid) });
                    setRoutineBlock(null);
                  }
                : null
            }
            onMove={(m) => {
              if (repo.moveRoutineBlock(blockPieces, m)) changed();
            }}
            onOpenSteps={() => {
              repo.setRoutineCollapsed(routineBlock!.group, false);
              toDay(routineBlock!.day);
              setRoutineBlock(null);
              changed();
            }}
            onRemove={() => {
              repo.removeRoutineBlock(routineBlock!.group);
              setRoutineBlock(null);
              changed();
            }}
            onClose={() => setRoutineBlock(null)}
          />
        ) : null}
        {routineEdit ? (
          <RoutineEdit
            page={pt}
            repo={repo}
            today={today}
            card={routineEdit.card}
            onClose={() => setRoutineEdit(null)}
            onSaved={(uuid) => {
              setRoutineEdit(null);
              changed();
              // dal mezzo foglio: quella salvata è già scelta, si tocca l'ora
              const card = tray?.kind === 'routine' ? cardOf(uuid) : null;
              setArmed(card?.steps.length ? armedFromRoutine(card) : null);
            }}
          />
        ) : null}

        <ArmSheet
          visible={arming !== null}
          pt={pt}
          date={date}
          habits={arming?.habits ?? []}
          logs={arming?.logs ?? []}
          onClose={() => setArming(null)}
          instantClose={armPicked}
          onArm={(a) => {
            setArmPicked(true);
            setArmed(a);
            setArming(null);
          }}
        />

        {wxDate && weather.wx?.enabled ? (
          <WxPopup
            pt={pt}
            wx={weather.wx}
            date={wxDate}
            today={today}
            title={(d) => dayTitle(t, d)}
            onDate={setWxDate}
            places={weather.places}
            onPreview={(pl) => weather.preview(pl.lat, pl.lon, pl.nome)}
            onOff={() => {
              setWxDate(null);
              void weather.disable();
            }}
            onClose={() => setWxDate(null)}
          />
        ) : null}

        <SearchSheet
          visible={searching}
          repo={repo}
          only={only}
          pt={pt}
          today={today}
          categories={categories}
          onClose={() => setSearching(false)}
          onPick={(d, start) => {
            setSearching(false);
            toDay(d);
            // se l'evento ha un'ora, la griglia scorre fin lì (un'ora prima, come sul sito)
            if (start) {
              const [hh, mm] = start.split(':').map(Number);
              const startMin = Math.max(0, hh! * 60 + mm! - 60);
              setTimeout(
                () => scroller.current?.scrollTo({ y: startMin * zoomer.getPpm(), animated: true }),
                320,
              );
            }
          }}
        />
        {sheet ? (
          <EventSheet
            key={sheet.key}
            pt={pt}
            repo={repo}
            book={services?.book}
            places={account}
            lang={i18n.language}
            defaultNotify={plannerSettings.default_notify}
            calendars={calendars}
            categories={categories}
            projects={sheetProjects}
            onCreateProject={(name, parent) => {
              const id = services?.projects.create({ name, parent }) ?? null;
              if (id) changed();
              return id;
            }}
            target={sheet.target}
            inPlanner={inPlanner}
            today={today}
            plan={sheetPlan}
            onTurnOnReminders={
              reminders?.events
                ? undefined
                : () => void updateReminders?.({ events: true }).then(told)
            }
            onClose={() => setSheet(null)}
            onChanged={changed}
          />
        ) : null}
      </View>
    </View>
  );
}
