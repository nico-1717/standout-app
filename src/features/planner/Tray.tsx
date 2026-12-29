import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import type { sheetTheme } from './plannerTheme';
import { R_XL, TxtBtn } from './sheetUi';

/** Quanto è alto di solito: la giornata ci scorre sopra e deve poter salire fino a lì. */
export const TRAY_H = 252;

/** Il mezzo foglio sotto la giornata, che resta viva: in alto cosa fare adesso, sotto le scelte. */
export function Tray(p: {
  pt: ReturnType<typeof sheetTheme>;
  id: string;
  title: string;
  note: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <Animated.View
      testID={p.id}
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(140)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingBottom: 16,
        backgroundColor: pt.sheet,
        borderTopLeftRadius: R_XL,
        borderTopRightRadius: R_XL,
        boxShadow: '0 -14px 40px -14px rgba(0,0,0,.45)',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingTop: 16,
          paddingHorizontal: 18,
          paddingBottom: 13,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            testID={`${p.id}-title`}
            numberOfLines={1}
            style={{
              color: pt.ink,
              fontSize: 21,
              fontWeight: '700',
              letterSpacing: -0.7,
              fontFamily: pt.serif,
            }}
          >
            {p.title}
          </Text>
          <Text
            numberOfLines={2}
            style={{ marginTop: 2, color: pt.ink3, fontSize: 13, fontFamily: pt.sans }}
          >
            {p.note}
          </Text>
        </View>
        <TxtBtn
          pt={pt}
          strong
          testID={`${p.id}-done`}
          label={t('comune.fine')}
          onPress={p.onClose}
        />
      </View>
      {p.children}
    </Animated.View>
  );
}
