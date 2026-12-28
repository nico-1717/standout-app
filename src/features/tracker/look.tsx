import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { mix, tint } from '@/features/projects/look';
import { usePj, type Pj } from '@/features/projects/PjLook';

/** The colours of the tracker: those of the Projects pages, and the colour of the project it is in. */
export interface Tk extends Pj {
  /** the colour of the project */
  accent: string;
  /** full: white can be written on it */
  full: string;
  /** the ground of the round icons and of the bars */
  soft: string;
  /** what is drawn on that ground */
  mark: string;
}

const ColorContext = createContext('#0A84FF');

export function TrackerColor({ color, children }: { color: string; children: ReactNode }) {
  return <ColorContext.Provider value={color}>{children}</ColorContext.Provider>;
}

export function useTk(): Tk {
  const c = usePj();
  const accent = useContext(ColorContext);
  return useMemo(() => {
    const full = tint(accent).full;
    return {
      ...c,
      accent,
      full,
      soft: c.dark ? mix(accent, '#000000', 0.3) : mix(accent, '#ffffff', 0.18),
      mark: c.dark ? '#FFFFFF' : full,
    };
  }, [c, accent]);
}
