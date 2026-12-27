import { DONE_SHOWN_MS, pomodoroActivityProps as propsOf } from '../activity';
import type { Session } from '@/features/pomodoro/logic';
import { stamp } from '@/features/pomodoro/logic';
import { DEFAULT_POMODORO_SETTINGS, type CurrentBreak } from '@/features/pomodoro/settings';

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

const pomodoroActivityProps = (
  active: Session | null,
  brk: CurrentBreak | null,
  now: number,
  done: Session | null = null,
) =>
  propsOf(
    { active, done, settings: { ...DEFAULT_POMODORO_SETTINGS, current_break: brk } },
    (id) => (id === 'lc' ? { name: 'LeetCode', color: '#ff9500' } : null),
    now,
  );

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

  it('has the name and the colour of the project, and when it ends', () => {
    const p = pomodoroActivityProps({ ...base, project_uuid: 'lc' }, null, START.getTime())!;
    expect(p).toMatchObject({ name: 'LeetCode', color: '#ff9500', about: 's1' });
    expect(p.note).toContain('09:25');
    expect(p.doneNote).toContain('25 min');
  });

  it('stays when the timer is finished, with the extra time from the end, then goes away', () => {
    const end = START.getTime() + 25 * 60_000;
    const done: Session = {
      ...base,
      status: 'completato',
      end_time: stamp(new Date(end)),
      duration_seconds: 1500,
    };
    expect(pomodoroActivityProps(null, null, end + 134_000, done)).toMatchObject({
      kind: 'done',
      anchorMs: end,
      about: 's1',
    });
    expect(pomodoroActivityProps(null, null, end + DONE_SHOWN_MS, done)).toBeNull();
  });

  it('is null when nothing is running', () => {
    expect(pomodoroActivityProps(null, null, START.getTime())).toBeNull();
  });
});
