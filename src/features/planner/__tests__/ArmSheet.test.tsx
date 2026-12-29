import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { ThemeProvider, useTheme } from '@/core/theme/ThemeProvider';
import type { Habit } from '@/features/habits/logic';

import { ArmSheet } from '../ArmSheet';
import type { Armed } from '../armed';
import { plannerTheme } from '../plannerTheme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const habit = {
  uuid: 'h1',
  name: 'Read',
  icon: '📖',
  color: '#3366CC',
  kind: 'build',
  frequency_type: 'daily',
  weekdays: '1111111',
  times_per_week: 7,
  start_date: '2026-10-01',
  end_date: null,
  planner_minutes: 45,
  is_archived: 0,
} as unknown as Habit;

function Host({ habits = [habit], onArm }: { habits?: Habit[]; onArm: (a: Armed) => void }) {
  const th = useTheme();
  return (
    <ArmSheet
      visible
      pt={plannerTheme(th.style, th)}
      date="2026-11-04"
      habits={habits}
      logs={[]}
      onClose={() => {}}
      onArm={onArm}
    />
  );
}
const show = (props: Partial<Parameters<typeof Host>[0]> = {}, onArm = jest.fn()) =>
  render(
    <ThemeProvider>
      <Host onArm={onArm} {...props} />
    </ThemeProvider>,
  );

describe('Arm sheet', () => {
  test('lists the habits of the day', async () => {
    await show();
    expect(screen.getByTestId('quick-habit-h1')).toBeOnTheScreen();
  });

  test('picking a habit arms it with its own length', async () => {
    const onArm = jest.fn();
    await show({}, onArm);
    await fireEvent.press(screen.getByTestId('quick-habit-h1'));
    expect(onArm).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'habit', uuid: 'h1', minutes: 45 }),
    );
  });

  test('says so when there is nothing to add', async () => {
    await show({ habits: [] });
    expect(screen.getAllByText(/Nessun|No /).length).toBeGreaterThan(0);
  });
});
