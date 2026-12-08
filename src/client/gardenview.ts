// Clover's Crate Rain as a PlayView: the garden (src/client/garden, copied from upstream, see
// garden/UPSTREAM) built inside game.ts's container. game.ts owns the start / result / pause cards,
// the server and the submit; this file owns the scene, the in-play HUD, input and the frame loop.
// Loaded with a dynamic import (three.js stays out of the entry chunk).

import './garden/garden.css';
import './garden/host.css';
import * as THREE from 'three';
import { maxHeight, columnHeight } from '../shared/engine/board';
import { getTimeline, type GameState } from '../shared/engine/game';
import { inLastStand } from '../shared/engine/rules';
import type { Timeline, TimelineEvent } from '../shared/engine/timeline';
import { HOUSE_LABEL } from '../shared/api';
import { TWIST_INFO } from '../shared/twists';
import { rabbitCol } from '../rabbit/run';
import type { Today as HostToday } from './data';
import type { FailReason, PlayHost, PlayView, PlayViewFactory } from './playview';
import { pixelRatioFor } from './quality';
import { readStore, writeStore } from './audio';
import { syncMusicClock } from './music';
import type { RunOpponent, RunResult } from './run';
import { isMuted, setMuted, suspendAudio, unlockAudio } from './garden/audio';
import { Duel } from './garden/duel';
import { Rabbit } from './garden/rabbit';
import { Fx } from './garden/lib/fx';
import { Hud, setHudRoot } from './garden/hud';
import { Fox } from './garden/fox';
import { Bed, COLS, FACE_Z, ROWS, cellX } from './garden/bed';
import { GardenWorld } from './garden/world';
import { FOX_NAME, GARDEN_MARKUP } from './garden/markup';
import type { Today } from './garden/day';

const DAY_MS = 86_400_000;
/** How long a lost WebGL context may take to come back (visible page) before the view gives up. */
const RESTORE_MS = 3000;
/** Set once the first-run hint has shown on this device (never again after). */
const HINT_KEY = 'crate-rain-hinted';
/** How long the first-run hint stays (ms); it fades out by then and never takes input. */
const HINT_MS = 3000;
/** Shown this page load (storage may be unavailable: then at most once per load). */
let hintShown = false;
/** First-run cues after the opening hint (see teach): how long each stays, and how long before a calmer one may replace it (ms). */
const CUE_MS = 2000;
const CUE_MIN_MS = 1200;
type CueKind = 'follow' | 'lock' | 'pop' | 'acorns' | 'bonk';
const CUE_TEXT: Record<CueKind, string> = {
  follow: 'Crates follow you',
  lock: 'Locked. Hop away!',
  pop: 'Match 3. Nice!',
  acorns: 'Pop now to crack acorns!',
  bonk: 'Hop when it locks',
};
/** About what is happening right now: these replace any cue on screen; the others wait for a calm slot. */
const CUE_URGENT: ReadonlySet<CueKind> = new Set(['lock', 'bonk']);
/** Frame spacing when no real run is live (~30 fps; a little under 33.3 ms so 60 Hz keeps every other frame). */
const IDLE_FRAME_MS = 1000 / 30 - 4;

/** Only the in-play HUD of the garden markup: game.ts has the cards. */
const HUD_MARKUP = GARDEN_MARKUP.slice(0, Math.max(0, GARDEN_MARKUP.indexOf('<section id="card-start"')));

/** The house ghost is Bramble (the fox on the rim); a real champion keeps their whole name (the HUD shrinks it to fit). */
const rivalLabel = (name: string): string => (name === HOUSE_LABEL ? FOX_NAME : name);

const gardenDay = (t: HostToday, ghost: Timeline, ghostName: string): Today => {
  const info = TWIST_INFO[t.twistId];
  return {
    day: t.day,
    dayNumber: t.dayNumber,
    date: new Date(t.day * DAY_MS).toISOString().slice(0, 10),
    seed: t.seed,
    twistId: t.twistId,
    twistName: info.name,
    twistBlurb: info.blurb,
    rules: t.rules,
    ghost,
    ghostName: rivalLabel(ghostName),
  };
};

/** Score after the last event at or before t. */
const scoreAt = (events: TimelineEvent[], t: number): number => {
  let s = 0;
  for (const e of events) {
    if (e.t > t) break;
    s = e.scoreAfter;
  }
  return s;
};

/** Lead tracking from the two timelines (both step functions change only at events). */
const leadStats = (mine: Timeline, ghost: Timeline): Pick<RunResult, 'firstLeadT' | 'leadFromT' | 'leadMs'> => {
  const end = mine.final.endT;
  const times = [...new Set([0, ...mine.events.map((e) => e.t), ...ghost.events.map((e) => e.t)])].filter((t) => t <= end).sort((a, b) => a - b);
  let firstLeadT: number | null = null;
  let leadFromT: number | null = null;
  let leadMs = 0;
  times.forEach((t, i) => {
    const next = times[i + 1] ?? end;
    if (scoreAt(mine.events, t) > scoreAt(ghost.events, t)) {
      firstLeadT ??= t;
      leadFromT ??= t;
      leadMs += next - t;
    } else leadFromT = null;
  });
  return { firstLeadT, leadFromT, leadMs };
};

/** First of the tallest columns (where a knock-out overflowed). */
const tallestCol = (s: GameState): number => {
  let best = 0;
  for (let c = 1; c < s.rules.cols; c++) if (columnHeight(s.board, c) > columnHeight(s.board, best)) best = c;
  return best;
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

/** After a restored context every material and texture must be uploaded again. */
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

export const createGardenView: PlayViewFactory = (container: HTMLElement, today: HostToday, host: PlayHost): PlayView => {
  const root = document.createElement('div');
  root.className = 'game-garden garden-view';
  const canvas = document.createElement('canvas');
  canvas.id = 'scene';
  canvas.tabIndex = -1;
  canvas.setAttribute('aria-label', 'The garden planter. Clover hops along the top of the crates; each crate drops into the column he stands on.');
  root.append(canvas);
  root.insertAdjacentHTML('beforeend', HUD_MARKUP);
  container.append(root);
  setHudRoot(root);

  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  let world: GardenWorld;
  try {
    world = new GardenWorld(canvas, touch);
  } catch (err) {
    root.remove();
    throw err;
  }
  world.renderer.setPixelRatio(pixelRatioFor('full', window.devicePixelRatio, touch));

  /** The rival of the current (or next) run, as game.ts passed it. */
  let rival: RunOpponent = { ghost: today.ghost, ghostName: today.ghostName };
  const fx = new Fx();
  const wall = new Bed();
  const siege = new Fox(fx);
  const rabbit = new Rabbit();
  world.scene.add(wall.group, siege.group, rabbit.group, fx.group);
  const hud = new Hud();
  const duel = new Duel(gardenDay(today, rival.ghost, rival.ghostName), wall, siege, fx, hud, world.rig, rabbit);
  world.scene.add(duel.cue.group);
  // Garden sundown (the last seconds on r3 days): the host hears about it once per run.
  let sundownSent = false;

  const showDay = (): void => {
    const d = gardenDay(today, rival.ghost, rival.ghostName);
    hud.setDay(d.ghostName, `Day ${d.dayNumber}  |  ${d.date}`, d.twistName, `${d.twistName}: ${d.twistBlurb}`);
    const full = rival.ghostName === HOUSE_LABEL ? FOX_NAME : rival.ghostName.startsWith('u/') ? rival.ghostName : `u/${rival.ghostName}`;
    hud.setSideInfo(d.twistName, d.twistBlurb, full, rival.ghost.final.score);
  };
  showDay();
  hud.setMuted(isMuted());

  // ------------------------------------------------------------------ run state

  let reported = true;
  let dangerHit = false;
  /** Game ms with a column in the danger zone (r3 goal). */
  let dangerMs = 0;
  /** Frame time (ms) the music last got the game clock. */
  let musicSyncT = 0;
  let failed = false;
  let destroyed = false;
  let readySent = false;
  let raf = 0;

  const live = (): boolean => duel.mode === 'playing' && !reported;

  const finish = (): void => {
    if (reported) return;
    reported = true;
    teaching = false;
    duel.onTeach = null;
    clearCue();
    const s = duel.s;
    const st = duel.stats;
    const timeline = getTimeline(s);
    const ghostScore = rival.ghost.final.score;
    const ko = s.endReason === 'KO';
    host.onRunEnd({
      score: s.score,
      maxChain: st.maxChain,
      stonesBlocked: st.smashed,
      dangerHit,
      dangerMs,
      bestCombo: st.bestCombo,
      combos: st.combos,
      ghostScore,
      ghostName: rival.ghostName,
      win: !ko && s.score > ghostScore,
      ko,
      koT: ko ? (s.endT ?? s.t) : null,
      koCol: ko ? tallestCol(s) : null,
      ...leadStats(timeline, rival.ghost),
      timeline,
    });
  };
  duel.onFinish = finish;

  const fail = (reason: FailReason): void => {
    if (failed || destroyed) return;
    // A run the engine already finished still counts: report it before giving up.
    if (!reported && duel.s.over) {
      try {
        finish();
      } catch (err) {
        console.error('Could not report the finished run:', err);
      }
    }
    failed = true;
    cancelAnimationFrame(raf);
    host.onFail(reason, live() ? rival : null);
  };

  // ------------------------------------------------------------------ layout

  let w = 1;
  let h = 1;
  siege.setCamera(world.camera);
  const arcProbe = new THREE.Vector3();
  let ins = hud.insets();
  /** Start sheet up: the attract loop plays and the HUD is hidden; px of the view the sheet covers at the bottom. */
  let attract = false;
  let attractReserve = 0;
  const faceY = (y: number): number => {
    arcProbe.set(0, y, FACE_Z).project(world.camera);
    return ((1 - arcProbe.y) / 2) * h;
  };

  // ------------------------------------------------------------------ first-run hint

  /**
   * The player's first run on this device only: "Tap a column to hop" with a marker over each
   * column, fading out within HINT_MS. pointer-events: none, so taps reach the canvas underneath.
   */
  let hintTimer = 0;
  let hint: HTMLElement | null = null;
  /** Puts the hint over the planter's columns (again after every layout: the view resizes as the sheet goes). */
  const placeHint = (): void => {
    if (!hint) return;
    hint.style.top = `${Math.round(faceY(ROWS * 0.62))}px`;
    const xs = (root.dataset.cols ?? '').split(',').map(Number);
    hint.querySelectorAll<HTMLElement>('.first-hint-col').forEach((mark, i) => {
      const x = xs[i];
      if (x !== undefined && Number.isFinite(x)) mark.style.left = `${x}px`;
    });
  };
  /** True when it showed (this is the player's first run on this device). */
  const showFirstHint = (): boolean => {
    if (hintShown || readStore(HINT_KEY) !== null) return false;
    hintShown = true;
    writeStore(HINT_KEY, '1');
    const el = document.createElement('div');
    el.className = 'first-hint';
    el.setAttribute('aria-hidden', 'true');
    const text = document.createElement('p');
    text.textContent = 'Tap a column to hop';
    el.append(text);
    for (let c = 0; c < COLS; c++) {
      const mark = document.createElement('span');
      mark.className = 'first-hint-col';
      el.append(mark);
    }
    root.append(el);
    hint = el;
    placeHint();
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      el.remove();
      if (hint === el) hint = null;
    }, HINT_MS);
    return true;
  };

  /**
   * First run only, after the opening hint: one short line at the moment each thing first happens
   * (the crate follows him, locks on him, a pop, acorns land, a bonk), each once, one at a time,
   * for CUE_MS. It sits beside the column in use, never over it, and never takes input.
   */
  let teaching = false;
  const cueDone = new Set<CueKind>();
  let cueEl: HTMLElement | null = null;
  let cueAt = 0;
  let cueTimer = 0;
  /** The column in use: the falling crate's, else Clover's. */
  const laneCol = (): number => {
    const run = duel.run;
    return run ? (run.crest.falling ? run.crest.col : rabbitCol(run)) : 0;
  };
  const placeCue = (): void => {
    const p = cueEl?.firstElementChild;
    if (!cueEl || !(p instanceof HTMLElement)) return;
    cueEl.style.top = `${Math.round(faceY(ROWS * 0.6))}px`;
    const xs = (root.dataset.cols ?? '').split(',').map(Number);
    const first = xs[0] ?? 0;
    const half = ((xs[COLS - 1] ?? w) - first) / (COLS - 1) / 2;
    const lane = laneCol();
    const x = xs[lane] ?? w / 2;
    // The side of the planter away from the lane (with the scenery past its edge).
    const [a, b] = lane >= COLS / 2 ? [8, x - half - 6] : [x + half + 6, w - 8];
    p.style.left = `${Math.round((a + b) / 2)}px`;
    p.style.maxWidth = `${Math.max(60, Math.round(b - a))}px`;
  };
  const clearCue = (): void => {
    window.clearTimeout(cueTimer);
    cueEl?.remove();
    cueEl = null;
    window.clearTimeout(hintTimer);
    hint?.remove();
    hint = null;
  };
  const teach = (k: CueKind): void => {
    if (!teaching || cueDone.has(k) || !live()) return;
    // "Crates follow you" explains the next crate, once the first one has locked and dropped.
    if (k === 'follow' && (!cueDone.has('lock') || duel.run?.crest.falling !== false)) return;
    const now = performance.now();
    if ((cueEl || hint) && !CUE_URGENT.has(k) && now - cueAt < CUE_MIN_MS) return;
    // One text line at a time: the opening hint's column markers stay until the first hop (or HINT_MS).
    window.clearTimeout(cueTimer);
    cueEl?.remove();
    cueEl = null;
    hint?.querySelector('p')?.remove();
    cueDone.add(k);
    const el = document.createElement('div');
    el.className = 'first-hint first-cue';
    el.setAttribute('aria-hidden', 'true');
    const text = document.createElement('p');
    text.textContent = CUE_TEXT[k];
    el.append(text);
    root.append(el);
    cueEl = el;
    cueAt = now;
    placeCue();
    cueTimer = window.setTimeout(() => {
      el.remove();
      if (cueEl === el) cueEl = null;
    }, CUE_MS);
  };
  duel.onTeach = null;
  const onTeach = (k: 'hop' | 'lock' | 'pop' | 'bonk'): void => {
    if (k === 'hop') {
      window.clearTimeout(hintTimer);
      hint?.remove();
      hint = null;
    }
    teach(k === 'hop' ? 'follow' : k);
  };

  const layout = (): void => {
    const cw = root.clientWidth;
    const ch = root.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    w = cw;
    h = ch;
    ins = hud.insets();
    // The HUD is hidden behind the start sheet: frame the planter in the space the sheet leaves.
    if (attract) ins = { top: 10, bottom: Math.max(10, Math.min(h * 0.6, attractReserve)), dock: ins.dock };
    hud.remeasure();
    world.resize(w, h, ins);
    const minY = world.rig.layout === 'docked' ? 6 : ins.top + 4;
    const lift = siege.fitArcs((p) => {
      arcProbe.copy(p).project(world.camera);
      const x = ((arcProbe.x + 1) / 2) * w;
      const y = ((1 - arcProbe.y) / 2) * h;
      return y >= minY && x >= 4 && x <= w - 4 && (world.rig.layout !== 'docked' || x >= ins.dock + 8);
    });
    // Arc lift and acorn hang height the frame allows (0.4 = the floor), for QA tools.
    root.dataset.arc = `${lift.toFixed(1)},${siege.hoverY.toFixed(2)}`;
    // The wide start panel lines up with the planter's middle: offset from the host's centre (CSS px).
    const app = container.parentElement;
    if (app) {
      const a = app.getBoundingClientRect();
      const dy = root.getBoundingClientRect().top + faceY(ROWS / 2) - (a.top + a.height / 2);
      app.style.setProperty('--planter-dy', `${Math.round(dy)}px`);
    }
    // Column centres on the planter face (CSS px from the view's left), for QA tools.
    root.dataset.cols = Array.from({ length: COLS }, (_, c) => {
      arcProbe.set(cellX(c), ROWS / 2, FACE_Z).project(world.camera);
      return Math.round(((arcProbe.x + 1) / 2) * w);
    }).join(',');
    placeHint();
    placeCue();
  };
  layout();
  hud.onLayout = layout;

  /** The message slot sits over the planter (upstream main.ts placeCallouts). */
  const placeCallouts = (): void => {
    arcProbe.set(0, 0, FACE_Z).project(world.camera);
    const cx = ((arcProbe.x + 1) / 2) * w;
    arcProbe.set(COLS / 2, 0, FACE_Z).project(world.camera);
    const half = Math.abs(((arcProbe.x + 1) / 2) * w - cx);
    const ko = faceY(ROWS);
    const stack = faceY(Math.max(1, duel.maxStack));
    const need = hud.calloutHeight();
    const room = stack - ko - 14;
    const docked = world.rig.layout === 'docked';
    const top = room >= need ? ko + 8 + (room - need) * 0.3 : Math.max(docked ? 8 : ins.top + 4, ko - need - 6);
    hud.placeCallouts(cx, top, Math.min(w - 16, half * 2 + 60), false);
  };

  // ------------------------------------------------------------------ input (canvas / view only)

  const ac = new AbortController();
  const on = { signal: ac.signal };
  hud.onMute = () => {
    unlockAudio();
    setMuted(!isMuted());
    hud.setMuted(isMuted());
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -FACE_Z);
  const hit = new THREE.Vector3();
  /** The column under a screen point: a ray onto the planter face, clamped to the planter. */
  const runColumnAt = (clientX: number, clientY: number): number | null => {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, world.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return Math.max(0, Math.min(COLS - 1, Math.floor(hit.x + COLS / 2)));
  };

  let steerId: number | null = null;
  const steerTo = (e: PointerEvent): void => {
    const col = runColumnAt(e.clientX, e.clientY);
    if (col !== null) duel.tap(col);
  };
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === steerId) steerTo(e);
    },
    on,
  );
  const endSteer = (e: PointerEvent): void => {
    if (e.pointerId === steerId) steerId = null;
  };
  canvas.addEventListener('pointerup', endSteer, on);
  canvas.addEventListener('pointercancel', endSteer, on);
  canvas.addEventListener('lostpointercapture', endSteer, on);
  // Uncaptured pointers (capture refused) may lift outside the canvas: never leave steering stuck on them.
  window.addEventListener('pointerup', endSteer, on);
  window.addEventListener('pointercancel', endSteer, on);
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      unlockAudio();
      // One finger steers: a second touch (or a palm) is ignored until the first lifts.
      if (steerId !== null && steerId !== e.pointerId) return;
      steerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or already-released pointers cannot be captured; steering still works.
      }
      steerTo(e);
    },
    on,
  );

  const RUN_KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
  let heldDir: -1 | 0 | 1 = 0;
  const release = (): void => {
    heldDir = 0;
    duel.steer({ kind: 'hold', dir: 0 });
  };
  root.addEventListener(
    'keyup',
    (e) => {
      const dir = RUN_KEYS[e.key];
      if (dir !== undefined && dir === heldDir) release();
    },
    on,
  );
  root.addEventListener(
    'keydown',
    (e) => {
      const dir = RUN_KEYS[e.key];
      if (dir !== undefined) {
        e.preventDefault();
        if (e.repeat) return;
        unlockAudio();
        heldDir = dir;
        duel.steer({ kind: 'hold', dir });
        return;
      }
      if (e.repeat) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= COLS) duel.tap(n - 1);
    },
    on,
  );
  canvas.addEventListener('blur', release, on);
  window.addEventListener(
    'blur',
    () => {
      release();
      host.onBlur();
    },
    on,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        release();
        host.onBlur();
        suspendAudio(true);
        // The give-up timer only runs while the page is visible (a hidden page may not get its context back).
        window.clearTimeout(lostTimer);
        lostTimer = 0;
      } else if (!duel.paused) suspendAudio(false);
      if (!document.hidden && contextLost && lostTimer === 0) lostTimer = window.setTimeout(() => fail('context-lost'), RESTORE_MS);
    },
    on,
  );

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null;
  ro?.observe(root);

  // ------------------------------------------------------------------ context loss

  let contextLost = false;
  /** Two independent reasons to hold the clock: the host's pause card, and a lost WebGL context. */
  let hostPaused = false;
  let lossPaused = false;
  let lostTimer = 0;
  const applyPause = (): void => {
    const p = hostPaused || lossPaused;
    if (p === duel.paused) return;
    duel.setPaused(p);
    if (!p) last = performance.now();
  };
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      if (destroyed || failed) return;
      contextLost = true;
      if (live()) {
        lossPaused = true;
        applyPause();
      }
      window.clearTimeout(lostTimer);
      lostTimer = document.hidden ? 0 : window.setTimeout(() => fail('context-lost'), RESTORE_MS);
    },
    on,
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      if (destroyed || failed) return;
      contextLost = false;
      window.clearTimeout(lostTimer);
      lostTimer = 0;
      markDirty(world.scene);
      lossPaused = false;
      applyPause();
    },
    on,
  );

  // ------------------------------------------------------------------ loop

  /**
   * Slow-frame guard (hot or slow phones): a moving average of frame time during a run; above
   * SLOW_FRAME_MS for SLOW_HOLD_MS, the pixel ratio drops one step (never below 1, at most twice a
   * session, never raised again). Game timing and tap mapping do not depend on the pixel ratio.
   */
  const SLOW_FRAME_MS = 24;
  const SLOW_HOLD_MS = 2000;
  let frameAvg = 16.7;
  let slowSince = -1;
  let dprSteps = 0;
  root.dataset.pixelRatio = String(world.renderer.getPixelRatio());
  const watchFrames = (t: number, ms: number): void => {
    if (!live() || duel.paused || dprSteps >= 2) {
      slowSince = -1;
      return;
    }
    frameAvg += (Math.min(ms, 250) - frameAvg) * 0.1;
    if (frameAvg <= SLOW_FRAME_MS) slowSince = -1;
    else if (slowSince < 0) slowSince = t;
    else if (t - slowSince >= SLOW_HOLD_MS) {
      const pr = world.renderer.getPixelRatio();
      dprSteps = pr > 1 ? dprSteps + 1 : 2;
      if (pr > 1) {
        world.renderer.setPixelRatio(Math.max(1, pr - 0.5));
        root.dataset.pixelRatio = String(world.renderer.getPixelRatio());
        layout();
      }
      slowSince = -1;
      frameAvg = 16.7;
    }
  };

  let last = performance.now();
  const frame = (): void => {
    if (destroyed || failed) return;
    try {
      const t = performance.now();
      // No real run (start sheet attract loop, result card): about 30 fps. dt spans the skipped
      // display frames, so the animation runs at the same speed on 60 and 120 Hz screens.
      if (!live() && t - last < IDLE_FRAME_MS) {
        raf = requestAnimationFrame(frame);
        return;
      }
      watchFrames(t, t - last);
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (contextLost) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const step = duel.paused ? 0 : dt;
      duel.update(step);
      if (live() && maxHeight(duel.s.board) >= duel.s.rules.rows - 2) {
        dangerHit = true;
        dangerMs += step * 1000;
      }
      if (live() && step > 0 && t - musicSyncT >= 1000) {
        musicSyncT = t;
        syncMusicClock(duel.s.t / 1000);
      }
      // While a volley's 3 s warning runs (pops then crack its acorns).
      if (teaching && live() && duel.s.pending.some((a) => a.remaining > 0)) teach('acorns');
      if (cueEl) placeCue();
      if (live() && !sundownSent && !duel.s.over && inLastStand(duel.s.rules, duel.s.t)) {
        sundownSent = true;
        host.onSundown?.();
      }
      world.update(step);
      fx.update(step, world.pointScale);
      placeCallouts();
      rabbit.headTop(arcProbe).project(world.camera);
      hud.placeBubble(((arcProbe.x + 1) / 2) * w, ((1 - arcProbe.y) / 2) * h);
      // Bramble's tag on the rival's side: under the rival's score, its tail at his head (upstream main.ts placed it beside him).
      siege.headTop(arcProbe).project(world.camera);
      hud.placeFoxTag(((arcProbe.x + 1) / 2) * w, ((1 - arcProbe.y) / 2) * h + 18, world.rig.layout === 'docked' ? 8 : ins.top + 4, world.rig.layout === 'docked');
      if (duel.run) {
        const col = String(rabbitCol(duel.run));
        if (root.dataset.col !== col) root.dataset.col = col;
      }
      // The pause card is opaque (game.css .overlay.pause): no 3D frames while it covers the canvas.
      if (!hostPaused) world.render();
      if (!readySent) {
        readySent = true;
        host.onReady();
      }
      raf = requestAnimationFrame(frame);
    } catch (err) {
      console.error('Garden frame failed:', err);
      fail('error');
    }
  };
  raf = requestAnimationFrame(frame);

  // ------------------------------------------------------------------ the view

  return {
    kind: '3d',
    startRun: (opp?: RunOpponent) => {
      if (destroyed || failed || live()) return;
      rival = opp ?? { ghost: today.ghost, ghostName: today.ghostName };
      duel.setOpponent(rival.ghost, rivalLabel(rival.ghostName));
      showDay();
      dangerHit = false;
      dangerMs = 0;
      sundownSent = false;
      reported = false;
      unlockAudio();
      suspendAudio(false);
      attract = false;
      attractReserve = 0;
      duel.start();
      hostPaused = false;
      lossPaused = contextLost;
      duel.setPaused(lossPaused);
      layout();
      teaching = showFirstHint();
      cueAt = performance.now();
      cueDone.clear();
      duel.onTeach = teaching ? onTeach : null;
      canvas.focus({ preventScroll: true });
    },
    pauseRun: () => {
      if (!live() || duel.s.over) return false;
      hostPaused = true;
      applyPause();
      release();
      return true;
    },
    resumeRun: () => {
      if (destroyed || failed) return;
      hostPaused = false;
      applyPause();
      canvas.focus({ preventScroll: true });
    },
    relayout: () => layout(),
    setAttract: (on: boolean, reserveBottom: number) => {
      if (destroyed || failed || live()) return;
      const r = on ? Math.round(reserveBottom) : 0;
      if (on === attract && r === attractReserve) return;
      attract = on;
      attractReserve = r;
      duel.setAttract(on);
      layout();
    },
    restart: (next: HostToday) => {
      if (destroyed || failed) return;
      today = next;
      rival = { ghost: today.ghost, ghostName: today.ghostName };
      reported = true;
      duel.setToday(gardenDay(today, rival.ghost, rival.ghostName));
      showDay();
      readySent = false;
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      // Never report from here: a torn-down run does not count.
      reported = true;
      duel.onFinish = null;
      cancelAnimationFrame(raf);
      window.clearTimeout(lostTimer);
      window.clearTimeout(hintTimer);
      window.clearTimeout(cueTimer);
      // Each step on its own: a frame may already have thrown, and one failure must not leave
      // listeners live or the WebGL context leaked. clearAttract() only drops the flag (no rebuild).
      const steps: (() => void)[] = [
        () => duel.clearAttract(),
        () => ac.abort(),
        () => ro?.disconnect(),
        () => hud.clearCallouts(),
        () => disposeScene(world.scene),
        () => world.renderer.dispose(),
        () => world.renderer.forceContextLoss(),
        () => root.remove(),
      ];
      for (const s of steps) {
        try {
          s();
        } catch (err) {
          console.warn('Garden teardown:', err);
        }
      }
    },
  };
};
