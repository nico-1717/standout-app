import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Text } from '@/ui/CappedText';
import { Dot, Ic, TextBtn, useThin } from '@/ui/thin';

import { MenuRow, PickCalendar, SheetHead, SoftSwitch } from './HistoryKit';
import {
  applyFilters,
  byProject,
  countFilters,
  lengthText,
  monthStart,
  NO_FILTERS,
  total,
  type Filters,
  type Found,
} from './historyLogic';
import type { SavedView } from './historyPrefs';
import type { Words } from './historyText';
import type { Session } from './logic';

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  const c = useThin();
  return (
    <View style={{ gap: 7, paddingTop: 12, paddingBottom: 4 }}>
      <Text style={{ color: c.t3, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      {children}
    </View>
  );
}

/** The filter («Soft switch»): when, project, length, how; and the door to the saved views. */
export function FilterSheet({
  x,
  f,
  q,
  list,
  scoped,
  saved,
  onChange,
  onMore,
  onViews,
  onDone,
}: {
  x: Words;
  f: Filters;
  q: Found | null;
  /** all the sessions of this history, not filtered */
  list: Session[];
  /** opened from a project: «no project» makes no sense */
  scoped: boolean;
  saved: number;
  onChange: (f: Filters) => void;
  onMore: () => void;
  onViews: () => void;
  onDone: () => void;
}) {
  const c = useThin();
  const { t, today } = x;
  const [month, setMonth] = useState(() => monthStart(f.to || f.from || today));
  const set = (n: Partial<Filters>) => onChange({ ...f, ...n });
  const now = applyFilters(list, f, q, x.projects, today);

  // the numbers beside the projects: with the other filters as they are
  const others = applyFilters(list, { ...f, project: 'all' }, q, x.projects, today);
  let chips = byProject(others, x.byId)
    .filter((g) => g.project)
    .slice(0, 4)
    .map((g) => ({ id: g.project!, n: g.rows.length }));
  const one = f.project !== 'all' && f.project !== 'none' ? f.project : null;
  if (one && !chips.some((g) => g.id === one))
    chips = [
      {
        id: one,
        n: applyFilters(others, { ...NO_FILTERS, project: one }, null, x.projects, today).length,
      },
      ...chips.slice(0, 3),
    ];
  if (!scoped) chips.push({ id: 'none', n: others.filter((s) => !s.project_uuid).length });

  const custom = f.when === 'custom';
  return (
    <View testID="filter-sheet">
      <SheetHead
        left={{
          testID: 'filter-reset',
          label: t('pomodoro.storico_azzera'),
          onPress: () => onChange(NO_FILTERS),
        }}
        title={t('pomodoro.st_filtro')}
        sub={`${x.sessions(now.length)} · ${lengthText(total(now))}`}
        right={{ testID: 'filter-done', label: t('pomodoro.storico_fatto'), onPress: onDone }}
      />
      <Section label={`${t('pomodoro.st_quando')}${custom && f.from ? ` · ${x.when(f)}` : ''}`}>
        <SoftSwitch
          testID="when"
          value={f.when}
          onChange={(when) => set({ when, from: '', to: '' })}
          options={[
            ['today', t('pomodoro.st_oggi')],
            ['week', t('pomodoro.st_settimana')],
            ['month', t('pomodoro.st_mese')],
            ['all', t('pomodoro.st_tutto')],
            ['custom', t('pomodoro.st_scegli_date')],
          ]}
        />
      </Section>
      {custom ? (
        <PickCalendar
          x={x}
          month={month}
          onMonth={setMonth}
          // first tap: from; second: to (or it starts again)
          onDay={(g) => (!f.from || f.to || g < f.from ? set({ from: g, to: '' }) : set({ to: g }))}
          mark={(g) =>
            g === f.from || g === f.to
              ? 'on'
              : f.from && f.to && g > f.from && g < f.to
                ? 'inside'
                : null
          }
        />
      ) : null}
      <Section label={t('pomodoro.storico_progetto')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 22 }}>
          {chips.map(({ id, n }) => {
            const on = f.project === id;
            const uuid = id === 'none' ? null : id;
            return (
              <Pressable
                key={id}
                testID={`filter-project-${id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => set({ project: on ? 'all' : id })}
                style={{ minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Dot color={x.color(uuid)} />
                <Text
                  numberOfLines={1}
                  style={{
                    maxWidth: 200,
                    color: on ? c.t : c.t2,
                    fontSize: 15.5,
                    fontWeight: on ? '800' : '600',
                  }}
                >
                  {x.name(uuid)}
                </Text>
                <Text style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>{n}</Text>
                {on ? (
                  <View
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 6,
                      height: 2,
                      borderRadius: 2,
                      backgroundColor: c.blue,
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
          <TextBtn
            testID="filter-project-more"
            tone="blue"
            size={15.5}
            label={t('pomodoro.st_altri_prog')}
            onPress={onMore}
            style={{ minHeight: 42 }}
          />
        </View>
      </Section>
      <Section label={t('pomodoro.st_lunghezza')}>
        <SoftSwitch
          testID="length"
          value={f.length}
          onChange={(length) => set({ length })}
          options={[
            ['any', t('pomodoro.st_qualsiasi')],
            ['u30', t('pomodoro.st_meno30')],
            ['mid', t('pomodoro.st_30_60')],
            ['o60', t('pomodoro.st_piu60')],
          ]}
        />
      </Section>
      <Section label={t('pomodoro.st_come')}>
        <SoftSwitch
          testID="how"
          value={f.how}
          onChange={(how) => set({ how })}
          options={[
            ['any', t('pomodoro.st_qualsiasi')],
            ['timer', t('pomodoro.st_timer')],
            ['stopwatch', t('pomodoro.st_crono')],
            ['cards', t('pomodoro.st_flash')],
            ['hand', t('pomodoro.st_a_mano')],
          ]}
        />
      </Section>
      <View style={{ height: 8 }} />
      <MenuRow
        testID="filter-views"
        label={t('pomodoro.st_viste')}
        note={saved ? String(saved) : undefined}
        icon="right"
        last
        onPress={onViews}
      />
    </View>
  );
}

const same = (a: Filters, b: Filters) =>
  (Object.keys(NO_FILTERS) as (keyof Filters)[]).every((k) => a[k] === b[k]);

/** The saved views: a tap puts their filters on; with some filters on, one more can be saved. */
export function SavedViewsSheet({
  x,
  f,
  list,
  saved,
  onSaved,
  onUse,
  onBack,
}: {
  x: Words;
  f: Filters;
  list: Session[];
  saved: SavedView[];
  onSaved: (list: SavedView[]) => void;
  onUse: (f: Filters) => void;
  onBack: () => void;
}) {
  const c = useThin();
  const { t, today } = x;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const canSave = countFilters(f) > 0 && !saved.some((v) => same(v.filters, f));
  const save = () => {
    const n = name.trim().slice(0, 40);
    if (!n) return;
    onSaved([...saved.filter((v) => v.name !== n), { name: n, filters: f }]);
    setName('');
  };
  const what = (v: Filters) =>
    [
      v.project === 'all' ? '' : x.name(v.project === 'none' ? null : v.project),
      v.when === 'all' ? '' : x.when(v),
      v.length === 'any' ? '' : x.length(v),
      v.how === 'any' ? '' : x.how(v),
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <View testID="views-sheet">
      <SheetHead
        left={
          saved.length
            ? {
                testID: 'views-edit',
                label: t(editing ? 'pomodoro.storico_fatto' : 'pomodoro.st_modifica'),
                onPress: () => setEditing(!editing),
              }
            : null
        }
        title={t('pomodoro.st_viste')}
        right={{ testID: 'views-done', label: t('pomodoro.storico_fatto'), onPress: onBack }}
      />
      {saved.map((v) => (
        <Pressable
          key={v.name}
          testID={`view-${v.name}`}
          accessibilityRole="button"
          accessibilityState={{ selected: same(v.filters, f) }}
          onPress={() => {
            if (!editing) return onUse(v.filters);
            const left = saved.filter((o) => o !== v);
            onSaved(left);
            if (!left.length) setEditing(false);
          }}
          style={({ pressed }) => ({
            minHeight: 60,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 13,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Dot
            color={
              v.filters.project === 'all' || v.filters.project === 'none'
                ? c.blue
                : x.color(v.filters.project)
            }
          />
          <View style={{ flex: 1, gap: 1 }}>
            <Text numberOfLines={1} style={{ color: c.t, fontSize: 16, fontWeight: '700' }}>
              {v.name}
            </Text>
            <Text numberOfLines={1} style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>
              {what(v.filters)}
            </Text>
          </View>
          {editing ? (
            <Text style={{ color: c.red, fontSize: 15, fontWeight: '600' }}>
              {t('comune.elimina')}
            </Text>
          ) : same(v.filters, f) ? (
            <Ic name="check" color={c.blue} width={2.8} />
          ) : (
            <Text style={{ color: c.t3, fontSize: 14, fontWeight: '600' }}>
              {lengthText(total(applyFilters(list, v.filters, null, x.projects, today)))}
            </Text>
          )}
        </Pressable>
      ))}
      {canSave ? (
        <View style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TextInput
            testID="view-name"
            accessibilityLabel={t('pomodoro.st_vista_nome')}
            value={name}
            onChangeText={setName}
            onSubmitEditing={save}
            maxLength={40}
            returnKeyType="done"
            placeholder={t('pomodoro.st_vista_nome')}
            placeholderTextColor={c.t3}
            style={{ flex: 1, color: c.t, fontSize: 16, fontWeight: '500', paddingVertical: 10 }}
          />
          <TextBtn
            testID="view-save"
            tone="blue"
            label={t('pomodoro.st_salva')}
            disabled={!name.trim()}
            onPress={save}
          />
        </View>
      ) : null}
      {!saved.length && !canSave ? (
        <Text
          style={{
            paddingVertical: 34,
            textAlign: 'center',
            color: c.t2,
            fontSize: 14.5,
            fontWeight: '600',
          }}
        >
          {t('pomodoro.st_viste_vuote')}
        </Text>
      ) : null}
    </View>
  );
}
