import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';

import { knowledgeHeadline, type Knowledge } from './knowledge';
import { KnowledgeScore } from './KnowledgeView';
import { LEVEL_COLORS, LEVELS, type Level } from './levels';

/* The two popups of the knowledge view (kvLivelli and kvSpiega in fc_decks.php): a tap on the bar says how many cards
   each level has, a tap on the score explains it. */

export type KnowledgePopup = { id: string; kind: 'levels' | 'score' };

const ORDER: Level[] = [...LEVELS.filter((l) => l !== 'nuova'), 'nuova'];
const NUM = { fontVariant: ['tabular-nums' as const] };

export function KnowledgeSheet(p: {
  kind: KnowledgePopup['kind'];
  name: string;
  k: Knowledge;
  onClose: () => void;
}) {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  const { k } = p;
  return (
    <Sheet visible title={p.name} th={ht} onClose={p.onClose} testID="fc-kv-sheet">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 22 }}>
        <Text
          testID="fc-kv-sheet-cards"
          style={{ color: th.text2, fontSize: 15, fontWeight: '700', marginBottom: 8, ...NUM }}
        >
          {t(k.cards === 1 ? 'fc.kv_carte_1' : 'fc.kv_carte', { n: k.cards })}
        </Text>
        {p.kind === 'levels' ? <LevelRows k={k} /> : <ScoreExplained k={k} />}
      </ScrollView>
    </Sheet>
  );
}

function LevelRows({ k }: { k: Knowledge }) {
  const th = useTheme();
  const { t } = useTranslation();
  const max = Math.max(1, ...ORDER.map((l) => k.levels[l] ?? 0));
  return (
    <View>
      {ORDER.map((l) => {
        const n = k.levels[l] ?? 0;
        const ink = n ? th.text : th.text3;
        return (
          <View
            key={l}
            testID={`fc-kv-level-${l}`}
            accessible
            accessibilityLabel={`${t(`fcv.liv_${l}`)}: ${n}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: LEVEL_COLORS[l],
                opacity: n ? 1 : 0.4,
              }}
            />
            <Text numberOfLines={1} style={{ width: 112, color: ink, fontSize: 15 }}>
              {t(`fcv.liv_${l}`)}
            </Text>
            <View
              style={{
                flex: 1,
                height: 6,
                borderRadius: 3,
                overflow: 'hidden',
                backgroundColor: th.surface2,
              }}
            >
              {n ? (
                <View
                  style={{
                    width: `${(n / max) * 100}%`,
                    minWidth: 4,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: LEVEL_COLORS[l],
                  }}
                />
              ) : null}
            </View>
            <Text
              style={{
                minWidth: 28,
                textAlign: 'right',
                color: ink,
                fontSize: 15,
                fontWeight: '700',
                ...NUM,
              }}
            >
              {n}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function ScoreExplained({ k }: { k: Knowledge }) {
  const th = useTheme();
  const { t } = useTranslation();
  const played = k.score !== null && k.worth !== null;
  const lost = played ? Math.max(0, k.worth! - k.score!) : 0;
  const row = (id: string, label: string, value: string, color?: string, strong?: boolean) => (
    <View
      testID={`fc-kv-${id}`}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 12,
        paddingVertical: 10,
        borderTopWidth: 0.5,
        borderTopColor: th.hairline2,
      }}
    >
      <Text
        style={{
          flex: 1,
          color: strong ? th.text : th.text2,
          fontSize: 15,
          fontWeight: strong ? '700' : '400',
        }}
      >
        {label}
      </Text>
      <Text style={{ color: color ?? th.text, fontSize: 15, fontWeight: '700', ...NUM }}>
        {value}
      </Text>
    </View>
  );
  const stats: [string, string, string][] = [
    ...(played
      ? [
          ['late', t('fc.kv_n_di', { n: k.late, tot: k.cards }), t('fc.kv_st_ripassa')] as [
            string,
            string,
            string,
          ],
        ]
      : []),
    ...(k.days !== null
      ? [
          [
            'days',
            t(k.days === 0 ? 'fc.kv_gg_0' : k.days === 1 ? 'fc.kv_gg_1' : 'fc.kv_gg', {
              n: k.days,
            }),
            t('fc.kv_st_quando'),
          ] as [string, string, string],
        ]
      : []),
    ['games', String(k.games), t(k.games === 1 ? 'fc.kv_st_partite_1' : 'fc.kv_st_partite')],
    ...(k.lastScore !== null
      ? [['last', `${k.lastScore}%`, t('fc.kv_st_ultima')] as [string, string, string]]
      : []),
  ];
  const note = { color: th.text2, fontSize: 13, lineHeight: 19, marginBottom: 8 };
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 }}>
        <KnowledgeScore k={k} testID="fc-kv-sheet-score" size={60} label={false} />
        <Text
          testID="fc-kv-headline"
          style={{ flex: 1, color: th.text, fontSize: 17, lineHeight: 22, fontWeight: '700' }}
        >
          {t(`fc.kv_t_${knowledgeHeadline(k)}`)}
        </Text>
      </View>
      {played ? (
        <>
          {row('worth', t('fc.kv_vale'), String(k.worth))}
          {row('lost', t('fc.kv_persi'), lost ? `−${lost}` : '0', lost ? th.red : undefined)}
          {row('total', t('fc.kv_totale'), String(k.score), undefined, true)}
        </>
      ) : null}
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 }}
      >
        {stats.map(([id, value, label]) => (
          <View
            key={id}
            testID={`fc-kv-stat-${id}`}
            style={{
              flexGrow: 1,
              flexBasis: '45%',
              backgroundColor: th.surface2,
              borderRadius: 14,
              paddingVertical: 11,
              paddingHorizontal: 13,
            }}
          >
            <Text style={{ color: th.text, fontSize: 18, fontWeight: '800', ...NUM }}>{value}</Text>
            <Text style={{ color: th.text2, fontSize: 12.5 }}>{label}</Text>
          </View>
        ))}
      </View>
      {k.pale ? <Text style={note}>{t('fc.kv_spiega_pallido')}</Text> : null}
      <Text style={note}>{t('fc.kv_spiega')}</Text>
    </View>
  );
}
