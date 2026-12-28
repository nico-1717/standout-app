import { View } from 'react-native';

import { LineIcon } from './PlannerIcons';
import type { PlannerTheme } from './plannerTheme';

/** Il segno di un evento scelto: un contorno nel colore dell'app e la spunta sull'angolo. */
export function PickRing(p: { pt: PlannerTheme; radius: number; big?: boolean }) {
  const s = p.big ? 21 : 15;
  return (
    <View
      testID="picked"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -2,
        left: -2,
        right: -2,
        bottom: -2,
        borderRadius: p.radius,
        borderWidth: 2,
        borderColor: p.pt.accent,
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: -s / 2 + 1,
          right: -s / 3,
          width: s,
          height: s,
          borderRadius: s / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: p.pt.accent,
          borderWidth: 1.5,
          borderColor: p.pt.page,
        }}
      >
        <LineIcon name="check" color={p.pt.onAccent} size={s * 0.62} />
      </View>
    </View>
  );
}
