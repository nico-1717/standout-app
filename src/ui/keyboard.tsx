import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  LayoutAnimation,
  Platform,
  ScrollView,
  TextInput,
  View,
  type KeyboardEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
  type ViewProps,
} from 'react-native';

/** the air between what is being written and the keyboard */
const AIR = 18;

/** inside a KeyboardRoom the space is already without the keyboard: a page that scrolls must not take it away again */
const RoomContext = createContext(false);

const isUp = () => (Keyboard.isVisible() ? (Keyboard.metrics() ?? null) : null);

/**
 * The space above the keyboard: what is in it is never under the keys. React Native's KeyboardAvoidingView counts as if it always
 * started from the top of the screen, and where it does not (a sheet inside a page with something over it) it goes up too little;
 * this one looks at where it really is.
 */
export function KeyboardRoom({ style, onLayout, children, ...rest }: ViewProps) {
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const keys = useRef<{ screenY: number; height: number } | null>(null);
  const [bottom, setBottom] = useState(0);

  const fit = useCallback((e?: KeyboardEvent) => {
    if (!keys.current?.height) {
      setBottom(0);
      return;
    }
    box.current?.measureInWindow((_x, y, _w, h) => {
      if (!keys.current || !h) return;
      const hidden = Math.max(0, Math.round(y + h - keys.current.screenY));
      setBottom((was) => {
        if (was !== hidden && e?.duration && Platform.OS === 'ios')
          LayoutAnimation.configureNext({
            duration: Math.max(10, e.duration),
            update: { duration: Math.max(10, e.duration), type: 'keyboard' },
          });
        return hidden;
      });
    });
  }, []);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    // it may be up already: a field that takes the focus as soon as it is there
    keys.current = isUp();
    if (keys.current) fit();
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      keys.current = e.endCoordinates;
      fit(e);
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => {
      keys.current = null;
      fit(e);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [fit]);

  return (
    <RoomContext value={true}>
      <View
        ref={box}
        {...rest}
        onLayout={(e) => {
          onLayout?.(e);
          if (keys.current) fit();
        }}
        style={[style, { paddingBottom: bottom }]}
      >
        {children}
      </View>
    </RoomContext>
  );
}

/**
 * Where a page has to scroll for a field to be above the keyboard; null = it is already in sight. All the places are in the window:
 * `start` is where the page's content begins, which goes up as it scrolls.
 */
export function scrollFor(
  field: { y: number; h: number },
  page: { top: number; tall: number; start: number },
  keys: number,
): number | null {
  const hidden = field.y + field.h + AIR - Math.min(keys, page.top + page.tall);
  // a long text: its beginning stays in sight
  const by = Math.min(hidden, field.y - page.top - 8);
  return by > 1 ? page.top - page.start + by : null;
}

/**
 * Keeps the field one writes in above the keyboard, in a page that scrolls: when the keyboard comes, and when the page gets longer
 * while one writes (a new line under the others). To give to the ScrollView together with its ref.
 */
export function useWriting(scroller: React.RefObject<ScrollViewInstance | null>) {
  const roomy = use(RoomContext);
  const look = useCallback(() => {
    const keys = isUp();
    const field = TextInput.State.currentlyFocusedInput();
    const page = scroller.current;
    const inner = page?.getInnerViewRef();
    const outer = page?.getNativeScrollRef();
    if (!keys?.height || !field || !page || !inner || !outer) return;
    // a field of another page, or of a window over this one
    if (typeof inner.contains === 'function' && !inner.contains(field)) return;
    field.measureInWindow((_x, y, _w, h) =>
      inner.measureInWindow((_ix, start) =>
        outer.measureInWindow((_ox, top, _ow, tall) => {
          const to = scrollFor({ y, h }, { top, tall, start }, keys.screenY);
          if (to !== null) page.scrollTo({ y: to, animated: true });
        }),
      ),
    );
  }, [scroller]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', look);
    return () => show.remove();
  }, [look]);

  return {
    automaticallyAdjustKeyboardInsets: !roomy,
    /** the page has another height: the field may have moved */
    onContentSizeChange: () => {
      if (Keyboard.isVisible()) requestAnimationFrame(look);
    },
  };
}

/** A ScrollView where one writes: the field stays above the keyboard. */
export function WritingScroll({
  ref,
  onContentSizeChange,
  ...rest
}: ScrollViewProps & { ref?: React.Ref<ScrollViewInstance> }) {
  const own = useRef<ScrollViewInstance>(null);
  const writing = useWriting(own);
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets={writing.automaticallyAdjustKeyboardInsets}
      {...rest}
      ref={(node) => {
        own.current = node;
        if (typeof ref === 'function') return ref(node);
        if (ref) ref.current = node;
      }}
      onContentSizeChange={(w, h) => {
        onContentSizeChange?.(w, h);
        writing.onContentSizeChange();
      }}
    />
  );
}

/** The same for a page whose scrolling moves something else (an Animated.event). */
export function WritingAnimatedScroll({
  ref,
  ...rest
}: React.ComponentProps<typeof Animated.ScrollView> & {
  ref: React.RefObject<ScrollViewInstance | null>;
}) {
  const writing = useWriting(ref);
  return <Animated.ScrollView {...writing} {...rest} ref={ref} />;
}
