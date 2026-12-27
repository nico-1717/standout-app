import { Switch as NativeSwitch, type SwitchProps } from 'react-native';

/**
 * The system switch, in the middle of its row. React Native gives the iPhone one «alignSelf: flex-start», so in a row
 * taller than the switch it sat at the top, out of line with its text (Nico's screenshot, 27/12/2026).
 */
export function Switch({ style, ...rest }: SwitchProps) {
  return <NativeSwitch {...rest} style={[{ alignSelf: 'center' }, style]} />;
}
