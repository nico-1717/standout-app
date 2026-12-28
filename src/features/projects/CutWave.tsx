import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import { isDone } from './family';
import type { Project } from './logic';
import { hoursLine, wave, weeksLine, type WaveLine } from './look';
import { PjGlyph, PointDot, pointX, WaveView, type Pj } from './PjLook';

/** how high the wave is, and how much of it stays full under the line for the names, when it has names */
export const WAVE_H = 146;
export const WAVE_BELOW = 46;

/** How far a project has got, 0…1: its sub-projects done out of all of them. */
export const progressOf = (r: Project, kids: Project[]) =>
  isDone(r) ? 1 : kids.length ? kids.filter(isDone).length / kids.length : 0;

/** The wave of a project: as high as the hours of each sub-project, or the last twelve weeks of who has none. */
export function useWaveLine(
  kids: Project[],
  weeks: number[],
  totals: ReadonlyMap<string, number>,
): WaveLine {
  const hours = kids.map((k) => totals.get(k.uuid) ?? 0);
  const key = hours.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (hours.length ? hoursLine(hours) : weeksLine(weeks)), [key, weeks]);
}

/**
 * The wave of a project cut into its sub-projects, the done ones first (the lit part), with the point where it has got: the
 * same on the first page and on the page of a project (StandoutColori.campo on the website). Up to five pieces have their
 * name; from six on a line each, and the name of the next one only. Without `names` (in the calendar) only the cuts.
 */
export function CutWave({
  r,
  kids,
  weeks,
  totals,
  w,
  h = WAVE_H,
  below = WAVE_BELOW,
  names = true,
  c,
  onOpen,
  onMore,
  onField,
  onPoint,
}: {
  r: Project;
  /** in the order of Family.children */
  kids: Project[];
  weeks: number[];
  /** the seconds of every project, with its sub-projects */
  totals: ReadonlyMap<string, number>;
  w: number;
  h?: number;
  below?: number;
  names?: boolean;
  c: Pj;
  onOpen: (id: string) => void;
  /** «N more» */
  onMore: () => void;
  /** a tap on the wave itself */
  onField?: () => void;
  /** a tap on the point, with where it is */
  onPoint?: (x: number) => void;
}) {
  const { t } = useTranslation();
  const done = kids.filter(isDone).length;
  const at = progressOf(r, kids);
  const line = useWaveLine(kids, weeks, totals);
  const y = useMemo(() => wave(line, w, h, below, at).y, [line, w, h, below, at]);
  const soft = c.dark ? '#B9C4D6' : '#4A5568';
  const cut = c.dark ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.7)';
  const x = pointX(w, at, 14);
  const next = names && !isDone(r) ? kids[done] : undefined;
  const rest = kids.length - done - 1;
  const doneText = t('prima.fatti', { n: done });
  const doneW = 40 + doneText.length * 8;
  const from = Math.max(at * w + 14, done ? doneW : 18);
  const right = from > w * 0.62;
  const named = names && kids.length <= 5;
  const count = t('prima.n_di_m', { n: done, m: kids.length });
  const point = <PointDot color={r.color} size={20} ring={5} />;
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      {onField ? (
        <Pressable
          testID={`proj-field-${r.uuid}`}
          accessible={false}
          onPress={onField}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
      ) : null}
      <WaveView line={line} w={w} h={h} below={below} at={at} color={r.color} stroke={2.6} />
      {named
        ? kids.map((k, i) => {
            const lit = isDone(k) || isDone(r);
            return (
              // the name opens the sub-project; the wave around it is the project's
              <View
                key={k.uuid}
                pointerEvents="box-none"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: (i * w) / kids.length,
                  width: w / kids.length,
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingBottom: 3,
                  borderLeftWidth: i ? 1.5 : 0,
                  borderLeftColor: cut,
                }}
              >
                <Pressable
                  testID={`proj-piece-${k.uuid}`}
                  accessibilityRole="button"
                  onPress={() => onOpen(k.uuid)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    minWidth: 44,
                    maxWidth: '100%',
                    minHeight: 44,
                    paddingHorizontal: 5,
                  }}
                >
                  {isDone(k) ? (
                    <PjGlyph name="ok" color={lit ? '#fff' : soft} size={13} width={3.4} />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{
                      flexShrink: 1,
                      color: lit ? '#fff' : soft,
                      fontSize: 14,
                      fontWeight: lit ? '800' : '700',
                    }}
                  >
                    {k.name}
                  </Text>
                </Pressable>
              </View>
            );
          })
        : kids.slice(1).map((k, i) => (
            <View
              key={k.uuid}
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: ((i + 1) * w) / kids.length,
                width: 1,
                backgroundColor: c.dark ? '#000' : '#fff',
                opacity: kids.length < 20 ? 0.5 : 0.3,
              }}
            />
          ))}
      {names && !named && done ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 18,
            bottom: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <PjGlyph name="ok" color="#fff" size={13} width={3.4} />
          <Text style={{ color: '#fff', fontSize: 14.5, fontWeight: '800' }}>{doneText}</Text>
        </View>
      ) : null}
      {!named && next ? (
        <Pressable
          testID={`proj-next-${next.uuid}`}
          accessibilityRole="button"
          onPress={() => onOpen(next.uuid)}
          style={{
            position: 'absolute',
            bottom: 12,
            ...(right
              ? { right: rest ? 92 : 18, maxWidth: w - 110 - doneW, alignItems: 'flex-end' }
              : { left: from, maxWidth: w - from - (rest ? 96 : 18) }),
          }}
        >
          <Text
            style={{ color: c.dark ? '#B9C4D6' : '#5B6675', fontSize: 12.5, fontWeight: '700' }}
          >
            {t('prima.prossimo')}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: c.t, fontSize: 15, lineHeight: 20, fontWeight: '800' }}
          >
            {next.name}
          </Text>
        </Pressable>
      ) : null}
      {!named && next && rest ? (
        <Pressable
          testID={`proj-more-${r.uuid}`}
          accessibilityRole="button"
          onPress={onMore}
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            minHeight: 44,
            justifyContent: 'center',
            paddingLeft: 10,
            paddingRight: 18,
          }}
        >
          <Text style={{ color: soft, fontSize: 14, fontWeight: '700' }}>
            {t('prima.altri', { n: rest })}
          </Text>
        </Pressable>
      ) : null}
      {onPoint ? (
        <Pressable
          testID={`proj-point-${r.uuid}`}
          accessibilityRole="button"
          accessibilityLabel={count}
          disabled={!kids.length}
          onPress={() => onPoint(x)}
          style={{
            position: 'absolute',
            left: x - 24,
            top: y - 24,
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {point}
        </Pressable>
      ) : (
        <View
          pointerEvents="none"
          accessibilityLabel={count}
          style={{ position: 'absolute', left: x - 10, top: y - 10 }}
        >
          {point}
        </View>
      )}
    </View>
  );
}
