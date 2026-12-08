// The flat view's picture: sky, hills, the planter, crates, Clover, the hovering crate in its lock
// ring, Bramble and his acorns, particles and the callouts. DOM + inline SVG; every per-frame write
// is a transform or an opacity (SVG transform attributes inside the two characters), and only when
// the value changed. Positions come from the run (src/rabbit/run.ts) and the engine board; nothing
// here changes game state.

import { EMPTY } from '../../shared/engine/board.ts';
import type { GameEvent } from '../../shared/engine/game.ts';
import { rabbitCol, stunned, warnMs, type RabbitEvent, type RabbitRun } from '../../rabbit/run.ts';
import { CLOVER_BOX, CLOVER_SVG, FOX_BOX, FOX_SVG, HILLS_SVG, MOLE_SVG, TILE_SYMBOLS, TREE_SVG, crateMarkup, tileKind } from './art.ts';
import type { FlatSim } from './sim.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Hover centre of the next crate, in rows above the soil. */
const HOVER = 12.5;
/** The board's extent above and below the soil, in rows (layout). */
export const BOARD_UP = 13.35;
export const BOARD_DOWN = 0.3;
/** Width of the board in rows: the planter, its posts and room for Bramble's tail. */
export const BOARD_W = 8.5;
const RING_R = 0.72;
/** Acorns leave Bramble's paw this long before they land (ms). */
const FLIGHT_MS = 900;
const GRAVITY = 46;
const CRATE_POOL = 96;
const PART_POOL = 96;
const PROJ_POOL = 10;
const COLORS = ['#4f86e8', '#d65aa8', '#ff8a2a', '#5cc05a', '#9a6434'];
const CREAM = '#fff8e8';
const DIE_S = 0.2;

export const PRIO = { info: 1, chain: 2, danger: 3, bonk: 4 } as const;

type Crate = {
  el: HTMLDivElement;
  use: SVGUseElement;
  kind: number;
  c: number;
  y: number;
  vy: number;
  target: number;
  sq: number;
  /** -1 alive, else seconds since it popped. */
  die: number;
  on: boolean;
  last: string;
};

type Part = { el: HTMLDivElement; on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number; rot: number; vr: number; size: number; g: number; last: string };

type Geo = { W: number; H: number; S: number; x0: number; soil: number };

const div = (cls: string, parent: HTMLElement): HTMLDivElement => {
  const d = document.createElement('div');
  d.className = cls;
  parent.append(d);
  return d;
};

const mustQuery = <T extends Element>(root: ParentNode, sel: string, kind: { new (): T }): T => {
  const el = root.querySelector(sel);
  if (!(el instanceof kind)) throw new Error(`flat view: missing ${sel}`);
  return el;
};

/** Sets an SVG attribute only when it changed (cached on a record). */
const setAttr = (el: Element, name: string, value: string, cache: Map<Element, string>): void => {
  if (cache.get(el) === value) return;
  cache.set(el, value);
  el.setAttribute(name, value);
};

export class FlatScene {
  readonly world: HTMLDivElement;
  private g: Geo = { W: 1, H: 1, S: 40, x0: 0, soil: 0 };
  private cols = 6;
  private rows = 10;
  private reduced: boolean;
  private quiet = false;

  // layers
  private sundown: HTMLDivElement;
  private hills: HTMLDivElement;
  private ground: HTMLDivElement;
  private back: SVGSVGElement;
  private front: SVGSVGElement;
  private lane: HTMLDivElement;
  private danger: HTMLDivElement;
  private crateLayer: HTMLDivElement;
  private markLayer: HTMLDivElement;
  private marks: HTMLDivElement[] = [];
  private ring: HTMLDivElement;
  private ringArc: SVGCircleElement;
  private dline: HTMLDivElement;
  private dlineIn: HTMLDivElement;
  private crest: HTMLDivElement;
  private crestUse: SVGUseElement;
  private clover: HTMLDivElement;
  private fox: HTMLDivElement;
  private projs: HTMLDivElement[] = [];
  private partLayer: HTMLDivElement;
  private floatLayer: HTMLDivElement;
  private mole: HTMLDivElement;
  private callout: HTMLDivElement;
  private bubble: HTMLDivElement;
  private wash: HTMLDivElement;

  // character parts
  private cl: { svg: SVGSVGElement; earL: SVGGElement; earR: SVGGElement; eyes: SVGGElement; open: SVGGElement; wide: SVGGElement; happy: SVGGElement; x: SVGGElement; stars: SVGGElement };
  private fx: { body: SVGGElement; acorn: SVGGElement; open: SVGGElement; happy: SVGGElement };
  private attrs = new Map<Element, string>();
  private styles = new Map<HTMLElement, string>();
  private opas = new Map<HTMLElement, number>();

  // state
  private crates: Crate[] = [];
  private grid: (Crate | null)[] = [];
  private parts: Part[] = [];
  private partNext = 0;
  private colTop: number[] = [];
  private shakeA = 0;
  private crestX = 0;
  private crestPop = 1;
  private lockV = -10;
  private locks = 0;
  private lastLandT = 0;
  private clY = 0;
  private clVy = 0;
  private clSq = 0;
  private clStretch = 0;
  private earA = 0;
  private earV = 0;
  private cheerV = -10;
  private bonkV = -10;
  private koOn = false;
  private result: 'win' | 'lose' | null = null;
  private foxCheerV = -10;
  private foxThrowV = -10;
  private thrown = new Set<number>();
  private co = { t0: -10, dur: 1, until: 0, prio: 0 };
  private bub = { t0: -10 };
  /** Clover's position in columns (fractional while hopping). */
  private clCol = 0;
  private floats: { el: HTMLDivElement; on: boolean; x: number; y: number; t0: number }[] = [];
  private moleT0 = -10;
  private duskOn = false;
  private duskK = 0;
  private trees: HTMLDivElement[] = [];
  private moleX = 0;
  /** The view clock (s) of the frame being drawn. */
  private now = 0;
  private twistId = 'classic';
  /** Column centres in view px (QA tools read them). */
  colCenters: number[] = [];

  constructor(root: HTMLElement) {
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sprite = document.createElementNS(SVG_NS, 'svg');
    sprite.setAttribute('class', 'fv-sprite');
    sprite.setAttribute('aria-hidden', 'true');
    sprite.innerHTML = TILE_SYMBOLS;
    root.append(sprite);

    const sky = div('fv-sky', root);
    div('fv-sun', sky);
    for (let i = 0; i < 3; i++) div(`fv-cloud fv-cloud-${i}`, sky);
    this.sundown = div('fv-sundown', root);
    this.hills = div('fv-hills-wrap', root);
    this.hills.innerHTML = HILLS_SVG;
    for (let i = 0; i < 4; i++) {
      const tr = div(`fv-tree fv-tree-${i}`, root);
      tr.innerHTML = TREE_SVG;
      this.trees.push(tr);
    }
    this.ground = div('fv-ground', root);
    div('fv-fence', this.ground);

    this.world = div('fv-world', root);
    const w = this.world;
    this.back = this.planterSvg('fv-planter fv-back', w);
    this.lane = div('fv-lane', w);
    this.danger = div('fv-danger', w);
    this.crateLayer = div('fv-crates', w);
    for (let i = 0; i < CRATE_POOL; i++) {
      const el = div('fv-crate', this.crateLayer);
      el.innerHTML = crateMarkup(0);
      this.crates.push({ el, use: mustQuery(el, 'use', SVGUseElement), kind: 0, c: 0, y: 0, vy: 0, target: 0, sq: 0, die: -1, on: false, last: '' });
    }
    this.front = this.planterSvg('fv-planter fv-front', w);
    this.mole = div('fv-mole', w);
    this.mole.innerHTML = MOLE_SVG;
    this.markLayer = div('fv-marks', w);
    for (let c = 0; c < 6; c++) this.marks.push(div('fv-mark', this.markLayer));
    this.dline = div('fv-dline', w);
    this.dlineIn = div('fv-dline-in', this.dline);
    this.ring = div('fv-ring', w);
    this.ring.innerHTML = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle class="fv-ring-bg" r="44"/><circle class="fv-ring-track" r="44"/><circle class="fv-ring-arc" r="44" pathLength="100" transform="rotate(-90)"/></svg>`;
    this.ringArc = mustQuery(this.ring, '.fv-ring-arc', SVGCircleElement);
    this.crest = div('fv-crate fv-crest', w);
    this.crest.innerHTML = crateMarkup(0);
    this.crestUse = mustQuery(this.crest, 'use', SVGUseElement);
    this.clover = div('fv-clover', w);
    this.clover.innerHTML = CLOVER_SVG;
    const csvg = mustQuery(this.clover, 'svg', SVGSVGElement);
    this.cl = {
      svg: csvg,
      earL: mustQuery(csvg, '.ear-l', SVGGElement),
      earR: mustQuery(csvg, '.ear-r', SVGGElement),
      eyes: mustQuery(csvg, '.eyes', SVGGElement),
      open: mustQuery(csvg, '.e-open', SVGGElement),
      wide: mustQuery(csvg, '.e-wide', SVGGElement),
      happy: mustQuery(csvg, '.e-happy', SVGGElement),
      x: mustQuery(csvg, '.e-x', SVGGElement),
      stars: mustQuery(csvg, '.stars', SVGGElement),
    };
    this.fox = div('fv-fox', w);
    this.fox.innerHTML = FOX_SVG;
    this.fx = {
      body: mustQuery(this.fox, '.fx-body', SVGGElement),
      acorn: mustQuery(this.fox, '.fx-acorn', SVGGElement),
      open: mustQuery(this.fox, '.e-open', SVGGElement),
      happy: mustQuery(this.fox, '.e-happy', SVGGElement),
    };
    for (let i = 0; i < PROJ_POOL; i++) {
      const p = div('fv-proj', w);
      p.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><use href="#fv-acorn"/></svg>`;
      this.projs.push(p);
    }
    this.partLayer = div('fv-parts', w);
    for (let i = 0; i < PART_POOL; i++) this.parts.push({ el: div('fv-p', this.partLayer), on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, rot: 0, vr: 0, size: 1, g: 1, last: '' });
    this.floatLayer = div('fv-floats', w);
    for (let i = 0; i < 8; i++) this.floats.push({ el: div('fv-float', this.floatLayer), on: false, x: 0, y: 0, t0: -10 });
    this.bubble = div('fv-bubble', w);
    this.callout = div('fv-callout', w);
    this.callout.setAttribute('role', 'status');
    this.wash = div('fv-wash', root);
  }

  private planterSvg(cls: string, parent: HTMLElement): SVGSVGElement {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('preserveAspectRatio', 'none');
    parent.append(s);
    return s;
  }

  /** The planter drawings for a board of cols x rows (units: one row = 1). */
  private drawPlanter(): void {
    const { cols, rows } = this;
    const k = 0.055;
    const ink = '#5a3417';
    const top = -rows;
    this.back.setAttribute('viewBox', `-1 ${top - 0.6} ${cols + 2} ${rows + 1}`);
    this.front.setAttribute('viewBox', `-1 ${top - 0.6} ${cols + 2} ${rows + 1}`);
    let planks = '';
    for (let c = 1; c < cols; c++) planks += `M${c} ${top}V0`;
    let grain = '';
    for (let c = 0; c < cols; c++) for (let r = 1; r < rows; r += 3) grain += `M${c + 0.25} ${-r - (c % 2) * 1.4}h0.3`;
    this.back.innerHTML = `<rect x="0" y="${top}" width="${cols}" height="${rows}" fill="#6b4524"/>
      <path d="${planks}" stroke="${ink}" stroke-width="${k}" opacity=".55"/>
      <path d="${grain}" stroke="#5a3417" stroke-width="0.04" stroke-linecap="round" opacity=".5"/>
      <rect x="0" y="-0.14" width="${cols}" height="0.14" fill="#4a2e16"/>`;
    const post = (x: number): string =>
      `<rect x="${x}" y="${top - 0.38}" width="0.42" height="${rows + 0.44}" rx="0.13" fill="#d9a566" stroke="${ink}" stroke-width="${k}"/><path d="M${x + 0.13} ${top - 0.12}V-0.3" stroke="#f0c98f" stroke-width="0.065" stroke-linecap="round"/>`;
    this.front.innerHTML = `<rect x="-0.42" y="${top - 0.22}" width="${cols + 0.84}" height="0.24" rx="0.08" fill="#e0a85f" stroke="${ink}" stroke-width="${k * 0.9}"/>
      ${post(-0.42)}${post(cols)}
      <rect x="-0.6" y="-0.06" width="${cols + 1.2}" height="0.3" rx="0.1" fill="#c98f4c" stroke="${ink}" stroke-width="${k}"/>`;
  }

  setTwist(id: string): void {
    this.twistId = id;
  }

  /** Silent attract loop: no callouts or bubbles either. */
  setQuiet(q: boolean): void {
    this.quiet = q;
  }

  // ------------------------------------------------------------------ layout

  /** Places everything for a view of W x H with the board's usable band [top, bottom]. */
  layout(W: number, H: number, top: number, bottom: number, run: RabbitRun): void {
    const rules = run.game.rules;
    if (rules.cols !== this.cols || rules.rows !== this.rows || this.colCenters.length === 0) {
      this.cols = rules.cols;
      this.rows = rules.rows;
      this.drawPlanter();
    }
    const band = Math.max(60, bottom - top);
    const S = Math.max(14, Math.floor(Math.min(W / BOARD_W, band / (BOARD_UP + BOARD_DOWN), 64)));
    const x0 = Math.round(W / 2 - (this.cols * S) / 2);
    const soil = Math.round(bottom - BOARD_DOWN * S);
    this.g = { W, H, S, x0, soil };
    const root = this.world.parentElement;
    root?.style.setProperty('--s', `${S}px`);
    const px = (el: HTMLElement, l: number, t: number, w: number, h: number): void => {
      el.style.left = `${Math.round(l)}px`;
      el.style.top = `${Math.round(t)}px`;
      el.style.width = `${Math.round(w)}px`;
      el.style.height = `${Math.round(h)}px`;
    };
    const rows = this.rows;
    const groundY = soil + 0.24 * S;
    const hillsH = Math.min(H * 0.3, 4.2 * S);
    px(this.hills, 0, groundY - hillsH, W, hillsH + 2);
    px(this.ground, 0, groundY, W, Math.max(0, H - groundY));
    // Trees on the hills either side of the planter, where there is room for them.
    const side = x0 - 1.4 * S;
    const spots = [0.3, 0.72];
    this.trees.forEach((tr, i) => {
      const left = i < 2;
      const f = spots[i % 2] ?? 0.5;
      const th = (2.6 + (i % 2) * 0.8) * S;
      const tw = th * 0.75;
      const cx = left ? side * f : W - side * f;
      const fits = side > tw * 1.1;
      tr.style.visibility = fits ? 'visible' : 'hidden';
      px(tr, cx - tw / 2, groundY - th - (i % 2 === 0 ? 0.5 * S : 0.1 * S), tw, th);
    });
    for (const el of [this.back, this.front]) {
      el.style.left = `${x0 - S}px`;
      el.style.top = `${soil - (rows + 0.6) * S}px`;
      el.style.width = `${(this.cols + 2) * S}px`;
      el.style.height = `${(rows + 1) * S}px`;
    }
    px(this.lane, x0, soil - rows * S, S, rows * S);
    px(this.danger, x0, soil - (rows - 2) * S - 2, this.cols * S, 4);
    px(this.crateLayer, x0, soil - (rows + 2) * S, this.cols * S, (rows + 2) * S);
    const k = (S / 38) * 1.05;
    px(this.clover, 0, 0, CLOVER_BOX.w * k, CLOVER_BOX.h * k);
    this.clover.style.transformOrigin = `${-CLOVER_BOX.x * k}px ${-CLOVER_BOX.y * k}px`;
    const fk = (S / 38) * 1.0;
    const foxX = x0 + this.cols * S + 0.21 * S;
    const foxY = soil - (rows + 0.38) * S;
    px(this.fox, foxX + FOX_BOX.x * fk, foxY + FOX_BOX.y * fk, FOX_BOX.w * fk, FOX_BOX.h * fk);
    this.fox.style.transformOrigin = `${-FOX_BOX.x * fk}px ${-FOX_BOX.y * fk}px`;
    px(this.ring, 0, 0, 2 * RING_R * S, 2 * RING_R * S);
    px(this.dline, 0, 0, 6, (rows + 3) * S);
    px(this.dlineIn, 0, 0, 6, (rows + 3) * S);
    px(this.crest, 0, 0, S, S);
    px(this.mole, 0, 0, 0.9 * S, 0.58 * S);
    for (const p of this.projs) px(p, 0, 0, 0.55 * S, 0.55 * S);
    for (const m of this.marks) px(m, 0, 0, 0.9 * S, 0.34 * S);
    this.colCenters = Array.from({ length: this.cols }, (_, c) => Math.round(x0 + (c + 0.5) * S));
    for (const cr of this.crates) cr.last = '';
    this.styles.clear();
    this.callout.style.maxWidth = `${Math.max(160, this.cols * S + 0.8 * S)}px`;
    this.callout.style.left = `${x0 + (this.cols * S) / 2}px`;
    this.callout.style.top = `${soil - (rows - 1.2) * S}px`;
  }

  /** The column under a view x (clamped), or null before layout. */
  columnAt(x: number): number {
    const { S, x0 } = this.g;
    return Math.max(0, Math.min(this.cols - 1, Math.floor((x - x0) / S)));
  }

  /** Bottom of the board in view px (QA). */
  boardRect(): { left: number; top: number; right: number; bottom: number } {
    const { S, x0, soil } = this.g;
    return { left: x0 - 1.25 * S, top: soil - BOARD_UP * S, right: x0 + (this.cols + 1.25) * S, bottom: soil + BOARD_DOWN * S };
  }

  // ------------------------------------------------------------------ helpers

  private tf(el: HTMLElement, v: string): void {
    if (this.styles.get(el) === v) return;
    this.styles.set(el, v);
    el.style.transform = v;
  }

  private op(el: HTMLElement, v: number): void {
    const o = Math.round(v * 100) / 100;
    if (this.opas.get(el) === o) return;
    this.opas.set(el, o);
    el.style.opacity = String(o);
  }

  private sx(c: number): number {
    return this.g.x0 + (c + 0.5) * this.g.S;
  }

  /** View y of a height in rows above the soil. */
  private sy(rowsUp: number): number {
    return this.g.soil - rowsUp * this.g.S;
  }

  /** Where Clover's feet go on column c (rows): the stack top, or the rim when full. */
  private stand(c: number): number {
    const t = this.colTop[c] ?? 0;
    return t >= this.rows - 0.01 ? this.rows + 0.22 : t;
  }

  // ------------------------------------------------------------------ board sprites

  private take(kind: number, c: number, y: number, target: number): Crate | null {
    const cr = this.crates.find((x) => !x.on);
    if (!cr) return null;
    cr.on = true;
    cr.die = -1;
    cr.c = c;
    cr.y = y;
    cr.vy = 0;
    cr.target = target;
    cr.sq = 0;
    cr.last = '';
    if (cr.kind !== kind) {
      cr.kind = kind;
      cr.use.setAttribute('href', `#fv-t${kind}`);
    }
    cr.el.style.visibility = 'visible';
    return cr;
  }

  private free(cr: Crate): void {
    cr.on = false;
    cr.el.style.visibility = 'hidden';
    cr.el.style.opacity = '1';
    this.opas.delete(cr.el);
  }

  private kill(cr: Crate): void {
    cr.die = 0;
  }

  /** Rebuild every crate from the board (new run, new day). */
  reset(run: RabbitRun): void {
    const b = run.game.board;
    this.cols = b.cols;
    this.rows = b.rows;
    for (const cr of this.crates) this.free(cr);
    this.grid = new Array<Crate | null>(b.cols * b.rows).fill(null);
    for (let r = 0; r < b.rows; r++)
      for (let c = 0; c < b.cols; c++) {
        const v = b.cells[r * b.cols + c] ?? EMPTY;
        if (v !== EMPTY) this.grid[r * b.cols + c] = this.take(tileKind(v), c, r, r);
      }
    for (const p of this.parts) {
      p.on = false;
      p.el.style.opacity = '0';
      p.last = '';
    }
    this.crestX = rabbitCol(run);
    this.crestPop = 1;
    this.lockV = -10;
    this.locks = 0;
    this.lastLandT = 0;
    this.clY = 0;
    this.clVy = 0;
    this.koOn = false;
    this.result = null;
    this.bonkV = -10;
    this.cheerV = -10;
    this.foxCheerV = -10;
    this.thrown.clear();
    this.clearCallouts();
    this.computeTops();
    this.clY = this.stand(rabbitCol(run));
  }

  /** Board matches the engine: anything an event missed is fixed here. */
  private reconcile(run: RabbitRun): void {
    const b = run.game.board;
    for (let i = 0; i < b.cells.length; i++) {
      const v = b.cells[i] ?? EMPTY;
      const cr = this.grid[i] ?? null;
      if (v === EMPTY) {
        if (cr) {
          this.kill(cr);
          this.grid[i] = null;
        }
      } else if (!cr) {
        const r = Math.floor(i / b.cols);
        this.grid[i] = this.take(tileKind(v), i % b.cols, r, r);
      } else if (cr.kind !== tileKind(v)) {
        cr.kind = tileKind(v);
        cr.use.setAttribute('href', `#fv-t${cr.kind}`);
      }
    }
  }

  private computeTops(): void {
    const { cols, rows } = this;
    for (let c = 0; c < cols; c++) {
      let top = 0;
      for (let r = rows - 1; r >= 0; r--) {
        const cr = this.grid[r * cols + c];
        if (cr) {
          top = Math.max(top, cr.y + 1);
          break;
        }
      }
      this.colTop[c] = top;
    }
  }

  // ------------------------------------------------------------------ fx

  private burst(x: number, y: number, color: string, n: number, speed: number, size: number, life = 0.6, gravity = 1): void {
    if (this.reduced) n = Math.ceil(n / 3);
    const S = this.g.S;
    for (let i = 0; i < n; i++) {
      const p = this.parts[this.partNext];
      this.partNext = (this.partNext + 1) % PART_POOL;
      if (!p) continue;
      const a = Math.random() * Math.PI * 2;
      const v = speed * S * (0.4 + Math.random() * 0.8);
      p.on = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - speed * S * 0.5;
      p.age = 0;
      p.life = life * (0.7 + Math.random() * 0.6);
      p.rot = Math.random() * 360;
      p.vr = (Math.random() - 0.5) * 720;
      p.size = size * S * (0.6 + Math.random() * 0.7);
      p.g = gravity;
      p.last = '';
      p.el.style.background = color;
      p.el.style.borderRadius = i % 3 === 0 ? '50%' : '22%';
    }
  }

  private dust(x: number, y: number, n: number): void {
    this.burst(x, y, '#e8dcc0', n, 1.2, 0.14, 0.45, 0.2);
  }

  private float(text: string, x: number, y: number, big: boolean): void {
    if (this.quiet) return;
    const f = this.floats.find((o) => !o.on) ?? this.floats[0];
    if (!f) return;
    f.on = true;
    f.x = x;
    f.y = y;
    f.t0 = this.now;
    f.el.textContent = text;
    f.el.className = `fv-float${big ? ' big' : ''}`;
  }

  /** One message over the planter; a higher priority replaces the one on screen, a lower one is dropped. */
  say(text: string, prio: number, kind: '' | 'good' | 'rival' = ''): void {
    if (this.quiet) return;
    const now = this.now;
    if (now < this.co.until && prio < this.co.prio) return;
    this.co.prio = prio;
    this.co.t0 = now;
    this.co.dur = prio >= PRIO.danger ? 1.15 : 1.0;
    this.co.until = now + this.co.dur;
    this.callout.textContent = text;
    this.callout.className = `fv-callout${kind ? ` ${kind}` : ''}`;
  }

  /** A word over Clover's head (BONK!, Close!). */
  private sayClover(text: string, kind: 'good' | 'rival'): void {
    if (this.quiet) return;
    this.bub.t0 = this.now;
    this.bubble.textContent = text;
    this.bubble.className = `fv-bubble ${kind}`;
  }

  clearCallouts(): void {
    this.co.until = 0;
    this.co.t0 = -10;
    this.bub.t0 = -10;
    this.moleT0 = -10;
    for (const f of this.floats) f.on = false;
    this.op(this.callout, 0);
    this.op(this.bubble, 0);
    this.op(this.mole, 0);
    for (const f of this.floats) this.op(f.el, 0);
  }

  private shake(a: number): void {
    if (!this.reduced) this.shakeA = Math.max(this.shakeA, a);
  }

  /** Callouts, the bubble, score floats and the mole, on the view's clock (they pause with it). */
  private updateWords(now: number): void {
    const S = this.g.S;
    const ease = (u: number): number => 1 - (1 - u) * (1 - u);
    // Callout: pop in, hold, drift up and fade.
    const cu = (now - this.co.t0) / this.co.dur;
    if (cu >= 0 && cu < 1) {
      const sc = this.reduced ? 1 : cu < 0.12 ? 0.5 + (cu / 0.12) * 0.62 : cu < 0.22 ? 1.12 - ((cu - 0.12) / 0.1) * 0.12 : 1;
      const dy = cu > 0.8 && !this.reduced ? ((cu - 0.8) / 0.2) * -0.25 * S : 0;
      this.op(this.callout, cu < 0.1 ? cu / 0.1 : cu > 0.8 ? 1 - (cu - 0.8) / 0.2 : 1);
      this.tf(this.callout, `translate(-50%,-50%) translate3d(0,${dy.toFixed(1)}px,0) scale(${sc.toFixed(3)})`);
    } else this.op(this.callout, 0);
    // Bubble over Clover.
    const bu = (now - this.bub.t0) / 0.9;
    if (bu >= 0 && bu < 1) {
      const sc = this.reduced ? 1 : bu < 0.15 ? 0.5 + (bu / 0.15) * 0.6 : bu < 0.25 ? 1.1 - ((bu - 0.15) / 0.1) * 0.1 : 1;
      this.op(this.bubble, bu < 0.1 ? bu / 0.1 : bu > 0.75 ? 1 - (bu - 0.75) / 0.25 : 1);
      // Follows Clover: just above his ears.
      const bx = this.sx(this.clCol);
      const by = this.sy(this.clY + 1.5) - (bu > 0.75 ? (bu - 0.75) * 40 : 0);
      this.tf(this.bubble, `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0) translate(-50%,-100%) scale(${sc.toFixed(3)})`);
    } else this.op(this.bubble, 0);
    // Score floats.
    for (const f of this.floats) {
      if (!f.on) continue;
      const u = (now - f.t0) / 0.95;
      if (u >= 1 || u < 0) {
        f.on = false;
        this.op(f.el, 0);
        continue;
      }
      const sc = u < 0.2 ? 0.6 + (u / 0.2) * 0.48 : 1.08 - Math.min(1, (u - 0.2) / 0.2) * 0.08;
      this.op(f.el, u < 0.2 ? u / 0.2 : 1 - ease((u - 0.2) / 0.8) * (u > 0.6 ? 1 : 0.4));
      this.tf(f.el, `translate3d(${f.x.toFixed(1)}px,${(f.y - ease(u) * 1.1 * S).toFixed(1)}px,0) translate(-50%,-50%) scale(${sc.toFixed(3)})`);
    }
    // Mole: up from the soil, a look around, back down.
    const mu = (now - this.moleT0) / 1.1;
    if (mu >= 0 && mu < 1) {
      const up = mu < 0.2 ? mu / 0.2 : mu > 0.7 ? 1 - (mu - 0.7) / 0.3 : 1;
      this.op(this.mole, Math.min(1, up * 2));
      this.tf(this.mole, `translate3d(${this.moleX.toFixed(1)}px,${(this.g.soil + 0.1 * S - up * 0.55 * S).toFixed(1)}px,0)`);
    } else this.op(this.mole, 0);
  }

  // ------------------------------------------------------------------ events

  /** Plays one run event (visuals and callouts; the view plays the sounds). */
  onEvent(e: RabbitEvent, run: RabbitRun, now: number): void {
    this.now = now;
    switch (e.type) {
      case 'engine':
        this.onEngine(e.e, run, now);
        break;
      case 'hop':
        this.clStretch = 1;
        break;
      case 'crestLock':
        this.lockV = now;
        this.locks++;
        if (this.locks <= 3 && e.col === rabbitCol(run)) this.say('Hop!', PRIO.danger);
        break;
      case 'crestLand':
        this.crestPop = 0;
        this.lastLandT = e.t;
        if (!e.placed) this.say('Row full!', PRIO.danger, 'rival');
        break;
      case 'bonk': {
        this.bonkV = now;
        this.shake(0.1);
        const x = this.sx(e.col);
        const y = this.sy(this.clY + 1.3);
        this.burst(x, y, '#ffd23a', 7, 1.6, 0.13, 0.5, 0.6);
        this.burst(x, y, CREAM, 4, 1, 0.16, 0.4, 0.2);
        this.sayClover('BONK!', 'rival');
        break;
      }
      case 'nearMiss': {
        const x = this.sx(e.col);
        this.dust(x, this.sy(this.stand(e.col) + 0.3), 6);
        this.sayClover('Close!', 'good');
        break;
      }
      case 'aim':
      case 'aimLock':
        break;
    }
  }

  private onEngine(e: GameEvent, run: RabbitRun, now: number): void {
    const { cols } = this;
    switch (e.type) {
      case 'drop': {
        const i = e.row * cols + e.col;
        const old = this.grid[i];
        if (old) this.kill(old);
        const cr = this.take(tileKind(e.color), e.col, e.row, e.row);
        if (cr) cr.sq = 1;
        this.grid[i] = cr;
        this.dust(this.sx(e.col), this.sy(e.row), 4);
        break;
      }
      case 'reject':
        if (e.reason === 'full') this.say('Row full!', PRIO.danger, 'rival');
        break;
      case 'pop': {
        let sx = 0;
        let sy = 0;
        for (const p of e.cells) {
          const cr = this.grid[p.r * cols + p.c];
          if (cr) this.kill(cr);
          this.grid[p.r * cols + p.c] = null;
          const x = this.sx(p.c);
          const y = this.sy(p.r + 0.5);
          sx += x;
          sy += y;
          const col = COLORS[tileKind(p.color)] ?? CREAM;
          this.burst(x, y, col, 4 + Math.min(4, e.step), 2.4 + e.step * 0.3, 0.16, 0.6);
          this.burst(x, y, CREAM, 2, 2, 0.1, 0.45);
        }
        for (const p of e.stones) {
          const cr = this.grid[p.r * cols + p.c];
          if (cr) this.kill(cr);
          this.grid[p.r * cols + p.c] = null;
          this.burst(this.sx(p.c), this.sy(p.r + 0.5), '#9a6434', 5, 2, 0.15, 0.6);
        }
        const moving: [Crate | null, number, number][] = [];
        for (const f of e.falls) {
          const i = f.fromR * cols + f.c;
          moving.push([this.grid[i] ?? null, f.c, f.toR]);
          this.grid[i] = null;
        }
        for (const [cr, c, r] of moving) {
          if (!cr) continue;
          cr.target = r;
          this.grid[r * cols + c] = cr;
        }
        const n = Math.max(1, e.cells.length);
        const cx = sx / n;
        const cy = sy / n;
        this.float(`+${e.gained}`, cx, cy, e.step >= 2);
        if (e.step >= 2) {
          this.cheerV = now;
          this.say(`${e.step} chain!`, PRIO.chain);
          this.shake(0.04 * e.step);
        }
        break;
      }
      case 'rise': {
        const { rows } = this;
        for (let r = rows - 1; r >= 0; r--)
          for (let c = 0; c < cols; c++) {
            const cr = this.grid[r * cols + c] ?? null;
            if (!cr) continue;
            if (r + 1 >= rows) this.kill(cr);
            else {
              cr.target = r + 1;
              this.grid[(r + 1) * cols + c] = cr;
            }
            this.grid[r * cols + c] = null;
          }
        for (let c = 0; c < cols; c++) {
          const v = e.row[c];
          if (v === undefined) continue;
          this.grid[c] = this.take(tileKind(v), c, -1, 0);
        }
        this.shake(0.08);
        for (let c = 0; c < cols; c += 2) this.dust(this.sx(c + 0.5), this.sy(0), 3);
        if (this.twistId === 'rush' && !this.quiet) this.molePeek(e.index % cols);
        break;
      }
      case 'stonesBlocked': {
        // The smashed stones are the last ones of the attack: burst them where they are.
        const a = run.game.attacks[e.id];
        if (a) for (let i = e.remaining; i < e.remaining + e.count; i++) {
          const p = this.projPos(run, a.id, i, a.stones, a.deadline, a.cols[i] ?? 0);
          this.burst(p.x, p.y, '#c98a4a', 6, 2, 0.15, 0.5);
          this.burst(p.x, p.y, '#ffd23a', 4, 1.6, 0.1, 0.4);
        }
        this.say(e.count > 1 ? `Cracked ${e.count} acorns!` : 'Cracked an acorn!', PRIO.chain, 'good');
        break;
      }
      case 'stonesLand': {
        for (const p of e.cells) {
          const i = p.r * cols + p.c;
          const old = this.grid[i];
          if (old) this.kill(old);
          const cr = this.take(4, p.c, p.r + 0.7, p.r);
          if (cr) cr.vy = 6;
          this.grid[i] = cr;
          this.dust(this.sx(p.c), this.sy(p.r), 5);
        }
        this.shake(0.3);
        if (e.cells.length > 0) this.say(e.cells.length > 1 ? `${e.cells.length} acorns in` : 'Acorn in', PRIO.chain, 'rival');
        break;
      }
      case 'ko':
        this.koOn = true;
        this.shake(1);
        this.say('Planter full!', PRIO.bonk, 'rival');
        this.burst(this.sx(e.col), this.sy(this.rows), '#e8dcc0', 14, 2.4, 0.18, 0.8, 0.5);
        break;
      default:
        break;
    }
  }

  private molePeek(col: number): void {
    this.moleT0 = this.now;
    this.moleX = this.sx(col) - 0.45 * this.g.S;
  }

  foxCheer(now: number): void {
    this.foxCheerV = now;
  }

  cheer(now: number): void {
    this.cheerV = now;
  }

  setResult(win: boolean): void {
    this.result = win ? 'win' : 'lose';
  }

  // ------------------------------------------------------------------ frame

  /** Paw position (view px) the acorns leave from. */
  private paw(): { x: number; y: number } {
    const { S, x0, soil } = this.g;
    return { x: x0 + this.cols * S + 0.21 * S - 0.7 * S, y: soil - (this.rows + 0.38) * S - 0.45 * S };
  }

  /** Where stone idx of an attack is now (view px): beside Bramble before the throw, then on its arc. */
  private projPos(run: RabbitRun, attack: number, idx: number, stones: number, deadline: number, fallbackCol: number): { x: number; y: number; p: number } {
    const S = this.g.S;
    const aim = run.aims.find((m) => m.attack === attack && m.idx === idx);
    const col = aim ? aim.col : fallbackCol;
    const start = deadline - FLIGHT_MS + (stones - 1 - idx) * 70;
    const p = Math.max(0, Math.min(1, (run.t - start) / Math.max(1, deadline - start)));
    const from = this.paw();
    const tx = this.sx(col);
    const ty = this.sy(this.stand(col) + 0.28);
    const boardTop = this.g.soil - BOARD_UP * S + 0.3 * S;
    const cy = Math.max(boardTop, Math.min(from.y, ty) - 2.2 * S);
    const cx = (from.x + tx) / 2;
    const u = 1 - p;
    return { x: u * u * from.x + 2 * u * p * cx + p * p * tx, y: u * u * from.y + 2 * u * p * cy + p * p * ty, p };
  }

  /** Draws one frame. `playing`: a live or attract run (cues and rings on). */
  update(sim: FlatSim, dt: number, now: number): void {
    const run = sim.run;
    const s = run.game;
    const { S } = this.g;
    const cols = this.cols;
    const rows = this.rows;
    const playing = (sim.mode === 'playing' || sim.mode === 'attract') && !s.over;
    const t = run.t;
    this.now = now;

    this.reconcile(run);

    // Crates: gravity down to their row, quick slide up on a rise, squash on landing, pop out.
    for (const cr of this.crates) {
      if (!cr.on) continue;
      if (cr.die >= 0) {
        cr.die += dt;
        const k = cr.die / DIE_S;
        if (k >= 1) {
          this.free(cr);
          continue;
        }
        const sc = 1 + k * 0.35;
        this.tf(cr.el, `translate3d(${(cr.c * S).toFixed(1)}px,${((rows + 1 - cr.y) * S).toFixed(1)}px,0) scale(${sc.toFixed(3)})`);
        this.op(cr.el, 1 - k);
        continue;
      }
      if (cr.y > cr.target) {
        cr.vy += GRAVITY * dt;
        cr.y -= cr.vy * dt;
        if (cr.y <= cr.target) {
          cr.y = cr.target;
          if (cr.vy > 4) cr.sq = Math.min(1, cr.vy / 14);
          cr.vy = 0;
        }
      } else if (cr.y < cr.target) {
        cr.y = Math.min(cr.target, cr.y + Math.max(dt * 2, (cr.target - cr.y) * Math.min(1, dt * 12)));
      }
      cr.sq = Math.max(0, cr.sq - dt * 6);
      const q = this.reduced ? 0 : cr.sq;
      const v = `translate3d(${(cr.c * S).toFixed(1)}px,${((rows + 1 - cr.y) * S).toFixed(1)}px,0) scale(${(1 + 0.16 * q).toFixed(3)},${(1 - 0.2 * q).toFixed(3)})`;
      if (v !== cr.last) {
        cr.last = v;
        cr.el.style.transform = v;
      }
    }
    this.computeTops();

    // Lane and danger line.
    const here = rabbitCol(run);
    const c = run.crest;
    const laneCol = c.falling ? c.col : here;
    this.tf(this.lane, `translate3d(${laneCol * S}px,0,0)`);
    this.op(this.lane, playing ? 1 : 0);
    this.lane.classList.toggle('lock', playing && c.falling);
    let maxH = 0;
    for (let i = 0; i < cols; i++) maxH = Math.max(maxH, this.colTop[i] ?? 0);
    this.danger.classList.toggle('hot', playing && maxH >= rows - 2);

    // Clover.
    this.updateClover(run, dt, now, playing);

    // The next crate: follows him at the top, quivers before it commits, falls, lands.
    const top = Math.max(HOVER, this.clY + 2.2);
    let cy = top + (this.reduced ? 0 : Math.sin(now * 3) * 0.05);
    let wobble = 0;
    const clX = run.rabbit.x;
    if (c.falling) {
      this.crestX = c.col;
      const landY = (this.colTop[c.col] ?? 0) + 0.5;
      const d = Math.max(0, top - landY);
      const fall = warnMs(run.tun) * Math.sqrt(Math.min(1, d / (HOVER - 0.5)));
      const left = Math.max(0, c.landT - t);
      if (left > fall) {
        cy = top;
        wobble = this.reduced ? 0 : Math.sin(now * 38) * 0.05;
      } else {
        const k = 1 - left / Math.max(1, fall);
        cy = top - d * k * k;
      }
    } else {
      this.crestX += (clX - this.crestX) * Math.min(1, dt * 12);
      const toLock = run.nextLockT - t;
      if (toLock < 300 && toLock > 0 && playing && !this.reduced) {
        const k = 1 - toLock / 300;
        cy += k * 0.15;
        wobble = Math.sin(now * 60) * 0.03 * k;
      }
    }
    this.crestPop = Math.min(1, this.crestPop + dt * 5);
    const pop = 1 - Math.pow(1 - this.crestPop, 3);
    const sinceLock = now - this.lockV;
    const punch = c.falling && sinceLock < 0.2 && !this.reduced ? Math.sin((sinceLock / 0.2) * Math.PI) * 0.14 : 0;
    const kind = tileKind(s.queue[0] ?? 0);
    if (this.crestUse.dataset.k !== String(kind)) {
      this.crestUse.dataset.k = String(kind);
      this.crestUse.setAttribute('href', `#fv-t${kind}`);
    }
    const crx = this.sx(this.crestX + wobble);
    const cry = this.sy(cy + (1 - pop) * 0.4);
    const csc = (0.25 + 0.75 * pop) * (1 + punch) * 0.86;
    this.tf(this.crest, `translate3d(${(crx - S / 2).toFixed(1)}px,${(cry - S / 2).toFixed(1)}px,0) scale(${csc.toFixed(3)})`);
    this.op(this.crest, playing || sim.mode === 'idle' ? 1 : 0);

    // Ring: fills while the crate follows him, snaps orange at the lock and drains over the fall.
    const ringY = c.falling ? top : cy;
    const rx = this.sx(this.crestX + wobble);
    const ry = this.sy(ringY);
    const R = RING_R * S;
    this.tf(this.ring, `translate3d(${(rx - R).toFixed(1)}px,${(ry - R).toFixed(1)}px,0)`);
    const charging = Math.max(1, run.nextLockT - this.lastLandT);
    const charge = Math.min(1, Math.max(0, 1 - (run.nextLockT - t) / charging));
    const left = c.falling ? Math.min(1, Math.max(0, (c.landT - t) / Math.max(1, c.landT - c.lockT))) : charge;
    setAttr(this.ringArc, 'stroke-dasharray', `${(left * 100).toFixed(1)} 100`, this.attrs);
    this.ring.classList.toggle('lock', c.falling);
    this.op(this.ring, playing && pop > 0.6 ? 1 : 0);

    // Dotted drop line from the ring down to Clover's head (when he is under it) or the stack top.
    const tcol = c.falling ? c.col : Math.max(0, Math.min(cols - 1, Math.round(this.crestX)));
    const under = tcol === here;
    const lineTop = ry + R + 2;
    const lineEnd = under ? this.sy(this.clY + 1.42) : this.sy((this.colTop[tcol] ?? 0) + 0.05);
    const len = Math.max(0, lineEnd - lineTop);
    const H = (rows + 3) * S;
    this.tf(this.dline, `translate3d(${(rx - 3).toFixed(1)}px,${lineTop.toFixed(1)}px,0)`);
    this.tf(this.dlineIn, `translate3d(0,${(len - H).toFixed(1)}px,0)`);
    this.op(this.dline, playing && pop > 0.6 && len > 4 && (!c.falling || cy >= top - 0.01) ? 1 : 0);
    this.dline.classList.toggle('lock', c.falling);

    // Acorn target marks (amber while they track him, red once locked).
    const marks = this.marks;
    const n = new Array<number>(cols).fill(0);
    const locked = new Array<boolean>(cols).fill(false);
    if (playing)
      for (const m of run.aims) {
        const a = s.attacks[m.attack];
        if (!a || m.idx >= a.remaining) continue;
        n[m.col] = (n[m.col] ?? 0) + 1;
        if (m.locked) locked[m.col] = true;
      }
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (!m) continue;
      const on = i < cols && (n[i] ?? 0) > 0;
      this.op(m, on ? 1 : 0);
      if (!on) continue;
      m.classList.toggle('lock', locked[i] ?? false);
      const pulse = this.reduced ? 1 : 1 + Math.sin(now * (locked[i] ? 14 : 6)) * 0.08;
      this.tf(m, `translate3d(${(this.sx(i) - 0.45 * S).toFixed(1)}px,${(this.sy(this.stand(i)) - 0.17 * S).toFixed(1)}px,0) scale(${pulse.toFixed(3)})`);
    }

    // Bramble and his acorns.
    this.updateFox(run, now, playing);
    let pi = 0;
    if (playing)
      for (const a of s.pending) {
        if (a.remaining <= 0) continue;
        for (let i = 0; i < a.remaining && pi < this.projs.length; i++) {
          const pos = this.projPos(run, a.id, i, a.stones, a.deadline, a.cols[i] ?? 0);
          if (pos.p <= 0) continue;
          if (!this.thrown.has(a.id)) {
            this.thrown.add(a.id);
            this.foxThrowV = now;
          }
          const el = this.projs[pi++];
          if (!el) break;
          this.op(el, 1);
          this.tf(el, `translate3d(${(pos.x - 0.275 * S).toFixed(1)}px,${(pos.y - 0.275 * S).toFixed(1)}px,0) rotate(${(pos.p * 540).toFixed(0)}deg)`);
        }
      }
    for (; pi < this.projs.length; pi++) {
      const el = this.projs[pi];
      if (el) this.op(el, 0);
    }

    // Particles.
    for (const p of this.parts) {
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.on = false;
        p.el.style.opacity = '0';
        p.last = '';
        continue;
      }
      p.vy += GRAVITY * 0.45 * S * p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.age / p.life;
      const v = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) rotate(${p.rot.toFixed(0)}deg) scale(${(p.size * (1 - k * 0.5)).toFixed(2)})`;
      if (v !== p.last) {
        p.last = v;
        p.el.style.transform = v;
      }
      p.el.style.opacity = (1 - k * k).toFixed(2);
    }

    this.updateWords(now);
    this.updateDusk(dt);

    // Shake.
    this.shakeA = Math.max(0, this.shakeA - dt * 2.2);
    const sh = this.shakeA * S * 0.18;
    this.tf(this.world, sh > 0.2 ? `translate3d(${(Math.sin(now * 61) * sh).toFixed(1)}px,${(Math.cos(now * 53) * sh).toFixed(1)}px,0)` : 'none');
  }

  private updateClover(run: RabbitRun, dt: number, now: number, playing: boolean): void {
    const S = this.g.S;
    const r = run.rabbit;
    const a = Math.max(0, Math.min(this.cols - 1, Math.floor(r.x)));
    const b = Math.max(0, Math.min(this.cols - 1, Math.ceil(r.x)));
    const f = r.x - a;
    const ya = this.stand(a);
    const yb = this.stand(b);
    const hop = a !== b ? Math.sin(Math.PI * f) * 0.32 : 0;
    const target = ya + (yb - ya) * f + hop;
    // Falls with gravity when the crates under him burst; rises at once when they lift him.
    if (target < this.clY - 0.001 && a === b) {
      this.clVy += GRAVITY * dt;
      this.clY -= this.clVy * dt;
      if (this.clY <= target) {
        this.clY = target;
        if (this.clVy > 3) this.clSq = Math.min(1, this.clVy / 12);
        this.clVy = 0;
      }
    } else {
      if (this.clY > target + 0.25 && a !== b) this.clSq = Math.max(this.clSq, 0.3);
      this.clY = target;
      this.clVy = 0;
    }
    const isStunned = stunned(run) || now - this.bonkV < 0.9;
    const ko = this.koOn;
    const cheer = now - this.cheerV < 0.7;
    const win = this.result === 'win';
    // Squash and stretch.
    this.clSq = Math.max(0, this.clSq - dt * 5);
    this.clStretch = Math.max(0, this.clStretch - dt * 9);
    let jump = 0;
    if (!this.reduced) {
      if (cheer) jump = Math.sin(((now - this.cheerV) / 0.7) * Math.PI) * 0.35;
      if (win) jump = Math.abs(Math.sin(now * 5)) * 0.3;
    }
    const breathe = this.reduced || !playing ? 0 : Math.sin(now * 4) * 0.02;
    const q = this.reduced ? 0 : this.clSq + (ko ? 0.35 : 0);
    const st = this.reduced ? 0 : this.clStretch;
    const scx = 1 + 0.22 * q - 0.08 * st - breathe * 0.5;
    const scy = 1 - 0.26 * q + 0.12 * st + breathe;
    const dir = r.goal > r.x ? 1 : r.goal < r.x ? -1 : 0;
    const lean = ko ? 0 : isStunned && !this.reduced ? Math.sin(now * 12) * 7 : dir * 7;
    this.clCol = r.x;
    const x = this.sx(r.x);
    const y = this.sy(this.clY + jump);
    const k = (S / 38) * 1.05;
    this.tf(this.clover, `translate3d(${(x + CLOVER_BOX.x * k).toFixed(1)}px,${(y + CLOVER_BOX.y * k).toFixed(1)}px,0) rotate(${lean.toFixed(1)}deg) scale(${scx.toFixed(3)},${scy.toFixed(3)})`);

    // Ears: follow-through on his vertical motion, perk up on alarm, droop when dazed or sad.
    const c = run.crest;
    const here = rabbitCol(run);
    const alarm = playing && c.falling && c.col === here;
    const vel = (target - this.clY) / Math.max(dt, 1e-3);
    let earT = Math.max(-28, Math.min(28, (this.clVy - vel * 0.05) * 3 - dir * 6));
    if (alarm) earT = 0;
    if (isStunned || ko) earT = 34;
    if (this.result === 'lose') earT = 30;
    if (!this.reduced) {
      this.earV += (earT - this.earA) * 160 * dt - this.earV * 12 * dt;
      this.earA += this.earV * dt;
    } else this.earA = earT;
    const ea = this.earA;
    setAttr(this.cl.earL, 'transform', `rotate(${(-ea - (alarm ? -4 : 0)).toFixed(1)} -7 -22)`, this.attrs);
    setAttr(this.cl.earR, 'transform', `rotate(${(ea + (alarm ? -4 : 0)).toFixed(1)} 7 -22)`, this.attrs);

    // Eyes: blink, glance toward the crate's column, wide on a lock, happy arcs on a pop, X when bonked.
    const state = ko || isStunned ? 'x' : cheer || win ? 'happy' : alarm ? 'wide' : 'open';
    setAttr(this.cl.open, 'opacity', state === 'open' ? '1' : '0', this.attrs);
    setAttr(this.cl.wide, 'opacity', state === 'wide' ? '1' : '0', this.attrs);
    setAttr(this.cl.happy, 'opacity', state === 'happy' ? '1' : '0', this.attrs);
    setAttr(this.cl.x, 'opacity', state === 'x' ? '1' : '0', this.attrs);
    setAttr(this.cl.stars, 'opacity', state === 'x' ? '1' : '0', this.attrs);
    if (state === 'x') setAttr(this.cl.stars, 'transform', this.reduced ? '' : `rotate(${((now * 200) % 360).toFixed(0)} 0 -32)`, this.attrs);
    const blink = state === 'open' && !this.reduced && now % 3.4 < 0.12 ? 0.12 : 1;
    const glance = playing ? Math.max(-1.6, Math.min(1.6, (this.crestX - r.x) * 1.6)) : 0;
    const lookUp = playing && (c.falling || run.nextLockT - run.t < 500) ? -0.8 : 0;
    setAttr(this.cl.eyes, 'transform', `translate(${glance.toFixed(2)} ${lookUp}) translate(0 -15) scale(1 ${blink}) translate(0 15)`, this.attrs);
  }

  private updateFox(run: RabbitRun, now: number, playing: boolean): void {
    const s = run.game;
    const t = run.t;
    const next = playing ? s.attacks[s.nextAttack] : undefined;
    const pending = playing && s.pending.some((a) => a.remaining > 0);
    let lean = 0;
    let ax = 0;
    let ay = 0;
    let hidden = false;
    if (next && t >= next.arriveT - 1900 && t < next.arriveT) {
      const p = 1 - (next.arriveT - t) / 1900;
      lean = 12 * p;
      ax = 2 * p;
      ay = -12 * p;
    } else if (pending) {
      lean = 12;
      ax = 2;
      ay = -12;
    }
    const sinceThrow = now - this.foxThrowV;
    if (sinceThrow < 0.5) {
      lean = sinceThrow < 0.15 ? 12 - (sinceThrow / 0.15) * 24 : -12 + ((sinceThrow - 0.15) / 0.35) * 12;
      hidden = true;
    }
    if (this.reduced) lean = 0;
    const cheer = now - this.foxCheerV < 1.2;
    const hop = cheer && !this.reduced ? Math.abs(Math.sin(((now - this.foxCheerV) / 0.6) * Math.PI)) * 0.25 * this.g.S : 0;
    const shakeX = pending && !this.reduced ? Math.sin(now * 30) * 0.6 : 0;
    this.tf(this.fox, `translate3d(${shakeX.toFixed(1)}px,${(-hop).toFixed(1)}px,0)`);
    setAttr(this.fx.body, 'transform', `rotate(${lean.toFixed(1)} 0 0)`, this.attrs);
    setAttr(this.fx.acorn, 'transform', `translate(${ax.toFixed(1)} ${ay.toFixed(1)})`, this.attrs);
    setAttr(this.fx.acorn, 'opacity', hidden ? '0' : '1', this.attrs);
    setAttr(this.fx.open, 'opacity', cheer ? '0' : '1', this.attrs);
    setAttr(this.fx.happy, 'opacity', cheer ? '1' : '0', this.attrs);
  }

  /** Sundown: warm sky and a light wash over the garden. */
  setDusk(on: boolean): void {
    this.duskOn = on;
  }

  private updateDusk(dt: number): void {
    const k = this.duskOn ? Math.min(1, this.duskK + dt / 1.6) : Math.max(0, this.duskK - dt / 0.8);
    if (this.reduced) this.duskK = this.duskOn ? 1 : 0;
    else this.duskK = k;
    this.op(this.sundown, this.duskK * 0.85);
    this.op(this.wash, this.duskK);
  }
}
