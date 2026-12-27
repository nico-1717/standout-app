import { useEffect } from 'react';
import { create } from 'zustand';

/**
 * The colour a page ends with. The bottom bar floats over the space under the page: a page full of colour (the
 * Pomodoro) gives its last colour here, so that the space behind the bar is not a strip of another colour.
 */
const useFloor = create<{ color: string | null; set: (color: string | null) => void }>((set) => ({
  color: null,
  set: (color) => set({ color }),
}));

export const usePageFloor = () => useFloor((s) => s.color);

export function PageFloor({ color }: { color: string }) {
  const set = useFloor((s) => s.set);
  useEffect(() => {
    set(color);
  }, [color, set]);
  return null;
}
