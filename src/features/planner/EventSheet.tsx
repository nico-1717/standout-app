import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import type { Project } from '@/features/projects/logic';

import { Pick, dayDiff } from './Pick';
import { CalendarSheet } from './CalendarSheet';
import { categoryHints } from './categoryHints';
import { EVENT_COLORS } from './eventColors';
import { NOTIFY_MINUTES } from './durationInput';
import type { DefaultNotify } from './settings';
import { WhenField } from './WhenField';
import { remindersOf } from './eventReminders';
import { BirthdayForm, DateForm, KindMark, TripForm } from './KindForms';
import {
  birthdayCalendar,
  birthdayTitle,
  daysOf,
  kindOf,
  KINDS,
  readBirthday,
  splitReminders,
  tripCalendar,
  tripKinds,
  writeBirthday,
  type DateSort,
  type EventKind,
} from './kinds';
import { calendarColor, shortBirthday, TOP_FLAG } from './looks';
import type { PlanTools } from './planTools';
import { GuestsField, type PickedPlace } from './BookParts';
import { mapsUrl, PlaceHits, PlaceStatus, usePlaceSearch, type PlacesApi } from './PlaceSearch';
import { ContactsSheet, SavedPlacesSheet } from './SheetSubs';
import { ProjectSheet } from '@/features/projects/ProjectSheet';
import type { PlaceHit } from '@/core/account/accountApi';
import type { BookRepo, Contact, GuestInput, Place } from './book';
import type { EventView } from './events';
import {
  addDaysIso,
  minutesOf,
  timeOf,
  type EventInput,
  type Notify,
  type Repeat,
  type Unit,
} from './model';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { Calendar, Category, PlannerRepo } from './repo';
import { isPlannerThing } from './scope';
import {
  Field,
  FieldLabel,
  fieldBox,
  IconBtn,
  RowSB,
  SelectField,
  SheetGlyph,
  SheetPanel,
  Seg,
  Swatch,
  Tag,
  TxtBtn,
} from './sheetUi';

export type SheetTarget =
  | { mode: 'new'; date: string; start?: string; end?: string; category?: string }
  | { mode: 'edit'; view: EventView };

/** l'ultima voce dei calendari: ne crea uno e lo sceglie */
const NEW_CALENDAR = '__new';

type Importance = 'normal' | 'high' | 'highest';
const KIND_KEY: Record<EventKind, string> = {
  event: 'planner.evento',
  birthday: 'planner.cal_compleanno',
  trip: 'planner.kind_viaggio',
  date: 'planner.kind_data',
};
const SORT_KEY = { exam: 'esame', delivery: 'consegna', meeting: 'riunione' } as const;
type Lock = 'auto' | 'chiuso' | 'aperto';

const REPEATS: { id: Repeat; key: string }[] = [
  { id: 'none', key: 'planner.mai_t' },
  { id: 'daily', key: 'planner.ogni_giorno' },
  { id: 'weekly', key: 'planner.ogni_settimana' },
  { id: 'monthly', key: 'planner.ogni_mese' },
  { id: 'yearly', key: 'planner.ogni_anno' },
  { id: 'custom', key: 'planner.personalizzato' },
];
const UNITS: { id: Unit; key: string }[] = [
  { id: 'day', key: 'planner.u_giorni' },
  { id: 'week', key: 'planner.u_settimane' },
  { id: 'month', key: 'planner.u_mesi' },
  { id: 'year', key: 'planner.u_anni' },
];
const NOTIFIES: { id: Notify; key: string }[] = [
  { id: 'none', key: 'planner.nessuna' },
  { id: 'at_time', key: 'planner.nel_momento' },
  { id: 'm30', key: 'planner.30_minuti_prima' },
  { id: 'h1', key: 'planner.un_ora_prima' },
  { id: 'd1', key: 'planner.un_giorno_prima' },
  { id: 'custom', key: 'planner.personalizzata' },
];

/** Il foglio per creare o cambiare un evento: ricalcato sul popup del sito (09_popup_evento.js + planner_fogli.css). */
export function EventSheet(p: {
  pt: PlannerTheme;
  repo: PlannerRepo;
  /** la rubrica e i luoghi salvati; senza, la scheda non mostra invitati né luoghi salvati */
  book?: BookRepo;
  /** la ricerca dei posti sul sito (solo online); senza, il luogo resta un testo libero */
  places?: PlacesApi;
  /** la lingua dei risultati della ricerca */
  lang?: string;
  calendars: Calendar[];
  categories: Category[];
  /** i progetti a cui si può collegare l'evento */
  projects?: Project[];
  /** l'avviso con cui parte un evento nuovo (impostazioni del planner; senza, un'ora prima) */
  defaultNotify?: DefaultNotify;
  /** crea un progetto al volo dal selettore (restituisce il suo uuid) */
  onCreateProject?: (name: string, parent: string | null) => string | null;
  target: SheetTarget;
  /** un evento nuovo nasce del planner (si è aperto da lì) e non del calendario; si cambia con l'interruttore in cima */
  inPlanner?: boolean;
  today?: string;
  /** i giorni di riposo e le ore dei progetti; senza, un viaggio non chiede il riposo e una data non dice cosa manca */
  plan?: PlanTools;
  /** accende gli avvisi degli eventi su questo telefono; c'è solo quando sono spenti */
  onTurnOnReminders?: () => void;
  onClose: () => void;
  /** dopo una modifica: la schermata rilegge */
  onChanged: () => void;
}) {
  const { target, pt: page } = p;
  const { t } = useTranslation();
  const view = target.mode === 'edit' ? target.view : null;
  const fresh = target.mode === 'new' ? target : null;
  const projects = p.projects ?? [];
  // i calendari del planner non si scelgono: dicono solo che l'evento è suo (scope.ts)
  const own = useMemo(() => p.repo.plannerCalendars(), [p.repo]);
  const plannerCal = useMemo(() => p.repo.plannerCalendar(), [p.repo]);

  const [f, setF] = useState(() => {
    if (view) {
      return {
        title: view.title,
        type: view.type as 'event' | 'task',
        allDay: view.allDay,
        date: view.date,
        endDate: view.multiday ? view.endDate : view.date,
        start: view.start,
        end: view.end,
        calendar: view.calendarUuid,
        category: view.categoryUuid,
        project: view.projectUuid,
        color: view.color,
        importance: view.importance as Importance,
        repeat: view.repeat as Repeat,
        interval: view.repeatInterval,
        unit: view.repeatUnit as Unit,
        until: view.repeatUntil ?? '',
        notify: view.notify as Notify,
        notifyMin: view.notifyMin,
        location: view.location,
        notes: view.notes,
        lock: 'auto' as Lock,
      };
    }
    const start = fresh?.start ?? '09:00';
    return {
      title: '',
      type: 'event' as 'event' | 'task',
      allDay: false,
      date: fresh?.date ?? '',
      endDate: fresh?.date ?? '',
      start,
      end: fresh?.end ?? timeOf(Math.min(1439, minutesOf(start) + 60)),
      calendar: p.inPlanner ? plannerCal : null,
      category: (fresh?.category ?? null) as string | null,
      project: null as string | null,
      color: null as string | null,
      importance: 'normal' as Importance,
      repeat: 'none' as Repeat,
      interval: 1,
      unit: 'week' as Unit,
      until: '',
      notify: (p.defaultNotify ?? 'h1') as Notify,
      notifyMin: NOTIFY_MINUTES[p.defaultNotify ?? 'h1'],
      location: '',
      notes: '',
      lock: 'auto' as Lock,
    };
  });
  // toccando fuori: se si è scritto qualcosa vale «salva», altrimenti «annulla» (come sul sito)
  const [dirty, setDirty] = useState(false);
  const edit = (fn: (s: typeof f) => typeof f) => {
    setDirty(true);
    setF(fn);
  };
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => edit((s) => ({ ...s, [k]: v }));

  const book = p.book ?? null;
  // gli invitati di una ripetizione sono quelli della serie; una modifica «solo questa volta» li porta nell'eccezione
  const ownerUuid = view ? (view.isOccurrence ? view.masterUuid : view.uuid) : null;
  const [guests, setGuests] = useState<GuestInput[]>(() =>
    book && ownerUuid
      ? book
          .guests(ownerUuid)
          .map((g) => ({ email: g.email, name: g.name, contactUuid: g.contact_uuid }))
      : [],
  );
  const [contacts, setContacts] = useState<Contact[]>(() => book?.contacts() ?? []);
  const [places, setPlaces] = useState<Place[]>(() => book?.places() ?? []);
  const [subSheet, setSubSheet] = useState<'project' | 'places' | 'contacts' | 'calendar' | null>(
    null,
  );
  // il luogo scelto; 'keep' = non toccato (resta quello che l'evento ha già)
  const [place, setPlace] = useState<PickedPlace | null | 'keep'>('keep');
  const search = usePlaceSearch(p.places, p.lang ?? 'en');
  // le coordinate del posto appena scelto stanno arrivando: il riferimento atteso (una risposta vecchia non comanda)
  const [waiting, setWaiting] = useState(false);
  const wanted = useRef<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const forget = () => {
    wanted.current = null;
    setWaiting(false);
    setNotFound(false);
  };
  const pickHit = (h: PlaceHit) => {
    search.close();
    forget();
    set('location', h.full || h.name);
    setPlace({ name: h.name, lat: h.lat, lon: h.lon, ref: h.ref || null });
    // la scorta (OpenStreetMap) manda già le coordinate; Google solo per il posto scelto davvero: una seconda chiamata
    if ((h.lat !== null && h.lon !== null) || !h.ref || !p.places) return;
    wanted.current = h.ref;
    setWaiting(true);
    p.places
      .placeDetails(h.ref, p.lang ?? 'en')
      .then((point) => {
        if (wanted.current !== h.ref) return;
        wanted.current = null;
        setWaiting(false);
        if (!point) return setNotFound(true);
        setPlace((now) =>
          now && now !== 'keep' && now.ref === h.ref
            ? { ...now, lat: point.lat, lon: point.lon }
            : now,
        );
      })
      .catch(() => {
        if (wanted.current !== h.ref) return;
        wanted.current = null;
        setWaiting(false);
        setNotFound(true);
      });
  };
  const pickPlace = (pl: Place) => {
    search.close();
    forget();
    set('location', pl.address || pl.place_name || pl.label);
    setPlace({
      name: pl.place_name ?? pl.label,
      lat: pl.place_lat,
      lon: pl.place_lon,
      ref: pl.place_ref,
    });
  };
  // il posto agganciato: quello scelto adesso, o quello che l'evento ha già (se non lo si è toccato)
  const shownPlace: PickedPlace | null =
    place === 'keep'
      ? view && view.placeLat !== null && view.placeLon !== null
        ? { name: view.placeName, lat: view.placeLat, lon: view.placeLon, ref: null }
        : null
      : place;
  const inSeries = !!view && (view.isOccurrence || view.isException || view.repeat !== 'none');

  const project = f.project ? (projects.find((x) => x.uuid === f.project) ?? null) : null;
  const projectColor = project?.color ? longHex(project.color, page.neutralEv) : null;
  const category = f.category ? (p.categories.find((c) => c.uuid === f.category) ?? null) : null;
  const baseColor = category
    ? longHex(category.color, page.neutralEv)
    : (projectColor ?? page.neutralEv);
  // di chi è: del planner o del calendario. Un'abitudine, una routine e un blocco di studio sono del planner e basta
  const inPlanner = isPlannerThing(
    {
      calendarUuid: f.calendar,
      habitUuid: view?.habitUuid ?? null,
      routineGroup: view?.routineGroup ?? null,
      type: f.type,
    },
    own,
  );
  const free =
    !view?.habitUuid &&
    !view?.routineGroup &&
    !p.calendars.some((c) => c.role === 'study' && c.uuid === f.calendar);
  const canMove = !!plannerCal && free;

  /* ---- che cosa è: un evento, un compleanno, un viaggio, la data di un progetto (solo nel calendario) ---- */
  const today = p.today ?? f.date;
  const [born] = useState<EventKind>(() =>
    view && free && !inPlanner ? kindOf(view, p.calendars, page) : 'event',
  );
  const [chosenKind, setChosenKind] = useState<EventKind>(born);
  const kind = inPlanner ? 'event' : chosenKind;
  const [bday, setBday] = useState(() => readBirthday(f.notes));
  const [name, setName] = useState(() => shortBirthday(f.title));
  const [reminders, setReminders] = useState<number[]>(() =>
    view ? remindersOf(view, p.repo.moreReminders(view.masterUuid)) : [],
  );
  const trips = useMemo(() => tripKinds(p.calendars, t), [p.calendars, t]);
  const [tripId, setTripId] = useState(
    () => trips.find((x) => x.id === f.calendar)?.id ?? trips[0]!.id,
  );
  const trip = trips.find((x) => x.id === tripId) ?? trips[0]!;
  const wasResting = useMemo(
    () => (view && born === 'trip' ? !!p.plan?.resting(daysOf(view.date, view.endDate)) : false),
    [view, born, p.plan],
  );
  // le vacanze riposano, una trasferta no: finché non lo si dice
  const [restSaid, setRestSaid] = useState<boolean | null>(null);
  const rest = restSaid ?? (born === 'trip' ? wasResting : trip.icon !== 'brief');
  // com'era prima di diventare un compleanno, un viaggio o una data: tornando a «Evento» si ritrova
  const [plain, setPlain] = useState<Partial<typeof f>>({});
  const wholeBirthday = () =>
    view && born === 'birthday' && name.trim() === shortBirthday(view.title)
      ? view.title
      : birthdayTitle(name, (n) => t('planner.compleanno_di', { nome: n }));
  const chooseKind = (next: EventKind) => {
    if (next === kind) return;
    const from =
      kind === 'birthday' ? { ...f, title: wholeBirthday(), notes: writeBirthday(bday) } : f;
    if (kind === 'event') {
      const { allDay, endDate, repeat, importance, notify, notifyMin, project: linked } = f;
      setPlain({ allDay, endDate, repeat, importance, notify, notifyMin, project: linked });
    }
    const base = { ...from, ...(kind === 'event' ? {} : plain) };
    setChosenKind(next);
    if (next === 'birthday') {
      setName(shortBirthday(from.title));
      setBday(readBirthday(from.notes));
      setReminders([0, 10080]);
      setF({
        ...base,
        allDay: true,
        endDate: base.date,
        repeat: 'yearly',
        importance: 'normal',
        project: null,
      });
    } else if (next === 'trip') {
      setF({
        ...base,
        allDay: true,
        repeat: 'none',
        notify: 'none',
        importance: 'normal',
        project: null,
      });
    } else if (next === 'date') {
      setReminders([1440, 10080]);
      setF({
        ...base,
        repeat: 'none',
        endDate: base.date,
        importance: base.importance === 'normal' ? 'high' : base.importance,
      });
    } else setF(base);
    if (view) setDirty(true);
  };
  // il calendario di prima: chi va sul planner e ci ripensa torna dov'era
  const [calBefore, setCalBefore] = useState(f.calendar && own.has(f.calendar) ? null : f.calendar);
  const moveTo = (where: 'planner' | 'calendar') => {
    if ((where === 'planner') === inPlanner) return;
    if (where === 'planner') {
      setCalBefore(f.calendar);
      set('calendar', plannerCal);
    } else edit((s) => ({ ...s, calendar: calBefore, type: 'event' })); // un task è solo del planner
  };

  // il colore del foglio: quello scelto, della categoria, del progetto; senza niente il foglio resta grigio
  const tint = f.color ? longHex(f.color, page.neutralEv) : baseColor;
  const kindColor =
    kind === 'birthday'
      ? calendarColor(
          {
            look: 'birthday',
            color: p.calendars.find((c) => c.look === 'birthday')?.color ?? null,
          },
          page.accent,
        )
      : kind === 'trip'
        ? trip.color
        : kind === 'date' && tint === page.neutralEv
          ? page.accent
          : tint;
  const pt = sheetTheme(page, kindColor === page.neutralEv ? null : longHex(kindColor, tint));

  const input = (): EventInput => ({
    title: f.title,
    type: f.type,
    allDay: f.allDay,
    date: f.date,
    endDate: f.endDate > f.date ? f.endDate : null,
    start: f.start,
    end: f.end,
    calendarUuid: f.calendar,
    categoryUuid: f.category,
    projectUuid: f.project,
    color: f.color,
    importance: f.importance,
    durationLocked: f.lock === 'chiuso',
    repeat: f.repeat,
    repeatInterval: f.interval,
    repeatUnit: f.unit,
    repeatUntil: f.until || null,
    notify: f.notify,
    notifyMin: f.notifyMin,
    location: f.location,
    notes: f.notes,
    ...(place === 'keep'
      ? {}
      : {
          placeName: place?.name ?? null,
          placeLat: place?.lat ?? null,
          placeLon: place?.lon ?? null,
          placeRef: place?.ref ?? null,
        }),
  });

  const finish = () => {
    p.onChanged();
    p.onClose();
  };

  const saveGuests = (eventUuid: string) => {
    if (book) book.setGuests(eventUuid, guests);
  };

  /** quello che cambia per un compleanno, un viaggio o una data; i calendari che non ci sono nascono qui */
  const kindInput = (): Partial<EventInput> => {
    if (kind === 'birthday') {
      const { notify, notifyMin } = splitReminders(reminders);
      const stays = born === 'birthday' && !!f.calendar;
      return {
        title: wholeBirthday(),
        notes: writeBirthday(bday),
        notify,
        notifyMin,
        date: birthdayDate(),
        endDate: null,
        calendarUuid: stays ? f.calendar : birthdayCalendar(p.repo, t('planner.compleanni_t')),
      };
    }
    if (kind === 'trip')
      return { title: f.title.trim() || trip.name, calendarUuid: tripCalendar(p.repo, trip) };
    if (kind === 'date') {
      const { notify, notifyMin } = splitReminders(reminders);
      return { notify, notifyMin, title: f.title.trim() || sortTitle('other') };
    }
    return {};
  };
  /** Un compleanno si ripete dal primo anno: cambiando il giorno non si perdono gli anni passati. */
  const birthdayDate = () => {
    const first = view ? p.repo.row(view.masterUuid)?.event_date : undefined;
    if (!view || !first || view.repeat !== 'yearly') return f.date;
    if (f.date === view.date) return first;
    const moved = `${first.slice(0, 4)}${f.date.slice(4)}`;
    return addDaysIso(moved, 0) === moved ? moved : f.date;
  };
  /** gli altri avvisi e i giorni di riposo, che non stanno nell'evento */
  const saveKind = (eventUuid: string) => {
    if (kind === 'birthday' || kind === 'date')
      p.repo.setMoreReminders(eventUuid, splitReminders(reminders).more);
    const before = view && wasResting ? daysOf(view.date, view.endDate) : [];
    const now = kind === 'trip' && rest ? daysOf(f.date, f.endDate) : [];
    if (before.length)
      p.plan?.rest(
        before.filter((d) => !now.includes(d)),
        false,
      );
    if (now.length) p.plan?.rest(now, true);
  };
  const saved = (eventUuid: string) => {
    saveGuests(eventUuid);
    saveKind(eventUuid);
    finish();
  };
  const sortTitle = (sort: DateSort) =>
    [sort === 'other' ? '' : t(`planner.data_${SORT_KEY[sort]}`), project?.name ?? '']
      .filter(Boolean)
      .join(' · ');

  const save = () => {
    if (kind === 'date' && !f.project)
      return Alert.alert(t('planner.scegli_progetto'), t('planner.data_senza_progetto'));
    const all = { ...input(), ...kindInput() };
    if (!view) return saved(p.repo.create(all));
    // un compleanno cambia per tutti gli anni: non c'è da chiedere
    if (view.isOccurrence && kind !== 'birthday') {
      Alert.alert(
        t('planner.modifica_evento_ripetuto'),
        t('planner.vuoi_modificare_solo_questa_data'),
        [
          { text: t('comune.annulla'), style: 'cancel' },
          {
            text: t('planner.solo_questo'),
            onPress: () => {
              saved(p.repo.update(view, all, 'one'));
            },
          },
          {
            text: t('planner.tutta_la_serie'),
            onPress: () => {
              saved(p.repo.update(view, all, 'all'));
            },
          },
        ],
      );
      return;
    }
    saved(p.repo.update(view, all, 'all'));
  };

  const remove = () => {
    if (!view) return;
    if (inSeries) {
      Alert.alert(t('planner.elimina_evento'), t('planner.vuoi_eliminare_solo_questa_data'), [
        { text: t('comune.annulla'), style: 'cancel' },
        {
          text: t('planner.solo_questo'),
          style: 'destructive',
          onPress: () => {
            p.repo.remove(view, 'one');
            finish();
          },
        },
        {
          text: t('planner.tutta_la_serie'),
          style: 'destructive',
          onPress: () => {
            p.repo.remove(view, 'series');
            finish();
          },
        },
      ]);
      return;
    }
    Alert.alert(
      t('planner.elimino_questo_evento'),
      f.title ? t('planner.titolo_rimosso', { titolo: f.title }) : t('planner.sara_rimosso'),
      [
        { text: t('comune.annulla'), style: 'cancel' },
        {
          text: t('planner.elimina'),
          style: 'destructive',
          onPress: () => {
            p.repo.remove(view, 'one');
            // tolto il viaggio, quei giorni tornano a lavorare
            if (wasResting) p.plan?.rest(daysOf(view.date, view.endDate), false);
            finish();
          },
        },
      ],
    );
  };

  const touchReminders = (v: number[]) => {
    setDirty(true);
    setReminders(v);
  };
  const until = useMemo(
    () => (kind === 'date' && f.project ? (p.plan?.until(f.project, f.date) ?? null) : null),
    [kind, f.project, f.date, p.plan],
  );

  const onBackdrop = () => {
    if (kind === 'date' && !f.project) p.onClose();
    else if (
      dirty &&
      (f.title.trim() || (kind === 'birthday' && name.trim()) || f.category || f.project || f.notes)
    )
      save();
    else p.onClose();
  };

  // --- date e orari: le stesse regole del sito (spostare inizio / fine / durata con i tre stati del lucchetto) ---
  const setDate = (v: string) =>
    edit((s) => {
      const days = dayDiff(s.date, s.endDate);
      return { ...s, date: v, endDate: days > 0 ? addDaysIso(v, days) : v };
    });
  const setEndDate = (v: string) => edit((s) => ({ ...s, endDate: !v || v < s.date ? s.date : v }));
  const setStart = (v: string) =>
    edit((s) => {
      const dur = Math.max(5, minutesOf(s.end) - minutesOf(s.start));
      let end = s.end;
      if (s.lock !== 'aperto') end = timeOf(minutesOf(v) + dur);
      else if (minutesOf(end) <= minutesOf(v)) end = timeOf(minutesOf(v) + 5);
      return { ...s, start: v, end };
    });
  const setEnd = (v: string) =>
    edit((s) => {
      if (s.lock === 'chiuso') {
        const dur = Math.max(5, minutesOf(s.end) - minutesOf(s.start));
        let fine = Math.min(1439, minutesOf(v));
        let inizio = fine - dur;
        if (inizio < 0) {
          inizio = 0;
          fine = Math.min(1439, dur);
        }
        return { ...s, start: timeOf(inizio), end: timeOf(fine) };
      }
      const end = minutesOf(v) <= minutesOf(s.start) ? timeOf(minutesOf(s.start) + 5) : v;
      return { ...s, end };
    });
  const setDuration = (mins: number) =>
    edit((s) => ({ ...s, end: timeOf(minutesOf(s.start) + mins) }));
  const setAllDay = (on: boolean) =>
    edit((s) => {
      if (on || (s.start && s.start !== '00:00') || s.end !== '23:59') return { ...s, allDay: on };
      const start = fresh?.start ?? '09:00';
      return { ...s, allDay: on, start, end: timeOf(minutesOf(start) + 60) };
    });
  const nextLock = (l: Lock): Lock =>
    l === 'auto' ? 'chiuso' : l === 'chiuso' ? 'aperto' : 'auto';
  const lockLabel =
    f.lock === 'chiuso'
      ? t('planner.durata_bloccata_spostando_un_orario')
      : f.lock === 'aperto'
        ? t('planner.durata_libera_spostando_un_orario')
        : t('planner.spostando_linizio_la_durata_resta');

  const inputText = {
    color: pt.ink,
    fontSize: 15,
    fontFamily: pt.sans,
  } as const;
  const fieldInput = {
    ...fieldBox(pt),
    ...inputText,
    paddingHorizontal: 13,
    paddingVertical: 12,
  } as const;
  /** calendario e categoria: due campi alti uguali */
  const META_H = 42;

  const openMap = () => {
    const s = shownPlace;
    const url =
      s && s.lat !== null && s.lon !== null
        ? mapsUrl(s.lat, s.lon, s.name, Platform.OS)
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            f.location.trim() || t('planner.vicino_a_me'),
          )}`;
    void Linking.openURL(url);
  };

  // le categorie nel menu, e quelle da proporre accanto: l'ultima usata (orologio) e fino a 3 suggerite dal titolo (scintilla)
  const categoryOptions = [
    { id: '__none', label: t('planner.nessuna') },
    ...(project
      ? [{ id: '__project', label: project.name, dot: projectColor ?? pt.neutralEv }]
      : []),
    ...[...p.categories]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((c) => ({ id: c.uuid, label: c.name, dot: longHex(c.color, pt.accent) })),
  ];
  const historyRows = useMemo(() => p.repo.rows(), [p.repo]);
  const hints = useMemo(
    () => categoryHints(historyRows, f.title, new Set(p.categories.map((c) => c.uuid))),
    [historyRows, f.title, p.categories],
  );
  const picks: { uuid: string; name: string; color: string; why: 'last' | 'title' }[] = [];
  for (const [uuid, why] of [
    ...(hints.last ? [[hints.last, 'last'] as const] : []),
    ...hints.suggested.map((u) => [u, 'title'] as const),
  ]) {
    const c = p.categories.find((x) => x.uuid === uuid);
    if (c && !picks.some((x) => x.uuid === uuid))
      picks.push({ uuid, name: c.name, color: c.color, why });
  }

  const calChoices = p.calendars
    .filter((c) => (c.role === 'study' ? f.calendar === c.uuid : !own.has(c.uuid)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const activeCal = f.calendar ?? p.calendars.find((c) => c.is_default)?.uuid ?? '';

  return (
    <>
      <SheetPanel
        pt={pt}
        bg={pt.sheet}
        onBackdrop={onBackdrop}
        onClose={p.onClose}
        head={
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TxtBtn
                pt={pt}
                testID="sheet-cancel"
                label={t('comune.annulla')}
                onPress={p.onClose}
              />
              {view ? (
                <Pressable
                  testID="sheet-trash"
                  accessibilityRole="button"
                  accessibilityLabel={t('planner.elimina_evento')}
                  onPress={remove}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#F3DCDC',
                  }}
                >
                  <SheetGlyph name="trash" color="#8E5A5A" />
                </Pressable>
              ) : null}
            </View>
            <Text
              style={{
                color: pt.ink3,
                fontSize: 10,
                fontWeight: '500',
                letterSpacing: 1.8,
                textTransform: 'uppercase',
                fontFamily: pt.sans,
              }}
            >
              {view ? t('planner.modifica') : t('planner.nuovo_evento')}
            </Text>
            <TxtBtn pt={pt} strong testID="sheet-save" label={t('comune.salva')} onPress={save} />
          </>
        }
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            // scorrendo il foglio la tastiera si chiude da sé
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 }}
          >
            {free && !inPlanner ? (
              <View style={{ marginBottom: kind === 'event' ? 8 : 14 }}>
                <Seg
                  pt={pt}
                  wide
                  testID="sheet-kind"
                  value={kind}
                  onChange={chooseKind}
                  options={KINDS.map((k) => ({
                    id: k,
                    label: t(KIND_KEY[k]),
                    testID: `kind-${k}`,
                  }))}
                />
              </View>
            ) : null}
            {canMove && kind === 'event' ? (
              <View style={{ marginBottom: 14 }}>
                <Seg
                  pt={pt}
                  wide
                  testID="sheet-where"
                  value={inPlanner ? 'planner' : 'calendar'}
                  onChange={moveTo}
                  options={[
                    {
                      id: 'planner',
                      label: t('planner.sez_planner'),
                      icon: 'lines',
                      testID: 'where-planner',
                    },
                    {
                      id: 'calendar',
                      label: t('planner.sez_calendario'),
                      icon: 'calendar',
                      testID: 'where-calendar',
                    },
                  ]}
                />
              </View>
            ) : null}

            {/* il titolo scritto sul foglio, con accanto il progetto; sotto, tipo e priorità */}
            <Field pt={pt} gap={18}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  marginHorizontal: 2,
                  marginBottom: 11,
                }}
              >
                <TextInput
                  testID="sheet-title"
                  autoFocus={!view}
                  value={kind === 'birthday' ? name : f.title}
                  maxLength={180}
                  maxFontSizeMultiplier={1.3}
                  onChangeText={(v) => {
                    if (kind === 'birthday') {
                      setDirty(true);
                      setName(v);
                      return;
                    }
                    set('title', v);
                    // il luogo può arrivare da solo, se il titolo nomina un posto salvato (solo a luogo vuoto)
                    if (book && !f.location.trim()) {
                      const hit = book.suggestPlace(v);
                      if (hit) pickPlace(hit);
                    }
                  }}
                  placeholder={t(
                    kind === 'birthday'
                      ? 'planner.di_chi_e'
                      : kind === 'trip'
                        ? 'planner.dove_vai'
                        : 'planner.titolo',
                  )}
                  placeholderTextColor={pt.ink3}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    paddingVertical: 4,
                    paddingHorizontal: 0,
                    color: pt.ink,
                    fontSize: 30,
                    fontWeight: '700',
                    letterSpacing: -1.1,
                    fontFamily: pt.sans,
                  }}
                />
                {kind === 'event' ? (
                  <IconBtn
                    pt={pt}
                    size={38}
                    flat
                    testID="sheet-project-btn"
                    label={t('todo.collega_progetto')}
                    onPress={() => setSubSheet('project')}
                  >
                    <SheetGlyph name="folder" color={pt.ink} size={18} />
                  </IconBtn>
                ) : (
                  <KindMark
                    pt={pt}
                    kind={kind}
                    icon={kind === 'trip' ? trip.icon : 'cake'}
                    color={
                      kind === 'date' && f.importance === 'highest'
                        ? TOP_FLAG
                        : longHex(kindColor, page.accent)
                    }
                  />
                )}
              </View>
              {project && kind === 'event' ? (
                <Text
                  testID="sheet-project-name"
                  style={{
                    color: pt.label,
                    fontSize: 12.5,
                    marginTop: -6,
                    marginBottom: 11,
                    marginHorizontal: 2,
                    fontFamily: pt.sans,
                  }}
                >
                  {t('planner.progetto_due')}
                  {project.name}
                </Text>
              ) : null}
              {kind === 'event' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  {inPlanner ? (
                    <Seg
                      pt={pt}
                      small
                      testID="sheet-type"
                      value={f.type}
                      onChange={(v) =>
                        // resta del planner anche se era un vecchio task con un calendario qualunque
                        edit((s) => ({
                          ...s,
                          type: v,
                          calendar: s.calendar && own.has(s.calendar) ? s.calendar : plannerCal,
                        }))
                      }
                      options={[
                        { id: 'event', label: t('planner.evento'), testID: 'type-event' },
                        { id: 'task', label: t('planner.task'), testID: 'type-task' },
                      ]}
                    />
                  ) : null}
                  <Seg
                    pt={pt}
                    small
                    tight
                    testID="sheet-importance"
                    value={f.importance}
                    onChange={(v) => set('importance', v)}
                    options={[
                      { id: 'normal', label: t('planner.normale'), testID: 'imp-normal' },
                      { id: 'high', label: t('planner.importante'), testID: 'imp-high' },
                      { id: 'highest', label: t('planner.importantissimo'), testID: 'imp-highest' },
                    ]}
                  />
                </View>
              ) : null}
            </Field>

            {kind === 'birthday' ? (
              <BirthdayForm
                pt={pt}
                tone={longHex(kindColor, page.accent)}
                today={today}
                name={name}
                date={f.date}
                notes={bday}
                yearly={f.repeat === 'yearly'}
                contacts={contacts}
                reminders={reminders}
                onReminders={touchReminders}
                onTurnOn={p.onTurnOnReminders ?? null}
                onDate={setDate}
                onNotes={(n) => {
                  setDirty(true);
                  setBday(n);
                }}
                onYearly={(on) => set('repeat', on ? 'yearly' : 'none')}
                onPerson={(n) => {
                  setDirty(true);
                  setName(n);
                }}
              />
            ) : null}
            {kind === 'trip' ? (
              <TripForm
                pt={pt}
                tone={longHex(kindColor, page.accent)}
                from={f.date}
                to={f.endDate}
                kinds={trips}
                kind={trip.id}
                rest={rest}
                onRange={(from, to) => edit((s) => ({ ...s, date: from, endDate: to }))}
                onKind={(id) => {
                  setDirty(true);
                  setTripId(id);
                }}
                onRest={
                  p.plan
                    ? (on) => {
                        setDirty(true);
                        setRestSaid(on);
                      }
                    : null
                }
              />
            ) : null}
            {kind === 'date' ? (
              <DateForm
                pt={pt}
                tone={longHex(kindColor, page.accent)}
                today={today}
                title={f.title}
                date={f.date}
                allDay={f.allDay}
                start={f.start}
                end={f.end}
                project={
                  project
                    ? { name: project.name, color: projectColor ?? longHex(page.accent, '#0A84FF') }
                    : null
                }
                until={until}
                top={f.importance === 'highest'}
                reminders={reminders}
                onReminders={touchReminders}
                onTurnOn={p.onTurnOnReminders ?? null}
                onDate={setDate}
                onStart={setStart}
                onEnd={setEnd}
                onAllDay={(on) => {
                  setAllDay(on);
                  // «un'ora prima» e «quella mattina» sono lo stesso avviso, detto nei due modi
                  setReminders((l) => l.map((m) => (on ? (m === 60 ? 0 : m) : m === 0 ? 60 : m)));
                }}
                onProject={() => setSubSheet('project')}
                onSort={(sort) => {
                  // il titolo scritto a mano non si tocca; quello messo da qui si riscrive
                  const mine = (['exam', 'delivery', 'meeting', 'other'] as const).map(sortTitle);
                  if (!f.title.trim() || mine.includes(f.title.trim()))
                    set('title', sortTitle(sort));
                }}
                onTop={(on) => set('importance', on ? 'highest' : 'high')}
              />
            ) : null}
            {kind === 'event' ? (
              <>
                {/* quando: inizio → fine in grande, la durata sotto */}
                <Field pt={pt} gap={17}>
                  <WhenField
                    pt={pt}
                    label={pt.label}
                    date={f.date}
                    endDate={f.endDate}
                    start={f.start}
                    end={f.end}
                    allDay={f.allDay}
                    lock={f.lock}
                    minutes={Math.max(0, minutesOf(f.end) - minutesOf(f.start))}
                    lockLabel={lockLabel}
                    onDate={setDate}
                    onEndDate={setEndDate}
                    onStart={setStart}
                    onEnd={setEnd}
                    onDuration={setDuration}
                    onLock={() => set('lock', nextLock(f.lock))}
                    onAllDay={setAllDay}
                  />
                </Field>

                {/* ripetizione e avviso: una riga sola con due scelte affiancate, senza titoli (come sul sito) */}
                <Field pt={pt} gap={17}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <SelectField
                        pt={pt}
                        wide
                        icon="repeat"
                        testID="rep"
                        title={t('planner.ripeti')}
                        value={f.repeat}
                        options={REPEATS.map((r) => ({ id: r.id, label: t(r.key) }))}
                        onChange={(v) => set('repeat', v)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SelectField
                        pt={pt}
                        wide
                        icon="bell"
                        testID="not"
                        title={t('planner.notifica')}
                        value={f.notify}
                        options={NOTIFIES.map((n) => ({ id: n.id, label: t(n.key) }))}
                        onChange={(v) => set('notify', v)}
                      />
                    </View>
                  </View>
                  {f.repeat === 'custom' ? (
                    <RowSB pt={pt} label={t('planner.intervallo')}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                        <Text style={{ color: pt.ink3, fontSize: 11.5, fontFamily: pt.sans }}>
                          {t('planner.ogni')}
                        </Text>
                        <TextInput
                          testID="rep-interval"
                          keyboardType="number-pad"
                          value={String(f.interval)}
                          onChangeText={(v) =>
                            set(
                              'interval',
                              Math.max(1, Math.min(365, Number(v.replace(/\D/g, '')) || 1)),
                            )
                          }
                          style={[
                            fieldBox(pt),
                            inputText,
                            { width: 76, paddingVertical: 8, textAlign: 'center' },
                          ]}
                        />
                        <SelectField
                          pt={pt}
                          testID="unit"
                          value={f.unit}
                          options={UNITS.map((u) => ({ id: u.id, label: t(u.key) }))}
                          onChange={(v) => set('unit', v)}
                        />
                      </View>
                    </RowSB>
                  ) : null}
                  {f.repeat !== 'none' ? (
                    <RowSB pt={pt} label={t('planner.fino_al')} last>
                      <Pick
                        pt={pt}
                        kind="date"
                        testID="sheet-until"
                        value={f.until}
                        clearable
                        placeholder={t('planner.infinito')}
                        onChange={(v) => set('until', v)}
                      />
                    </RowSB>
                  ) : null}
                  {f.notify === 'custom' ? (
                    <RowSB pt={pt} label={t('planner.minuti_prima')} last>
                      <TextInput
                        testID="not-minutes"
                        keyboardType="number-pad"
                        value={String(f.notifyMin)}
                        onChangeText={(v) =>
                          set(
                            'notifyMin',
                            Math.max(0, Math.min(40320, Number(v.replace(/\D/g, '')) || 0)),
                          )
                        }
                        style={[
                          fieldBox(pt),
                          inputText,
                          { width: 96, paddingVertical: 8, textAlign: 'center' },
                        ]}
                      />
                    </RowSB>
                  ) : null}
                </Field>

                {/* calendario e categoria affiancati (nel planner la categoria da sola); sotto, le proposte */}
                <Field pt={pt} gap={17}>
                  <View style={{ flexDirection: 'row', gap: 9 }}>
                    {!inPlanner && calChoices.length ? (
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <FieldLabel pt={pt} color={pt.label}>
                          {t('planner.calendario')}
                        </FieldLabel>
                        <SelectField
                          pt={pt}
                          wide
                          height={META_H}
                          testID="cal"
                          title={t('planner.calendario')}
                          value={activeCal}
                          options={[
                            ...calChoices.map((c) => ({
                              id: c.uuid,
                              label: c.name,
                              dot: c.color ?? pt.accent,
                            })),
                            { id: NEW_CALENDAR, label: `＋ ${t('planner.nuovo_calendario')}` },
                          ]}
                          onChange={(v) => {
                            if (v !== NEW_CALENDAR) return set('calendar', v);
                            // su iPhone una finestra si apre solo quando quella dell'elenco ha finito di chiudersi
                            setTimeout(() => setSubSheet('calendar'), 350);
                          }}
                        />
                      </View>
                    ) : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <FieldLabel pt={pt} color={pt.label}>
                        {t('planner.categoria')}
                      </FieldLabel>
                      <View
                        style={[
                          fieldBox(pt),
                          { flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
                        ]}
                      >
                        {/* il cerchio del colore: toccandolo si apre l'elenco dei colori con i loro nomi */}
                        <SelectField
                          pt={pt}
                          bigDots
                          testID="color"
                          title={t('planner.colore')}
                          value={f.color ?? '__base'}
                          options={[
                            {
                              id: '__base',
                              label: `${t('planner.col_categoria')} · ${categoryOptions.find((o) => o.id === (f.category ?? (project ? '__project' : '__none')))?.label ?? ''}`,
                              dot: baseColor,
                            },
                            ...EVENT_COLORS.map((c) => ({
                              id: c.hex,
                              label: t(c.key),
                              dot: c.hex,
                            })),
                          ]}
                          onChange={(v) => set('color', v === '__base' ? null : v)}
                          trigger={(open) => (
                            <Swatch
                              pt={{ ...pt, card: pt.sheet }}
                              testID="color-btn"
                              color={tint}
                              on
                              size={15}
                              hit={12}
                              onPress={open}
                            />
                          )}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <SelectField
                            pt={pt}
                            wide
                            bare
                            height={META_H - 1}
                            testID="cat"
                            title={t('planner.categoria')}
                            value={f.category ?? (project ? '__project' : '__none')}
                            options={categoryOptions}
                            onChange={(v) =>
                              edit((s) => ({
                                ...s,
                                category: v === '__none' || v === '__project' ? null : v,
                                color: null,
                              }))
                            }
                          />
                        </View>
                      </View>
                    </View>
                  </View>
                  {picks.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      style={{ marginTop: 9, marginHorizontal: -16 }}
                      contentContainerStyle={{
                        gap: 6,
                        alignItems: 'center',
                        paddingHorizontal: 16,
                      }}
                    >
                      {picks.map((c) => (
                        <Tag
                          key={c.uuid}
                          pt={pt}
                          testID={`cat-${c.uuid}`}
                          label={c.name}
                          color={longHex(c.color, pt.accent)}
                          on={f.category === c.uuid}
                          onFill={pt.fillOn}
                          onPress={() =>
                            edit((s) => ({
                              ...s,
                              category: s.category === c.uuid ? null : c.uuid,
                              color: null,
                            }))
                          }
                          trailing={
                            <SheetGlyph
                              name={c.why === 'last' ? 'clock' : 'spark'}
                              color={pt.ink2}
                              size={12}
                              stroke={2}
                            />
                          }
                        />
                      ))}
                    </ScrollView>
                  ) : null}
                </Field>
              </>
            ) : null}

            {kind === 'event' ? null : <View style={{ height: 12 }} />}
            {/* luogo */}
            {kind === 'birthday' ? null : (
              <>
                <Field pt={pt} gap={17} label={t('planner.luogo')} labelColor={pt.label}>
                  <View
                    style={[
                      fieldBox(pt),
                      { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 6 },
                    ]}
                  >
                    <TextInput
                      testID="sheet-location"
                      value={f.location}
                      maxLength={255}
                      autoCorrect={false}
                      onChangeText={(v) => {
                        set('location', v);
                        // scrivendo a mano l'aggancio cade: coordinate vecchie accanto a un indirizzo nuovo sono peggio di niente
                        setPlace(null);
                        forget();
                        search.type(v);
                      }}
                      onBlur={() => setTimeout(search.close, 200)}
                      placeholder={t('planner.cerca_un_indirizzo_o_un')}
                      placeholderTextColor={pt.ink3}
                      style={{
                        flex: 1,
                        paddingHorizontal: 13,
                        paddingVertical: 10,
                        color: pt.ink,
                        fontSize: 14.5,
                        fontFamily: pt.sans,
                      }}
                    />
                    <IconBtn
                      pt={pt}
                      testID="loc-map"
                      label={t('planner.apri_nella_mappa')}
                      onPress={openMap}
                    >
                      <SheetGlyph name="pin" color={pt.ink2} />
                    </IconBtn>
                    {book ? (
                      <IconBtn
                        pt={pt}
                        testID="loc-book"
                        label={t('planner.luoghi_salvati')}
                        onPress={() => setSubSheet('places')}
                      >
                        <SheetGlyph name="bookmark" color={pt.ink2} />
                      </IconBtn>
                    ) : null}
                  </View>
                  <PlaceHits pt={pt} hits={search.hits} onPick={pickHit} />
                  {shownPlace || waiting ? (
                    <PlaceStatus
                      pt={pt}
                      place={shownPlace ?? { name: null, lat: null, lon: null, ref: null }}
                      waiting={waiting}
                      onClear={() => {
                        setPlace(null);
                        forget();
                      }}
                    />
                  ) : f.location.trim() ? (
                    <Text
                      testID="place-by-hand"
                      style={{
                        color: pt.ink3,
                        fontSize: 11.5,
                        marginTop: 7,
                        marginHorizontal: 2,
                        fontFamily: pt.sans,
                      }}
                    >
                      {t('planner.posto_a_mano')}
                    </Text>
                  ) : null}
                  {notFound ? (
                    <Text
                      testID="place-not-found"
                      style={{ color: pt.ink3, marginTop: 6, fontFamily: pt.sans }}
                    >
                      {t('planner.posizione_non_trovata_resta_il')}
                    </Text>
                  ) : null}
                </Field>

                {/* invitati */}
                {book ? (
                  <Field
                    pt={pt}
                    gap={17}
                    label={t(kind === 'trip' ? 'planner.kind_con' : 'planner.invitati')}
                    labelColor={pt.label}
                  >
                    <GuestsField
                      pt={pt}
                      guests={guests}
                      nameOf={(g) =>
                        g.name || contacts.find((c) => c.email === g.email)?.name || g.email
                      }
                      onChange={(g) => {
                        setDirty(true);
                        setGuests(g);
                      }}
                      onOpenBook={() => setSubSheet('contacts')}
                    />
                  </Field>
                ) : null}
              </>
            )}

            {/* note */}
            <Field pt={pt} gap={17} label={t('planner.note')} labelColor={pt.label}>
              <TextInput
                testID="sheet-notes"
                value={kind === 'birthday' ? bday.rest : f.notes}
                onChangeText={(v) => {
                  if (kind !== 'birthday') return set('notes', v);
                  setDirty(true);
                  setBday({ ...bday, rest: v });
                }}
                multiline
                maxLength={4000}
                placeholder={t('planner.qualcosa_da_ricordare')}
                placeholderTextColor={pt.ink3}
                style={[
                  fieldInput,
                  {
                    minHeight: kind === 'event' ? 160 : 84,
                    lineHeight: 23,
                    textAlignVertical: 'top',
                  },
                ]}
              />
            </Field>

            {view ? (
              <Pressable
                testID="sheet-delete"
                accessibilityRole="button"
                onPress={remove}
                style={{
                  marginTop: 4,
                  paddingVertical: 12,
                  borderRadius: 14,
                  alignItems: 'center',
                  backgroundColor: '#F3DCDC',
                }}
              >
                <Text style={{ color: '#8E5A5A', fontSize: 14.5, fontFamily: pt.sans }}>
                  {t('planner.elimina_evento')}
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        {subSheet === 'project' ? (
          <ProjectSheet
            visible
            title={t('todo.collega_progetto')}
            projects={projects}
            onCreate={p.onCreateProject}
            value={f.project}
            onClose={() => setSubSheet(null)}
            onPick={(uuid) => {
              const chosen = uuid ? projects.find((x) => x.uuid === uuid) : null;
              edit((s) => ({
                ...s,
                project: uuid,
                // un progetto scelto su un evento senza titolo gli dà il suo nome
                title: chosen && !s.title.trim() ? chosen.name : s.title,
              }));
              setSubSheet(null);
            }}
          />
        ) : null}
        {subSheet === 'calendar' ? (
          <CalendarSheet
            pt={page}
            repo={p.repo}
            calendar={null}
            onClose={() => setSubSheet(null)}
            onSaved={(uuid) => {
              setSubSheet(null);
              p.onChanged();
              set('calendar', uuid);
            }}
          />
        ) : null}
        {subSheet === 'places' && book ? (
          <SavedPlacesSheet
            pt={page}
            book={book}
            places={places}
            onPlaces={setPlaces}
            canSave={!!shownPlace && shownPlace.lat !== null && shownPlace.lon !== null}
            placeName={shownPlace?.name ?? null}
            address={f.location}
            lat={shownPlace?.lat ?? null}
            lon={shownPlace?.lon ?? null}
            placeRef={shownPlace?.ref ?? null}
            onClose={() => setSubSheet(null)}
            onPick={(pl) => {
              pickPlace(pl);
              setSubSheet(null);
            }}
          />
        ) : null}
        {subSheet === 'contacts' && book ? (
          <ContactsSheet
            pt={page}
            book={book}
            contacts={contacts}
            onContacts={setContacts}
            onClose={() => setSubSheet(null)}
            onInvite={(c) => {
              setDirty(true);
              setGuests((cur) =>
                cur.some((g) => g.email === c.email)
                  ? cur
                  : [...cur, { email: c.email, name: c.name, contactUuid: c.uuid }],
              );
              setSubSheet(null);
            }}
          />
        ) : null}
      </SheetPanel>
    </>
  );
}

export { addDaysIso };
