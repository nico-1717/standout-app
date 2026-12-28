import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import type { PhotoOutline } from '@/core/account/accountApi';
import { pickToRead } from '@/core/media/pickImage';
import { useKeyboardHeight } from '@/features/flashcards/BarDock';
import { useToast } from '@/features/pomodoro/ChoiceSheet';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { useAfterClose } from '@/ui/useAfterClose';

import { createTree, partsOf, type TreeRepos } from './createTree';
import {
  append,
  canGoIn,
  colorOf,
  daysFrom,
  deckOf,
  enter,
  erase,
  fromOutline,
  insert,
  isBlank,
  newDraft,
  partColor,
  shift,
  similar,
  somethingWritten,
  withDate,
  type Draft,
  type Move,
  type WorkKind,
} from './draft';
import { byId, inheritedColor, type Project } from './logic';
import { mix, nameColor, SWATCHES } from './look';
import { longDate } from './ProjectHead';
import {
  PageHead,
  PastePage,
  PhotoPage,
  TicksPage,
  chosen,
  tickList,
  type TickList,
} from './NewProjectPages';
import {
  FieldButton,
  Fields,
  KindRow,
  NameField,
  Offer,
  PartRow,
  rowHeight,
  shortDate,
  ToolBar,
  useNv,
  useTimes,
} from './NewProjectParts';
import {
  ColorSheet,
  DateSheet,
  DeckSheet,
  isoOf,
  LeaveSheet,
  PhotoSheet,
  TimeSheet,
} from './NewProjectSheets';
import { readOutline } from './outline';
import { ProjectSheet } from './ProjectSheet';
import { PjGlyph } from './PjLook';

/** as many photos as the server reads together */
const MAX_PHOTOS = 6;
/** the iPhone says «delete» twice for one key now and then */
const TWICE_MS = 50;

/** A colour that no other main project has yet. */
export function freeColor(all: Project[]): string {
  const roots = all.filter((p) => !p.parent_uuid);
  const used = new Set(roots.map((p) => (p.color ?? '').toUpperCase()));
  return (
    SWATCHES.find((x) => !used.has(x.toUpperCase())) ?? SWATCHES[roots.length % SWATCHES.length]!
  );
}

interface Page {
  d: Draft;
  /** what is being written: a part, 0 = the project */
  cur: number;
  /** a field to go to; `see` = only to bring into sight */
  go: { id: number; n: number; see?: boolean } | null;
}
const move = (s: Page, m: Move): Page => ({
  d: { ...s.d, parts: m.parts },
  cur: m.at,
  go: { id: m.at, n: (s.go?.n ?? 0) + 1 },
});

type SheetKind =
  { kind: 'time' | 'color' | 'date'; at: number } | { kind: 'deck' | 'leave' | 'photo' };
type Pane =
  | { kind: 'paste' }
  | { kind: 'photo'; uris: string[]; problem: string | null }
  | { kind: 'ticks'; list: TickList };

/**
 * «New project» (and «New sub-project»): the big name, the kind of work, the date, the time and the deck, and the parts written one
 * per line with their levels, or copied from another project, pasted, read from a photo. Everything is saved together with «Done».
 * The same as the website's nuovo.js.
 */
export function NewProject({
  parent,
  name = '',
  all,
  repos,
  today,
  readPhoto,
  onSaved,
  onClose,
}: {
  parent: string | null;
  name?: string;
  all: Project[];
  repos: TreeRepos;
  today: string;
  readPhoto: (photos: string[]) => Promise<PhotoOutline>;
  onSaved: (uuid: string) => void;
  onClose: () => void;
}) {
  const c = useNv();
  const { t, i18n } = useTranslation();
  const times = useTimes();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700;
  const keyboard = useKeyboardHeight();
  const toast = useToast(120);
  const after = useAfterClose();

  const [{ d, cur, go }, setPage] = useState<Page>(() => ({
    d: newDraft({
      parent,
      name,
      base: inheritedColor(byId(all), parent),
      color: parent ? null : freeColor(all),
    }),
    cur: 0,
    go: null,
  }));
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [pane, setPane] = useState<Pane | null>(null);
  const [picking, setPicking] = useState(false);
  const [pasted, setPasted] = useState('');

  const set = (patch: Partial<Draft>) => setPage((s) => ({ ...s, d: { ...s.d, ...patch } }));
  const at = d.parts.find((p) => p.id === cur) ?? null;
  const color = colorOf(d);
  const lit = nameColor(color, c.dark);
  const up = parent ? all.find((p) => p.uuid === parent) : undefined;
  const lang = i18n.language;
  const say = (what: string) => toast.show(what);

  /* ---------------- where one is writing ---------------- */

  const fields = useRef(new Map<number, TextInputInstance>());
  const nameField = useRef<TextInputInstance>(null);
  const setRef = useCallback((id: number, el: TextInputInstance | null) => {
    if (el) fields.current.set(id, el);
    else fields.current.delete(id);
  }, []);
  useEffect(() => {
    if (go && !go.see) (go.id ? fields.current.get(go.id) : nameField.current)?.focus();
  }, [go]);

  // the line being written stays in sight, above the keyboard and the tools
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const [room, setRoom] = useState(0);
  const [top, setTop] = useState(0);
  const see = go?.see ? go.id : cur;
  const spot = useMemo(() => {
    const i = d.parts.findIndex((p) => p.id === see);
    if (i < 0) return null;
    const y = d.parts.slice(0, i).reduce((s, p) => s + rowHeight(p.level), top + 6);
    return { y, end: y + rowHeight(d.parts[i]!.level) };
  }, [d.parts, see, top]);
  const spotY = spot?.y ?? -1;
  const spotEnd = spot?.end ?? -1;
  useEffect(() => {
    if (spotY < 0 || !room) return undefined;
    // the new line has to be there before going to it
    const f = requestAnimationFrame(() => {
      const from = offset.current;
      if (spotY < from) scroll.current?.scrollTo({ y: Math.max(0, spotY - 20), animated: true });
      else if (spotEnd > from + room)
        scroll.current?.scrollTo({ y: spotEnd - room + 16, animated: true });
    });
    return () => cancelAnimationFrame(f);
  }, [spotY, spotEnd, room]);

  const onText = useCallback(
    (id: number, text: string) =>
      setPage((s) => ({
        ...s,
        d: { ...s.d, parts: s.d.parts.map((p) => (p.id === id ? { ...p, name: text } : p)) },
      })),
    [],
  );
  const onEnter = useCallback((id: number) => setPage((s) => move(s, enter(s.d.parts, id))), []);
  const erased = useRef(0);
  const onErase = useCallback((id: number) => {
    const now = Date.now();
    if (now - erased.current < TWICE_MS) return;
    erased.current = now;
    setPage((s) => move(s, erase(s.d.parts, id)));
  }, []);
  const onFocus = useCallback(
    (id: number) => setPage((s) => (s.cur === id ? s : { ...s, cur: id, go: null })),
    [],
  );
  const openSheet = useCallback((s: SheetKind) => {
    Keyboard.dismiss();
    setSheet(s);
  }, []);
  const onDetail = useCallback((id: number) => openSheet({ kind: 'time', at: id }), [openSheet]);

  /* ---------------- the tools ---------------- */

  const setDate = (id: number, day: string | null) =>
    setPage((s) => {
      if (id)
        return {
          ...s,
          d: { ...s.d, parts: s.d.parts.map((p) => (p.id === id ? { ...p, date: day } : p)) },
        };
      return {
        ...s,
        d: { ...s.d, date: day, kind: day && !withDate(s.d) ? 'due' : s.d.kind },
      };
    });
  const openDate = (id: number) => {
    const now = id ? (d.parts.find((p) => p.id === id)?.date ?? null) : d.date;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(`${now ?? today}T12:00:00`),
        mode: 'date',
        onValueChange: (_, x) => x && setDate(id, isoOf(x)),
      });
      return;
    }
    openSheet({ kind: 'date', at: id });
  };
  const setKind = (kind: WorkKind) => {
    haptic.select();
    set({ kind, ...(kind === 'daily' && !d.day ? { day: 30 } : {}) });
  };
  const openCopy = () => {
    Keyboard.dismiss();
    setPicking(true);
  };
  const openPaste = () => {
    Keyboard.dismiss();
    setPane({ kind: 'paste' });
  };
  const tool = (what: Parameters<Parameters<typeof ToolBar>[0]['onTool']>[0]) => {
    haptic.select();
    if (what === 'out' || what === 'in')
      setPage((s) => ({
        ...s,
        d: { ...s.d, parts: shift(s.d.parts, s.cur, what === 'in' ? 1 : -1) },
      }));
    else if (what === 'date') openDate(at?.id ?? 0);
    else if (what === 'color' || what === 'time') openSheet({ kind: what, at: at?.id ?? 0 });
    else if (what === 'copy') openCopy();
    else if (what === 'paste') openPaste();
    else openSheet({ kind: 'photo' });
  };

  /* ---------------- copy, paste, photo ---------------- */

  const copyFrom = (uuid: string | null) => {
    setPicking(false);
    const from = all.find((p) => p.uuid === uuid);
    if (!from) return;
    const parts = partsOf(repos, from.uuid);
    if (!parts.length) {
      say(t('nuovo.senza_parti'));
      return;
    }
    // the dates move together: the deadline of the old one goes on that of the new one
    const dates = parts.flatMap((p) => p.date ?? []).sort();
    const end = from.due_date ?? dates[dates.length - 1] ?? null;
    setPane({
      kind: 'ticks',
      list: tickList('copy', parts, {
        source: { name: from.name, color: from.color },
        rules: {
          times: true,
          dates: true,
          notes: false,
          days: end && d.date && dates.length ? daysFrom(end, d.date) : 0,
        },
      }),
    });
  };
  const readPasted = () => {
    const parts = fromOutline(readOutline(pasted, today));
    if (!parts.length) return;
    Keyboard.dismiss();
    setPane({ kind: 'ticks', list: tickList('paste', parts) });
  };
  /** goes up when the photo being read is no longer wanted */
  const reading = useRef(0);
  const photo = async (from: 'camera' | 'library') => {
    const mine = ++reading.current;
    let photos;
    try {
      photos = await pickToRead(from, MAX_PHOTOS);
    } catch {
      say(t('nuovo.foto_no'));
      return;
    }
    if (!photos.length || mine !== reading.current) return;
    const uris = photos.map((p) => p.uri);
    setPane({ kind: 'photo', uris, problem: null });
    try {
      const r = await readPhoto(photos.map((p) => p.data));
      if (mine !== reading.current) return;
      if (!r.parts.length) throw new Error(t('nuovo.foto_niente'));
      if (r.title) setPage((s) => (s.d.name.trim() ? s : { ...s, d: { ...s.d, name: r.title } }));
      setPane({
        kind: 'ticks',
        list: tickList('photo', fromOutline(r.parts), { photos: uris }),
      });
    } catch (e) {
      if (mine !== reading.current) return;
      // the server says what went wrong; without a connection the message is ours
      const told =
        e instanceof Error && e.message && !/network|fetch/i.test(e.message) ? e.message : '';
      setPane({ kind: 'photo', uris, problem: told || t('nuovo.foto_no') });
    }
  };
  const add = (list: TickList) => {
    setPage((s) => {
      const m = insert(s.d.parts, chosen(list), s.cur);
      return {
        d: { ...s.d, parts: m.parts },
        cur: 0,
        go: { id: m.at, n: (s.go?.n ?? 0) + 1, see: true },
      };
    });
    setPasted('');
    setPane(null);
    haptic.success();
  };

  /* ---------------- leaving and saving ---------------- */

  const back = () => {
    reading.current++;
    if (pane?.kind === 'ticks' && pane.list.from === 'paste') {
      setPane({ kind: 'paste' });
      return;
    }
    const again = pane?.kind === 'ticks' && pane.list.from === 'copy';
    setPane(null);
    if (again) setPicking(true);
  };
  const leave = () => {
    if (somethingWritten(d)) openSheet({ kind: 'leave' });
    else onClose();
  };
  const save = () => {
    if (!d.name.trim()) {
      say(t('nuovo.serve_nome'));
      nameField.current?.focus();
      return;
    }
    let made: string | null = null;
    try {
      made = createTree(repos, d);
    } catch {
      made = null;
    }
    if (!made) {
      say(t('nuovo.errore'));
      return;
    }
    haptic.success();
    onSaved(made);
  };

  /* ---------------- the page ---------------- */

  const title = t(parent ? 'nuovo.nuovo_sotto' : 'nuovo.nuovo');
  const blank = isBlank(d.parts);
  const deck = deckOf(d);
  const bar = mix(color, c.dark ? '#000000' : '#ffffff', c.dark ? 0.45 : 0.5);
  const first = !blank && d.parts.length === 1 ? 'nuovo.prima_parte_sola' : 'nuovo.prima_parte';
  const chosenAt = sheet && 'at' in sheet ? (d.parts.find((p) => p.id === sheet.at) ?? null) : null;
  const chosenColor = chosenAt ? partColor(d, d.parts.indexOf(chosenAt)) : color;

  const page: ReactNode = (
    <>
      <PageHead
        title={title}
        left={t('nuovo.annulla')}
        onLeft={leave}
        right={t('nuovo.fine')}
        onRight={save}
      />
      <ScrollView
        ref={scroll}
        testID="new-page"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        keyboardShouldPersistTaps="always"
        scrollEventThrottle={16}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
        onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <NameField
            inputRef={nameField}
            value={d.name}
            color={lit}
            onChange={(s) => set({ name: s })}
            onNext={() => setPage((s) => move(s, { parts: s.d.parts, at: s.d.parts[0]!.id }))}
            onFocus={() => onFocus(0)}
          />
          <Pressable
            testID="new-color"
            accessibilityRole="button"
            accessibilityLabel={t('nuovo.colore')}
            onPress={() => openSheet({ kind: 'color', at: 0 })}
            style={{
              width: 44,
              height: 44,
              marginRight: -8,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color }} />
          </Pressable>
        </View>
        <KindRow value={d.kind} color={color} onChange={setKind} />
        <Fields>
          {up ? (
            <FieldButton
              testID="new-inside"
              icon="folder"
              color={nameColor(d.base, c.dark)}
              text={t('nuovo.dentro', { n: up.name })}
              full
            />
          ) : null}
          {withDate(d) ? (
            <FieldButton
              testID="new-date-field"
              icon="flag"
              color={d.date ? c.due : undefined}
              text={d.date ? longDate(d.date, lang) : t('nuovo.data')}
              full={!!d.date}
              onPress={() => openDate(0)}
            />
          ) : null}
          <FieldButton
            testID="new-time-field"
            icon="timer"
            text={times(d) || t('nuovo.tempo')}
            full={!!(d.day || d.all)}
            onPress={() => openSheet({ kind: 'time', at: 0 })}
          />
          <FieldButton
            testID="new-deck-field"
            icon="cards"
            text={
              deck === 'new'
                ? t('nuovo.mazzo_nuovo')
                : deck === 'none'
                  ? t('nuovo.mazzo_no')
                  : deck.name
            }
            full={deck !== 'none'}
            onPress={() => openSheet({ kind: 'deck' })}
          />
        </Fields>
        <View style={{ paddingTop: 6 }} onLayout={(e) => setTop(e.nativeEvent.layout.y)}>
          {d.parts.map((p, i) => (
            <PartRow
              key={p.id}
              part={p}
              on={p.id === cur}
              color={nameColor(partColor(d, i), c.dark)}
              bar={bar}
              placeholder={t(d.parts.length > 1 ? 'nuovo.parte' : first)}
              date={p.date ? shortDate(p.date, lang) : null}
              detail={times(p)}
              setRef={setRef}
              onText={onText}
              onEnter={onEnter}
              onErase={onErase}
              onFocus={onFocus}
              onDetail={onDetail}
            />
          ))}
          {blank ? (
            <View style={{ paddingTop: 6 }}>
              <Offer
                testID="new-offer-copy"
                icon="cards"
                title={t('nuovo.copia_da')}
                sub={t('nuovo.copia_sub')}
                color={color}
                onPress={openCopy}
              />
              <Offer
                testID="new-offer-paste"
                icon="paste"
                title={t('nuovo.incolla')}
                sub={t('nuovo.incolla_sub')}
                color={color}
                onPress={openPaste}
              />
              <Offer
                testID="new-offer-photo"
                icon="photo"
                title={t('nuovo.foto')}
                sub={t('nuovo.foto_sub')}
                color={color}
                onPress={() => openSheet({ kind: 'photo' })}
              />
            </View>
          ) : (
            <Pressable
              testID="new-another"
              accessibilityRole="button"
              onPress={() => setPage((s) => move(s, append(s.d.parts)))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 50 }}
            >
              <PjGlyph name="plus" color={c.link} size={20} width={2.6} />
              <Text style={{ color: c.link, fontSize: 17, fontWeight: '700' }}>
                {t('nuovo.altra_parte')}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
      <ToolBar
        dot={at ? partColor(d, d.parts.indexOf(at)) : color}
        canOut={!!at && at.level > 1}
        canIn={!!at && canGoIn(d.parts, at.id)}
        onTool={tool}
      />
      <View style={{ height: keyboard ? 10 : (wide ? 4 : insets.bottom) + 12 }} />
    </>
  );

  const inner = (p: Pane) => {
    if (p.kind === 'paste')
      return (
        <>
          <PageHead
            inner
            title={t('nuovo.incolla')}
            left={t('nuovo.annulla')}
            onLeft={back}
            right={t('nuovo.leggi')}
            onRight={readPasted}
          />
          <PastePage value={pasted} onChange={setPasted} />
          <View style={{ height: keyboard ? 0 : insets.bottom }} />
        </>
      );
    if (p.kind === 'photo')
      return (
        <>
          <PageHead inner title={t('nuovo.foto')} left={t('nuovo.annulla')} onLeft={back} />
          <PhotoPage
            uris={p.uris}
            problem={p.problem}
            color={color}
            onAgain={() => {
              setPane(null);
              openSheet({ kind: 'photo' });
            }}
          />
        </>
      );
    const names = { copy: 'nuovo.copia_da', paste: 'nuovo.incolla', photo: 'nuovo.foto' } as const;
    return (
      <>
        <PageHead inner title={t(names[p.list.from])} left={t('nuovo.indietro')} onLeft={back} />
        <TicksPage
          list={p.list}
          color={color}
          into={d.name.trim()}
          date={d.date}
          bottom={wide ? 0 : insets.bottom}
          onChange={(list) => setPane({ kind: 'ticks', list })}
          onAdd={() => add(p.list)}
        />
      </>
    );
  };

  return (
    <Modal
      visible
      transparent={wide}
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={pane ? back : leave}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: wide ? 'rgba(0,0,0,.6)' : c.bg,
        }}
      >
        <View
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={
            wide
              ? {
                  width: 620,
                  height: Math.min(820, height - keyboard - 60),
                  paddingTop: 14,
                  borderRadius: 30,
                  overflow: 'hidden',
                  backgroundColor: c.sheet,
                }
              : { flex: 1, width: '100%', paddingTop: insets.top + 4 }
          }
        >
          {/* the page waits underneath, as it was, while another one is open */}
          <View style={pane ? { display: 'none' } : { flex: 1 }}>{page}</View>
          {pane ? <View style={{ flex: 1 }}>{inner(pane)}</View> : null}
          {toast.node}
        </View>
      </KeyboardAvoidingView>

      {sheet?.kind === 'time' ? (
        <TimeSheet
          title={t('nuovo.tempo_di', {
            n: (chosenAt ?? d).name.trim() || t(chosenAt ? 'nuovo.parte' : 'nuovo.nuovo'),
          })}
          value={chosenAt ?? d}
          color={color}
          onChange={(v) =>
            setPage((s) => ({
              ...s,
              d: chosenAt
                ? {
                    ...s.d,
                    parts: s.d.parts.map((p) => (p.id === chosenAt.id ? { ...p, ...v } : p)),
                  }
                : { ...s.d, ...v },
            }))
          }
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'color' ? (
        <ColorSheet
          value={chosenColor}
          own={!!(chosenAt ? chosenAt.color : d.color)}
          canFollow={!!chosenAt || !!parent}
          onPick={(hex) =>
            setPage((s) => ({
              ...s,
              d: chosenAt
                ? {
                    ...s.d,
                    parts: s.d.parts.map((p) => (p.id === chosenAt.id ? { ...p, color: hex } : p)),
                  }
                : { ...s.d, color: hex },
            }))
          }
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'date' ? (
        <DateSheet
          value={chosenAt ? chosenAt.date : d.date}
          today={today}
          color={color}
          onPick={(day) => setDate(chosenAt?.id ?? 0, day)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'deck' ? (
        <DeckSheet
          value={deck}
          repo={repos.flashcards ?? null}
          languages={repos.languages ?? null}
          projects={all}
          onPick={(v) => set({ deck: v })}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'leave' ? (
        <LeaveSheet onStay={() => setSheet(null)} onLeave={onClose} />
      ) : null}
      {sheet?.kind === 'photo' ? (
        <PhotoSheet
          onPick={(from) => {
            setSheet(null);
            after.run(() => void photo(from));
          }}
          onDismiss={after.onDismiss}
          onClose={() => setSheet(null)}
        />
      ) : null}
      <ProjectSheet
        visible={picking}
        testID="new-copy-sheet"
        title={t('nuovo.copia_da')}
        projects={all}
        // no project is marked: «Cancel» is only a button
        value=""
        noneLabel={t('nuovo.annulla')}
        top={{ label: t('nuovo.simili'), ids: similar(all, parent) }}
        onPick={copyFrom}
        onClose={() => setPicking(false)}
      />
    </Modal>
  );
}
