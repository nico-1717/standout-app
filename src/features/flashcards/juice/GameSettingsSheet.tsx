import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { READ_VOLUMES } from '@/core/settings/localPrefs';
import { setReadingVolume, speak } from '@/core/speech/speak';
import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';

import { CHECKPOINT_STEPS } from '../gameJuice';
import type { GameKit } from '../gameKit';
import { resolveVoiceLang } from '../voice/dicts';
import { Switch } from '@/ui/Switch';

type Hints = GameKit['hints'];
type HintMode = Hints['meaning'];
const HINT_MODES: readonly HintMode[] = ['aperto', 'tocco', 'dopo'];

/**
 * Le impostazioni della partita: nelle lingue, come si vedono il significato e gli esempi prima della risposta
 * (sul profilo, come sul sito); poi ogni quante carte la pausa con i risultati (0 = nessuna pausa), i suoni e la
 * lettura, che stanno solo su questo telefono.
 */
export function GameSettingsSheet({
  visible,
  vocab,
  hints,
  onHints,
  onClose,
}: {
  visible: boolean;
  vocab: boolean;
  /** meaning and examples before the answer (languages only) */
  hints?: Hints;
  onHints?: (h: Hints) => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const { localPrefs, updateLocalPrefs } = useApp();
  const ht = habitsTheme(th.scheme, th.brand, th.style);
  const every = localPrefs.fcCheckpoint;
  /** a row of three choices, the chosen one in the user's colour (like «Read aloud» below) */
  const segment = <V extends string>(
    tag: string,
    value: V,
    options: readonly (readonly [V, string])[],
    pick: (v: V) => void,
  ) => (
    <View
      style={{ flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: ht.surface2 }}
    >
      {options.map(([v, label]) => {
        const on = value === v;
        return (
          <Pressable
            key={v}
            testID={`${tag}-${v}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => pick(v)}
            style={{
              flex: 1,
              paddingVertical: 9,
              alignItems: 'center',
              borderRadius: 10,
              backgroundColor: on ? th.brand : 'transparent',
            }}
          >
            <Text style={{ color: on ? '#fff' : ht.text, fontWeight: '700', fontSize: 14 }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  const hintRow = (key: keyof Hints, tag: string, label: string) =>
    hints ? (
      <View key={key} style={{ gap: 10 }}>
        <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>{label}</Text>
        {segment(
          tag,
          hints[key],
          HINT_MODES.map((m) => [m, t(`fcv.gs_${m}`)] as const),
          (m) => onHints?.({ ...hints, [key]: m }),
        )}
        <Text testID={`${tag}-hint`} style={{ color: ht.text2, fontSize: 13 }}>
          {t(`fcv.gs_${hints[key]}_sub`)}
        </Text>
      </View>
    ) : null;
  return (
    <Sheet
      visible={visible}
      th={ht}
      testID="fcg-settings"
      title={t('fcv.gs_titolo')}
      onClose={onClose}
    >
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {vocab && hints ? (
          <>
            <Text style={{ color: ht.text2, fontSize: 13, marginBottom: -6 }}>
              {t('fcv.gs_sub')}
            </Text>
            {hintRow('meaning', 'fcg-hint-mode-meaning', t('fcv.indizio_significato'))}
            {hintRow('examples', 'fcg-hint-mode-examples', t('fcv.indizio_esempio'))}
          </>
        ) : null}
        <View style={{ gap: 10 }}>
          <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
            {t('fcv.gs_checkpoint')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CHECKPOINT_STEPS.map((n) => {
              const on = every === n;
              return (
                <Pressable
                  key={n}
                  testID={`fcg-ck-step-${n}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => updateLocalPrefs({ fcCheckpoint: n })}
                  style={{
                    minWidth: 52,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    alignItems: 'center',
                    borderRadius: 12,
                    backgroundColor: on ? th.brand : ht.surface2,
                  }}
                >
                  <Text style={{ color: on ? '#fff' : ht.text, fontWeight: '700' }}>
                    {n === 0 ? t('fcv.gs_ck_no') : n}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text testID="fcg-ck-hint" style={{ color: ht.text2, fontSize: 13 }}>
            {every === 0
              ? t('fcv.gs_ck_spento')
              : t(vocab ? 'fcv.gs_ck_ogni' : 'fcv.gs_ck_ogni_carte', { n: every })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
              {t('fcv.gs_suoni')}
            </Text>
            <Text style={{ color: ht.text2, fontSize: 13 }}>{t('fcv.gs_suoni_sub')}</Text>
          </View>
          <Switch
            testID="fcg-sounds"
            value={localPrefs.fcSounds}
            onValueChange={(v) => updateLocalPrefs({ fcSounds: v })}
            accessibilityLabel={t('fcv.gs_suoni')}
          />
        </View>
        {/* type the answer instead of tapping to see it (the website's .fcg-scrivi) */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
              {t('fcv.scr_titolo')}
            </Text>
            <Text style={{ color: ht.text2, fontSize: 13 }}>{t('fcv.scr_sub')}</Text>
          </View>
          <Switch
            testID="fcg-typing"
            value={localPrefs.fcTyping}
            onValueChange={(v) => updateLocalPrefs({ fcTyping: v })}
            accessibilityLabel={t('fcv.scr_titolo')}
          />
        </View>
        {/* a replay: the cards already right in the previous game can be hidden (otherwise they are dimmed) */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
              {t('fcv.gs_nascondi_giuste')}
            </Text>
            <Text style={{ color: ht.text2, fontSize: 13 }}>{t('fcv.gs_nascondi_giuste_sub')}</Text>
          </View>
          <Switch
            testID="fcg-hide-carried"
            value={localPrefs.fcHideCarried}
            onValueChange={(v) => updateLocalPrefs({ fcHideCarried: v })}
            accessibilityLabel={t('fcv.gs_nascondi_giuste')}
          />
        </View>
        {/* la lettura ad alta voce (le impostazioni di lettura del sito): mai, al tocco o da sola */}
        <View style={{ gap: 10 }}>
          <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
            {t('fc.gm_impostazioni')}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              padding: 3,
              borderRadius: 12,
              backgroundColor: ht.surface2,
            }}
          >
            {(
              [
                ['no', t('comune.no')],
                ['click', t('fc.gm_solo_click')],
                ['auto', t('fc.gm_automatica')],
              ] as const
            ).map(([v, label]) => {
              const on = localPrefs.fcReadMode === v;
              return (
                <Pressable
                  key={v}
                  testID={`fcg-read-mode-${v}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => updateLocalPrefs({ fcReadMode: v })}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    alignItems: 'center',
                    borderRadius: 10,
                    backgroundColor: on ? th.brand : 'transparent',
                  }}
                >
                  <Text style={{ color: on ? '#fff' : ht.text, fontWeight: '700', fontSize: 14 }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text testID="fcg-read-mode-hint" style={{ color: ht.text2, fontSize: 13 }}>
            {t(`fc.gm_lettura_${localPrefs.fcReadMode}_spiega`)}
          </Text>
        </View>
        <View style={{ gap: 10 }}>
          <Text style={{ color: ht.text, fontWeight: '700', fontSize: 16 }}>
            {t('fc.gm_volume')}
          </Text>
          {segment(
            'fcg-read-volume',
            String(localPrefs.fcReadVolume),
            READ_VOLUMES.map((v) => [String(v), `${Math.round(v * 100)}%`] as const),
            (v) => {
              updateLocalPrefs({ fcReadVolume: Number(v) });
              // hear it at once (in the language of the app)
              setReadingVolume(Number(v));
              void speak(
                t('fc.gm_volume'),
                resolveVoiceLang(localPrefs.fcVoiceLang, i18n.language),
                {
                  once: true,
                },
              );
            },
          )}
          <Text style={{ color: ht.text2, fontSize: 13 }}>{t('fc.gm_volume_spiega')}</Text>
        </View>
      </ScrollView>
    </Sheet>
  );
}
