import DateTimePicker from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { FlashcardsRepo } from '@/features/flashcards/repo';
import type { LanguagesRepo } from '@/features/languages/repo';
import { askMove, CONFLICT_KEY, pickLangs } from '@/features/flashcards/DeckLinkSheet';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { WritingScroll } from '@/ui/keyboard';

import { CustomColor } from './CustomColor';
import { minutes, step, type DeckChoice, type Times } from './draft';
import type { Project } from './logic';
import { nameColor, tint } from './look';
import { LowSheet } from './LowSheet';
import { useNv } from './NewProjectParts';
import { MENU_COLORS } from './MenuWindow';
import { PjGlyph, Rainbow } from './PjLook';

const dayOf = (iso: string) => new Date(`${iso}T12:00:00`);
export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function Head({ title, onClose }: { title: string; onClose: () => void }) {
  const c = useNv();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{ flex: 1, color: c.t, fontSize: 24, fontWeight: '800', letterSpacing: -1.08 }}
      >
        {title}
      </Text>
      <Pressable
        testID="new-sheet-done"
        accessibilityRole="button"
        hitSlop={10}
        onPress={onClose}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Text style={{ color: c.link, fontSize: 16.5, fontWeight: '700' }}>{t('nuovo.fine')}</Text>
      </Pressable>
    </View>
  );
}

function Line({
  testID,
  label,
  first,
  onPress,
  right,
  color,
}: {
  testID: string;
  label: string;
  first?: boolean;
  onPress: () => void;
  right?: ReactNode;
  color?: string;
}) {
  const c = useNv();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
      }}
    >
      <Text style={{ flex: 1, color: color ?? c.t, fontSize: 17, fontWeight: '600' }}>{label}</Text>
      {right}
    </Pressable>
  );
}

const inside = { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 22 };

/* ---------------- the time ---------------- */

const CHIPS = {
  day: [0, 10, 15, 20, 25, 30, 40, 45, 60, 90, 120],
  all: [0, 60, 120, 300, 600, 1200, 2400],
};

/** So many minutes a day, so many hours in all, or both. */
export function TimeSheet({
  title,
  value,
  color,
  onChange,
  onClose,
}: {
  title: string;
  value: Times;
  color: string;
  onChange: (t: Times) => void;
  onClose: () => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  const full = tint(color).full;
  const set = (which: 'day' | 'all', m: number) => {
    haptic.select();
    onChange({ day: value.day, all: value.all, [which]: m });
  };
  const round = (which: 'day' | 'all', by: 1 | -1) => (
    <Pressable
      testID={`new-time-${which}-${by > 0 ? 'more' : 'less'}`}
      accessibilityRole="button"
      accessibilityLabel={t(by > 0 ? 'nuovo.piu' : 'nuovo.meno')}
      onPress={() => set(which, step(which, value[which], by))}
      style={({ pressed }) => ({
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: by > 0 ? full : c.key,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <PjGlyph
        name={by > 0 ? 'plus' : 'minus'}
        color={by > 0 ? '#fff' : c.t}
        size={19}
        width={2.6}
      />
    </Pressable>
  );
  const block = (which: 'day' | 'all', label: string) => (
    <View
      style={{
        paddingTop: 10,
        paddingBottom: 4,
        borderTopWidth: which === 'all' ? 1 : 0,
        borderTopColor: c.line,
      }}
    >
      <Text style={{ color: c.t3, fontSize: 14, fontWeight: '700' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {round(which, -1)}
        <Text
          testID={`new-time-${which}`}
          style={{
            color: c.t,
            fontSize: 40,
            fontWeight: '800',
            letterSpacing: -2,
            fontVariant: ['tabular-nums'],
          }}
        >
          {value[which] ? minutes(value[which]) : '–'}
        </Text>
        {round(which, 1)}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20, marginVertical: 8 }}
        contentContainerStyle={{ gap: 7, paddingHorizontal: 20 }}
      >
        {CHIPS[which].map((m) => {
          const on = value[which] === m;
          return (
            <Pressable
              key={m}
              testID={`new-time-${which}-${m}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => set(which, m)}
              style={{
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: 20,
                justifyContent: 'center',
                backgroundColor: on ? c.t : c.key,
              }}
            >
              <Text style={{ color: on ? c.bg : c.t, fontSize: 14.5, fontWeight: '700' }}>
                {m ? minutes(m) : t('nuovo.nessuno')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
  return (
    <LowSheet testID="new-time-sheet" label={title} onClose={onClose}>
      <WritingScroll contentContainerStyle={inside} bounces={false}>
        <Head title={title} onClose={onClose} />
        {block('day', t('nuovo.ogni_giorno'))}
        {block('all', t('nuovo.tutto'))}
      </WritingScroll>
    </LowSheet>
  );
}

/* ---------------- the colour ---------------- */

export function ColorSheet({
  value,
  own,
  canFollow,
  onPick,
  onClose,
}: {
  /** the colour seen now */
  value: string;
  /** false = it is the one of who is above */
  own: boolean;
  canFollow: boolean;
  onPick: (hex: string | null) => void;
  onClose: () => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  const now = value.toUpperCase();
  return (
    <LowSheet testID="new-color-sheet" label={t('nuovo.colore')} onClose={onClose}>
      <View style={inside}>
        <Head title={t('nuovo.colore')} onClose={onClose} />
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            rowGap: 14,
            paddingTop: 8,
            paddingBottom: 14,
          }}
        >
          {MENU_COLORS.map((x) => (
            <View key={x} style={{ width: `${100 / 6}%`, alignItems: 'center' }}>
              <Pressable
                testID={`new-color-${x}`}
                accessibilityRole="button"
                accessibilityLabel={x}
                accessibilityState={{ selected: x === now }}
                onPress={() => {
                  haptic.select();
                  onPick(x);
                }}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: x,
                  boxShadow: x === now ? `0 0 0 3px ${c.sheet}, 0 0 0 5.5px ${c.t}` : undefined,
                }}
              >
                {x === now ? <PjGlyph name="ok" color="#fff" size={20} width={3.2} /> : null}
              </Pressable>
            </View>
          ))}
        </View>
        {canFollow ? (
          <Line
            first
            testID="new-color-follow"
            label={t('nuovo.come_sopra')}
            onPress={() => onPick(null)}
            right={own ? null : <PjGlyph name="ok" color={c.link} size={20} width={2.8} />}
          />
        ) : null}
        <CustomColor
          value={value}
          onPick={onPick}
          button={(open) => (
            <Line
              first={!canFollow}
              testID="new-color-other"
              label={t('nuovo.altro_colore')}
              onPress={open}
              right={<Rainbow size={28} />}
            />
          )}
        />
      </View>
    </LowSheet>
  );
}

/* ---------------- the date ---------------- */

/** The calendar of the iPhone; Android opens its own window. */
export function DateSheet({
  value,
  today,
  color,
  onPick,
  onClose,
}: {
  value: string | null;
  today: string;
  color: string;
  onPick: (day: string | null) => void;
  onClose: () => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  return (
    <LowSheet testID="new-date-sheet" label={t('nuovo.data')} onClose={onClose}>
      <View style={inside}>
        <Head title={t('nuovo.data')} onClose={onClose} />
        <View style={{ marginHorizontal: -8, alignItems: 'center' }}>
          <DateTimePicker
            testID="new-date"
            value={dayOf(value ?? today)}
            mode="date"
            display="inline"
            accentColor={nameColor(color, c.dark)}
            themeVariant={c.dark ? 'dark' : 'light'}
            onValueChange={(_, d) => {
              if (d) onPick(isoOf(d));
            }}
          />
        </View>
        {value ? (
          <Line
            testID="new-date-remove"
            label={t('prima.togli_data')}
            color={c.red}
            onPress={() => {
              onPick(null);
              onClose();
            }}
          />
        ) : null}
      </View>
    </LowSheet>
  );
}

/* ---------------- the deck ---------------- */

export function DeckSheet({
  value,
  repo,
  languages,
  projects,
  onPick,
  onClose,
}: {
  value: Exclude<DeckChoice, null>;
  repo: FlashcardsRepo | null;
  languages: LanguagesRepo | null;
  projects: Project[];
  onPick: (d: Exclude<DeckChoice, null>) => void;
  onClose: () => void;
}) {
  const c = useNv();
  const { t, i18n } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const decks = repo?.decks() ?? [];
  const langs = pickLangs(languages, i18n.language === 'en' ? 'en' : 'it');
  const tick = <PjGlyph name="ok" color={c.link} size={20} width={2.8} />;
  const take = (d: Exclude<DeckChoice, null>) => {
    onPick(d);
    onClose();
  };
  const projectName = (id: string | null | undefined) =>
    projects.find((x) => x.uuid === id)?.name ?? '';
  const choose = (uuid: string | null) => {
    const deck = decks.find((d) => d.uuid === uuid);
    if (!deck) {
      take('none');
      return;
    }
    const chosen = { uuid: deck.uuid, name: deck.name };
    const taken = repo?.deckLinkConflict(deck.uuid, '');
    if (!taken) {
      take(chosen);
      return;
    }
    // a deck is of one project only: it comes to this one if he says so
    const name = decks.find((d) => d.uuid === taken.deck)?.name ?? '';
    const from = projectName(taken.project);
    if (taken.kind === 'self') askMove(t, name, from, () => take({ ...chosen, move: true }));
    else setProblem(t(CONFLICT_KEY[taken.kind], { materia: name, progetto: from }));
  };
  const chooseLang = (uuid: string) => {
    const name = langs.find((l) => l.uuid === uuid)?.name ?? '';
    const from = projectName(languages?.course(uuid)?.project_uuid);
    const go = () => take({ uuid, name, lang: true });
    if (from) askMove(t, name, from, go);
    else go();
  };
  return (
    <LowSheet testID="new-deck-sheet" label={t('nuovo.mazzo')} onClose={onClose}>
      <WritingScroll contentContainerStyle={inside} keyboardShouldPersistTaps="handled">
        <Head title={t(choosing ? 'nuovo.mazzo_scegli' : 'nuovo.mazzo')} onClose={onClose} />
        {choosing ? (
          <View style={{ gap: 12 }}>
            {problem ? (
              <Text testID="new-deck-problem" style={{ color: c.red, fontSize: 14.5 }}>
                {problem}
              </Text>
            ) : null}
            <DeckPicker
              decks={decks}
              value={typeof value === 'object' ? value.uuid : null}
              onPick={choose}
              langs={langs}
              onLang={chooseLang}
            />
          </View>
        ) : (
          <>
            <Line
              first
              testID="new-deck-new"
              label={t('nuovo.mazzo_nuovo')}
              onPress={() => take('new')}
              right={value === 'new' ? tick : null}
            />
            {decks.length || langs.length ? (
              <Line
                testID="new-deck-choose"
                label={typeof value === 'object' ? value.name : t('nuovo.mazzo_scegli')}
                onPress={() => setChoosing(true)}
                right={
                  typeof value === 'object' ? (
                    tick
                  ) : (
                    <PjGlyph name="right" color={c.link} size={17} width={2.5} />
                  )
                }
              />
            ) : null}
            <Line
              testID="new-deck-none"
              label={t('nuovo.mazzo_senza')}
              onPress={() => take('none')}
              right={value === 'none' ? tick : null}
            />
          </>
        )}
      </WritingScroll>
    </LowSheet>
  );
}

/* ---------------- leaving, and where the photo comes from ---------------- */

export function LeaveSheet({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const c = useNv();
  const { t } = useTranslation();
  const button = (testID: string, label: string, color: string, onPress: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.key,
      }}
    >
      <Text style={{ color, fontSize: 16.5, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <LowSheet testID="new-leave" label={t('nuovo.lascia')} onClose={onStay}>
      <View style={inside}>
        <Text
          style={{
            marginTop: 12,
            marginBottom: 16,
            color: c.t,
            fontSize: 20,
            fontWeight: '800',
            letterSpacing: -0.6,
            textAlign: 'center',
          }}
        >
          {t('nuovo.lascia')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {button('new-stay', t('nuovo.resta'), c.t, onStay)}
          {button('new-leave-yes', t('nuovo.lascia_si'), c.red, onLeave)}
        </View>
      </View>
    </LowSheet>
  );
}

export function PhotoSheet({
  onPick,
  onClose,
  onDismiss,
}: {
  onPick: (from: 'camera' | 'library') => void;
  onClose: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <LowSheet
      testID="new-photo-sheet"
      label={t('nuovo.foto')}
      onClose={onClose}
      onDismiss={onDismiss}
    >
      <View style={inside}>
        <Head title={t('nuovo.foto')} onClose={onClose} />
        <Line
          first
          testID="new-photo-camera"
          label={t('comune.app_foto_scatta')}
          onPress={() => onPick('camera')}
        />
        <Line
          testID="new-photo-library"
          label={t('comune.app_foto_libreria')}
          onPress={() => onPick('library')}
        />
      </View>
    </LowSheet>
  );
}
