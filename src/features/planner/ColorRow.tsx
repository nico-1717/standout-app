import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EVENT_COLORS } from './eventColors';
import type { PlannerTheme } from './plannerTheme';

/** I dieci colori in fila; se quello di adesso è un altro (scelto sul sito) sta davanti, così si vede. */
export function ColorRow(p: {
  pt: PlannerTheme;
  /** il fondo su cui sta: lo stacco fra il colore scelto e il suo anello */
  edge: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const { t } = useTranslation();
  const known = EVENT_COLORS.some((c) => c.hex.toLowerCase() === p.value.toLowerCase());
  const list = known
    ? EVENT_COLORS
    : [{ key: 'planner.colore', hex: p.value }, ...EVENT_COLORS.slice(0, -1)];
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 }}>
      {list.map((c) => {
        const on = c.hex.toLowerCase() === p.value.toLowerCase();
        return (
          <Pressable
            key={c.hex}
            testID={`color-pick-${c.hex}`}
            accessibilityRole="radio"
            accessibilityLabel={t(c.key)}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
            onPress={() => p.onChange(c.hex)}
            style={{
              width: 29,
              height: 29,
              borderRadius: 15,
              backgroundColor: c.hex,
              boxShadow: on ? `0 0 0 2.5px ${p.edge}, 0 0 0 4.5px ${p.pt.ink}` : undefined,
            }}
          />
        );
      })}
    </View>
  );
}
