import { useEffect, useRef, useState, type RefObject } from 'react';
import { Alert, Animated, Easing, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as ExpoRouter from 'expo-router';

import { useTheme } from '@/core/theme/ThemeProvider';
import { haptic } from '@/ui/motion';

import { Glyph } from './deckUi';

// the sheet's swipe down goes through this too; a test that mocks expo-router without it gets a no-op
const usePreventRemove: typeof ExpoRouter.usePreventRemove =
  ExpoRouter.usePreventRemove ?? ((() => () => undefined) as typeof ExpoRouter.usePreventRemove);

/** What leaving does with the changes: with the autosave on they are saved; `save` saves them now. */
export interface LeaveAct {
  autosave: boolean;
  save: () => void;
  /**
   * Big Insert's question (the website's uscitaModale): «Save before leaving?» with Cancel / Exit anyway / Save and
   * exit; «Exit anyway» calls this (what was written is thrown away).
   */
  discard?: () => void;
}

/**
 * LEAVING WITH UNSAVED CHANGES (the website's fcAnnullaModifica, 20/12/2026): with the autosave on, what was
 * written is saved and the page closes; with it off, «Unsaved changes · If you leave now you'll lose what you
 * wrote» asks first (Keep editing / Leave without saving). Nothing is saved without asking any more. It covers
 * the close button (call the function returned) and the swipe down of the sheet (usePreventRemove).
 * `pending`: something written is not saved yet (known before the page's early returns); `act`: set after them.
 */
export function useLeaveGuard(
  pending: boolean,
  act: RefObject<LeaveAct | null>,
): {
  /** the close button: save or ask, then back */
  leave: () => void;
  /** back with nothing to ask (the word was just deleted) */
  release: () => void;
} {
  const { t } = useTranslation();
  const router = ExpoRouter.useRouter();
  const [released, setReleased] = useState(false);
  const goBack = useRef(false);
  useEffect(() => {
    if (released && goBack.current) {
      goBack.current = false;
      router.back();
    }
  }, [released, router]);
  const ask = (go: () => void) => {
    const a = act.current;
    if (!a || a.autosave) {
      a?.save();
      go();
      return;
    }
    if (a.discard) {
      const drop = a.discard;
      Alert.alert(t('fc.ibf_uscire_titolo'), t('fc.ibf_uscire_testo'), [
        { text: t('comune.annulla'), style: 'cancel' },
        {
          text: t('fc.ibf_esci_lo_stesso'),
          style: 'destructive',
          onPress: () => {
            drop();
            go();
          },
        },
        {
          text: t('fc.ibf_salva_ed_esci'),
          onPress: () => {
            a.save();
            go();
          },
        },
      ]);
      return;
    }
    Alert.alert(t('fc.ifc_modifiche_titolo'), t('fc.ifc_modifiche_testo'), [
      { text: t('fc.ifc_continua_modifica'), style: 'cancel' },
      { text: t('fc.ifc_esci_senza_salvare'), style: 'destructive', onPress: go },
    ]);
  };
  usePreventRemove(pending && !released, ({ repeat }) =>
    ask(() => {
      setReleased(true);
      repeat();
    }),
  );
  const toBack = () => {
    goBack.current = true;
    setReleased(true);
  };
  return { leave: () => (pending ? ask(toBack) : toBack()), release: toBack };
}

/** Salva dopo una pausa di scrittura: ogni disegno nuovo (un tasto) fa ripartire l'attesa. */
export function AutoSave({ on, onSave }: { on: boolean; onSave: () => void }) {
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(onSave, 900);
    return () => clearTimeout(timer);
  });
  return null;
}

/** Tondo piccolo dentro la barra del salvataggio (chiudi, elimina). */
export function BarIcon({
  testID,
  label,
  glyph,
  color,
  bg,
  onPress,
}: {
  testID: string;
  label: string;
  glyph: 'close' | 'trash';
  color: string;
  bg: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Glyph name={glyph} size={18} color={color} stroke={2.2} />
    </Pressable>
  );
}

/** How long the save is in sight, one turn of the little wheel: on the phone the save itself takes no time. */
const SAVING_MS = 700;

/** The little wheel that takes the place of the icon while saving (.ns-spin): one turn every 0.7 seconds. */
function Wheel({ testID }: { testID: string }) {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const spin = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: SAVING_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spin.start();
    return () => spin.stop();
  }, [turn]);
  return (
    <Animated.View
      testID={testID}
      style={{
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 2.2,
        borderColor: 'rgba(255,255,255,.35)',
        borderTopColor: '#fff',
        transform: [
          { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
        ],
      }}
    />
  );
}

/**
 * La pastiglia del salvataggio, uguale per la carta e per l'esempio: l'interruttore «salva da solo» con l'ora dell'ultimo
 * salvataggio, e il tasto verde (col pallino arancione quando c'è qualcosa da salvare). I testID partono da `prefix`.
 * As on the website (fc_autosave_bar.js) the button always answers a tap: it saves even when the autosave already did
 * (Nico: «it doesn't take my click»), shows the wheel and «saving…», then the time with the seconds.
 * A save made by the autosave shows them too.
 */
export function SaveBox({
  prefix,
  autosave,
  onToggleAuto,
  savedAt,
  dirty,
  onSave,
}: {
  prefix: string;
  autosave: boolean;
  onToggleAuto: () => void;
  savedAt: number | null;
  dirty: boolean;
  onSave: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  // a new time is a save just made, whoever asked for it
  const [seen, setSeen] = useState(savedAt);
  if (savedAt !== seen) {
    setSeen(savedAt);
    if (savedAt) setSaving(true);
  }
  useEffect(() => {
    if (!saving) return;
    const timer = setTimeout(() => setSaving(false), SAVING_MS);
    return () => clearTimeout(timer);
  }, [saving]);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 42,
        paddingLeft: 10,
        paddingRight: 3,
        borderRadius: 21,
        backgroundColor: th.surface2,
        borderWidth: 0.5,
        borderColor: th.hairline,
      }}
    >
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Pressable
          testID={`${prefix}-autosave`}
          accessibilityRole="switch"
          accessibilityLabel={t('comune.salvataggio_auto')}
          accessibilityState={{ checked: autosave }}
          hitSlop={8}
          onPress={onToggleAuto}
          style={{
            width: 32,
            height: 19,
            borderRadius: 10,
            padding: autosave ? 2 : 1.5,
            justifyContent: 'center',
            backgroundColor: autosave ? th.green : 'rgba(142,142,147,.14)',
            borderWidth: autosave ? 0 : 0.5,
            borderColor: th.hairline2,
          }}
        >
          <View
            style={{
              width: 15,
              height: 15,
              borderRadius: 7.5,
              backgroundColor: '#fff',
              alignSelf: autosave ? 'flex-end' : 'flex-start',
            }}
          />
        </Pressable>
        <Text
          testID={`${prefix}-last-saved`}
          numberOfLines={1}
          style={{ color: th.text3, fontSize: 9, fontWeight: '800' }}
        >
          {saving
            ? t('comune.salvo')
            : savedAt
              ? new Date(savedAt).toTimeString().slice(0, 8)
              : t('fc.exm_autosave_breve')}
        </Text>
      </View>
      <Pressable
        testID={`${prefix}-save`}
        accessibilityRole="button"
        accessibilityLabel={t('comune.salva_ora')}
        accessibilityState={{ busy: saving }}
        hitSlop={6}
        onPress={() => {
          haptic.tap();
          setSaving(true);
          onSave();
        }}
        style={({ pressed }) => ({
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: th.green,
          opacity: saving ? 0.55 : 1,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        })}
      >
        {saving ? (
          <Wheel testID={`${prefix}-saving`} />
        ) : (
          <Glyph name="save" size={18} color="#fff" stroke={2.2} />
        )}
        {dirty ? (
          <View
            testID={`${prefix}-dirty`}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: '#FF9500',
              borderWidth: 1.5,
              borderColor: th.surface2,
            }}
          />
        ) : null}
      </Pressable>
    </View>
  );
}
