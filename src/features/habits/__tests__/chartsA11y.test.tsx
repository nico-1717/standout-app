import { render, screen } from '@testing-library/react-native';

import { Bars, CalendarGrid } from '../charts';
import { habitsTheme } from '../habitsTheme';
import { HBars, LineChart, Radar } from '../overview';

const th = habitsTheme('light');

describe('habit charts are readable by a screen reader', () => {
  test('bars: one element with "label: percent" for every bar', async () => {
    await render(
      <Bars
        th={th}
        testID="b"
        bars={[
          { value: 1, label: 'M', color: '#000', highlight: false },
          { value: 0.5, label: 'T', color: '#000', highlight: true },
        ]}
      />,
    );
    const el = screen.getByTestId('b');
    expect(el.props.accessible).toBe(true);
    expect(el.props.accessibilityLabel).toBe('M: 100%, T: 50%');
  });

  test('horizontal bars: each row says name and value; radar and line say their numbers', async () => {
    await render(
      <>
        <HBars
          th={th}
          empty="-"
          rows={[{ name: 'Health', color: '#000', fill: 0.4, value: '40%' }]}
        />
        <Radar
          th={th}
          empty="-"
          data={[
            { name: 'A', v: 1 },
            { name: 'B', v: 0.5 },
            { name: 'C', v: 0.25 },
          ]}
        />
        <LineChart th={th} color="#000" points={[0.2, 0.9]} />
      </>,
    );
    expect(screen.getByLabelText('Health: 40%')).toBeTruthy();
    expect(screen.getByLabelText('A: 100%, B: 50%, C: 25%')).toBeTruthy();
    expect(screen.getByLabelText('20% → 90%')).toBeTruthy();
  });
});

describe('calendar: a failed day never looks like a done day', () => {
  test('even when the habit colour is red', async () => {
    const cell = (day: string, state: 'done' | 'failed') => ({
      day,
      num: Number(day.slice(-2)),
      state,
      due: true,
      future: false,
      today: false,
    });
    await render(
      <CalendarGrid
        th={th}
        color={th.red}
        dowLabels={['M', 'T', 'W', 'T', 'F', 'S', 'S']}
        cells={[cell('2026-11-01', 'done'), cell('2026-11-02', 'failed')]}
        onTap={() => {}}
        onLong={() => {}}
      />,
    );
    const flat = (id: string) =>
      Object.assign({}, ...[screen.getByTestId(id).props.style].flat(5).filter(Boolean));
    expect(flat('cal-2026-11-01').backgroundColor).toBe(th.red);
    expect(flat('cal-2026-11-02').backgroundColor).not.toBe(th.red);
    expect(flat('cal-2026-11-02').borderWidth).toBeGreaterThan(0);
  });
});
