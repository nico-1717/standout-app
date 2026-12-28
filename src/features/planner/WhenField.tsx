import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import { Pick, clockOf, hhmmOf } from './Pick';
import type { PlannerTheme } from './plannerTheme';

type Lock = 'auto' | 'chiuso' | 'aperto';

/** «45 min», «1h», «1h 30»: come `durLabel` del sito. */
export function durationLabel(mins: number, minLabel: (n: number) => string): string {
  if (mins < 60) return minLabel(mins);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${String(m).padStart(2, '0')}` : `${h}h`;
}

/** la pillola «durata · lucchetto · tutto il giorno» */
const PILL_H = 34;

/**
 * Il «quando» del foglio (`.pl-ev-ore` del sito): l'inizio e la fine in grande con una freccia in mezzo e la data sotto
 * ognuno; sotto, una pillola con la durata, il lucchetto e «tutto il giorno». Toccando un'ora, una data o la durata si apre
 * il selettore del telefono. Tutto il giorno: restano le due date, più grandi.
 */
export function WhenField(p: {
  pt: PlannerTheme;
  /** il colore delle scritte piccole (la tinta del foglio) */
  label: string;
  date: string;
  endDate: string;
  start: string;
  end: string;
  allDay: boolean;
  lock: Lock;
  /** durata in minuti */
  minutes: number;
  lockLabel: string;
  onDate: (v: string) => void;
  onEndDate: (v: string) => void;
  onStart: (v: string) => void;
  onEnd: (v: string) => void;
  onDuration: (mins: number) => void;
  onLock: () => void;
  onAllDay: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const minLabel = (n: number) => t('planner.n_min', { n });
  const decided = p.lock !== 'auto';
  const lockColor = decided ? pt.ink : pt.ink2;
  // la durata come ora (01:30): ore e minuti, mai di più di un giorno; 00:00 non è una durata
  const durationValue = clockOf(
    `${String(Math.floor(Math.min(1439, p.minutes) / 60)).padStart(2, '0')}:${String(Math.min(1439, p.minutes) % 60).padStart(2, '0')}`,
  );
  const pickDuration = (d: Date) => {
    const mins = Number(hhmmOf(d).slice(0, 2)) * 60 + Number(hhmmOf(d).slice(3));
    if (mins > 0) p.onDuration(mins);
  };
  const openAndroidDuration = () =>
    DateTimePickerAndroid.open({
      value: durationValue,
      mode: 'time',
      is24Hour: true,
      onValueChange: (_, d) => d && pickDuration(d),
    });

  const side = (
    label: string,
    date: { id: string; value: string; onChange: (v: string) => void; dim?: boolean },
    time: { id: string; value: string; onChange: (v: string) => void },
  ) => (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
      <Text style={{ color: p.label, fontSize: 12.5, fontWeight: '500', fontFamily: pt.sans }}>
        {label}
      </Text>
      {p.allDay ? null : (
        <Pick
          pt={pt}
          kind="time"
          testID={time.id}
          value={time.value}
          plain={{ fontSize: 44, fontWeight: '700', letterSpacing: -2.2, lineHeight: 49 }}
          onChange={(v) => v && time.onChange(v)}
        />
      )}
      <Pick
        pt={pt}
        kind="date"
        testID={date.id}
        value={date.value}
        dim={date.dim}
        plain={
          p.allDay
            ? { fontSize: 22, fontWeight: '700', letterSpacing: -0.7, lineHeight: 34 }
            : { color: p.label, fontSize: 14, fontWeight: '500', lineHeight: 26 }
        }
        onChange={(v) => v && date.onChange(v)}
      />
    </View>
  );

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2 }}>
        {side(
          t('planner.inizio_t'),
          { id: 'sheet-date', value: p.date, onChange: p.onDate },
          { id: 'sheet-start', value: p.start, onChange: p.onStart },
        )}
        <View style={{ paddingLeft: 6, paddingRight: 16 }} pointerEvents="none">
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Path
              d="M5 12h14M13 6l6 6-6 6"
              stroke={p.label}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
        {side(
          t('planner.fine_t'),
          {
            id: 'sheet-enddate',
            value: p.endDate,
            onChange: p.onEndDate,
            dim: p.endDate === p.date,
          },
          { id: 'sheet-end', value: p.end, onChange: p.onEnd },
        )}
      </View>

      {/* durata · lucchetto · tutto il giorno */}
      <View style={{ marginTop: 10 }}>
        <View
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            height: PILL_H,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: pt.hair2,
            backgroundColor: pt.fill,
            overflow: 'hidden',
          }}
        >
          {!p.allDay ? (
            <>
              <Pressable
                testID="sheet-duration-pill"
                accessibilityRole="button"
                accessibilityLabel={t('planner.durata')}
                disabled={Platform.OS === 'ios'}
                onPress={openAndroidDuration}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  paddingVertical: 0,
                  alignSelf: 'stretch',
                  paddingLeft: 13,
                  paddingRight: 14,
                }}
              >
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                  <Circle cx={12} cy={12} r={9} stroke={pt.ink2} strokeWidth={2} />
                  <Path d="M12 7v5l3 2" stroke={pt.ink2} strokeWidth={2} strokeLinecap="round" />
                </Svg>
                <Text
                  style={{
                    color: pt.ink,
                    fontSize: 14,
                    fontWeight: '600',
                    fontFamily: pt.sans,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {durationLabel(p.minutes, minLabel)}
                </Text>
                {/* iPhone: il selettore dell'ora di sistema sta sopra alla durata, trasparente, e prende lui il tocco */}
                {Platform.OS === 'ios' ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      opacity: 0.011,
                    }}
                  >
                    <DateTimePicker
                      testID="sheet-duration"
                      value={durationValue}
                      mode="time"
                      display="compact"
                      themeVariant={pt.dark ? 'dark' : 'light'}
                      onValueChange={(_, d) => d && pickDuration(d)}
                    />
                  </View>
                ) : null}
              </Pressable>
              <View style={{ width: 0.5, alignSelf: 'stretch', backgroundColor: pt.hair2 }} />
              <Pressable
                testID="sheet-lock"
                accessibilityRole="button"
                accessibilityLabel={p.lockLabel}
                accessibilityState={{ checked: p.lock === 'chiuso' }}
                onPress={p.onLock}
                hitSlop={{ top: 6, bottom: 6 }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 0,
                  alignSelf: 'stretch',
                  justifyContent: 'center',
                  alignItems: 'center',
                  opacity: p.lock === 'auto' ? 0.7 : 1,
                  backgroundColor: decided ? pt.fillOn : 'transparent',
                }}
              >
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M7.2 11h9.6a2.2 2.2 0 012.2 2.2v4.6a2.2 2.2 0 01-2.2 2.2H7.2A2.2 2.2 0 015 17.8v-4.6A2.2 2.2 0 017.2 11z"
                    stroke={lockColor}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d={
                      p.lock === 'aperto'
                        ? 'M8.5 11V8a3.5 3.5 0 016.9-1.2'
                        : 'M8.5 11V8a3.5 3.5 0 017 0v3'
                    }
                    stroke={lockColor}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                  />
                  {p.lock === 'auto' ? (
                    <Path
                      d="M4.6 19.4L19.4 4.6"
                      stroke={lockColor}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                    />
                  ) : null}
                </Svg>
              </Pressable>
              <View style={{ width: 0.5, alignSelf: 'stretch', backgroundColor: pt.hair2 }} />
            </>
          ) : null}
          <Pressable
            testID="sheet-allday"
            accessibilityRole="switch"
            accessibilityState={{ checked: p.allDay }}
            onPress={() => p.onAllDay(!p.allDay)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 0,
              alignSelf: 'stretch',
              paddingLeft: 10,
              paddingRight: 12,
              backgroundColor: p.allDay ? pt.fillOn : 'transparent',
            }}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Circle cx={12} cy={12} r={4} stroke={p.allDay ? pt.ink : pt.ink2} strokeWidth={2} />
              <Path
                d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"
                stroke={p.allDay ? pt.ink : pt.ink2}
                strokeWidth={2}
                strokeLinecap="round"
              />
            </Svg>
            <Text
              style={{
                color: pt.ink,
                fontSize: 14,
                fontWeight: '500',
                fontFamily: pt.sans,
              }}
            >
              {t('planner.tutto_il_giorno')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
