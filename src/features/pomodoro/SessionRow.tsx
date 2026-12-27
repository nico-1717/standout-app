import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Text } from '@/ui/CappedText';

import type { Session } from './logic';
import { shortTime } from './times';

/**
 * One session of the history (.ph-row): the project's colour on the left edge and in the round icon (timer or stopwatch), the times
 * with «manual» / «automatic» when they were not measured, the project with the ones above it, the length on the right. A tap on the
 * row corrects it; a tap on the project changes only the project.
 */
export function SessionRow(p: {
  s: Session;
  color: string;
  /** grandfather, father, project (three at most); empty = no project */
  path: string[];
  selecting: boolean;
  selected: boolean;
  /** this is the row being corrected */
  editing: boolean;
  /** another row is being corrected: this one is only to look at */
  locked: boolean;
  /** with where on the screen it was tapped */
  onPress: (pageY: number | null) => void;
  onProject: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { s } = p;
  const hm = (stamp: string | null) => (stamp ?? '').slice(11, 16);
  const badge =
    s.is_manual === 1
      ? { text: t('pomodoro.storico_badge_manuale'), color: th.text2, bg: th.surface }
      : s.is_manual === 2
        ? { text: t('pomodoro.storico_badge_automatica'), color: th.brand, bg: th.brandSoft }
        : null;
  const stroke = {
    stroke: '#fff',
    strokeWidth: 2.4,
    strokeLinecap: 'round',
    fill: 'none',
  } as const;
  return (
    <Pressable
      testID={`hist-row-${s.uuid}`}
      accessibilityRole="button"
      accessibilityState={{ selected: p.selected }}
      disabled={p.locked || p.editing}
      onPress={(e) => p.onPress(e?.nativeEvent?.pageY ?? null)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 11,
        paddingLeft: 12,
        paddingRight: 12,
        borderLeftWidth: 4,
        borderLeftColor: p.color,
        backgroundColor: p.editing ? th.brandSoft : th.surface2,
        opacity: p.locked ? 0.55 : 1,
      }}
    >
      {p.selecting ? (
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: p.selected ? th.brand : th.hairline2,
            backgroundColor: p.selected ? th.brand : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {p.selected ? (
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>✓</Text>
          ) : null}
        </View>
      ) : null}
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          backgroundColor: p.color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Svg width={14} height={14} viewBox="0 0 24 24">
          {s.mode === 1 ? (
            <>
              <Circle cx={12} cy={12} r={8} {...stroke} />
              <Path d="M12 8v4l3 3" {...stroke} />
            </>
          ) : (
            <>
              <Path d="M12 6v6l4 2" {...stroke} />
              <Circle cx={12} cy={13} r={8} {...stroke} />
              <Path d="M9 2h6" {...stroke} />
            </>
          )}
        </Svg>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>
            {hm(s.start_time)} – {hm(s.end_time)}
          </Text>
          {badge ? (
            <View
              style={{
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 1,
                backgroundColor: badge.bg,
              }}
            >
              <Text style={{ color: badge.color, fontSize: 9.5, fontWeight: '700' }}>
                {badge.text}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable
          testID={`hist-project-${s.uuid}`}
          accessibilityRole="button"
          disabled={p.selecting || p.locked || p.editing}
          onPress={p.onProject}
          hitSlop={{ top: 4, bottom: 10, left: 6, right: 12 }}
          style={{
            alignSelf: 'flex-start',
            maxWidth: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            marginTop: 2,
          }}
        >
          {p.path.length ? (
            <>
              <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: p.color }} />
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, color: th.text3, fontSize: 11.5, fontWeight: '600' }}
              >
                {p.path.slice(0, -1).map((a) => `${a}  •  `)}
                <Text style={{ color: th.text, fontWeight: '800' }}>
                  {p.path[p.path.length - 1]}
                </Text>
              </Text>
            </>
          ) : (
            <Text
              style={{
                color: th.text2,
                fontSize: 11.5,
                fontWeight: '600',
                textDecorationLine: 'underline',
              }}
            >
              {t('pomodoro.storico_collega_breve')}
            </Text>
          )}
        </Pressable>
      </View>
      <Text
        style={{ color: th.text, fontSize: 13.5, fontWeight: '800', fontVariant: ['tabular-nums'] }}
      >
        {shortTime(s.duration_seconds)}
      </Text>
    </Pressable>
  );
}
