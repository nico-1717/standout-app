import { act, render, screen } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';

import { AppSplash } from '../AppSplash';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => undefined),
}));

describe('the opening animation', () => {
  it('keeps the native splash until it is drawn, then goes away by itself', async () => {
    jest.useFakeTimers();
    await render(<AppSplash />);
    expect(SplashScreen.preventAutoHideAsync).toHaveBeenCalled();
    const splash = screen.getByTestId('app-splash');
    await act(async () => splash.props.onLayout?.({ nativeEvent: { layout: {} } }));
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(6100);
    });
    expect(screen.queryByTestId('app-splash')).toBeNull();
    jest.useRealTimers();
  });
});
