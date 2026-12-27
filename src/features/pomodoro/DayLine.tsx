import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { blend, useThin } from '@/ui/thin';

import { clock, dayOf, startOf } from './historyLogic';
import type { Words } from './historyText';
import type { Session } from './logic';

const HOUR = 66;
const PX = HOUR / 60;

type How = 'move' | 'top' | 'bottom';
interface Hold {
  how: How;
  onStart: (pageY: number) => void;
  onMoveTo: (how: How, pageY: number) => void;
  onEnd: () => void;
}

/** A piece that is held with the finger: neither the list nor the sheet can take the gesture away. */
class HoldGesture {
  private cb: Hold;
  readonly responder;
  constructor(cb: Hold) {
    this.cb = cb;
    this.responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => this.cb.onStart(e.nativeEvent.pageY),
      onPanResponderMove: (e) => this.cb.onMoveTo(this.cb.how, e.nativeEvent.pageY),
      onPanResponderRelease: () => this.cb.onEnd(),
      onPanResponderTerminate: () => this.cb.onEnd(),
    });
  }
  update(cb: Hold) {
    this.cb = cb;
  }
}

function Held({
  testID,
  style,
  children,
  ...hold
}: Hold & { testID: string; style: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [g] = useState(() => new HoldGesture(hold));
  useEffect(() => {
    g.update(hold);
  });
  return (
    <View testID={testID} style={style} {...g.responder.panHandlers}>
      {children}
    </View>
  );
}

export interface Span {
  start: number;
  length: number;
}

/** Where a block goes when it is dragged by `dy` minutes: moved whole, or stretched from the top or from the bottom. */
export function dragSpan(from: Span, how: How, dy: number): Span {
  const { start: a, length: d } = from;
  const five = (m: number) => Math.round(m / 5) * 5;
  if (how === 'move')
    return {
      start: Math.min(1440 - Math.min(d, 1435), Math.max(0, five(a + dy))),
      length: d,
    };
  if (how === 'top') {
    const start = Math.min(a + d - 5, Math.max(0, five(a + dy)));
    return { start, length: a + d - start };
  }
  return { start: a, length: Math.min(1440 - a, Math.max(5, five(a + d + dy) - a)) };
}

/** The day to drag on: the block moves, its two edges stretch it. Five minutes at a time. */
export function DayLine({
  x,
  day,
  span,
  project,
  except,
  sessions,
  onMove,
  onDrop,
  onHold,
}: {
  x: Words;
  day: string;
  span: Span;
  project: string | null;
  /** the session being edited: it is the block, not one of the others */
  except?: string;
  sessions: Session[];
  /** while it moves */
  onMove: (s: Span) => void;
  /** when it is left there */
  onDrop: (s: Span) => void;
  onHold: (held: boolean) => void;
}) {
  const c = useThin();
  const { height: win } = useWindowDimensions();
  const height = Math.min(296, win * 0.36);
  const scroll = useRef<ScrollViewInstance>(null);
  const box = useRef<HostInstance>(null);
  const at = useRef({ y: 0, top: 0 });
  const drag = useRef<{ from: Span; now: Span; pageY: number; scroll: number } | null>(null);
  const [held, setHeld] = useState(false);

  const to = (y: number) => {
    at.current.y = Math.max(0, Math.min(24 * HOUR + 20 - height, y));
    scroll.current?.scrollTo({ y: at.current.y, animated: false });
  };
  const onStart = (pageY: number) => {
    drag.current = { from: span, now: span, pageY, scroll: at.current.y };
    box.current?.measureInWindow((_x, y) => {
      at.current.top = y;
    });
    haptic.select();
    setHeld(true);
    onHold(true);
  };
  const onMoveTo = (how: How, pageY: number) => {
    const d = drag.current;
    if (!d) return;
    const { top } = at.current;
    if (top && pageY > top + height - 26) to(at.current.y + 7);
    else if (top && pageY < top + 26) to(at.current.y - 7);
    const next = dragSpan(d.from, how, (pageY - d.pageY + at.current.y - d.scroll) / PX);
    if (next.start === d.now.start && next.length === d.now.length) return;
    d.now = next;
    haptic.select();
    onMove(next);
  };
  const onEnd = () => {
    const d = drag.current;
    drag.current = null;
    setHeld(false);
    onHold(false);
    if (d && (d.now.start !== d.from.start || d.now.length !== d.from.length)) onDrop(d.now);
  };

  const low = span.length * PX < 34;
  const color = x.color(project);
  const grip = (edge: 'top' | 'bottom') => (
    <Held
      testID={`line-${edge}`}
      how={edge}
      onStart={onStart}
      onMoveTo={onMoveTo}
      onEnd={onEnd}
      style={{
        position: 'absolute',
        left: '50%',
        width: 96,
        height: 26,
        marginLeft: -48,
        alignItems: 'center',
        justifyContent: edge === 'top' ? 'flex-end' : 'flex-start',
        paddingBottom: edge === 'top' ? 7 : 0,
        paddingTop: edge === 'top' ? 0 : 7,
        ...(edge === 'top' ? { top: -16 } : { bottom: -16 }),
      }}
    >
      <View style={{ width: 34, height: 5, borderRadius: 3, backgroundColor: c.t }} />
    </Held>
  );
  return (
    <View ref={box} style={{ height, marginBottom: 12 }}>
      <ScrollView
        ref={scroll}
        testID="day-line"
        nestedScrollEnabled
        scrollEnabled={!held}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          if (!drag.current) at.current.y = e.nativeEvent.contentOffset.y;
        }}
        onLayout={() => to((span.start + span.length / 2) * PX - height / 2)}
      >
        <View style={{ height: 24 * HOUR + 20 }}>
          {Array.from({ length: 25 }, (_, i) => (
            <View key={i} style={[styles.hour, { top: i * HOUR }]}>
              <Text
                style={{
                  color: c.t3,
                  fontSize: 12,
                  fontWeight: '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {clock(i * 60)}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
            </View>
          ))}
          {sessions
            .filter((s) => dayOf(s) === day && s.uuid !== except)
            .map((s) => (
              <View
                key={s.uuid}
                style={{
                  position: 'absolute',
                  left: 54,
                  right: 0,
                  top: startOf(s) * PX + 8,
                  height: Math.max(14, (s.duration_seconds / 60) * PX),
                  paddingVertical: 4,
                  paddingHorizontal: 10,
                  borderLeftWidth: 3,
                  borderLeftColor: x.color(s.project_uuid),
                  overflow: 'hidden',
                }}
              >
                <Text numberOfLines={1} style={{ color: c.t3, fontSize: 13.5, fontWeight: '600' }}>
                  {x.name(s.project_uuid)}
                </Text>
              </View>
            ))}
          <View
            style={{
              position: 'absolute',
              left: 54,
              right: 0,
              top: span.start * PX + 8,
              height: Math.max(18, span.length * PX),
            }}
          >
            <Held
              testID="line-block"
              how="move"
              onStart={onStart}
              onMoveTo={onMoveTo}
              onEnd={onEnd}
              style={{
                flex: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: low ? 'center' : 'flex-start',
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: low ? 0 : 7,
                borderRadius: 8,
                backgroundColor: blend(color, c.sheet, 34),
                boxShadow: held ? '0 8px 26px rgba(0,0,0,.35)' : undefined,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, color: c.t, fontSize: 15, fontWeight: '800' }}
              >
                {x.name(project)}
              </Text>
              <Text
                testID="line-hours"
                style={{
                  color: c.t,
                  fontSize: 13,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {x.span(span.start, span.length)}
              </Text>
            </Held>
            {grip('top')}
            {grip('bottom')}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hour: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
