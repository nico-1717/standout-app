import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '@/core/theme/ThemeProvider';

/**
 * What the voice bar shows, shared: the checkpoint and the boss are sheets drawn above the game, and they hide the
 * bar at the bottom. They show this small copy of it instead (as on the website, where the caption stays on top).
 */
export interface VoiceBarState {
  on: boolean;
  status: string;
  heard: string;
  color: string;
}

const OFF: VoiceBarState = { on: false, status: '', heard: '', color: '' };
let current: VoiceBarState = OFF;
const listeners = new Set<() => void>();

export function publishVoiceBar(next: VoiceBarState | null): void {
  const s = next ?? OFF;
  if (
    s.on === current.on &&
    s.status === current.status &&
    s.heard === current.heard &&
    s.color === current.color
  )
    return;
  current = s;
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => current;

export function useVoiceBar(): VoiceBarState {
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * What was heard, ending with the newest words: a long sentence loses its beginning, never its end (Nico wants to
 * see the word he is saying now). `max` = characters that fit.
 */
export function lastWords(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(t.length - max);
  const space = cut.indexOf(' ');
  return `…${space > 0 && space < max - 8 ? cut.slice(space + 1) : cut}`;
}

/** The small voice bar above a sheet: listening or reading, and the words heard. Nothing when the voice is off. */
export function VoiceMini({ testID = 'fcg-voice-mini' }: { testID?: string }) {
  const th = useTheme();
  const bar = useVoiceBar();
  if (!bar.on) return null;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={{
        alignSelf: 'center',
        maxWidth: 560,
        width: '92%',
        marginBottom: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: th.surface,
        borderWidth: 0.5,
        borderColor: th.hairline2,
      }}
    >
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: bar.color }} />
      <Text style={{ color: th.text, fontWeight: '700', fontSize: 14 }}>{bar.status}</Text>
      <Text
        testID={`${testID}-heard`}
        numberOfLines={1}
        ellipsizeMode="head"
        style={{ flex: 1, color: bar.heard ? th.text2 : th.text3, fontSize: 14 }}
      >
        {bar.heard ? `“${lastWords(bar.heard, 60)}”` : '…'}
      </Text>
    </View>
  );
}
