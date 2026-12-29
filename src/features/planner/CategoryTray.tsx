import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { Category } from './repo';
import { Foot } from './RoutineTray';
import { Tray } from './Tray';

const TILE_H = 74;

/** La categoria del prossimo tocco: si sceglie una tessera, poi ogni ora toccata è un evento nuovo di quella categoria. */
export function CategoryTray(p: {
  page: PlannerTheme;
  categories: Category[];
  chosen: string | null;
  /** telefono basso: la prima fila si vede, le altre scorrono */
  short?: boolean;
  onChoose: (c: Category) => void;
  onManage: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const pt = sheetTheme(p.page, null);
  const on = p.categories.find((c) => c.uuid === p.chosen) ?? null;
  return (
    <Tray
      pt={pt}
      id="category-tray"
      title={t(on ? 'planner.rout_tocca_ora' : 'planner.cat_scegli')}
      note={on ? t('planner.cat_parte_qui', { nome: on.name }) : t('planner.cat_scegli_nota')}
      onClose={p.onClose}
    >
      <ScrollView
        style={{ flexGrow: 0, maxHeight: p.short ? TILE_H * 1.5 : TILE_H * 2.5 + 16 }}
        contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 }}
      >
        {p.categories.map((c) => {
          const color = longHex(c.color, pt.accent);
          const tint = sheetTheme(p.page, color);
          const chosen = c === on;
          return (
            <View key={c.uuid} style={{ width: '25%', padding: 4 }}>
              <Pressable
                testID={`arm-cat-${c.uuid}`}
                accessibilityRole="button"
                accessibilityLabel={c.name}
                accessibilityState={{ selected: chosen }}
                onPress={() => {
                  haptic.tap();
                  p.onChoose(c);
                }}
                style={({ pressed }) => ({
                  height: TILE_H,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 9,
                  paddingHorizontal: 5,
                  borderRadius: 20,
                  backgroundColor: chosen ? tint.fillOn : tint.sheet,
                  borderWidth: chosen ? 2 : 0.5,
                  borderColor: chosen ? pt.ink : pt.hair,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: color }} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  maxFontSizeMultiplier={1.15}
                  style={{ color: pt.ink, fontSize: 13.5, fontWeight: '600', fontFamily: pt.sans }}
                >
                  {c.name}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingTop: 10 }}>
        <Foot
          pt={pt}
          id="categories-manage"
          icon="pen"
          color={pt.ink}
          label={t('planner.cat_cambiale')}
          onPress={p.onManage}
        />
      </View>
    </Tray>
  );
}
