import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { BreakScene } from '@/features/pomodoro/BreakScene';
import { breakTipIndex } from '@/features/pomodoro/breakTips';
import { ChoiceSheet, useToast } from '@/features/pomodoro/ChoiceSheet';
import { endMs, newBreak } from '@/features/pomodoro/control';
import { addDays, monday } from '@/features/pomodoro/historyLogic';
import { Hourglass } from '@/features/pomodoro/Hourglass';
import {
  clock,
  elapsedSeconds,
  human,
  remainingSeconds,
  stamp,
  stampMs,
  type Session,
} from '@/features/pomodoro/logic';
import { zeroMs } from '@/features/pomodoro/notes';
import {
  BREAK_COLOR,
  exact,
  FORGOTTEN_SECONDS,
  hour,
  minutesTo,
  short,
  shortMinutes,
  tints,
  todayLine,
} from '@/features/pomodoro/pageLogic';
import {
  BigTime,
  Finish,
  Forgotten,
  Pill,
  ProjectName,
  DayRows,
  Ring,
  Round,
  SoftLink,
  TodayLine,
  TopIcon,
  type DayRow,
} from '@/features/pomodoro/PageParts';
import { EarlierSheet, GoalSheet, LengthSheet, type LenKind } from '@/features/pomodoro/PageSheets';
import { RepeatWindow, type RepeatStart } from '@/features/pomodoro/RepeatWindow';
import { toDoText } from '@/features/pomodoro/repeatText';
import type { DisplayStyle } from '@/features/pomodoro/settings';
import { TasksNote } from '@/features/pomodoro/TasksNote';
import { useTicker } from '@/features/pomodoro/useTicker';
import { ProjectSheet } from '@/features/projects/ProjectSheet';
import { askPermission } from '@/features/reminders/notifier';
import { Avatar } from '@/ui/Avatar';
import { Text } from '@/ui/CappedText';
import { PageFloor } from '@/ui/PageFloor';
import { ScreenError } from '@/ui/ScreenError';
import { WritingScroll } from '@/ui/keyboard';

const VIEWS: DisplayStyle[] = ['cerchio', 'clessidra', 'tempo'];
/** Built-in lengths: they have no row in the database, removing one only hides it. */
const BUILT_IN: Record<LenKind, readonly number[]> = { pomodoro: [25, 50], pausa: [5, 10] };
/** With the big time the buttons go away after this. */
const QUIET_MS = 5000;

/** Parte da solo una volta (dal Piano: «ogni giorno» → Avvia il timer). */
function AutoStart({ go }: { go: () => void }) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    go();
  }, [go]);
  return null;
}

/** Se la pagina si rompe, mostra l'errore invece di chiudere l'app. */
export function ErrorBoundary(p: { error: Error; retry: () => unknown }) {
  return <ScreenError error={p.error} retry={p.retry} />;
}

/** `true` after a while without touching, only while `on`. Never with a screen reader: the buttons must stay. */
function useQuiet(on: boolean): [boolean, () => void] {
  const [quiet, setQuiet] = useState(false);
  const [touch, setTouch] = useState(0);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const id = setTimeout(() => {
      void Promise.resolve(AccessibilityInfo.isScreenReaderEnabled?.() ?? false)
        .catch(() => false)
        .then((reader) => {
          if (alive && !reader) setQuiet(true);
        });
    }, QUIET_MS);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [on, touch]);
  const wake = useCallback(() => {
    setQuiet(false);
    setTouch((n) => n + 1);
  }, []);
  return [on && quiet, wake];
}

/**
 * The Pomodoro, like pomodoro.php: one screen full of the colour of the project, that changes with what is running. Ready: the big
 * time, what is to do today, today's line. Running: ring, hourglass (without the time) or big time. Break: the ring and
 * the scene. Finished: the final screen, where the extra time is added with a tap.
 */
export default function PomodoroScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast(insets.bottom + 110);
  const { width, height } = useWindowDimensions();
  const {
    services,
    version,
    changed,
    pomodoroSettings: settings,
    updatePomodoroSettings,
    authState,
  } = useApp();
  const userName = authState.status === 'signedIn' ? authState.user.username : '';

  const {
    project: projectParam,
    min: minParam,
    auto: autoParam,
  } = useLocalSearchParams<{
    project?: string;
    min?: string;
    auto?: string;
  }>();
  const minFromPlan = typeof minParam === 'string' ? parseInt(minParam, 10) : NaN;
  const fromPlan = Number.isFinite(minFromPlan) && minFromPlan >= 1 && minFromPlan <= 600;
  const [mode, setMode] = useState<0 | 1>(fromPlan ? 0 : settings.last_mode);
  const [project, setProject] = useState<string | null>(
    typeof projectParam === 'string' ? projectParam : null,
  );
  /** a length only for the next timer: from the Plan, from a project below, or «until 16:00» */
  const [once, setOnce] = useState<{
    project: string | null;
    focus?: number;
    until?: number;
  } | null>(
    fromPlan
      ? { project: typeof projectParam === 'string' ? projectParam : null, focus: minFromPlan }
      : null,
  );
  const [picking, setPicking] = useState(false);
  /**
   * «Start focus» on the widget (`now`, in the last way used) or on a project block of the Planner (`pomo`, always a
   * countdown): start now, on the project chosen there (null = no project)
   */
  const [widgetStart, setWidgetStart] = useState<{
    n: number;
    project: string | null;
    mode?: 0;
  } | null>(null);
  const [seenAuto, setSeenAuto] = useState<string | undefined>(undefined);
  if (autoParam !== seenAuto) {
    setSeenAuto(autoParam);
    // a focus or a break already running: the widget only opens the timer
    const busy = !!services?.pomodoro.active() || !!settings.current_break;
    if ((autoParam === 'now' || autoParam === 'pomo') && !busy) {
      const chosen = typeof projectParam === 'string' && projectParam !== '' ? projectParam : null;
      const only = autoParam === 'pomo' ? 0 : undefined;
      if (only === 0) setMode(0);
      setWidgetStart((w) => ({ n: (w?.n ?? 0) + 1, project: chosen, mode: only }));
    }
  }
  useEffect(() => {
    // the link is used once: the next tap on the widget works again
    if (autoParam === 'now' || autoParam === 'pomo')
      router.setParams({ auto: undefined, project: undefined });
  }, [autoParam, router]);
  const [sheet, setSheet] = useState<null | 'length' | 'early' | 'goal'>(null);
  /** the window of what repeats: a goal, a block of today, adding one, or the list */
  const [repeat, setRepeat] = useState<RepeatStart | null>(null);
  /** every row of today, not only the first ones */
  const [allRows, setAllRows] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  /** la domanda aperta: la scelta dello stop, la conferma dello scarto, la sessione brevissima */
  const [popup, setPopup] = useState<null | 'stop' | 'discard' | 'short'>(null);
  /** cosa si fa dopo aver chiuso la sessione: la pausa o niente */
  const [thenBreak, setThenBreak] = useState(false);
  const [noteTasks, setNoteTasks] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const data = useMemo(() => {
    void version;
    if (!services) return null;
    const p = services.pomodoro;
    return {
      active: p.active(),
      done: p.lastCompleted(),
      notice: p.abandonedNotice(),
      pomos: p.presets('pomodoro'),
      breaks: p.presets('pausa'),
      recent: p.recentProjects(),
      projects: services.projects.all(),
    };
  }, [services, version]);

  const brk = settings.current_break;
  const live = !!data?.active || !!brk || !!data?.done;

  const onTick = useCallback(
    (nowMs: number) => {
      if (!services) return;
      const p = services.pomodoro;
      if (p.closeStale()) {
        changed();
        return;
      }
      const s = p.active();
      if (s && s.status !== 'pausa') {
        const left = remainingSeconds(s, nowMs);
        if (left !== null && left <= 0 && p.complete(s.uuid)) changed();
      }
    },
    [services, changed],
  );
  // ready, only «until» and today's line move: every now and then is enough
  const nowMs = useTicker(live || focused, onTick, live ? 250 : 15_000);

  /* Come sul sito: con una pausa aperta un pomodoro completato è chiuso, non torna quando la pausa finisce. */
  const doneUuid = data?.done?.uuid ?? null;
  useEffect(() => {
    if (!brk || !doneUuid || !services) return;
    services.pomodoro.archive(doneUuid);
    changed();
  }, [brk, doneUuid, services, changed]);

  const runningBig =
    !!data?.active && data.active.status !== 'pausa' && settings.last_display_style === 'tempo';
  const [quiet, wake] = useQuiet(runningBig);

  /* today and this week, for the line at the bottom and the final screen */
  const today = stamp(new Date(nowMs)).slice(0, 10);
  const day = useMemo(() => {
    void version;
    if (!services) return null;
    const week = services.pomodoro
      .between(monday(today), addDays(today, 1))
      .filter((s) => s.end_time !== null);
    return {
      week,
      today: week.filter((s) => s.start_time.slice(0, 10) === today),
      todo: services.plan?.toDo(today) ?? [],
    };
  }, [services, version, today]);

  if (!services || !data || !day) return null;
  const { active, done, notice } = data;
  const brkRaw = brk
    ? brk.planned_duration_min * 60 - Math.floor((nowMs - stampMs(brk.start_time)) / 1000)
    : 0;
  // una pausa con l'ora illeggibile conta come già finita, non come un numero non valido
  const brkLeft = Number.isFinite(brkRaw) ? brkRaw : 0;
  const brkOver = !!brk && brkLeft <= 0;
  const find = (id: string | null) => data.projects.find((p) => p.uuid === id);
  const aboveOf = (id: string | null, between = ' · ') => {
    const names: string[] = [];
    let cur = find(find(id)?.parent_uuid ?? null);
    let guard = 0;
    while (cur && guard++ < 12) {
      names.unshift(cur.name);
      cur = find(cur.parent_uuid);
    }
    return names.join(between);
  };

  const state: 'idle' | 'run' | 'pause' | 'break' | 'done' = active
    ? active.status === 'pausa'
      ? 'pause'
      : 'run'
    : brk
      ? 'break'
      : done
        ? 'done'
        : 'idle';
  const shownProject = active ? active.project_uuid : done && !brk ? done.project_uuid : project;
  const shown = find(shownProject);
  const name = shown?.name ?? t('pomodoro.nessun_progetto');
  const tint = tints(state === 'break' ? BREAK_COLOR : shown?.color);

  /* ---------------- lengths ---------------- */
  const { prefs } = settings;
  const own = project ? prefs.len[project] : undefined;
  const usual: [number, number] = [
    settings.last_pomodoro_duration_min,
    settings.last_break_duration_min,
  ];
  const mine = once && once.project === project ? once : null;
  const until = mine?.until && mine.until - nowMs >= 60_000 ? mine.until : null;
  const focusMin = mine?.focus ?? (own ?? usual)[0];
  const minutes = until ? minutesTo(until, nowMs) : focusMin;
  /** the break after what is running or done is the one of its project */
  const ofShown = shownProject ? prefs.len[shownProject] : undefined;
  const breakMin = (ofShown ?? usual)[1];
  const visible = (kind: LenKind) => {
    const hidden = kind === 'pomodoro' ? prefs.hideF : prefs.hideB;
    const l = (kind === 'pomodoro' ? data.pomos : data.breaks).filter((m) => !hidden.includes(m));
    return l.length ? l : [BUILT_IN[kind][0]!];
  };
  const setPrefs = (patch: Partial<typeof prefs>) =>
    updatePomodoroSettings({ prefs: { ...prefs, ...patch } });

  /* ---------------- actions ---------------- */
  const start = async (
    o: {
      project?: string | null;
      focus?: number;
      agoMin?: number;
      remember?: boolean;
      mode?: 0 | 1;
    } = {},
  ) => {
    const way = o.mode ?? mode;
    void askPermission();
    const on = o.project !== undefined ? o.project : project;
    if (o.project !== undefined) setProject(o.project);
    const planned =
      o.focus ?? (o.project !== undefined && on ? (prefs.len[on]?.[0] ?? usual[0]) : minutes);
    const id = services.pomodoro.start({
      mode: way,
      plannedMin: way === 0 ? planned : undefined,
      projectUuid: on,
      agoSec: o.agoMin ? o.agoMin * 60 : undefined,
    });
    if (!id) return;
    setOnce(null);
    // a length of this time only, or of a project, does not become the usual one
    const remember = o.remember ?? !(until || (on && prefs.len[on]));
    updatePomodoroSettings(
      way === 0
        ? { last_mode: 0, ...(remember ? { last_pomodoro_duration_min: planned } : {}) }
        : { last_mode: 1 },
    );
    changed();
  };
  const resume = (s: Session) => {
    services.pomodoro.resume(s.uuid);
    changed();
  };
  const startBreak = (min: number) => {
    void askPermission();
    updatePomodoroSettings({ current_break: newBreak(min) });
  };
  const endBreak = () => updatePomodoroSettings({ current_break: null });
  const closePopup = () => {
    setPopup(null);
    setThenBreak(false);
  };
  /** Chiude la sessione (salvata, o scartata se `drop`) e dice com'è andata; `poi` = subito la pausa. */
  const finishSession = (s: Session, drop: boolean, poi: boolean) => {
    services.pomodoro.stop(s.uuid, drop);
    closePopup();
    if (s.project_uuid) setProject(s.project_uuid);
    changed();
    toast.show(t(drop ? 'pomodoro.sessione_scartata' : 'pomodoro.sessione_salvata'));
    if (poi) startBreak(breakMin);
  };
  /** Sotto il minuto si butta senza chiedere; altrimenti si sceglie cosa farne. */
  const askStop = (s: Session) => {
    if (elapsedSeconds(s, Date.now()) < 60) finishSession(s, true, false);
    else setPopup('stop');
  };
  const onStopChoice = (s: Session, key: string | null) => {
    if (!key) {
      closePopup();
      return;
    }
    if (key === 'discard') {
      setPopup('discard');
      return;
    }
    const poi = key === 'break';
    // la domanda «è durata pochissimo, la salvo?» viene dopo: riguarda cosa farne, non se fermarsi
    if (elapsedSeconds(s, Date.now()) < 300) {
      setThenBreak(poi);
      setPopup('short');
      return;
    }
    finishSession(s, false, poi);
  };
  const closeDone = (d: Session) => {
    services.pomodoro.archive(d.uuid);
    if (d.project_uuid) setProject(d.project_uuid);
    changed();
  };

  /** One saved length more, one less, or one in the place of another. */
  const changeLength = (kind: LenKind, add: number | null, remove: number | null) => {
    const field = kind === 'pomodoro' ? 'last_pomodoro_duration_min' : 'last_break_duration_min';
    const key = kind === 'pomodoro' ? 'hideF' : 'hideB';
    const gone = remove !== null && remove !== add ? remove : null;
    const hidden = prefs[key].filter((x) => x !== add);
    if (gone !== null && BUILT_IN[kind].includes(gone)) hidden.push(gone);
    const left = visible(kind).filter((x) => x !== gone);
    const patch = {
      ...(hidden.join() !== prefs[key].join() ? { prefs: { ...prefs, [key]: hidden } } : {}),
      // the usual length cannot be one that is not there any more
      ...(gone !== null && settings[field] === gone
        ? { [field]: add ?? left[0] ?? BUILT_IN[kind][0]! }
        : {}),
    };
    if (Object.keys(patch).length) updatePomodoroSettings(patch);
    if (gone !== null) services.pomodoro.removePreset(kind, gone);
    if (add !== null) services.pomodoro.savePreset(kind, add);
    changed();
  };

  /* ---------------- the time ---------------- */
  const style = settings.last_display_style;
  let time = mode === 0 ? clock(minutes * 60) : '00:00';
  let fraction = 0;
  let sub = mode === 0 && until ? t('pomodoro.la_fino', { ora: hour(until) }) : '';
  let pausedFor = 0;
  let pausedAt = '';
  if (active) {
    const secs = elapsedSeconds(active, nowMs);
    const left = remainingSeconds(active, nowMs);
    time = clock(left !== null ? Math.max(0, left) : secs);
    fraction =
      left !== null && active.planned_duration_min
        ? 1 - Math.max(0, left) / (active.planned_duration_min * 60)
        : (secs % 3600) / 3600;
    if (state === 'pause') {
      const from = active.resume_time ? stampMs(active.resume_time) : NaN;
      if (Number.isFinite(from)) {
        pausedAt = hour(from);
        pausedFor = Math.max(0, (nowMs - from) / 1000);
      }
      sub = pausedAt
        ? t('pomodoro.pp_in_pausa_alle', { ora: pausedAt })
        : t('pomodoro.sessione_in_pausa');
    } else {
      const end = endMs(active);
      sub = end
        ? t('pomodoro.la_fino', { ora: hour(end) })
        : t('pomodoro.pp_dalle', {
            ora: hour(Math.min(stampMs(active.start_time), zeroMs(active, nowMs))),
          });
    }
  } else if (brk) {
    time =
      brkOver && Number.isFinite(brkRaw) && brkLeft < 0 ? `+${clock(-brkLeft)}` : clock(brkLeft);
    fraction = brkOver ? 1 : 1 - brkLeft / (brk.planned_duration_min * 60);
    sub = brkOver
      ? t('pomodoro.pausa_conclusa')
      : t('pomodoro.la_fino', {
          ora: hour(stampMs(brk.start_time) + brk.planned_duration_min * 60_000),
        });
  } else if (done) {
    time = clock(done.duration_seconds);
    fraction = 1;
  }
  if (!Number.isFinite(fraction)) fraction = 0;
  const forgotten = state === 'pause' && pausedFor >= FORGOTTEN_SECONDS;

  const low = height < 700;
  const face = (() => {
    if (state === 'idle')
      return (
        <BigTime
          width={width}
          max={low ? 84 : 118}
          time={time}
          sub={sub}
          soft={tint.soft}
          onPress={mode === 0 ? () => setSheet('length') : undefined}
        />
      );
    if (state !== 'break' && style === 'tempo')
      return (
        <BigTime
          width={forgotten ? width * 0.72 : width}
          time={time}
          sub={sub}
          soft={tint.soft}
          fraction={fraction}
        />
      );
    if (state !== 'break' && style === 'clessidra')
      return (
        <Hourglass
          fraction={fraction}
          running={state === 'run'}
          flip={!!active && elapsedSeconds(active, nowMs) < 3}
          color="#FFFFFF"
          glass="rgba(255,255,255,.55)"
          width={Math.min(forgotten ? 120 : 210, width * 0.5, height * (forgotten ? 0.17 : 0.27))}
        />
      );
    return (
      <Ring
        size={Math.min(
          state === 'break' ? 250 : forgotten ? 210 : 290,
          width * 0.74,
          height * (state === 'break' ? 0.34 : forgotten ? 0.26 : 0.4),
        )}
        fraction={fraction}
        time={time}
        sub={sub}
        soft={tint.soft}
        dim={state === 'pause'}
      />
    );
  })();

  const nextView = VIEWS[(VIEWS.indexOf(style) + 1) % VIEWS.length]!;
  const sum = (l: Session[]) => l.reduce((n, s) => n + s.duration_seconds, 0);
  // what is to do today; without anything, the two projects studied last to take up again
  const toDo: DayRow[] = day.todo.flatMap((d) => {
    const p = find(d.project);
    return p
      ? [
          {
            uuid: p.uuid,
            name: p.name,
            text: toDoText(d, t, i18n.language),
            dot: tints(p.color).dot,
            left: d.left,
            part: d.done / d.goal,
          },
        ]
      : [];
  });
  const last: DayRow[] = toDo.length
    ? []
    : data.recent
        .flatMap((r) => {
          const p = find(r.uuid);
          return p && r.uuid !== project
            ? [
                {
                  uuid: r.uuid,
                  name: p.name,
                  text: aboveOf(r.uuid),
                  dot: tints(p.color).dot,
                  left: prefs.len[r.uuid]?.[0] ?? r.minutes ?? usual[0],
                  part: 0,
                },
              ]
            : [];
        })
        .slice(0, 2);
  // one row alone is not worth a button
  const few = low ? 2 : 3;
  const shownRows = !allRows && toDo.length > few + 1 ? toDo.slice(0, few) : toDo;

  const popupEl = (() => {
    if (popup === 'stop' && active)
      return (
        <ChoiceSheet
          testID="stop-choice"
          tint={tint}
          title={t('pomodoro.scelta_stop_titolo')}
          text={t('pomodoro.scelta_stop_testo')}
          options={[
            {
              key: 'break',
              label: `${t('pomodoro.scelta_pausa')} · ${breakMin} min`,
              icon: 'pause',
              primary: true,
            },
            { key: 'end', label: t('pomodoro.scelta_chiudi'), icon: 'stop' },
            { key: 'discard', label: t('pomodoro.scelta_scarta'), icon: 'trash' },
          ]}
          onChoose={(k) => onStopChoice(active, k)}
        />
      );
    if (popup === 'discard' && active)
      return (
        <ChoiceSheet
          testID="discard-choice"
          tint={tint}
          title={t('pomodoro.scarta_titolo')}
          text={t('pomodoro.scarta_testo')}
          options={[
            { key: 'cancel', label: t('comune.annulla'), icon: 'back', primary: true },
            { key: 'yes', label: t('pomodoro.scarta_si'), icon: 'trash' },
          ]}
          onChoose={(k) => (k === 'yes' ? finishSession(active, true, false) : closePopup())}
        />
      );
    if (popup === 'short' && active)
      return (
        <ChoiceSheet
          testID="short-choice"
          tint={tint}
          title={t('pomodoro.molto_breve')}
          text={t('pomodoro.molto_breve_testo')}
          options={[
            { key: 'save', label: t('pomodoro.si_salva'), icon: 'stop', primary: true },
            { key: 'discard', label: t('pomodoro.scarta'), icon: 'trash' },
          ]}
          onChoose={(k) => {
            if (!k) closePopup();
            else finishSession(active, k === 'discard', thenBreak);
          }}
        />
      );
    return null;
  })();

  const buttons =
    state === 'idle' ? (
      <View style={{ alignItems: 'center', gap: 4, marginTop: 16 }}>
        <Pill
          testID="pomodoro-start"
          label={t('pomodoro.start')}
          ink={tint.ink}
          onPress={() => void start()}
        />
        <SoftLink
          testID="pomodoro-early"
          label={t('pomodoro.pp_prima')}
          color={tint.soft}
          onPress={() => setSheet('early')}
        />
      </View>
    ) : state === 'break' ? (
      <View style={{ alignItems: 'center', gap: 4, marginTop: 20 }}>
        <Pill
          testID="break-new"
          label={t('pomodoro.la_inizia')}
          ink={tint.ink}
          onPress={() => {
            endBreak();
            void start();
          }}
        />
        <SoftLink
          testID="break-end"
          label={t('pomodoro.nt_b_fine')}
          color={tint.soft}
          onPress={endBreak}
        />
      </View>
    ) : active && !forgotten ? (
      <View>
        <View
          pointerEvents={quiet ? 'none' : 'auto'}
          style={{ flexDirection: 'row', gap: 18, marginTop: 30, opacity: quiet ? 0 : 1 }}
        >
          {state === 'pause' ? (
            <Round
              kind="play"
              full
              ink={tint.ink}
              testID="pomodoro-resume"
              label={t('pomodoro.riprendi')}
              onPress={() => resume(active)}
            />
          ) : (
            <Round
              kind="pause"
              testID="pomodoro-pause"
              label={t('pomodoro.pausa')}
              onPress={() => {
                services.pomodoro.pause(active.uuid);
                changed();
              }}
            />
          )}
          <Round
            kind="stop"
            testID="pomodoro-stop"
            label={t('pomodoro.interrompi')}
            onPress={() => askStop(active)}
          />
        </View>
        {quiet ? (
          <Text
            style={{
              position: 'absolute',
              top: 44,
              left: -60,
              right: -60,
              color: tint.soft,
              fontSize: 13.5,
              fontWeight: '600',
              textAlign: 'center',
            }}
          >
            {t('pomodoro.pp_tocca')}
          </Text>
        ) : null}
      </View>
    ) : null;

  const page =
    state === 'done' ? (['#000', '#000', '#000'] as const) : ([tint.a, tint.b, tint.c] as const);

  return (
    <View
      testID={`pomodoro-${state}`}
      style={{ flex: 1, backgroundColor: page[1] }}
      onTouchStart={runningBig ? wake : undefined}
    >
      {focused ? <StatusBar style="light" /> : null}
      <PageFloor color={page[2]} />
      {autoParam === '1' && fromPlan && !active && !brk ? (
        <AutoStart go={() => void start({ remember: true })} />
      ) : null}
      {widgetStart && !active && !brk ? (
        <AutoStart
          key={'w' + widgetStart.n}
          go={() => {
            const { project: chosen, mode: only } = widgetStart;
            setWidgetStart(null);
            void start({ project: chosen, mode: only });
          }}
        />
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={page}
        // the last colour on the whole bottom edge: the space behind the bar goes on with it
        locations={[0, 0.55, 0.95]}
        start={{ x: 0.37, y: 0 }}
        end={{ x: 0.63, y: 1 }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View
        pointerEvents={quiet ? 'none' : 'auto'}
        style={{
          paddingTop: insets.top + 8,
          paddingLeft: 22,
          paddingRight: 14,
          flexDirection: 'row',
          alignItems: 'center',
          opacity: quiet ? 0 : 1,
        }}
      >
        <View style={{ flex: 1, flexDirection: 'row', gap: 18 }}>
          {state === 'idle'
            ? ([0, 1] as const).map((m) => (
                <Pressable
                  key={m}
                  testID={`mode-${m}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: mode === m }}
                  onPress={() => setMode(m)}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text
                    maxFontSizeMultiplier={1.2}
                    style={{
                      color: mode === m ? '#fff' : tint.soft,
                      fontSize: 16,
                      fontWeight: mode === m ? '800' : '600',
                    }}
                  >
                    {m === 0 ? t('pomodoro.timer') : t('pomodoro.cronometro')}
                  </Text>
                </Pressable>
              ))
            : null}
        </View>
        {active && !forgotten ? (
          <TopIcon
            testID="pomodoro-view"
            icon={nextView}
            label={t(
              nextView === 'cerchio'
                ? 'pomodoro.pp_vedi_anello'
                : nextView === 'clessidra'
                  ? 'pomodoro.pp_vedi_clessidra'
                  : 'pomodoro.pp_vedi_tempo',
            )}
            onPress={() => updatePomodoroSettings({ last_display_style: nextView })}
          />
        ) : null}
        {state !== 'done' ? (
          <TopIcon
            testID="pomo-note-toggle"
            icon="tasks"
            label={t('pomodoro.attivita')}
            expanded={noteOpen}
            onPress={() => setNoteOpen(!noteOpen)}
          />
        ) : null}
        {state === 'idle' ? (
          <TopIcon
            testID="pomodoro-goal"
            icon="bell"
            label={t('pomodoro.pp_promemoria')}
            onPress={() => setSheet('goal')}
          />
        ) : null}
        {state === 'idle' || state === 'break' ? (
          <TopIcon
            testID="pomodoro-history"
            icon="history"
            label={t('pomodoro.storico')}
            onPress={() =>
              // a session added there starts from the project chosen here
              router.push({
                pathname: '/pomodoro-history',
                params: shownProject ? { timer: shownProject } : {},
              })
            }
          />
        ) : null}
        <View style={{ marginLeft: 4 }}>
          <Avatar
            letter={(userName[0] ?? '?').toUpperCase()}
            label={t('app.account')}
            onPress={() => router.push('/account')}
            testID="pomodoro-avatar"
          />
        </View>
      </View>

      <WritingScroll
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 24,
          paddingTop: 6,
          paddingBottom: 18,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {state === 'done' && done ? (
          <Finish
            width={width}
            length={shortMinutes(done.duration_seconds)}
            name={name}
            color={shown?.color ?? '#8E8E93'}
            hours={`${done.start_time.slice(11, 16)} – ${(done.end_time ?? '').slice(11, 16)}`}
            extra={`+ ${clock(done.end_time ? Math.max(0, (nowMs - stampMs(done.end_time)) / 1000) : 0)}`}
            today={shortMinutes(sum(day.today))}
            week={shortMinutes(sum(day.week.filter((s) => s.project_uuid === done.project_uuid)))}
            pause={t('pomodoro.nt_b_pausa', { n: breakMin })}
            onAdd={() => {
              services.pomodoro.extend(done.uuid);
              changed();
              toast.show(t('pomodoro.tempo_esteso'));
            }}
            onBreak={() => {
              closeDone(done);
              startBreak(breakMin);
            }}
            onClose={() => closeDone(done)}
          />
        ) : (
          <>
            <View
              style={{
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 8,
              }}
            >
              {notice && state === 'idle' ? (
                <Pressable
                  testID="pomodoro-notice"
                  accessibilityRole="button"
                  style={{
                    alignSelf: 'stretch',
                    marginBottom: 18,
                    padding: 14,
                    borderRadius: 16,
                    backgroundColor: 'rgba(0,0,0,.24)',
                  }}
                  onPress={() => {
                    services.pomodoro.dismissNotice(notice.uuid);
                    changed();
                    // its times are our guess: straight to correcting them, as on the website
                    router.push({ pathname: '/pomodoro-history', params: { edit: notice.uuid } });
                  }}
                >
                  <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>
                    {t('pomodoro.avviso_non_terminato', {
                      quando: notice.start_time.slice(0, 16),
                      durata: human(notice.duration_seconds ?? 0),
                    })}
                  </Text>
                </Pressable>
              ) : null}
              {state === 'break' ? (
                <Text
                  accessibilityRole="header"
                  style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}
                >
                  {t('pomodoro.pausa')}
                </Text>
              ) : (
                <ProjectName
                  testID={active ? 'change-project' : 'pick-project'}
                  name={name}
                  above={aboveOf(shownProject)}
                  tint={tint}
                  onPress={() => setPicking(true)}
                />
              )}
              <View style={{ marginTop: state === 'idle' ? 8 : state === 'break' ? 18 : 22 }}>
                {face}
              </View>
              {state === 'break' ? (
                <View style={{ alignItems: 'center', gap: 14, marginTop: 20 }}>
                  <BreakScene
                    color="#FFFFFF"
                    accent="#9BEAF7"
                    width={Math.min(310, width - 60, low ? 230 : 310)}
                  />
                  {brk && !brkOver ? (
                    <Text
                      testID="break-tip"
                      style={{
                        color: tint.soft,
                        fontSize: 15.5,
                        fontWeight: '600',
                        textAlign: 'center',
                      }}
                    >
                      {t(`pomodoro.pausa_consiglio_${breakTipIndex(brk.start_time)}`)}
                    </Text>
                  ) : (
                    <Text
                      style={{
                        color: tint.soft,
                        fontSize: 15.5,
                        fontWeight: '600',
                        textAlign: 'center',
                      }}
                    >
                      {t('pomodoro.torna_al_lavoro')}
                    </Text>
                  )}
                </View>
              ) : null}
              {buttons}
              {forgotten && active ? (
                <Forgotten
                  soft={tint.soft}
                  title={t('pomodoro.pp_pausa_da', { dur: shortMinutes(pausedFor) })}
                  sub={t('pomodoro.pp_pausa_dal', { ora: pausedAt })}
                  rows={[
                    {
                      testID: 'forgotten-go',
                      title: t('pomodoro.pp_vai'),
                      sub:
                        active.mode === 0
                          ? t('pomodoro.pp_vai_s', {
                              dur: short(Math.max(0, remainingSeconds(active, nowMs) ?? 0)),
                            })
                          : t('pomodoro.pp_vai_c', { dur: short(active.duration_seconds) }),
                      onPress: () => resume(active),
                    },
                    {
                      testID: 'forgotten-end',
                      title: t('pomodoro.pp_finito', { ora: pausedAt }),
                      sub: t('pomodoro.pp_finito_s', { dur: exact(active.duration_seconds) }),
                      onPress: () => finishSession(active, active.duration_seconds < 60, false),
                    },
                    {
                      testID: 'forgotten-count',
                      title: t('pomodoro.pp_conta'),
                      sub: t('pomodoro.pp_conta_s', { dur: shortMinutes(pausedFor) }),
                      onPress: () => {
                        services.pomodoro.countPause(active.uuid);
                        changed();
                      },
                    },
                  ]}
                />
              ) : null}
            </View>
            {state === 'idle' ? (
              <View>
                <DayRows
                  title={t(last.length ? 'pomodoro.pp_riprendi' : 'pomodoro.pp_da_fare')}
                  list={toDo.length ? shownRows : last}
                  more={toDo.length - shownRows.length}
                  soft={tint.soft}
                  stopwatch={mode === 1}
                  onTitle={() => setRepeat({ kind: 'list' })}
                  onAdd={() => setRepeat({ kind: 'add' })}
                  onMore={() => setAllRows(true)}
                  onOpen={(r) => {
                    const row = day.todo.find((d) => d.project === r.uuid);
                    if (!row) {
                      setProject(r.uuid);
                      setOnce({ project: r.uuid, focus: r.left });
                    } else if (row.week) setRepeat({ kind: 'edit', project: r.uuid });
                    else setRepeat({ kind: 'today', row });
                  }}
                  onStart={(r) => void start({ project: r.uuid, focus: r.left, remember: false })}
                />
                <TodayLine
                  soft={tint.soft}
                  total={shortMinutes(sum(day.today))}
                  line={todayLine(
                    day.today.map((s) => ({
                      ms: stampMs(s.start_time),
                      secs: s.duration_seconds,
                      color: find(s.project_uuid)?.color ?? '#8E8E93',
                    })),
                    nowMs,
                  )}
                  onPress={() => router.push('/pomodoro-history')}
                />
              </View>
            ) : null}
          </>
        )}
      </WritingScroll>
      {quiet ? (
        <Pressable
          testID="pomodoro-wake"
          accessibilityRole="button"
          accessibilityLabel={t('pomodoro.pp_tocca')}
          onPress={wake}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
      ) : null}

      {services.tasks ? (
        <TasksNote
          repo={services.tasks}
          project={shownProject}
          created={noteTasks}
          onCreated={(uuid) => setNoteTasks((cur) => [...cur, uuid])}
          onReset={() => setNoteTasks([])}
          version={version}
          changed={changed}
          finished={!active && done ? done.uuid : null}
          time={time}
          fraction={fraction}
          open={noteOpen}
          setOpen={setNoteOpen}
        />
      ) : null}

      <ProjectSheet
        visible={picking}
        projects={data.projects}
        value={shownProject}
        onClose={() => setPicking(false)}
        onPick={(id) => {
          if (active) services.pomodoro.setProject(active.uuid, id);
          else setProject(id);
          setPicking(false);
          changed();
        }}
        onCreate={(newName, parent) => {
          const id = services.projects.create({ name: newName, parent });
          if (id) changed();
          return id;
        }}
      />

      {popupEl}
      {toast.node}

      {sheet === 'length' ? (
        <LengthSheet
          start={{ focus: focusMin, pause: (own ?? usual)[1], until, always: !!own }}
          focusList={visible('pomodoro')}
          pauseList={visible('pausa')}
          project={project ? (find(project)?.name ?? null) : null}
          tint={tint}
          now={nowMs}
          onClose={() => setSheet(null)}
          onChange={changeLength}
          onDone={(d) => {
            setSheet(null);
            const len = { ...prefs.len };
            const always = !!project && d.always;
            if (project && d.always) len[project] = [d.focus, d.pause];
            else if (project) delete len[project];
            updatePomodoroSettings({
              ...(JSON.stringify(len) !== JSON.stringify(prefs.len)
                ? { prefs: { ...prefs, len } }
                : {}),
              // the length of a project does not change the usual one
              ...(always
                ? {}
                : {
                    ...(d.until ? {} : { last_pomodoro_duration_min: d.focus }),
                    last_break_duration_min: d.pause,
                  }),
            });
            setOnce(d.until ? { project, until: d.until, focus: d.focus } : null);
          }}
        />
      ) : null}
      {sheet === 'early' ? (
        <EarlierSheet
          tint={tint}
          minutes={mode === 0 ? minutes : null}
          now={nowMs}
          onClose={() => setSheet(null)}
          onStart={(agoMin) => {
            setSheet(null);
            void start({ agoMin });
          }}
        />
      ) : null}
      {sheet === 'goal' ? (
        <GoalSheet tint={tint} prefs={prefs} onChange={setPrefs} onClose={() => setSheet(null)} />
      ) : null}
      {repeat && services.plan ? (
        <RepeatWindow
          start={repeat}
          tint={tint}
          today={today}
          projects={data.projects}
          recent={data.recent.map((r) => r.uuid)}
          repeats={() => services.plan?.repeats() ?? []}
          lengthOf={(id) => prefs.len[id]?.[0] ?? usual[0]}
          above={(id) => aboveOf(id, ', ')}
          onSave={(id, week, until, skip) => {
            services.plan?.saveRepeat(id, week, until, skip);
            changed();
          }}
          onToday={(id, min) => {
            services.plan?.setToday(id, min);
            changed();
          }}
          onClose={() => setRepeat(null)}
        />
      ) : null}
    </View>
  );
}
