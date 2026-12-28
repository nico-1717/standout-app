import { useEffect, useId, useRef, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';
import { create } from 'zustand';

/**
 * Something that stays still at the bottom of a screen while the page scrolls (the bar of what is chosen, the calendar's pens). It is
 * made inside a ScrollView, so it is «hung» from far away: who draws it gives it to this shelf, and the screen shows it over
 * everything, above the bar of the pages.
 */
const useDock = create<{
  owner: string | null;
  node: ReactNode;
  /** from edge to edge, down to the bottom */
  full: boolean;
  show: (owner: string, node: ReactNode, full: boolean) => void;
  hide: (owner: string) => void;
}>((set, get) => ({
  owner: null,
  node: null,
  full: false,
  show: (owner, node, full) => set({ owner, node, full }),
  hide: (owner) => {
    if (get().owner === owner) set({ owner: null, node: null });
  },
}));

/** Who draws it offers it here; it goes away by itself with who offered it. */
export function useFloatingDock(node: ReactNode, full = false) {
  const id = useId();
  // every drawing brings the new one (its buttons read the state of now)
  useEffect(() => {
    useDock.getState().show(id, node, full);
  });
  useEffect(() => () => useDock.getState().hide(id), [id]);
}

/** The shelf: ONCE in a screen. */
export function DockHost({ bottom }: { bottom: number }) {
  const node = useDock((s) => s.node);
  const full = useDock((s) => s.full);
  if (!node) return null;
  return (
    <View
      pointerEvents="box-none"
      style={
        full
          ? { position: 'absolute', left: 0, right: 0, bottom: 0 }
          : { position: 'absolute', left: 16, right: 16, bottom, alignItems: 'center' }
      }
    >
      {node}
    </View>
  );
}

const useTop = create<{
  owner: string | null;
  node: ReactNode;
  show: (owner: string, node: ReactNode) => void;
  hide: (owner: string) => void;
}>((set, get) => ({
  owner: null,
  node: null,
  show: (owner, node) => set({ owner, node }),
  hide: (owner) => {
    if (get().owner === owner) set({ owner: null, node: null });
  },
}));

/** The same for something that stays at the top while the page scrolls (the name of the calendar's month). */
export function useFloatingTop(node: ReactNode) {
  const id = useId();
  useEffect(() => {
    useTop.getState().show(id, node);
  });
  useEffect(() => () => useTop.getState().hide(id), [id]);
}
/** Where the shelf is on the screen: for who draws there something that was measured on the screen. */
let topY = 0;
export const topHostY = () => topY;
export function TopHost() {
  const node = useTop((s) => s.node);
  const at = useRef<HostInstance>(null);
  return (
    <View
      ref={at}
      pointerEvents="box-none"
      onLayout={() => at.current?.measureInWindow?.((_x, y) => void (topY = y))}
      style={{ position: 'absolute', left: 0, right: 0, top: 0 }}
    >
      {node}
    </View>
  );
}
