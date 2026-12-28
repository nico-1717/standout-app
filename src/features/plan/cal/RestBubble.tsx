import { Pressable, View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { MOON } from '../calGrid';
import type { RestOf } from './strokeOf';

const WAYS = [
  ['all', 'cal.riposo_tutto'],
  ['repeats', 'cal.riposo_ogni'],
] as const;

/** The bubble over the Rest pen: what rests, everything or only what repeats. */
export function RestBubble({
  now,
  right,
  bottom,
  onChoose,
}: {
  now: RestOf;
  right: number;
  bottom: number;
  onChoose: (of: RestOf) => void;
}) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  return (
    <Animated.View
      testID="cal-rest-bubble"
      accessibilityRole="radiogroup"
      accessibilityLabel={t('cal.riposo_da')}
      entering={still ? undefined : ZoomIn.duration(180)}
      style={{
        position: 'absolute',
        zIndex: 3,
        right,
        bottom,
        gap: 3,
        padding: 5,
        borderRadius: 16,
        backgroundColor: '#26262B',
        shadowColor: '#000',
        shadowOpacity: 0.45,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8,
        transformOrigin: 'bottom right',
      }}
    >
      {WAYS.map(([of, name]) => (
        <Pressable
          key={of}
          testID={`cal-rest-${of}`}
          accessibilityRole="radio"
          accessibilityState={{ checked: now === of }}
          onPress={() => {
            haptic.tap();
            onChoose(of);
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            height: 40,
            paddingLeft: 10,
            paddingRight: 14,
            borderRadius: 11,
            backgroundColor: now === of ? '#3E3E47' : 'transparent',
            transform: [{ scale: pressed ? 0.97 : 1 }],
          })}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path
              d={MOON}
              fill={of === 'all' ? '#FFE9A8' : 'none'}
              stroke={of === 'all' ? 'none' : '#FFE9A8'}
              strokeWidth={2.8}
              strokeLinejoin="round"
            />
          </Svg>
          <Text
            maxFontSizeMultiplier={1.2}
            style={{ color: '#ffffff', fontSize: 15, fontWeight: '600' }}
          >
            {t(name)}
          </Text>
        </Pressable>
      ))}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', right: 42, bottom: -8, width: 16, height: 8 }}
      >
        <Svg width={16} height={8}>
          <Path d="M0 0h16L8 8z" fill="#26262B" />
        </Svg>
      </View>
    </Animated.View>
  );
}
