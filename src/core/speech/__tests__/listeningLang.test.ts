import { listeningLang, setListeningLang } from '../listeningLang';

describe('listening language', () => {
  afterEach(() => setListeningLang(''));
  it('uses the one chosen in Settings, otherwise the app language', () => {
    expect(listeningLang('en-US')).toBe('en-US');
    setListeningLang('en-GB');
    expect(listeningLang('en-US')).toBe('en-GB');
  });
});
