import { useEffect, useState, type ReactNode } from 'react';
import { PanResponder, Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { DateTimeField } from '@/ui/DateTimeField';
import { haptic } from '@/ui/motion';
import { Ic, useThin } from '@/ui/thin';

import { HistSheet, SheetHead } from './HistoryKit';
import { hour, nextGoal, short, turn, untilTimes, type Tints } from './pageLogic';
import { nums } from './PageParts';
import type { PomodoroPrefs } from './settings';

/** The sheets of the Pomodoro page: length, a length with the ring, «I started earlier», goal and reminders. */

function Switch({
  on,
  label,
  onPress,
  testID,
}: {
  on: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      hitSlop={9}
      onPress={onPress}
      style={{
        width: 46,
        height: 28,
        borderRadius: 14,
        padding: 2,
        alignItems: on ? 'flex-end' : 'flex-start',
        backgroundColor: on ? '#248A3D' : '#8E8E93',
      }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
    </Pressable>
  );
}

function Small({
  label,
  text,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  text: string;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const c = useThin();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={2}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        borderWidth: 1,
        borderColor: c.line,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.5 : 1,
      })}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ color: c.t2, fontSize: 15, fontWeight: '700' }}>
        {text}
      </Text>
    </Pressable>
  );
}

function Row({
  title,
  sub,
  line,
  children,
}: {
  title: string;
  sub?: string;
  line: boolean;
  children: ReactNode;
}) {
  const c = useThin();
  return (
    <View
      style={{
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderTopWidth: line ? 1 : 0,
        borderTopColor: c.line,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.t, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={{ color: c.t3, fontSize: 13, fontWeight: '600' }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/* ---------------- the ring that turns ---------------- */

const SIZE = 250;
const R = 111;
const angleOf = (x: number, y: number) =>
  ((Math.atan2(y - SIZE / 2, x - SIZE / 2) * 180) / Math.PI + 450) % 360;

interface RingCb {
  value: number;
  onChange: (m: number) => void;
  onHold: (held: boolean) => void;
}
/** Follows the finger around the circle: past the top it is another hour. */
class RingGesture {
  private cb: RingCb;
  private exact = 0;
  private last = 0;
  private origin = { x: 0, y: 0 };
  readonly responder;
  constructor(cb: RingCb) {
    this.cb = cb;
    const far = (e: GestureResponderEvent) =>
      Math.hypot(e.nativeEvent.locationX - SIZE / 2, e.nativeEvent.locationY - SIZE / 2) > SIZE / 4;
    this.responder = PanResponder.create({
      onStartShouldSetPanResponder: far, // the middle does not turn
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const n = e.nativeEvent;
        this.origin = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
        this.cb.onHold(true);
        this.last = (this.cb.value % 60) * 6;
        this.exact = this.cb.value;
        this.to(angleOf(n.locationX, n.locationY)); // a tap away from the ball brings it there
      },
      onPanResponderMove: (e) =>
        this.to(angleOf(e.nativeEvent.pageX - this.origin.x, e.nativeEvent.pageY - this.origin.y)),
      onPanResponderRelease: () => this.cb.onHold(false),
      onPanResponderTerminate: () => this.cb.onHold(false),
    });
  }
  private to(deg: number) {
    this.exact = turn(this.exact, this.last, deg);
    this.last = deg;
    const m = Math.round(this.exact);
    if (m !== this.cb.value) this.cb.onChange(m);
  }
  update(cb: RingCb) {
    this.cb = cb;
  }
}

export function TurnRing({
  value,
  color,
  sub,
  label,
  onChange,
  onHold,
}: {
  value: number;
  color: string;
  sub: string;
  label: string;
  onChange: (m: number) => void;
  onHold: (held: boolean) => void;
}) {
  const c = useThin();
  const change = (m: number) => {
    if (m % 5 === 0) haptic.select();
    onChange(m);
  };
  const cb = { value, onChange: change, onHold };
  const [g] = useState(() => new RingGesture(cb));
  useEffect(() => {
    g.update(cb);
  });
  const f = value % 60 === 0 ? 1 : (value % 60) / 60;
  const a = f * 2 * Math.PI - Math.PI / 2;
  const L = 2 * Math.PI * R;
  return (
    <View
      testID="turn-ring"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: short(value * 60) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        onChange(
          Math.max(1, Math.min(600, value + (e.nativeEvent.actionName === 'increment' ? 5 : -5))),
        )
      }
      style={{ width: SIZE, height: SIZE, alignSelf: 'center', marginTop: 16 }}
      {...g.responder.panHandlers}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: SIZE,
          height: SIZE,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
          {Array.from({ length: 12 }, (_, i) => (
            <G key={i} rotation={i * 30} origin={`${SIZE / 2}, ${SIZE / 2}`}>
              <Line
                x1={SIZE / 2}
                y1={1}
                x2={SIZE / 2}
                y2={8}
                stroke={i % 3 ? c.t3 : c.t2}
                strokeOpacity={i % 3 ? 0.6 : 1}
                strokeWidth={2}
                strokeLinecap="round"
              />
            </G>
          ))}
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={c.full} strokeWidth={7} />
          <G rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`}>
            <Circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              fill="none"
              stroke={color}
              strokeWidth={7}
              strokeLinecap="round"
              strokeDasharray={`${L} ${L}`}
              strokeDashoffset={L * (1 - f)}
            />
          </G>
          <Circle
            cx={SIZE / 2 + R * Math.cos(a)}
            cy={SIZE / 2 + R * Math.sin(a)}
            r={13}
            fill="#fff"
            stroke="rgba(0,0,0,.2)"
            strokeWidth={1}
          />
        </Svg>
        <Text
          testID="turn-value"
          maxFontSizeMultiplier={1}
          style={[
            { color: c.t, fontSize: 48, fontWeight: '700', letterSpacing: -2, paddingRight: 2 },
            nums,
          ]}
        >
          {short(value * 60)}
        </Text>
        <Text style={[{ color: c.t3, fontSize: 14, fontWeight: '600' }, nums]}>{sub}</Text>
      </View>
    </View>
  );
}

/* ---------------- length ---------------- */

export type LenKind = 'pomodoro' | 'pausa';
export interface LengthChoice {
  focus: number;
  pause: number;
  /** «until 16:00» (ms): wins over the focus length */
  until: number | null;
  always: boolean;
}

export function LengthSheet({
  start,
  focusList,
  pauseList,
  project,
  tint,
  now,
  onClose,
  onDone,
  onChange,
}: {
  start: LengthChoice;
  focusList: number[];
  pauseList: number[];
  /** the name, or null without a project: then there is no «Always for» */
  project: string | null;
  tint: Tints;
  now: number;
  onClose: () => void;
  onDone: (choice: LengthChoice) => void;
  /** the saved lengths: one more, one less, or one in the place of another */
  onChange: (kind: LenKind, add: number | null, remove: number | null) => void;
}) {
  const { t } = useTranslation();
  const c = useThin();
  const [draft, setDraft] = useState(start);
  const [ring, setRing] = useState<{ kind: LenKind; old: number | null; value: number } | null>(
    null,
  );
  const [held, setHeld] = useState(false);
  const pauseFill = c.dark ? '#11606F' : '#0F7386';

  const cell = (o: {
    key: string;
    text: string;
    note?: string;
    on: boolean;
    fill: string;
    columns: number;
    onPress: () => void;
    onLongPress?: () => void;
  }) => (
    <View key={o.key} style={{ width: `${100 / o.columns}%`, padding: 4 }}>
      <Pressable
        testID={o.key}
        accessibilityRole="button"
        accessibilityState={{ selected: o.on }}
        accessibilityHint={o.onLongPress ? t('pomodoro.pp_tieni') : undefined}
        accessibilityActions={
          o.onLongPress ? [{ name: 'longpress', label: t('pomodoro.pp_tieni') }] : undefined
        }
        onAccessibilityAction={o.onLongPress}
        onPress={o.onPress}
        onLongPress={o.onLongPress}
        delayLongPress={450}
        style={({ pressed }) => ({
          minHeight: o.note ? 52 : 44,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: o.on ? o.fill : c.full,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.2}
          style={[
            { color: o.on ? '#fff' : c.t, fontSize: 16.5, fontWeight: o.on ? '800' : '600' },
            nums,
          ]}
        >
          {o.text}
        </Text>
        {o.note ? (
          <Text
            maxFontSizeMultiplier={1.2}
            style={[{ color: o.on ? '#fff' : c.t3, fontSize: 12, fontWeight: '600' }, nums]}
          >
            {o.note}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
  const add = (kind: LenKind) => (
    <View key="add" style={{ width: '20%', padding: 4 }}>
      <Pressable
        testID={`dur-add-${kind}`}
        accessibilityRole="button"
        accessibilityLabel={t('pomodoro.aggiungi_durata')}
        onPress={() => setRing({ kind, old: null, value: kind === 'pomodoro' ? 30 : 15 })}
        style={{
          minHeight: 44,
          borderRadius: 13,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: c.t3,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ic name="plus" color={c.blue} size={17} width={2.6} />
      </Pressable>
    </View>
  );
  const head = (label: string, note?: string) => (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginTop: 14,
        marginBottom: 4,
      }}
    >
      <Text style={{ color: c.t3, fontSize: 13.5, fontWeight: '700' }}>{label}</Text>
      {note ? <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>{note}</Text> : null}
    </View>
  );
  const grid = { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 } as const;
  /** the length chosen is always in sight, even when it is not one of the saved ones */
  const withChosen = (l: number[], m: number) =>
    l.includes(m) ? l : [...l, m].sort((a, b) => a - b);
  const list = (kind: LenKind) => (kind === 'pomodoro' ? focusList : pauseList);
  const put = (kind: LenKind, m: number) =>
    setDraft((d) => (kind === 'pomodoro' ? { ...d, focus: m, until: null } : { ...d, pause: m }));

  if (ring) {
    const saved = ring.old !== null && list(ring.kind).includes(ring.old);
    const title =
      ring.old === null
        ? t('pomodoro.pp_nuova')
        : t('pomodoro.pp_cambia', { dur: short(ring.old * 60) });
    return (
      <HistSheet visible onClose={onClose} locked={held}>
        <SheetHead
          left={{ label: t('comune.indietro'), onPress: () => setRing(null), testID: 'ring-back' }}
          title={title}
          right={{
            label: t('pomodoro.st_salva'),
            testID: 'ring-save',
            onPress: () => {
              onChange(ring.kind, ring.value, saved ? ring.old : null);
              put(ring.kind, ring.value);
              setRing(null);
            },
          }}
        />
        <TurnRing
          value={ring.value}
          label={title}
          color={ring.kind === 'pausa' ? '#1E9DB4' : c.dark ? tint.dot : tint.a}
          sub={t('pomodoro.la_fino', { ora: hour(now + ring.value * 60_000) })}
          onChange={(value) => setRing((r) => (r ? { ...r, value } : r))}
          onHold={setHeld}
        />
        <Text
          style={{
            marginTop: 12,
            color: c.t3,
            fontSize: 14,
            fontWeight: '600',
            textAlign: 'center',
          }}
        >
          {t('pomodoro.pp_gira')}
        </Text>
        {saved && list(ring.kind).length > 1 ? (
          <Pressable
            testID="ring-remove"
            accessibilityRole="button"
            onPress={() => {
              const old = ring.old!;
              onChange(ring.kind, null, old);
              const chosen = ring.kind === 'pomodoro' ? draft.focus : draft.pause;
              if (chosen === old)
                put(
                  ring.kind,
                  list(ring.kind).find((m) => m !== old)!,
                );
              setRing(null);
            }}
            style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: c.red, fontSize: 15.5, fontWeight: '700' }}>
              {t('pomodoro.st_togli', { nome: short(ring.old! * 60) })}
            </Text>
          </Pressable>
        ) : null}
      </HistSheet>
    );
  }

  const cells = (kind: LenKind, chosen: number | null) =>
    (chosen === null ? list(kind) : withChosen(list(kind), chosen)).map((m) =>
      cell({
        key: `dur-${kind}-${m}`,
        text: short(m * 60),
        on: m === chosen,
        fill: kind === 'pausa' ? pauseFill : tint.a,
        columns: 5,
        onPress: () => put(kind, m),
        onLongPress: () => {
          haptic.select();
          setRing({ kind, old: m, value: m });
        },
      }),
    );
  const always = project ? t('pomodoro.pp_sempre', { nome: project }) : '';
  return (
    <HistSheet visible onClose={onClose}>
      <SheetHead
        left={{ label: t('comune.annulla'), onPress: onClose, testID: 'dur-close' }}
        title={t('pomodoro.st_lunghezza')}
        right={{
          label: t('pomodoro.storico_fatto'),
          onPress: () => onDone(draft),
          testID: 'dur-confirm',
        }}
      />
      {head(t('pomodoro.pp_focus'), t('pomodoro.pp_tieni'))}
      <View style={grid}>
        {cells('pomodoro', draft.until ? null : draft.focus)}
        {add('pomodoro')}
      </View>
      {head(t('pomodoro.pp_o_fino'))}
      <View style={grid}>
        {untilTimes(now).map((x, i) =>
          cell({
            key: `dur-until-${i}`,
            text: hour(x.ms),
            note: short(x.min * 60),
            on: draft.until === x.ms,
            fill: tint.a,
            columns: 4,
            onPress: () => setDraft((d) => ({ ...d, until: x.ms })),
          }),
        )}
      </View>
      {head(t('pomodoro.pausa'))}
      <View style={grid}>
        {cells('pausa', draft.pause)}
        {add('pausa')}
      </View>
      {project ? (
        <View style={{ marginTop: 14 }}>
          <Row title={always} line>
            <Switch
              testID="dur-always"
              label={always}
              on={draft.always}
              onPress={() => setDraft((d) => ({ ...d, always: !d.always }))}
            />
          </Row>
        </View>
      ) : null}
    </HistSheet>
  );
}

/* ---------------- I started earlier ---------------- */

export function EarlierSheet({
  minutes,
  now,
  onClose,
  onStart,
}: {
  /** the length of the timer, null = stopwatch */
  minutes: number | null;
  now: number;
  onClose: () => void;
  onStart: (agoMin: number) => void;
}) {
  const { t } = useTranslation();
  const c = useThin();
  const max = minutes === null ? 600 : Math.max(1, minutes - 1);
  const [ago, setAgo] = useState(Math.min(10, max));
  return (
    <HistSheet visible onClose={onClose}>
      <SheetHead
        left={{ label: t('comune.annulla'), onPress: onClose, testID: 'early-close' }}
        title={t('pomodoro.pp_prima')}
        right={{ label: t('pomodoro.start'), onPress: () => onStart(ago), testID: 'early-start' }}
      />
      <Text
        testID="early-ago"
        style={[
          {
            marginTop: 18,
            color: c.t,
            fontSize: 42,
            fontWeight: '700',
            letterSpacing: -1.4,
            paddingRight: 1.4,
            textAlign: 'center',
          },
          nums,
        ]}
      >
        {t('pomodoro.pp_fa', { dur: short(ago * 60) })}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          marginTop: 12,
        }}
      >
        <Small
          testID="early-less"
          label={t('pomodoro.pp_meno')}
          text="−5"
          disabled={ago <= 1}
          onPress={() => setAgo(Math.max(1, ago % 5 ? Math.floor(ago / 5) * 5 : ago - 5))}
        />
        <Text
          style={[
            { minWidth: 116, color: c.t2, fontSize: 16, fontWeight: '600', textAlign: 'center' },
            nums,
          ]}
        >
          {t('pomodoro.pp_alle', { ora: hour(now - ago * 60_000) })}
        </Text>
        <Small
          testID="early-more"
          label={t('pomodoro.pp_piu')}
          text="+5"
          disabled={ago >= max}
          onPress={() => setAgo(Math.min(max, ago < 5 ? 5 : ago + 5))}
        />
      </View>
      <Text
        style={{ marginTop: 16, color: c.t3, fontSize: 14, fontWeight: '600', textAlign: 'center' }}
      >
        {minutes === null
          ? t('pomodoro.pp_prima_crono', { dur: short(ago * 60) })
          : t('pomodoro.pp_prima_timer', { n: minutes - ago, m: minutes })}
      </Text>
    </HistSheet>
  );
}

/* ---------------- goal and reminders ---------------- */

export function GoalSheet({
  prefs,
  onChange,
  onClose,
}: {
  prefs: PomodoroPrefs;
  onChange: (patch: Partial<PomodoroPrefs>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = useThin();
  const flag = (key: 'nEnd' | 'nStill' | 'nBreak', title: string, sub?: string) => (
    <Row title={title} sub={sub} line>
      <Switch
        testID={`goal-${key}`}
        label={title}
        on={prefs[key]}
        onPress={() => onChange({ [key]: !prefs[key] })}
      />
    </Row>
  );
  return (
    <HistSheet visible onClose={onClose}>
      <SheetHead
        title={t('pomodoro.pp_promemoria')}
        right={{ label: t('pomodoro.storico_fatto'), onPress: onClose, testID: 'goal-close' }}
      />
      <Row title={t('pomodoro.pp_obiettivo')} line={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Small
            testID="goal-less"
            label={t('pomodoro.pp_meno')}
            text="−"
            disabled={!prefs.goal}
            onPress={() => onChange({ goal: nextGoal(prefs.goal, -1) })}
          />
          <Text
            testID="goal-value"
            style={[
              { minWidth: 62, color: c.t, fontSize: 17, fontWeight: '800', textAlign: 'center' },
              nums,
            ]}
          >
            {prefs.goal ? short(prefs.goal * 60) : t('pomodoro.pp_nessuno')}
          </Text>
          <Small
            testID="goal-more"
            label={t('pomodoro.pp_piu')}
            text="+"
            onPress={() => onChange({ goal: nextGoal(prefs.goal, 1) })}
          />
        </View>
      </Row>
      {prefs.goal ? (
        <Row title={t('pomodoro.pp_ricorda')} sub={t('pomodoro.pp_ricorda_s')} line>
          <DateTimeField
            kind="time"
            testID="goal-time"
            value={prefs.remind}
            fallback={prefs.remind}
            onChange={(remind) => onChange({ remind })}
          />
        </Row>
      ) : null}
      {flag('nEnd', t('pomodoro.pp_n_fine'), t('pomodoro.pp_n_fine_s'))}
      {flag('nStill', t('pomodoro.pp_n_ancora'), t('pomodoro.pp_n_ancora_s'))}
      {flag('nBreak', t('pomodoro.pp_n_pausa'))}
    </HistSheet>
  );
}
