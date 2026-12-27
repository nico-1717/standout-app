import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';
import { Sheet } from '@/features/habits/Sheet';
import type { HabitsTheme } from '@/features/habits/habitsTheme';

import { pickRows, type PickCard, type PickRow } from './subCardChoice';
import { Marked, markWords } from './searchMark';

const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;

/**
 * «Choose existing cards», from the sub-cards of a card: the cards you have, one or more to tap, and the button that
 * moves them inside this card (the website's popup, fc_pick_subcards.js).
 */
export function PickSubCards(p: {
  prefix: string;
  ht: HabitsTheme;
  cards: readonly PickCard[];
  decks: readonly { uuid: string; name: string }[];
  /** the deck of this card: its cards are the ones shown before searching */
  here: string;
  /** the chosen cards, in the order they were tapped */
  onAdd: (uuids: string[]) => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const names = useMemo(() => new Map(p.decks.map((d) => [d.uuid, d.name])), [p.decks]);
  const rows = useMemo(
    () => pickRows(p.cards, names, p.here, query, new Set(chosen)),
    [p.cards, names, p.here, query, chosen],
  );
  const n = chosen.length;
  const toggle = (uuid: string) =>
    setChosen((c) => (c.includes(uuid) ? c.filter((x) => x !== uuid) : [...c, uuid]));

  return (
    <Sheet
      visible
      title={t('fc.mfc_scegli_titolo')}
      th={p.ht}
      onClose={p.onClose}
      testID={`${p.prefix}-pick`}
      footer={
        <Pressable
          testID={`${p.prefix}-pick-ok`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !n }}
          disabled={!n}
          onPress={() => p.onAdd(chosen)}
          style={({ pressed }) => ({
            flex: 1,
            padding: 14,
            borderRadius: 14,
            alignItems: 'center',
            backgroundColor: n ? th.blue : th.surface2,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text style={{ color: n ? '#fff' : th.text3, fontSize: 15.5, fontWeight: '800' }}>
            {t(
              n === 0
                ? 'fc.mfc_scegli_ok_0'
                : n === 1
                  ? 'fc.mfc_scegli_ok_1'
                  : 'fc.mfc_scegli_ok_n',
              { n },
            )}
          </Text>
        </Pressable>
      }
    >
      <View style={{ height: height * 0.62, flexShrink: 1, paddingHorizontal: 16 }}>
        <Text style={{ color: th.text2, fontSize: 12.5, lineHeight: 17.5, marginBottom: 10 }}>
          {t('fc.mfc_scegli_sotto')}
        </Text>
        <TextInput
          testID={`${p.prefix}-pick-search`}
          value={query}
          onChangeText={setQuery}
          placeholder={t('fc.mfc_scegli_cerca')}
          placeholderTextColor={th.text3}
          accessibilityLabel={t('fc.mfc_scegli_cerca')}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          style={{
            color: th.text,
            backgroundColor: th.surface2,
            borderRadius: 11,
            borderWidth: 0.5,
            borderColor: th.hairline,
            paddingHorizontal: 12,
            paddingVertical: 10,
            fontSize: 16,
            fontWeight: '500',
          }}
        />
        <FlatList<PickRow>
          testID={`${p.prefix}-pick-list`}
          data={rows}
          extraData={chosen}
          keyExtractor={(r) => (r.kind === 'deck' ? `d-${r.uuid}` : r.card.uuid)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={{ flex: 1, marginTop: 4 }}
          contentContainerStyle={{ gap: 6, paddingBottom: 12 }}
          ListEmptyComponent={
            <Text
              testID={`${p.prefix}-pick-none`}
              style={{ color: th.text2, fontWeight: '600', textAlign: 'center', padding: 24 }}
            >
              {t(query.trim() ? 'fc.vis_nessuna_carta' : 'fc.mfc_scegli_vuoto')}
            </Text>
          }
          renderItem={({ item }) =>
            item.kind === 'deck' ? (
              <Text
                style={{
                  color: th.text2,
                  fontSize: 12,
                  fontWeight: '800',
                  marginTop: 8,
                  marginHorizontal: 4,
                }}
              >
                {item.name}
              </Text>
            ) : (
              <Row
                testID={`${p.prefix}-pick-${item.card.uuid}`}
                card={item.card}
                on={chosen.includes(item.card.uuid)}
                query={query}
                onPress={() => toggle(item.card.uuid)}
              />
            )
          }
        />
      </View>
    </Sheet>
  );
}

function Row(p: {
  testID: string;
  card: PickCard;
  on: boolean;
  query: string;
  onPress: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const off = !!p.card.no;
  const words = markWords(p.query);
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: p.on, disabled: off }}
      disabled={off}
      onPress={p.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: p.on ? th.blue : 'transparent',
        backgroundColor: p.on ? rgba(th.blue, 0.12) : th.surface2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 2,
          borderColor: p.on ? th.blue : th.text3,
          backgroundColor: p.on ? th.blue : 'transparent',
          opacity: off ? 0.45 : 1,
        }}
      >
        {p.on ? <SvgXml xml={CHECK} width={12} height={12} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, opacity: off ? 0.45 : 1 }}>
        <Text
          numberOfLines={1}
          style={{ color: th.text, fontSize: 13, lineHeight: 18.8, fontWeight: '700' }}
        >
          <Marked text={p.card.front || '—'} words={words} />
        </Text>
        <Text
          numberOfLines={1}
          style={{ color: th.text2, fontSize: 11.5, lineHeight: 16.7, fontWeight: '500' }}
        >
          <Marked text={p.card.back || '—'} words={words} />
        </Text>
      </View>
      {p.card.no ? (
        <Text
          style={{
            maxWidth: '45%',
            color: th.text2,
            fontSize: 11,
            fontWeight: '700',
            textAlign: 'right',
          }}
        >
          {t(p.card.no === 'mother' ? 'fc.mfc_scegli_ha_figlie' : 'fc.mfc_scegli_lunga')}
        </Text>
      ) : null}
    </Pressable>
  );
}
