// The three.js play surface (PlayView '3d'). Loaded by game.ts with a dynamic import, so three
// stays in its own chunk. The run itself belongs to RunDriver (renderer-independent, mirrors
// scenes/Play.ts); this file only renders what the driver reports, forwards taps, plays sounds and
// watches its own health (frame-time quality ladder, WebGL context loss).
// Scene code (world, wall, siege, fx, ...) is adapted from the stand-alone reference game; the
// event -> animation mapping follows its duel.ts, with the engine handling replaced by RunDriver.

import './hud3d.css';
import * as THREE from 'three';
import { columnHeight } from '../../shared/engine/board';
import { inLastStand } from '../../shared/engine/rules';
import type { GameEvent } from '../../shared/engine/game';
import { isMuted, readStore, setMuted, sfx, unlockAudio, writeStore } from '../audio';
import type { Today } from '../data';
import type { PlayView, PlayViewFactory } from '../playview';
import { particlesFor, pixelRatioFor, QualityLadder, shadowsFor, type QualityStep } from '../quality';
import { RunDriver, type Callout, type RunOpponent } from '../run';
import { debugFlag } from '../viewmode';
import { CREST_COLORS } from './crests';
import { Fx } from './fx';
import { Hud3D } from './hud3d';
import { Siege } from './siege';
import { COLS, FACE_Z, ROWS, cellX, cellY, Wall, type PopInfo } from './wall';
import { isMobileish, World } from './world';

const TIP_KEY = 'toc-tip-smash';
/** How long a lost WebGL context may take to come back before the run moves to 2D. */
const RESTORE_MS = 3000;
const BOTTOM_INSET = 18;

export type Toc3dDebug = {
  tapCol: (col: number) => number;
  cellToScreen: (c: number, r: number) => { x: number; y: number };
  colAt: (clientX: number, clientY: number) => number | null;
  gameT: () => number;
  mode: () => string;
  score: () => number;
  quality: () => string;
  loseContext: (restoreAfterMs?: number) => boolean;
  /** Last rendered frame's draw calls / triangles, and recent frame interval + frame work times (ms). */
  stats: () => { calls: number; triangles: number; dpr: number; intervals: number[]; work: number[] };
};

const disposeScene = (root: THREE.Object3D): void => {
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line || o instanceof THREE.Sprite) {
      o.geometry.dispose();
      const m: THREE.Material | THREE.Material[] = o.material;
      for (const x of Array.isArray(m) ? m : [m]) mats.add(x);
    }
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
    if (m instanceof THREE.ShaderMaterial) for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
    m.dispose();
  }
};

const markDirty = (root: THREE.Object3D): void => {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite)) return;
    const m: THREE.Material | THREE.Material[] = o.material;
    for (const x of Array.isArray(m) ? m : [m]) {
      x.needsUpdate = true;
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.needsUpdate = true;
    }
  });
};

export const createView3D: PlayViewFactory = (container, initialToday, host) => {
  const debug = debugFlag(location.search);
  const slowMs = debug ? Math.max(0, Number(new URLSearchParams(location.search).get('slow3d')) || 0) : 0;
  /** Debug only: `throw3d=first` throws in the first frame, `throw3d=end` on the tick the run ends. */
  const throwAt = debug ? new URLSearchParams(location.search).get('throw3d') : null;
  const mobile = isMobileish() || navigator.maxTouchPoints > 0;

  const root = document.createElement('div');
  root.className = 'v3-root';
  const canvas = document.createElement('canvas');
  canvas.className = 'v3-canvas';
  root.appendChild(canvas);
  container.appendChild(root);

  let world: World;
  try {
    world = new World(canvas);
    const gl = world.renderer.getContext();
    if (!gl || gl.isContextLost()) throw new Error('no WebGL context');
  } catch (err) {
    root.remove();
    throw err;
  }
  const renderer = world.renderer;
  renderer.setPixelRatio(pixelRatioFor('full', window.devicePixelRatio, mobile));

  const fx = new Fx();
  const wall = new Wall();
  const siege = new Siege(fx);
  world.scene.add(wall.group, siege.group, fx.group);
  siege.setCamera(world.camera);
  const hud = new Hud3D(root, COLS);
  hud.setMuted(isMuted());
  hud.onMute = () => {
    unlockAudio();
    setMuted(!isMuted());
    hud.setMuted(isMuted());
  };

  const ladder = new QualityLadder();
  const tmp = new THREE.Vector3();
  const boneCol = new THREE.Color(0xf3e5c4);
  const colors = CREST_COLORS.map((c) => new THREE.Color(c.field));
  const heights = new Array<number>(COLS).fill(0);

  let today: Today = initialToday;
  let driver = new RunDriver({ rules: today.rules, seed: today.seed, ghost: today.ghost, ghostName: today.ghostName }, () => performance.now());
  let vclock = 0;
  let runStartV = 0;
  let lastT = 0;
  let taken = 0;
  let hoverLane: number | null = null;
  let touchLaneT = 0;
  let reported = false;
  let failed = false;
  let destroyed = false;
  let readyPending = true;
  let contextLost = false;
  let lostInRun = 0;
  let lostTimer = 0;
  let pausedByLoss = false;
  /** game.ts asked to resume while the context was lost: offer the resume once it is back. */
  let resumeWanted = false;
  let particles = true;
  let raf = 0;
  let lastFrame = performance.now();
  let width = 1;
  let height = 1;
  /** Debug only: recent rAF intervals and time spent inside frame() (ms). */
  const dbgIntervals: number[] = [];
  const dbgWork: number[] = [];
  const ac = new AbortController();
  const on = { signal: ac.signal };

  // ------------------------------------------------------------------ geometry helpers

  const project = (x: number, y: number, z: number): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    tmp.set(x, y, z).project(world.camera);
    return { x: r.left + ((tmp.x + 1) / 2) * r.width, y: r.top + ((1 - tmp.y) / 2) * r.height };
  };
  /** Point in root-local CSS px (for HUD elements). */
  const local = (x: number, y: number, z: number): { x: number; y: number } => {
    tmp.set(x, y, z).project(world.camera);
    return { x: ((tmp.x + 1) / 2) * width, y: ((1 - tmp.y) / 2) * height };
  };
  const cellToScreen = (c: number, r: number): { x: number; y: number } => project(cellX(c), cellY(r), FACE_Z);

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -FACE_Z);
  const hit = new THREE.Vector3();
  /** Column under a screen point: ray onto the wall face plane, generous above and below. */
  const colAt = (clientX: number, clientY: number): number | null => {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, world.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    if (hit.y < -3 || hit.y > ROWS + 7) return null;
    const c = Math.floor(hit.x + COLS / 2);
    return c >= 0 && c < COLS ? c : null;
  };

  // ------------------------------------------------------------------ layout

  const relayout = (): void => {
    width = Math.max(1, root.clientWidth);
    height = Math.max(1, root.clientHeight);
    hud.measure();
    const ins = { top: hud.topInset(), bottom: BOTTOM_INSET, dock: 0 };
    world.resize(width, height, ins);
    const minY = ins.top + 4;
    siege.fitArcs((p) => {
      const s = local(p.x, p.y, p.z);
      return s.y >= minY && s.x >= 4 && s.x <= width - 4;
    });
    ladder.reset();
  };

  // ------------------------------------------------------------------ run state

  const v = (tMs: number): number => runStartV + tMs / 1000;
  const runLive = (): boolean => driver.mode === 'playing' && !driver.s.over;
  const opponent = (): RunOpponent => ({ ghost: driver.setup.ghost, ghostName: driver.setup.ghostName });

  const resetVisuals = (): void => {
    wall.reset(driver.s.board.cells);
    siege.reset([]);
    siege.setDamage(0);
    wall.setDamage(0);
    fx.clear();
    hud.clear();
    taken = 0;
    lastT = 0;
    hud.update(driver.hud(0));
  };

  /** Hands a finished run to game.ts exactly once. */
  const finish = (): void => {
    if (reported) return;
    reported = true;
    const res = driver.result();
    host.onRunEnd(res);
    sfx.fanfare(res.win);
  };

  const fail = (reason: 'slow-frames' | 'context-lost' | 'error'): void => {
    if (failed || destroyed) return;
    if (driver.s.over && driver.mode !== 'idle' && !reported) {
      // Never lose a finished run: report it; a later check switches views once it is idle.
      finish();
      return;
    }
    failed = true;
    host.onFail(reason, runLive() || (driver.mode === 'playing' && !reported) ? opponent() : null);
  };

  // ------------------------------------------------------------------ events -> animation + sound

  const onPopVisual = (info: PopInfo, n: number): void => {
    const col = colors[info.color] ?? boneCol;
    if (particles) {
      tmp.set(info.x, info.y, FACE_Z + 0.2);
      fx.sparkBurst(tmp, col, 10 + n * 3, 5 + info.step, 0.42, 0.6, 5);
      fx.sparkBurst(tmp, boneCol, 6 + n, 3, 0.3, 0.5, 4);
      fx.chunks(tmp, col, Math.min(14, 3 + n * 2), 4.5, 0.2, 3);
      fx.dust(tmp, 0xd8c8a8, 3, 0.6, 1.1, 0.8, 0.5, 0.45);
    }
    siege.answer(info.x, info.y, vclock, info.step);
    if (info.step >= 2) {
      world.rig.kick(0.012 * info.step);
      world.rig.shake(0.04 * info.step);
    }
  };
  wall.onPop = (info, cells) => onPopVisual(info, cells.length);
  wall.onStoneBreak = (x, y) => {
    if (!particles) return;
    fx.chunks(tmp.set(x, y, 0.3), 0x8a8378, 6, 4, 0.25, 2);
    fx.dust(tmp, 0xb9a888, 3, 0.6, 1.2, 1, 0.4);
  };
  siege.onSmash = () => world.rig.shake(0.12);
  siege.onCrash = (p, ko) => {
    world.rig.shake(ko ? 0.9 : 0.5);
    if (ko) wall.breach(p.x, vclock);
  };

  const handle = (evs: GameEvent[]): void => {
    const now = vclock;
    let sync = false;
    for (const e of evs) {
      switch (e.type) {
        case 'drop':
          wall.drop(e.col, e.row, e.color, now);
          sfx.drop();
          break;
        case 'buffered':
          sfx.drop();
          break;
        case 'reject':
          if (e.reason === 'full') {
            sfx.reject();
            hud.callout('Column full', 'small');
          }
          break;
        case 'pop': {
          wall.pop(e.cells, e.stones, e.falls, e.step, now);
          sfx.pop(e.step);
          if (e.step >= 3) sfx.thump(e.step);
          if (e.step >= 2) hud.callout(`${e.step} CHAIN!`, e.step >= 4 ? 'big' : '');
          if (e.cells.length > 0) {
            let sx = 0;
            let sy = 0;
            for (const c of e.cells) {
              sx += cellX(c.c);
              sy += cellY(c.r);
            }
            const p = local(sx / e.cells.length, sy / e.cells.length, FACE_Z);
            hud.floater(p.x, p.y, `+${e.gained}`, 18 + Math.min(e.step, 5) * 3, inLastStand(driver.s.rules, e.t));
          }
          if (hud.tipShown) hud.showTip(null);
          break;
        }
        case 'resolveEnd':
          sync = true;
          break;
        case 'rise':
          wall.rise(e.row, now);
          sfx.rise();
          world.rig.shake(0.08);
          if (particles) fx.dust(tmp.set(0, 0.2, 0.8), 0xb9a888, 10, 2.5, 1.4, 1.2, 0.4, 0.5);
          sync = true;
          break;
        case 'attackIncoming': {
          const a = driver.s.attacks[e.id];
          if (a) siege.fire(e.id, a.cols, now, v(e.deadline));
          if (readStore(TIP_KEY) !== '1') {
            writeStore(TIP_KEY, '1');
            hud.showTip(
              driver.s.rules.smashPerStep
                ? 'At "Pop now", pops smash their boulders. Chain steps smash more: 1, then 2, then 3.'
                : 'At "Pop now", pops smash their boulders',
            );
          }
          break;
        }
        case 'stonesBlocked':
          siege.smash(e.id, e.remaining, e.count, now);
          sfx.smash();
          break;
        case 'stonesLand': {
          const used = new Set<number>();
          const rows = e.cols.map((c) => {
            const i = e.cells.findIndex((cell, k) => cell.c === c && !used.has(k));
            if (i < 0) return -1;
            used.add(i);
            return e.cells[i]?.r ?? -1;
          });
          const dive = siege.land(e.id, rows, now);
          wall.land(e.cells, now, dive);
          taken += e.cells.length;
          sfx.stoneLand();
          if (hud.tipShown) hud.showTip(null);
          sync = true;
          break;
        }
        case 'ko':
          world.rig.shake(1);
          wall.breach(cellX(e.col), now);
          break;
        case 'end':
          wall.setLane(null);
          sync = true;
          break;
        default:
          break;
      }
    }
    if (sync) wall.sync(driver.s.board.cells, now);
  };

  const showCallout = (c: Callout): void => {
    switch (c.kind) {
      case 'lead':
        hud.callout(c.text, c.you ? 'good' : 'rival');
        if (c.you) sfx.leadUp();
        else sfx.leadDown();
        break;
      case 'lastStand':
        hud.banner(c.text);
        break;
      case 'heartbeat':
        sfx.heartbeat();
        break;
      case 'ghostChain':
        hud.callout(c.text, 'rival');
        siege.cheer(vclock);
        break;
      case 'incoming':
        sfx.incoming();
        break;
      case 'comboUp':
        sfx.comboUp(c.stacks);
        break;
      case 'time':
        hud.callout(c.text, 'big');
        break;
      case 'ko':
        hud.callout(c.text, 'big');
        break;
      case 'checkpoint':
        // Shown above the tug bar from HudState.checkpoint.
        break;
    }
  };

  const tap = (col: number): number => {
    if (contextLost || failed) return 0;
    const evs = driver.input(col);
    if (driver.mode === 'playing' && !driver.paused) wall.flashLane(col);
    handle(evs);
    return evs.length;
  };

  // ------------------------------------------------------------------ quality

  const applyStep = (step: QualityStep): void => {
    renderer.setPixelRatio(pixelRatioFor(step, window.devicePixelRatio, mobile));
    const shadows = shadowsFor(step);
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      world.scene.traverse((o) => {
        if (o instanceof THREE.Light && !shadows) o.castShadow = false;
      });
      markDirty(world.scene);
    }
    particles = particlesFor(step);
    if (!particles) {
      fx.clear();
      fx.group.visible = false;
    }
    relayout();
  };

  // ------------------------------------------------------------------ context loss

  /** The restore deadline only runs while the page is visible (hidden pages restore on return). */
  const armLostTimer = (): void => {
    if (!document.hidden) lostTimer = window.setTimeout(giveUpContext, RESTORE_MS);
  };

  const giveUpContext = (): void => {
    window.clearTimeout(lostTimer);
    lostTimer = 0;
    if (driver.s.over && driver.mode !== 'idle' && !reported) {
      finish();
      if (!failed) {
        failed = true;
        host.onFail('context-lost', null);
      }
      return;
    }
    fail('context-lost');
  };

  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      if (destroyed) return;
      contextLost = true;
      // Browsers drop contexts of background pages routinely: only visible losses count as unstable.
      if (!document.hidden) lostInRun++;
      const wasPaused = driver.paused;
      pausedByLoss = driver.pause() && !wasPaused;
      hud.showNotice('Graphics reset. Restoring...');
      window.clearTimeout(lostTimer);
      lostTimer = 0;
      if (lostInRun >= 2) giveUpContext();
      else armLostTimer();
    },
    on,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!contextLost || destroyed || failed) return;
      window.clearTimeout(lostTimer);
      lostTimer = 0;
      armLostTimer();
    },
    on,
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      if (destroyed || failed || !contextLost) return;
      window.clearTimeout(lostTimer);
      lostTimer = 0;
      markDirty(world.scene);
      contextLost = false;
      ladder.reset();
      relayout();
      const offer = (pausedByLoss || resumeWanted) && runLive() && driver.paused;
      resumeWanted = false;
      if (offer) {
        hud.showNotice('Graphics restored.', {
          label: 'Tap to resume',
          onClick: () => {
            hud.showNotice(null);
            pausedByLoss = false;
            ladder.reset();
            driver.resume();
          },
        });
      } else hud.showNotice(null);
    },
    on,
  );

  // ------------------------------------------------------------------ input

  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') hoverLane = colAt(e.clientX, e.clientY);
    },
    on,
  );
  canvas.addEventListener(
    'pointerleave',
    (e) => {
      if (e.pointerType === 'mouse') hoverLane = null;
    },
    on,
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      unlockAudio();
      const col = colAt(e.clientX, e.clientY);
      if (col === null) return;
      hoverLane = col;
      if (e.pointerType !== 'mouse') touchLaneT = performance.now();
      tap(col);
    },
    on,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || !runLive()) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= COLS) {
        unlockAudio();
        tap(n - 1);
      }
    },
    on,
  );
  window.addEventListener('blur', () => host.onBlur(), on);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => relayout()) : null;
  ro?.observe(root);

  // ------------------------------------------------------------------ frame

  const frame = (): void => {
    raf = requestAnimationFrame(frame);
    const nowMs = performance.now();
    const raw = nowMs - lastFrame;
    lastFrame = nowMs;
    if (destroyed || failed || contextLost) return;
    try {
      if (slowMs > 0) {
        const until = performance.now() + slowMs;
        while (performance.now() < until) {
          // Debug only: simulate an expensive frame.
        }
      }
      const dt = Math.min(0.1, Math.max(0, raw) / 1000);

      if (throwAt === 'first' && readyPending) throw new Error('forced frame error before ready (debug)');
      const out = driver.tick();
      const paused = driver.paused;
      if (driver.mode === 'playing' && !paused) vclock = Math.max(vclock, v(driver.now()));
      else if (!paused) vclock += dt;
      const step = paused ? 0 : dt;
      lastT = out.t;
      handle(out.events);
      if (throwAt === 'end' && out.done) throw new Error('forced frame error on the last tick (debug)');
      for (const c of out.callouts) showCallout(c);
      if (out.done) finish();

      const h = driver.hud(lastT);
      hud.update(h);
      const s = driver.s;
      for (let c = 0; c < COLS; c++) heights[c] = columnHeight(s.board, c);
      const live = runLive();
      if (touchLaneT > 0 && nowMs - touchLaneT > 350) {
        touchLaneT = 0;
        hoverLane = null;
      }
      const lane = live ? (hoverLane ?? h.hintCol) : null;
      wall.setLane(lane);
      const landRow = lane !== null && (heights[lane] ?? ROWS) < ROWS ? (heights[lane] ?? 0) : null;
      wall.setHand(live ? (s.queue[0] ?? null) : null, landRow);
      wall.setDanger(live ? heights : [], vclock);

      // Damage on both sides from the lead and the hits taken (display only).
      const lead = h.score - h.ghostScore;
      const scale = Math.max(250, driver.setup.ghost.final.score * 0.45);
      siege.setDamage(Math.min(1, Math.max(0, lead / scale)));
      wall.setDamage(s.endReason === 'KO' ? 1 : Math.min(1, Math.max(0, -lead / scale) * 0.75 + Math.min(0.5, taken * 0.07)));

      hud.setMarks(
        Array.from({ length: COLS }, (_, c) => (h.oldest?.cols.includes(c) ? local(cellX(c), ROWS + 0.4, FACE_Z) : null)),
      );

      wall.update(vclock, step);
      siege.update(vclock, step, heights, live);
      world.rig.update(step);
      world.update(step);
      if (particles) fx.update(step, world.pointScale);
      world.render();
      if (debug) {
        dbgIntervals.push(raw);
        dbgWork.push(performance.now() - nowMs);
        if (dbgIntervals.length > 600) dbgIntervals.shift();
        if (dbgWork.length > 600) dbgWork.shift();
      }

      if (readyPending) {
        readyPending = false;
        host.onReady();
      }
      // Judge frame times only during play: idle cards say little about a busy siege.
      if (!document.hidden && !paused && runLive()) {
        const act = ladder.frame(raw);
        if (act.kind === 'lower') applyStep(act.step);
        else if (act.kind === 'fallback') fail('slow-frames');
      }
    } catch (err) {
      // One broken frame must not leave the start button dead or a finished run unreported.
      console.warn('3D frame failed:', err);
      if (driver.s.over && driver.mode !== 'idle' && !reported) {
        try {
          finish();
        } catch (e) {
          console.warn('3D run report failed:', e);
        }
      }
      // Stops this loop (failed) and hands over to 2D; a live run restarts there.
      fail('error');
    }
  };

  relayout();
  resetVisuals();
  raf = requestAnimationFrame(frame);

  // ------------------------------------------------------------------ debug hook

  if (debug) {
    const dbg: Toc3dDebug = {
      tapCol: (col) => tap(col),
      cellToScreen,
      colAt,
      gameT: () => driver.now(),
      mode: () => driver.mode,
      score: () => driver.s.score,
      quality: () => ladder.step,
      loseContext: (restoreAfterMs) => {
        const ext = renderer.getContext().getExtension('WEBGL_lose_context');
        if (!ext) return false;
        ext.loseContext();
        if (restoreAfterMs !== undefined) window.setTimeout(() => ext.restoreContext(), restoreAfterMs);
        return true;
      },
      stats: () => ({
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        dpr: renderer.getPixelRatio(),
        intervals: dbgIntervals.splice(0),
        work: dbgWork.splice(0),
      }),
    };
    Object.defineProperty(window, '__toc3d', { value: dbg, configurable: true });
  }

  // ------------------------------------------------------------------ PlayView

  const view: PlayView = {
    kind: '3d',
    startRun: (opp) => {
      driver = new RunDriver(
        {
          rules: today.rules,
          seed: today.seed,
          ghost: opp?.ghost ?? today.ghost,
          ghostName: opp?.ghostName ?? today.ghostName,
        },
        () => performance.now(),
      );
      driver.start();
      reported = false;
      lostInRun = 0;
      pausedByLoss = false;
      resumeWanted = false;
      resetVisuals();
      runStartV = vclock;
      siege.reset(driver.s.attacks.map((a) => runStartV + a.arriveT / 1000));
      hud.callout('Defend the wall!', 'small');
      ladder.reset();
    },
    pauseRun: () => (contextLost ? false : driver.pause()),
    resumeRun: () => {
      if (contextLost) {
        resumeWanted = true;
        return;
      }
      if (pausedByLoss) return;
      driver.resume();
      ladder.reset();
    },
    relayout,
    restart: (t) => {
      today = t;
      driver = new RunDriver({ rules: t.rules, seed: t.seed, ghost: t.ghost, ghostName: t.ghostName }, () => performance.now());
      reported = false;
      lostInRun = 0;
      pausedByLoss = false;
      resumeWanted = false;
      resetVisuals();
      host.onReady();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      ac.abort();
      ro?.disconnect();
      window.clearTimeout(lostTimer);
      hud.destroy();
      disposeScene(world.scene);
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
      if (debug) Reflect.deleteProperty(window, '__toc3d');
    },
  };
  return view;
};
