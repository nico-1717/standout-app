import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { ApiError } from '@/core/api/httpApi';
import { base64Bytes, imageFromBytes } from '@/core/media/fetchImage';
import type { PickedFile } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';

const svg = (body: string, w = 2.1) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const SPARKLE = svg(
  '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  2,
);
const FILL = svg(
  '<path d="M4 7h10M4 12h16M4 17h7"/><path d="M17 15l1 2.5 2.5 1-2.5 1L17 22l-1-2.5-2.5-1 2.5-1z"/>',
);
const PICTURE = svg(
  '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 9"/>',
);
const TICK = svg('<path d="m5 12 5 5 9-10"/>', 3.2);

export interface WordAiInput {
  word: string;
  translation: string;
  /** the first example of the word (for «Use the example») */
  example: string;
}

export interface WordAiFill {
  word: string;
  translation: string;
  meaning: string;
  example: string;
}

/**
 * The AI assistant of a word, as on the website (fc_card_edit.php, box «AI assistant»): «Fill in» writes the
 * translation, the meaning and an example from the word; «Generate image» draws a picture for it. The directions
 * count for both. What comes back goes to the editor (`onFilled`, `onDrawn`): nothing is saved here.
 */
export function WordAiBox({
  course,
  read,
  onFilled,
  onDrawn,
  testID = 'lw-ai',
}: {
  /** the course of the word (its languages are taken from it on the server) */
  course: string;
  read: () => WordAiInput;
  onFilled: (r: WordAiFill) => void;
  onDrawn: (file: PickedFile) => void;
  testID?: string;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { account } = useApp();
  const [directions, setDirections] = useState('');
  const [useExample, setUseExample] = useState(false);
  const [vector, setVector] = useState(false);
  const [busy, setBusy] = useState<'fill' | 'image' | null>(null);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const purple = th.purple;

  /** Nothing to work from: the word (or the translation) comes first. */
  const missing = (i: WordAiInput) => {
    if (i.word.trim() || i.translation.trim()) return false;
    setStatus({ text: t('fcv.ia_serve_parola'), error: true });
    return true;
  };
  const failure = (e: unknown, kind: 'fill' | 'image') => {
    const status_ = e instanceof ApiError ? e.status : 0;
    // Google refused for billing (the prepaid credit is used up): «try again shortly» would not be true
    const credit = e instanceof ApiError && e.data.reason === 'ai_credit';
    const key = credit
      ? 'fcv.ia_credito_google'
      : status_ === 402
        ? kind === 'fill'
          ? 'fcv.ia_crediti_finiti'
          : 'fcv.ia_limite_immagini'
        : status_ === 422
          ? 'fcv.ia_serve_parola'
          : kind === 'fill'
            ? 'fcv.ia_errore'
            : 'fcv.ia_immagine_errore';
    setStatus({ text: t(key), error: true });
  };

  const fill = async () => {
    const i = read();
    if (busy || missing(i)) return;
    setBusy('fill');
    setStatus({ text: t('fcv.ia_compilo'), error: false });
    try {
      const r = await account.vocabAiFill({
        course,
        word: i.word.trim(),
        translation: i.translation.trim(),
        directions: directions.trim(),
      });
      onFilled(r);
      setStatus({ text: t('fcv.ia_compilato'), error: false });
    } catch (e) {
      failure(e, 'fill');
    } finally {
      setBusy(null);
    }
  };

  const draw = async () => {
    const i = read();
    if (busy || missing(i)) return;
    setBusy('image');
    setStatus({ text: t('fcv.ia_disegno'), error: false });
    try {
      const r = await account.vocabAiImage({
        course,
        word: i.word.trim(),
        translation: i.translation.trim(),
        example: i.example.trim(),
        use_example: useExample,
        vector,
        directions: directions.trim(),
      });
      const file = await imageFromBytes(base64Bytes(r.data), undefined, 'ai');
      if (!file) throw new Error('not an image');
      onDrawn(file);
      // the picture is already the word's image (the app saves it at once): not the website's «Save to keep it»
      setStatus({ text: t('vocab.ai_immagine_ok'), error: false });
    } catch (e) {
      failure(e, 'image');
    } finally {
      setBusy(null);
    }
  };

  const action = (id: 'fill' | 'image', label: string, icon: string, onPress: () => void) => (
    <Pressable
      testID={`${testID}-${id}`}
      accessibilityRole="button"
      disabled={busy !== null}
      onPress={() => void onPress()}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 44,
        paddingHorizontal: 12,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        backgroundColor: `${purple}21`,
        opacity: busy !== null && busy !== id ? 0.55 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {busy === id ? (
        <ActivityIndicator size="small" color={purple} />
      ) : (
        <SvgXml xml={icon.replace(/COLOR/g, purple)} width={17} height={17} />
      )}
      <Text
        style={{
          flexShrink: 1,
          color: purple,
          fontSize: 14.5,
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const check = (id: string, label: string, on: boolean, set: (v: boolean) => void) => (
    <Pressable
      testID={`${testID}-${id}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => set(!on)}
      hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}
    >
      <View
        style={{
          width: 16,
          height: 16,
          borderRadius: 4,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: on ? purple : 'transparent',
          borderWidth: on ? 0 : 1.2,
          borderColor: th.text3,
        }}
      >
        {on ? <SvgXml xml={TICK.replace(/COLOR/g, '#fff')} width={12} height={12} /> : null}
      </View>
      <Text style={{ color: th.text2, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID={testID} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <SvgXml xml={SPARKLE.replace(/COLOR/g, purple)} width={16} height={16} />
        <Text style={{ color: purple, fontSize: 15.5, fontWeight: '800', letterSpacing: -0.15 }}>
          {t('vocab.ins_assistente')}
        </Text>
      </View>
      <Text style={{ color: th.text2, fontSize: 13, marginTop: -4 }}>
        {t('vocab.ins_assistente_sub')}
      </Text>
      <TextInput
        testID={`${testID}-directions`}
        value={directions}
        onChangeText={setDirections}
        placeholder={`${t('vocab.ins_indicazioni')} — ${t('vocab.ins_ph_dir')}`}
        placeholderTextColor={th.text3}
        multiline
        maxLength={400}
        style={{
          minHeight: 52,
          color: th.text,
          fontSize: 14.5,
          backgroundColor: th.surface2,
          borderRadius: 12,
          paddingHorizontal: 13,
          paddingVertical: 10,
          textAlignVertical: 'top',
        }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {action('fill', t('vocab.ins_compila'), FILL, fill)}
        {action('image', t('vocab.ins_genera_img'), PICTURE, draw)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
        {check('use-example', t('vocab.ins_usa_esempio'), useExample, setUseExample)}
        {check('vector', t('vocab.ins_stile_vettoriale'), vector, setVector)}
      </View>
      {status ? (
        <Text
          testID={`${testID}-status`}
          accessibilityLiveRegion="polite"
          style={{ color: status.error ? th.red : purple, fontSize: 13, fontWeight: '600' }}
        >
          {status.text}
        </Text>
      ) : null}
    </View>
  );
}
