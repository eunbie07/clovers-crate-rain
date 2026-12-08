// Clover's Crate Rain as a flat, illustrated 2D PlayView: the feed card's art style brought to life
// (DOM + inline SVG, no WebGL). A drop-in alternative to gardenview.ts with the same PlayView /
// PlayHost contract. The run is the same src/rabbit/run.ts object driven the same way
// (src/client/flat/sim.ts, proven against the Duel's driving in src/flatcheck/equivalence.test.ts),
// so timelines and server validation are identical; this file is the input layer, the frame loop,
// the HUD wiring and the host calls.

import './flat/flat.css';
import { HOUSE_LABEL } from '../shared/api';
import { TWIST_INFO } from '../shared/twists';
import { rabbitCol, type RabbitInput } from '../rabbit/run';
import type { Today } from './data';
import type { FailReason, PlayHost, PlayView, PlayViewFactory } from './playview';
import { shortName, type RunOpponent } from './run';
import { isMuted, setMuted, sfx, suspendAudio, unlockAudio } from './garden/audio';
import { FlatHud } from './flat/hud';
import { FlatScene, PRIO } from './flat/scene';
import { FlatSim, WINDUP_MS, scoreAt, type FlatNote } from './flat/sim';

const RABBIT_NAME = 'Clover';
const FOX_NAME = 'Bramble';
/** Frame spacing when no real run is live (~30 fps), as in gardenview.ts. */
const IDLE_FRAME_MS = 1000 / 30 - 4;

/** QA only (tools/flat-harness.ts): the live sim and scene of the last view built. */
export const flatDebug: { sim: FlatSim | null; scene: FlatScene | null } = { sim: null, scene: null };

/** The house ghost is Bramble; a real champion keeps their own name. */
const rivalLabel = (name: string): string => (name === HOUSE_LABEL ? FOX_NAME : shortName(name));

export const createFlatView: PlayViewFactory = (container: HTMLElement, today: Today, host: PlayHost): PlayView => {
  const root = document.createElement('div');
  root.className = 'fv-root';
  root.tabIndex = -1;
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'The garden planter. Clover hops along the top of the crates; each crate drops into the column he stands on. Tap a column to hop there.');
  container.append(root);

  let rival: RunOpponent = { ghost: today.ghost, ghostName: today.ghostName };
  const setupFor = (): ConstructorParameters<typeof FlatSim>[0] => ({ rules: today.rules, seed: today.seed, ghost: rival.ghost, ghostName: rival.ghostName });

  let scene: FlatScene;
  let hud: FlatHud;
  let sim: FlatSim;
  try {
    scene = new FlatScene(root);
    hud = new FlatHud(root, RABBIT_NAME);
    sim = new FlatSim(setupFor());
  } catch (err) {
    root.remove();
    throw err;
  }
  scene.setTwist(today.twistId);
  scene.reset(sim.run);
  flatDebug.sim = sim;
  flatDebug.scene = scene;

  const showDay = (): void => {
    const info = TWIST_INFO[today.twistId];
    hud.setDay(rivalLabel(rival.ghostName), info.name, `${info.name}: ${info.blurb}`);
  };
  showDay();
  hud.setMuted(isMuted());
  hud.show(false);

  // ------------------------------------------------------------------ run state

  let reported = true;
  let failed = false;
  let destroyed = false;
  let readySent = false;
  let raf = 0;
  let tug = 0.5;
  let shownRival = 0;
  let rivalEnd = { from: 0, to: -1, v: 0 };
  let foxGain = { gain: 0, chain: 0, v: -10 };
  let tagKind = 0;
  let tagRef = 0;
  let endWin = false;
  let quiet = false;

  const live = (): boolean => sim.mode === 'playing' && !reported;

  const finish = (): void => {
    if (reported) return;
    reported = true;
    host.onRunEnd(sim.result(rival.ghostName));
  };

  const fail = (reason: FailReason): void => {
    if (failed || destroyed) return;
    if (!reported && sim.s.over) {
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

  // ------------------------------------------------------------------ notes from the run

  const onNote = (n: FlatNote): void => {
    const now = sim.vclock;
    switch (n.k) {
      case 'reset':
        scene.reset(sim.run);
        tug = 0.5;
        shownRival = 0;
        rivalEnd = { from: 0, to: -1, v: 0 };
        foxGain = { gain: 0, chain: 0, v: -10 };
        tagKind = -1;
        scene.setDusk(false);
        break;
      case 'go':
        scene.say('Go!', PRIO.info);
        break;
      case 'ev': {
        const e = n.e;
        scene.onEvent(e, sim.run, now);
        if (quiet) break;
        if (e.type === 'engine') {
          const g = e.e;
          if (g.type === 'drop' || g.type === 'buffered') sfx.drop();
          else if (g.type === 'reject' && g.reason === 'full') sfx.reject();
          else if (g.type === 'pop') {
            sfx.pop(g.step);
            if (g.step >= 3) sfx.thump(g.step);
          } else if (g.type === 'rise') sfx.rise();
          else if (g.type === 'attackIncoming') sfx.incoming();
          else if (g.type === 'stonesBlocked') sfx.smash();
          else if (g.type === 'stonesLand') sfx.crash(false);
          else if (g.type === 'ko') sfx.crash(true);
        } else if (e.type === 'hop') sfx.hop();
        else if (e.type === 'crestLock') sfx.lock();
        else if (e.type === 'crestLand' && !e.placed) sfx.reject();
        else if (e.type === 'aimLock') sfx.ringLock();
        else if (e.type === 'bonk') sfx.bonk();
        else if (e.type === 'nearMiss') sfx.close();
        break;
      }
      case 'comboUp':
        if (!quiet) sfx.comboUp(n.stacks);
        scene.say(`Combo x${n.mult.toFixed(2)}`, PRIO.info);
        break;
      case 'lead':
        scene.say(n.sign > 0 ? 'You lead!' : `${rivalLabel(rival.ghostName)} leads`, PRIO.info, n.sign > 0 ? 'good' : 'rival');
        if (n.sign > 0) sfx.leadUp();
        else sfx.leadDown();
        break;
      case 'foxChain':
        foxGain = { gain: n.gain, chain: n.chain, v: now };
        scene.foxCheer(now);
        break;
      case 'sundown':
        scene.say(`Sundown ${n.mult}`, PRIO.danger);
        scene.setDusk(true);
        host.onSundown?.();
        break;
      case 'beat':
        sfx.heartbeat();
        break;
      case 'end':
        endWin = n.win;
        scene.setDusk(false);
        if (n.finalRival !== sim.ghostScore) {
          rivalEnd = { from: sim.ghostScore, to: n.finalRival, v: now };
          hud.setRivalLabel('To beat');
        }
        if (!n.ko) scene.say(n.win ? 'You win!' : "Time's up!", PRIO.bonk, n.win ? 'good' : '');
        scene.setResult(n.win);
        break;
      case 'report':
        sfx.fanfare(endWin);
        finish();
        break;
    }
  };
  sim.onNote = onNote;

  // ------------------------------------------------------------------ HUD per frame (Duel.updateHud)

  const updateHud = (): void => {
    const s = sim.s;
    const rules = s.rules;
    const t = Math.min(Math.floor(sim.runClock * 1000), rules.durationMs);
    const playing = sim.mode === 'playing';
    hud.setTime(sim.mode === 'idle' ? rules.durationMs / 1000 : Math.max(0, rules.durationMs - Math.min(t, s.endT ?? t)) / 1000);
    let rv = sim.ghostScore;
    if (sim.mode === 'ended' && rivalEnd.to >= 0) {
      const u = Math.min(1, (sim.vclock - rivalEnd.v) / 0.9);
      rv = Math.round(rivalEnd.from + (rivalEnd.to - rivalEnd.from) * (1 - (1 - u) ** 3));
    } else if (sim.mode === 'ended') rv = scoreAt(rival.ghost.events, s.endT ?? t);
    shownRival = rv;
    const total = s.score + shownRival;
    tug += ((total === 0 ? 0.5 : s.score / total) - tug) * 0.12;
    hud.setScores(s.score, shownRival, tug);
    hud.setQueue(s.queue);
    hud.setStats(sim.maxChain, sim.bestCombo / 100, sim.bonks);

    // Under the clock: Sundown, the next volley, or the day's twist.
    let sub: string | null = null;
    let kind: '' | 'warn' | 'dusk' = '';
    const next = playing && !s.over ? s.attacks[s.nextAttack] : undefined;
    if (playing && !s.over) {
      let n = 0;
      let oldest: (typeof s.pending)[number] | null = null;
      for (const a of s.pending) {
        if (a.remaining <= 0) continue;
        oldest ??= a;
        n += a.remaining;
      }
      if (oldest) {
        sub = `${n} ${n === 1 ? 'acorn' : 'acorns'} ${Math.max(0, (oldest.deadline - t) / 1000).toFixed(1)}`;
        kind = 'warn';
      } else if (sim.lastStand) {
        sub = `Sundown x${((rules.lastStandMultHundredths ?? 100) / 100).toFixed(1)}`;
        kind = 'dusk';
      } else if (next && t >= next.arriveT - rules.attackCountdownMs) {
        sub = `Acorns in ${Math.max(0, (next.arriveT - t) / 1000).toFixed(1)}`;
        kind = 'warn';
      }
    }
    hud.setSub(sub, kind);

    // Bramble's tag on the right under his score: a scoring chain, or the chain behind a wind-up.
    const tk = !playing || s.over ? 0 : sim.vclock - foxGain.v < 1.4 ? 1 : next && t >= next.arriveT - WINDUP_MS && t < next.arriveT ? 2 : 0;
    const ref = tk === 1 ? foxGain.v : tk === 2 ? s.nextAttack : 0;
    if (tk === tagKind && ref === tagRef) return;
    tagKind = tk;
    tagRef = ref;
    if (tk === 1) hud.setTag(`+${foxGain.gain}`, `chain x${foxGain.chain}`, true);
    else if (tk === 2 && next) {
      const chain = sim.volleyChains[next.id];
      hud.setTag(chain ? `chain x${chain}` : 'Winds up', `${next.stones} ${next.stones === 1 ? 'acorn' : 'acorns'}`);
    } else hud.setTag(null);
  };

  // ------------------------------------------------------------------ layout

  let attract = false;
  let attractReserve = 0;
  const layout = (): void => {
    const W = root.clientWidth;
    const H = root.clientHeight;
    if (W <= 0 || H <= 0) return;
    root.classList.toggle('fv-short', H < 700);
    root.classList.toggle('fv-narrow', W < 360);
    const S0 = Math.min(W / 8.5, 64);
    const hudW = Math.round(Math.min(W - 12, Math.max(8.5 * S0, 360), 560));
    hud.top.style.width = `${hudW}px`;
    hud.bottom.style.width = `${hudW}px`;
    hud.measure();
    let top: number;
    let bottom: number;
    if (attract) {
      top = 10;
      bottom = H - Math.max(10, Math.min(H * 0.6, attractReserve)) - 6;
    } else {
      top = hud.top.offsetTop + hud.top.offsetHeight + 6;
      bottom = hud.bottom.offsetTop - 6;
    }
    scene.layout(W, H, top, bottom, sim.run);
    root.dataset.cols = scene.colCenters.join(',');
  };

  // ------------------------------------------------------------------ input

  const ac = new AbortController();
  const on = { signal: ac.signal };
  hud.mute.addEventListener(
    'click',
    () => {
      unlockAudio();
      setMuted(!isMuted());
      hud.setMuted(isMuted());
    },
    on,
  );

  const colAt = (clientX: number): number => scene.columnAt(clientX - root.getBoundingClientRect().left);
  let steerId: number | null = null;
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target instanceof Element && e.target.closest('button')) return;
      unlockAudio();
      steerId = e.pointerId;
      try {
        root.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers cannot be captured; steering still works.
      }
      sim.tap(colAt(e.clientX));
    },
    on,
  );
  root.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === steerId) sim.tap(colAt(e.clientX));
    },
    on,
  );
  const endSteer = (e: PointerEvent): void => {
    if (e.pointerId === steerId) steerId = null;
  };
  root.addEventListener('pointerup', endSteer, on);
  root.addEventListener('pointercancel', endSteer, on);

  const RUN_KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
  let heldDir: -1 | 0 | 1 = 0;
  const hold = (dir: -1 | 0 | 1): void => {
    heldDir = dir;
    const cmd: RabbitInput = { kind: 'hold', dir };
    sim.steer(cmd);
  };
  const release = (): void => hold(0);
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
        hold(dir);
        return;
      }
      if (e.repeat) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= sim.s.rules.cols) sim.tap(n - 1);
    },
    on,
  );
  root.addEventListener('blur', release, on);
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
      } else if (!sim.paused) suspendAudio(false);
    },
    on,
  );
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null;
  ro?.observe(root);

  // ------------------------------------------------------------------ loop

  let hostPaused = false;
  let last = performance.now();
  const frame = (): void => {
    if (destroyed || failed) return;
    try {
      const t = performance.now();
      if (!live() && t - last < IDLE_FRAME_MS) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (!hostPaused) {
        quiet = sim.attracting;
        scene.setQuiet(quiet);
        sim.update(dt);
        updateHud();
        scene.update(sim, dt, sim.vclock);
        const col = String(rabbitCol(sim.run));
        if (root.dataset.col !== col) root.dataset.col = col;
      }
      if (!readySent) {
        readySent = true;
        host.onReady();
      }
      raf = requestAnimationFrame(frame);
    } catch (err) {
      console.error('Flat frame failed:', err);
      fail('error');
    }
  };
  layout();
  raf = requestAnimationFrame(frame);

  const setHostPaused = (p: boolean): void => {
    hostPaused = p;
    sim.setPaused(p);
    root.classList.toggle('fv-paused', p);
    if (!p) last = performance.now();
  };

  // ------------------------------------------------------------------ the view

  return {
    kind: '2d',
    startRun: (opp?: RunOpponent) => {
      if (destroyed || failed || live()) return;
      rival = opp ?? { ghost: today.ghost, ghostName: today.ghostName };
      sim.setDay(setupFor());
      showDay();
      reported = false;
      unlockAudio();
      suspendAudio(false);
      attract = false;
      attractReserve = 0;
      quiet = false;
      scene.setQuiet(false);
      sim.start();
      setHostPaused(false);
      hud.show(true);
      layout();
      root.focus({ preventScroll: true });
    },
    pauseRun: () => {
      if (!live() || sim.s.over) return false;
      setHostPaused(true);
      release();
      return true;
    },
    resumeRun: () => {
      if (destroyed || failed) return;
      setHostPaused(false);
      root.focus({ preventScroll: true });
    },
    relayout: () => layout(),
    setAttract: (onOff: boolean, reserveBottom: number) => {
      if (destroyed || failed || live()) return;
      const r = onOff ? Math.round(reserveBottom) : 0;
      if (onOff === attract && r === attractReserve) return;
      attract = onOff;
      attractReserve = r;
      sim.setAttract(onOff);
      hud.show(false);
      layout();
    },
    restart: (next: Today) => {
      if (destroyed || failed) return;
      today = next;
      rival = { ghost: today.ghost, ghostName: today.ghostName };
      reported = true;
      scene.setTwist(today.twistId);
      sim.setDay(setupFor());
      showDay();
      hud.show(false);
      layout();
      readySent = false;
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      reported = true;
      cancelAnimationFrame(raf);
      const steps: (() => void)[] = [() => sim.clearAttract(), () => ac.abort(), () => ro?.disconnect(), () => scene.clearCallouts(), () => root.remove()];
      for (const s of steps) {
        try {
          s();
        } catch (err) {
          console.warn('Flat view teardown:', err);
        }
      }
    },
  };
};
