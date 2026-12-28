import { createContext, useContext } from 'react';
import { Animated, type NativeScrollEvent } from 'react-native';

/**
 * Quello che la riga in mano ha bisogno di sapere della pagina che la contiene: a che punto è lo scorrimento, come
 * farla scorrere ai bordi, e come tenerla ferma mentre si trascina (lo fa la pagina, qui si chiede soltanto).
 */
export interface ScrollBridge {
  /** di quanto ha scorso la pagina adesso */
  offset: () => number;
  /** scorri fino a questo punto */
  scrollTo: (y: number, animated?: boolean) => void;
  /** la pagina non deve scorrere (c'è una riga in mano) o può di nuovo */
  lock: (on: boolean) => void;
}

const STILL: ScrollBridge = { offset: () => 0, scrollTo: () => undefined, lock: () => undefined };

export const ScrollBridgeContext = createContext<ScrollBridge>(STILL);

export const useScrollBridge = () => useContext(ScrollBridgeContext);

/** How a page moves, for who has to follow it (the calendar, whose month's name stays at the top). `onScroll` goes on an Animated.ScrollView. */
export class PageMoves {
  /** how far the page is */
  offset = 0;
  /** the same number, that moves together with the page without passing from here */
  readonly y = new Animated.Value(0);
  private readonly followers = new Set<(y: number) => void>();
  readonly onScroll = Animated.event<NativeScrollEvent>(
    [{ nativeEvent: { contentOffset: { y: this.y } } }],
    {
      useNativeDriver: true,
      listener: (e) => {
        this.offset = e.nativeEvent.contentOffset.y;
        for (const f of this.followers) f(this.offset);
      },
    },
  );
  /** called at every step; gives back how to stop */
  listen(f: (y: number) => void): () => void {
    this.followers.add(f);
    return () => void this.followers.delete(f);
  }
}
export const PageMovesContext = createContext<PageMoves | null>(null);
