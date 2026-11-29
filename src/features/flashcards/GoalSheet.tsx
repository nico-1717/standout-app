import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';

const CHOICES = [10, 20, 30, 50, 80, 120];

/**
 * L'obiettivo giornaliero (#sheetGoal di fc_home.php): sei scelte rapide, oppure un numero con −5 / +5, e «Salva».
 */
export function GoalSheet({
  visible,
  goal,
  onClose,
  onSave,
}: {
  visible: boolean;
  goal: number;
  onClose: () => void;
  onSave: (n: number) => void;
}) {
  const th = useTheme();
  const ht = habitsTheme(th.scheme, th.brand, th.style);
  const { t } = useTranslation();
  const [value, setValue] = useState(String(goal));
  // ogni volta che si apre riparte dall'obiettivo di adesso (aggiornato durante il render, non in un effetto)
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setValue(String(goal));
  }
  const n = Math.max(1, Math.min(1000, parseInt(value, 10) || 0));
  const step = (d: number) => setValue(String(Math.max(1, Math.min(1000, n + d))));

  return (
    <Sheet
      visible={visible}
      title={t('fchub.obiettivo_titolo')}
      th={ht}
      onClose={onClose}
      testID="hub-goal-sheet"
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            testID="hub-goal-cancel"
            accessibilityRole="button"
            onPress={onClose}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 14,
              borderRadius: 14,
              backgroundColor: th.surface2,
            }}
          >
            <Text style={{ color: th.text, fontWeight: '700', fontSize: 15 }}>
              {t('comune.annulla')}
            </Text>
          </Pressable>
          <Pressable
            testID="hub-goal-save"
            accessibilityRole="button"
            onPress={() => onSave(n)}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 14,
              borderRadius: 14,
              backgroundColor: th.blue,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>
              {t('comune.salva')}
            </Text>
          </Pressable>
        </View>
      }
    >
      <View style={{ padding: 20, gap: 16 }}>
        <Text style={{ color: th.text2, fontSize: 14.5, lineHeight: 20 }}>
          {t('fchub.obiettivo_testo')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CHOICES.map((g) => {
            const on = n === g;
            return (
              <Pressable
                key={g}
                testID={`hub-goal-${g}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setValue(String(g))}
                style={({ pressed }) => ({
                  width: '31%',
                  flexGrow: 1,
                  alignItems: 'center',
                  paddingVertical: 13,
                  borderRadius: 14,
                  backgroundColor: on ? th.blue : th.surface2,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <Text
                  style={{
                    color: on ? '#fff' : th.text,
                    fontSize: 17,
                    fontWeight: '800',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {[-5, 5].map((d, i) => {
            const btn = (
              <Pressable
                key={d}
                testID={`hub-goal-step-${d > 0 ? 'up' : 'down'}`}
                accessibilityRole="button"
                accessibilityLabel={d > 0 ? '+5' : '−5'}
                onPress={() => step(d)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: th.surface2,
                }}
              >
                <Text style={{ color: th.blue, fontSize: 24, fontWeight: '600' }}>
                  {d > 0 ? '+' : '−'}
                </Text>
              </Pressable>
            );
            return i === 0 ? (
              <View
                key="row"
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                {btn}
                <TextInput
                  testID="hub-goal-input"
                  value={value}
                  onChangeText={(v) => setValue(v.replace(/[^0-9]/g, '').slice(0, 4))}
                  keyboardType="number-pad"
                  style={{
                    flex: 1,
                    textAlign: 'center',
                    color: th.text,
                    fontSize: 22,
                    fontWeight: '800',
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: th.surface2,
                  }}
                />
              </View>
            ) : (
              btn
            );
          })}
        </View>
      </View>
    </Sheet>
  );
}
