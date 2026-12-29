import { useMemo, useRef, useState } from 'react';
import { Dimensions, View, type ScrollViewInstance } from 'react-native';

import type { CalPage } from '@/features/plan/cal/api';
import { Calendar } from '@/features/plan/cal/Calendar';
import {
  PageMoves,
  PageMovesContext,
  ScrollBridgeContext,
  type ScrollBridge,
} from '@/features/projects/ScrollBridge';
import { WritingAnimatedScroll } from '@/ui/keyboard';
import { DockHost, ShelfContext, TopHost } from '@/ui/floatingDock';

/** Il respiro sopra il nome del mese. */
const AIR = 8;

/**
 * La sezione Progetti del planner: il calendario dei progetti com'è (features/plan/cal), senza ricerca, senza Elenco · Calendario e
 * senza la riga di oggi. `under` è l'altezza della barra con le tre parole, che resta sopra mentre i mesi scorrono.
 */
export function ProjectsSection({ under }: { under: number }) {
  const [pages, setPages] = useState<CalPage[]>([]);
  const [held, setHeld] = useState(false);
  const [screen, setScreen] = useState(() => Dimensions.get('window').height - 84);
  const scroller = useRef<ScrollViewInstance>(null);
  const [moves] = useState(() => new PageMoves());
  const bridge = useMemo<ScrollBridge>(
    () => ({
      offset: () => moves.offset,
      scrollTo: (y, animated = false) => scroller.current?.scrollTo({ y, animated }),
      lock: setHeld,
    }),
    [moves],
  );
  return (
    <ShelfContext.Provider value="planner">
      <View
        testID="planner-projects"
        style={{ flex: 1 }}
        onLayout={(e) => setScreen(e.nativeEvent.layout.height)}
      >
        <ScrollBridgeContext.Provider value={bridge}>
          <PageMovesContext.Provider value={moves}>
            <WritingAnimatedScroll
              ref={scroller}
              testID="planner-projects-page"
              scrollEnabled={!held}
              scrollEventThrottle={16}
              onScroll={moves.onScroll}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingTop: under + AIR, paddingBottom: 90 }}
            >
              <Calendar
                root={null}
                head={0}
                screen={screen}
                pages={pages}
                onPages={setPages}
                under={under}
              />
            </WritingAnimatedScroll>
          </PageMovesContext.Provider>
        </ScrollBridgeContext.Provider>
        <DockHost bottom={12} />
        <TopHost />
      </View>
    </ShelfContext.Provider>
  );
}
