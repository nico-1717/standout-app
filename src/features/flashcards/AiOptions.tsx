/**
 * The settings of «Generate with AI» for study cards (fc_ai_panel.php, popup «Settings»): how hard the AI thinks,
 * what the cards contain, where it takes information from (by source), and how to write the cards. Everything
 * starts on «Automatic» and «Balanced»: as long as nothing is chosen the cards come out as the AI decides. The same
 * style and effort are used by «Improve with AI», so an improved card is written the same way.
 */
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';

import { PanelChip } from './InsertSection';
import { Switch } from '@/ui/Switch';
import { WritingScroll } from '@/ui/keyboard';

export const STYLE_FIELDS = {
  registro: ['auto', 'tecnico', 'discorsivo', 'misto'],
  profondita: ['auto', 'punto', 'spiegato', 'esaustivo'],
  lunghezza: ['auto', 'breve', 'media', 'lunga'],
  struttura: ['auto', 'elenco', 'definizione', 'schema', 'codice'],
  domanda: ['auto', 'diretta', 'applicativa', 'cloze'],
  livello: ['auto', 'base', 'universita', 'esperto'],
  dominio: ['auto', 'matematica', 'informatica', 'lingua', 'giuridico', 'medico'],
  esempio: ['auto', 'concreto', 'esercizio', 'controesempio', 'analogia'],
} as const;
export type StyleField = keyof typeof STYLE_FIELDS;
export const EFFORTS = ['basso', 'medio', 'alto', 'massimo'] as const;
export type Effort = (typeof EFFORTS)[number];
export type AiSource = 'file' | 'list' | 'topic';

export type AiOptions = {
  esempi: boolean;
  esempiFigli: boolean;
  gerarchia: boolean;
  integra: boolean;
  corregge: boolean;
  testuale: boolean;
  soloElenco: boolean;
  impegno: Effort;
  stile: Record<StyleField, string>;
  etichette: string;
  modelloQ: string;
  modelloA: string;
};

export const DEFAULT_AI_OPTIONS: AiOptions = {
  esempi: false,
  esempiFigli: false,
  gerarchia: false,
  integra: false,
  corregge: false,
  testuale: false,
  soloElenco: false,
  impegno: 'medio',
  stile: Object.fromEntries(Object.keys(STYLE_FIELDS).map((k) => [k, 'auto'])) as Record<
    StyleField,
    string
  >,
  etichette: '',
  modelloQ: '',
  modelloA: '',
};

/** The style as the server reads it (fc_ai_stile_leggi). */
export function styleWire(o: AiOptions): Record<string, unknown> {
  return {
    ...o.stile,
    etichette: o.etichette
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean),
    modello_q: o.modelloQ.trim(),
    modello_a: o.modelloA.trim(),
  };
}

/** What `opzioni` the website's panel sends (opzioni() in fc_ai_panel.js), plus the instructions. */
export function optionsWire(o: AiOptions, directions: string): Record<string, unknown> {
  return {
    esempi: o.esempi,
    esempi_figli: o.esempi && o.gerarchia && o.esempiFigli,
    gerarchia: o.gerarchia,
    integra: o.integra,
    corregge: o.corregge,
    testuale: o.testuale,
    solo_elenco: o.soloElenco,
    indicazioni: directions.trim(),
    stile: styleWire(o),
    impegno: o.impegno,
    lingua: 'italiano',
  };
}

/** «Tone: Technical · Short» — the choices that are not on Automatic, for the button that opens the sheet. */
export function useOptionsSummary(o: AiOptions): string {
  const { t } = useTranslation();
  return useMemo(() => {
    const parts = [t(`fc.ibfai_impegno_${o.impegno}`)];
    for (const k of Object.keys(STYLE_FIELDS) as StyleField[])
      if (o.stile[k] !== 'auto') parts.push(t(`fc.ibfai_stile_${k}_${o.stile[k]}`));
    if (o.esempi) parts.push(t('fc.ibfai_opz_esempi_tit'));
    if (o.gerarchia) parts.push(t('fc.ibfai_opz_gerarchia_tit'));
    return parts.join(' · ');
  }, [o, t]);
}

export function AiOptionsSheet(p: {
  visible: boolean;
  value: AiOptions;
  source: AiSource;
  onChange: (o: AiOptions) => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const [model, setModel] = useState(!!(p.value.modelloQ || p.value.modelloA));
  const o = p.value;
  const set = (patch: Partial<AiOptions>) => p.onChange({ ...o, ...patch });
  const sep = (text: string) => (
    <Text
      style={{
        color: th.text3,
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 0.9,
        textTransform: 'uppercase',
        marginTop: 18,
        marginBottom: 6,
      }}
    >
      {text}
    </Text>
  );
  const toggle = (
    id: string,
    title: string,
    desc: string,
    on: boolean,
    change: (v: boolean) => void,
    disabled = false,
  ) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        borderBottomWidth: 0.5,
        borderBottomColor: th.hairline,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: th.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: th.text2, fontSize: 12.5, marginTop: 2 }}>{desc}</Text>
      </View>
      <Switch
        testID={id}
        value={on}
        disabled={disabled}
        onValueChange={change}
        accessibilityLabel={title}
      />
    </View>
  );
  const input = {
    backgroundColor: th.surface2,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: th.text,
    fontSize: 15,
    textAlignVertical: 'top' as const,
  };
  return (
    <Sheet
      visible={p.visible}
      title={t('fc.ibfai_impostazioni')}
      th={ht}
      onClose={p.onClose}
      testID="fci-ai-settings"
    >
      <WritingScroll
        style={{ maxHeight: 640 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={{ color: th.text2, fontSize: 13 }}>
          {t('fc.ibfai_modale_impostazioni_sub')}
        </Text>
        {sep(t('fc.ibfai_impegno_sep'))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {EFFORTS.map((e) => (
            <PanelChip
              key={e}
              testID={`fci-ai-effort-${e}`}
              label={t(`fc.ibfai_impegno_${e}`)}
              on={o.impegno === e}
              onPress={() => set({ impegno: e })}
            />
          ))}
        </View>
        <Text style={{ color: th.text2, fontSize: 12.5, lineHeight: 18, marginTop: 8 }}>
          {t(`fc.ibfai_impegno_${o.impegno}_desc`)}
        </Text>

        {sep(t('fc.ibfai_sezione_contenuto'))}
        {toggle(
          'fci-ai-opt-examples',
          t('fc.ibfai_opz_esempi_tit'),
          t('fc.ibfai_opz_esempi_desc'),
          o.esempi,
          (v) => set({ esempi: v }),
        )}
        {toggle(
          'fci-ai-opt-examples-kids',
          t('fc.ibfai_opz_esempi_figli_tit'),
          t('fc.ibfai_opz_esempi_figli_desc'),
          o.esempiFigli,
          (v) => set({ esempiFigli: v }),
          !(o.esempi && o.gerarchia),
        )}
        {toggle(
          'fci-ai-opt-hierarchy',
          t('fc.ibfai_opz_gerarchia_tit'),
          t('fc.ibfai_opz_gerarchia_desc'),
          o.gerarchia,
          (v) => set({ gerarchia: v }),
        )}

        {p.source === 'file' ? (
          <View>
            {sep(t('fc.ibfai_sezione_fonti'))}
            {toggle(
              'fci-ai-opt-integrate',
              t('fc.ibfai_opz_integra_tit'),
              t('fc.ibfai_opz_integra_desc'),
              o.integra,
              (v) => set({ integra: v }),
            )}
            {toggle(
              'fci-ai-opt-correct',
              t('fc.ibfai_opz_corregge_tit'),
              t('fc.ibfai_opz_corregge_desc'),
              o.corregge,
              (v) => set({ corregge: v }),
            )}
            {toggle(
              'fci-ai-opt-literal',
              t('fc.ibfai_opz_testuale_tit'),
              t('fc.ibfai_opz_testuale_desc'),
              o.testuale,
              (v) => set({ testuale: v }),
            )}
          </View>
        ) : p.source === 'list' ? (
          <View>
            {sep(t('fc.ibfai_sezione_fonti'))}
            {toggle(
              'fci-ai-opt-only-list',
              t('fc.ibfai_opz_solo_elenco_tit'),
              t('fc.ibfai_opz_solo_elenco_desc'),
              o.soloElenco,
              (v) => set({ soloElenco: v }),
            )}
          </View>
        ) : null}

        {sep(t('fc.ibfai_stile_sep'))}
        <Text style={{ color: th.text2, fontSize: 12.5, lineHeight: 18 }}>
          {t('fc.ibfai_stile_sub')}
        </Text>
        {(Object.keys(STYLE_FIELDS) as StyleField[]).map((k) => (
          <View key={k} style={{ marginTop: 12, gap: 6 }}>
            <Text style={{ color: th.text2, fontSize: 13, fontWeight: '600' }}>
              {t(`fc.ibfai_stile_${k}`)}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {STYLE_FIELDS[k].map((v) => (
                <PanelChip
                  key={v}
                  testID={`fci-ai-style-${k}-${v}`}
                  label={v === 'auto' ? t('fc.ibfai_stile_auto') : t(`fc.ibfai_stile_${k}_${v}`)}
                  on={o.stile[k] === v}
                  onPress={() => set({ stile: { ...o.stile, [k]: v } })}
                />
              ))}
            </View>
          </View>
        ))}
        {o.stile.struttura === 'schema' ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            <Text style={{ color: th.text2, fontSize: 13, fontWeight: '600' }}>
              {t('fc.ibfai_stile_etichette_lbl')}
            </Text>
            <TextInput
              testID="fci-ai-style-labels"
              value={o.etichette}
              onChangeText={(v) => set({ etichette: v })}
              placeholder={t('fc.ibfai_stile_etichette_ph')}
              placeholderTextColor={th.text3}
              multiline
              style={[input, { minHeight: 84 }]}
            />
          </View>
        ) : null}
        <Pressable
          testID="fci-ai-model-toggle"
          accessibilityRole="button"
          accessibilityState={{ expanded: model }}
          onPress={() => setModel(!model)}
          style={{ marginTop: 16, paddingVertical: 6 }}
        >
          <Text style={{ color: th.blue, fontSize: 14, fontWeight: '700' }}>
            {model ? '▾ ' : '▸ '}
            {t('fc.ibfai_stile_modello_sum')}
          </Text>
        </Pressable>
        {model ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: th.text2, fontSize: 12.5, lineHeight: 18 }}>
              {t('fc.ibfai_stile_modello_desc')}
            </Text>
            <TextInput
              testID="fci-ai-model-q"
              value={o.modelloQ}
              onChangeText={(v) => set({ modelloQ: v })}
              placeholder={t('fc.ibfai_stile_modello_q_ph')}
              placeholderTextColor={th.text3}
              multiline
              style={[input, { minHeight: 44 }]}
            />
            <TextInput
              testID="fci-ai-model-a"
              value={o.modelloA}
              onChangeText={(v) => set({ modelloA: v })}
              placeholder={t('fc.ibfai_stile_modello_a_ph')}
              placeholderTextColor={th.text3}
              multiline
              style={[input, { minHeight: 110 }]}
            />
          </View>
        ) : null}
        <Pressable
          testID="fci-ai-style-reset"
          accessibilityRole="button"
          onPress={() =>
            set({
              stile: DEFAULT_AI_OPTIONS.stile,
              etichette: '',
              modelloQ: '',
              modelloA: '',
              impegno: 'medio',
            })
          }
          style={{ marginTop: 14, alignSelf: 'flex-start', paddingVertical: 8 }}
        >
          <Text style={{ color: th.text2, fontSize: 14, fontWeight: '700' }}>
            {t('fc.ibfai_stile_ripristina')}
          </Text>
        </Pressable>
      </WritingScroll>
    </Sheet>
  );
}
