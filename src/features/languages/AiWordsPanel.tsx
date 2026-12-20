import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ApiError } from '@/core/api/httpApi';
import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { PanelChip, PanelNote } from '@/features/flashcards/InsertSection';
import { Icon } from '@/features/flashcards/game/GameUi';

export type AiWord = { word: string; translation: string; meaning: string; example: string };

const LEVELS = ['', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2'] as const;
const COUNTS = [10, 20, 30, 50] as const;

/**
 * «Generate with AI» of a language's Big Insert (fc_ai_panel.php, section ia-parole; fc_smart_import.js
 * generaParole): words on a topic (level, how many) or the words of a list completed, with meaning and example if
 * ticked. The words already in the rows are left out. What comes back is added at the end of the rows (`onWords`).
 */
export function AiWordsPanel(p: {
  course: string;
  exclude: () => string[];
  onWords: (words: AiWord[]) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { account } = useApp();
  const [mode, setMode] = useState<'topic' | 'list'>('topic');
  const [topic, setTopic] = useState('');
  const [list, setList] = useState('');
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('');
  const [count, setCount] = useState<number>(20);
  const [meaning, setMeaning] = useState(true);
  const [example, setExample] = useState(true);
  const [directions, setDirections] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(null);
  const input = {
    backgroundColor: th.surface2,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: th.text,
    fontSize: 15,
  } as const;
  const label = (text: string) => (
    <Text
      style={{ color: th.text2, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 6 }}
    >
      {text}
    </Text>
  );
  const tick = (id: string, text: string, on: boolean, set: (v: boolean) => void) => (
    <Pressable
      testID={id}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => set(!on)}
      hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 6,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: on ? th.blue : th.surface2,
          borderWidth: on ? 0 : 1,
          borderColor: th.hairline2,
        }}
      >
        {on ? <Icon d="M20 6L9 17l-5-5" size={14} color="#fff" width={3} /> : null}
      </View>
      <Text style={{ color: th.text, fontSize: 14.5 }}>{text}</Text>
    </Pressable>
  );

  const generate = async () => {
    if (busy || !account) return;
    const words =
      mode === 'list'
        ? list
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 60)
        : [];
    const about = mode === 'topic' ? topic.trim() : '';
    if (!about && !words.length) {
      setNote({ text: t('fc.vai_vuoto'), kind: 'err' });
      return;
    }
    setBusy(true);
    setNote({ text: t('fc.vai_in_corso') });
    try {
      const r = await account.vocabAiWords({
        course: p.course,
        topic: about,
        words,
        level,
        count,
        meaning,
        example,
        directions: directions.trim(),
        exclude: p.exclude().slice(0, 400),
      });
      p.onWords(r.words);
      setNote({ text: t('fc.vai_fatto', { n: r.words.length, c: r.credits }), kind: 'ok' });
      if (mode === 'list') setList('');
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const credit = e instanceof ApiError && e.data.reason === 'ai_credit';
      const key = credit
        ? 'fcv.ia_credito_google'
        : status === 402
          ? 'fcv.ia_crediti_finiti'
          : status === 422
            ? 'fc.vai_vuoto'
            : 'fc.ibfai_errore_ia';
      setNote({ text: t(key), kind: 'err' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <PanelChip
          testID="fci-ai-mode-topic"
          label={t('fc.vai_modo_argomento')}
          on={mode === 'topic'}
          onPress={() => setMode('topic')}
        />
        <PanelChip
          testID="fci-ai-mode-list"
          label={t('fc.vai_modo_elenco')}
          on={mode === 'list'}
          onPress={() => setMode('list')}
        />
      </View>
      {mode === 'topic' ? (
        <View>
          <TextInput
            testID="fci-ai-topic"
            value={topic}
            onChangeText={setTopic}
            placeholder={t('fc.vai_argomento_ph')}
            placeholderTextColor={th.text3}
            maxLength={300}
            returnKeyType="go"
            onSubmitEditing={() => void generate()}
            style={input}
          />
          {label(t('fc.vai_livello'))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LEVELS.map((lv) => (
              <PanelChip
                key={lv || 'any'}
                testID={`fci-ai-level-${lv || 'any'}`}
                label={lv ? lv.toUpperCase() : t('fc.vai_livello_qualsiasi')}
                on={level === lv}
                onPress={() => setLevel(lv)}
              />
            ))}
          </View>
          {label(t('fc.vai_quante'))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {COUNTS.map((n) => (
              <PanelChip
                key={n}
                testID={`fci-ai-count-${n}`}
                label={String(n)}
                on={count === n}
                onPress={() => setCount(n)}
              />
            ))}
          </View>
        </View>
      ) : (
        <TextInput
          testID="fci-ai-list"
          value={list}
          onChangeText={setList}
          placeholder={t('fc.vai_elenco_ph')}
          placeholderTextColor={th.text3}
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          style={[input, { minHeight: 110, textAlignVertical: 'top', lineHeight: 21 }]}
        />
      )}
      <View style={{ flexDirection: 'row', gap: 20, marginTop: 14, marginBottom: 12 }}>
        {tick('fci-ai-meaning', t('fc.vai_con_significato'), meaning, setMeaning)}
        {tick('fci-ai-example', t('fc.vai_con_esempio'), example, setExample)}
      </View>
      <TextInput
        testID="fci-ai-directions"
        value={directions}
        onChangeText={setDirections}
        placeholder={t('fc.vai_indicazioni_ph')}
        placeholderTextColor={th.text3}
        maxLength={400}
        style={input}
      />
      <Pressable
        testID="fci-ai-generate"
        accessibilityRole="button"
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={() => void generate()}
        style={({ pressed }) => ({
          marginTop: 16,
          height: 48,
          borderRadius: 14,
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: th.blue,
          opacity: busy ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        })}
      >
        {busy ? <ActivityIndicator color="#fff" /> : null}
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{t('fc.vai_genera')}</Text>
      </Pressable>
      {note ? <PanelNote testID="fci-ai-note" text={note.text} kind={note.kind} /> : null}
    </View>
  );
}
