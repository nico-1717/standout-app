import { Dimensions, type HostInstance } from 'react-native';

import { haptic } from '@/ui/motion';

import type { DropZones } from './DropZones';
import type { ScrollBridge } from './ScrollBridge';
import type { Project, TreeRow } from './logic';
import { toggleSelection } from './selection';
import { threadOf, type ThreadLine } from './thread';
import {
  levelAt,
  levelShift,
  placeAt,
  samePlace,
  stack,
  under,
  type Place,
  type Spot,
} from './treeDrop';

/** How long a row is held before it comes off, and how much it moves before it is really carried. */
export const HOLD_MS = 320;
const START = 7;
/** Over a project this long it goes inside; this much longer and a closed one opens. */
const NEST_MS = 260;
const SPRING_MS = 800;
/** How long the row takes to land. */
export const LAND_MS = 235;
/** The page scrolls by itself this near to the top and to the bottom of the screen. */
const EDGE_TOP = 130;
const EDGE_BOTTOM = 150;

export interface TreeDragConfig {
  /** the visible rows, in order */
  rows: TreeRow[];
  collapsed: ReadonlySet<string>;
  all: Project[];
  /** the project that is open: its children are the first level */
  root: Project;
  /** the order is «manual»: only then the finger chooses the place among the brothers */
  manual: boolean;
  /** the rows chosen, or null when one is not choosing */
  picked: string[] | null;
  /** held and left there */
  onHold: (id: string) => void;
  /** choosing: a row held that was not chosen yet is chosen too */
  onPick: (picked: string[]) => void;
  onOpenBranch: (id: string) => void;
  /** `name` = of whom takes them, when it is not a row of the list */
  onDrop: (ids: string[], place: Place, inside: boolean, name?: string) => void;
}

/** What is seen while a row is in the hand. */
export interface TreeDragUi {
  id: string;
  /** the ones that move, with the one in the hand */
  ids: string[];
  /** false = only held: the list has not moved yet */
  moving: boolean;
  /** how much every row slides to make room; a row that is not here is not seen */
  shifts: ReadonlyMap<string, number>;
  /** the other chosen ones, pale */
  still: ReadonlySet<string>;
  /** the free place */
  gap: {
    top: number;
    level: number;
    height: number;
    color: string;
    lines: ThreadLine[];
    /** the last of a main branch: the thin line comes after it */
    end: boolean;
  };
  /** the level it started from (the card moves sideways by the difference) */
  startLevel: number;
  /** the rows with their thread, as they are now */
  threads: ReadonlyMap<string, ThreadLine[]>;
  /** whose colour a line has: the rows with the free place among them */
  fathers: (Project | null)[];
  /** the last rows of the main branches */
  ends: ReadonlySet<string>;
  /** the ones with something under them now: the thread starts there */
  heads: ReadonlySet<string>;
  /** who will have it, if it is a row of the list */
  father: string | null;
  /** the project it goes inside, when the finger stays on it */
  into: { id: string; name: string; row: boolean } | null;
}

/** What the card in the hand needs: written here, read by the drawing without passing from React. */
export interface CardMoves {
  /** where the row was on the screen */
  show: (top: number, height: number) => void;
  indent: (levels: number) => void;
  land: (dy: number, inside: boolean) => void;
}

interface Hand {
  id: string;
  ids: string[];
  picked: boolean;
  height: number;
  startLevel: number;
  /** where the card was on the screen when it came off */
  top: number;
  dy: number;
  dx: number;
  /** where the finger was, sideways, when it began to carry it */
  x0: number;
  fingerX: number;
  fingerY: number;
  moving: boolean;
  landing: boolean;
  at: number;
  level: number;
  first: Place | null;
  /** how much the whole list is moved, so that the place of the row stays where it was */
  base: number;
  into: TreeDragUi['into'];
  /** the row the finger has been on, since when */
  cand: { id: string; since: number } | null;
}
interface ZoneBox {
  id: string;
  name: string;
  top: number;
  height: number;
  left?: number;
  width?: number;
  fixed: boolean;
}

/**
 * A row (or many) carried in the list of the sub-projects. The list does not change while the finger moves: every row slides by the
 * amount the rules say (treeDrop.ts), so nothing is measured again and the page never jumps. It lives in a class because the gesture
 * is outside the drawing: it reads what is true now, brought by `update`.
 */
export class TreeDrag {
  private hand: Hand | null = null;
  private geom = new Map<string, { y: number; h: number }>();
  private container: HostInstance | null = null;
  private views = new Map<string, HostInstance>();
  private label: HostInstance | null = null;
  private boxes: ZoneBox[] = [];
  /** the top of the list, in the page */
  private listTop = 0;
  /** the row the finger is on, and where it was on the screen: from there one knows where the list is */
  private held = { id: '', top: 0 };
  private offset0 = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private spring: ReturnType<typeof setTimeout> | null = null;
  private late: ReturnType<typeof setTimeout> | null = null;
  private frame: number | null = null;
  private speed = 0;
  /** after the drop: the row that has to stay where it is on the screen */
  private anchor: { id: string; screen: number } | null = null;

  constructor(
    private cfg: TreeDragConfig,
    private bridge: ScrollBridge,
    private zones: DropZones,
    private readonly card: CardMoves,
    /** `landed` = the row has landed: the list is drawn again from the beginning */
    private readonly setUi: (ui: TreeDragUi | null, landed?: boolean) => void,
  ) {}

  update(cfg: TreeDragConfig, bridge: ScrollBridge, zones: DropZones) {
    const rows = this.cfg.rows;
    this.cfg = cfg;
    this.bridge = bridge;
    this.zones = zones;
    const h = this.hand;
    // a branch has opened under the finger: the free place stays before the same row
    if (h?.moving && !h.landing && rows !== cfg.rows && rows.length !== cfg.rows.length) {
      this.measureRows();
      const next = this.next;
      const shown = this.shown();
      const at = next ? shown.findIndex((r) => r.id === next) : -1;
      h.at = at < 0 ? shown.length : at;
      this.publish();
    }
  }
  attach(view: HostInstance | null) {
    this.container = view;
  }
  attachLabel(view: HostInstance | null) {
    this.label = view;
  }
  attachRow(id: string, view: HostInstance | null) {
    if (view) this.views.set(id, view);
    else this.views.delete(id);
  }
  layout(id: string, y: number, h: number) {
    const was = this.geom.get(id);
    this.geom.set(id, { y, h });
    // a branch has opened under the finger: now the places are known (one drawing for all the rows)
    if (!this.hand?.moving || this.hand.landing || (was?.y === y && was.h === h) || this.late)
      return;
    this.late = setTimeout(() => {
      this.late = null;
      if (this.hand?.moving && !this.hand.landing) this.publish();
    }, 0);
  }

  /* ---- held ---- */

  /** The long press: the row comes off. `y` = in the row, `screenY` = on the screen. */
  hold(touched: string, y: number, screenY: number) {
    const g0 = this.geom.get(touched);
    if (this.hand || !g0) return;
    let id = touched;
    let ids = [id];
    let picked = false;
    const { picked: chosen, all, rows } = this.cfg;
    if (chosen) {
      // a row inside a project already chosen moves with it
      const parent = new Map(all.map((p) => [p.uuid, p.parent_uuid]));
      let up: string | null | undefined = id;
      while (up && !chosen.includes(up)) up = parent.get(up);
      if (up) id = up;
      ids = up ? chosen : (toggleSelection(all, chosen, id) ?? [id]);
      if (!up) {
        picked = true;
        this.cfg.onPick(ids);
      }
      ids = rows.map((r) => r.project.uuid).filter((x) => x === id || ids.includes(x));
    }
    const g = this.geom.get(id);
    const row = rows.find((r) => r.project.uuid === id);
    if (!g || !row) return;
    this.measureRows();
    this.offset0 = this.bridge.offset();
    this.held = { id: touched, top: screenY - y };
    this.hand = {
      id,
      ids,
      picked,
      height: g.h,
      startLevel: row.depth,
      top: screenY - y + (id === touched ? 0 : g.y - g0.y),
      dx: 0,
      dy: 0,
      x0: 0,
      fingerX: 0,
      fingerY: screenY,
      moving: false,
      landing: false,
      at: 0,
      level: row.depth,
      first: null,
      base: 0,
      into: null,
      cand: null,
    };
    this.anchor = null;
    this.measure();
    this.card.show(this.hand.top, g.h);
    this.bridge.lock(true);
    haptic.tap();
    this.publish();
  }

  /** Where the rows are now, all together: as if they had not slid. */
  private measureRows() {
    if (!this.container) return;
    for (const [id, view] of this.views)
      view.measureLayout?.(this.container, (_x, y, _w, h) => this.layout(id, y, h));
  }
  /** The places outside the list: the line «Sub-projects» (the first level) and the projects above. */
  private measure() {
    this.boxes = [];
    this.label?.measureInWindow?.((_x, y, _w, h) => {
      this.boxes.push({ id: this.cfg.root.uuid, name: '', top: y, height: h, fixed: false });
    });
    for (const z of this.zones.list())
      z.view.measureInWindow?.((x, y, w, h) => {
        this.boxes.push({
          id: z.id,
          name: z.name,
          top: y,
          height: h,
          left: x,
          width: w,
          fixed: z.fixed,
        });
      });
  }

  /* ---- carried ---- */

  move(dx: number, dy: number, screenX: number, screenY: number) {
    const h = this.hand;
    if (!h || h.landing) return;
    h.dx = dx;
    h.dy = dy;
    h.fingerX = screenX;
    h.fingerY = screenY;
    // a finger that stays trembles: until it really moves, the row is only held
    if (!h.moving) {
      if (Math.abs(dx) + Math.abs(dy) < START) return;
      h.moving = true;
      h.x0 = dx;
      this.listTop = this.held.top - (this.geom.get(this.held.id)?.y ?? 0) + this.offset0;
      const shown = this.shown();
      const own = this.cfg.rows.findIndex((r) => r.project.uuid === h.id);
      const before = new Set(this.cfg.rows.slice(0, own).map((r) => r.project.uuid));
      h.at = shown.filter((r) => before.has(r.id)).length;
      h.base = this.geom.get(h.id)!.y - this.tops(shown)[h.at]!;
      h.first = placeAt(shown, h.at, h.level, this.cfg.root.uuid);
      this.publish();
    }
    const height = Dimensions.get('window').height;
    const up = EDGE_TOP - screenY;
    const down = screenY - (height - EDGE_BOTTOM);
    this.speed = up > 0 ? -Math.min(1, up / 80) : down > 0 ? Math.min(1, down / 80) : 0;
    if (this.speed && this.frame === null) this.roll();
    this.decide();
  }

  /** The page goes on by itself while the finger is near an edge. */
  private roll() {
    let last = Date.now();
    const step = () => {
      const h = this.hand;
      if (!h || h.landing || !this.speed) {
        this.frame = null;
        return;
      }
      const now = Date.now();
      const by = this.speed * 0.9 * Math.min(40, now - last);
      last = now;
      this.bridge.scrollTo(Math.max(0, this.bridge.offset() + by));
      this.decide();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** The rows that stay in the list, without the one in the hand and what is inside the ones that move. */
  private shown(): (Spot & { project: Project })[] {
    const h = this.hand!;
    const gone = new Set<string>();
    const out: (Spot & { project: Project })[] = [];
    for (const r of this.cfg.rows) {
      const p = r.project;
      const mine = h.ids.includes(p.uuid);
      if (p.parent_uuid && gone.has(p.parent_uuid)) {
        gone.add(p.uuid);
        continue;
      }
      if (mine) gone.add(p.uuid);
      if (p.uuid === h.id) continue;
      out.push({
        id: p.uuid,
        project: p,
        level: r.depth,
        open: false,
        leaf: !r.hasChildren,
        still: mine,
        top: 0,
        height: this.geom.get(p.uuid)?.h ?? 47,
      });
    }
    // open = something of it is seen, or the free place is in it
    out.forEach((r, i) => {
      const inside = out[i + 1] && out[i + 1]!.level > r.level;
      r.open = !r.still && (!!inside || (h.at === i + 1 && h.level > r.level));
    });
    return out;
  }
  /** The heights with the free place among them. */
  private tops(shown: Spot[]): number[] {
    const h = this.hand!;
    const rows: { level: number; height: number }[] = [...shown];
    rows.splice(h.at, 0, { level: h.level, height: h.height });
    return stack(rows).map((y) => y + h.base);
  }
  private next: string | null = null;

  private decide() {
    const h = this.hand;
    if (!h?.moving || h.landing) return;
    const zone = this.zoneUnder();
    if (zone !== undefined) {
      h.cand = null;
      this.inside(zone);
      return;
    }
    const shown = this.shown();
    const tops = this.tops(shown);
    const gap = { at: h.at, top: tops[h.at]!, height: h.height };
    shown.forEach((r, i) => (r.top = tops[i < h.at ? i : i + 1]!));
    // the middle of the card, in the list
    const y = h.top + h.dy + h.height / 2 - (this.listTop - this.bridge.offset());
    const u = under(shown, y, gap);
    if ('on' in u) {
      const r = shown[u.on]!;
      if (r.still) {
        h.cand = null;
        this.inside(null);
        return;
      }
      if (h.into?.row && h.into.id === r.id) return;
      if (h.cand?.id !== r.id) {
        h.cand = { id: r.id, since: Date.now() };
        this.inside(null);
        this.later();
      } else if (Date.now() - h.cand.since >= NEST_MS)
        this.inside({ id: r.id, name: r.project.name, row: true });
      return;
    }
    h.cand = null;
    this.inside(null);
    // in another order the finger does not choose the place: it can only go inside a project
    if (!this.cfg.manual) return;
    const level = levelAt(shown, u.gap, h.startLevel, levelShift(h.dx - h.x0));
    if (u.gap === h.at && level === h.level) return;
    h.at = u.gap;
    h.level = level;
    this.card.indent(level - h.startLevel);
    haptic.select();
    this.publish();
  }

  /** The place outside the list the finger is on; undefined = none, null = the one it already has. */
  private zoneUnder(): TreeDragUi['into'] | undefined {
    const h = this.hand!;
    const gone = this.bridge.offset() - this.offset0;
    const z = this.boxes.find((b) => {
      const top = b.fixed ? b.top : b.top - gone;
      return (
        h.fingerY >= top &&
        h.fingerY <= top + b.height &&
        (b.left === undefined || (h.fingerX >= b.left && h.fingerX <= b.left + (b.width ?? 0)))
      );
    });
    if (!z) return undefined;
    const parent = this.cfg.all.find((p) => p.uuid === h.id)?.parent_uuid;
    const has = z.id === parent && z.id !== this.cfg.root.uuid;
    return has ? null : { id: z.id, name: z.name, row: false };
  }

  private inside(into: TreeDragUi['into']) {
    const h = this.hand!;
    if (h.into?.id === into?.id && h.into?.row === into?.row) return;
    if (this.spring) clearTimeout(this.spring);
    this.spring = null;
    h.into = into;
    this.zones.light(into && !into.row ? into.id : null);
    if (into) {
      haptic.tap();
      const closed =
        into.row &&
        this.cfg.collapsed.has(into.id) &&
        this.cfg.rows.find((r) => r.project.uuid === into.id)?.hasChildren;
      if (closed)
        this.spring = setTimeout(() => {
          if (!this.hand || this.hand.landing || this.hand.into?.id !== into.id) return;
          this.inside(null);
          haptic.select();
          this.cfg.onOpenBranch(into.id);
        }, SPRING_MS);
    }
    this.publish();
  }

  private later() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.decide();
    }, NEST_MS + 15);
  }

  private publish() {
    const h = this.hand;
    if (!h) return this.setUi(null);
    const { root } = this.cfg;
    if (!h.moving) {
      this.setUi({
        id: h.id,
        ids: h.ids,
        moving: false,
        shifts: new Map(),
        still: new Set(),
        gap: { top: 0, level: h.level, height: h.height, color: root.color, lines: [], end: false },
        startLevel: h.startLevel,
        threads: new Map(),
        fathers: [],
        ends: new Set(),
        heads: new Set(),
        father: null,
        into: null,
      });
      return;
    }
    const shown = this.shown();
    const tops = this.tops(shown);
    this.next = shown[h.at]?.id ?? null;
    const place = placeAt(shown, h.at, h.level, root.uuid);
    const levels = shown.map((r) => r.level);
    levels.splice(h.at, 0, h.level);
    const lines = threadOf(levels, false);
    const shifts = new Map<string, number>();
    const threads = new Map<string, ThreadLine[]>();
    const ends = new Set<string>();
    shown.forEach((r, i) => {
      const k = i < h.at ? i : i + 1;
      const y = this.geom.get(r.id)?.y;
      if (y !== undefined) shifts.set(r.id, tops[k]! - y);
      threads.set(r.id, lines[k]!);
      if (k === levels.length - 1 || levels[k + 1] === 0) ends.add(r.id);
    });
    const fathers: (Project | null)[] = shown.map((r) => r.project);
    fathers.splice(h.at, 0, null);
    const father = place.parent === root.uuid ? null : place.parent;
    this.setUi({
      id: h.id,
      ids: h.ids,
      moving: true,
      shifts,
      still: new Set(shown.filter((r) => r.still).map((r) => r.id)),
      gap: {
        top: tops[h.at]!,
        level: h.level,
        height: h.height,
        color: (shown.find((r) => r.id === father)?.project ?? root).color,
        lines: lines[h.at]!,
        end: h.level > 0 && (shown[h.at]?.level ?? 0) === 0,
      },
      startLevel: h.startLevel,
      threads,
      fathers,
      ends,
      heads: new Set(shown.filter((r) => r.open).map((r) => r.id)),
      father: h.into ? null : father,
      into: h.into,
    });
  }

  /* ---- left ---- */

  drop(ok: boolean) {
    const h = this.hand;
    if (!h || h.landing) return;
    h.landing = true;
    this.speed = 0;
    if (this.timer) clearTimeout(this.timer);
    if (this.spring) clearTimeout(this.spring);
    this.timer = this.spring = null;
    this.zones.light(null);
    this.bridge.lock(false);
    if (!h.moving) {
      this.hand = null;
      this.setUi(null);
      if (ok && !this.cfg.picked) this.cfg.onHold(h.id);
      return;
    }
    const shown = this.shown();
    const root = this.cfg.root.uuid;
    const into = ok ? h.into : null;
    let place: Place | null = null;
    if (into) place = { parent: into.id, before: null, after: null };
    else if (ok) {
      const now = placeAt(shown, h.at, h.level, root);
      if (h.ids.length > 1 || !samePlace(now, h.first!)) place = now;
    }
    if (!place) {
      // back to where it was
      h.into = null;
      const own = this.cfg.rows.findIndex((r) => r.project.uuid === h.id);
      const before = new Set(this.cfg.rows.slice(0, own).map((r) => r.project.uuid));
      h.at = shown.filter((r) => before.has(r.id)).length;
      h.level = h.startLevel;
      this.card.indent(0);
      this.publish();
    }
    // the card lands: in the free place, or inside the project that takes it
    const list = this.listTop - this.bridge.offset();
    const tops = this.tops(this.shown());
    const screenOf = (id: string) => {
      const i = shown.findIndex((r) => r.id === id);
      return i < 0 ? null : list + tops[i < h.at ? i : i + 1]!;
    };
    const target = into
      ? into.row
        ? (screenOf(into.id) ?? h.top + h.dy)
        : (this.boxes.find((b) => b.id === into.id)?.top ?? h.top + h.dy)
      : list + tops[h.at]!;
    this.anchor = into
      ? into.row
        ? { id: into.id, screen: target }
        : null
      : { id: h.id, screen: target };
    this.card.land(target - h.top, !!into);
    haptic[into ? 'success' : 'tap']();
    setTimeout(() => {
      this.hand = null;
      this.setUi(null, true);
      if (place) this.cfg.onDrop(h.ids, place, !!into, into?.name);
    }, LAND_MS);
  }

  /** The list is drawn again after a drop: the page moves so that the row stays where it landed. */
  settle() {
    const a = this.anchor;
    this.anchor = null;
    const row = a && this.views.get(a.id);
    if (!a || !row || !this.container) return;
    row.measureLayout?.(this.container, (_x, y) => {
      const to = this.listTop + y - a.screen;
      if (Math.abs(to - this.bridge.offset()) > 1) this.bridge.scrollTo(Math.max(0, to));
    });
  }

  stop() {
    this.speed = 0;
    if (this.late) clearTimeout(this.late);
    if (this.timer) clearTimeout(this.timer);
    if (this.spring) clearTimeout(this.spring);
    if (this.hand) this.bridge.lock(false);
    this.hand = null;
  }
}
