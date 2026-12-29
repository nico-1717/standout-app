import { useRef, useState, type ReactElement } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LowSheet } from '@/features/projects/LowSheet';
import { PjGlyph } from '@/features/projects/PjLook';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { WritingScroll } from '@/ui/keyboard';

import { MAX_BLOCKS, checklistData, type Block, type BlockKind } from './blocks';
import { ConnectionBlock, type AiTableFn } from './ConnectionBlock';
import { TrackerColor, useTk } from './look';
import { Lab, TkGlyph, type TkIcon } from './parts';
import type { TrackerRepo } from './repo';
import { ReviewBlock } from './ReviewBlock';
import {
  ChecklistBlock,
  CounterBlock,
  NoteBlock,
  ProgressBlock,
  TableBlock,
  type BlockProps,
} from './SimpleBlocks';
import { templateBlock, type TemplateId } from './templates';

const SIMPLE = ['table', 'counter', 'progress', 'checklist', 'note'] as const;

const BODY: Partial<Record<BlockKind, (p: BlockProps) => ReactElement>> = {
  table: (p) => <TableBlock {...p} />,
  counter: (p) => <CounterBlock {...p} />,
  progress: (p) => <ProgressBlock {...p} />,
  checklist: (p) => <ChecklistBlock {...p} />,
  note: (p) => <NoteBlock {...p} />,
  review: (p) => <ReviewBlock {...p} />,
};

interface TrackerProps {
  repo: TrackerRepo;
  project: string;
  changed: () => void;
  /** «Build it with the AI» of a link: without this function the button is not there */
  aiTable?: AiTableFn;
}

/**
 * The tracker of a project, as on the website: no boxes, the blocks between thin lines in the colour of the project. A block shows
 * the commands that change it only when it is touched; a tap elsewhere puts them away.
 */
export function TrackerTab({ color, ...p }: TrackerProps & { color: string }) {
  return (
    <TrackerColor color={color}>
      <Blocks {...p} />
    </TrackerColor>
  );
}

function Blocks({ repo, project, changed, aiTable }: TrackerProps) {
  const c = useTk();
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  /** the block that shows its commands */
  const [open, setOpen] = useState<string | null>(null);
  const touch = useRef<{ x: number; y: number; block: string | null }>({ x: 0, y: 0, block: null });
  const blocks = repo.blocks(project);
  const full = () => setMsg(t('tracker.full', { n: MAX_BLOCKS }));

  const save = (b: Block, change: { title?: string; config?: object; data?: object }) => {
    if (!repo.update(b.uuid, change)) full();
    changed();
  };
  const add = (kind: BlockKind) => {
    setPicking(false);
    const id = repo.add(
      project,
      kind,
      kind === 'review' || kind === 'connection' ? t(`tracker.k_${kind}`) : '',
    );
    if (id) setMsg(null);
    else full();
    changed();
  };
  /** a block already filled in (Blind 75, the daily challenge): a normal block, to change like the others */
  const addTemplate = (id: TemplateId) => {
    setPicking(false);
    const tpl = templateBlock(id);
    const made = repo.add(project, tpl.kind, t(`tracker.k_${id}`), {
      config: tpl.config,
      data: tpl.data,
    });
    if (made) setMsg(null);
    else full();
    changed();
  };
  const ask = (b: Block) =>
    Alert.alert(t('tracker.remove'), t('tracker.remove_ask'), [
      { text: t('tracker.cancel'), style: 'cancel' },
      {
        text: t('tracker.remove'),
        style: 'destructive',
        onPress: () => {
          repo.remove(b.uuid);
          changed();
        },
      },
    ]);
  const tool = (icon: TkIcon, label: string, id: string, run: () => void) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={() => {
        haptic.tap();
        run();
      }}
      style={({ pressed }) => ({
        width: 36,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <TkGlyph name={icon} color={c.t3} size={18} width={2.3} />
    </Pressable>
  );
  const move = (b: Block, dir: 1 | -1) => {
    repo.move(b.uuid, dir);
    changed();
  };

  const choice = (icon: TkIcon, run: () => void, last?: boolean) => (
    <Pressable
      key={icon}
      testID={`tr-pick-${icon}`}
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        run();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        minHeight: 57,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.row,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Round icon={icon} size={38} glyph={19} />
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <Text style={{ color: c.t, fontSize: 16, fontWeight: '500' }}>
          {t(`tracker.k_${icon as 'table'}`)}
        </Text>
        <Text style={{ color: c.t3, fontSize: 12.5, lineHeight: 17 }}>
          {t(`tracker.d_${icon as 'table'}`)}
        </Text>
      </View>
    </Pressable>
  );

  const pick = picking ? (
    <LowSheet
      testID="tr-pick-sheet"
      label={t('tracker.add_block')}
      onClose={() => setPicking(false)}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          paddingTop: 8,
          paddingHorizontal: 20,
          paddingBottom: 4,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ flex: 1, color: c.t, fontSize: 26, fontWeight: '800', letterSpacing: -1.17 }}
        >
          {t('tracker.add_block')}
        </Text>
        <Pressable
          testID="tr-pick-cancel"
          accessibilityRole="button"
          onPress={() => setPicking(false)}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ color: c.link, fontSize: 16, fontWeight: '600' }}>
            {t('tracker.cancel')}
          </Text>
        </Pressable>
      </View>
      <WritingScroll contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 22 }}>
        {SIMPLE.map((k, i) => choice(k, () => add(k), i === SIMPLE.length - 1))}
        <View style={{ marginTop: 14, marginBottom: 4 }}>
          <Lab>{t('tracker.k_advanced')}</Lab>
        </View>
        {choice('connection', () => add('connection'))}
        {choice('review', () => add('review'))}
        {choice('blind75', () => addTemplate('blind75'))}
        {choice('streak', () => addTemplate('streak'), true)}
      </WritingScroll>
    </LowSheet>
  ) : null;

  if (!blocks.length) {
    return (
      <View
        testID="tracker-tab"
        style={{ alignItems: 'center', paddingTop: 44, paddingBottom: 20 }}
      >
        <Text style={{ color: c.t, fontSize: 24, fontWeight: '800', letterSpacing: -0.96 }}>
          {t('tracker.empty_title')}
        </Text>
        <Text style={{ marginTop: 5, color: c.t3, fontSize: 14, textAlign: 'center' }}>
          {t('tracker.empty_sub')}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            rowGap: 22,
            width: '100%',
            maxWidth: 340,
            marginTop: 26,
          }}
        >
          {([...SIMPLE, 'advanced'] as const).map((k) => (
            <Pressable
              key={k}
              testID={`tr-start-${k}`}
              accessibilityRole="button"
              onPress={() => {
                haptic.tap();
                if (k === 'advanced') setPicking(true);
                else add(k);
              }}
              style={({ pressed }) => ({
                width: '33.33%',
                alignItems: 'center',
                gap: 8,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Round icon={k} size={56} glyph={22} />
              <Text style={{ color: c.t, fontSize: 13, fontWeight: '600' }}>
                {t(`tracker.k_${k}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        {pick}
      </View>
    );
  }

  return (
    <View
      testID="tracker-tab"
      onTouchStart={(e) => {
        touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, block: null };
      }}
      onTouchEnd={(e) => {
        // a tap (not a scroll) outside the open block puts its commands away
        const { x, y, block } = touch.current;
        const still =
          Math.abs(e.nativeEvent.pageX - x) < 8 && Math.abs(e.nativeEvent.pageY - y) < 8;
        if (open && still && block !== open) setOpen((cur) => (cur === open ? null : cur));
      }}
      style={{ marginTop: -14, paddingBottom: 24 }}
    >
      {blocks.map((b, i) => {
        const body = BODY[b.kind];
        const items = b.kind === 'checklist' ? checklistData(b.data).items : [];
        return (
          <View
            key={b.uuid}
            testID={`tr-block-${b.kind}`}
            // the touch comes here first, then to the page above, which reads which block it was
            onTouchEnd={() => {
              touch.current.block = b.uuid;
            }}
            style={{
              paddingTop: 10,
              paddingHorizontal: 20,
              paddingBottom: 15,
              borderBottomWidth: 1,
              borderBottomColor: c.row,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}>
              <TextInput
                key={`t:${b.uuid}:${b.title}`}
                testID={`tr-title-${i}`}
                defaultValue={b.title}
                placeholder={t(`tracker.k_${b.kind}`)}
                placeholderTextColor={c.t}
                maxLength={120}
                returnKeyType="done"
                onEndEditing={(e) => {
                  if (e.nativeEvent.text.trim() !== b.title) save(b, { title: e.nativeEvent.text });
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 40,
                  padding: 0,
                  color: c.t,
                  fontSize: 17,
                  fontWeight: '700',
                  letterSpacing: -0.25,
                }}
              />
              {items.length ? (
                <Text
                  testID="tr-check-count"
                  style={{ paddingHorizontal: 6, color: c.t3, fontSize: 13.5 }}
                >
                  {t('tracker.l_n_of_m', {
                    n: items.filter((x) => x.done).length,
                    m: items.length,
                  })}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', marginRight: -9 }}>
                {i > 0 ? tool('up', t('tracker.move_up'), `tr-up-${i}`, () => move(b, -1)) : null}
                {i < blocks.length - 1
                  ? tool('down', t('tracker.move_down'), `tr-down-${i}`, () => move(b, 1))
                  : null}
                {tool('close', t('tracker.remove'), `tr-remove-${i}`, () => ask(b))}
              </View>
            </View>
            {b.kind === 'connection' ? (
              <ConnectionBlock
                block={b}
                repo={repo}
                project={project}
                changed={changed}
                onSave={(x) => save(b, x)}
                aiTable={aiTable}
              />
            ) : body ? (
              body({
                block: b,
                all: blocks,
                onSave: (x) => save(b, x),
                open: open === b.uuid,
                onOpen: (on) => setOpen(on ? b.uuid : null),
              })
            ) : null}
          </View>
        );
      })}
      {msg ? (
        <Text style={{ marginTop: 12, color: c.red, fontSize: 14, textAlign: 'center' }}>
          {msg}
        </Text>
      ) : null}
      <Pressable
        testID="tr-add-block"
        accessibilityRole="button"
        disabled={blocks.length >= MAX_BLOCKS}
        onPress={() => {
          haptic.tap();
          setPicking(true);
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 9,
          minHeight: 56,
          opacity: blocks.length >= MAX_BLOCKS ? 0.4 : pressed ? 0.6 : 1,
        })}
      >
        <PjGlyph name="plus" color={c.link} size={20} width={2} />
        <Text style={{ color: c.link, fontSize: 16, fontWeight: '600' }}>
          {t('tracker.add_block')}
        </Text>
      </Pressable>
      {pick}
    </View>
  );
}

/** A round icon on a ground of the project's colour. */
function Round({ icon, size, glyph }: { icon: TkIcon; size: number; glyph: number }) {
  const c = useTk();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.soft,
      }}
    >
      <TkGlyph name={icon} color={c.mark} size={glyph} />
    </View>
  );
}
