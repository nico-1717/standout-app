import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/core/i18n';
import { ThemeProvider } from '@/core/theme/ThemeProvider';

import { VocabCardBody } from '../VocabCardBody';

test('the notes of a word are the yellow paper slip of the website', async () => {
  await render(
    <ThemeProvider>
      <VocabCardBody
        testID="w"
        word="expect to finish"
        translation="prevedo di finire"
        image={null}
        meaning={null}
        notes="expect + TO + verb"
        examples={[]}
        learn="en-GB"
        known="it"
        onPress={() => undefined}
      />
    </ThemeProvider>,
  );
  const slip = screen.getByTestId('w-notes');
  expect(StyleSheet.flatten(slip.props.style)).toMatchObject({
    backgroundColor: 'rgba(255,214,10,0.14)',
    borderRadius: 11,
  });
  expect(screen.getByText('expect + TO + verb')).toBeTruthy();
});
