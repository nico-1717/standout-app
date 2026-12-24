import { useState } from 'react';
import { Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { speak, stopSpeaking } from '@/core/speech/speak';
import { useTheme } from '@/core/theme/ThemeProvider';

/**
 * Il tasto «ascolta» (fcv.ascolta): dice `text` nella lingua `lang` («en-GB») con la voce del telefono.
 * `once` = una volta sola (frasi e traduzioni); senza, la parola si dice due volte, la seconda più lenta.
 * Un secondo tocco mentre parla lo ferma.
 */
export function SpeakButton({
  text,
  lang,
  once = false,
  testID,
  size = 20,
  look = 'plain',
  accent,
}: {
  text: string;
  lang: string;
  once?: boolean;
  testID?: string;
  size?: number;
  /** plain = solo l'icona; square = il tasto quadrato del gioco (fcv-speak); round = il tondino degli esempi;
   *  title = quello accanto al titolo nella modifica di una parola */
  look?: 'plain' | 'square' | 'round' | 'circle' | 'title';
  /** il colore del tasto (square/round) */
  accent?: string;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [on, setOn] = useState(false);
  // next to a title it is always there, as on the website, also before the word is written
  if (!text.trim() && look !== 'title') return null;
  const ac = accent ?? th.blue;
  const boxed = look !== 'plain';
  const color = boxed ? (on ? '#fff' : ac) : on ? th.brand : th.text2;
  const box =
    look === 'square'
      ? { width: 46, height: 46, borderRadius: 14 }
      : look === 'round'
        ? { width: 26, height: 26, borderRadius: 13 }
        : look === 'circle'
          ? { width: 30, height: 30, borderRadius: 15 }
          : look === 'title'
            ? { width: 34, height: 34, borderRadius: 17 }
            : null;
  const icon = { plain: size, square: 21, round: 14, circle: 16, title: 17 }[look];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t('fcv.ascolta')}
      accessibilityState={{ selected: on }}
      hitSlop={10}
      disabled={!text.trim()}
      onPress={() => {
        if (on) {
          stopSpeaking();
          setOn(false);
          return;
        }
        setOn(true);
        void speak(text, lang, { once, done: () => setOn(false) });
      }}
      style={({ pressed }) =>
        box
          ? {
              ...box,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? ac : `${ac}${look === 'square' ? '26' : '1F'}`,
              transform: [{ scale: pressed ? 0.9 : 1 }],
            }
          : { padding: 4 }
      }
    >
      <Svg
        width={icon}
        height={icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M11 5 6 9H2v6h4l5 4z" />
        <Path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <Path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6" />
      </Svg>
    </Pressable>
  );
}
