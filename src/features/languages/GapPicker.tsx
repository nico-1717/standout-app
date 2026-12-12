import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';

import { gapKeys, gapSpans, keysFromSpans, piecesFromKeys, writeChoice } from './gap';

const TARGET =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8 12h8"/></svg>';

/**
 * Sceglie a mano cosa nascondere in una frase d'esempio: un tasto per parola (e per apostrofo: «I'm» = I ' m).
 * «Automatica» rimette il calcolo del sito (la parola della carta o una sua forma); «Azzera» spegne tutto.
 * `onDone` dà il nuovo `gap_text` ('' = automatica).
 */
export function GapPicker({
  text,
  word,
  gap,
  tag,
  onDone,
  onCancel,
}: {
  text: string;
  word: string;
  gap: string | null;
  tag: string;
  onDone: (gap: string) => void;
  onCancel: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const auto = gapSpans(text, word, null).filter((s) => s.tipo !== 'trattini');
  const [on, setOn] = useState<Set<number>>(() => keysFromSpans(text, gapSpans(text, word, gap)));
  const keys = gapKeys(text);
  const same = (a: { da: number; a: number }[], b: { da: number; a: number }[]) =>
    a.length === b.length && a.every((x, i) => x.da === b[i]!.da && x.a === b[i]!.a);
  const pieces = piecesFromKeys(text, on);
  const isAuto = same(pieces, auto);
  const flip = (k: number) => {
    const next = new Set(on);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setOn(next);
  };
  const btn = (
    id: string,
    label: string,
    onPress: () => void,
    opts?: { disabled?: boolean; primary?: boolean; plain?: boolean },
  ) => (
    <Pressable
      testID={`${tag}-${id}`}
      accessibilityRole="button"
      disabled={opts?.disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        height: 34,
        paddingHorizontal: opts?.plain ? 6 : 14,
        borderRadius: 17,
        justifyContent: 'center',
        backgroundColor: opts?.primary ? th.purple : opts?.plain ? 'transparent' : th.surface,
        borderWidth: opts?.primary || opts?.plain ? 0 : 0.5,
        borderColor: th.hairline2,
        opacity: opts?.disabled ? 0.35 : 1,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text
        style={{
          color: opts?.primary ? '#fff' : opts?.plain ? th.text2 : th.text,
          fontWeight: '800',
          fontSize: 13.5,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  /** the words chosen one after the other join in one purple band (spaces too): in the game they go as one piece */
  const isOn = (k: number | undefined) => k !== undefined && on.has(k);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 10 }}>
        <SvgXml
          xml={TARGET.replace(/COLOR/g, th.purple)}
          width={15}
          height={15}
          style={{ marginTop: 1 }}
        />
        <Text
          style={{ flex: 1, color: th.purple, fontSize: 12.5, lineHeight: 17, fontWeight: '700' }}
        >
          {t('fcv.es_guida2')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
        {keys.map((x, n) => {
          if (x.tasto && x.k !== undefined) {
            const lit = on.has(x.k);
            const prev = keys[n - 1];
            const next = keys[n + 1];
            // the band's ends are round, the inside is square: two keys with a lit space between are one piece
            const joinedBefore =
              lit && !!prev && (prev.tasto ? isOn(prev.k) : isOn(keys[n - 2]?.k));
            const joinedAfter = lit && !!next && (next.tasto ? isOn(next.k) : isOn(keys[n + 2]?.k));
            return (
              <Pressable
                key={n}
                testID={`${tag}-key-${x.k}`}
                accessibilityRole="button"
                accessibilityState={{ selected: lit }}
                onPress={() => flip(x.k!)}
                hitSlop={3}
                style={({ pressed }) => ({
                  height: 32,
                  minWidth: x.apostrofo ? 22 : undefined,
                  paddingHorizontal: x.apostrofo ? 4 : 7,
                  marginHorizontal: x.apostrofo && !lit ? 1 : 0,
                  justifyContent: 'center',
                  alignItems: 'center',
                  borderRadius: 8,
                  borderTopLeftRadius: joinedBefore ? 0 : 8,
                  borderBottomLeftRadius: joinedBefore ? 0 : 8,
                  borderTopRightRadius: joinedAfter ? 0 : 8,
                  borderBottomRightRadius: joinedAfter ? 0 : 8,
                  backgroundColor: lit ? th.purple : th.surface,
                  borderWidth: lit ? 0 : 0.5,
                  borderColor: th.hairline2,
                  transform: [{ scale: pressed ? 0.93 : 1 }],
                })}
              >
                <Text style={{ color: lit ? '#fff' : th.text, fontSize: 17, fontWeight: '600' }}>
                  {x.t}
                </Text>
              </Pressable>
            );
          }
          // what is between two keys (a space, a comma): coloured too when both sides are chosen
          const between = isOn(keys[n - 1]?.k) && isOn(keys[n + 1]?.k);
          return (
            <View
              key={n}
              style={{
                height: 32,
                justifyContent: 'center',
                backgroundColor: between ? th.purple : 'transparent',
              }}
            >
              <Text style={{ color: between ? '#fff' : th.text, fontSize: 17 }}>{x.t}</Text>
            </View>
          );
        })}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 12,
        }}
      >
        {auto.length
          ? btn(
              'auto',
              t('fcv.es_auto_btn'),
              () =>
                setOn(
                  keysFromSpans(
                    text,
                    auto.map((s) => ({ ...s, tipo: 'parola' as const })),
                  ),
                ),
              { disabled: isAuto, plain: true },
            )
          : null}
        {btn('clear', t('fcv.es_azzera'), () => setOn(new Set()), {
          disabled: on.size === 0,
          plain: true,
        })}
        <View style={{ flex: 1 }} />
        {btn('cancel', t('comune.annulla'), onCancel)}
        {btn('done', t('fcv.es_fatto'), () => onDone(isAuto ? '' : writeChoice(text, pieces)), {
          primary: true,
        })}
      </View>
    </View>
  );
}
