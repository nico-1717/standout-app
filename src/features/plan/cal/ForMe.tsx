import { useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { layMonths } from '../calGrid';
import { hm, hoursText, monthOf, N } from '../calModel';
import { useCal } from './api';
import { MonthsDrawn } from './CalBoard';
import { useCl } from './look';
import { Arrow, Choice, Full, Head, Sub } from './parts';

/**
 * «Highlight for me»: the days it would highlight for the hours that have none, to look at before keeping them. If they do not fit it
 * says who, and what one can do.
 */
export function ForMeWindow({ top }: { top: boolean }) {
  const { model, repo, act, words, sel, back, close, open } = useCal();
  const c = useCl();
  // in a window the paper is the window's
  const look = useMemo(() => ({ ...c, bg: c.sheet }), [c]);
  const { t } = useTranslation();
  const width = Math.min(620, useWindowDimensions().width) - 34;
  const only = sel ?? model.root;
  // while another window is over this one nothing is counted: it is done when one comes back
  const [seen, setSeen] = useState(model);
  if (top && seen !== model) setSeen(model);
  const p = useMemo(() => repo.propose(only), [repo, only, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  /** the new days with those of who is above; the ones already highlighted stay */
  const fresh = useMemo(() => {
    const out = new Map<string, Set<number>>();
    for (const [id, l] of p.days)
      if (seen.pens.has(id))
        for (const a of seen.line(id)) {
          const s = out.get(a) ?? new Set<number>();
          for (const d of l) s.add(N(d));
          out.set(a, s);
        }
    return out;
  }, [p, seen]);
  const start = p.first ? monthOf(N(p.first)) : monthOf(model.today);
  const end = p.last ? monthOf(N(p.last)) : start;
  const [moved, setMoved] = useState<number | null>(null);
  const month = Math.max(monthOf(model.today), Math.min(moved ?? start, Math.max(end, start)));
  const quads = useMemo(() => layMonths(width, 1, month, 250), [width, month]);

  const over = (
    <Text style={{ marginBottom: -4, color: c.t2, fontSize: 16, fontWeight: '600' }}>
      {t('cal.pm_titolo')}
    </Text>
  );
  const keep = () => {
    haptic.success();
    act.keep(fresh);
    close();
  };

  if (!fresh.size && !p.short.length)
    return (
      <View testID="cal-forme">
        {over}
        <Head
          title={t('cal.pm_nulla')}
          sub={t('cal.pm_nulla_s')}
          button={t('cal.annulla')}
          onButton={back}
        />
        <Full
          testID="cal-forme-ink"
          label={t('cal.pm_dai')}
          onPress={() => open({ kind: 'ink', of: null })}
        />
      </View>
    );

  const worst = p.short[0];
  const who = worst && model.pens.get(worst.id);
  if (worst && who && p.missing >= 30) {
    const rich = model
      .roots()
      .filter((id) => model.left(id))
      .sort((a, b) => model.left(b) - model.left(a))[0];
    // the date to move: its own, or the first one going up
    const dated =
      model.line(who.id).find((a) => model.pen(a).due !== null || model.pen(a).target !== null) ??
      who.id;
    const d = model.pen(dated);
    return (
      <View testID="cal-forme">
        {over}
        <Head
          title={t('cal.pm_corto', { h: hoursText(p.missing) })}
          color={c.no}
          size={42}
          sub={
            worst.end
              ? t('cal.pm_non_sta', { n: who.name, d: words.date(N(worst.end)) })
              : t('cal.pm_non_sta2', { n: who.name })
          }
          button={t('cal.annulla')}
          onButton={back}
        />
        <View style={{ marginTop: 10 }}>
          <Choice
            first
            testID="cal-forme-time"
            icon="clock"
            name={t('cal.pm_tempo')}
            sub={t('cal.pm_tempo_s')}
            onPress={() => open({ kind: 'free' })}
          />
          {who.end !== null ? (
            <Choice
              testID="cal-forme-date"
              icon="flag"
              name={t('cal.pm_data')}
              sub={`${who.name}, ${words.date(who.end)}`}
              onPress={() =>
                open({
                  kind: 'deadline',
                  id: dated,
                  which: d.due === null && d.target !== null ? 'target' : 'due',
                })
              }
            />
          ) : (
            <Choice
              testID="cal-forme-until"
              icon="flag"
              name={t('cal.fino_t')}
              sub={t('cal.fino', { d: words.date(model.until) })}
              onPress={() => open({ kind: 'until' })}
            />
          )}
          {rich ? (
            <Choice
              testID="cal-forme-ink"
              icon="pencil"
              name={t('cal.pm_ore')}
              sub={t('cal.pm_ore_s', {
                n: model.pen(rich).name,
                h: hoursText(model.left(rich)),
              })}
              onPress={() => open({ kind: 'ink', of: null })}
            />
          ) : null}
          <Choice
            testID="cal-forme-priority"
            icon="list"
            name={t('cal.pm_prima')}
            sub={t('cal.pm_prima_s')}
            onPress={() => open({ kind: 'priority' })}
          />
        </View>
        {fresh.size ? (
          <Full
            grey
            testID="cal-forme-keep"
            icon="star"
            label={t('cal.pm_quel_che')}
            onPress={keep}
          />
        ) : null}
      </View>
    );
  }

  const legend = (only ? [only, ...model.children(only)] : model.roots()).filter((id) =>
    fresh.has(id),
  );
  return (
    <View testID="cal-forme">
      {over}
      <Head
        title={t('cal.ci_sta')}
        color={c.yes}
        size={42}
        sub={
          p.first && p.last
            ? t('cal.pm_da_a', {
                h: hm(p.total),
                a: words.date(N(p.first)),
                b: words.date(N(p.last)),
              })
            : ''
        }
        button={t('cal.annulla')}
        onButton={back}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, marginTop: 4 }}>
        <Text style={{ flex: 1, color: c.t, fontSize: 20, fontWeight: '800', letterSpacing: -0.7 }}>
          {words.month(month)}
        </Text>
        <Arrow
          testID="cal-forme-before"
          to="left"
          off={month <= monthOf(model.today)}
          onPress={() => setMoved(month - 1)}
        />
        <Arrow
          testID="cal-forme-after"
          to="right"
          off={month >= end}
          onPress={() => setMoved(month + 1)}
        />
      </View>
      <MonthsDrawn
        model={model}
        quads={quads}
        view={1}
        sel={sel ?? model.root}
        words={words}
        c={look}
        extra={fresh}
        small
      />
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 12 }}
      >
        {legend.map((id) => (
          <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 4.5,
                backgroundColor: model.pen(id).color,
              }}
            />
            <Text style={{ color: c.t, fontSize: 13.5, fontWeight: '600' }}>
              {model.pen(id).name}
            </Text>
          </View>
        ))}
      </View>
      <Sub>{t('cal.pm_mano')}</Sub>
      <Full testID="cal-forme-keep" icon="star" label={t('cal.pm_tieni')} onPress={keep} />
    </View>
  );
}
