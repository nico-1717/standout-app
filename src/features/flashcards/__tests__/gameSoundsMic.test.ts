import * as audio from 'expo-audio';

import { micOpen } from '@/core/speech/recognizer';

import { playSound } from '../gameSounds';

jest.mock('expo-audio', () => {
  const players: {
    play: jest.Mock;
    remove: jest.Mock;
    seekTo: jest.Mock;
    volume: number;
    opts: unknown;
  }[] = [];
  return {
    __players: players,
    setAudioModeAsync: jest.fn(() => Promise.resolve()),
    createAudioPlayer: jest.fn((_src: unknown, opts: unknown) => {
      const p = {
        play: jest.fn(),
        remove: jest.fn(),
        seekTo: jest.fn(() => Promise.resolve()),
        volume: 0,
        opts,
      };
      players.push(p);
      return p;
    }),
  };
});
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn().mockImplementation((_dir: string, name: string) => ({
    uri: `file:///cache/${name}`,
    exists: true,
  })),
}));
jest.mock('@/core/speech/recognizer', () => ({ micOpen: jest.fn(() => false) }));

const mocked = audio as unknown as {
  __players: { play: jest.Mock; remove: jest.Mock; seekTo: jest.Mock; opts: unknown }[];
  setAudioModeAsync: jest.Mock;
  createAudioPlayer: jest.Mock;
};
const mic = micOpen as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  mocked.__players.length = 0;
  mocked.setAudioModeAsync.mockClear();
  mocked.createAudioPlayer.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('game sounds and the microphone of the voice game', () => {
  test('with the microphone on, a sound never changes the audio set-up and never switches it off', async () => {
    mic.mockReturnValue(true);
    playSound('wrong');
    expect(mocked.setAudioModeAsync).not.toHaveBeenCalled();
    expect(mocked.createAudioPlayer).toHaveBeenCalledWith(
      { uri: 'file:///cache/fcg-wrong.wav' },
      { keepAudioSessionActive: true },
    );
    const p = mocked.__players[0]!;
    expect(p.play).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(5000);
    // a player thrown away would turn the phone's audio off, and the microphone with it
    expect(p.remove).not.toHaveBeenCalled();

    // the same sound again: the same player, from the start
    playSound('wrong');
    expect(mocked.createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(p.seekTo).toHaveBeenCalledWith(0);
    await Promise.resolve();
    await Promise.resolve();
    expect(p.play).toHaveBeenCalledTimes(2);
  });

  test('with the microphone off: the silent switch is respected, and the kept players are let go', () => {
    mic.mockReturnValue(true);
    playSound('tap');
    const kept = mocked.__players[0]!;
    mic.mockReturnValue(false);
    playSound('tap');
    expect(kept.remove).toHaveBeenCalled();
    expect(mocked.setAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: false });
    const once = mocked.__players[1]!;
    expect(once.opts).toBeUndefined();
    jest.advanceTimersByTime(1700);
    expect(once.remove).toHaveBeenCalled();
  });
});
