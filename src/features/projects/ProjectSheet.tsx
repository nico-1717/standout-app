import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useThin } from '@/ui/thin';

import { ProjectTree, type ProjectChoice } from './ProjectTree';

/** The project selector as a sheet from the bottom: the same one on every page, like the website's. */
export function ProjectSheet({
  visible,
  title,
  onClose,
  note,
  testID = 'project-sheet',
  ...choice
}: ProjectChoice & {
  visible: boolean;
  title?: string;
  onClose: () => void;
  note?: ReactNode;
  testID?: string;
}) {
  const c = useThin();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const wide = width >= 700;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {visible ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.backdrop, wide && { justifyContent: 'center' }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            style={StyleSheet.absoluteFill}
            onPress={onClose}
          />
          <View
            testID={testID}
            style={[
              styles.panel,
              {
                backgroundColor: c.bg,
                height: Math.min(740, height * 0.86),
                paddingBottom: insets.bottom,
              },
              wide ? { borderRadius: 26 } : null,
            ]}
          >
            <View style={[styles.grip, { backgroundColor: c.line }]} />
            <ProjectTree
              {...choice}
              title={title ?? t('pomodoro.collega_progetto')}
              note={note}
              onClose={onClose}
            />
          </View>
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.4)' },
  panel: {
    width: '100%',
    maxWidth: 560,
    flexShrink: 1,
    alignSelf: 'center',
    paddingTop: 14,
    paddingHorizontal: 20,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    boxShadow: '0 -14px 44px rgba(0,0,0,.34)',
  },
  grip: {
    position: 'absolute',
    top: 7,
    left: '50%',
    width: 38,
    height: 5,
    marginLeft: -19,
    borderRadius: 3,
  },
});
