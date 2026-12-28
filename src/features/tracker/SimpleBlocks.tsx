import { useState } from 'react';
import { Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { uuidv7 } from 'uuidv7';

import { PjGlyph } from '@/features/projects/PjLook';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import {
  MAX_COLS,
  MAX_ROWS,
  checklistData,
  counterConfig,
  counterData,
  noteData,
  progressConfig,
  tableConfig,
  tableData,
  type Block,
} from './blocks';
import { cellKey, colName, columnSum, evaluate } from './formula';
import { useTk } from './look';
import { Btn, Check, Field, Hint, Lab, TkGlyph } from './parts';
import { showCell, stretch, tableLook } from './tableLook';

export interface BlockProps {
  block: Block;
  /** every block of the tracker (a bar can read a counter) */
  all: Block[];
  onSave: (change: { title?: string; config?: object; data?: object }) => void;
  /** the block has been touched: the commands that change it are there */
  open: boolean;
  onOpen: (on: boolean) => void;
}

const num = { fontVariant: ['tabular-nums' as const] };
const ROW_H = 37;
/** the column of the row numbers, when the table is being changed */
const ROWN_W = 32;

/** A cell: at rest it shows the result, while it is written what was written (the formula too). */
function Cell({
  value,
  shown,
  width,
  left,
  head,
  bold,
  line,
  onFocus,
  onCommit,
  testID,
}: {
  value: string;
  shown: string;
  width: number;
  left: boolean;
  head: boolean;
  bold: boolean;
  line: boolean;
  onFocus: () => void;
  onCommit: (v: string) => void;
  testID: string;
}) {
  const c = useTk();
  const [draft, setDraft] = useState<string | null>(null);
  const writing = draft !== null;
  return (
    <View
      style={{ width, height: ROW_H, borderBottomWidth: line ? 1 : 0, borderBottomColor: c.row }}
    >
      <TextInput
        testID={testID}
        value={draft ?? shown}
        onFocus={() => {
          setDraft(value);
          onFocus();
        }}
        onChangeText={setDraft}
        onBlur={() => {
          if (draft !== null && draft !== value) onCommit(draft);
          setDraft(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        selectTextOnFocus
        returnKeyType="done"
        maxFontSizeMultiplier={1.2}
        style={[
          num,
          {
            flex: 1,
            padding: 0,
            paddingLeft: writing || !left ? 8 : 0,
            paddingRight: writing ? 8 : 0,
            borderRadius: writing ? 10 : 0,
            backgroundColor: writing ? c.btn : 'transparent',
            color: !writing && shown.startsWith('#') ? c.red : head && !writing ? c.t3 : c.t,
            fontSize: head && !writing ? 13 : 16,
            fontWeight: head && !writing ? '600' : bold ? '700' : '400',
            textAlign: writing || left ? 'left' : 'right',
          },
        ]}
      />
    </View>
  );
}

/**
 * The table. At rest only what is written, between thin lines: the first row of words is a heading, the total is where something adds
 * up. Touching a cell brings the letters, the row numbers and the commands.
 */
export function TableBlock({ block, onSave, open, onOpen }: BlockProps) {
  const c = useTk();
  const { t } = useTranslation();
  const page = useWindowDimensions().width;
  const cfg = tableConfig(block.config);
  const { cells } = tableData(block.data);
  const values = evaluate(cells);
  const look = tableLook(cells, values, cfg.cols, cfg.rows);
  const widths = stretch(look.widths, Math.min(page, 760) - 40 - (open ? ROWN_W : 0));
  const save = (nextCells: typeof cells, nextCfg = cfg) =>
    onSave({ config: nextCfg, data: { cells: nextCells } });

  const setCell = (key: string, v: string) => {
    const next = { ...cells };
    if (v === '') delete next[key];
    else next[key] = v;
    save(next);
  };
  const dropOutside = (cols: number, rows: number) => {
    const next: typeof cells = {};
    for (const [k, v] of Object.entries(cells)) {
      const m = /^([A-Z]+)(\d+)$/.exec(k);
      if (!m) continue;
      let n = 0;
      for (const ch of m[1] as string) n = n * 26 + (ch.charCodeAt(0) - 64);
      if (n - 1 < cols && Number(m[2]) <= rows) next[k] = v;
    }
    return next;
  };
  const resize = (cols: number, rows: number) => {
    const n = Math.min(MAX_COLS, Math.max(1, cols));
    const r = Math.min(MAX_ROWS, Math.max(1, rows));
    if (n === cfg.cols && r === cfg.rows) return;
    save(dropOutside(n, r), { ...cfg, cols: n, rows: r });
  };
  const total = look.sums.some(Boolean) && (open || !look.closed);
  const cols = Array.from({ length: cfg.cols }, (_, i) => i);
  const small = (text: string | number, width: number, key?: number) => (
    <Text
      key={key}
      style={{ width, color: c.t3, fontSize: 11.5, fontWeight: '600', textAlign: 'center' }}
    >
      {text}
    </Text>
  );
  return (
    <View style={{ gap: 10 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ paddingHorizontal: 20 }}
      >
        <View>
          {open ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', height: 26 }}>
              <View style={{ width: ROWN_W }} />
              {cols.map((i) => small(colName(i), widths[i]!, i))}
            </View>
          ) : null}
          {Array.from({ length: cfg.rows }, (_, r) => (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center' }}>
              {open ? small(r + 1, ROWN_W) : null}
              {cols.map((i) => {
                const key = cellKey(i, r);
                return (
                  <Cell
                    key={`${key}:${cells[key] ?? ''}`}
                    testID={`tr-cell-${key}`}
                    value={cells[key] ?? ''}
                    shown={showCell(values[key])}
                    width={widths[i]!}
                    left={i === 0}
                    head={look.head && r === 0}
                    bold={look.closed && r === look.last}
                    line={r < cfg.rows - 1 || total}
                    onFocus={() => onOpen(true)}
                    onCommit={(v) => setCell(key, v)}
                  />
                );
              })}
            </View>
          ))}
          {total ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', height: ROW_H }}>
              {open ? small('Σ', ROWN_W) : null}
              {cols.map((i) => (
                <Text
                  key={i}
                  testID={`tr-total-${colName(i)}`}
                  numberOfLines={1}
                  style={[
                    num,
                    {
                      width: widths[i],
                      paddingLeft: i ? 8 : 0,
                      color: c.t,
                      fontSize: 16,
                      fontWeight: '700',
                      textAlign: i ? 'right' : 'left',
                    },
                  ]}
                >
                  {i === 0 && !look.sums[0]
                    ? t('tracker.t_total')
                    : look.sums[i]
                      ? showCell(columnSum(values, i, cfg.rows))
                      : ''}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
      {open ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Btn
              small
              label={t('tracker.t_add_row')}
              onPress={() => resize(cfg.cols, cfg.rows + 1)}
              testID="tr-add-row"
            />
            <Btn
              small
              label={t('tracker.t_add_col')}
              onPress={() => resize(cfg.cols + 1, cfg.rows)}
              testID="tr-add-col"
            />
            <Btn
              small
              label={t('tracker.t_del_row')}
              onPress={() => resize(cfg.cols, cfg.rows - 1)}
              testID="tr-del-row"
            />
            <Btn
              small
              label={t('tracker.t_del_col')}
              onPress={() => resize(cfg.cols - 1, cfg.rows)}
              testID="tr-del-col"
            />
          </View>
          <Hint>{t('tracker.t_hint')}</Hint>
        </>
      ) : null}
    </View>
  );
}

const fmtNum = (n: number) => String(Math.round(n * 1e4) / 1e4);
const readNum = (s: string) => Number(s.replace(',', '.'));

/** A number that goes up and down; a tap on it opens its step and its unit. */
export function CounterBlock({ block, onSave, open, onOpen }: BlockProps) {
  const c = useTk();
  const { t } = useTranslation();
  const cfg = counterConfig(block.config);
  const { value } = counterData(block.data);
  const go = (d: number) => onSave({ data: { value: Math.round((value + d) * 1e4) / 1e4 } });
  const round = (icon: 'counter' | 'minus', label: string, d: number, id: string) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        haptic.tap();
        go(d);
      }}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: d > 0 ? c.full : c.btn,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <TkGlyph name={icon} color={d > 0 ? '#fff' : c.t} size={19} width={2.6} />
    </Pressable>
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {round('minus', t('tracker.c_minus'), -cfg.step, 'tr-counter-minus')}
        <Pressable
          testID="tr-counter-open"
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => onOpen(!open)}
          style={{ flex: 1, alignItems: 'center', gap: 3 }}
        >
          <Text
            testID="tr-counter-value"
            numberOfLines={1}
            style={[
              num,
              { color: c.t, fontSize: 46, lineHeight: 50, fontWeight: '700', letterSpacing: -2.3 },
            ]}
          >
            {fmtNum(value)}
          </Text>
          <Text style={{ color: c.t3, fontSize: 12.5 }}>
            {`${cfg.unit ? `${cfg.unit}, ` : ''}${t('tracker.step_n', { n: fmtNum(cfg.step) })}`}
          </Text>
        </Pressable>
        {round('counter', t('tracker.c_plus'), cfg.step, 'tr-counter-plus')}
      </View>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Field
            key={`u:${cfg.unit}`}
            testID="tr-counter-unit"
            label={t('tracker.c_unit_ph')}
            width={180}
            defaultValue={cfg.unit}
            returnKeyType="done"
            onEndEditing={(e) => {
              const unit = e.nativeEvent.text.trim().slice(0, 20);
              if (unit !== cfg.unit) onSave({ config: { ...cfg, unit } });
            }}
          />
          <Field
            key={`s:${cfg.step}`}
            testID="tr-counter-step"
            label={t('tracker.c_step')}
            width={104}
            defaultValue={fmtNum(cfg.step)}
            keyboardType="decimal-pad"
            onEndEditing={(e) => {
              const n = readNum(e.nativeEvent.text);
              if (Number.isFinite(n) && n > 0 && n !== cfg.step)
                onSave({ config: { ...cfg, step: n } });
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** A bar towards a goal: the number is written by hand, or comes from a counter. */
export function ProgressBlock({ block, all, onSave, open, onOpen }: BlockProps) {
  const c = useTk();
  const { t } = useTranslation();
  const cfg = progressConfig(block.config);
  const counters = all.filter((b) => b.kind === 'counter');
  const source = cfg.source ? counters.find((b) => b.uuid === cfg.source) : undefined;
  const value = source ? counterData(source.data).value : counterData(block.data).value;
  const ratio = Math.max(0, Math.min(1, value / cfg.goal));
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}
      >
        <Text
          testID="tr-progress-text"
          style={[num, { flex: 1, color: c.t, fontSize: 16, fontWeight: '600' }]}
        >
          {t('tracker.p_of', { a: fmtNum(value), b: fmtNum(cfg.goal) })}
          {cfg.unit ? ` ${cfg.unit}` : ''}
        </Text>
        <Text style={[num, { color: c.t3, fontSize: 14, fontWeight: '500' }]}>
          {Math.round(ratio * 100)}%
        </Text>
      </View>
      <View
        style={{
          height: 8,
          marginVertical: -2,
          borderRadius: 4,
          backgroundColor: c.soft,
          overflow: 'hidden',
        }}
      >
        <View
          testID="tr-progress-bar"
          style={{
            width: `${ratio * 100}%`,
            height: '100%',
            borderRadius: 4,
            backgroundColor: c.accent,
          }}
        />
      </View>
      <Pressable
        testID="tr-progress-open"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => onOpen(!open)}
        style={{ alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' }}
      >
        <Text style={{ color: c.t3, fontSize: 12.5 }}>
          {source
            ? t('tracker.from_counter', { c: source.title || t('tracker.k_counter') })
            : t('tracker.p_by_hand')}
        </Text>
      </Pressable>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Field
            key={`g:${cfg.goal}`}
            testID="tr-progress-goal"
            label={t('tracker.p_goal')}
            width={104}
            defaultValue={fmtNum(cfg.goal)}
            keyboardType="decimal-pad"
            onEndEditing={(e) => {
              const n = readNum(e.nativeEvent.text);
              if (Number.isFinite(n) && n > 0 && n !== cfg.goal)
                onSave({ config: { ...cfg, goal: n } });
            }}
          />
          <Field
            key={`u:${cfg.unit}`}
            testID="tr-progress-unit"
            label={t('tracker.c_unit_ph')}
            width={104}
            defaultValue={cfg.unit}
            returnKeyType="done"
            onEndEditing={(e) => {
              const unit = e.nativeEvent.text.trim().slice(0, 20);
              if (unit !== cfg.unit) onSave({ config: { ...cfg, unit } });
            }}
          />
          {!source ? (
            <Field
              key={`v:${value}`}
              testID="tr-progress-value"
              label={t('tracker.p_done')}
              width={104}
              defaultValue={fmtNum(value)}
              keyboardType="decimal-pad"
              onEndEditing={(e) => {
                const n = readNum(e.nativeEvent.text);
                if (Number.isFinite(n) && n !== value) onSave({ data: { value: n } });
              }}
            />
          ) : null}
        </View>
      ) : null}
      {open && counters.length ? (
        <View style={{ gap: 6 }}>
          <Lab>{t('tracker.p_source')}</Lab>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Btn
              small
              label={t('tracker.p_by_hand')}
              tone={cfg.source ? 'plain' : 'primary'}
              onPress={() => onSave({ config: { ...cfg, source: null } })}
              testID="tr-progress-src-none"
            />
            {counters.map((x) => (
              <Btn
                key={x.uuid}
                small
                label={x.title || t('tracker.k_counter')}
                tone={cfg.source === x.uuid ? 'primary' : 'plain'}
                onPress={() => onSave({ config: { ...cfg, source: x.uuid } })}
                testID={`tr-progress-src-${x.uuid}`}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Things to tick, one under the other; the last line writes a new one. */
export function ChecklistBlock({ block, onSave }: BlockProps) {
  const c = useTk();
  const { t } = useTranslation();
  const { items } = checklistData(block.data);
  const [text, setText] = useState('');
  const add = () => {
    const v = text.trim().slice(0, 200);
    if (!v || items.length >= 500) return;
    setText('');
    onSave({ data: { items: [...items, { id: uuidv7(), text: v, done: false }] } });
  };
  return (
    <View>
      {items.map((it) => (
        <View
          key={it.id}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderBottomWidth: 1,
            borderBottomColor: c.row,
          }}
        >
          <View style={{ flex: 1 }}>
            <Check
              testID={`tr-item-${it.id}`}
              on={it.done}
              fade
              label={it.text}
              onChange={(v) =>
                onSave({
                  data: { items: items.map((x) => (x.id === it.id ? { ...x, done: v } : x)) },
                })
              }
            />
          </View>
          <Pressable
            testID={`tr-item-remove-${it.id}`}
            accessibilityRole="button"
            accessibilityLabel={t('tracker.l_remove_item')}
            hitSlop={{ left: 6, right: 6 }}
            onPress={() => onSave({ data: { items: items.filter((x) => x.id !== it.id) } })}
            style={{
              width: 36,
              height: 40,
              marginRight: -9,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0.55,
            }}
          >
            <TkGlyph name="close" color={c.t3} size={15} width={2.2} />
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 41 }}>
        <PjGlyph name="plus" color={c.link} size={19} width={2} />
        <TextInput
          testID="tr-item-new"
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          onBlur={add}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={t('tracker.l_add_ph')}
          placeholderTextColor={c.t3}
          style={{ flex: 1, minHeight: 41, padding: 0, color: c.t, fontSize: 16 }}
        />
      </View>
    </View>
  );
}

/** Free text. */
export function NoteBlock({ block, onSave }: BlockProps) {
  const c = useTk();
  const { t } = useTranslation();
  const { text } = noteData(block.data);
  return (
    <TextInput
      key={`n:${text.length}:${text.slice(-8)}`}
      testID="tr-note"
      defaultValue={text}
      multiline
      scrollEnabled={false}
      placeholder={t('tracker.n_ph')}
      placeholderTextColor={c.t3}
      onEndEditing={(e) => {
        const v = e.nativeEvent.text.slice(0, 20000);
        if (v !== text) onSave({ data: { text: v } });
      }}
      style={{
        minHeight: 60,
        padding: 0,
        color: c.t,
        fontSize: 16,
        lineHeight: 23,
        textAlignVertical: 'top',
      }}
    />
  );
}
