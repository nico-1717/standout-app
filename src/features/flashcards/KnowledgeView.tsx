import type { ReactNode } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { HoIcon, hoTheme } from '@/features/home/HomeKit';
import { BAND_COLORS, GROUP_COLORS, type Knowledge, type KnowledgeGroup } from './knowledge';

/* The «knowledge» view of the categories (fc_kv_* in fc_decks.php): the eye in the toolbar, the info line with the
   bar of the four groups under the name, the score square on the right and the row tinted by the score's band. */

const ORDER: KnowledgeGroup[] = ['hard', 'learning', 'known', 'fresh'];

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** The background of a row or a grid card (undefined: never played). */
export function knowledgeTint(k: Knowledge | null): string | undefined {
  if (!k || k.band === 'none') return undefined;
  return rgba(BAND_COLORS[k.band].c, k.pale ? 0.05 : 0.1);
}

export function KnowledgeToggle(p: { on: boolean; onToggle: () => void; testID: string }) {
  const th = useTheme();
  const ho = hoTheme(th);
  const { t } = useTranslation();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: p.on }}
      accessibilityLabel={t('fc.kv_attiva')}
      onPress={p.onToggle}
      style={{
        width: 38,
        height: 38,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: p.on ? ho.blue : ho.surface2,
        borderWidth: 0.5,
        borderColor: p.on ? ho.blue : ho.hair,
      }}
    >
      <HoIcon name="eye" color={p.on ? '#FFFFFF' : ho.text2} size={19} sw={2.2} />
    </Pressable>
  );
}

/** Games · last score · days without playing, then the bar and the four groups. */
export function KnowledgeLine(p: {
  k: Knowledge;
  testID: string;
  compact?: boolean;
  /** a tap on the bar and its groups: the cards per level (without it the tap is the row's) */
  onPress?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { k } = p;
  if (k.cards <= 0) return null;
  const parts =
    k.games > 0 || k.score !== null
      ? [
          t(k.games === 1 ? 'fc.dk_partite_1' : 'fc.dk_partite', { n: k.games }),
          ...(k.lastScore !== null ? [t('fc.kv_ultimo', { n: k.lastScore })] : []),
          ...(k.days !== null
            ? [
                k.days === 0
                  ? t('fc.kv_oggi')
                  : t(k.days === 1 ? 'fc.kv_giorni_1' : 'fc.kv_giorni', { n: k.days }),
              ]
            : []),
        ]
      : [t('fc.dk_mai_giocato')];
  // in the grid there is no room for the count under the score: this line has it
  if (p.compact)
    parts.splice(
      0,
      parts.length,
      t(k.cards === 1 ? 'fc.kv_carte_1' : 'fc.kv_carte', { n: k.cards }),
    );
  const shown = ORDER.filter((g) => k.groups[g] > 0);
  return (
    <View testID={p.testID} style={{ gap: 6, marginTop: 4 }}>
      <Text
        testID={`${p.testID}-line`}
        style={{
          color: th.text2,
          fontSize: 12,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
        }}
      >
        {parts.join(' · ')}
      </Text>
      <Tappable
        testID={`${p.testID}-bar`}
        label={t('fc.kv_livelli_apri')}
        onPress={p.onPress}
        style={{ gap: 6 }}
      >
        <View
          style={{
            flexDirection: 'row',
            gap: 2,
            height: 6,
            borderRadius: 99,
            overflow: 'hidden',
            backgroundColor: th.surface2,
          }}
        >
          {shown.map((g) => (
            <View key={g} style={{ flex: k.groups[g], backgroundColor: GROUP_COLORS[g] }} />
          ))}
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: p.compact ? 8 : 10,
            rowGap: 3,
          }}
        >
          {shown.map((g) => (
            <View key={g} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View
                style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: GROUP_COLORS[g] }}
              />
              <Text
                style={{
                  color: th.text2,
                  fontSize: p.compact ? 10.5 : 11,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {t(`fc.kv_g_${g}`)} {Math.round((k.groups[g] / k.cards) * 100)}%
              </Text>
            </View>
          ))}
        </View>
      </Tappable>
    </View>
  );
}

/** A button when there is something to open, otherwise a plain view: the tap goes to the row. */
function Tappable(p: {
  testID: string;
  label: string;
  onPress?: () => void;
  style?: ViewStyle;
  children: ReactNode;
}) {
  if (!p.onPress) return <View style={p.style}>{p.children}</View>;
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      hitSlop={8}
      onPress={p.onPress}
      style={({ pressed }) => [p.style, { opacity: pressed ? 0.6 : 1 }]}
    >
      {p.children}
    </Pressable>
  );
}

/** The score square ("—" when never played), with how many cards the category has under it (`count`). */
export function KnowledgeScore(p: {
  k: Knowledge;
  testID: string;
  size?: number;
  label?: boolean;
  count?: boolean;
  /** a tap: what the score means */
  onPress?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { k } = p;
  const size = p.size ?? 52;
  const band = BAND_COLORS[k.band];
  const ink = k.band === 'none' ? th.text2 : th.scheme === 'dark' ? band.dark : band.light;
  const square = (
    <View
      testID={p.testID}
      accessible={!p.onPress}
      accessibilityLabel={`${t('fc.kv_punteggio')} ${k.score ?? '—'}`}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.27,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: k.band === 'none' ? th.surface2 : rgba(band.c, k.pale ? 0.12 : 0.22),
      }}
    >
      <Text
        style={{
          color: ink,
          fontSize: size >= 48 ? 20 : 16,
          fontWeight: '800',
          lineHeight: size >= 48 ? 22 : 18,
          fontVariant: ['tabular-nums'],
        }}
      >
        {k.score ?? '—'}
      </Text>
      {p.label !== false ? (
        <Text
          style={{
            color: ink,
            fontSize: 8.5,
            fontWeight: '800',
            letterSpacing: 0.5,
            textTransform: 'uppercase',
            marginTop: 2,
          }}
        >
          {t('fc.kv_punteggio')}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Tappable
        testID={`${p.testID}-open`}
        label={`${t('fc.kv_punteggio')} ${k.score ?? '—'}. ${t('fc.kv_spiega_apri')}`}
        onPress={p.onPress}
      >
        {square}
      </Tappable>
      {p.count ? (
        <Text
          testID={`${p.testID}-count`}
          style={{
            color: th.text2,
            fontSize: 11,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
          }}
        >
          {t(k.cards === 1 ? 'fc.kv_carte_1' : 'fc.kv_carte', { n: k.cards })}
        </Text>
      ) : null}
    </View>
  );
}
