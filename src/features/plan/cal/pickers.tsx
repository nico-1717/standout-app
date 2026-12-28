import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { View } from 'react-native';

import { useCl } from './look';

/** The system's pickers of a day and of an hour, for the windows of the calendar. */

export const clock = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const noon = (iso: string) => new Date(`${iso}T12:00:00`);

/** The system's picker of a day or of an hour, inside a window; Android opens its own. */
export function Picker({
  testID,
  mode,
  value,
  min,
  onChange,
}: {
  testID: string;
  mode: 'date' | 'time';
  value: Date;
  min?: Date;
  onChange: (d: Date) => void;
}) {
  const c = useCl();
  return (
    <View style={{ alignItems: 'center', marginTop: 8, marginHorizontal: -8 }}>
      <DateTimePicker
        testID={testID}
        value={value}
        mode={mode}
        minimumDate={min}
        display={mode === 'date' ? 'inline' : 'spinner'}
        themeVariant={c.dark ? 'dark' : 'light'}
        onValueChange={(_, d) => {
          if (d) onChange(d);
        }}
      />
    </View>
  );
}
export const askAndroid = (
  mode: 'date' | 'time',
  value: Date,
  onChange: (d: Date) => void,
  min?: Date,
) =>
  DateTimePickerAndroid.open({
    value,
    mode,
    is24Hour: true,
    minimumDate: min,
    onValueChange: (_, d) => d && onChange(d),
  });
