/**
 * «Improve with AI» on one row of Big Insert (fc_ai_panel.js apriMigliora): one sheet, three faces by what the card
 * already has. Empty: write what it should be about. Question only: the AI writes the answer. With an answer: what to
 * change (quick pills or your own words). It can also write an example, which waits on the row until the save. The
 * style and effort of the AI settings are used, so the card is written like the generated ones.
 */
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';

import { styleWire, type AiOptions } from './AiOptions';
import { PanelChip } from './InsertSection';
import { aiError } from './StudyAiPanel';
import { Switch } from '@/ui/Switch';

const QUICK = [
  ['precisa', 'fc.ibfai_chip_precisa', 'fc.ibfai_nota_precisa'],
  ['semplice', 'fc.ibfai_chip_semplice', 'fc.ibfai_nota_semplice'],
  ['breve', 'fc.ibfai_chip_breve', 'fc.ibfai_nota_breve'],
  ['dettagliata', 'fc.ibfai_chip_dettagliata', 'fc.ibfai_nota_dettagliata'],
] as const;

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function ImproveSheet(p: {
  /** the row being improved (null: closed) */
  card: { q: string; a: string; excerpt: string } | null;
  options: AiOptions;
  onDone: (r: { q: string; a: string; e?: string }) => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { account } = useApp();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const [nota, setNota] = useState('');
  const [quick, setQuick] = useState<string | null>(null);
  const [example, setExample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // a new card opens a new sheet (the screen gives it a new key): nothing to reset here
  const open = !!p.card;
  const q = p.card?.q.trim() ?? '';
  const a = p.card?.a.trim() ?? '';
  const stage = a ? 'modifica' : q ? 'genera' : 'vuota';

  const go = async () => {
    if (!p.card || busy || !account) return;
    if (!q && !a && !nota.trim()) {
      setError(t('fc.ibfai_serve_indicazione'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await account.fcAi('migliora', {
        domanda: q,
        risposta: a,
        nota: nota.trim(),
        estratto: p.card.excerpt,
        opzioni: { esempi: example, stile: styleWire(p.options), impegno: p.options.impegno },
        lingua: 'italiano',
      });
      const c = (r.carta ?? {}) as Record<string, unknown>;
      p.onDone({
        q: typeof c.q === 'string' ? c.q : q,
        a: typeof c.a === 'string' ? c.a : a,
        ...(typeof c.e === 'string' && c.e.trim() ? { e: c.e } : {}),
      });
    } catch (e) {
      setError(aiError(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={open}
      title={t(`fc.ibfai_migliora_titolo_${stage}`)}
      th={ht}
      onClose={p.onClose}
      testID="fci-improve"
    >
      <View style={{ paddingHorizontal: 16, paddingBottom: 24, gap: 10 }}>
        <Text style={{ color: th.text2, fontSize: 13 }}>{t(`fc.ibfai_migliora_sub_${stage}`)}</Text>
        {q || a ? (
          <Text
            testID="fci-improve-preview"
            style={{
              color: th.text2,
              fontSize: 13,
              lineHeight: 19,
              backgroundColor: th.surface2,
              borderRadius: 12,
              padding: 12,
            }}
          >
            {q ? `${t('fc.ibfai_prefisso_domanda')}${cut(q, 140)}` : ''}
            {a ? `${q ? '\n' : ''}${t('fc.ibfai_prefisso_risposta')}${cut(a, 140)}` : ''}
          </Text>
        ) : null}
        {stage === 'modifica' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {QUICK.map(([k, label, text]) => (
              <PanelChip
                key={k}
                testID={`fci-improve-quick-${k}`}
                label={t(label)}
                on={quick === k}
                onPress={() => {
                  setQuick(k);
                  setNota(t(text));
                }}
              />
            ))}
          </View>
        ) : null}
        <Text style={{ color: th.text2, fontSize: 13, fontWeight: '600', marginTop: 4 }}>
          {t('fc.ibfai_migliora_indicazioni_lbl')}
        </Text>
        <TextInput
          testID="fci-improve-note"
          value={nota}
          onChangeText={setNota}
          placeholder={t(
            stage === 'vuota'
              ? 'fc.ibfai_migliora_nota_ph_vuota'
              : stage === 'genera'
                ? 'fc.ibfai_migliora_nota_ph_genera'
                : 'fc.ibfai_migliora_nota_ph_default',
          )}
          placeholderTextColor={th.text3}
          multiline
          style={{
            backgroundColor: th.surface2,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 10,
            minHeight: 80,
            color: th.text,
            fontSize: 15,
            textAlignVertical: 'top',
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, color: th.text, fontSize: 15, fontWeight: '600' }}>
            {t('fc.ibfai_migliora_esempio')}
          </Text>
          <Switch
            testID="fci-improve-example"
            value={example}
            onValueChange={setExample}
            accessibilityLabel={t('fc.ibfai_migliora_esempio')}
          />
        </View>
        {error ? (
          <Text testID="fci-improve-error" style={{ color: th.orange, fontSize: 13 }}>
            {error}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Pressable
            testID="fci-improve-cancel"
            accessibilityRole="button"
            onPress={p.onClose}
            style={{
              flex: 1,
              height: 46,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: th.surface2,
            }}
          >
            <Text style={{ color: th.text, fontSize: 15, fontWeight: '700' }}>
              {t('fc.ibfai_annulla')}
            </Text>
          </Pressable>
          <Pressable
            testID="fci-improve-go"
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={() => void go()}
            style={{
              flex: 1,
              height: 46,
              borderRadius: 14,
              flexDirection: 'row',
              gap: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: th.blue,
              opacity: busy ? 0.7 : 1,
            }}
          >
            {busy ? <ActivityIndicator color="#fff" /> : null}
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
              {busy
                ? t('fc.ibfai_un_momento')
                : stage === 'modifica'
                  ? t('fc.ibfai_migliora_bottone')
                  : t('fc.ibfai_genera_bottone')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}
