import { useState } from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';

import { clock, elapsedSeconds, remainingSeconds, type Session } from '@/features/pomodoro/logic';
import { useTicker } from '@/features/pomodoro/useTicker';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { CutWave, WAVE_BELOW, WAVE_H } from './CutWave';
import { isDone } from './family';
import type { Project } from './logic';
import { hm, nameColor, tint } from './look';
import { noteText } from './notes';
import { StatusRing } from './PjIcons';
import { BigName, PjGlyph, PlayRound, usePj, type LookIcon, type Pj } from './PjLook';
import { BrotherTabs } from './BrotherTabs';
import { SideStrip } from './SideStrip';

export type ProjectTab = 'list' | 'cal' | 'tracker';

/** «28 January», with the year only when it is far away. */
export function longDate(iso: string, locale: string, now = Date.now()): string {
  const d = new Date(`${iso}T12:00:00`);
  const near = Math.abs(d.getTime() - now) < 330 * 86400000;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'long',
    ...(near ? {} : { year: 'numeric' }),
  }).format(d);
}

/** What the top of a project shows: it is drawn for the open one and for its brothers next to it. */
export interface HeadData {
  weeks: number[];
  /** its sub-projects, the done ones first */
  kids: Project[];
  /** the Pomodoro that is running in this project or in one of its sub-projects */
  running: Session | null;
  /** what was to do today is done */
  todayDone: boolean;
}

/**
 * The head of a project's page (progetto_capo.php): the big name (a tap to change it), the time, the wave cut into its
 * sub-projects with the point, the line with the dates, the tasks and the note, the first words of the note, and the three
 * tabs. The name and the wave slide to its brothers.
 */
export function ProjectHead(p: {
  me: Project;
  /** the projects of its level, in the order of the list, itself too */
  row: Project[];
  data: (r: Project) => HeadData;
  totals: ReadonlyMap<string, number>;
  tasksLeft: number;
  today: string;
  tab: ProjectTab;
  onTab: (t: ProjectTab) => void;
  onBrother: (id: string) => void;
  onOpen: (id: string) => void;
  /** «N more» on the wave: down to the list */
  onMore: () => void;
  onRename: (name: string) => void;
  onCycle: () => void;
  onHistory: () => void;
  onStart: () => void;
  onRunning: () => void;
  onDate: (which: 'due' | 'target') => void;
  onTasks: () => void;
  onNote: () => void;
  /** the two windows of the calendar that open from the line of the tabs */
  onOverview?: () => void;
  onTimeline?: () => void;
}) {
  const c = usePj();
  const { t, i18n } = useTranslation();
  const { me, tab } = p;
  const win = useWindowDimensions().width;
  const [measured, setW] = useState(0);
  const W = measured || win;
  const note = me.notes ? noteText(me.notes).trim() : '';
  const locale = i18n.language || 'it';
  const flag = (iso: string) =>
    iso < p.today && !isDone(me) ? c.red : c.dark ? '#FFB340' : '#E08600';
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width) || 0)}>
      <SideStrip
        testID="proj-brothers"
        items={p.row}
        first={me.uuid}
        w={W}
        follow
        near
        dots={false}
        head={(at, to) =>
          p.row.length > 1 ? <BrotherTabs row={p.row} at={at} onPick={to} c={c} /> : null
        }
        onSettle={(id) => {
          haptic.select();
          p.onBrother(id);
        }}
      >
        {(r) => (
          // a brother is there to be looked at: when the strip stops on it, its page opens
          <View
            pointerEvents={r.uuid === me.uuid ? 'auto' : 'none'}
            accessibilityElementsHidden={r.uuid !== me.uuid}
            importantForAccessibility={r.uuid === me.uuid ? 'auto' : 'no-hide-descendants'}
          >
            <Top {...p} {...p.data(r)} me={r} live={r.uuid === me.uuid} W={W} c={c} />
          </View>
        )}
      </SideStrip>

      {tab === 'list' ? (
        <>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, paddingHorizontal: 20 }}
          >
            {me.due_date ? (
              <LineItem
                testID="proj-date-meta"
                icon="flag"
                iconColor={flag(me.due_date)}
                label={longDate(me.due_date, locale)}
                hint={t('prima.scadenza')}
                onPress={() => p.onDate('due')}
              />
            ) : null}
            {me.target_date ? (
              <LineItem
                testID="proj-target-meta"
                icon="target"
                iconColor={flag(me.target_date)}
                label={longDate(me.target_date, locale)}
                hint={t('prima.obiettivo')}
                onPress={() => p.onDate('target')}
              />
            ) : null}
            {p.tasksLeft || me.todo_enabled ? (
              <LineItem
                testID="proj-tasks"
                icon="ok"
                iconColor={c.t3}
                label={
                  p.tasksLeft === 1
                    ? t('prima.una_att')
                    : p.tasksLeft
                      ? t('prima.n_att', { n: p.tasksLeft })
                      : t('prima.attivita')
                }
                onPress={p.onTasks}
              />
            ) : null}
            {note ? (
              <LineItem
                testID="proj-note-open"
                icon="page"
                iconColor={c.t3}
                label={t('prima.nota')}
                onPress={p.onNote}
              />
            ) : null}
          </View>
          {note ? (
            <Pressable
              testID="proj-note-preview"
              accessibilityRole="button"
              onPress={p.onNote}
              style={({ pressed }) => ({
                marginHorizontal: 16,
                marginBottom: 6,
                paddingTop: 10,
                paddingHorizontal: 16,
                paddingBottom: 12,
                borderRadius: 22,
                backgroundColor: c.box,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 28,
                }}
              >
                <Text style={{ color: c.t3, fontSize: 13, fontWeight: '600' }}>
                  {t('prima.nota')}
                </Text>
                <Text style={{ color: c.link, fontSize: 14, fontWeight: '700' }}>
                  {t('prima.apri')}
                </Text>
              </View>
              <Text
                numberOfLines={3}
                style={{ marginTop: 2, color: c.t, fontSize: 15.5, lineHeight: 22 }}
              >
                {note}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 24,
          paddingTop: 10,
          paddingHorizontal: 22,
        }}
      >
        {(
          [
            ['list', t('piano.v_elenco')],
            ['cal', t('piano.v_calendario')],
            ['tracker', t('tracker.tab')],
          ] as const
        ).map(([id, label]) => {
          const on = tab === id;
          return (
            <Pressable
              key={id}
              testID={`proj-tab-${id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
              onPress={() => {
                if (on) return;
                haptic.tap();
                p.onTab(id);
              }}
              style={{ minHeight: 40, justifyContent: 'center', paddingTop: 2, paddingBottom: 6 }}
            >
              <Text
                style={{
                  color: on ? c.t : c.t3,
                  fontSize: 15.5,
                  fontWeight: on ? '700' : '600',
                }}
              >
                {label}
              </Text>
              {on ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 2.5,
                    borderRadius: 2,
                    backgroundColor: me.color,
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}
        {tab === 'cal' && p.onOverview && p.onTimeline ? (
          <View style={{ flexDirection: 'row', gap: 8, marginLeft: 'auto' }}>
            {(
              [
                [
                  'overview',
                  t('cal.panoramica'),
                  'M5 19v-6M10 19V5M15 19v-9M20 19v-4',
                  p.onOverview,
                ],
                ['timeline', t('cal.linea'), 'M4 6h9M8 12h11M5 18h7', p.onTimeline],
              ] as const
            ).map(([id, label, d, open]) => (
              <Pressable
                key={id}
                testID={`proj-cal-${id}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                hitSlop={4}
                onPress={open}
                style={({ pressed }) => ({
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(120,120,128,.2)',
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                })}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24">
                  <Path d={d} stroke={c.t} strokeWidth={2.6} strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The name, the time, «start» and the wave. `live` = it is the open project, not a brother. */
function Top(
  p: HeadData & {
    me: Project;
    totals: ReadonlyMap<string, number>;
    live: boolean;
    W: number;
    c: Pj;
    tab: ProjectTab;
    onOpen: (id: string) => void;
    onMore: () => void;
    onRename: (name: string) => void;
    onCycle: () => void;
    onHistory: () => void;
    onStart: () => void;
    onRunning: () => void;
  },
) {
  const { me, live, W, c, kids, totals } = p;
  const secs = totals.get(me.uuid) ?? 0;
  const { t } = useTranslation();
  const [name, setName] = useState<string | null>(null);
  const save = () => {
    const next = (name ?? '').replace(/\s*\n\s*/g, ' ').trim();
    setName(null);
    if (next && next !== me.name) p.onRename(next);
  };
  const cal = p.tab === 'cal';
  // the names of the sub-projects stay under the wave, but in the calendar the room is for the month
  const names = kids.length > 0 && !cal;
  // never studied: no wave, the line is enough
  const never = !Math.max(...(kids.length ? kids.map((k) => totals.get(k.uuid) ?? 0) : p.weeks));
  const H = never ? (names ? 62 : 46) : cal ? 60 : names ? WAVE_H : 104;
  const below = names ? WAVE_BELOW : H < 80 ? 12 : 20;
  const week = p.weeks[11] ?? 0;
  const color = nameColor(me.color, c.dark);
  const id = (x: string) => (live ? x : `${x}-${me.uuid}`);
  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingHorizontal: 20,
          paddingBottom: 8,
        }}
      >
        <View style={{ flex: 1 }}>
          {name === null ? (
            <Pressable
              testID={id('proj-name')}
              accessibilityRole="button"
              accessibilityLabel={me.name}
              accessibilityHint={t('progetti.nome')}
              onPress={() => setName(me.name)}
            >
              <BigName name={me.name} color={color} room={W - 110} lines={0} dim={isDone(me)} />
            </Pressable>
          ) : (
            <TextInput
              testID="proj-name-input"
              autoFocus
              multiline
              scrollEnabled={false}
              submitBehavior="blurAndSubmit"
              returnKeyType="done"
              value={name}
              onChangeText={setName}
              onBlur={save}
              accessibilityLabel={t('progetti.nome')}
              selectionColor={color}
              style={{
                padding: 0,
                paddingBottom: 3,
                color,
                fontSize: 34,
                lineHeight: 37,
                fontWeight: '800',
                letterSpacing: -1.7,
              }}
            />
          )}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              minHeight: 26,
              marginTop: 1,
            }}
          >
            <Pressable
              testID={id('proj-status')}
              accessibilityRole="button"
              accessibilityLabel={t('progetti.cambia_stato')}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 6 }}
              onPress={() => {
                haptic.select();
                p.onCycle();
              }}
            >
              <StatusRing status={me.status} color={me.color} size={20} />
            </Pressable>
            <Pressable
              testID={id('proj-time')}
              accessibilityRole="button"
              accessibilityHint={t('prima.statistiche')}
              onPress={p.onHistory}
              hitSlop={6}
              style={{ flexShrink: 1, paddingVertical: 6 }}
            >
              <Text numberOfLines={1} style={{ color: c.t2, fontSize: 14.5, fontWeight: '600' }}>
                {secs
                  ? week
                    ? t('prima.in_tutto_sett', { a: hm(secs), b: hm(week) })
                    : t('prima.in_tutto', { a: hm(secs) })
                  : t('prima.mai')}
              </Text>
            </Pressable>
          </View>
        </View>
        {p.running ? (
          <Running session={p.running} color={me.color} onPress={p.onRunning} />
        ) : p.todayDone ? (
          <Pressable
            testID={id('proj-start')}
            accessibilityRole="button"
            accessibilityLabel={t('prima.concentra')}
            onPress={p.onStart}
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: tint(me.color).full,
            }}
          >
            <PjGlyph name="ok" color="#fff" size={24} width={3} />
          </Pressable>
        ) : (
          <PlayRound
            testID={id('proj-start')}
            color={me.color}
            size={56}
            label={t('prima.concentra')}
            onPress={p.onStart}
          />
        )}
      </View>
      <CutWave
        r={me}
        kids={kids}
        weeks={p.weeks}
        totals={totals}
        w={W}
        h={H}
        below={below}
        names={names}
        c={c}
        onOpen={p.onOpen}
        onMore={p.onMore}
      />
    </View>
  );
}

function LineItem(p: {
  testID: string;
  icon: LookIcon;
  iconColor: string;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  const c = usePj();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityLabel={p.hint ? `${p.hint}, ${p.label}` : p.label}
      onPress={() => {
        haptic.tap();
        p.onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        minHeight: 44,
        marginTop: 4,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <PjGlyph name={p.icon} color={p.iconColor} size={17} width={2.3} />
      <Text style={{ color: c.t, fontSize: 15, fontWeight: '700' }}>{p.label}</Text>
    </Pressable>
  );
}

/** The time that is running now, in the place of «start». */
function Running({
  session,
  color,
  onPress,
}: {
  session: Session;
  color: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const now = useTicker(true, () => {}, 500);
  const left = remainingSeconds(session, now);
  return (
    <Pressable
      testID="proj-running"
      accessibilityRole="button"
      accessibilityLabel={t('progetti.in_corso')}
      onPress={onPress}
      style={{
        minWidth: 56,
        height: 56,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        borderRadius: 28,
        backgroundColor: tint(color).full,
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' }} />
      <Text
        style={{ color: '#fff', fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}
      >
        {clock(left ?? elapsedSeconds(session, now))}
      </Text>
    </Pressable>
  );
}
