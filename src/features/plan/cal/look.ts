import { useMemo } from 'react';

import { usePj, type Pj } from '@/features/projects/PjLook';

/** The colours of the calendar's pages (calendario.css): those of the Projects pages, with a few of its own. */
export interface Cl extends Pj {
  yes: string;
  no: string;
  /** a round button, a pill */
  soft: string;
  /** a round button inside a window */
  key: string;
}

export function useCl(): Cl {
  const c = usePj();
  return useMemo(
    () => ({
      ...c,
      key: 'rgba(120,120,128,.2)',
      ...(c.dark
        ? {
            t2: '#98989F',
            t3: '#74747B',
            line: 'rgba(255,255,255,.1)',
            yes: '#5FDC7E',
            no: '#FF7A6B',
            soft: '#1E1E22',
          }
        : {
            t2: '#6A6A70',
            t3: '#9A9AA0',
            line: 'rgba(0,0,0,.1)',
            yes: '#1F8A3B',
            no: '#C9302C',
            soft: '#ECECF0',
          }),
    }),
    [c],
  );
}

/** Red and yellow: a deadline or a very important date, a target or an important one. */
export const RED = '#FF453A';
export const YELLOW = '#E0A800';
