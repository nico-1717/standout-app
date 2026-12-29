import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { addDaysIso, dayOfMonth, mondayOf } from '@/features/planner/dates';
import { GoogleCard } from '@/features/planner/GoogleUi';
import { eventLook, shortBirthday } from '@/features/planner/looks';
import { minutesByCategory, whenShort } from '@/features/planner/manageFacts';
import { personColor } from '@/features/planner/PeopleView';
import { weekPhraseId } from '@/features/planner/phrases';
import { dayTitle } from '@/features/planner/PlannerParts';
import {
  longHex,
  PALETTES,
  plannerTheme,
  sheetTheme,
  type PaletteKey,
} from '@/features/planner/plannerTheme';
import { routineCards } from '@/features/planner/routineFacts';
import { DEFAULT_NOTIFIES, type DefaultNotify } from '@/features/planner/settings';
import { PlSlider } from '@/features/planner/SettingsParts';
import {
  BellArt,
  DotsArt,
  FacesArt,
  GoogleArt,
  HoursPicker,
  MapArt,
  PhraseTile,
  RoutinesTile,
  Tile,
} from '@/features/planner/SettingsTiles';
import { Field, RowSB, Seg, SheetPanel, Swatch, Toggle, TxtBtn } from '@/features/planner/sheetUi';
import { useWeather } from '@/features/planner/useWeather';
import { TILE_R, WeatherTile } from '@/features/planner/WeatherTile';
import { WxPlacePicker, WxPopup } from '@/features/planner/WeatherUi';
import { localToday } from '@/features/tasks/groups';
import { Text } from '@/ui/CappedText';
import { WritingScroll } from '@/ui/keyboard';

/** Gli avvisi di serie, corti: stanno tutti su una riga. */
const NOTIFY_LABEL: Record<DefaultNotify, string> = {
  none: 'planner.avv_no',
  at_time: 'planner.avv_ora',
  m30: 'planner.avv_30',
  h1: 'planner.avv_1h',
  d1: 'planner.avv_1g',
};
/** quanto avanti si cerca il prossimo compleanno */
const SOON = 120;

/**
 * Le impostazioni del planner: ogni cosa ha il suo disegno. Il cielo di adesso, Google, le persone, i luoghi, le categorie,
 * le routine; poi ogni quanto si vedono le ore, le due frasi della settimana, gli avvisi e l'aspetto della pagina.
 */
export default function PlannerSettingsScreen() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    services,
    account,
    authState,
    version,
    uiStyle,
    plannerSettings: s,
    updatePlannerSettings: update,
    reminders,
    updateReminders,
  } = useApp();
  const page = useMemo(
    () => plannerTheme(uiStyle, th, s.palette, s.contrast_level),
    [uiStyle, th, s.palette, s.contrast_level],
  );
  const pt = useMemo(() => sheetTheme(page, null), [page]);
  const today = localToday();
  const repo = services?.planner ?? null;
  const book = services?.book ?? null;
  const facts = useMemo(() => {
    void version;
    if (!repo) return null;
    const monday = addDaysIso(today, -30);
    const used = minutesByCategory(repo.eventsInRange(monday, today));
    const cats = repo
      .categories()
      .filter((c) => c.role !== 'study')
      .sort((a, b) => (used.get(b.uuid) ?? 0) - (used.get(a.uuid) ?? 0));
    const calendars = repo.calendars();
    const birthday = repo
      .eventsInRange(today, addDaysIso(today, SOON))
      .filter((e) => (e.allDay || e.multiday) && e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .find((e) => eventLook(e, { pt: page, categories: [], calendars }).look === 'birthday');
    return {
      cats,
      words: repo.keywords().length,
      cards: routineCards(repo.routines(), repo.routineItems(), repo.routineStarts()),
      people: book?.contacts() ?? [],
      places: book?.places() ?? [],
      birthday: birthday
        ? `${shortBirthday(birthday.title)} ${whenShort(birthday.date, today, (k, o) => t(k, o))}`
        : null,
    };
  }, [repo, book, version, today, page, t]);

  const close = () => router.back();
  const manage = (view: 'categories' | 'people') => router.push(`/planner-manage?view=${view}`);

  // il meteo: il cielo in cima, il popup delle previsioni e la scelta del luogo la prima volta
  const weather = useWeather();
  const loadWeather = weather.load;
  useEffect(() => {
    void loadWeather(true);
  }, [loadWeather]);
  const [picking, setPicking] = useState(false);
  const [wxBusy, setWxBusy] = useState(false);
  const [wxDate, setWxDate] = useState<string | null>(null);
  const toggleWeather = (on: boolean) => {
    if (!on) {
      void weather.disable();
      return;
    }
    const known = weather.wx;
    if (known && known.lat !== null && known.lon !== null) {
      setWxBusy(true);
      void weather.enable(known.lat, known.lon, known.auto).finally(() => setWxBusy(false));
    } else setPicking(true);
  };

  // Google: la tessera dice se è collegato; toccandola si apre la sua scheda con tutte le scelte
  const [google, setGoogle] = useState<{ on: boolean; email: string | null } | null>(null);
  const [googleOpen, setGoogleOpen] = useState(false);
  useEffect(() => {
    const read = () =>
      void account
        .gcStatus()
        .then((g) => setGoogle({ on: g.connected, email: g.email ?? null }))
        .catch(() => setGoogle(null));
    read();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') read();
    });
    return () => sub.remove();
  }, [account, googleOpen]);

  const userId = authState?.status === 'signedIn' ? authState.user.id : 0;
  const phrase = (kind: 'quotes' | 'affirmations') =>
    t(`planner.fr_${weekPhraseId(kind, mondayOf(today), userId)}`);
  const ringing = !!reminders?.events;
  const paper = uiStyle === 'paper';
  const pair = { flexDirection: 'row', gap: 10 } as const;

  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      tall
      onBackdrop={close}
      onClose={close}
      head={
        <>
          <Text
            style={{
              marginLeft: 4,
              color: pt.ink,
              fontSize: 26,
              fontWeight: '800',
              letterSpacing: -1.2,
              fontFamily: pt.serif,
            }}
          >
            {t('planner.impostazioni')}
          </Text>
          <TxtBtn pt={pt} strong testID="ps-done" label={t('comune.fine')} onPress={close} />
        </>
      }
    >
      <WritingScroll
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 44, gap: 10 }}
        keyboardShouldPersistTaps="handled"
      >
        <WeatherTile
          pt={pt}
          wx={weather.wx}
          today={today}
          busy={wxBusy}
          onToggle={toggleWeather}
          onOpen={() => setWxDate(today)}
          onMode={(auto) => {
            setWxBusy(true);
            void weather.setAuto(auto).finally(() => setWxBusy(false));
          }}
          onChangePlace={() => setPicking(true)}
        />
        {picking ? (
          <WxPlacePicker
            pt={pt}
            autoFocus
            search={weather.places}
            onCancel={() => setPicking(false)}
            onPick={(pl) => {
              setPicking(false);
              setWxBusy(true);
              void weather.setPlace(pl.lat, pl.lon, pl.nome).finally(() => setWxBusy(false));
            }}
          />
        ) : null}

        <View style={pair}>
          <Tile
            pt={pt}
            testID="ps-google-tile"
            color="#1D4F9E"
            name="Google"
            note={
              google?.on
                ? (google.email ?? t('planner.account_collegato'))
                : google
                  ? t('planner.gc_non_collegato')
                  : t('planner.google_calendar')
            }
            onPress={() => setGoogleOpen(!googleOpen)}
          >
            <GoogleArt
              pt={pt}
              day={dayOfMonth(today)}
              on={!!google?.on}
              state={google ? t(google.on ? 'planner.tile_acceso' : 'planner.tile_spento') : ''}
            />
          </Tile>
          <Tile
            pt={pt}
            testID="ps-people"
            color="#7A3E5E"
            name={t('planner.tile_persone')}
            note={
              [facts?.people.length ? String(facts.people.length) : '', facts?.birthday ?? '']
                .filter(Boolean)
                .join(' · ') || t('planner.pers_nuova')
            }
            onPress={() => manage('people')}
          >
            <FacesArt
              edge="#7A3E5E"
              people={(facts?.people ?? []).map((c) => ({
                letter: (c.name || c.email).slice(0, 1).toUpperCase(),
                color: personColor(c.email),
              }))}
            />
          </Tile>
        </View>
        {googleOpen ? (
          <GoogleCard pt={pt} account={account} language={i18n.language} startOpen />
        ) : null}
        <View style={pair}>
          <Tile
            pt={pt}
            testID="ps-places"
            color="#24513F"
            name={t('planner.luoghi')}
            note={facts?.places.map((x) => x.label).join(', ') || t('planner.luogo_nuovo')}
            onPress={() => manage('people')}
          >
            <MapArt />
          </Tile>
          <Tile
            pt={pt}
            testID="ps-categories"
            color="#3B3566"
            name={t('planner.categorie')}
            note={t(facts?.words === 1 ? 'planner.tile_categorie_una' : 'planner.tile_categorie', {
              n: facts?.cats.length ?? 0,
              parole: facts?.words ?? 0,
            })}
            onPress={() => manage('categories')}
          >
            <DotsArt
              colors={(facts?.cats ?? []).slice(0, 6).map((c) => longHex(c.color, pt.accent))}
            />
          </Tile>
        </View>
        <RoutinesTile
          pt={pt}
          cards={facts?.cards ?? []}
          onPress={() => router.push('/planner-routines')}
        />

        <View style={{ marginTop: 10 }}>
          <Field pt={pt} gap={0} label={t('planner.le_ore')} labelColor={pt.label}>
            <HoursPicker pt={pt} value={s.zoom} onChange={(z) => update({ zoom: z })} />
          </Field>
        </View>

        <View style={{ ...pair, marginTop: 8 }}>
          <PhraseTile
            pt={pt}
            testID="ps-motivational"
            color="#8A4B2A"
            mark="quote"
            name={t('planner.tile_frase')}
            phrase={phrase('quotes')}
            on={s.show_motivational}
            onChange={(v) => update({ show_motivational: v })}
          />
          <PhraseTile
            pt={pt}
            testID="ps-affirmations"
            color="#8C3F63"
            mark="heart"
            name={t('planner.tile_affermazione')}
            phrase={phrase('affirmations')}
            on={s.show_affirmations}
            onChange={(v) => update({ show_affirmations: v })}
          />
        </View>

        <View
          style={{
            gap: 13,
            padding: 15,
            borderRadius: TILE_R,
            backgroundColor: pt.fill,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
            <BellArt />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: pt.ink,
                  fontSize: 17,
                  fontWeight: '700',
                  letterSpacing: -0.5,
                  fontFamily: pt.sans,
                }}
              >
                {t('planner.tile_avvisi')}
              </Text>
              <Text style={{ color: pt.ink3, fontSize: 12.5, fontFamily: pt.sans }}>
                {t(ringing ? 'planner.avv_qui_si' : 'planner.avv_qui_no')}
              </Text>
            </View>
            <Toggle
              pt={pt}
              testID="ps-reminders"
              label={t('planner.tile_avvisi')}
              on={ringing}
              onChange={(on) =>
                void updateReminders?.({ events: on }).then((ok) => {
                  if (on && !ok) Alert.alert(t('app.promemoria_t'), t('app.promemoria_negato'));
                })
              }
            />
          </View>
          <View style={{ gap: 7 }}>
            <Text style={{ color: pt.ink2, fontSize: 13, fontFamily: pt.sans }}>
              {t('planner.avv_evento_nuovo')}
            </Text>
            <Seg
              pt={{ ...pt, fill: pt.sheet }}
              wide
              testID="ps-notify"
              value={s.default_notify}
              onChange={(n) => update({ default_notify: n })}
              options={DEFAULT_NOTIFIES.map((n) => ({
                id: n,
                label: t(NOTIFY_LABEL[n]),
                testID: `ps-notify-${n}`,
              }))}
            />
          </View>
        </View>

        <View style={{ marginTop: 10 }}>
          <Field pt={pt} gap={0} label={t('planner.la_pagina')} labelColor={pt.label}>
            <View style={{ borderRadius: TILE_R, paddingHorizontal: 15, backgroundColor: pt.fill }}>
              {paper ? (
                <View style={{ paddingTop: 13, paddingBottom: 6, gap: 11 }}>
                  <Text style={{ color: pt.ink, fontSize: 14.5, fontFamily: pt.sans }}>
                    {t('planner.colore_della_pagina')}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                    {(Object.keys(PALETTES) as PaletteKey[]).map((k) => (
                      <Swatch
                        key={k}
                        pt={{ ...pt, card: pt.fill }}
                        testID={`ps-palette-${k}`}
                        color={PALETTES[k][0]}
                        on={s.palette === k}
                        onPress={() => update({ palette: k })}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
              {paper ? (
                <RowSB pt={pt} label={t('planner.alberi_e_animali')}>
                  <Toggle
                    pt={pt}
                    testID="ps-ambient"
                    on={s.ambient_enabled}
                    onChange={(v) => update({ ambient_enabled: v })}
                  />
                </RowSB>
              ) : null}
              {paper && s.ambient_enabled ? (
                <RowSB pt={pt} label={t('planner.quanto_si_vedono')}>
                  <PlSlider
                    pt={pt}
                    testID="ps-ambient-opacity"
                    label={t('planner.quanto_si_vedono')}
                    min={0}
                    max={10}
                    value={s.ambient_opacity}
                    onChange={(v) => update({ ambient_opacity: v })}
                  />
                </RowSB>
              ) : null}
              {width >= 760 ? (
                <RowSB pt={pt} label={t('planner.giorni_affiancati')}>
                  <PlSlider
                    pt={pt}
                    testID="ps-days"
                    label={t('planner.giorni_affiancati')}
                    min={1}
                    max={7}
                    value={s.days_visible}
                    onChange={(v) => update({ days_visible: v })}
                  />
                </RowSB>
              ) : null}
              <RowSB pt={pt} label={t('planner.quanto_marcato')} last>
                <PlSlider
                  pt={pt}
                  testID="ps-contrast"
                  label={t('planner.quanto_marcato')}
                  min={1}
                  max={5}
                  value={s.contrast_level}
                  onChange={(v) => update({ contrast_level: v })}
                />
              </RowSB>
            </View>
          </Field>
        </View>
      </WritingScroll>
      {wxDate && weather.wx?.enabled ? (
        <WxPopup
          pt={page}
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
    </SheetPanel>
  );
}
