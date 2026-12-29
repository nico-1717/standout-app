import { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { dictationLang } from '@/core/speech/dictation';
import { useDictation } from '@/core/speech/useDictation';
import { BarDockContext, BarDockStore } from '@/features/flashcards/BarDock';
import { RichEditor } from '@/features/flashcards/RichEditor';
import { isLate, localNow, localToday, visibleTasks } from '@/features/tasks/groups';
import type { Task, TasksRepo } from '@/features/tasks/repo';
import { readPhrase } from '@/features/tasks/smart';
import { humanDay, metaLine, quickDates, type DayWords } from '@/features/tasks/todoLogic';
import { Text } from '@/ui/CappedText';
import { DateTimeField } from '@/ui/DateTimeField';
import { haptic } from '@/ui/motion';
import { useAutosave } from '@/ui/useAutosave';
import { WritingScroll } from '@/ui/keyboard';

import { LowSheet } from './LowSheet';
import type { Project } from './logic';
import { tint } from './look';
import { PjIcon } from './PjIcons';
import { PjGlyph, usePj } from './PjLook';

export type NoteTab = 'note' | 'tasks';
/** How many letters a note can have (the website and the server cut after). */
export const NOTE_MAX = 8000;

/**
 * The window of a project's note and tasks, one tap from each other. The note saves itself while it is written; a task is written as
 * it is said («tomorrow at 9»).
 */
export function NoteTasksSheet({
  me,
  tab,
  onTab,
  tasks,
  version,
  saveNote,
  changed,
  onClose,
}: {
  me: Project;
  tab: NoteTab;
  onTab: (t: NoteTab) => void;
  tasks: TasksRepo | null;
  version: number;
  saveNote: (text: string) => void;
  changed: () => void;
  onClose: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const [dock] = useState(() => new BarDockStore());
  useSyncExternalStore(dock.subscribe, dock.getVersion);
  const list = useMemo(() => {
    void version;
    return tasks ? visibleTasks(tasks.ofProject(me.uuid), localToday()) : [];
  }, [tasks, me.uuid, version]);
  const left = list.filter((x) => !x.is_done).length;
  const name = (id: NoteTab, label: string, count?: number) => {
    const on = tab === id;
    return (
      <Pressable
        testID={`note-tab-${id}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          if (on) return;
          haptic.tap();
          onTab(id);
        }}
        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 5 }}
      >
        <Text
          style={{
            color: on ? c.t : c.t3,
            opacity: on ? 1 : 0.75,
            fontSize: 23,
            fontWeight: '800',
            letterSpacing: -0.92,
          }}
        >
          {label}
        </Text>
        {count ? (
          <Text
            style={{
              color: on ? c.t : c.t3,
              opacity: on ? 1 : 0.75,
              fontSize: 13,
              fontWeight: '700',
            }}
          >
            {count}
          </Text>
        ) : null}
      </Pressable>
    );
  };
  return (
    <LowSheet
      testID="note-tasks"
      label={t(tab === 'note' ? 'prima.nota' : 'prima.attivita')}
      least={440}
      onClose={onClose}
    >
      <BarDockContext.Provider value={dock}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 18,
            paddingTop: 8,
            paddingHorizontal: 20,
            paddingBottom: 4,
          }}
        >
          {name('note', t('prima.nota'))}
          {tasks ? name('tasks', t('prima.attivita'), left) : null}
          <View style={{ flex: 1 }} />
          <Pressable
            testID="note-done"
            accessibilityRole="button"
            onPress={onClose}
            style={{ minHeight: 46, justifyContent: 'center' }}
          >
            <Text style={{ color: c.link, fontSize: 16, fontWeight: '700' }}>
              {t('prima.fine')}
            </Text>
          </Pressable>
        </View>
        <WritingScroll
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }}
        >
          {tab === 'note' ? (
            <NotePage key={me.uuid} me={me} save={saveNote} changed={changed} />
          ) : tasks ? (
            <TasksPage me={me} repo={tasks} list={list} changed={changed} />
          ) : null}
        </WritingScroll>
        {tab === 'note' && dock.current() ? (
          <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>{dock.current()}</View>
        ) : null}
      </BarDockContext.Provider>
    </LowSheet>
  );
}

function NotePage({
  me,
  save,
  changed,
}: {
  me: Project;
  save: (text: string) => void;
  changed: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const [first] = useState(me.notes);
  const [note, setNote] = useState<string | null>(null);
  const long = note !== null && note.length > NOTE_MAX;
  useAutosave(note, (text) => {
    // a note is a document: cut in the middle it would break, so over the limit it is not saved
    if (text.length > NOTE_MAX) return;
    save(text);
    changed();
  });
  return (
    <View style={{ paddingTop: 6 }}>
      <RichEditor
        testID="proj-note"
        value={first}
        bare
        autoFocus={!first}
        placeholder={t('progetti.scrivi_nota')}
        onChange={(field) => setNote(field ?? '')}
      />
      {long ? (
        <Text testID="proj-note-long" style={{ marginTop: 8, color: c.red, fontSize: 13 }}>
          {t('progetti.app_nota_troppo_lunga')}
        </Text>
      ) : null}
    </View>
  );
}

/* ---------------- the tasks ---------------- */

const QUICK = {
  oggi: 'todo.tn_oggi',
  domani: 'todo.tn_domani',
  weekend: 'todo.tn_weekend',
  settimana: 'todo.tn_fra_sett',
  senza: 'todo.tn_senza_data',
} as const;

function TasksPage({
  me,
  repo,
  list,
  changed,
}: {
  me: Project;
  repo: TasksRepo;
  list: Task[];
  changed: () => void;
}) {
  const c = usePj();
  const { t, i18n } = useTranslation();
  const today = localToday();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const words: DayWords = {
    today: t('todo.tn_oggi'),
    tomorrow: t('todo.tn_domani'),
    yesterday: t('todo.tn_ieri'),
  };
  const locale = i18n.language || 'it';
  const read = (raw: string) => readPhrase(raw, [], { date: today, time: localNow() });
  const understood = text.trim() ? read(text) : null;
  const pieces = understood
    ? [
        understood.date ? humanDay(understood.date, today, locale, words) : '',
        understood.time ?? '',
        understood.minutes ? `${understood.minutes} min` : '',
      ].filter(Boolean)
    : [];
  const add = (raw: string) => {
    const said = read(raw);
    const title = said.title.trim() || raw.trim();
    if (!title) return;
    repo.create({
      title,
      project_uuid: me.uuid,
      ...(said.date ? { due_date: said.date } : {}),
      ...(said.time ? { due_time: said.time } : {}),
      ...(said.minutes ? { duration_minutes: said.minutes } : {}),
    });
    haptic.tap();
    setText('');
    changed();
  };
  // one sentence said = one task
  const mic = useDictation({
    lang: dictationLang(i18n.language),
    once: true,
    onInterim: setText,
    onFinal: setText,
    onStop: (heard) => add(heard),
  });
  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 50,
          borderBottomWidth: 1,
          borderBottomColor: c.row,
        }}
      >
        <Pressable
          testID="proj-task-add"
          accessibilityRole="button"
          accessibilityLabel={t('comune.aggiungi')}
          onPress={() => add(text)}
          style={{ width: 36, height: 44, justifyContent: 'center' }}
        >
          <PjGlyph name="plus" color={c.link} size={21} width={2.2} />
        </Pressable>
        <TextInput
          testID="proj-task-new"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => add(text)}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={t('prima.scrivi_att')}
          placeholderTextColor={c.t3}
          style={{ flex: 1, minWidth: 0, height: 48, color: c.t, fontSize: 17, fontWeight: '500' }}
        />
        <Pressable
          testID="proj-task-new-mic"
          accessibilityRole="button"
          accessibilityLabel={t('todo.tn_detta')}
          accessibilityState={{ selected: mic.active }}
          onPress={() => (mic.active ? mic.stop() : mic.start())}
          style={{ width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <PjIcon name="mic" color={mic.active ? c.red : c.t3} size={19} width={1.9} />
        </Pressable>
      </View>
      {pieces.length ? (
        <View
          testID="proj-task-understood"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 9 }}
        >
          {pieces.map((x) => (
            <View
              key={x}
              style={{
                paddingHorizontal: 11,
                paddingVertical: 4,
                borderRadius: 12,
                backgroundColor: `${me.color}3D`,
              }}
            >
              <Text style={{ color: c.t, fontSize: 13, fontWeight: '600' }}>{x}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {!list.length ? (
        <Text
          testID="proj-task-empty"
          style={{ paddingVertical: 26, color: c.t3, fontSize: 15, textAlign: 'center' }}
        >
          {t('todo.tn_vuoto_todo')}
        </Text>
      ) : null}
      {list.map((task, i) => (
        <TaskLine
          key={task.uuid}
          task={task}
          color={me.color}
          last={i === list.length - 1}
          open={open === task.uuid}
          when={metaLine(task, today, locale, words)}
          today={today}
          onOpen={(on) => setOpen(on ? task.uuid : null)}
          patch={(x) => {
            repo.update(task.uuid, x);
            changed();
          }}
          remove={() => {
            repo.remove(task.uuid);
            setOpen(null);
            changed();
          }}
        />
      ))}
    </View>
  );
}

/** A task: its circle, its title (a tap opens it: the words, the day, the time, the bin) and when, on the right. */
function TaskLine(p: {
  task: Task;
  color: string;
  last: boolean;
  open: boolean;
  when: string;
  today: string;
  onOpen: (on: boolean) => void;
  patch: (x: Parameters<TasksRepo['update']>[1]) => void;
  remove: () => void;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const { task } = p;
  const done = !!task.is_done;
  const late = isLate(task, p.today, localNow());
  const [title, setTitle] = useState<string | null>(null);
  const commit = () => {
    const next = (title ?? '').trim();
    setTitle(null);
    if (next && next !== task.title) p.patch({ title: next });
  };
  const circle = (
    <Pressable
      testID={`proj-task-tick-${task.uuid}`}
      accessibilityRole="checkbox"
      accessibilityLabel={task.title}
      accessibilityState={{ checked: done }}
      hitSlop={{ top: 12, bottom: 12, left: 10, right: 8 }}
      onPress={() => {
        haptic.select();
        p.patch({ is_done: !done });
      }}
      style={{
        width: 22,
        height: 22,
        marginRight: 14,
        borderRadius: 11,
        borderWidth: done ? 0 : 2,
        borderColor: c.t3,
        backgroundColor: done ? tint(p.color).full : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {done ? <PjGlyph name="ok" color="#fff" size={14} width={3} /> : null}
    </Pressable>
  );
  if (p.open) {
    return (
      <View
        testID={`proj-task-open-${task.uuid}`}
        style={{
          marginVertical: 4,
          marginHorizontal: -10,
          paddingTop: 4,
          paddingHorizontal: 10,
          paddingBottom: 10,
          gap: 8,
          borderRadius: 18,
          backgroundColor: c.btn,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 10 }}>{circle}</View>
          <TextInput
            testID={`proj-task-title-${task.uuid}`}
            autoFocus
            multiline
            submitBehavior="blurAndSubmit"
            value={title ?? task.title}
            onChangeText={setTitle}
            onBlur={commit}
            onSubmitEditing={() => {
              commit();
              p.onOpen(false);
            }}
            style={{ flex: 1, minHeight: 42, paddingTop: 10, color: c.t, fontSize: 16.5 }}
          />
          <Pressable
            testID={`proj-task-remove-${task.uuid}`}
            accessibilityRole="button"
            accessibilityLabel={t('comune.elimina')}
            onPress={p.remove}
            style={{ width: 40, height: 42, alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <PjGlyph name="trash" color={c.red} size={18} width={1.9} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {quickDates(p.today).map((q) => {
            const on = (task.due_date ?? '') === q.date;
            return (
              <Pressable
                key={q.key}
                testID={`proj-task-${q.key}-${task.uuid}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() =>
                  p.patch(q.date ? { due_date: q.date } : { due_date: null, due_time: null })
                }
                style={{
                  minHeight: 34,
                  justifyContent: 'center',
                  paddingHorizontal: 13,
                  borderRadius: 17,
                  backgroundColor: on ? tint(p.color).full : c.pop,
                }}
              >
                <Text style={{ color: on ? '#fff' : c.t2, fontSize: 13.5, fontWeight: '600' }}>
                  {t(QUICK[q.key])}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
          <DateTimeField
            kind="date"
            testID={`proj-task-date-${task.uuid}`}
            value={task.due_date ?? ''}
            fallback={p.today}
            placeholder={t('comune.data')}
            onChange={(v) => p.patch({ due_date: v || null })}
          />
          {task.due_date ? (
            <DateTimeField
              kind="time"
              testID={`proj-task-time-${task.uuid}`}
              value={task.due_time?.slice(0, 5) ?? ''}
              fallback="09:00"
              placeholder={t('comune.ora')}
              clearable
              onChange={(v) => p.patch({ due_time: v || null })}
            />
          ) : null}
        </View>
      </View>
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 47,
        borderBottomWidth: p.last ? 0 : 1,
        borderBottomColor: c.row,
      }}
    >
      {circle}
      <Pressable
        testID={`proj-task-${task.uuid}`}
        accessibilityRole="button"
        onPress={() => p.onOpen(true)}
        style={{
          flex: 1,
          minHeight: 47,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 6,
        }}
      >
        <Text
          style={{
            flex: 1,
            color: c.t,
            opacity: done ? 0.5 : 1,
            fontSize: 16.5,
            fontWeight: '500',
          }}
        >
          {task.title}
        </Text>
        {p.when ? (
          <Text
            style={{
              color: late ? c.red : done ? c.t3 : c.dark ? '#FFB340' : '#C77700',
              fontSize: 13.5,
              fontWeight: '500',
            }}
          >
            {p.when}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}
