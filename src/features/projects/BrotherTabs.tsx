import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import type { Project } from './logic';
import type { Pj } from './PjLook';

/** The brothers of a project, their names in a line at the top of its page: the one looked at is lit, with its colour under it. */
export function BrotherTabs({
  row,
  at,
  onPick,
  c,
}: {
  row: Project[];
  at: number;
  onPick: (i: number) => void;
  c: Pj;
}) {
  const { t } = useTranslation();
  const line = useRef<ScrollViewInstance>(null);
  const room = useRef(0);
  const places = useRef(new Map<string, { x: number; w: number }>());
  const id = row[at]?.uuid ?? '';
  /** the one looked at goes in the middle, as much as it can */
  const show = (animated: boolean) => {
    const p = places.current.get(id);
    if (p && room.current)
      line.current?.scrollTo({ x: Math.max(0, p.x - (room.current - p.w) / 2), animated });
  };
  useEffect(() => {
    show(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <ScrollView
      ref={line}
      testID="proj-tabs"
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityRole="tablist"
      accessibilityLabel={t('prima.fratelli')}
      onLayout={(e) => {
        room.current = e.nativeEvent.layout.width;
        show(false);
      }}
      style={{ flexGrow: 0, marginBottom: 8 }}
      contentContainerStyle={{ gap: 20, paddingHorizontal: 20 }}
    >
      {row.map((r, i) => {
        const on = i === at;
        return (
          <Pressable
            key={r.uuid}
            testID={`proj-brother-${i}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 4, bottom: 6, left: 8, right: 8 }}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              places.current.set(r.uuid, { x, w: width });
              if (on) show(false);
            }}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onPick(i);
            }}
            style={{ maxWidth: 220, paddingTop: 8, paddingBottom: 9 }}
          >
            <Text
              numberOfLines={1}
              style={{ color: on ? c.t : c.t3, fontSize: 16, lineHeight: 20, fontWeight: '700' }}
            >
              {r.name}
            </Text>
            {on ? (
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 2.5,
                  borderRadius: 2,
                  backgroundColor: r.color,
                }}
              />
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
