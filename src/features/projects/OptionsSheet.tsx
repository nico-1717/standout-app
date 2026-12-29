import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Switch } from '@/ui/Switch';
import { WritingScroll } from '@/ui/keyboard';

import { LowSheet } from './LowSheet';
import type { ProjectOptions } from './options';
import { usePj } from './PjLook';

const SWITCHES = [
  ['completati', 'opz_completati', 'opz_completati_sub'],
  ['mostra_tag', 'opz_tag', 'opz_tag_sub'],
  ['ricorda_rami', 'opz_rami', 'opz_rami_sub'],
  ['solo_attivi', 'opz_attivi', 'opz_attivi_sub'],
] as const;
const ORDERS: ProjectOptions['ordine'][] = ['manuale', 'alfabetico', 'recenti', 'scadenza'];

/** The settings of the page (.pf-opz): what is seen and in which order. */
export function OptionsSheet({
  opts,
  onChange,
  onClose,
}: {
  opts: ProjectOptions;
  onChange: (patch: Partial<ProjectOptions>) => void;
  onClose: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  return (
    <LowSheet testID="proj-options-modal" label={t('progetti.impostazioni')} onClose={onClose}>
      <WritingScroll
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        style={{ flexGrow: 0 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 54,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: c.t, fontSize: 26, fontWeight: '800', letterSpacing: -1.17 }}
          >
            {t('progetti.impostazioni')}
          </Text>
          <Pressable
            testID="proj-options-close"
            accessibilityRole="button"
            onPress={onClose}
            style={{ minHeight: 46, justifyContent: 'center' }}
          >
            <Text style={{ color: c.link, fontSize: 16.5, fontWeight: '700' }}>
              {t('prima.fine')}
            </Text>
          </Pressable>
        </View>
        {SWITCHES.map(([key, label, sub], i) => (
          <Pressable
            key={key}
            testID={`opt-${key}`}
            accessibilityRole="switch"
            accessibilityState={{ checked: opts[key] }}
            onPress={() => onChange({ [key]: !opts[key] })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              minHeight: 59,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: c.line,
            }}
          >
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <Text style={{ color: c.t, fontSize: 16.5, fontWeight: '500' }}>
                {t(`progetti.${label}`)}
              </Text>
              <Text style={{ color: c.t3, fontSize: 13, lineHeight: 17.5 }}>
                {t(`progetti.${sub}`)}
              </Text>
            </View>
            <Switch
              testID={`opt-${key}-switch`}
              value={opts[key]}
              onValueChange={(v) => onChange({ [key]: v })}
              trackColor={{ true: c.green }}
            />
          </Pressable>
        ))}
        <Text
          style={{
            marginTop: 14,
            marginBottom: 8,
            color: c.t3,
            fontSize: 13.5,
            fontWeight: '600',
          }}
        >
          {t('progetti.opz_ordine')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ORDERS.map((o) => {
            const on = opts.ordine === o;
            return (
              <Pressable
                key={o}
                testID={`opt-order-${o}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  haptic.tap();
                  onChange({ ordine: o });
                }}
                style={{
                  flexBasis: '46%',
                  flexGrow: 1,
                  minHeight: 42,
                  borderRadius: 21,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? (c.dark ? '#fff' : '#1C1C1E') : 'rgba(120,120,128,.16)',
                }}
              >
                <Text
                  style={{
                    color: on ? (c.dark ? '#000' : '#fff') : c.t,
                    fontSize: 15,
                    fontWeight: on ? '700' : '600',
                  }}
                >
                  {t(`progetti.opz_${o}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </WritingScroll>
    </LowSheet>
  );
}
