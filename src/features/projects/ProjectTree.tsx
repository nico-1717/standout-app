import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { BarScroll, blend, Dot, Ic, TextBtn, useThin, type Thin } from '@/ui/thin';
import { WritingScroll } from '@/ui/keyboard';

import { DEFAULT_PROJECT_COLOR, type Project } from './logic';
import { circleLetter, findProjects, fold, pathNames, pickPrefs, type PickView } from './search';

const byOrder = (a: Project, b: Project) =>
  a.sort_key < b.sort_key ? -1 : a.sort_key > b.sort_key ? 1 : 0;
const colorOf = (p: Project) => p.color || DEFAULT_PROJECT_COLOR;

/** The children of every project, in their order. A project whose father is not in the list is a first-level one. */
export function childrenIndex(all: Project[]): Map<string | null, Project[]> {
  const known = new Set(all.map((p) => p.uuid));
  const kids = new Map<string | null, Project[]>();
  for (const p of all) {
    const up = p.parent_uuid && known.has(p.parent_uuid) ? p.parent_uuid : null;
    kids.set(up, [...(kids.get(up) ?? []), p]);
  }
  for (const list of kids.values()) list.sort(byOrder);
  return kids;
}

/** A project and those above it, from the first level down to it. */
function branchTo(all: Map<string, Project>, uuid: string | null): string[] {
  const out: string[] = [];
  let cur = uuid ? all.get(uuid) : undefined;
  for (let guard = 0; cur && guard < 50; guard++) {
    out.unshift(cur.uuid);
    cur = cur.parent_uuid ? all.get(cur.parent_uuid) : undefined;
  }
  return out;
}

/* ---------------- the pieces ---------------- */

function Star({ on, c, size = 19 }: { on: boolean; c: Thin; size?: number }) {
  return (
    <Ic name="star" color={on ? c.orange : c.t3} fill={on} size={size} width={on ? 1.8 : 1.8} />
  );
}

function StarBtn({ p, c, onStar }: { p: Project; c: Thin; onStar: (p: Project) => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={`project-star-${p.uuid}`}
      accessibilityRole="button"
      accessibilityLabel={t('progetti.ps_preferito')}
      accessibilityState={{ selected: !!p.is_favorite }}
      onPress={() => onStar(p)}
      style={{ width: 36, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <Star on={!!p.is_favorite} c={c} />
    </Pressable>
  );
}

/** Favourites, recent ones and results: the name with its path under it. */
function Row({
  p,
  path,
  on,
  needle,
  last,
  testID,
  c,
  onPick,
  onStar,
}: {
  p: Project;
  path: string;
  on: boolean;
  needle?: string;
  last: boolean;
  testID: string;
  c: Thin;
  onPick: () => void;
  onStar: (p: Project) => void;
}) {
  const at = needle ? fold(p.name).indexOf(needle) : -1;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
      }}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        onPress={onPick}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          opacity: pressed ? 0.55 : 1,
        })}
      >
        <Dot color={colorOf(p)} />
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{ color: c.t, fontSize: 16, fontWeight: on ? '800' : '600' }}
          >
            {at < 0 ? (
              p.name
            ) : (
              <>
                {p.name.slice(0, at)}
                <Text style={{ color: c.blue }}>{p.name.slice(at, at + needle!.length)}</Text>
                {p.name.slice(at + needle!.length)}
              </>
            )}
          </Text>
          {path ? (
            <Text numberOfLines={1} style={{ color: c.t3, fontSize: 12.5, fontWeight: '600' }}>
              {path}
            </Text>
          ) : null}
        </View>
        {on ? <Ic name="check" color={c.blue} size={17} width={2.8} /> : null}
      </Pressable>
      <StarBtn p={p} c={c} onStar={onStar} />
    </View>
  );
}

function Node(p: {
  project: Project;
  root: boolean;
  kids: Map<string | null, Project[]>;
  open: ReadonlySet<string>;
  value: string | null;
  c: Thin;
  onToggle: (uuid: string) => void;
  onPick: (uuid: string) => void;
  onStar: (p: Project) => void;
}) {
  const { c, project } = p;
  const list = p.kids.get(project.uuid) ?? [];
  const isOpen = p.open.has(project.uuid);
  const done = project.status === 'completed';
  const on = p.value === project.uuid;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
        <Pressable
          testID={`project-pick-${project.uuid}`}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          onPress={() => p.onPick(project.uuid)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 44,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 11,
            opacity: pressed ? 0.55 : done ? 0.7 : 1,
          })}
        >
          <Dot color={colorOf(project)} />
          <Text
            numberOfLines={2}
            style={{
              flex: 1,
              paddingVertical: 8,
              fontSize: 16,
              fontWeight: on ? '800' : p.root ? '700' : '600',
              color: on || p.root ? c.t : c.t2,
            }}
          >
            {project.name}
            {done ? <Text style={{ color: c.green, fontWeight: '700' }}> ✓</Text> : null}
          </Text>
          {on ? <Ic name="check" color={c.blue} size={17} width={2.8} /> : null}
        </Pressable>
        {list.length ? (
          <Pressable
            testID={`project-arrow-${project.uuid}`}
            accessibilityRole="button"
            accessibilityLabel={project.name}
            accessibilityState={{ expanded: isOpen }}
            onPress={() => p.onToggle(project.uuid)}
            style={{ width: 38, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ic name={isOpen ? 'down' : 'right'} color={c.t3} size={15} width={2.6} />
          </Pressable>
        ) : null}
        <StarBtn p={project} c={c} onStar={p.onStar} />
      </View>
      {list.length && isOpen ? (
        <View
          style={{
            marginLeft: 4,
            paddingLeft: 19,
            borderLeftWidth: 1,
            borderLeftColor: blend(c.t, c.bg, 20),
          }}
        >
          {list.map((x) => (
            <Node key={x.uuid} {...p} project={x} root={false} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Circles({
  list,
  lit,
  prefix,
  perRow,
  c,
  onPress,
}: {
  list: Project[];
  lit: (p: Project) => boolean;
  prefix: string;
  perRow: number;
  c: Thin;
  onPress: (p: Project) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, paddingTop: 6 }}>
      {list.map((p) => {
        const on = lit(p);
        return (
          <Pressable
            key={p.uuid}
            testID={`${prefix}-${p.uuid}`}
            accessibilityRole="button"
            accessibilityLabel={p.name}
            accessibilityState={{ selected: on }}
            onPress={() => onPress(p)}
            style={({ pressed }) => ({
              width: `${100 / perRow}%`,
              minHeight: 62,
              paddingHorizontal: 2,
              alignItems: 'center',
              gap: 5,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            })}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                borderWidth: on ? 2.5 : 1.5,
                borderColor: on ? colorOf(p) : blend(c.t, c.bg, 20),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: colorOf(p), fontSize: 15.5, fontWeight: '800' }}>
                {circleLetter(p, list)}
              </Text>
              {p.is_favorite ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -7,
                    padding: 1,
                    borderRadius: 8,
                    backgroundColor: c.bg,
                  }}
                >
                  <Star on c={c} size={12} />
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={{ color: on ? c.t : c.t2, fontSize: 12, fontWeight: on ? '800' : '600' }}
            >
              {p.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Label({ children, c }: { children: ReactNode; c: Thin }) {
  return (
    <Text
      style={{ paddingTop: 14, paddingBottom: 4, color: c.t2, fontSize: 13, fontWeight: '700' }}
    >
      {children}
    </Text>
  );
}

/** «New project»: its name and the project it goes into (proposed: the one chosen now). */
function CreateView({
  name: first,
  parent: firstParent,
  projects,
  kids,
  index,
  c,
  onCancel,
  onSave,
}: {
  name: string;
  parent: string | null;
  projects: Project[];
  kids: Map<string | null, Project[]>;
  index: Map<string, Project>;
  c: Thin;
  onCancel: () => void;
  onSave: (name: string, parent: string | null) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(first);
  const [parent, setParent] = useState(firstParent);
  const [choosing, setChoosing] = useState(false);
  const flat = useMemo(() => {
    const out: { p: Project; depth: number }[] = [];
    const walk = (up: string | null, depth: number) => {
      for (const p of kids.get(up) ?? []) {
        out.push({ p, depth });
        walk(p.uuid, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [kids]);
  const save = () => {
    if (name.trim()) onSave(name.trim(), parent);
  };
  const line = { borderBottomWidth: 1, borderBottomColor: c.line } as const;
  const option = (id: string | null, label: string, depth: number) => (
    <Pressable
      key={id ?? 'none'}
      testID={`project-parent-${id ?? 'none'}`}
      accessibilityRole="button"
      accessibilityState={{ selected: parent === id }}
      onPress={() => {
        setParent(id);
        setChoosing(false);
      }}
      style={{
        minHeight: 42,
        paddingLeft: depth * 18,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ flex: 1, color: c.t, fontSize: 15.5, fontWeight: parent === id ? '800' : '600' }}
      >
        {label}
      </Text>
      {parent === id ? <Ic name="check" color={c.blue} size={16} width={2.8} /> : null}
    </Pressable>
  );
  return (
    <View style={{ gap: 14, paddingTop: 12, paddingBottom: 16, flexShrink: 1 }}>
      <View>
        <Text style={{ color: c.t2, fontSize: 13, fontWeight: '700' }}>
          {t('progetti.ps_nome')}
        </Text>
        <TextInput
          testID="project-new-name"
          accessibilityLabel={t('progetti.ps_nome')}
          value={name}
          onChangeText={setName}
          autoFocus
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={t('progetti.ps_esempio')}
          placeholderTextColor={c.t3}
          style={{
            ...line,
            color: c.t,
            fontSize: 16.5,
            fontWeight: '600',
            paddingVertical: 11,
            paddingHorizontal: 0,
          }}
        />
      </View>
      {projects.length ? (
        <View style={{ flexShrink: 1 }}>
          <Text style={{ color: c.t2, fontSize: 13, fontWeight: '700' }}>
            {t('progetti.ps_dentro_a')}
          </Text>
          <Pressable
            testID="project-new-parent"
            accessibilityRole="button"
            accessibilityState={{ expanded: choosing }}
            onPress={() => setChoosing(!choosing)}
            style={{ ...line, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: c.t, fontSize: 16.5, fontWeight: '600' }}
            >
              {parent ? index.get(parent)?.name : t('progetti.nessun_padre')}
            </Text>
            <Ic name={choosing ? 'up' : 'down'} color={c.t3} size={16} />
          </Pressable>
          {choosing ? (
            <WritingScroll style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
              {option(null, t('progetti.nessun_padre'), 0)}
              {flat.map(({ p, depth }) => option(p.uuid, p.name, depth))}
            </WritingScroll>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextBtn testID="project-new-cancel" label={t('comune.annulla')} onPress={onCancel} />
        <TextBtn
          testID="project-new-save"
          tone="blue"
          label={t('progetti.ps_crea')}
          disabled={!name.trim()}
          onPress={save}
        />
      </View>
    </View>
  );
}

export interface ProjectChoice {
  projects: Project[];
  /** the project chosen now; null = none (a text that is no project, like 'all', marks nothing) */
  value: string | null;
  onPick: (uuid: string | null) => void;
  /** the name of «none» (default «No project»); `false` takes it away */
  noneLabel?: string | false;
  /** another first answer in place of «none» (for example «Top level»); its `id` comes back in `onPick` */
  extras?: { id: string; label: string }[];
  /** makes a project on the fly, inside `parent`, and gives it back (null = not possible) */
  onCreate?: (name: string, parent: string | null) => string | null;
  /** a first section, above the favourites (for example «Similar to this one») */
  top?: { label: string; ids: string[] };
}

/**
 * The project selector of the website (project_selector.php): none / title / done, one line to search or create, the favourites and
 * the last ones used, then everybody as a tree or as circles (remembered). It lives in a sheet (`ProjectSheet`) or in the middle of a
 * page (`ProjectPicker`).
 */
export function ProjectTree(
  p: ProjectChoice & {
    title?: string;
    /** «Done»; without it (inside a page) the button is there only when a circle is waiting to be taken */
    onClose?: () => void;
    /** a line under the title (what went wrong) */
    note?: ReactNode;
    /** the height of the list inside a page; without it the list takes the room that is left */
    maxHeight?: number;
  },
) {
  const c = useThin();
  const { t } = useTranslation();
  const { services, changed } = useApp();
  const db = services?.db;
  const { width } = useWindowDimensions();
  const perRow = Math.max(5, Math.floor((Math.min(width, 560) - 40) / 66));
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<PickView>(() => pickPrefs.view(db));
  const [recent] = useState(() => pickPrefs.recent(db));

  const kids = useMemo(() => childrenIndex(p.projects), [p.projects]);
  const index = useMemo(() => new Map(p.projects.map((x) => [x.uuid, x])), [p.projects]);
  // few projects: the tree is already all open; otherwise open down to the chosen one, and one level more
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(p.projects.length <= 15 ? [...index.keys()] : branchTo(index, p.value)),
  );
  /** the circles that are open, from the first level down, and the last one touched, not taken yet */
  const [steps, setSteps] = useState<string[]>(() => branchTo(index, p.value));
  const [waiting, setWaiting] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const goTo = useRef<string | null>(null);
  const levelY = useRef(new Map<string, number>());

  const roots = kids.get(null) ?? [];
  const pathText = (x: Project) => pathNames(index, x).join(' · ');
  const q = fold(query).trim();
  const found = useMemo(
    () => (q ? findProjects(p.projects, index, q).slice(0, 60) : []),
    [q, p.projects, index],
  );
  const favourites = p.projects.filter((x) => x.is_favorite);
  const last = recent
    .map((id) => index.get(id))
    .filter((x): x is Project => !!x && !x.is_favorite)
    .slice(0, view === 'circles' ? 5 : 3);

  const pick = (uuid: string | null) => {
    if (uuid && index.has(uuid)) pickPrefs.addRecent(db, uuid);
    haptic.select();
    p.onPick(uuid);
  };
  const star = (x: Project) => {
    if (services?.projects.update(x.uuid, { is_favorite: !x.is_favorite })) {
      haptic.select();
      changed();
    }
  };
  const chooseView = (v: PickView) => {
    pickPrefs.setView(db, v);
    setView(v);
  };
  const toggle = (uuid: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  const openCircle = (x: Project, back = false) => {
    setSteps(branchTo(index, x.uuid));
    setWaiting(x.uuid);
    if (!back && !kids.get(x.uuid)?.length) {
      pick(x.uuid);
      return;
    }
    const y = levelY.current.get(x.uuid);
    if (y === undefined) goTo.current = x.uuid;
    else scroll.current?.scrollTo({ y: Math.max(0, y - (back ? 0 : 160)), animated: true });
  };
  /** in the circles one can be standing on a project that has others inside, without having taken it */
  const pending = view === 'circles' && !q && waiting && waiting !== p.value ? waiting : null;
  const done = () => {
    if (pending) pick(pending);
    else p.onClose?.();
  };

  const first =
    p.extras?.[0] ??
    (p.noneLabel === false ? null : { id: null, label: p.noneLabel ?? t('progetti.ps_nessuno') });
  const levels = steps.filter((id) => index.has(id));
  const isOn = (x: Project) => x.uuid === p.value;

  const head =
    p.title || first || p.onClose || pending ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          {creating || !first ? null : (
            <TextBtn
              testID={`project-pick-${first.id ?? 'none'}`}
              label={first.label}
              selected={p.value === first.id}
              onPress={() => pick(first.id)}
              textStyle={p.value === first.id ? { color: c.t, fontWeight: '800' } : undefined}
            />
          )}
        </View>
        {p.title ? (
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={{
              maxWidth: '56%',
              color: c.t,
              fontSize: 17,
              fontWeight: '800',
              textAlign: 'center',
            }}
          >
            {p.title}
          </Text>
        ) : null}
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          {p.onClose || pending ? (
            <TextBtn
              testID="project-sheet-close"
              tone="blue"
              label={t('progetti.ps_fatto')}
              onPress={done}
            />
          ) : null}
        </View>
      </View>
    ) : null;

  if (creating)
    return (
      <View style={p.maxHeight ? undefined : { flex: 1 }}>
        {head}
        <CreateView
          name={query.trim()}
          parent={pending ?? (p.value && index.has(p.value) ? p.value : null)}
          projects={p.projects}
          kids={kids}
          index={index}
          c={c}
          onCancel={() => setCreating(false)}
          onSave={(name, parent) => {
            const made = p.onCreate?.(name, parent);
            if (!made) return;
            pickPrefs.addRecent(db, made);
            setCreating(false);
            setQuery('');
            p.onPick(made);
          }}
        />
      </View>
    );

  const section = (label: string, list: Project[], prefix: string) =>
    list.length ? (
      <View>
        <Label c={c}>{label}</Label>
        {view === 'circles' ? (
          <Circles
            list={list}
            lit={isOn}
            prefix={prefix}
            perRow={perRow}
            c={c}
            onPress={(x) => pick(x.uuid)}
          />
        ) : (
          list.map((x, i) => (
            <Row
              key={x.uuid}
              testID={`${prefix}-${x.uuid}`}
              p={x}
              path={pathText(x)}
              on={isOn(x)}
              last={i === list.length - 1}
              c={c}
              onPick={() => pick(x.uuid)}
              onStar={star}
            />
          ))
        )}
      </View>
    ) : null;

  const viewTab = (v: PickView, label: string) => (
    <Pressable
      testID={`project-view-${v}`}
      accessibilityRole="button"
      accessibilityState={{ selected: view === v }}
      onPress={() => chooseView(v)}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text
        style={{
          color: view === v ? c.t : c.t3,
          fontSize: 13.5,
          fontWeight: view === v ? '800' : '600',
        }}
      >
        {label}
      </Text>
      {view === v ? (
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

  return (
    <View style={p.maxHeight ? undefined : { flex: 1 }}>
      {head}
      {p.note}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 46,
          paddingHorizontal: 4,
          borderBottomWidth: 1,
          borderBottomColor: q ? c.blue : c.line,
        }}
      >
        <Ic name="search" color={c.t3} />
        <TextInput
          testID="project-search"
          accessibilityLabel={t(p.onCreate ? 'progetti.ps_cerca_o_crea' : 'progetti.ps_cerca')}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => found[0] && pick(found[0].uuid)}
          placeholder={t(p.onCreate ? 'progetti.ps_cerca_o_crea' : 'progetti.ps_cerca')}
          placeholderTextColor={c.t3}
          autoCorrect={false}
          returnKeyType="search"
          style={{
            flex: 1,
            color: c.t,
            fontSize: 16.5,
            fontWeight: '500',
            height: 44,
            paddingVertical: 0,
          }}
        />
      </View>

      {view === 'circles' && !q && levels.length > 1 ? (
        <ScrollView
          horizontal
          testID="project-steps"
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: c.line }}
          contentContainerStyle={{ alignItems: 'center', gap: 6 }}
        >
          {levels.map((id, i) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {i ? (
                <Svg width={12} height={12} viewBox="0 0 24 24">
                  <Path d="m9 6 6 6-6 6" stroke={c.t3} strokeWidth={2.6} fill="none" />
                </Svg>
              ) : null}
              <Pressable
                testID={`project-step-${id}`}
                accessibilityRole="button"
                onPress={() => openCircle(index.get(id)!, true)}
                style={{ minHeight: 42, justifyContent: 'center' }}
              >
                <Text
                  style={{
                    color: i === levels.length - 1 ? c.t : c.blue,
                    fontSize: 14,
                    fontWeight: i === levels.length - 1 ? '800' : '600',
                  }}
                >
                  {index.get(id)!.name}
                </Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}

      <BarScroll maxHeight={p.maxHeight} scrollRef={scroll} inset={12}>
        {q ? (
          found.length ? (
            found.map((x, i) => (
              <Row
                key={x.uuid}
                testID={`project-pick-${x.uuid}`}
                p={x}
                path={pathText(x)}
                on={isOn(x)}
                needle={q.split(/\s+/)[0]}
                last={i === found.length - 1}
                c={c}
                onPick={() => pick(x.uuid)}
                onStar={star}
              />
            ))
          ) : (
            <Text
              style={{
                padding: 24,
                textAlign: 'center',
                color: c.t2,
                fontSize: 14,
                fontWeight: '600',
              }}
            >
              {t('progetti.ps_nessun_risultato')}
            </Text>
          )
        ) : (
          <>
            {p.top
              ? section(
                  p.top.label,
                  p.top.ids.flatMap((id) => index.get(id) ?? []),
                  'project-top',
                )
              : null}
            {section(t('progetti.ps_preferiti'), favourites, 'project-fav')}
            {section(t('progetti.ps_recenti'), last, 'project-recent')}
            {p.projects.length ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 18,
                  marginTop: 6,
                  paddingTop: 4,
                  borderTopWidth: favourites.length || last.length || p.top?.ids.length ? 1 : 0,
                  borderTopColor: c.line,
                }}
              >
                <Text style={{ flex: 1, color: c.t2, fontSize: 13, fontWeight: '700' }}>
                  {t('progetti.ps_tutti')}
                </Text>
                {viewTab('tree', t('progetti.ps_albero'))}
                {viewTab('circles', t('progetti.ps_cerchi'))}
              </View>
            ) : (
              <Text
                style={{
                  padding: 24,
                  textAlign: 'center',
                  color: c.t2,
                  fontSize: 14,
                  fontWeight: '600',
                }}
              >
                {t('progetti.ps_vuoto')}
              </Text>
            )}
            {view === 'tree' ? (
              roots.map((r) => (
                <Node
                  key={r.uuid}
                  project={r}
                  root
                  kids={kids}
                  open={open}
                  value={p.value}
                  c={c}
                  onToggle={toggle}
                  onPick={pick}
                  onStar={star}
                />
              ))
            ) : (
              <>
                <Circles
                  list={roots}
                  lit={(x) => levels.includes(x.uuid)}
                  prefix="project-circle"
                  perRow={perRow}
                  c={c}
                  onPress={(x) => openCircle(x)}
                />
                {levels.map((id) => {
                  const list = kids.get(id) ?? [];
                  return list.length ? (
                    <View
                      key={id}
                      testID={`project-level-${id}`}
                      onLayout={(e) => {
                        const { y } = e.nativeEvent.layout;
                        levelY.current.set(id, y);
                        if (goTo.current !== id) return;
                        goTo.current = null;
                        scroll.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
                      }}
                    >
                      <Label c={c}>
                        {t('progetti.ps_dentro_nome', { nome: index.get(id)!.name })}
                      </Label>
                      <Circles
                        list={list}
                        lit={(x) => levels.includes(x.uuid)}
                        prefix="project-circle"
                        perRow={perRow}
                        c={c}
                        onPress={(x) => openCircle(x)}
                      />
                    </View>
                  ) : null;
                })}
              </>
            )}
          </>
        )}
        {p.onCreate ? (
          <TextBtn
            testID="project-new"
            tone="blue"
            icon="plus"
            size={15.5}
            label={
              q ? t('progetti.ps_crea_nome', { nome: query.trim() }) : t('progetti.nuovo_progetto')
            }
            onPress={() => setCreating(true)}
            style={{ marginTop: 6 }}
          />
        ) : null}
      </BarScroll>
    </View>
  );
}
