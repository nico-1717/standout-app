import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Icon } from '@/features/flashcards/game/GameUi';
import type { LevelChange } from '@/features/flashcards/game';
import { LEVEL_COLORS, type Level } from '@/features/flashcards/levels';

/** One row of the card: the card's text and its level before → after. */
export interface LevelRow extends LevelChange {
  text: string;
}

const SHOWN = 6;
const UP = '#34C759';
const DOWN = '#FF9500';
const ARROW_UP = 'M12 19V5M6 11l6-6 6 6';
const ARROW_DOWN = 'M12 5v14M6 13l6 6 6-6';
const PLAY = 'M7 4v16l13-8z';

/** A card's text for a list row: no tags, one line, at most 44 characters (as the website). */
export function plainLine(raw: string | null | undefined): string {
  const s = String(raw ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > 44 ? `${s.slice(0, 42).trimEnd()}…` : s;
}

/**
 * «Levels in this game» on the result page (the website's .lv-card): how many cards moved up and down, each card
 * with its level before → after (the ones that went down first, six shown and the rest behind «Show all»), and
 * «Play the N that went down».
 */
export function ResultLevels({ rows, onPlayDown }: { rows: LevelRow[]; onPlayDown: () => void }) {
  const { t } = useTranslation();
  const th = useTheme();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const up = rows.filter((r) => r.up).length;
  const down = rows.length - up;
  const chip = (l: Level) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: LEVEL_COLORS[l] }} />
      <Text style={{ color: LEVEL_COLORS[l], fontSize: 11.5, fontWeight: '700' }} numberOfLines={1}>
        {t(`fcv.liv_${l}`)}
      </Text>
    </View>
  );
  const count = (label: string, n: number, color: string, testID: string) => (
    <View
      testID={testID}
      style={{
        flex: 1,
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 14,
        backgroundColor: color + '21',
      }}
    >
      <Text style={{ color, fontSize: 12.5, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        {n}
      </Text>
    </View>
  );
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <View
      testID="fcr-levels"
      style={{
        marginTop: 14,
        padding: 16,
        borderRadius: 22,
        backgroundColor: th.surface,
        borderWidth: 0.5,
        borderColor: th.hairline,
      }}
    >
      <Text style={{ color: th.text, fontSize: 16, fontWeight: '800' }}>
        {t('fc.res_liv_titolo')}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        {count(t('fc.res_liv_salite'), up, UP, 'fcr-levels-up')}
        {count(t('fc.res_liv_scese'), down, DOWN, 'fcr-levels-down')}
      </View>
      <View style={{ marginTop: 10 }}>
        {shown.map((r, i) => (
          <View
            key={`${r.isChild ? 'c' : 'p'}${r.target}`}
            testID={`fcr-level-${r.target}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 8,
              paddingHorizontal: 2,
              borderTopWidth: i === 0 ? 0 : 0.5,
              borderTopColor: th.hairline,
            }}
          >
            <Text
              style={{ flex: 1, minWidth: 0, color: th.text, fontSize: 14.5, fontWeight: '600' }}
              numberOfLines={1}
            >
              {r.text}
            </Text>
            {chip(r.before)}
            <Text style={{ color: th.text3, fontSize: 12 }}>→</Text>
            {chip(r.after)}
            <Icon d={r.up ? ARROW_UP : ARROW_DOWN} size={16} width={2.6} color={r.up ? UP : DOWN} />
          </View>
        ))}
      </View>
      {!all && rows.length > SHOWN ? (
        <Pressable
          testID="fcr-levels-all"
          accessibilityRole="button"
          onPress={() => setAll(true)}
          style={{ marginTop: 6, paddingVertical: 6, paddingHorizontal: 2 }}
        >
          <Text style={{ color: th.blue, fontSize: 13.5, fontWeight: '700' }}>
            {t('fc.res_liv_tutte', { n: rows.length })}
          </Text>
        </Pressable>
      ) : null}
      {down > 0 ? (
        <Pressable
          testID="fcr-levels-play"
          accessibilityRole="button"
          onPress={onPlayDown}
          style={({ pressed }) => ({
            marginTop: 12,
            height: 48,
            borderRadius: 15,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: th.text + '14',
            transform: [{ scale: pressed ? 0.98 : 1 }],
          })}
        >
          <Icon d={PLAY} size={17} width={2.2} color={th.text} />
          <Text style={{ color: th.text, fontSize: 15, fontWeight: '800' }}>
            {down === 1
              ? t('fc.res_liv_gioca_scese_1')
              : t('fc.res_liv_gioca_scese_n', { n: down })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
