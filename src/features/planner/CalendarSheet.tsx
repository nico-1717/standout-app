import { useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { DayIcon, dayEdge, dayFill, markInk, MonthMark, RoundIcon } from './DateMarks';
import { EVENT_COLORS } from './eventColors';
import {
  CALENDAR_LOOKS,
  styleFromName,
  type CalendarLook,
  type CalendarStyle,
  type DayIconName,
} from './looks';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { Calendar, PlannerRepo } from './repo';
import { Field, SheetPanel, TxtBtn } from './sheetUi';

const ICONS: readonly DayIconName[] = [
  'brief',
  'plane',
  'case',
  'sun',
  'star',
  'heart',
  'home',
  'cake',
  'gift',
  'flag',
  'tree',
  'burst',
];
const LOOK_NAME: Record<CalendarLook, string> = {
  plain: 'planner.cal_normale',
  day: 'planner.cal_giorno_intero',
  birthday: 'planner.cal_compleanno',
  flag: 'planner.cal_bandierina',
};
/** Il disegno con cui parte un aspetto, finché non se ne sceglie uno. */
const FIRST_ICON: Record<CalendarLook, DayIconName | null> = {
  plain: null,
  day: 'case',
  birthday: 'cake',
  flag: 'flag',
};

/**
 * Un calendario nuovo o da cambiare: il nome scritto sul foglio, il colore, come si vedono i suoi eventi (normali, tutto il
 * giorno colorato, compleanno, bandierina) e il disegno. In alto una settimana del mese fa vedere subito il risultato.
 * Finché non si tocca niente, aspetto e disegno seguono il nome («Trasferta di lavoro» colora i giorni da sola).
 */
export function CalendarSheet(p: {
  pt: PlannerTheme;
  repo: PlannerRepo;
  calendar: Calendar | null;
  onClose: () => void;
  onSaved: (uuid: string) => void;
}) {
  const { t } = useTranslation();
  const { pt: page, calendar } = p;
  const [name, setName] = useState(calendar?.name ?? '');
  // senza un colore suo il calendario ha quello dell'app: finché non se ne sceglie uno resta così
  const [startColor] = useState(() =>
    longHex(
      calendar ? (calendar.color ?? page.accent) : null,
      EVENT_COLORS[p.repo.calendars().length % EVENT_COLORS.length]!.hex,
    ),
  );
  const [color, setColor] = useState(startColor);
  const [picked, setPicked] = useState<CalendarStyle | null>(
    calendar ? { look: calendar.look ?? 'plain', icon: calendar.icon ?? null } : null,
  );
  const style = picked ?? styleFromName(name);
  const pt = sheetTheme(page, color);
  const chosen = { ...style, color };

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const uuid = calendar?.uuid ?? p.repo.addCalendar(n, color);
    if (calendar && n !== calendar.name) p.repo.updateCalendar(uuid, { name: n });
    if (calendar && color !== startColor) p.repo.updateCalendar(uuid, { color });
    if (picked) p.repo.setCalendarStyle(uuid, picked);
    p.onSaved(uuid);
  };
  const remove = () =>
    Alert.alert(t('planner.togliere_calendario', { nome: calendar!.name }), undefined, [
      { text: t('comune.annulla'), style: 'cancel' },
      {
        text: t('planner.elimina'),
        style: 'destructive',
        onPress: () => {
          p.repo.removeCalendar(calendar!.uuid);
          p.onSaved(calendar!.uuid);
        },
      },
    ]);

  const example = name.trim() || t('planner.evento');
  const cell = (inside: boolean, key: string | number, width?: number) => {
    const full = inside && style.look === 'day';
    return (
      <View
        key={key}
        style={{
          flex: width ? undefined : 1,
          width,
          height: 62,
          borderRadius: 11,
          paddingTop: 4,
          paddingHorizontal: 3,
          gap: 3,
          overflow: 'hidden',
          backgroundColor: full ? dayFill(page, color) : page.card,
          borderWidth: full ? 1 : 0.5,
          borderColor: full ? dayEdge(page, color) : page.hair,
        }}
      >
        <Text
          style={{
            textAlign: 'center',
            fontSize: 14,
            lineHeight: 16,
            fontWeight: '600',
            color: full ? markInk(page, color, 0.4) : page.ink2,
            fontFamily: page.sans,
          }}
        >
          {typeof key === 'number' ? key : ''}
        </Text>
        {key === 13 && style.look !== 'day' ? (
          <MonthMark pt={page} title={example} look={chosen} />
        ) : null}
      </View>
    );
  };

  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      onBackdrop={p.onClose}
      onClose={p.onClose}
      head={
        <>
          <TxtBtn
            pt={pt}
            testID="calsheet-cancel"
            label={t('comune.annulla')}
            onPress={p.onClose}
          />
          <Text
            style={{
              color: pt.ink3,
              fontSize: 10,
              fontWeight: '500',
              letterSpacing: 1.8,
              textTransform: 'uppercase',
              fontFamily: pt.sans,
            }}
          >
            {calendar ? t('planner.cal_modifica') : t('planner.nuovo_calendario')}
          </Text>
          <TxtBtn pt={pt} strong testID="calsheet-save" label={t('comune.salva')} onPress={save} />
        </>
      }
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            marginBottom: 18,
            marginHorizontal: 2,
          }}
        >
          <TextInput
            testID="calsheet-name"
            autoFocus={!calendar}
            value={name}
            maxLength={80}
            maxFontSizeMultiplier={1.3}
            onChangeText={setName}
            placeholder={t('planner.cal_nome')}
            placeholderTextColor={pt.ink3}
            style={{
              flex: 1,
              minWidth: 0,
              paddingVertical: 4,
              paddingHorizontal: 0,
              color: pt.ink,
              fontSize: 30,
              fontWeight: '700',
              letterSpacing: -1.1,
              fontFamily: pt.sans,
            }}
          />
          {style.icon ? (
            <RoundIcon name={style.icon} color={color} size={40} />
          ) : (
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color }} />
          )}
        </View>

        <Field pt={pt} gap={20} label={t('planner.cal_come_si_vede')} labelColor={pt.label}>
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {[11, 12, 13, 14, 15, 16, 17].map((d) => cell(d >= 13 && d <= 16, d))}
            {style.look === 'day' ? (
              <DayStrip pt={page} color={color} icon={style.icon} title={example} />
            ) : null}
          </View>
        </Field>

        <Field pt={pt} gap={20} label={t('planner.colore')} labelColor={pt.label}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, rowGap: 14 }}>
            {EVENT_COLORS.map((c) => (
              <Pressable
                key={c.hex}
                testID={`calsheet-color-${c.hex}`}
                accessibilityRole="radio"
                accessibilityLabel={t(c.key)}
                accessibilityState={{ selected: c.hex === color }}
                hitSlop={6}
                onPress={() => setColor(c.hex)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: c.hex,
                  boxShadow:
                    c.hex === color ? `0 0 0 2.5px ${pt.sheet}, 0 0 0 4.5px ${pt.ink}` : undefined,
                }}
              />
            ))}
          </View>
        </Field>

        <Field pt={pt} gap={20} label={t('planner.cal_aspetto')} labelColor={pt.label}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {CALENDAR_LOOKS.map((l) => (
              <LookCard
                key={l}
                pt={pt}
                page={page}
                look={l}
                on={style.look === l}
                color={color}
                icon={style.icon ?? FIRST_ICON[l]}
                label={t(LOOK_NAME[l])}
                onPress={() =>
                  setPicked({
                    look: l,
                    // il disegno scelto resta; torta e bandierina vanno con il loro aspetto
                    icon:
                      l === 'plain' || l === 'day'
                        ? style.icon && style.icon !== 'cake' && style.icon !== 'flag'
                          ? style.icon
                          : FIRST_ICON[l]
                        : FIRST_ICON[l],
                  })
                }
              />
            ))}
          </View>
        </Field>

        <Field pt={pt} gap={20} label={t('planner.cal_icona')} labelColor={pt.label}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
            {ICONS.map((i) => {
              const on = style.icon === i;
              return (
                <Pressable
                  key={i}
                  testID={`calsheet-icon-${i}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setPicked({ look: style.look, icon: on ? null : i })}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? color : pt.fill,
                  }}
                >
                  <DayIcon name={i} color={on ? mix(color, '#000000', 0.24) : pt.ink2} size={22} />
                </Pressable>
              );
            })}
          </View>
        </Field>

        {calendar && !calendar.is_default ? (
          <Pressable
            testID="calsheet-delete"
            accessibilityRole="button"
            onPress={remove}
            style={{
              paddingVertical: 12,
              borderRadius: 14,
              alignItems: 'center',
              backgroundColor: '#F3DCDC',
            }}
          >
            <Text style={{ color: '#8E5A5A', fontSize: 14.5, fontFamily: pt.sans }}>
              {t('planner.elimina')}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SheetPanel>
  );
}

/** La striscia del viaggio sopra i giorni 13-16 dell'esempio. */
function DayStrip(p: { pt: PlannerTheme; color: string; icon: DayIconName | null; title: string }) {
  const { pt, color } = p;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 24,
        left: '29.3%',
        width: '56.2%',
        height: 15,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 5,
        borderRadius: 5,
        backgroundColor: mix(color, pt.card, 0.5),
      }}
    >
      {p.icon ? <DayIcon name={p.icon} color={markInk(pt, color)} size={10} /> : null}
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, color: pt.ink, fontSize: 9, fontFamily: pt.sans }}
      >
        {p.title}
      </Text>
    </View>
  );
}

/** Un aspetto fra cui scegliere: la casella di un giorno com'è, e sotto il suo nome. */
function LookCard(p: {
  pt: PlannerTheme;
  page: PlannerTheme;
  look: CalendarLook;
  on: boolean;
  color: string;
  icon: DayIconName | null;
  label: string;
  onPress: () => void;
}) {
  const { pt, page, look, color } = p;
  const full = look === 'day';
  const icon = look === 'plain' ? null : look === 'day' ? p.icon : FIRST_ICON[look];
  return (
    <Pressable
      testID={`calsheet-look-${look}`}
      accessibilityRole="radio"
      accessibilityLabel={p.label}
      accessibilityState={{ selected: p.on }}
      onPress={p.onPress}
      style={{
        flex: 1,
        alignItems: 'center',
        gap: 7,
        paddingTop: 9,
        paddingBottom: 8,
        paddingHorizontal: 3,
        borderRadius: 15,
        backgroundColor: p.on ? pt.fillOn : pt.fill,
      }}
    >
      <View
        style={{
          width: 56,
          height: 58,
          borderRadius: 11,
          paddingHorizontal: 3,
          justifyContent: 'center',
          backgroundColor: full ? dayFill(page, color) : page.card,
          borderWidth: full ? 1 : 0.5,
          borderColor: full ? dayEdge(page, color) : page.hair2,
        }}
      >
        <MonthMark pt={page} title="Abc" look={{ look, icon, color }} />
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          color: pt.ink,
          fontSize: 12.5,
          fontWeight: p.on ? '600' : '400',
          fontFamily: pt.sans,
        }}
      >
        {p.label}
      </Text>
    </Pressable>
  );
}
