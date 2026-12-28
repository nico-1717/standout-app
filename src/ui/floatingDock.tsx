import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';
import { create } from 'zustand';

/**
 * Something that stays still at the bottom of a screen while the page scrolls (the bar of what is chosen, the calendar's pens). It is
 * made inside a ScrollView, so it is «hung» from far away: who draws it gives it to this shelf, and the screen shows it over
 * everything, above the bar of the pages.
 */
interface Offer {
  owner: string;
  node: ReactNode;
  /** from edge to edge, down to the bottom */
  full: boolean;
}
interface Shelf {
  /** one place for each screen: two pages can have the same calendar open, each with its own pens */
  on: Record<string, Offer | undefined>;
  show: (screen: string, offer: Offer) => void;
  hide: (screen: string, owner: string) => void;
}
const shelf = () =>
  create<Shelf>((set, get) => ({
    on: {},
    show: (screen, offer) => set({ on: { ...get().on, [screen]: offer } }),
    hide: (screen, owner) => {
      if (get().on[screen]?.owner === owner) set({ on: { ...get().on, [screen]: undefined } });
    },
  }));
const useDock = shelf();

/** Which screen the shelves are of. Only a second screen that is alive together with the first has to say it (the planner). */
export const ShelfContext = createContext('page');

/** Who draws it offers it here; it goes away by itself with who offered it. */
export function useFloatingDock(node: ReactNode, full = false) {
  const id = useId();
  const screen = useContext(ShelfContext);
  // every drawing brings the new one (its buttons read the state of now)
  useEffect(() => {
    useDock.getState().show(screen, { owner: id, node, full });
  });
  useEffect(() => () => useDock.getState().hide(screen, id), [screen, id]);
}

/** The shelf: ONCE in a screen. */
export function DockHost({ bottom }: { bottom: number }) {
  const screen = useContext(ShelfContext);
  const offer = useDock((s) => s.on[screen]);
  if (!offer?.node) return null;
  const { node, full } = offer;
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

const useTop = shelf();

/** The same for something that stays at the top while the page scrolls (the name of the calendar's month). */
export function useFloatingTop(node: ReactNode) {
  const id = useId();
  const screen = useContext(ShelfContext);
  useEffect(() => {
    useTop.getState().show(screen, { owner: id, node, full: true });
  });
  useEffect(() => () => useTop.getState().hide(screen, id), [screen, id]);
}
/** Where the shelf is on the screen: for who draws there something that was measured on the screen. */
let topY = 0;
export const topHostY = () => topY;
export function TopHost() {
  const screen = useContext(ShelfContext);
  const node = useTop((s) => s.on[screen]?.node);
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
