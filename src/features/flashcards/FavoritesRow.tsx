import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';

import { FAV_COLOR } from './deckSource';
import { Glyph } from './deckUi';

/**
 * The Favourites category at the top of the categories: the cards with the star, from every category. Shown only
 * when there is at least one.
 */
export function FavoritesRow(p: { testID: string; count: number; onPress: () => void }) {
  const th = useTheme();
  const { t } = useTranslation();
  if (p.count <= 0) return null;
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityLabel={t('fc.gm_preferiti')}
      onPress={p.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: th.radiusCard,
        backgroundColor: rgba(FAV_COLOR, th.scheme === 'dark' ? 0.14 : 0.12),
        borderWidth: 1,
        borderColor: rgba(FAV_COLOR, 0.45),
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: FAV_COLOR,
        }}
      >
        <Glyph name="star" size={20} color="#fff" fill="#fff" stroke={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: th.text, fontSize: 16, fontWeight: '800' }}>
          {t('fc.gm_preferiti')}
        </Text>
        <Text numberOfLines={1} style={{ color: th.text2, fontSize: 12.5, marginTop: 1 }}>
          {t('fc.fav_categoria_txt')}
        </Text>
      </View>
      <Text
        testID={`${p.testID}-count`}
        style={{ color: '#B38600', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}
      >
        {p.count}
      </Text>
      <Glyph name="chev" size={16} color={th.text3} stroke={2.4} />
    </Pressable>
  );
}
