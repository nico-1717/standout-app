import { useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { cleanEmail, type BookRepo, type Contact, type Place } from './book';
import { shortBirthday } from './DateMarks';
import { addDaysIso } from './dates';
import { EVENT_COLORS } from './eventColors';
import type { EventView } from './events';
import { isBirthday } from './looks';
import { whenShort } from './manageFacts';
import {
  osmTile,
  PlaceHits,
  PlaceMap,
  PlaceStatus,
  usePlacePick,
  usePlaceSearch,
  type PlacesApi,
} from './PlaceSearch';
import { sheetTheme, type PlannerTheme } from './plannerTheme';
import type { PlannerRepo } from './repo';
import { Field, fieldBox, SheetGlyph } from './sheetUi';
import { TintSheet } from './TintSheet';

/** Ogni persona ha sempre lo stesso colore, che dipende solo dalla sua email. */
export const personColor = (email: string): string => {
  let n = 0;
  for (const c of email) n = (n * 31 + c.charCodeAt(0)) % 9973;
  return EVENT_COLORS[n % (EVENT_COLORS.length - 1)]!.hex;
};

/** Il compleanno di una persona fra gli eventi: «Compleanno di Sara», «Sara's birthday». */
const birthdayOf = (events: EventView[], name: string): EventView | undefined => {
  const who = name.trim().toLowerCase();
  if (!who) return undefined;
  return events.find(
    (e) =>
      isBirthday(e) && shortBirthday(e.title).toLowerCase().split(' ').includes(who.split(' ')[0]!),
  );
};

/** Le persone (tondi con l'iniziale; di quella scelta il compleanno, quando la si rivede) e i luoghi con la loro mappa. */
export function PeopleView(p: {
  pt: PlannerTheme;
  page: PlannerTheme;
  repo: PlannerRepo;
  book: BookRepo;
  today: string;
  version: number;
  search?: PlacesApi;
  lang: string;
  changed: () => void;
}) {
  const { t } = useTranslation();
  const { pt, page, repo, book, today, version } = p;
  const [chosen, setChosen] = useState<string | null>(null);
  const [person, setPerson] = useState<{ contact: Contact | null } | null>(null);
  const [place, setPlace] = useState<{ place: Place | null } | null>(null);
  const { contacts, places } = useMemo(() => {
    void version;
    return { contacts: book.contacts(), places: book.places() };
  }, [book, version]);
  const who = contacts.find((c) => c.uuid === chosen) ?? contacts[0] ?? null;
  const facts = useMemo(() => {
    void version;
    if (!who) return null;
    const with_ = new Set(book.eventsWith(who.email));
    const theirs = (from: string, to: string) =>
      repo
        .eventsInRange(from, to)
        .filter((e) => with_.has(e.uuid) || with_.has(e.masterUuid))
        .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
    const ahead = repo.eventsInRange(today, addDaysIso(today, 365));
    return {
      birthday: birthdayOf(ahead, who.name)?.date ?? null,
      next: theirs(today, addDaysIso(today, 180))[0] ?? null,
      seen: theirs(addDaysIso(today, -365), addDaysIso(today, -1)).length,
    };
  }, [repo, book, who, today, version]);

  const title = (text: string) => (
    <Text
      style={{
        flex: 1,
        color: pt.ink,
        fontSize: 21,
        fontWeight: '700',
        letterSpacing: -0.8,
        fontFamily: pt.serif,
      }}
    >
      {text}
    </Text>
  );
  const fact = (label: string, value: string, tint: ReturnType<typeof sheetTheme>) => (
    <View
      key={label}
      style={{
        flex: 1,
        borderRadius: 14,
        paddingVertical: 9,
        paddingHorizontal: 11,
        backgroundColor: tint.fill,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: tint.label, fontSize: 11.5, fontWeight: '500', fontFamily: pt.sans }}
      >
        {label}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          color: pt.ink,
          fontSize: 14,
          fontWeight: '600',
          marginTop: 2,
          fontFamily: pt.sans,
        }}
      >
        {value}
      </Text>
    </View>
  );
  const tint = who ? sheetTheme(page, personColor(who.email)) : null;

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ gap: 15, paddingHorizontal: 18, paddingVertical: 6 }}
      >
        {contacts.map((c) => {
          const color = personColor(c.email);
          const on = c.uuid === who?.uuid;
          return (
            <Pressable
              key={c.uuid}
              testID={`person-${c.uuid}`}
              accessibilityRole="button"
              accessibilityLabel={c.name}
              accessibilityState={{ selected: on }}
              onPress={() => setChosen(c.uuid)}
              style={{ alignItems: 'center', gap: 8, width: 64 }}
            >
              <View
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: color,
                  boxShadow: on ? `0 0 0 3px ${p.pt.card}, 0 0 0 5px ${pt.ink}` : undefined,
                }}
              >
                <Text
                  style={{
                    color: mix(color, '#000000', 0.24),
                    fontSize: 25,
                    fontWeight: '700',
                    fontFamily: pt.sans,
                  }}
                >
                  {(c.name || c.email).slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={{ color: pt.ink, fontSize: 13, fontWeight: '600', fontFamily: pt.sans }}
              >
                {c.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          testID="person-new"
          accessibilityRole="button"
          onPress={() => setPerson({ contact: null })}
          style={{ alignItems: 'center', gap: 8, width: 64 }}
        >
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1.4,
              borderColor: pt.hair2,
            }}
          >
            <SheetGlyph name="plus" color={pt.accentInk} size={22} stroke={2.2} />
          </View>
          <Text
            style={{ color: pt.accentInk, fontSize: 13, fontWeight: '600', fontFamily: pt.sans }}
          >
            {t('planner.pers_nuova')}
          </Text>
        </Pressable>
      </ScrollView>

      {who && tint && facts ? (
        <View
          testID="person-card"
          style={{ marginTop: 14, borderRadius: 20, padding: 14, backgroundColor: tint.sheet }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: pt.ink,
                  fontSize: 19,
                  fontWeight: '700',
                  letterSpacing: -0.6,
                  fontFamily: pt.sans,
                }}
              >
                {who.name}
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: tint.label, fontSize: 13.5, fontFamily: pt.sans }}
              >
                {who.email}
              </Text>
            </View>
            <Pressable
              testID="person-edit"
              accessibilityRole="button"
              accessibilityLabel={t('planner.modifica')}
              hitSlop={8}
              onPress={() => setPerson({ contact: who })}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tint.fill,
              }}
            >
              <SheetGlyph name="pen" color={pt.ink} size={17} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 13 }}>
            {fact(
              t('planner.cal_compleanno'),
              facts.birthday ? whenShort(facts.birthday, today, t) : '–',
              tint,
            )}
            {fact(
              t('planner.pers_prossima'),
              facts.next
                ? `${whenShort(facts.next.date, today, t)}${facts.next.allDay ? '' : ` ${facts.next.start}`}`
                : '–',
              tint,
            )}
            {fact(t('planner.pers_visti'), t('planner.pers_volte', { n: facts.seen }), tint)}
          </View>
        </View>
      ) : (
        <Text
          testID="contacts-empty"
          style={{ color: pt.ink3, fontSize: 13, marginTop: 10, fontFamily: pt.sans }}
        >
          {t('planner.la_rubrica_e_ancora_vuota')}
        </Text>
      )}

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          marginTop: 26,
          marginBottom: 11,
          paddingHorizontal: 2,
        }}
      >
        {title(t('planner.luoghi'))}
        <Pressable
          testID="place-new"
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => setPlace({ place: null })}
        >
          <Text
            style={{ color: pt.accentInk, fontSize: 14.5, fontWeight: '600', fontFamily: pt.sans }}
          >
            ＋ {t('planner.luogo_nuovo')}
          </Text>
        </Pressable>
      </View>
      {places.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -16 }}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}
        >
          {places.map((pl, i) => {
            const color = EVENT_COLORS[(i * 3 + 1) % (EVENT_COLORS.length - 1)]!.hex;
            const has = pl.place_lat !== null && pl.place_lon !== null;
            return (
              <Pressable
                key={pl.uuid}
                testID={`place-${pl.uuid}`}
                accessibilityRole="button"
                accessibilityLabel={pl.label}
                onPress={() => setPlace({ place: pl })}
                style={{
                  width: 190,
                  borderRadius: 20,
                  overflow: 'hidden',
                  backgroundColor: pt.fill,
                }}
              >
                <View
                  style={{
                    height: 88,
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    backgroundColor: mix(color, page.card, 0.3),
                  }}
                >
                  {has ? (
                    <Image
                      source={{ uri: osmTile(pl.place_lat!, pl.place_lon!, 15) }}
                      resizeMode="cover"
                      style={{
                        position: 'absolute',
                        width: '100%',
                        height: '100%',
                        opacity: pt.dark ? 0.55 : 0.9,
                      }}
                    />
                  ) : null}
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: color,
                    }}
                  >
                    <SheetGlyph
                      name="pin"
                      color={mix(color, '#000000', 0.24)}
                      size={18}
                      stroke={2.2}
                    />
                  </View>
                </View>
                <View style={{ paddingHorizontal: 13, paddingTop: 10, paddingBottom: 13 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: pt.ink,
                      fontSize: 15.5,
                      fontWeight: '700',
                      fontFamily: pt.sans,
                    }}
                  >
                    {pl.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: pt.ink3, fontSize: 12.5, marginTop: 2, fontFamily: pt.sans }}
                  >
                    {pl.address || pl.keywords || ' '}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <Text testID="places-empty" style={{ color: pt.ink3, fontSize: 13, fontFamily: pt.sans }}>
          {t('planner.app_nessun_luogo')}
        </Text>
      )}

      {person ? (
        <PersonSheet
          page={page}
          book={book}
          contact={person.contact}
          onClose={() => setPerson(null)}
          onSaved={(uuid) => {
            setPerson(null);
            setChosen(uuid);
            p.changed();
          }}
        />
      ) : null}
      {place ? (
        <PlaceSheet
          page={page}
          book={book}
          place={place.place}
          search={p.search}
          lang={p.lang}
          onClose={() => setPlace(null)}
          onSaved={() => {
            setPlace(null);
            p.changed();
          }}
        />
      ) : null}
    </>
  );
}

/** Il tasto per eliminare, in fondo a un foglio colorato. */
export function DeleteRow(p: { pt: PlannerTheme; testID: string; onPress: () => void }) {
  const { t } = useTranslation();
  const color = p.pt.dark ? '#FFB4AB' : '#A33D35';
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      onPress={p.onPress}
      style={{
        height: 50,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        borderRadius: 15,
        backgroundColor: p.pt.fill,
      }}
    >
      <SheetGlyph name="trash" color={color} size={18} />
      <Text style={{ color, fontSize: 15, fontWeight: '500', fontFamily: p.pt.sans }}>
        {t('planner.elimina')}
      </Text>
    </Pressable>
  );
}

export function PersonSheet(p: {
  page: PlannerTheme;
  book: BookRepo;
  contact: Contact | null;
  onClose: () => void;
  onSaved: (uuid: string | null) => void;
}) {
  const { t } = useTranslation();
  const { book, contact } = p;
  const [name, setName] = useState(contact?.name ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const color = email.includes('@') ? personColor(email.trim().toLowerCase()) : null;
  const pt = sheetTheme(p.page, color);
  const save = () => {
    const clean = cleanEmail(email);
    if (!clean) return setError(t('planner.app_email_non_valida'));
    const uuid = contact
      ? book.updateContact(contact.uuid, { name: name.trim(), email: clean })
        ? contact.uuid
        : null
      : book.addContact(clean, name);
    if (!uuid) return setError(t('planner.app_email_gia'));
    p.onSaved(uuid);
  };
  return (
    <TintSheet
      pt={pt}
      id="person"
      kicker={t('planner.persona')}
      onSave={save}
      onClose={p.onClose}
      name={{
        value: name,
        placeholder: t('planner.nome'),
        onChange: setName,
        focus: !contact,
      }}
    >
      <Field pt={pt} gap={18} label="Email" labelColor={pt.label}>
        <TextInput
          testID="person-email"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setError(null);
          }}
          onSubmitEditing={save}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('planner.ph_email_contatto')}
          placeholderTextColor={pt.ink3}
          style={{
            ...fieldBox(pt),
            height: 48,
            paddingHorizontal: 14,
            color: pt.ink,
            fontSize: 16,
            fontFamily: pt.sans,
          }}
        />
        {error ? (
          <Text
            testID="person-error"
            accessibilityRole="alert"
            style={{
              color: pt.dark ? '#FFB4AB' : '#A33D35',
              fontSize: 13,
              marginTop: 8,
              marginHorizontal: 2,
            }}
          >
            {error}
          </Text>
        ) : null}
      </Field>
      {contact ? (
        <DeleteRow
          pt={pt}
          testID="person-delete"
          onPress={() =>
            Alert.alert(t('planner.elimino_nome', { nome: contact.name }), undefined, [
              { text: t('comune.annulla'), style: 'cancel' },
              {
                text: t('planner.elimina'),
                style: 'destructive',
                onPress: () => {
                  book.removeContact(contact.uuid);
                  p.onSaved(null);
                },
              },
            ])
          }
        />
      ) : null}
    </TintSheet>
  );
}

export function PlaceSheet(p: {
  page: PlannerTheme;
  book: BookRepo;
  place: Place | null;
  search?: PlacesApi;
  lang: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const { book, place } = p;
  const pt = sheetTheme(p.page, '#62CDA4');
  const [label, setLabel] = useState(place?.label ?? '');
  const [address, setAddress] = useState(place?.address ?? '');
  const [words, setWords] = useState(place?.keywords ?? '');
  /** il punto che il luogo ha già: resta finché non se ne sceglie un altro o si riscrive l'indirizzo */
  const [kept, setKept] = useState(
    place && place.place_lat !== null && place.place_lon !== null
      ? { lat: place.place_lat, lon: place.place_lon }
      : null,
  );
  const search = usePlaceSearch(p.search, p.lang);
  const chosen = usePlacePick(p.search, p.lang);
  const save = () => {
    if (!label.trim()) return;
    const point = chosen.place
      ? {
          placeName: chosen.place.name ?? null,
          lat: chosen.place.lat ?? null,
          lon: chosen.place.lon ?? null,
          ref: chosen.place.ref ?? null,
        }
      : kept
        ? {}
        : { placeName: null, lat: null, lon: null, ref: null };
    if (place) book.updatePlace(place.uuid, { label, address, keywords: words, ...point });
    else book.addPlace({ label, address, keywords: words, ...point });
    p.onSaved();
  };
  const input = {
    ...fieldBox(pt),
    height: 48,
    paddingHorizontal: 14,
    color: pt.ink,
    fontSize: 16,
    fontFamily: pt.sans,
  } as const;
  return (
    <TintSheet
      pt={pt}
      id="place"
      kicker={t('planner.luogo')}
      onSave={save}
      onClose={p.onClose}
      name={{
        value: label,
        placeholder: t('planner.nome'),
        onChange: setLabel,
        max: 60,
        focus: !place,
      }}
    >
      <Field pt={pt} gap={18} label={t('planner.app_indirizzo')} labelColor={pt.label}>
        <TextInput
          testID="place-address"
          value={address}
          onChangeText={(v) => {
            setAddress(v);
            // scrivendo a mano l'aggancio cade
            chosen.clear();
            setKept(null);
            search.type(v);
          }}
          onBlur={() => setTimeout(search.close, 200)}
          placeholder={t('planner.cerca_un_indirizzo_o_un')}
          placeholderTextColor={pt.ink3}
          style={input}
        />
        <PlaceHits
          pt={pt}
          hits={search.hits}
          onPick={(h) => {
            search.close();
            setAddress(h.full || h.name);
            if (!label.trim()) setLabel(h.name.slice(0, 60));
            chosen.pick(h);
          }}
        />
        {chosen.place ? (
          <PlaceStatus
            pt={pt}
            place={chosen.place}
            waiting={chosen.waiting}
            onClear={chosen.clear}
          />
        ) : kept ? (
          <View style={{ marginTop: 9 }}>
            <PlaceMap pt={pt} lat={kept.lat} lon={kept.lon} name={label} />
          </View>
        ) : null}
        {chosen.notFound ? (
          <Text testID="place-not-found" style={{ color: pt.ink3, fontSize: 12.5, marginTop: 7 }}>
            {t('planner.posizione_non_trovata_resta_il')}
          </Text>
        ) : null}
      </Field>
      <Field pt={pt} gap={18} label={t('planner.cat_parole')} labelColor={pt.label}>
        <TextInput
          testID="place-words"
          value={words}
          onChangeText={setWords}
          autoCapitalize="none"
          placeholder={t('planner.parole_che_lo_agganciano_separate')}
          placeholderTextColor={pt.ink3}
          style={input}
        />
        <Text style={{ color: pt.label, fontSize: 13, marginTop: 8, marginHorizontal: 2 }}>
          {t('planner.luogo_spiega')}
        </Text>
      </Field>
      {place ? (
        <DeleteRow
          pt={pt}
          testID="place-delete"
          onPress={() =>
            Alert.alert(t('planner.elimino_nome', { nome: place.label }), undefined, [
              { text: t('comune.annulla'), style: 'cancel' },
              {
                text: t('planner.elimina'),
                style: 'destructive',
                onPress: () => {
                  book.removePlace(place.uuid);
                  p.onSaved();
                },
              },
            ])
          }
        />
      ) : null}
    </TintSheet>
  );
}
