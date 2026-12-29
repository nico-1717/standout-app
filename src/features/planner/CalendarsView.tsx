import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import { CalendarSheet } from './CalendarSheet';
import { LookCell } from './DateMarks';
import { addDaysIso } from './dates';
import { calendarColor, isProjectDate } from './looks';
import { nextOf, whenShort } from './manageFacts';
import type { PlannerTheme } from './plannerTheme';
import type { Calendar, PlannerRepo } from './repo';
import { AddButton, SheetGlyph, Toggle, type SheetIcon } from './sheetUi';

/**
 * I calendari: davanti la casella di un giorno com'è nel mese, poi il nome con il prossimo evento e l'interruttore per
 * mostrarlo o no. Toccandone uno si apre il suo foglio. In fondo le date dei progetti, che non sono un calendario ma si
 * accendono e spengono come gli altri.
 */
export function CalendarsView(p: {
  /** il tema del foglio, e quello della pagina (le caselle sono come nel mese) */
  pt: PlannerTheme;
  page: PlannerTheme;
  repo: PlannerRepo;
  today: string;
  version: number;
  changed: () => void;
  links: { icon: SheetIcon; label: string; testID: string; onPress: () => void }[];
}) {
  const { t } = useTranslation();
  const { pt, page, repo, today, version } = p;
  const [sheet, setSheet] = useState<{ calendar: Calendar | null } | null>(null);
  const { list, next, flag, flags } = useMemo(() => {
    void version;
    const own = repo.plannerCalendars();
    const ahead = repo
      .eventsInRange(today, addDaysIso(today, 365))
      .filter((e) => !e.calendarUuid || !own.has(e.calendarUuid));
    const dates = ahead.filter(isProjectDate);
    return {
      list: repo.realCalendars().filter((c) => c.role !== 'study'),
      next: nextOf(ahead, today, (e) => e.calendarUuid),
      flag: nextOf(dates, today, () => 'one').get('one') ?? null,
      flags: repo.projectDatesShown(),
    };
  }, [repo, today, version]);

  const row = (r: {
    id: string;
    name: string;
    note: string;
    on: boolean;
    color: string;
    cell: React.ReactNode;
    first: boolean;
    onToggle: (on: boolean) => void;
    onPress?: () => void;
  }) => (
    <View
      key={r.id}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        paddingVertical: 9,
        paddingLeft: 10,
        paddingRight: 14,
        borderTopWidth: r.first ? 0 : 0.5,
        borderTopColor: pt.hair,
      }}
    >
      <Pressable
        testID={`cal-open-${r.id}`}
        accessibilityRole="button"
        accessibilityHint={r.onPress ? t('planner.cal_modifica') : undefined}
        disabled={!r.onPress}
        onPress={r.onPress}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 13,
          opacity: r.on ? 1 : 0.5,
        }}
      >
        {r.cell}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              color: pt.ink,
              fontSize: 16.5,
              fontWeight: '600',
              letterSpacing: -0.3,
              fontFamily: pt.sans,
            }}
          >
            {r.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: pt.ink3, fontSize: 12.5, marginTop: 2, fontFamily: pt.sans }}
          >
            {r.on ? r.note : t('planner.cal_nascosto')}
          </Text>
        </View>
      </Pressable>
      <Toggle pt={pt} testID={`cal-vis-${r.id}`} on={r.on} color={r.color} onChange={r.onToggle} />
    </View>
  );

  return (
    <>
      <View style={{ borderRadius: 22, backgroundColor: pt.fill, overflow: 'hidden' }}>
        {list.map((c, i) => {
          const color = calendarColor(c, page.accent);
          const n = next.get(c.uuid);
          return row({
            id: c.uuid,
            name: c.name,
            note: n
              ? `${n.title} · ${whenShort(n.date < today ? today : n.date, today, t)}`
              : t('planner.cal_niente'),
            on: !!c.is_visible,
            color,
            cell: (
              <LookCell
                pt={page}
                look={c.look ?? 'plain'}
                icon={c.icon ?? null}
                color={color}
                size={48}
              />
            ),
            first: i === 0,
            onToggle: (on) => {
              repo.updateCalendar(c.uuid, { is_visible: on });
              p.changed();
            },
            onPress: () => setSheet({ calendar: c }),
          });
        })}
        {row({
          id: 'projects',
          name: t('planner.cal_date_progetti'),
          note: flag
            ? `${flag.title} · ${whenShort(flag.date, today, t)}`
            : t('planner.cal_niente'),
          on: flags,
          color: '#6DB6F2',
          cell: <LookCell pt={page} look="flag" icon="flag" color="#6DB6F2" size={48} />,
          first: list.length === 0,
          onToggle: (on) => {
            repo.showProjectDates(on);
            p.changed();
          },
        })}
      </View>
      <View style={{ marginTop: 10 }}>
        <AddButton
          pt={pt}
          testID="cal-new"
          label={t('planner.nuovo_calendario')}
          onPress={() => setSheet({ calendar: null })}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        {p.links.map((l) => (
          <Pressable
            key={l.testID}
            testID={l.testID}
            accessibilityRole="button"
            onPress={l.onPress}
            style={{
              flex: 1,
              height: 46,
              borderRadius: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: pt.fill,
            }}
          >
            <SheetGlyph name={l.icon} color={pt.ink} size={18} stroke={1.9} />
            <Text
              numberOfLines={1}
              style={{ color: pt.ink, fontSize: 14.5, fontWeight: '600', fontFamily: pt.sans }}
            >
              {l.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {sheet ? (
        <CalendarSheet
          pt={page}
          repo={repo}
          calendar={sheet.calendar}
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
