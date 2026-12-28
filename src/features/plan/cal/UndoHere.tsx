import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';

import { haptic } from '@/ui/motion';

import { useCal, type UndoKind } from './api';
import { useCl } from './look';
import { Ic } from './parts';

/** Undo inside a window: only what was last changed in there, not what cannot be seen from it. */
export function UndoHere({
  kind,
  testID,
  top = 0,
  onUndo,
}: {
  kind: UndoKind;
  testID: string;
  top?: number;
  onUndo?: () => void;
}) {
  const { act } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const can = act.undoKind === kind;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t('cal.disfa')}
      accessibilityState={{ disabled: !can }}
      disabled={!can}
      hitSlop={6}
      onPress={() => {
        haptic.tap();
        onUndo?.();
        act.undo();
      }}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        marginTop: top,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.key,
        opacity: can ? 1 : 0.35,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Ic name="undo" size={18} width={2} color={c.t} />
    </Pressable>
  );
}
