import { Pressable, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import type { BulkAction } from './BulkDialogs';
import { PjGlyph, usePj } from './PjLook';

/**
 * The bar of the chosen sub-projects (.pr-sub-bulkbar): it stays at the bottom while the page scrolls. Above: close, how many, all
 * of them; below: colour, parent project, delete.
 */
export function SubSelectBar(p: {
  count: number;
  /** a warning in the place of the count («Choose at least one sub-project») */
  hint: string | null;
  onClose: () => void;
  onAll: () => void;
  onAction: (a: Exclude<BulkAction, null>) => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const btn = (id: string, label: string, color: string, run: () => void, grow?: boolean) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        run();
      }}
      style={({ pressed }) => ({
        flexGrow: grow ? 1 : 0,
        flexShrink: 1,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ color, fontSize: 14.5, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
  const text =
    p.hint ??
    (p.count === 0
      ? t('progetti.0_selezionati')
      : t(p.count === 1 ? 'progetti.n_selezionato' : 'progetti.n_selezionati', { n: p.count }));
  return (
    <Animated.View
      entering={SlideInDown.duration(280)}
      style={{
        alignSelf: 'stretch',
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderRadius: 24,
        backgroundColor: c.pop,
        boxShadow: c.dark ? '0 10px 34px rgba(0,0,0,.6)' : '0 10px 34px rgba(0,0,0,.18)',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Pressable
          testID="sub-select-close"
          accessibilityRole="button"
          accessibilityLabel={t('comune.annulla')}
          onPress={p.onClose}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <PjGlyph name="close" color={c.t} size={17} width={2.6} />
        </Pressable>
        <Text
          testID="sub-count"
          style={{ flex: 1, color: c.t2, fontSize: 14.5, fontWeight: '700' }}
        >
          {text}
        </Text>
        {btn(
          'sub-all',
          p.count > 0 ? t('progetti.deseleziona_tutti') : t('progetti.seleziona_tutti'),
          c.link,
          p.onAll,
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {btn('sub-bulk-color', t('progetti.colore'), c.link, () => p.onAction('color'), true)}
        {btn(
          'sub-bulk-parent',
          t('progetti.progetto_padre'),
          c.link,
          () => p.onAction('parent'),
          true,
        )}
        {btn('sub-bulk-delete', t('comune.elimina'), c.red, () => p.onAction('delete'), true)}
      </View>
    </Animated.View>
  );
}
