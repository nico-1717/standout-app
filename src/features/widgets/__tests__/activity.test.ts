import { pomodoroActivityProps } from '../activity';
import type { Session } from '@/features/pomodoro/logic';
import { stamp } from '@/features/pomodoro/logic';

const START = new Date(2026, 10, 18, 9, 0, 0);
const base: Session = {
  uuid: 's1',
  mode: 0,
  start_time: stamp(START),
  end_time: null,
  status: null,
  resume_time: null,
  duration_seconds: 0,
  planned_duration_min: 25,
  project_uuid: null,
  is_manual: 0,
};

describe('widgets: Pomodoro on the lock screen', () => {
  it('counts down to the planned end', () => {
    const now = START.getTime() + 5 * 60_000;
    const p = pomodoroActivityProps(base, null, now)!;
    expect(p.kind).toBe('focus');
    expect(p.paused).toBe(false);
    expect(p.anchorMs).toBe(START.getTime() + 25 * 60_000);
    expect(p.startMs).toBe(START.getTime());
    expect(p.clockText).toBe('20:00');
  });

  it('shows a frozen clock while paused', () => {
    const paused: Session = { ...base, status: 'pausa', duration_seconds: 600 };
    const p = pomodoroActivityProps(paused, null, START.getTime() + 3_600_000)!;
    expect(p.paused).toBe(true);
    expect(p.clockText).toBe('15:00');
  });

  it('counts up for the stopwatch', () => {
    const watch: Session = { ...base, mode: 1, planned_duration_min: null };
    const now = START.getTime() + 90_000;
    const p = pomodoroActivityProps(watch, null, now)!;
    expect(p.kind).toBe('stopwatch');
    expect(p.anchorMs).toBe(START.getTime());
    expect(p.clockText).toBe('01:30');
  });

  it('shows a break when no session is open', () => {
    const brk = { start_time: stamp(START), planned_duration_min: 5, project_uuid: null };
    const p = pomodoroActivityProps(null, brk, START.getTime() + 60_000)!;
    expect(p.kind).toBe('break');
    expect(p.clockText).toBe('04:00');
    expect(p.anchorMs).toBe(START.getTime() + 5 * 60_000);
  });

  it('is null when nothing is running', () => {
    expect(pomodoroActivityProps(null, null, START.getTime())).toBeNull();
  });
});
