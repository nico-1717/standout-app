import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

/** Same colour and size as the native splash in app.json (expo-splash-screen), so the hand-over is invisible. */
export const SPLASH_BG = '#F6EDDC';
export const SPLASH_SIZE = 260;
/** How far down-left the arrow starts, as a share of the logo (it flies up-right into its place). */
const FROM = 0.26;

// keep the native splash until our own copy of it is on screen
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * The opening: the logo without its arrow (exactly the native splash), then the arrow shoots up out of the S,
 * the logo gives a small beat and everything fades into the app. About 1.4 s; with Reduce Motion it only fades.
 */
export function AppSplash() {
  const [done, setDone] = useState(false);
  const arrow = useSharedValue(0);
  const beat = useSharedValue(1);
  const fade = useSharedValue(1);

  useEffect(() => {
    const finish = () => setDone(true);
    arrow.value = withDelay(
      180,
      withSpring(1, { damping: 11, stiffness: 120, mass: 0.8, reduceMotion: ReduceMotion.System }),
    );
    beat.value = withDelay(
      650,
      withSequence(
        withTiming(1.05, { duration: 160, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 220, easing: Easing.inOut(Easing.quad) }),
      ),
    );
    fade.value = withDelay(
      1150,
      withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) }, (ok) => {
        if (ok) runOnJS(finish)();
      }),
    );
    // whatever happens to the animation, the app is never covered for long
    const guard = setTimeout(finish, 3000);
    return () => clearTimeout(guard);
  }, [arrow, beat, fade]);

  const arrowStyle = useAnimatedStyle(() => {
    const away = (1 - arrow.value) * FROM * SPLASH_SIZE;
    return {
      opacity: Math.min(1, arrow.value * 1.6),
      transform: [{ translateX: -away }, { translateY: away }, { scale: 0.7 + 0.3 * arrow.value }],
    };
  });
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
      onLayout={() => void SplashScreen.hideAsync().catch(() => undefined)}
    >
      <Animated.View style={[styles.logo, logoStyle]}>
        <Animated.Image
          source={require('../../assets/images/splash-icon.png')}
          style={styles.layer}
          resizeMode="contain"
        />
        <Animated.Image
          source={require('../../assets/images/splash-arrow.png')}
          style={[styles.layer, arrowStyle]}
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
});
