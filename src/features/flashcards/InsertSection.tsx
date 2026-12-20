import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTheme } from '@/core/theme/ThemeProvider';

import { Icon } from './game/GameUi';

/** The icons of the three sections (fc_ai_panel.php). */
export const SECTION_ICONS = {
  ai: [
    'M12 3l1.8 4.6L18.5 9l-4.7 1.5L12 15l-1.8-4.5L5.5 9l4.7-1.4z',
    'M19 15l.8 2 2 .8-2 .7-.8 2-.7-2-2-.7 2-.8z',
  ],
  images: [
    'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4z',
    'M8.5 7.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2z',
    'm4 17 4.5-4.5L12 16l3-3 5 5',
  ],
  import: ['M12 3v12', 'm8 11 4 4 4-4', 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2'],
} as const;

/**
 * One collapsible section of the insert panel (.fcai-sec): a coloured tile, the title and a line under it, the
 * chevron that turns when it opens. Closed by default, as on the website.
 */
export function InsertSection(p: {
  testID: string;
  icon: readonly string[];
  tone: 'purple' | 'blue' | 'green';
  title: string;
  sub: string;
  children: ReactNode;
}) {
  const th = useTheme();
  const [open, setOpen] = useState(false);
  const color = p.tone === 'purple' ? th.purple : p.tone === 'blue' ? th.blue : th.green;
  const soft = p.tone === 'purple' ? th.purpleSoft : p.tone === 'blue' ? th.blueSoft : th.greenSoft;
  return (
    <View
      testID={p.testID}
      style={{
        backgroundColor: th.surface,
        borderRadius: th.radiusCard,
        borderWidth: 0.5,
        borderColor: th.hairline,
        overflow: 'hidden',
      }}
    >
      <Pressable
        testID={`${p.testID}-head`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 15,
          paddingHorizontal: 16,
          backgroundColor: pressed ? th.surface2 : 'transparent',
        })}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: soft,
          }}
        >
          <Icon d={[...p.icon]} size={20} color={color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: th.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.16 }}>
            {p.title}
          </Text>
          <Text numberOfLines={1} style={{ color: th.text2, fontSize: 13, marginTop: 2 }}>
            {p.sub}
          </Text>
        </View>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon d="m9 6 6 6-6 6" size={18} color={th.text3} width={2.4} />
        </View>
      </Pressable>
      {open ? (
        <View style={{ paddingTop: 2, paddingHorizontal: 16, paddingBottom: 18 }}>
          {p.children}
        </View>
      ) : null}
    </View>
  );
}

/** A choice pill of the panel (.fcai-chip): blue when chosen. */
export function PanelChip(p: { testID: string; label: string; on: boolean; onPress: () => void }) {
  const th = useTheme();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityState={{ selected: p.on }}
      onPress={p.onPress}
      style={({ pressed }) => ({
        paddingVertical: 9,
        paddingHorizontal: 14,
        borderRadius: 99,
        backgroundColor: p.on ? th.blue : th.surface2,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Text style={{ color: p.on ? '#fff' : th.text, fontSize: 14, fontWeight: '600' }}>
        {p.label}
      </Text>
    </Pressable>
  );
}

/** A note under a panel's button (.fcai-nota): grey, green when done, red for an error. */
export function PanelNote(p: { testID: string; text: string; kind?: 'ok' | 'err' }) {
  const th = useTheme();
  return (
    <Text
      testID={p.testID}
      style={{
        fontSize: 12.5,
        lineHeight: 18,
        marginTop: 8,
        color: p.kind === 'err' ? th.red : p.kind === 'ok' ? th.green : th.text2,
      }}
    >
      {p.text}
    </Text>
  );
}
