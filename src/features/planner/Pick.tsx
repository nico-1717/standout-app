import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, View, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import type { PlannerTheme } from './plannerTheme';
import { fieldBox } from './sheetUi';

export const dateOf = (s: string) => new Date(`${s}T12:00:00`);
export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const clockOf = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
};
export const hhmmOf = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * «Ven, 20 Nov 26»: il giorno della settimana, l'anno a due cifre (come `dataBreve` del sito); `month` dà il nome del mese
 * (1-12) e `weekday` quello del giorno (1 = lunedì, 7 = domenica), già abbreviati o no: qui si tagliano a tre lettere.
 */
export const shortDate = (
  iso: string,
  month: (n: number) => string,
  weekday?: (n: number) => string,
) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  const day = weekday ? `${weekday(((dow + 6) % 7) + 1).slice(0, 3)}, ` : '';
  return `${day}${d} ${month(m ?? 1).slice(0, 3)} ${String(y).slice(2)}`;
};

/** «Lun 28 Dic»: la data sotto le ore grandi del foglio; l'anno si scrive solo se non è quello in corso. */
export const dayUnder = (
  iso: string,
  month: (n: number) => string,
  weekday: (n: number) => string,
  thisYear = new Date().getFullYear(),
) => {
  const full = shortDate(iso, month, weekday).replace(',', '');
  return Number(iso.slice(0, 4)) === thisYear ? full.replace(/ \d+$/, '') : full;
};

/** `.pl-pick`: data o ora. Su iPhone il selettore compatto di sistema; altrove un tocco apre quello del telefono. */
export function Pick({
  pt,
  kind,
  value,
  onChange,
  clearable,
  placeholder,
  testID,
  dim,
  width,
  short,
  bare,
  plain,
  text: written,
}: {
  pt: PlannerTheme;
  kind: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  clearable?: boolean;
  placeholder?: string;
  testID: string;
  /** sbiadita (la fine nello stesso giorno dell'inizio) */
  dim?: boolean;
  width?: number;
  /** la data si legge «Ven, 20 Nov 26» (solo date) */
  short?: boolean;
  /** senza il riquadro: sta dentro un riquadro più grande (data e ora unite); su iPhone anche l'ora è testo con il selettore sopra */
  bare?: boolean;
  /** scritta sul foglio, senza riquadro e con questa scrittura (le ore grandi e la data sotto) */
  plain?: TextStyle;
  /** cosa si legge al posto del valore («13 Dic» in grande); quello che si sceglie non cambia */
  text?: string;
}) {
  const { t } = useTranslation();
  const isDate = kind === 'date';
  const current = value ? (isDate ? dateOf(value) : clockOf(value)) : null;
  const from = (d: Date) => (isDate ? isoOf(d) : hhmmOf(d));
  const native = current && Platform.OS === 'ios';
  const label =
    written ??
    (isDate && (short || plain) && value
      ? (plain ? dayUnder : shortDate)(
          value,
          (n) => t(`planner.mese_${n}`),
          (n) => t(`planner.gg_${n}`),
        )
      : value);
  const openSystem = () => {
    const base = current ?? new Date();
    if (Platform.OS === 'ios') return onChange(from(base));
    DateTimePickerAndroid.open({
      value: base,
      mode: kind,
      is24Hour: true,
      onValueChange: (_, d) => d && onChange(from(d)),
    });
  };
  // iOS, data breve (o ora dentro un riquadro unito): il selettore di sistema sta sopra al testo, trasparente, e prende lui il tocco
  const overlay = native && (isDate ? short : bare);
  if (plain) {
    const text = (
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.2}
        style={[
          { color: pt.ink, fontFamily: pt.sans, fontVariant: ['tabular-nums'] },
          plain,
          dim ? { opacity: 0.7 } : null,
        ]}
      >
        {label || '—'}
      </Text>
    );
    if (!native)
      return (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          hitSlop={{ top: 2, bottom: 2, right: 12 }}
          onPress={openSystem}
        >
          {text}
        </Pressable>
      );
    // il selettore compatto di iOS è più piccolo della scritta: si ingrandisce quanto basta a coprirla tutta
    const grow = Math.max(1, ((plain.lineHeight ?? 34) * 1.02) / 34);
    return (
      <View style={{ alignSelf: 'flex-start', overflow: 'hidden' }}>
        {text}
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0.011,
          }}
        >
          <DateTimePicker
            testID={testID}
            value={current}
            mode={kind}
            display="compact"
            themeVariant={pt.dark ? 'dark' : 'light'}
            style={{ transform: [{ scale: grow }] }}
            onValueChange={(_, d) => d && onChange(from(d))}
          />
        </View>
      </View>
    );
  }
  return (
    <View
      style={[
        overlay
          ? [
              bare ? null : fieldBox(pt),
              {
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: isDate ? 128 : 72,
                paddingHorizontal: bare ? 2 : 0,
                overflow: 'hidden',
              },
            ]
          : native
            ? { flexDirection: 'row', alignItems: 'center' }
            : [
                bare ? null : fieldBox(pt),
                { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
              ],
        { minHeight: 38, width },
        dim ? { opacity: 0.42 } : null,
      ]}
    >
      {overlay ? (
        <>
          <Text
            style={{
              color: pt.ink,
              fontSize: 14,
              fontFamily: pt.sans,
              fontVariant: ['tabular-nums'],
            }}
          >
            {label}
          </Text>
          <View
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.011 }}
          >
            <DateTimePicker
              testID={testID}
              value={current}
              mode={kind}
              display="compact"
              themeVariant={pt.dark ? 'dark' : 'light'}
              onValueChange={(_, d) => d && onChange(from(d))}
            />
          </View>
        </>
      ) : native ? (
        <DateTimePicker
          testID={testID}
          value={current}
          mode={kind}
          display="compact"
          themeVariant={pt.dark ? 'dark' : 'light'}
          onValueChange={(_, d) => d && onChange(from(d))}
        />
      ) : (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          onPress={openSystem}
          style={{ paddingVertical: 8, justifyContent: 'center', flexGrow: 1 }}
        >
          <Text
            style={{
              color: current ? pt.ink : pt.ink3,
              fontSize: 14,
              fontFamily: pt.sans,
              textAlign: width ? 'center' : 'left',
            }}
          >
            {label || placeholder || '—'}
          </Text>
        </Pressable>
      )}
      {clearable && current ? (
        <Pressable
          testID={`${testID}-clear`}
          accessibilityRole="button"
          accessibilityLabel={t('comune.annulla')}
          hitSlop={8}
          onPress={() => onChange('')}
          style={{ marginLeft: 8 }}
        >
          <Text style={{ color: pt.ink3, fontSize: 16 }}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
