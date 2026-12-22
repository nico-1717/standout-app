import * as Speech from 'expo-speech';

import { speak, stopSpeaking } from '../speak';

jest.mock('expo-speech', () => ({
  getAvailableVoicesAsync: jest.fn(async () => []),
  speak: jest.fn(),
  stop: jest.fn(async () => undefined),
}));
jest.mock('../recognizer', () => ({ readyForSpeech: jest.fn() }));

const said = Speech.speak as jest.Mock;
const stop = Speech.stop as jest.Mock;

test('a sentence that was stopped says so late: the next one can still be stopped', async () => {
  await speak('the answer', 'en-US', { once: true });
  stopSpeaking();
  expect(stop).toHaveBeenCalledTimes(1);
  await speak('Say boss to practise them now, or continue.', 'en-US', { once: true });
  // the phone tells only now that the first one was stopped
  said.mock.calls[0]![1].onStopped();
  // a tap on «Boss» or «Continue»
  stopSpeaking();
  expect(stop).toHaveBeenCalledTimes(2);
});

test('a sentence that ended by itself is not stopped again', async () => {
  stop.mockClear();
  await speak('hello', 'en-US', { once: true });
  said.mock.calls.at(-1)![1].onDone();
  stopSpeaking();
  expect(stop).not.toHaveBeenCalled();
});
