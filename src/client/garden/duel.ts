// Drives the deterministic engine with a game clock and turns its events into the 3D siege.
// The engine (src/shared) is untouched; everything here is presentation derived from its state.

import { columnHeight } from '../../shared/engine/board';
import { advance, applyInput, createGame, type GameEvent, type GameState } from '../../shared/engine/game';
import { attackStonesFor, comboMultHundredths, inLastStand } from '../../shared/engine/rules';
import { botAct, createBot, PERSONAS, type RabbitBot } from '../../rabbit/bot';
import { TICK_MS, createRun, input as runInput, rabbitCol, step as runStep, stunned, warnMs, type RabbitEvent, type RabbitInput, type RabbitRun } from '../../rabbit/run';
import { readStore, sfx as liveSfx, writeStore } from './audio';
import { duelOutcome, recordDaily, shareLine } from './daily';
import { GARDEN_TWISTS, TITLE } from './markup';
import { twistForDay } from '../../shared/engine/rules';
import { PRODUCE, artKind, setCrateKinds } from './produce';
import type { Fx } from './lib/fx';
import { PRIO, chainKind, type Hud } from './hud';
import type { Fox as Siege } from './fox';
import type { Today } from './day';
import type { Timeline } from '../../shared/engine/timeline';
import { HOVER_Y, RABBIT_H, RABBIT_Z, type Rabbit, type RingView } from './rabbit';
import { CrateCue } from './cue';
import { COLS, FACE_Z, ROWS, cellX, cellY, type Bed as Wall } from './bed';
import type { CameraRig } from './lib/world';
import * as THREE from 'three';

type Mode = 'idle' | 'playing' | 'ended' | 'attract';

/** True while the start sheet's attract loop plays: every sound is skipped (it is a silent preview). */
let quiet = false;
const noop = (): void => undefined;
/** The garden's sounds, silenced during the attract loop. */
const sfx = new Proxy(liveSfx, { get: (t, k, r): unknown => (quiet ? noop : Reflect.get(t, k, r)) });
/** The attract loop starts over after this long (or as soon as its throwaway run is over). */
const ATTRACT_LOOP_S = 32;
/** Bot persona for the attract loop: hops with purpose, steps aside when a crate locks on him. */
const ATTRACT_PERSONA = 'average';
/** Which game: Classic (tap a column to drop) or Rabbit Run (crests drop on the rabbit). */
export type GameKind = 'classic' | 'rabbit';

const shortName = (n: string): string => n.replace(/^Old /, '');
/** The clock chip is one short line: a long (Reddit) rival name is just "Rival" there (the HUD label and the pass callout show it whole). */
const chipName = (n: string): string => (n.length > 9 ? 'Rival' : n);
/** Bramble's wind-up before a volley flies (fox.ts: reload plus swing lead). */
const WINDUP_MS = 1900;
/** Seconds between two lead lines in Bramble's tag (each shows LEAD_BUBBLE_S). */
const LEAD_BUBBLE_GAP = 3;
const LEAD_BUBBLE_S = 1.6;

export class Duel {
  s: GameState;
  mode: Mode = 'idle';
  game: GameKind = 'rabbit';
  /** Rabbit Run state (null in Classic). */
  run: RabbitRun | null = null;
  /** Debug only: a scripted rabbit plays (capture tools). */
  bot: RabbitBot | null = null;
  private bonks = 0;
  private closeCalls = 0;
  private crestX = 0;
  private crestPop = 1;
  /** Run time (ms) the last crate landed (the badge charges from here to the next lock). */
  private lastLandT = 0;
  private lockV = -10;
  private locks = 0;
  private lockCueShown = false;
  /** The next crate's badge, landing ring and drop line. */
  readonly cue = new CrateCue();
  private rings: RingView[] = [];
  private ringMap = new Map<number, RingView>();
  paused = false;
  /** Visual clock (s): runs whenever not paused, drives every animation. */
  vclock = 0;
  private runStartV = 0;
  private runClock = 0;
  private ghostIdx = 0;
  private ghostScore = 0;
  private tug = 0.5;
  private maxChain = 0;
  /** Deepest step of the chain in flight (display only: the HUD's Best chain never reads below the callout). */
  private liveChain = 0;
  private smashed = 0;
  private taken = 0;
  private bestCombo = 100;
  private combos = 0;
  private popStacks = 0;
  private leadSign = 0;
  private leadCalloutT = -10;
  /** A first pass made inside the 2 s quiet window: its callout still shows once the window ends. */
  private passOwed = false;
  /** Bramble's lead bubble (in his tag): when it last showed (vclock) and the lead it showed. */
  private leadNote = { v: -10, lead: 0 };
  /** A lead change waiting for the bubble (rate limited: one every LEAD_BUBBLE_GAP s). */
  private leadPending = false;
  private lastStandShown = false;
  private lastBeat = -1;
  private ko = false;
  private endV = -1;
  private resultShown = false;
  private volleyChains: (number | null)[] = [];
  /** Bramble's last scoring chain (for the tag beside him): gain, chain size and when (vclock). */
  private foxGain = { gain: 0, chain: 0, v: -10 };
  /** Host app: the rival's final score the HUD counts up to once the run is over (-1: none). */
  private rivalEnd = { from: 0, to: -1, v: 0 };
  private heights: number[] = new Array<number>(COLS).fill(0);
  private laneCol: number | null = null;
  private tmp = new THREE.Vector3();
  private colors = PRODUCE.map((c) => new THREE.Color(c.crate));
  private boneCol = new THREE.Color(0xf3e5c4);
  /** Visual-clock times of recent moments (read by the screenshot script). */
  readonly dbg = { chainStep: 0, chainV: -10, landV: -10, launchV: -10, smashV: -10, bonkV: -10, closeV: -10, aimLockV: -10 };

  constructor(
    private today: Today,
    private wall: Wall,
    private siege: Siege,
    private fx: Fx,
    private hud: Hud,
    private rig: CameraRig,
    private rabbit: Rabbit,
  ) {
    setCrateKinds(today.rules.colors);
    this.s = createGame(today.rules, today.seed, { opponent: today.ghost });
    wall.onPop = (info, cells) => this.onPopVisual(info, cells.length);
    wall.onLand = () => sfx.land();
    wall.onStoneBreak = (x, y) => {
      this.fx.chunks(this.tmp.set(x, y, 0.3), 0x8a8378, 6, 4, 0.25, 2);
      this.fx.dust(this.tmp, 0xb9a888, 3, 0.6, 1.2, 1, 0.4);
    };
    siege.onSmash = () => {
      this.dbg.smashV = this.vclock;
      sfx.smash();
      this.rig.shake(0.12);
    };
    siege.onCrash = (p, ko) => {
      this.dbg.landV = this.vclock;
      sfx.crash(ko);
      this.rig.shake(ko ? 0.9 : 0.5);
      if (ko) this.wall.breach(p.x, this.vclock);
    };
    siege.onRivalHit = () => sfx.farHit();
    siege.onLaunch = () => {
      this.dbg.launchV = this.vclock;
      sfx.launch();
    };
    this.prepare();
  }

  // ------------------------------------------------------------------ lifecycle

  prepare(): void {
    const { rules, seed, ghost } = this.today;
    setCrateKinds(rules.colors);
    if (this.game === 'rabbit') {
      this.run = createRun(rules, seed, { opponent: ghost });
      this.s = this.run.game;
      this.wall.reset(this.s.board.cells);
      this.rabbit.reset(this.run.rabbit.x, this.wall.surfaceY(Math.round(this.run.rabbit.x)));
      this.crestX = cellX(Math.round(this.run.rabbit.x));
      this.wall.handPose = { x: this.crestX, y: HOVER_Y, z: -0.2, s: 1 };
      if (this.bot) this.bot = createBot(this.bot.p, seed);
    } else {
      this.run = null;
      this.s = createGame(rules, seed, { opponent: ghost });
      this.wall.handPose = null;
    }
    this.rabbit.group.visible = this.game === 'rabbit';
    this.bonks = 0;
    this.closeCalls = 0;
    this.lastLandT = 0;
    this.lockV = -10;
    this.locks = 0;
    this.lockCueShown = false;
    this.mode = 'idle';
    this.paused = false;
    this.runClock = 0;
    this.ghostIdx = 0;
    this.ghostScore = 0;
    this.tug = 0.5;
    this.maxChain = 0;
    this.liveChain = 0;
    this.smashed = 0;
    this.taken = 0;
    this.bestCombo = 100;
    this.combos = 0;
    this.popStacks = 0;
    this.leadSign = 0;
    this.leadCalloutT = -10;
    this.passOwed = false;
    this.leadNote = { v: -10, lead: 0 };
    this.leadPending = false;
    this.lastStandShown = false;
    this.lastBeat = -1;
    this.ko = false;
    this.endV = -1;
    this.resultShown = false;
    this.volleyChains = this.volleySources();
    this.foxGain = { gain: 0, chain: 0, v: -10 };
    this.rivalEnd = { from: 0, to: -1, v: 0 };
    this.hud.setFoxTag(null);
    this.tagKind = 0;
    this.tagRef = 0;
    this.wall.reset(this.s.board.cells);
    this.siege.reset([]);
    this.siege.setDamage(0);
    this.wall.setDamage(0);
    this.fx.clear();
    this.hud.clearCallouts();
    this.hud.setLastStand(false, '');
    this.hud.setVolley(null, 0, false);
    this.updateHud(0);
  }

  start(): void {
    // A real run never inherits anything from the attract loop: the attract flag goes first, then
    // prepare() rebuilds the run, board, rabbit, fox and HUD from today's seed.
    this.setAttractFlag(false);
    if (this.mode !== 'idle') this.prepare();
    this.mode = 'playing';
    this.runStartV = this.vclock;
    this.runClock = 0;
    this.siege.reset(this.s.attacks.map((a) => this.runStartV + a.arriveT / 1000));
    this.hud.showHud(true);
    this.hud.callout(this.game === 'rabbit' ? 'Go!' : 'Defend the wall!', 'small', PRIO.info);
  }

  /** Picks the game for the next run (only between runs). */
  setGame(g: GameKind): void {
    if (this.mode === 'playing' || g === this.game) return;
    this.game = g;
    this.prepare();
  }

  /** Debug only: let a scripted rabbit play (persona name) or hand control back (null). */
  setBot(persona: string | null): void {
    const p = persona ? PERSONAS[persona] : undefined;
    this.bot = p ? createBot(p, this.today.seed) : null;
  }

  /**
   * Start sheet only: Clover plays a silent, throwaway run under a bot on a private seed, looping,
   * so the garden is alive behind the sheet. Presentation only: it never reaches mode 'ended',
   * never calls onFinish, takes no input, and start() / setAttract(false) rebuild a clean idle state.
   */
  setAttract(on: boolean): void {
    if (on === this.attract || this.mode === 'playing') return;
    this.setAttractFlag(on);
    // On: the next update() begins the loop from a fresh board. Off: back to today's idle board.
    this.prepare();
  }

  /** Teardown only: drops the attract flag (sounds back on) without rebuilding anything. */
  clearAttract(): void {
    this.setAttractFlag(false);
  }

  /** Whether the attract loop is on (it may be between loops for a frame). */
  get attracting(): boolean {
    return this.attract;
  }

  private attract = false;
  /** Fox tag source last sent to the HUD: 0 none, 1 score gain, 2 wind-up, 3 lead bubble; ref = gain time / attack index / bubble time. */
  private tagKind = 0;
  private tagRef = 0;
  private attractBot: RabbitBot | null = null;
  private attractN = 0;

  private setAttractFlag(on: boolean): void {
    this.attract = on;
    quiet = on;
    this.siege.showHeld = !on;
    if (!on) this.attractBot = null;
  }

  /** One attract loop: a throwaway run on its own seed (not today's crates), raced by the bot. */
  private beginAttract(): void {
    const { rules, seed, ghost } = this.today;
    const p = PERSONAS[ATTRACT_PERSONA];
    if (this.game !== 'rabbit' || !p) return;
    this.prepare();
    const aseed = `${seed}:attract:${this.attractN++ % 4}`;
    this.run = createRun(rules, aseed, { opponent: ghost });
    this.s = this.run.game;
    this.wall.reset(this.s.board.cells);
    this.rabbit.reset(this.run.rabbit.x, this.wall.surfaceY(Math.round(this.run.rabbit.x)));
    this.crestX = cellX(Math.round(this.run.rabbit.x));
    this.attractBot = createBot(p, aseed);
    this.mode = 'attract';
    this.runStartV = this.vclock;
    this.runClock = 0;
    this.siege.reset(this.s.attacks.map((a) => this.runStartV + a.arriveT / 1000));
    this.hud.showHud(false);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  /** Map game ms to the visual clock. */
  private v(tMs: number): number {
    return this.runStartV + tMs / 1000;
  }

  // ------------------------------------------------------------------ input

  setLane(col: number | null): void {
    this.laneCol = col;
    this.wall.setLane(this.mode === 'playing' ? col : null);
  }

  tap(col: number): void {
    if (this.mode !== 'playing' || this.paused || this.s.over) return;
    if (this.run) {
      this.steer({ kind: 'goal', col });
      return;
    }
    this.wall.flashLane(col);
    this.handle(applyInput(this.s, col, Math.floor(this.runClock * 1000)));
  }

  /** Rabbit Run: run to a column or hold a direction. */
  steer(cmd: RabbitInput): void {
    if (!this.run || this.mode !== 'playing' || this.paused || this.s.over) return;
    runInput(this.run, cmd);
  }

  /** World y Clover stands at in column c (the stack top as shown). */
  standY(c: number): number {
    return this.wall.surfaceY(c);
  }

  /** Height of the tallest column (rows). */
  get maxStack(): number {
    let m = 0;
    for (const h of this.heights) m = Math.max(m, h);
    return m;
  }

  // ------------------------------------------------------------------ frame

  update(dt: number): void {
    if (this.paused) return;
    this.vclock += dt;
    const now = this.vclock;
    if (this.attract && (this.mode === 'idle' || (this.mode === 'attract' && (this.s.over || this.runClock > ATTRACT_LOOP_S)))) this.beginAttract();
    if (this.mode === 'playing') {
      this.runClock += dt;
      const t = Math.floor(this.runClock * 1000);
      if (this.run) this.stepRabbit(t);
      else this.handle(advance(this.s, t));
      this.updateHud(Math.min(t, this.s.rules.durationMs));
    } else if (this.mode === 'attract') {
      this.runClock += dt;
      this.stepRabbit(Math.floor(this.runClock * 1000));
    }
    if (this.mode === 'ended' && this.rivalEnd.to >= 0 && this.ghostScore !== this.rivalEnd.to) {
      const u = Math.min(1, (now - this.rivalEnd.v) / 0.9);
      this.ghostScore = Math.round(this.rivalEnd.from + (this.rivalEnd.to - this.rivalEnd.from) * (1 - (1 - u) ** 3));
      this.hud.setScores(this.s.score, this.ghostScore, this.tug);
    }
    if (this.mode === 'ended' && !this.resultShown && now - this.endV > 1.8) this.showResult();

    for (let c = 0; c < COLS; c++) this.heights[c] = columnHeight(this.s.board, c);
    const playing = (this.mode === 'playing' || this.mode === 'attract') && !this.s.over;
    if (this.run) this.updateRabbit(now, dt, playing);
    const lane = playing ? (this.run ? this.rabbitLane() : this.laneCol) : null;
    this.wall.setLane(lane);
    this.wall.setLaneAlert(playing && !!this.run?.crest.falling);
    const color = playing ? (this.s.queue[0] ?? null) : null;
    // No landing preview in Rabbit Run: Clover stands where it would go.
    const landRow = !this.run && lane !== null && (this.heights[lane] ?? ROWS) < ROWS ? (this.heights[lane] ?? 0) : null;
    this.wall.setHand(color, landRow);
    this.wall.setDanger(playing ? this.heights : [], now);
    this.wall.update(now, dt);
    this.siege.update(now, dt, this.heights, playing);
    this.rig.update(dt);
  }

  // ------------------------------------------------------------------ Rabbit Run

  /** Steps the run to game time t (tick by tick when a debug bot plays) and plays its events. */
  private stepRabbit(t: number): void {
    const run = this.run;
    if (!run) return;
    const evs: RabbitEvent[] = [];
    const bot = this.mode === 'attract' ? this.attractBot : this.bot;
    if (bot) {
      while (run.t + TICK_MS <= t && !run.game.over) {
        botAct(bot, run);
        for (const e of runStep(run, run.t + TICK_MS)) evs.push(e);
      }
    } else {
      for (const e of runStep(run, t)) evs.push(e);
    }
    let batch: GameEvent[] = [];
    const flush = (): void => {
      if (batch.length > 0) this.handle(batch);
      batch = [];
    };
    for (const e of evs) {
      if (e.type === 'engine') {
        batch.push(e.e);
        continue;
      }
      flush();
      this.onRabbitEvent(e);
    }
    flush();
  }

  private onRabbitEvent(e: Exclude<RabbitEvent, { type: 'engine' }>): void {
    const now = this.vclock;
    switch (e.type) {
      case 'hop':
        sfx.hop();
        this.onTeach?.('hop');
        break;
      case 'crestLock':
        sfx.lock();
        this.lockV = now;
        this.locks++;
        // Teach by doing: the first few times a crate locks onto him, one word says what to do.
        if (this.run && e.col === rabbitCol(this.run)) {
          if (this.onTeach && !this.lockCueShown) {
            this.lockCueShown = true;
            this.onTeach('lock');
          } else if (this.locks <= 3) this.hud.callout('Hop!', '', PRIO.danger);
        }
        this.wall.flashLane(e.col);
        break;
      case 'crestLand':
        // The next crate pops in at its waiting spot over him (never a detached mini crate drifting in).
        this.crestPop = 0;
        this.crestX = this.rabbit.worldX;
        this.lastLandT = e.t;
        if (!e.placed) {
          sfx.reject();
          this.hud.callout('Row full!', 'rival', PRIO.danger);
        }
        break;
      case 'aim':
        this.siege.aim(e.attack, e.idx, e.col);
        break;
      case 'aimLock':
        this.siege.aim(e.attack, e.idx, e.col, true);
        sfx.ringLock();
        this.dbg.aimLockV = now;
        break;
      case 'bonk':
        this.bonks++;
        this.dbg.bonkV = now;
        this.rabbit.bonk(now);
        sfx.bonk();
        this.rig.shake(0.1);
        // A contained cartoon impact at his head: a little cream puff and a few gold star bits
        // (solid, normal blending), no additive flare washing out the planter.
        this.tmp.set(cellX(e.col), this.wall.surfaceY(e.col) + RABBIT_H, RABBIT_Z + 0.3);
        this.fx.dust(this.tmp, 0xfff4dc, 4, 0.22, 0.5, 0.32, 0.25, 0.85);
        this.fx.chunks(this.tmp, 0xffd23a, 7, 2.6, 0.09, 2);
        this.hud.say('BONK!', 'rival', PRIO.bonk);
        this.onTeach?.('bonk');
        break;
      case 'nearMiss':
        this.closeCalls++;
        this.dbg.closeV = now;
        this.rabbit.close(now);
        sfx.close();
        this.hud.say('Nice dodge!', 'good', PRIO.chain);
        // A whoosh of dust where he just was.
        this.tmp.set(cellX(e.col), this.wall.surfaceY(e.col) + 0.35, RABBIT_Z + 0.3);
        this.fx.dust(this.tmp, 0xe8dcc0, 6, 0.35, 0.9, 0.5, 0.6, 0.6);
        this.fx.sparkBurst(this.tmp, 0xfff4d0, 10, 3, 0.22, 0.35, 1);
        break;
    }
  }

  /** The lane highlight follows the committed crate, or the rabbit. */
  private rabbitLane(): number | null {
    const run = this.run;
    if (!run) return null;
    return run.crest.falling ? run.crest.col : rabbitCol(run);
  }

  /** Rabbit pose, hovering crest, target rings: everything Rabbit Run shows besides the engine. */
  private updateRabbit(now: number, dt: number, playing: boolean): void {
    const run = this.run;
    if (!run) return;
    const t = run.t;
    const here = rabbitCol(run);
    const c = run.crest;
    // The crate: waits at the top of the planter over him (lagging a touch), quivers just before
    // it commits, then falls the whole way down to the stack top in its column. The fall keeps a
    // constant gravity, so when the gap is short it first holds at the top with a wobble; it reaches
    // the stack exactly at landT, the tick the engine drops it.
    const hereY = this.wall.surfaceY(here);
    // Never down on his ears when the stack is near the top.
    const top = Math.max(HOVER_Y, this.rabbit.worldY + RABBIT_H + 1.25);
    let y = top + Math.sin(now * 3) * 0.06;
    const z = 0;
    let wobble = 0;
    let shadowK = 0;
    if (c.falling) {
      this.crestX = cellX(c.col);
      const landY = this.wall.surfaceY(c.col) + 0.5;
      const full = HOVER_Y - 0.5;
      const d = Math.max(0, top - landY);
      const fall = warnMs(run.tun) * Math.sqrt(Math.min(1, d / full));
      const left = Math.max(0, c.landT - t);
      const total = Math.max(1, c.landT - c.lockT);
      if (left > fall) {
        y = top;
        wobble = Math.sin(now * 38) * 0.07;
      } else {
        const k = 1 - left / Math.max(1, fall);
        y = top - d * k * k;
      }
      shadowK = 1 - left / total;
    } else {
      const toLock = run.nextLockT - t;
      this.crestX += (this.rabbit.worldX - this.crestX) * Math.min(1, dt * 12);
      if (toLock < 300 && toLock > 0 && playing) {
        const k = 1 - toLock / 300;
        y += k * 0.18;
        this.crestX += Math.sin(now * 60) * 0.02 * k;
      }
    }
    this.crestPop = Math.min(1, this.crestPop + dt * 10);
    const pop = this.crestPop < 1 ? 1 - Math.pow(1 - this.crestPop, 3) : 1;
    const sinceLock = now - this.lockV;
    const punch = c.falling && sinceLock < 0.2 ? Math.sin((sinceLock / 0.2) * Math.PI) * 0.16 : 0;
    this.wall.handPose = { x: this.crestX + wobble, y, z, s: (0.8 + 0.2 * pop) * (1 + punch) };

    // The rule on the board: the badge fills while the crate follows him, snaps orange at the lock
    // and drains over the warning; the ring on the landing spot and the drop line count with it.
    const charging = run.nextLockT - this.lastLandT;
    const charge = Math.min(1, Math.max(0, 1 - (run.nextLockT - t) / Math.max(1, charging)));
    const tcol = c.falling ? c.col : Math.max(0, Math.min(COLS - 1, Math.round(this.crestX + (COLS - 1) / 2)));
    this.cue.update(now, {
      crateX: this.crestX + wobble,
      crateY: y,
      badgeY: c.falling ? top : y,
      charge: c.falling ? null : charge,
      left: c.falling ? Math.min(1, Math.max(0, (c.landT - t) / Math.max(1, c.landT - c.lockT))) : null,
      targetX: c.falling ? cellX(c.col) : this.crestX,
      targetY: this.wall.surfaceY(tcol),
      lineBottom: tcol === here || Math.abs(this.rabbit.worldX - (c.falling ? cellX(c.col) : this.crestX)) < 0.5 ? this.rabbit.worldY + RABBIT_H + 0.2 : 0,
      sinceLock,
      visible: playing,
    });
    // The crate's shadow: on Clover's head when he is under it, otherwise on the stack top.
    const under = c.falling && c.col === here && Math.abs(this.rabbit.worldX - cellX(c.col)) < 0.45;
    this.rabbit.setCrestShadow(playing && c.falling ? cellX(c.col) : null, under ? this.rabbit.worldY + RABBIT_H + 0.05 : this.wall.surfaceY(c.col), shadowK);

    // Rings: one per targeted column (stones that are still coming), amber while tracking, red when locked.
    this.ringMap.clear();
    let threat = 0;
    for (const m of run.aims) {
      const a = this.s.attacks[m.attack];
      if (!a || m.idx >= a.remaining) continue;
      const urgency = Math.min(1, Math.max(0, 1 - (m.landT - t) / run.tun.boulderLockMs));
      const r = this.ringMap.get(m.col);
      if (r) {
        r.n++;
        r.locked ||= m.locked;
        r.urgency = Math.max(r.urgency, urgency);
      } else this.ringMap.set(m.col, { col: m.col, y: this.wall.surfaceY(m.col), locked: m.locked, n: 1, urgency });
      if (m.col === here) threat = Math.max(threat, m.locked ? 0.6 + 0.4 * urgency : 0.25);
    }
    this.rings.length = 0;
    if (playing) for (const r of this.ringMap.values()) this.rings.push(r);
    this.rabbit.setRings(this.rings, now);
    if (c.falling && c.col === here) threat = 1;

    const over = c.col === here || Math.abs(this.crestX - this.rabbit.worldX) < 0.6;
    const toLock = run.nextLockT - t;
    const look = !playing ? 0 : c.falling ? (over ? 1 : 0.3) : toLock < 500 ? 0.75 : 0.35;
    const r = run.rabbit;
    const a = Math.max(0, Math.min(COLS - 1, Math.floor(r.x)));
    const b = Math.max(0, Math.min(COLS - 1, Math.ceil(r.x)));
    this.rabbit.update(now, dt, {
      x: r.x,
      ya: a === here ? hereY : this.wall.surfaceY(a),
      yb: b === here ? hereY : this.wall.surfaceY(b),
      dir: r.goal > r.x ? 1 : r.goal < r.x ? -1 : 0,
      stunned: stunned(run),
      threat: playing ? threat : 0,
      look,
      lookX: this.crestX,
      final: playing && this.s.rules.durationMs - t < 10_000,
    });
  }

  private handle(evs: GameEvent[]): void {
    const now = this.vclock;
    let sync = false;
    for (const e of evs) {
      switch (e.type) {
        case 'drop':
          // Rabbit Run: the crate has already fallen the whole way (handPose); it just settles.
          this.wall.drop(e.col, e.row, e.color, now, this.run ? cellY(e.row) + 0.08 : undefined);
          sfx.drop();
          break;
        case 'buffered':
          sfx.drop();
          break;
        case 'reject':
          if (e.reason === 'full') {
            sfx.reject();
            this.hud.callout('Row full!', 'rival', PRIO.danger);
          }
          break;
        case 'pop':
          this.wall.pop(e.cells, e.stones, e.falls, e.step, now);
          this.bestCombo = Math.max(this.bestCombo, comboMultHundredths(this.s.rules, e.comboStacks));
          if (e.step === 1 && e.comboStacks > 0) this.combos++;
          if (e.comboStacks > this.popStacks) {
            sfx.comboUp(e.comboStacks);
            this.hud.callout(`Combo x${comboMultHundredths(this.s.rules, e.comboStacks) / 100}`, 'small', PRIO.info);
          }
          this.popStacks = e.comboStacks;
          break;
        case 'resolveEnd':
          this.maxChain = Math.max(this.maxChain, e.chain);
          sync = true;
          break;
        case 'rise':
          this.wall.rise(e.row, now);
          sfx.rise();
          this.rig.shake(0.08);
          this.fx.dust(this.tmp.set(0, 0.2, 0.8), 0xb9a888, 10, 2.5, 1.4, 1.2, 0.4, 0.5);
          sync = true;
          break;
        case 'attackIncoming': {
          const a = this.s.attacks[e.id];
          if (a) this.siege.fire(e.id, a.cols, now, this.v(e.deadline));
          sfx.incoming();
          break;
        }
        case 'stonesBlocked':
          this.siege.smash(e.id, e.remaining, e.count, now);
          this.smashed += e.count;
          this.hud.callout(e.count > 1 ? `Cracked ${e.count} acorns!` : 'Cracked an acorn!', 'good', PRIO.chain);
          break;
        case 'stonesLand': {
          const used = new Set<number>();
          const rows = e.cols.map((c) => {
            const i = e.cells.findIndex((cell, k) => cell.c === c && !used.has(k));
            if (i < 0) return -1;
            used.add(i);
            return e.cells[i]?.r ?? -1;
          });
          const dive = this.siege.land(e.id, rows, now);
          this.wall.land(e.cells, now, dive);
          this.taken += e.cells.length;
          if (e.cells.length > 0) this.hud.callout(e.cells.length > 1 ? `${e.cells.length} acorns in` : 'Acorn in', 'rival', PRIO.chain);
          sync = true;
          break;
        }
        case 'ko':
          this.ko = true;
          this.hud.callout('Planter full!', 'rival', PRIO.bonk);
          this.rig.shake(1);
          this.wall.breach(cellX(e.col), now);
          break;
        case 'end':
          this.onEnd();
          sync = true;
          break;
      }
    }
    if (sync) this.wall.sync(this.s.board.cells, now);
  }

  private onPopVisual(info: { x: number; y: number; step: number; color: number; count: number }, n: number): void {
    const col = this.colors[artKind(info.color)] ?? this.boneCol;
    this.tmp.set(info.x, info.y, FACE_Z + 0.2);
    // A little bigger with each chain step, and bigger again in Sundown (the last 10 s on r3 days).
    const sun = this.run !== null && inLastStand(this.s.rules, this.s.t);
    const k = (1 + 0.12 * Math.min(4, info.step - 1)) * (sun ? 1.25 : 1);
    this.fx.sparkBurst(this.tmp, col, Math.round((10 + n * 2 + info.step * 2) * (sun ? 1.3 : 1)), 4.5 + info.step, 0.34 * k, 0.5, 5);
    if (sun) this.fx.sparkBurst(this.tmp, 0xffd23a, 8 + info.step * 2, 5 + info.step, 0.3, 0.55, 3);
    this.fx.sparkBurst(this.tmp, this.boneCol, 4 + n, 3, 0.2, 0.4, 4);
    this.fx.chunks(this.tmp, col, Math.min(14, 3 + n * 2), 4.5, 0.2, 3);
    this.fx.dust(this.tmp, 0xd8c8a8, 3, 0.6, 1.1, 0.8, 0.5, 0.45);
    sfx.pop(info.step);
    if (info.step >= 3) sfx.thump(info.step);
    this.siege.answer(info.x, info.y, this.vclock, info.step);
    sfx.shoot();
    if (this.run) this.rabbit.cheer(this.vclock, info.step);
    if (this.run) this.onTeach?.('pop');
    this.liveChain = Math.max(this.liveChain, info.step);
    if (info.step >= 2) {
      this.dbg.chainStep = info.step;
      this.dbg.chainV = this.vclock;
      this.hud.callout(`${info.step} chain!`, chainKind(info.step), PRIO.chain);
      this.rig.kick(0.012 * info.step);
      this.rig.shake(0.04 * info.step);
    }
  }

  private onEnd(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'ended';
    this.endV = this.vclock;
    this.wall.setLane(null);
    this.hud.setVolley(null, 0, false);
    this.hud.setLastStand(false, '');
    // The HUD freezes on the same rival score the result card shows.
    const out = this.outcome();
    if (this.onFinish) {
      // Crate Rain on Reddit: the host's card shows (and the server judges) the rival's final
      // score, so the HUD counts up to it as the score to beat after an early end.
      const final = this.today.ghost.final.score;
      if (final !== out.rival) {
        this.rivalEnd = { from: out.rival, to: final, v: this.vclock };
        this.hud.setRivalLabel('To beat');
      }
    } else {
      this.ghostScore = out.rival;
      this.hud.setScores(this.s.score, out.rival, this.tug);
    }
    if (!this.ko) this.hud.callout(out.win ? 'You win!' : "Time's up!", '', PRIO.bonk);
    if (this.run) this.rabbit.setResult(out.win ? 'win' : 'lose');
  }

  private outcome(): { rival: number; win: boolean } {
    return duelOutcome(this.s.score, this.today.ghost, Math.min(this.s.endT ?? this.s.rules.durationMs, this.s.rules.durationMs), this.ko);
  }

  // ------------------------------------------------------------------ host app (Crate Rain on Reddit)

  /** Set by the host: called once, instead of the garden's own result card, when a run is over. */
  onFinish: (() => void) | null = null;

  /**
   * Set by the host on the player's first run only: Clover hopped, a crate locked on him, he popped,
   * he got bonked. Its first-run cues then replace the "Hop!" callouts.
   */
  onTeach: ((k: 'hop' | 'lock' | 'pop' | 'bonk') => void) | null = null;

  /** Rebuilds for another day (only between runs). */
  setToday(today: Today): void {
    if (this.mode === 'playing') return;
    this.today = today;
    this.prepare();
  }

  /** The rival for the next run: the champion's recorded run (only between runs). */
  setOpponent(ghost: Timeline, ghostName: string): void {
    this.setToday({ ...this.today, ghost, ghostName });
  }

  /** Run stats the host submits. */
  get stats(): { maxChain: number; smashed: number; bestCombo: number; combos: number; ko: boolean; taken: number } {
    return { maxChain: this.maxChain, smashed: this.smashed, bestCombo: this.bestCombo, combos: this.combos, ko: this.ko, taken: this.taken };
  }

  /** The last result's plain-text share line. */
  shareText = '';

  private showResult(): void {
    this.resultShown = true;
    const { rival, win } = this.outcome();
    // Crate Rain on Reddit: the host app owns the result card, streaks and sharing.
    if (this.onFinish) {
      sfx.fanfare(win);
      this.onFinish();
      return;
    }
    sfx.fanfare(win);
    const rec = recordDaily({ read: readStore, write: writeStore }, this.today.day, this.s.score);
    const next = twistForDay(this.today.day + 1).id;
    const tw = GARDEN_TWISTS[next];
    this.shareText = shareLine({
      title: TITLE,
      dayNumber: this.today.dayNumber,
      you: this.s.score,
      rival,
      rivalName: this.today.ghostName,
      win,
      ko: this.ko,
      bestChain: this.maxChain,
      bonks: this.bonks,
      streak: rec.streak,
    });
    this.hud.showResult({
      win,
      ko: this.ko,
      you: this.s.score,
      rival,
      rivalName: this.today.ghostName,
      bestChain: this.maxChain,
      smashed: this.smashed,
      taken: this.taken,
      rabbit: this.run ? { bonks: this.bonks, close: this.closeCalls } : null,
      daily: {
        best: rec.best,
        newBest: rec.newBest && rec.prevBest > 0,
        streak: rec.streak,
        share: this.shareText,
        tomorrow: tw ? `Tomorrow: ${tw.name}. ${tw.blurb}` : 'Tomorrow: a new garden.',
      },
    });
  }

  // ------------------------------------------------------------------ HUD and display state

  /** Ghost chain that produced each attack (null when it cannot be matched). Display only. */
  private volleySources(): (number | null)[] {
    const rules = this.s.rules;
    const chains: number[] = [];
    let last: number | null = null;
    for (const e of this.today.ghost.events) {
      if (e.chain < rules.attackMinChain) continue;
      if (last !== null && e.t - last < rules.attackCooldownMs) continue;
      if (attackStonesFor(rules, e.chain) <= 0) continue;
      last = e.t;
      chains.push(e.chain);
    }
    return this.s.attacks.map((a) => {
      const chain = chains[a.id];
      return chain !== undefined && attackStonesFor(rules, chain) === a.stones ? chain : null;
    });
  }

  private updateHud(t: number): void {
    const s = this.s;
    const rules = s.rules;
    const remain = Math.max(0, rules.durationMs - Math.min(t, s.endT ?? t)) / 1000;
    this.hud.setTime(remain);

    const gev = this.today.ghost.events;
    const gt = Math.min(t, s.endT ?? t);
    while (this.ghostIdx < gev.length && (gev[this.ghostIdx]?.t ?? Infinity) <= gt) {
      const ge = gev[this.ghostIdx];
      if (ge) {
        const gain = ge.scoreAfter - this.ghostScore;
        this.ghostScore = ge.scoreAfter;
        if (ge.chain >= 2 && this.mode === 'playing') {
          // His gain shows beside him (never as a callout over the planter's top rail).
          this.foxGain = { gain, chain: ge.chain, v: this.vclock };
          this.siege.cheer(this.vclock);
        }
      }
      this.ghostIdx++;
    }
    const total = s.score + this.ghostScore;
    const target = total === 0 ? 0.5 : s.score / total;
    this.tug += (target - this.tug) * 0.12;
    this.hud.setScores(s.score, this.ghostScore, this.tug);
    this.hud.setQueue(s.queue);
    // The combo that is live now: it drops back to x1 once the combo window runs out (or a bonk).
    const comboLive = s.res !== null || (s.lastResolveEnd !== null && t - s.lastResolveEnd <= rules.comboWindowMs) ? s.comboStacks : 0;
    this.hud.setStats(Math.max(this.maxChain, this.liveChain), comboMultHundredths(rules, comboLive) / 100, this.run ? this.bonks : this.smashed);

    // Lead changes.
    const lead = s.score - this.ghostScore;
    const sign = lead > 0 ? 1 : lead < 0 ? -1 : 0;
    // Lead changes speak from Bramble's tag ("Leads by 165" / "You lead by 40", at most every 3 s,
    // off the planter). Only the first pass is a callout, a short one: it usually lands on a pop
    // while the chain callout holds the slot, so it waits for the slot instead of being dropped.
    const quiet = this.vclock - this.leadCalloutT > 2;
    if (this.mode === 'playing' && sign !== 0 && sign !== this.leadSign && t > 0) {
      const pass = sign > 0 && quiet ? this.hud.passText(shortName(this.today.ghostName)) : null;
      if (pass === null || this.hud.free(PRIO.info)) {
        if (pass !== null) this.hud.callout(this.hud.takePass(pass), 'good small', PRIO.info);
        if (quiet) {
          if (sign > 0) sfx.leadUp();
          else sfx.leadDown();
          this.leadCalloutT = this.vclock;
        }
        this.leadPending = true;
        this.passOwed = sign > 0 && !quiet && this.hud.passText(shortName(this.today.ghostName)) !== null;
        this.leadSign = sign;
      }
    } else if (this.passOwed && this.mode === 'playing' && sign > 0 && quiet && this.hud.free(PRIO.info)) {
      const pass = this.hud.passText(shortName(this.today.ghostName));
      if (pass !== null) this.hud.callout(this.hud.takePass(pass), 'good small', PRIO.info);
      this.passOwed = false;
    }
    // Siege damage on both sides, from the lead and the hits taken (display only).
    const scale = Math.max(250, this.today.ghost.final.score * 0.45);
    this.siege.setDamage(Math.min(1, Math.max(0, lead / scale)));
    this.wall.setDamage(this.ko ? 1 : Math.min(1, Math.max(0, -lead / scale) * 0.75 + Math.min(0.5, this.taken * 0.07)));

    // Last Stand (r3 days).
    const ls = this.mode === 'playing' && !s.over && inLastStand(rules, t);
    const mult = `x${((rules.lastStandMultHundredths ?? 100) / 100).toFixed(1)}`;
    this.hud.setLastStand(ls, mult);
    if (ls && !this.lastStandShown) {
      this.lastStandShown = true;
      this.hud.callout(`Sundown ${mult}`, '', PRIO.danger);
    }
    if (ls) {
      const beat = Math.floor(t / 1000);
      if (beat !== this.lastBeat) {
        this.lastBeat = beat;
        sfx.heartbeat();
      }
    }

    // Incoming volley banner: the next attack, from a countdown before it flies until impact.
    const active = this.mode === 'playing' && !s.over;
    let text: string | null = null;
    let secs = 0;
    let urgent = false;
    if (active) {
      let oldest: (typeof s.pending)[number] | null = null;
      let n = 0;
      for (const a of s.pending) {
        if (a.remaining <= 0) continue;
        oldest ??= a;
        n += a.remaining;
      }
      const next = s.attacks[s.nextAttack];
      if (oldest) {
        text = `${n} ${n === 1 ? 'acorn' : 'acorns'}`;
        secs = Math.max(0, (oldest.deadline - t) / 1000);
        urgent = true;
      } else if (next && t >= next.arriveT - rules.attackCountdownMs) {
        const chain = this.volleyChains[next.id];
        text = chain ? `${chipName(shortName(this.today.ghostName))} winds up` : 'Acorns soon';
        secs = Math.max(0, (next.arriveT - t) / 1000);
      }
    }
    this.hud.setVolley(text, secs, urgent);

    // Bramble's tag: while he winds up a volley, the chain that earned it and how many acorns it
    // throws (the attack's own size); when his recorded run scores a chain, the gain.
    // The strings are built only when the tag's source changes (kind and gain time / attack index).
    const next = active ? s.attacks[s.nextAttack] : undefined;
    const gainUp = this.vclock - this.foxGain.v < 1.4;
    const windup = next !== undefined && t >= next.arriveT - WINDUP_MS && t < next.arriveT;
    // A lead change waits out his gain and wind-up tags (the wind-up is the warning) and the
    // LEAD_BUBBLE_GAP, then shows the lead as it stands (a quick flip back shows the newer lead).
    if (this.leadPending && active && !gainUp && !windup && sign !== 0 && this.vclock - this.leadNote.v >= LEAD_BUBBLE_GAP) {
      this.leadPending = false;
      this.leadNote = { v: this.vclock, lead };
    }
    const kind = !active ? 0 : gainUp ? 1 : windup ? 2 : this.vclock - this.leadNote.v < LEAD_BUBBLE_S && sign !== 0 ? 3 : 0;
    // The lead line shows the live margin (it follows the scoreboard while the bubble is up).
    const ref = kind === 3 ? lead : kind === 1 ? this.foxGain.v : kind === 2 ? s.nextAttack : 0;
    if (kind === this.tagKind && ref === this.tagRef) return;
    this.tagKind = kind;
    this.tagRef = ref;
    const ahead = lead;
    if (kind === 3) this.hud.setFoxTag(ahead > 0 ? `You lead by ${ahead}` : `Leads by ${-ahead}`, '', false, true);
    else if (kind === 1) this.hud.setFoxTag(`+${this.foxGain.gain}`, `chain x${this.foxGain.chain}`, true);
    else if (kind === 2 && next) {
      const chain = this.volleyChains[next.id];
      this.hud.setFoxTag(chain ? `chain x${chain}` : 'Winds up', `${next.stones} ${next.stones === 1 ? 'acorn' : 'acorns'} at you`);
    } else this.hud.setFoxTag(null);
  }
}
