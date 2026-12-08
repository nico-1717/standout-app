import { pickVoice, type VoiceInfo } from '../speak';

jest.mock('expo-speech', () => ({}));

const v = (name: string, language: string, quality = 'Default'): VoiceInfo => ({
  identifier: name,
  name,
  language,
  quality,
});

describe('pickVoice', () => {
  test('prefers the exact language, then quality voices, never robotic ones', () => {
    const voices = [
      v('Eloquence Eddy', 'en-GB'),
      v('Reed', 'en-GB'),
      v('Plain US', 'en-US'),
      v('Plain GB', 'en-GB'),
      v('Fancy GB Enhanced', 'en-GB', 'Enhanced'),
    ];
    expect(pickVoice(voices, 'en-GB')?.name).toBe('Fancy GB Enhanced');
    expect(
      pickVoice(
        voices.filter((x) => x.name !== 'Fancy GB Enhanced'),
        'en_GB',
      )?.name,
    ).toBe('Plain GB');
  });

  test('falls back to another variant of the same language, and null when none', () => {
    expect(pickVoice([v('Plain US', 'en-US')], 'en-GB')?.name).toBe('Plain US');
    expect(pickVoice([v('Eloquence X', 'fr-FR')], 'fr-FR')).toBeNull();
    expect(pickVoice([], 'de-DE')).toBeNull();
    expect(pickVoice([v('Google Deutsch', 'de-DE'), v('Anna', 'de-DE')], 'de-DE')?.name).toBe(
      'Google Deutsch',
    );
  });

  test('on iPhone: premium, then enhanced; never novelty voices; plain ones are left to iOS', () => {
    const a = (id: string, language: string, quality = 'Default'): VoiceInfo => ({
      identifier: id,
      name: id.split('.').pop()!,
      language,
      quality,
    });
    const voices = [
      a('com.apple.speech.synthesis.voice.Albert', 'en-US'),
      a('com.apple.voice.compact.en-US.Samantha', 'en-US'),
      a('com.apple.voice.enhanced.en-US.Evan', 'en-US', 'Enhanced'),
      a('com.apple.voice.premium.en-US.Zoe', 'en-US'),
      a('com.apple.eloquence.en-US.Reed', 'en-US'),
    ];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Zoe');
    expect(pickVoice(voices.slice(0, 3), 'en-US')?.name).toBe('Evan');
    // only plain and novelty voices: iOS picks its own default for the language
    expect(pickVoice(voices.slice(0, 2), 'en-US')).toBeNull();
    expect(pickVoice([voices[0]!, voices[4]!], 'en-US')).toBeNull();
  });
});
