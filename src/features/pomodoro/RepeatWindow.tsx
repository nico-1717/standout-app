import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { ToDo } from '@/features/plan/repeat';
import type { Repeat } from '@/features/plan/repo';
import type { Project } from '@/features/projects/logic';
import { Text } from '@/ui/CappedText';
import { DateTimeField } from '@/ui/DateTimeField';
import { haptic } from '@/ui/motion';
import { Ic } from '@/ui/thin';

import {
  GlassHead,
  GlassMain,
  GlassPill,
  GlassRow,
  GlassSheet,
  GlassStep,
  useGlassTint,
  WHITE_VEIL,
} from './Glass';
import { moveMinutes, short, tints, weekdayOf, weekMinutes, type Tints } from './pageLogic';
import { nums } from './PageParts';
import { dateName, daysText, sentence } from './repeatText';
import { WeekColumns } from './WeekColumns';

/**
 * What repeats, from the Pomodoro page: the goal of each day of a project, a project to add (which one, then its days), everything
 * I repeat, and a block of the calendar for today. One window whose content changes; the days are saved when it is left, in any way.
 */

const NONE = [0, 0, 0, 0, 0, 0, 0];
const empty = (w: number[]) => !w.some((m) => m > 0);
const pad = (n: number) => String(n).padStart(2, '0');
function inAMonth(today: string): string {
  const d = new Date(`${today}T12:00:00`);
  d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type RepeatStart =
  /** `all` = one that does not repeat yet starts with every day, to be changed */
  | { kind: 'edit'; project: string; all?: boolean }
  | { kind: 'today'; row: ToDo }
  | { kind: 'add' }
  | { kind: 'list' };

type Screen =
  | { kind: 'edit' | 'until'; first: Repeat; now: Repeat }
  | { kind: 'today'; row: ToDo; minutes: number }
  | { kind: 'which' }
  | { kind: 'days'; project: string; base: number; week: number[] }
  | { kind: 'list' };

export function RepeatWindow({
  start,
  tint,
  today,
  projects,
  recent,
  repeats,
  lengthOf,
  above,
  onSave,
  onToday,
  solid,
  onClose,
}: {
  start: RepeatStart;
  tint: Tints;
  /** YYYY-MM-DD */
  today: string;
  /** in the order of the list */
  projects: Project[];
  /** the projects studied last */
  recent: string[];
  repeats: () => Repeat[];
  /** the length of the timer of a project: the minutes of a day put with a tap */
  lengthOf: (project: string) => number;
  /** «Polimi, 3 anno» */
  above: (project: string) => string;
  onSave: (
    project: string,
    week: number[] | null,
    until: string | null,
    skip: string | null,
  ) => void;
  /** the minutes of a block of the calendar today, 0 = take it off */
  onToday: (project: string, minutes: number) => void;
  /** the page under it is not of the colour of the project: the window has it all */
  solid?: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const name = (id: string) => projects.find((p) => p.uuid === id)?.name ?? '';
  const editOf = (project: string, all?: boolean): Screen => {
    const r = repeats().find((x) => x.project === project);
    if (!r) {
      const base = lengthOf(project);
      return { kind: 'days', project, base, week: all ? Array<number>(7).fill(base) : NONE };
    }
    const first = { ...r, skip: r.skip === today ? r.skip : null };
    return { kind: 'edit', first, now: first };
  };
  const [screen, setScreen] = useState<Screen>(() =>
    start.kind === 'edit'
      ? editOf(start.project, start.all)
      : start.kind === 'today'
        ? { kind: 'today', row: start.row, minutes: start.row.goal }
        : start.kind === 'add'
          ? { kind: 'which' }
          : { kind: 'list' },
  );
  const [held, setHeld] = useState(false);
  /** opened from «What I repeat»: every window goes back there */
  const fromList = start.kind === 'list';
  const leave = () => (fromList ? setScreen({ kind: 'list' }) : onClose());
  const weekday = weekdayOf(new Date(`${today}T12:00:00`).getTime());

  const save = (first: Repeat, r: Repeat) => {
    if (r.week.join() === first.week.join() && r.until === first.until && r.skip === first.skip)
      return;
    onSave(r.project, empty(r.week) ? null : r.week, r.until, r.skip);
  };
  const saveToday = (row: ToDo, minutes: number) => {
    if (minutes !== row.goal) onToday(row.project, minutes);
  };
  /** touching outside: what was changed is kept */
  const close = () => {
    if (screen.kind === 'edit' || screen.kind === 'until') save(screen.first, screen.now);
    if (screen.kind === 'today') saveToday(screen.row, screen.minutes);
    onClose();
  };
  const under = (project: string, text: string) => {
    const a = above(project);
    return a ? `${a}. ${text}` : text;
  };

  const body = (() => {
    if (screen.kind === 'edit') {
      const { first, now } = screen;
      const change = (patch: Partial<Repeat>) =>
        setScreen({ kind: 'edit', first, now: { ...now, ...patch } });
      const done = (r: Repeat) => {
        save(first, r);
        leave();
      };
      const every = first.week.every((m) => m > 0);
      return (
        <>
          <GlassHead
            title={name(now.project)}
            sub={under(now.project, t('pomodoro.pp_trascina'))}
            button={{
              label: t('pomodoro.storico_fatto'),
              onPress: () => done(now),
              testID: 'repeat-done',
            }}
          />
          <WeekColumns
            week={now.week}
            base={Math.max(...first.week)}
            today={weekday}
            onChange={(week) => change({ week })}
            onHold={setHeld}
          />
          <View style={{ marginTop: 8 }}>
            <GlassRow
              first
              testID="repeat-until"
              title={t('pomodoro.pp_fino_a')}
              value={now.until ? dateName(now.until, lang, today) : t('pomodoro.pp_lo_tolgo')}
              mark="right"
              onPress={() => setScreen({ kind: 'until', first, now })}
            />
            {now.week[weekday] || now.skip ? (
              <GlassRow
                testID="repeat-skip"
                title={t('pomodoro.pp_oggi_no')}
                value={t(now.skip ? 'pomodoro.pp_saltato' : 'pomodoro.pp_salta')}
                onPress={() => {
                  haptic.select();
                  if (now.skip) change({ skip: null });
                  else done({ ...now, skip: today });
                }}
              />
            ) : null}
            <GlassRow
              testID="repeat-stop"
              red
              title={t(every ? 'pomodoro.pp_smetti' : 'pomodoro.pp_smetti2')}
              onPress={() => done({ ...now, week: NONE })}
            />
          </View>
        </>
      );
    }
    if (screen.kind === 'until') {
      const { first, now } = screen;
      const month = inAMonth(today);
      const back = (until: string | null) =>
        setScreen({ kind: 'edit', first, now: { ...now, until } });
      const never = t('pomodoro.pp_lo_tolgo');
      return (
        <>
          <GlassHead
            title={t('pomodoro.pp_fino_a')}
            sub={name(now.project)}
            button={{
              label: t('comune.indietro'),
              onPress: () => back(now.until),
              testID: 'until-back',
            }}
          />
          <View style={{ marginTop: 8 }}>
            <GlassRow
              first
              testID="until-never"
              title={never.charAt(0).toUpperCase() + never.slice(1)}
              value={t('pomodoro.pp_lo_tolgo_s')}
              mark={now.until ? undefined : 'check'}
              onPress={() => back(null)}
            />
            <GlassRow
              testID="until-month"
              title={t('pomodoro.pp_un_mese')}
              value={dateName(month, lang, today)}
              mark={now.until === month ? 'check' : undefined}
              onPress={() => back(month)}
            />
            <View
              style={{
                minHeight: 52,
                flexDirection: 'row',
                alignItems: 'center',
                borderTopWidth: 1,
                borderTopColor: WHITE_VEIL,
              }}
            >
              <Text style={{ flex: 1, color: '#fff', fontSize: 16, fontWeight: '600' }}>
                {t('pomodoro.pp_un_giorno')}
              </Text>
              <DateTimeField
                kind="date"
                white
                testID="until-day"
                value={now.until && now.until !== month ? now.until : ''}
                placeholder={t('pomodoro.pp_scegli_g')}
                fallback={month}
                onChange={(d) => {
                  if (d >= today) setScreen({ kind: 'until', first, now: { ...now, until: d } });
                }}
              />
            </View>
          </View>
        </>
      );
    }
    if (screen.kind === 'today') {
      const { row, minutes } = screen;
      const to = (m: number) => setScreen({ kind: 'today', row, minutes: m });
      return (
        <>
          <GlassHead
            title={name(row.project)}
            sub={t('pomodoro.pp_oggi_cal')}
            button={{ label: t('pomodoro.storico_fatto'), onPress: close, testID: 'today-done' }}
          />
          <Text
            testID="today-minutes"
            style={[
              {
                marginTop: 18,
                color: '#fff',
                fontSize: 46,
                fontWeight: '700',
                letterSpacing: -1.6,
                textAlign: 'center',
              },
              nums,
            ]}
          >
            {short(minutes * 60)}
          </Text>
          <View
            style={{ flexDirection: 'row', justifyContent: 'center', gap: 14, marginVertical: 12 }}
          >
            <GlassStep
              testID="today-less"
              label={t('pomodoro.pp_meno')}
              text="−"
              disabled={minutes <= 5}
              onPress={() => to(Math.max(5, moveMinutes(minutes, -1)))}
            />
            <GlassStep
              testID="today-more"
              label={t('pomodoro.pp_piu')}
              text="+"
              onPress={() => to(moveMinutes(minutes, 1))}
            />
          </View>
          <GlassRow
            first
            testID="today-repeat"
            title={t('pomodoro.pp_ripetilo')}
            mark="right"
            onPress={() =>
              setScreen({ kind: 'days', project: row.project, base: row.goal, week: NONE })
            }
          />
          <GlassRow
            testID="today-off"
            title={t('pomodoro.pp_oggi_no')}
            value={t('pomodoro.pp_via_oggi')}
            onPress={() => {
              onToday(row.project, 0);
              onClose();
            }}
          />
        </>
      );
    }
    if (screen.kind === 'days') {
      const { project, base, week } = screen;
      const to = (w: number[]) => setScreen({ ...screen, week: w });
      const most = Math.max(...week) || base;
      return (
        <>
          <GlassHead
            title={name(project)}
            sub={under(project, t('pomodoro.pp_tocca_g'))}
            button={{ label: t('comune.annulla'), onPress: leave, testID: 'days-cancel' }}
          />
          <WeekColumns week={week} base={most} today={weekday} onChange={to} onHold={setHeld} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              marginTop: 14,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: WHITE_VEIL,
            }}
          >
            <Text
              testID="days-sentence"
              style={{ flex: 1, color: '#fff', fontSize: 17, fontWeight: '700' }}
            >
              {empty(week) ? t('pomodoro.pp_scegli_g') : sentence(week, weekMinutes(week), t, lang)}
            </Text>
            <GlassPill
              testID="days-same"
              label={t('pomodoro.pp_stessi')}
              onPress={() => {
                haptic.select();
                to(Array<number>(7).fill(most));
              }}
            />
          </View>
          <GlassMain
            testID="days-add"
            label={t('comune.aggiungi')}
            disabled={empty(week)}
            onPress={() => {
              onSave(project, week, null, null);
              leave();
            }}
          />
        </>
      );
    }
    if (screen.kind === 'which')
      return (
        <Which
          projects={projects}
          recent={recent}
          above={above}
          onCancel={leave}
          onPick={(id) => {
            haptic.select();
            setScreen(editOf(id));
          }}
        />
      );
    const all = repeats();
    return (
      <>
        <GlassHead
          title={t('pomodoro.pp_ripeto')}
          button={{
            label: t('comune.aggiungi'),
            icon: 'plus',
            onPress: () => setScreen({ kind: 'which' }),
            testID: 'repeat-add',
          }}
        />
        {all.length ? (
          <View style={{ marginTop: 8 }}>
            {all.map((r, i) => (
              <RepeatRow
                key={r.project}
                first={!i}
                testID={`repeat-${r.project}`}
                dot={tints(projects.find((p) => p.uuid === r.project)?.color).dot}
                name={name(r.project)}
                days={daysText(r.week, t, lang)}
                minutes={weekMinutes(r.week)}
                onPress={() => setScreen(editOf(r.project))}
              />
            ))}
          </View>
        ) : (
          <Text
            style={{
              marginTop: 16,
              color: tint.soft,
              fontSize: 14.5,
              lineHeight: 20,
              fontWeight: '500',
            }}
          >
            {t('pomodoro.pp_ripeto_vuoto')}
          </Text>
        )}
      </>
    );
  })();

  return (
    <GlassSheet
      solid={solid}
      tint={tint}
      onClose={close}
      locked={held}
      tall={screen.kind === 'which'}
    >
      {body}
    </GlassSheet>
  );
}

function RepeatRow(p: {
  first: boolean;
  dot: string;
  name: string;
  days: string;
  minutes: string;
  onPress: () => void;
  testID: string;
}) {
  const { soft } = useGlassTint();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      onPress={p.onPress}
      style={({ pressed }) => ({
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderTopWidth: p.first ? 0 : 1,
        borderTopColor: WHITE_VEIL,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.dot }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: '#fff', fontSize: 16.5, fontWeight: '700' }}>
          {p.name}
        </Text>
        <Text numberOfLines={1} style={{ color: soft, fontSize: 13, fontWeight: '500' }}>
          {p.days}
        </Text>
      </View>
      <Text style={[{ color: '#fff', fontSize: 16, fontWeight: '700' }, nums]}>{p.minutes}</Text>
      <Ic name="right" color={soft} size={15} width={2.6} />
    </Pressable>
  );
}

/** Which project: search, the ones studied last, and the whole tree to open. */
function Which({
  projects,
  recent,
  above,
  onCancel,
  onPick,
}: {
  projects: Project[];
  recent: string[];
  above: (project: string) => string;
  onCancel: () => void;
  onPick: (project: string) => void;
}) {
  const { t } = useTranslation();
  const tint = useGlassTint();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const { live, kids } = useMemo(() => {
    const l = projects.filter((p) => p.status !== 'completed');
    const k = new Map<string | null, Project[]>();
    for (const p of l) k.set(p.parent_uuid, [...(k.get(p.parent_uuid) ?? []), p]);
    return { live: l, kids: k };
  }, [projects]);

  const row = (p: Project, level: number | null, key: string) => {
    const inside = level !== null && !!kids.get(p.uuid)?.length;
    const where = level === null ? above(p.uuid) : '';
    return (
      <View
        key={key}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: (level ?? 0) * 22,
          borderBottomWidth: 1,
          borderBottomColor: WHITE_VEIL,
        }}
      >
        <Pressable
          testID={`${level === null ? 'which-last' : 'which'}-${p.uuid}`}
          accessibilityRole="button"
          onPress={() => onPick(p.uuid)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <View
            style={{
              width: 23,
              height: 23,
              borderRadius: 12,
              borderWidth: 2.5,
              borderColor: tints(p.color).dot,
            }}
          />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>
              {p.name}
            </Text>
            {where ? (
              <Text
                numberOfLines={1}
                style={{ color: tint.soft, fontSize: 12.5, fontWeight: '500' }}
              >
                {where}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {inside ? (
          <Pressable
            testID={`which-open-${p.uuid}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: !!open[p.uuid] }}
            accessibilityLabel={t('pomodoro.pp_apri_sotto', { nome: p.name })}
            onPress={() => setOpen((o) => ({ ...o, [p.uuid]: !o[p.uuid] }))}
            style={{ width: 48, height: 52, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ic name={open[p.uuid] ? 'down' : 'right'} color={tint.soft} size={17} width={2.4} />
          </Pressable>
        ) : null}
      </View>
    );
  };
  const tree = (parent: string | null, level: number): React.ReactNode[] =>
    level > 30
      ? []
      : (kids.get(parent) ?? []).flatMap((p) => [
          row(p, level, p.uuid),
          ...(open[p.uuid] ? tree(p.uuid, level + 1) : []),
        ]);
  const label = (s: string) => (
    <Text style={{ marginTop: 14, color: tint.soft, fontSize: 13.5, fontWeight: '700' }}>{s}</Text>
  );
  const q = text.trim().toLowerCase();
  const found = q
    ? live
        .filter((p) => p.name.toLowerCase().includes(q))
        .sort(
          (a, b) =>
            Number(!a.name.toLowerCase().startsWith(q)) -
            Number(!b.name.toLowerCase().startsWith(q)),
        )
        .slice(0, 60)
    : [];
  const last = recent.flatMap((id) => live.filter((p) => p.uuid === id)).slice(0, 3);
  return (
    <>
      <GlassHead
        title={t('pomodoro.pp_quale')}
        sub={t('pomodoro.pp_quale_s')}
        button={{ label: t('comune.annulla'), onPress: onCancel, testID: 'which-cancel' }}
      />
      <View
        style={{
          minHeight: 48,
          marginTop: 14,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderRadius: 18,
          backgroundColor: WHITE_VEIL,
        }}
      >
        <Ic name="search" color={tint.soft} size={18} width={2.2} />
        <TextInput
          testID="which-search"
          value={text}
          onChangeText={setText}
          placeholder={t('pomodoro.pp_cerca')}
          placeholderTextColor={tint.soft}
          accessibilityLabel={t('pomodoro.pp_cerca')}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          keyboardAppearance="dark"
          selectionColor="#fff"
          style={{ flex: 1, minHeight: 48, color: '#fff', fontSize: 17, fontWeight: '500' }}
        />
      </View>
      {q ? (
        found.length ? (
          found.map((p) => row(p, null, p.uuid))
        ) : (
          <Text style={{ marginTop: 18, color: tint.soft, fontSize: 14.5, textAlign: 'center' }}>
            {t('pomodoro.pp_nessuno_t')}
          </Text>
        )
      ) : (
        <>
          {last.length ? label(t('pomodoro.pp_ultimi')) : null}
          {last.map((p) => row(p, null, `last-${p.uuid}`))}
          {label(t('pomodoro.pp_tutti'))}
          {tree(null, 0)}
        </>
      )}
    </>
  );
}
