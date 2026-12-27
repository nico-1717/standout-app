import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Switch } from '../Switch';

test('the switch stays in the middle of its row, and keeps its own style', async () => {
  await render(<Switch testID="s" value onValueChange={() => undefined} style={{ margin: 2 }} />);
  const style = StyleSheet.flatten(screen.getByTestId('s').props.style);
  expect(style).toMatchObject({ alignSelf: 'center', margin: 2 });
});
