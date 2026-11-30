import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';

import {
  backspace,
  brackets,
  command,
  fraction,
  modelFromTex,
  moveLeft,
  moveRight,
  moveVertical,
  placeAt,
  script,
  sqrt,
  toEnd,
  toTex,
  typeText,
  viewOf,
  type Model,
} from './editor';
import { Draw, MathHit, MathView } from './MathView';

/** Le lettere e i simboli della barra, in gruppi: ogni nome è il comando LaTeX (senza barra). */
const GROUPS: { id: string; names: string[] }[] = [
  {
    id: 'greek',
    names: [
      'alpha',
      'beta',
      'gamma',
      'delta',
      'epsilon',
      'theta',
      'lambda',
      'mu',
      'pi',
      'rho',
      'sigma',
      'tau',
      'phi',
      'omega',
      'Delta',
      'Sigma',
      'Omega',
    ],
  },
  {
    id: 'ops',
    names: [
      'pm',
      'times',
      'div',
      'cdot',
      'le',
      'ge',
      'ne',
      'approx',
      'infty',
      'to',
      'Rightarrow',
      'in',
      'partial',
      'nabla',
    ],
  },
  { id: 'big', names: ['sum', 'prod', 'int', 'lim'] },
  { id: 'fn', names: ['sin', 'cos', 'tan', 'log', 'ln', 'exp'] },
];

function Key({
  testID,
  label,
  onPress,
  children,
  wide,
}: {
  testID: string;
  label: string;
  onPress: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const th = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: wide ? 50 : 42,
        height: 40,
        paddingHorizontal: 8,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: th.surface2,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      {children}
    </Pressable>
  );
}

/**
 * L'editor delle formule: la formula si vede disegnata, con il cursore dentro, e si scrive come su un foglio («/» è una
 * frazione, «^» un esponente, «_» un pedice). Sopra la tastiera una barra dà radici, lettere greche e simboli; un tocco su un
 * pezzo della formula porta il cursore lì. Chiude con «Fatto»: `onDone` riceve il LaTeX.
 */
export function MathEditor({
  initial,
  title,
  onDone,
  onCancel,
}: {
  initial: string;
  title?: string;
  onDone: (tex: string) => void;
  onCancel: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [model, setModel] = useState<Model>(() => modelFromTex(initial));
  const input = useRef<ComponentRef<typeof TextInput> | null>(null);
  const view = useMemo(() => viewOf(model), [model]);
  const hit = useMemo(
    () => ({
      onHit: (id: number) => {
        const cursor = view.hits.get(id);
        if (cursor) setModel((m) => placeAt(m, cursor));
      },
      cursor: th.blue,
    }),
    [view, th.blue],
  );

  /** Ogni azione cambia il modello e lascia la tastiera su. */
  const act = (fn: (m: Model) => Model) => {
    setModel((m) => fn(m));
    input.current?.focus();
  };
  const finish = () => onDone(toTex(model.root));

  const sym = (name: string) => (
    <Key
      key={name}
      testID={`mfx-sym-${name}`}
      label={`\\${name}`}
      onPress={() => act((m) => command(m, name))}
    >
      <MathView tex={`\\${name}`} size={17} color={th.text} />
    </Key>
  );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end' }}
      >
        <Pressable
          testID="mfx-backdrop"
          accessibilityLabel={t('fc.fx_fatto')}
          onPress={finish}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.4)' }}
        />
        <View
          testID="mfx-sheet"
          style={{
            backgroundColor: th.surface,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingTop: 10,
            paddingBottom: 8,
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
            }}
          >
            <Pressable testID="mfx-cancel" hitSlop={10} onPress={onCancel}>
              <Text style={{ color: th.text2, fontSize: 16, fontWeight: '600' }}>
                {t('comune.annulla')}
              </Text>
            </Pressable>
            <Text style={{ color: th.text, fontSize: 16, fontWeight: '800' }}>
              {title ?? t('fc.fx_titolo')}
            </Text>
            <Pressable testID="mfx-done" hitSlop={10} onPress={finish}>
              <Text style={{ color: th.blue, fontSize: 16, fontWeight: '800' }}>
                {t('fc.fx_fatto')}
              </Text>
            </Pressable>
          </View>

          <Pressable
            testID="mfx-canvas"
            onPress={() => act(toEnd)}
            style={{
              marginHorizontal: 12,
              borderRadius: 14,
              backgroundColor: th.surface2,
              minHeight: 92,
              justifyContent: 'center',
            }}
          >
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="always"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 14,
                paddingVertical: 12,
              }}
            >
              <MathHit.Provider value={hit}>
                <View testID="mfx-formula" accessible accessibilityLabel={toTex(model.root)}>
                  <Draw n={view.tree} size={26} color={th.text} />
                </View>
              </MathHit.Provider>
            </ScrollView>
          </Pressable>
          <Text
            style={{
              color: th.text3,
              fontSize: 12,
              fontWeight: '600',
              textAlign: 'center',
              paddingHorizontal: 16,
            }}
          >
            {t('fc.fx_aiuto')}
          </Text>

          <ScrollView
            horizontal
            keyboardShouldPersistTaps="always"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}
          >
            <Key testID="mfx-left" label={t('fc.fx_sinistra')} onPress={() => act(moveLeft)}>
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700' }}>◀</Text>
            </Key>
            <Key testID="mfx-right" label={t('fc.fx_destra')} onPress={() => act(moveRight)}>
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700' }}>▶</Text>
            </Key>
            <Key
              testID="mfx-up"
              label={t('fc.fx_su')}
              onPress={() => act((m) => moveVertical(m, 'up'))}
            >
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700' }}>▲</Text>
            </Key>
            <Key
              testID="mfx-down"
              label={t('fc.fx_giu')}
              onPress={() => act((m) => moveVertical(m, 'down'))}
            >
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700' }}>▼</Text>
            </Key>
            <View style={{ width: 1, backgroundColor: th.hairline, marginHorizontal: 4 }} />
            <Key testID="mfx-frac" label={t('fc.fx_frazione')} onPress={() => act(fraction)}>
              <MathView tex="\frac{a}{b}" size={13} color={th.text} />
            </Key>
            <Key
              testID="mfx-sup"
              label={t('fc.fx_apice')}
              onPress={() => act((m) => script(m, 'sup'))}
            >
              <MathView tex="x^{2}" size={16} color={th.text} />
            </Key>
            <Key
              testID="mfx-sub"
              label={t('fc.fx_pedice')}
              onPress={() => act((m) => script(m, 'sub'))}
            >
              <MathView tex="x_{n}" size={16} color={th.text} />
            </Key>
            <Key testID="mfx-sqrt" label={t('fc.fx_radice')} onPress={() => act((m) => sqrt(m))}>
              <MathView tex="\sqrt{x}" size={14} color={th.text} />
            </Key>
            <Key
              testID="mfx-nroot"
              label={t('fc.fx_radice_n')}
              onPress={() => act((m) => sqrt(m, true))}
            >
              <MathView tex="\sqrt[n]{x}" size={13} color={th.text} />
            </Key>
            <Key
              testID="mfx-brackets"
              label={t('fc.fx_tonde')}
              onPress={() => act((m) => brackets(m))}
            >
              <MathView tex="(\;)" size={17} color={th.text} />
            </Key>
          </ScrollView>

          <ScrollView
            horizontal
            keyboardShouldPersistTaps="always"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 12, alignItems: 'center' }}
          >
            {GROUPS.map((g, gi) => (
              <View key={g.id} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                {gi ? (
                  <View style={{ width: 1, height: 26, backgroundColor: th.hairline }} />
                ) : null}
                {g.names.map(sym)}
              </View>
            ))}
          </ScrollView>

          {/* la casella nascosta che prende le battute della tastiera: tutto quello che si scrive va nella formula */}
          <TextInput
            ref={input}
            testID="mfx-input"
            value=""
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            returnKeyType="done"
            blurOnSubmit={false}
            onChangeText={(v) => {
              if (v) setModel((m) => typeText(m, v));
            }}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Backspace') setModel((m) => backspace(m));
            }}
            onSubmitEditing={finish}
            style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
