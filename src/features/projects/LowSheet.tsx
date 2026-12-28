import { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { usePj } from './PjLook';

/** A sheet from the bottom of the Projects pages (.pg-fin, .pf-opz): one colour, no boxes inside. */
export function LowSheet({
  onClose,
  onDismiss,
  testID,
  label,
  least,
  style,
  children,
}: {
  onClose: () => void;
  onDismiss?: () => void;
  testID: string;
  label: string;
  /** at least this high (never more than six tenths of the screen) */
  least?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const wide = width >= 700;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          justifyContent: wide ? 'center' : 'flex-end',
          backgroundColor: 'rgba(0,0,0,.6)',
        }}
      >
        <Pressable
          testID={`${testID}-out`}
          accessibilityRole="button"
          accessibilityLabel={t('comune.chiudi')}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          accessibilityLabel={label}
          style={[
            {
              width: '100%',
              maxWidth: 620,
              alignSelf: 'center',
              flexShrink: 1,
              maxHeight: height - insets.top - 40,
              minHeight: least ? Math.min(least, height * 0.6) : undefined,
              paddingBottom: insets.bottom,
              borderTopLeftRadius: 30,
              borderTopRightRadius: 30,
              borderBottomLeftRadius: wide ? 30 : 0,
              borderBottomRightRadius: wide ? 30 : 0,
              backgroundColor: c.sheet,
            },
            style,
          ]}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 38,
              height: 5,
              marginTop: 9,
              borderRadius: 3,
              backgroundColor: c.line,
            }}
          />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
