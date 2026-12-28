import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { blend, Ic, type ThinIcon } from '@/ui/thin';

import { tints, type Tints } from './pageLogic';

/**
 * The windows of the Pomodoro page, in glass as on the website: the page behind stays and fades, the window takes its colour, the
 * texts are white. On iOS 26 it is the real glass of the system (seen on the simulator); otherwise the same colours without the blur.
 */

const TintContext = createContext<Tints>(tints(null));
/** The colours inside a glass window: `soft` for the small texts, `ink` on white. */
export const useGlassTint = () => useContext(TintContext);

export const WHITE_VEIL = 'rgba(255,255,255,.18)';
/** what takes something off, readable on any colour */
export const GLASS_RED = '#FFD8D3';

let glass: boolean | undefined;
function hasGlass(): boolean {
  if (glass === undefined) {
    try {
      glass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
    } catch {
      glass = false; // a build without the native part
    }
  }
  return glass;
}

/** The glass itself, under the content of a window. */
export function GlassBack({ tint, solid }: { tint: Tints; solid?: boolean }) {
  const real = !solid && hasGlass();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {real ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme="dark"
          tintColor={`${tint.b}80`}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient
        colors={
          real
            ? ['rgba(255,255,255,.14)', 'rgba(255,255,255,.05)']
            : [blend(tint.b, '#FFFFFF', 79), blend(tint.b, '#FFFFFF', 88)]
        }
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** A window from the bottom, whose content can change. */
export function GlassSheet({
  tint,
  onClose,
  locked,
  tall,
  solid,
  children,
}: {
  tint: Tints;
  onClose: () => void;
  /** something is being dragged: the window does not scroll */
  locked?: boolean;
  /** as high as it can be, whatever is inside (a list to search in) */
  tall?: boolean;
  /** over a page that is not of this colour: the window is full of it, and the page goes dark */
  solid?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const wide = width >= 700;
  const most = height - Math.max(insets.top, 24) - 16;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TintContext.Provider value={tint}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end' }}
        >
          <Pressable
            testID="glass-out"
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            style={[StyleSheet.absoluteFill, solid ? { backgroundColor: 'rgba(0,0,0,.5)' } : null]}
            onPress={onClose}
          />
          <View
            testID="glass-sheet"
            style={{
              width: '100%',
              maxWidth: 520,
              alignSelf: 'center',
              maxHeight: most,
              height: tall ? Math.min(most, height * 0.8) : undefined,
              overflow: 'hidden',
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              borderBottomLeftRadius: wide ? 32 : 0,
              borderBottomRightRadius: wide ? 32 : 0,
              boxShadow: '0 -14px 44px rgba(0,0,0,.28)',
            }}
          >
            <GlassBack tint={tint} solid={solid} />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  borderTopLeftRadius: 32,
                  borderTopRightRadius: 32,
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,.38)',
                },
              ]}
            />
            <View
              style={{
                position: 'absolute',
                top: 12,
                alignSelf: 'center',
                width: 38,
                height: 5,
                borderRadius: 3,
                backgroundColor: 'rgba(255,255,255,.5)',
              }}
            />
            <ScrollView
              scrollEnabled={!locked}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingTop: 30,
                paddingHorizontal: 20,
                paddingBottom: insets.bottom + 22,
              }}
            >
              {children}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </TintContext.Provider>
    </Modal>
  );
}

/** A round button of glass on the glass. */
export function GlassPill({
  label,
  icon,
  onPress,
  testID,
}: {
  label: string;
  icon?: ThinIcon;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderRadius: 20,
        backgroundColor: WHITE_VEIL,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      {icon ? <Ic name={icon} color="#fff" size={17} width={2.6} /> : null}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The big title, a line under it and a button on the right. */
export function GlassHead({
  title,
  sub,
  button,
}: {
  title: string;
  sub?: string;
  button?: { label: string; icon?: ThinIcon; onPress: () => void; testID: string };
}) {
  const { soft } = useGlassTint();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          testID="glass-title"
          numberOfLines={2}
          maxFontSizeMultiplier={1.15}
          style={{
            color: '#fff',
            fontSize: 29,
            lineHeight: 34,
            fontWeight: '800',
            letterSpacing: -1.3,
          }}
        >
          {title}
        </Text>
        {sub ? (
          <Text testID="glass-sub" style={{ color: soft, fontSize: 14, fontWeight: '500' }}>
            {sub}
          </Text>
        ) : null}
      </View>
      {button ? <GlassPill {...button} /> : null}
    </View>
  );
}

/** The white button at the bottom: what the window does. */
export function GlassMain({
  label,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  const { ink } = useGlassTint();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 54,
        marginTop: 20,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#fff',
        opacity: disabled ? 0.45 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ color: ink, fontSize: 17, fontWeight: '800' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A row to tap: the name, what it is now, an arrow or a tick. */
export function GlassRow({
  title,
  value,
  mark,
  red,
  first,
  onPress,
  testID,
}: {
  title: string;
  value?: string;
  mark?: 'right' | 'check';
  red?: boolean;
  first?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { soft } = useGlassTint();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={mark === 'right' ? undefined : { selected: mark === 'check' }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 50,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: WHITE_VEIL,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ flex: 1, color: red ? GLASS_RED : '#fff', fontSize: 16, fontWeight: '600' }}>
        {title}
      </Text>
      {value ? (
        <Text style={{ flexShrink: 1, color: soft, fontSize: 14.5, fontWeight: '500' }}>
          {value}
        </Text>
      ) : null}
      {mark ? <Ic name={mark} color={soft} size={15} width={2.6} /> : null}
    </Pressable>
  );
}

/** A switch, white on the glass. */
export function GlassSwitch({
  on,
  label,
  onPress,
  testID,
}: {
  on: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tint = useGlassTint();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      hitSlop={9}
      onPress={onPress}
      style={{
        width: 46,
        height: 28,
        borderRadius: 14,
        padding: 3,
        alignItems: on ? 'flex-end' : 'flex-start',
        backgroundColor: on ? '#fff' : 'rgba(255,255,255,.24)',
      }}
    >
      <View
        style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: on ? tint.b : '#fff' }}
      />
    </Pressable>
  );
}

/** − and + */
export function GlassStep({
  label,
  text,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  text: string;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={3}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: WHITE_VEIL,
        opacity: disabled ? 0.35 : 1,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>
        {text}
      </Text>
    </Pressable>
  );
}
