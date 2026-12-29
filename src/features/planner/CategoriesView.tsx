import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { CategorySheet } from './CategorySheet';
import { monthOf } from './dates';
import { hoursText } from './dayProjects';
import { minutesByCategory } from './manageFacts';
import { firstDay, lastDay, monthIndex } from './monthsLogic';
import { longHex, type PlannerTheme } from './plannerTheme';
import type { Category, PlannerRepo } from './repo';
import { AddButton, SheetGlyph } from './sheetUi';

/** Le categorie dalla più usata: ognuna è una barra lunga quanto le sue ore di questo mese, con le parole che la scelgono. */
export function CategoriesView(p: {
  pt: PlannerTheme;
  page: PlannerTheme;
  repo: PlannerRepo;
  today: string;
  version: number;
  changed: () => void;
}) {
  const { t } = useTranslation();
  const { pt, repo, today, version } = p;
  const [sheet, setSheet] = useState<{ category: Category | null } | null>(null);
  const { rows, total } = useMemo(() => {
    void version;
    const m = monthIndex(today);
    const minutes = minutesByCategory(repo.eventsInRange(firstDay(m), lastDay(m)));
    const words = repo.keywords();
    const list = repo
      .categories()
      .filter((c) => c.role !== 'study')
      .map((c) => ({
        c,
        minutes: minutes.get(c.uuid) ?? 0,
        words: words.filter((k) => k.category_uuid === c.uuid).map((k) => k.keyword),
      }))
      .sort((a, b) => b.minutes - a.minutes || a.c.name.localeCompare(b.c.name));
    return { rows: list, total: list.reduce((n, r) => n + r.minutes, 0) };
  }, [repo, today, version]);
  const most = Math.max(1, ...rows.map((r) => r.minutes));

  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 10,
          paddingHorizontal: 2,
          paddingBottom: 12,
        }}
      >
        <Text
          style={{
            flex: 1,
            color: pt.ink,
            fontSize: 24,
            fontWeight: '700',
            letterSpacing: -0.9,
            fontFamily: pt.serif,
          }}
        >
          {t(`planner.mese_${monthOf(today)}`)}
        </Text>
        <Text style={{ color: pt.ink3, fontSize: 13, fontWeight: '500', fontFamily: pt.sans }}>
          {t('planner.cat_ore', { ore: hoursText(total, t) })}
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        {rows.map(({ c, minutes, words }) => {
          const color = longHex(c.color, pt.accent);
          return (
            <Pressable
              key={c.uuid}
              testID={`cat-open-${c.uuid}`}
              accessibilityRole="button"
              onPress={() => setSheet({ category: c })}
              style={({ pressed }) => ({
                height: 62,
                borderRadius: 18,
                overflow: 'hidden',
                backgroundColor: pt.fill,
                opacity: c.is_hidden ? 0.5 : 1,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              })}
            >
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  minWidth: 12,
                  width: `${(minutes / most) * 100}%`,
                  backgroundColor: mix(color, p.page.card, p.page.dark ? 0.5 : 0.42),
                }}
              />
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingLeft: 22,
                  paddingRight: 14,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: pt.ink,
                      fontSize: 16.5,
                      fontWeight: '700',
                      letterSpacing: -0.3,
                      fontFamily: pt.sans,
                    }}
                  >
                    {c.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: pt.ink2, fontSize: 12.5, marginTop: 2, fontFamily: pt.sans }}
                  >
                    {words.length ? words.join(', ') : t('planner.cat_senza_parole')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: pt.ink,
                    fontSize: 17,
                    fontWeight: '700',
                    letterSpacing: -0.3,
                    fontVariant: ['tabular-nums'],
                    fontFamily: pt.sans,
                  }}
                >
                  {minutes ? hoursText(minutes, t) : '–'}
                </Text>
                <View style={{ transform: [{ rotate: '-90deg' }] }}>
                  <SheetGlyph name="chevron" color={pt.ink3} size={15} stroke={2.4} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ marginTop: 10 }}>
        <AddButton
          pt={pt}
          testID="cat-new"
          label={t('planner.nuova_categoria')}
          onPress={() => setSheet({ category: null })}
        />
      </View>
      {sheet ? (
        <CategorySheet
          pt={p.page}
          repo={repo}
          category={sheet.category}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            p.changed();
          }}
        />
      ) : null}
    </>
  );
}
