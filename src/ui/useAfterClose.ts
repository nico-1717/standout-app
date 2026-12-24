import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** Longer than the fade of a closing window, for when iOS does not say that it is gone. */
const FALLBACK_MS = 600;

/**
 * Something of the system (the photo library, the camera) to open from a window that is closing. On iOS it would be
 * attached to the window that is going away, and never appear: it has to wait until the window is gone.
 *
 * `run(action)` when closing the <Modal>, `onDismiss` on the <Modal> itself. The action runs once.
 */
export function useAfterClose(): { run: (action: () => void) => void; onDismiss: () => void } {
  const waiting = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const action = waiting.current;
    waiting.current = null;
    action?.();
  }, []);
  const run = useCallback(
    (action: () => void) => {
      if (Platform.OS !== 'ios') {
        action();
        return;
      }
      waiting.current = action;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, FALLBACK_MS);
    },
    [flush],
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      waiting.current = null;
    },
    [],
  );
  return { run, onDismiss: flush };
}
