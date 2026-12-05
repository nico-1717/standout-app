import * as SplashScreen from 'expo-splash-screen';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { whenAppReady } from './appReady';

/** Same colour and size as the native splash in app.json (expo-splash-screen), so the hand-over is invisible. */
export const SPLASH_BG = '#F6EDDC';
export const SPLASH_SIZE = 260;

/*
 * The arrow is one ribbon: it starts at the bottom left, passes behind the S and comes out at the top right.
 * It is drawn by a window that slides along its direction (-36°), from its first pixel to its tip; the S stays
 * in front. The numbers come from the logo pictures (1200 px wide): where the arrow starts and ends along that
 * direction, measured from the centre.
 */
const ANGLE = -36;
const ARROW_FROM = -506;
const ARROW_TO = 562;
const SCALE = SPLASH_SIZE / 1200;
/** the square that turns with the arrow: big enough to hold the whole logo when turned */
const BOX = SPLASH_SIZE * 1.42;
/** soft front of the window */
const FEATHER = 26;
const WIPE_START = BOX / 2 + ARROW_FROM * SCALE;
const WIPE_END = BOX / 2 + ARROW_TO * SCALE + FEATHER;

// keep the native splash until our own copy of it is on screen
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * The opening: the S alone (exactly the native splash), then the whole arrow is drawn from the bottom, behind
 * the S and up to its tip; the logo gives a small beat and everything fades into the app. About 1.8 s; with
 * Reduce Motion the arrow appears at once.
 */
export function AppSplash({ onShown }: { onShown?: () => void } = {}) {
  const [done, setDone] = useState(false);
  const wipe = useSharedValue(WIPE_START);
  const beat = useSharedValue(1);
  const fade = useSharedValue(1);

  useEffect(() => {
    const finish = () => setDone(true);
    let started = false;
    const play = () => {
      if (started) return;
      started = true;
      // one frame of rest after the app is built, then the arrow
      requestAnimationFrame(() => {
        wipe.value = withDelay(
          60,
          withTiming(WIPE_END, {
            duration: 950,
            easing: Easing.inOut(Easing.cubic),
            reduceMotion: ReduceMotion.System,
          }),
        );
        beat.value = withDelay(
          1020,
          withSequence(
            withTiming(1.045, { duration: 150, easing: Easing.out(Easing.quad) }),
            withTiming(1, { duration: 220, easing: Easing.inOut(Easing.quad) }),
          ),
        );
        fade.value = withDelay(
          1440,
          withTiming(0, { duration: 300, easing: Easing.in(Easing.quad) }, (ok) => {
            if (ok) runOnJS(finish)();
          }),
        );
      });
    };
    const stop = whenAppReady(play);
    const late = setTimeout(play, 2500);
    // whatever happens to the animation, the app is never covered for long
    const guard = setTimeout(finish, 6000);
    return () => {
      stop();
      clearTimeout(late);
      clearTimeout(guard);
    };
  }, [wipe, beat, fade]);

  // only transforms move (no layout): the window slides forward and its content slides back by the same amount,
  // so the arrow stays still and only the edge of the window travels along it
  const windowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: wipe.value }] }));
  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: BOX - wipe.value }, { rotate: `${-ANGLE}deg` }],
  }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: beat.value * (1 + (1 - fade.value) * 0.08) }],
  }));
  const veilStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (done) return null;
  return (
    <Animated.View
      testID="app-splash"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.veil, veilStyle]}
      onLayout={() => {
        void SplashScreen.hideAsync().catch(() => undefined);
        onShown?.();
      }}
    >
      <Animated.View style={[styles.logo, logoStyle]}>
        {/* the arrow, behind: shown up to the moving front */}
        <View style={styles.turned}>
          <Animated.View style={[styles.window, windowStyle]}>
            <Animated.View style={[styles.unturned, contentStyle]}>
              <Animated.Image
                source={require('../../assets/images/splash-arrow.png')}
                style={styles.arrow}
                resizeMode="contain"
              />
            </Animated.View>
            <LinearGradient
              colors={[SPLASH_BG + '00', SPLASH_BG]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.feather}
            />
          </Animated.View>
        </View>
        {/* the S, in front */}
        <Animated.Image
          source={require('../../assets/images/splash-s.png')}
          style={styles.layer}
          resizeMode="contain"
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  veil: {
    backgroundColor: SPLASH_BG,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  logo: { width: SPLASH_SIZE, height: SPLASH_SIZE },
  layer: { position: 'absolute', width: SPLASH_SIZE, height: SPLASH_SIZE },
  turned: {
    position: 'absolute',
    left: (SPLASH_SIZE - BOX) / 2,
    top: (SPLASH_SIZE - BOX) / 2,
    width: BOX,
    height: BOX,
    transform: [{ rotate: `${ANGLE}deg` }],
  },
  window: { position: 'absolute', left: -BOX, top: 0, width: BOX, height: BOX, overflow: 'hidden' },
  unturned: { position: 'absolute', left: 0, top: 0, width: BOX, height: BOX },
  arrow: {
    position: 'absolute',
    left: (BOX - SPLASH_SIZE) / 2,
    top: (BOX - SPLASH_SIZE) / 2,
    width: SPLASH_SIZE,
    height: SPLASH_SIZE,
  },
  feather: { position: 'absolute', right: 0, top: 0, width: FEATHER, height: BOX },
});
