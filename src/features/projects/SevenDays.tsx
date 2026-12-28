import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Repeat } from '@/features/plan/repo';
import { short, weekMinutes, whichDays } from '@/features/pomodoro/pageLogic';
import { dayName, daysText } from '@/features/pomodoro/repeatText';
import { Text } from '@/ui/CappedText';

import { usePj } from './PjLook';

/** Nine tenths of the time are done, as in what is to do today. */
const ENOUGH = 0.9;

/** «1h every day», «50m, Monday and Friday» */
export function useRepeatText() {
  const { t, i18n } = useTranslation();
  return (week: number[]) =>
    whichDays(week) === 'all'
      ? t('cal.ogni_giorno', { h: weekMinutes(week) })
      : `${weekMinutes(week)}, ${daysText(week, t, i18n.language)}`;
}

/**
 * The project repeats: this week, a column for each day that fills with what was done, and how much is left today (#pgSette on the
 * website). A tap opens the window of its days, the same as the Pomodoro's.
 */
export function SevenDays({
  repeat,
  done,
  rest,
  day,
  today,
  color,
  onPress,
}: {
  repeat: Repeat;
  /** the minutes done, Monday first */
  done: number[];
  /** the rest days */
  rest: boolean[];
  /** today: 0 = Monday, and its date */
  day: number;
  today: string;
  color: string;
  onPress: () => void;
}) {
  const c = usePj();
  const { t, i18n } = useTranslation();
  const text = useRepeatText();
  const off = rest[day] || repeat.skip === today || (repeat.until !== null && repeat.until < today);
  const goal = off ? 0 : repeat.week[day]!;
  const now = done[day]!;
  const what = text(repeat.week);
  const how = !goal
    ? t('prima.non_oggi')
    : now >= goal * ENOUGH
      ? t('prima.oggi_fatta')
      : t('prima.oggi_manca', { h: short((goal - now) * 60) });
  return (
    <Pressable
      testID="proj-seven"
      accessibilityRole="button"
      accessibilityLabel={`${what}, ${how}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        paddingHorizontal: 20,
        paddingTop: 14,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {repeat.week.map((m, i) => {
          const none = !m || rest[i];
          const f = none
            ? 0
            : done[i]! >= m * ENOUGH
              ? 1
              : done[i]
                ? Math.max(0.14, done[i]! / m)
                : 0;
          return (
            <View key={i} style={{ alignItems: 'center', gap: 5 }}>
              <View
                style={{
                  width: 26,
                  height: 34,
                  borderRadius: 8,
                  overflow: 'hidden',
                  justifyContent: 'flex-end',
                  backgroundColor: none ? 'rgba(120,120,128,.2)' : `${color}38`,
                }}
              >
                <View
                  testID={`proj-seven-${i}`}
                  style={{ height: `${Math.round(f * 100)}%`, backgroundColor: color }}
                />
              </View>
              <Text
                maxFontSizeMultiplier={1.1}
                style={{
                  color: i === day ? c.t : c.t3,
                  fontSize: 11.5,
                  lineHeight: 13,
                  fontWeight: i === day ? '800' : '600',
                }}
              >
                {dayName(i, i18n.language, 'short').charAt(0).toUpperCase()}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 18 }}>
        <Text
          numberOfLines={2}
          style={{
            color: c.t,
            fontSize: 16.5,
            lineHeight: 21,
            fontWeight: '700',
            letterSpacing: -0.33,
          }}
        >
          {what}
        </Text>
        <Text numberOfLines={1} style={{ color: c.t2, fontSize: 13.5, fontWeight: '500' }}>
          {how}
        </Text>
      </View>
    </Pressable>
  );
}
