import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { Switch } from '@/ui/Switch';

import { hm, I, N, nextStep, wordColor } from '../calModel';
import { addDays } from '../days';
import { useCal } from './api';
import { DayBar, DayTag } from './DayBar';
import { DatesOn, datesOn } from './DateWindow';
import { Flag, RED, useCl } from './look';
import { Choice, Go, Head, Ic, Link, Nothing, Pill, Row, Segment, Step } from './parts';
import { askAndroid, isoOf, noon, Picker } from './pickers';

/* ---------------- today ---------------- */

/** What is still to do today, and what was left behind yesterday. */
export function TodayWindow() {
  const { model, act, words, back, show, start } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const list = model.todo();
  const sum = (f: 'goal' | 'done' | 'left') => list.reduce((n, x) => n + x[f], 0);
  const left = sum('left');
  return (
    <View testID="cal-today">
      <Head
        title={
          !list.length
            ? t('cal.oggi_niente')
            : left
              ? t('cal.resta_oggi', { h: hm(left) })
              : t('cal.oggi_fatto')
        }
        sub={list.length ? t('cal.oggi_x_di_y', { a: hm(sum('done')), b: hm(sum('goal')) }) : ''}
        button={t('cal.fatto')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        {list.map((x, i) => (
          <Row
            key={x.project}
            first={!i}
            testID={`cal-today-${x.project}`}
            name={x.pen.name}
            sub={model.where(x.project)}
            color={wordColor(x.pen.own, c.dark)}
            faded={!x.left}
            onPress={() => show(x.project, model.today)}
          >
            <Text
              style={{ color: c.t, fontSize: 16, fontWeight: '700', opacity: x.left ? 1 : 0.5 }}
            >
              {hm(x.left || x.goal)}
            </Text>
            {x.left ? (
              <Go
                testID={`cal-today-go-${x.project}`}
                color={x.pen.own}
                label={t('cal.avvia', { n: x.pen.name })}
                onPress={() => start(x.project, x.left)}
              />
            ) : (
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: `${x.pen.own}8C`,
                }}
              >
                <Ic name="ok" size={18} width={3} color="#fff" />
              </View>
            )}
          </Row>
        ))}
      </View>
      {model.data.skipped.map((s) => {
        const p = model.pens.get(s.project);
        if (!p) return null;
        const day =
          s.to === null
            ? ''
            : N(s.to) === model.today
              ? t('cal.oggi_stesso')
              : words.write(N(s.to), { weekday: 'long' });
        return (
          <View
            key={s.project}
            testID={`cal-skipped-${s.project}`}
            style={{ marginTop: 8, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}
          >
            <Text style={{ color: c.t2, fontSize: 14.5, lineHeight: 20 }}>
              {t('cal.saltato', { h: hm(s.missing) })}{' '}
              <Text style={{ color: c.t, fontWeight: '700' }}>{p.name}</Text>.{' '}
              {day ? t('cal.c_posto', { d: day }) : ''}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {s.to ? (
                <Pill
                  blue
                  testID={`cal-move-${s.project}`}
                  label={t('cal.sposta_a', { d: day })}
                  onPress={() => act.skipped(s.project, s.to)}
                />
              ) : null}
              <Pill
                testID={`cal-leave-${s.project}`}
                label={t('cal.lascia')}
                onPress={() => act.skipped(s.project, null)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* ---------------- one day ---------------- */

const MOST_FREE = 960;

/** A day: what there is on it, with the minutes one can change, the dates, and the free hours of that day. */
export function DayWindow({ day }: { day: number }) {
  const { model, act, words, sel, back, open, start, say } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const past = day < model.today;
  const agenda = model.agenda(day);
  // the lines stay in their place while the minutes change
  const [order, setOrder] = useState(() => agenda.map((x) => x.id));
  const fresh = agenda.filter((x) => !order.includes(x.id)).map((x) => x.id);
  if (fresh.length) setOrder([...order, ...fresh]);
  const rows = order.flatMap((id) => agenda.find((x) => x.id === id) ?? []);
  const used = agenda.reduce((n, x) => n + x.minutes, 0);
  const free = model.freeOn(day);
  const busy = model.busyOn(day);
  const own = model.data.settings.overrides[I(day)] !== undefined;
  const rest = !past && model.rest.has(day);
  const dates = datesOn(model, day);
  // a day gone by, and today, show what was done of the plan; a day with no plan kept only what was done
  const now = day === model.today;
  const compare = day <= model.today ? model.dayRows(day) : [];
  const planned = compare.reduce((n, x) => n + x.plan, 0);
  const bars = now || (past && planned > 0);
  const scale = Math.max(1, ...compare.map((x) => Math.max(x.plan, x.done)));
  const doneAll = model.doneOn(day);
  const lines = bars
    ? [
        ...(now ? rows.map((x) => x.id) : compare.map((x) => x.id)),
        ...(now ? compare.filter((x) => !order.includes(x.id)).map((x) => x.id) : []),
      ]
    : rows.map((x) => x.id);

  /** who shares the day changes its part of it; the others have their own minutes */
  const setMinutes = (id: string, m: number) => {
    if (!model.sharesOn(id, day)) {
      act.minutes(id, day, m);
      return;
    }
    const s = model.sharesFor(id, day, m);
    if (s) act.times((x) => ({ ...x, s }));
    else say(t('cal.giorno_pieno'));
  };
  const less = (id: string, now: number) => {
    const m = nextStep(now, -1);
    if (m > 0) {
      setMinutes(id, m);
      return;
    }
    // what repeats cannot be taken away from one day here
    if (model.repeatsOn(id, day)) {
      say(t('cal.si_ripete', { n: model.pen(id).name }));
      return;
    }
    if (!act.mark(id, [day], false)) act.minutes(id, day, null);
  };
  // a project can be made in the selector: by then the calendar has been read again
  const put = useRef<(id: string) => void>(() => undefined);
  useEffect(() => {
    put.current = (id) => {
      act.mark(id, [day], true);
      // it takes a part of the time there is; if there is none it gets some of its own
      const above = model.line(id).some((x) => model.left(x));
      if (!above && model.poolOn(model.parent(id), day, id) < 5) act.minutes(id, day, 30);
    };
  });
  const add = () => open({ kind: 'pick', onPick: (id) => id && put.current(id) });

  let n = dates;
  const first = () => n++ === 0;
  return (
    <View testID="cal-day">
      <Head
        title={words.day(day)}
        sub={
          bars && !rest && (planned || doneAll)
            ? t('cal.fatto_previsto', { a: hm(doneAll), b: hm(planned) })
            : past
              ? used
                ? t('cal.fatte', { h: hm(used) })
                : ''
              : rest
                ? t('cal.giorno_riposo')
                : t('cal.di_liberi', { a: hm(Math.max(0, free - used)), b: hm(free) }) +
                  (model.light.has(day) ? `, ${t('cal.riposo_rip')}` : '')
        }
        button={t('cal.fatto')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        <DatesOn day={day} project={sel} />
        {lines.map((id) => {
          const p = model.pen(id);
          const x = rows.find((r) => r.id === id);
          const row = bars ? compare.find((r) => r.id === id) : undefined;
          // of today one changes what is planned; the rest is only read
          const change = !past && x;
          const line = first();
          const inner = (
            <Row
              first={row ? true : line}
              name={p.name}
              color={wordColor(p.color, c.dark)}
              sub={model.where(id)}
            >
              {change ? (
                <>
                  <Step
                    testID={`cal-min-${id}`}
                    text={x.minutes ? hm(x.minutes) : '–'}
                    onLess={() => less(id, x.minutes)}
                    onMore={() => setMinutes(id, nextStep(x.minutes, 1))}
                  />
                  {now ? (
                    <Go
                      testID={`cal-day-go-${id}`}
                      color={p.color}
                      label={t('cal.avvia', { n: p.name })}
                      onPress={() => start(id, x.minutes)}
                    />
                  ) : null}
                </>
              ) : row ? (
                <DayTag row={row} color={p.color} />
              ) : (
                <Text style={{ color: c.t, fontSize: 16, fontWeight: '700' }}>
                  {hm(x?.minutes ?? 0)}
                </Text>
              )}
            </Row>
          );
          if (!row) return <View key={id}>{inner}</View>;
          return (
            <View
              key={id}
              testID={`cal-line-${id}`}
              style={{ borderTopWidth: line ? 0 : 1, borderTopColor: c.line, paddingBottom: 9 }}
            >
              {inner}
              <DayBar row={row} color={p.color} scale={scale} />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <Text style={{ color: c.t2, fontSize: 12.5, fontWeight: '500' }}>
                  {row.plan
                    ? t('cal.fatto_previsto', { a: hm(row.done), b: hm(row.plan) })
                    : t('cal.fatte', { h: hm(row.done) })}
                </Text>
                {change ? <DayTag row={row} color={p.color} /> : null}
              </View>
            </View>
          );
        })}
        {rest ? (
          <Nothing>{t('cal.giorno_riposo_s')}</Nothing>
        ) : n === 0 ? (
          <Nothing>{t('cal.nulla_giorno')}</Nothing>
        ) : null}
      </View>
      {past ? null : (
        <>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 4,
              paddingVertical: 4,
              borderTopWidth: 1,
              borderTopColor: c.line,
            }}
          >
            {rest ? (
              <View />
            ) : (
              <Link
                testID="cal-day-add"
                icon="plus"
                label={t('cal.aggiungi_p')}
                size={15.5}
                weight="600"
                onPress={add}
              />
            )}
            <Link
              testID="cal-day-date"
              icon="flag"
              iconColor={RED}
              label={t('cal.aggiungi_d')}
              size={15.5}
              weight="600"
              onPress={() => open({ kind: 'date', day, project: sel })}
            />
          </View>
          {rest ? null : (
            <Row
              plain
              name={t('cal.ore_libere')}
              sub={busy && !own ? t('cal.planner_h', { h: hm(busy) }) : ''}
            >
              <Step
                testID="cal-free"
                text={hm(free)}
                onLess={() => act.free(day, Math.max(0, Math.ceil(free / 30) * 30 - 30))}
                onMore={() => act.free(day, Math.min(MOST_FREE, Math.floor(free / 30) * 30 + 30))}
              />
            </Row>
          )}
          <Row plain name={t('cal.giorno_libero')}>
            <Switch
              testID="cal-day-off"
              accessibilityLabel={t('cal.giorno_libero')}
              value={own && free === 0}
              onValueChange={(on) => act.free(day, on ? 0 : null)}
              trackColor={{ true: '#34C759' }}
            />
          </Row>
        </>
      )}
    </View>
  );
}

/** Up to when the ink is looked at. */
export function UntilWindow() {
  const { model, act, words, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const d = model.data;
  const [y, m] = d.today.split('-').map(Number);
  const endOf = (k: number) => isoOf(new Date(y!, m! - 1 + k + 1, 0, 12));
  const chosen = d.untilChosen ? d.until : null;
  /** the next important dates */
  const next = [...model.titles(null)]
    .filter(([day]) => day > model.today)
    .sort((a, b) => a[0] - b[0])
    .slice(0, 5);
  const put = (day: string | null) => {
    act.times((x) => ({ ...x, until: day }));
    back();
  };
  const min = noon(d.today);
  const pick = (x: Date) => {
    if (isoOf(x) >= d.today) put(isoOf(x));
  };
  return (
    <View testID="cal-until">
      <Head
        title={t('cal.fino_t')}
        sub={t('cal.fino_s')}
        button={t('cal.indietro')}
        onButton={back}
      />
      <View style={{ marginTop: 10 }}>
        <Choice
          first
          testID="cal-until-auto"
          name={t('cal.fino_auto')}
          sub={t('cal.fino_auto_s')}
          on={chosen === null}
          onPress={() => put(null)}
        />
        {next.map(([day, e]) => (
          <Choice
            key={day}
            testID={`cal-until-date-${I(day)}`}
            badge={<Flag high={e.high} alone={e.alone} size={42} bg={c.sheet} />}
            name={e.title}
            sub={`${words.date(day)}, ${day - model.today === 1 ? t('cal.manca_uno') : t('cal.mancano', { n: day - model.today })}`}
            on={chosen === I(day)}
            onPress={() => put(I(day))}
          />
        ))}
        {[0, 1].map((k) => (
          <Choice
            key={k}
            testID={`cal-until-month-${k}`}
            name={t(k ? 'cal.fino_mese2' : 'cal.fino_mese')}
            sub={words.date(N(endOf(k)))}
            on={chosen === endOf(k)}
            onPress={() => put(endOf(k))}
          />
        ))}
        <Choice
          testID="cal-until-day"
          name={t('cal.fino_giorno')}
          sub={chosen ? words.date(N(chosen)) : ''}
          onPress={() =>
            Platform.OS === 'android'
              ? askAndroid('date', noon(d.until), pick, min)
              : setOpen(!open)
          }
        />
      </View>
      {open ? (
        <Picker
          testID="cal-until-picker"
          mode="date"
          value={noon(d.until < d.today ? addDays(d.today, 1) : d.until)}
          min={min}
          onChange={pick}
        />
      ) : null}
    </View>
  );
}

/** What is a must, and what can wait. */
export function PriorityWindow() {
  const { model, act, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  return (
    <View testID="cal-priority">
      <Head
        title={t('cal.pm_prima')}
        sub={t('cal.pm_prima_s')}
        button={t('cal.indietro')}
        onButton={back}
      />
      <View style={{ marginTop: 8 }}>
        {model
          .roots()
          .filter((id) => model.left(id) || model.pen(id).week)
          .map((id, i) => {
            const p = model.pen(id);
            return (
              <View
                key={id}
                style={{
                  paddingVertical: 12,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: c.line,
                }}
              >
                <Text
                  style={{ color: wordColor(p.color, c.dark), fontSize: 17, fontWeight: '700' }}
                >
                  {p.name}
                </Text>
                <Segment
                  testID={`cal-prio-${id}`}
                  value={p.prio}
                  items={[
                    { id: 'must', label: t('cal.obbligo') },
                    { id: 'should', label: t('cal.normale') },
                    { id: 'nice', label: t('cal.aspetta') },
                  ]}
                  onChange={(prio) => act.priority(id, prio)}
                />
              </View>
            );
          })}
      </View>
    </View>
  );
}
