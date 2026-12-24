import { Modal, Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';

export const ICON_LIBRARY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-4.5-4.5L5 21"/></svg>';
export const ICON_CAMERA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5Z"/><circle cx="12" cy="13" r="3.6"/></svg>';
export const ICON_TRASH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m2 0-1 13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7"/></svg>';

export interface PhotoChoice {
  id: string;
  label: string;
  icon: string;
  onPress: () => void;
  color?: string;
}

/** Where a picture comes from: a floating card with an icon on every row, delete in red (as on Instagram). */
export function PhotoMenu({
  testID,
  visible,
  onClose,
  onDismiss,
  items,
}: {
  testID: string;
  visible: boolean;
  onClose: () => void;
  /** the window is really gone (useAfterClose) */
  onDismiss: () => void;
  items: readonly PhotoChoice[];
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <Pressable
        testID={`${testID}-menu-close`}
        accessibilityRole="button"
        accessibilityLabel={t('comune.chiudi')}
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.5)',
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingBottom: 60,
          paddingHorizontal: 24,
        }}
      >
        <View
          testID={`${testID}-menu`}
          style={{
            width: '100%',
            maxWidth: 340,
            borderRadius: 22,
            overflow: 'hidden',
            paddingVertical: 6,
            backgroundColor: th.scheme === 'dark' ? '#3A3A3C' : '#FFFFFF',
            shadowColor: '#000',
            shadowOpacity: 0.3,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 8 },
          }}
        >
          {items.map((i) => (
            <Pressable
              key={i.id}
              testID={`${testID}-${i.id}`}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                i.onPress();
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                paddingVertical: 15,
                paddingHorizontal: 20,
                backgroundColor: pressed ? th.surface2 : 'transparent',
              })}
            >
              <SvgXml xml={i.icon.replace(/COLOR/g, i.color ?? th.text)} width={24} height={24} />
              <Text style={{ color: i.color ?? th.text, fontSize: 17 }}>{i.label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
