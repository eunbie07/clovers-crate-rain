import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARP_BARS,
  ARRANGEMENT,
  BASS,
  BASS_BARS,
  COUNTER,
  COUNTER_BARS,
  HAT_VEL,
  LEAD,
  LEAD_BARS,
  LOOP_BARS,
  LOOP_STEPS,
  MENU_BPM,
  MENU_STEP,
  MusicEngine,
  PART_NAMES,
  PHASE_B_AT,
  PHASE_C_AT,
  PULSE,
  PULSE_BARS,
  RESYNC_S,
  RESULT_CHORD,
  RESULT_HOLD,
  RUN_BPM,
  RUN_SECONDS,
  RUN_STEP,
  RUSH_RATE,
  RUSH_STEP,
  SCALE_PCS,
  STEPS_PER_BAR,
  TICK_BAR,
  TICK_KIND,
  type BufferLike,
  type MusicCtx,
  type MusicDeps,
  type Note,
  type ParamLike,
  type Part,
} from './music.ts';

// --- A small fake AudioContext that records what the engine does ---------------------------------

class FakeParam implements ParamLike {
  value = 0;
  events: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(['lin', v, t]);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.events.push(['exp', v, t]);
  }
  setTargetAtTime(v: number, t: number) {
    this.events.push(['target', v, t]);
  }
  setValueCurveAtTime(_c: Float32Array<ArrayBuffer>, t: number) {
    this.events.push(['curve', 0, t]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', 0, t]);
  }
  /** Last target value set at or before time `t`. */
  targetAt(t: number): number | undefined {
    let v: number | undefined;
    for (const [k, val, at] of this.events) if (k === 'target' && at <= t) v = val;
    return v;
  }
}

class FakeNode {
  connected = 0;
  disconnected = false;
  started = false;
  stopped = false;
  startAt = -1;
  stopAt = -1;
  connect() {
    this.connected++;
    return undefined;
  }
  disconnect() {
    this.disconnected = true;
  }
  start(when = 0) {
    this.started = true;
    this.startAt = when;
  }
  stop(when = 0) {
    this.stopped = true;
    this.stopAt = when;
  }
}
class FakeOsc extends FakeNode {
  type: OscillatorType = 'sine';
  frequency = new FakeParam();
  detune = new FakeParam();
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}
class FakeDelay extends FakeNode {
  delayTime = new FakeParam();
}
class FakeBuffer implements BufferLike {
  data: Float32Array;
  constructor(n: number) {
    this.data = new Float32Array(n);
  }
  getChannelData() {
    return this.data;
  }
}
class FakeBufSrc extends FakeNode {
  buffer: BufferLike | null = null;
  loop = false;
}

class FakeCtx implements MusicCtx {
  currentTime = 0;
  state: AudioContextState = 'running';
  sampleRate = 8000;
  destination = new FakeNode();
  sources: FakeNode[] = [];
  gains: FakeGain[] = [];
  oscs: FakeOsc[] = [];
  bufs: FakeBufSrc[] = [];
  createOscillator() {
    const o = new FakeOsc();
    this.sources.push(o);
    this.oscs.push(o);
    return o;
  }
  createGain() {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    return new FakeFilter();
  }
  createDelay() {
    return new FakeDelay();
  }
  createBuffer(_ch: number, len: number) {
    return new FakeBuffer(len);
  }
  createBufferSource() {
    const s = new FakeBufSrc();
    this.sources.push(s);
    this.bufs.push(s);
    return s;
  }
}

const setup = (over: Partial<MusicDeps> = {}) => {
  const ctx = new FakeCtx();
  const flags = { muted: false, hidden: false, enabled: true };
  const engine = new MusicEngine({
    context: () => ctx,
    unlock: () => {},
    muted: () => flags.muted,
    hidden: () => flags.hidden,
    enabled: () => flags.enabled,
    ...over,
  });
  /** Advance fake time in 25 ms ticks, as the page timer would; `each` runs after every tick. */
  const run = (seconds: number, each?: () => void) => {
    const end = ctx.currentTime + seconds;
    while (ctx.currentTime < end) {
      ctx.currentTime += 0.025;
      engine.tick();
      each?.();
    }
  };
  return { ctx, engine, flags, run };
};

// Part gains follow the bus, send and feedback gains, in PART_NAMES order.
const partGain = (ctx: FakeCtx, p: Part): FakeParam => {
  const g = ctx.gains[3 + PART_NAMES.indexOf(p)];
  assert.ok(g);
  return g.gain;
};
const bpm = (step: number) => 60 / (step * 4);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// --- Pattern tables ------------------------------------------------------------------------------

const inScale = (m: number) => SCALE_PCS.includes(((m % 12) + 12) % 12);

void test('every pitched note is in G major', () => {
  for (const bars of [LEAD_BARS, BASS_BARS, PULSE_BARS, ARP_BARS, COUNTER_BARS]) for (const bar of bars) for (const [, m] of bar) assert.ok(inScale(m), `note ${m}`);
  for (const bar of LEAD_BARS) for (const [, m] of bar) assert.ok(inScale(m + 12), `octave ${m + 12}`);
  for (const m of RESULT_CHORD) assert.ok(inScale(m), `chord ${m}`);
});

void test('bars are sorted, non-overlapping and fit 16 steps; every part loops over the same length', () => {
  const check = (bars: readonly (readonly Note[])[]) => {
    assert.equal(bars.length, LOOP_BARS);
    for (const bar of bars) {
      let end = 0;
      for (const [s, , l] of bar) {
        assert.ok(s >= end, 'overlap or unsorted');
        assert.ok(l >= 1);
        end = s + l;
      }
      assert.ok(end <= STEPS_PER_BAR, 'bar overflows');
    }
    return bars.length * STEPS_PER_BAR;
  };
  const lens = [LEAD_BARS, BASS_BARS, PULSE_BARS, ARP_BARS, COUNTER_BARS].map(check);
  assert.deepEqual(lens, Array<number>(5).fill(LOOP_STEPS));
  for (const t of [LEAD, BASS, PULSE, COUNTER]) {
    assert.equal(t.midi.length, LOOP_STEPS);
    assert.equal(t.len.length, LOOP_STEPS);
  }
  // The run bass pulses on every eighth.
  for (const bar of PULSE_BARS) assert.deepEqual(bar.map(([s]) => s), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.equal(TICK_KIND.length, STEPS_PER_BAR);
  assert.equal(TICK_BAR.length, STEPS_PER_BAR, 'shaker on every sixteenth');
  for (const [s, k, v] of TICK_BAR) assert.ok(s < STEPS_PER_BAR && (k === 1 || k === 2) && v > 0 && v <= 1);
  assert.equal(HAT_VEL.length, STEPS_PER_BAR);
  const last = LEAD_BARS[LOOP_BARS - 1]?.at(-1);
  assert.ok(last);
  assert.equal(last[0] + last[2], STEPS_PER_BAR);
});

void test('tempos and arrangements: run drives faster than the menu and each phase only adds layers', () => {
  assert.ok(MENU_BPM >= 104 && MENU_BPM <= 108);
  assert.ok(RUN_BPM >= 120 && RUN_BPM <= 124);
  assert.ok(RUN_STEP < MENU_STEP);
  assert.ok(RUSH_RATE >= 1.06 && RUSH_RATE <= 1.08);
  assert.ok(near(bpm(RUSH_STEP), RUN_BPM * RUSH_RATE));
  assert.equal(ARRANGEMENT.menu.tick + ARRANGEMENT.menu.kick + ARRANGEMENT.menu.counter, 0);
  assert.ok(ARRANGEMENT.runA.kick > 0 && ARRANGEMENT.runA.tick > 0 && ARRANGEMENT.runA.arp === 0);
  assert.ok(ARRANGEMENT.runB.arp > 0 && ARRANGEMENT.runB.lead2 === 0);
  const layers: Part[] = ['counter', 'lead2', 'hat', 'riser'];
  for (const p of layers) assert.ok(ARRANGEMENT.runC[p] > 0, p);
  for (const p of PART_NAMES) {
    assert.ok(ARRANGEMENT.runB[p] >= ARRANGEMENT.runA[p], p);
    assert.ok(ARRANGEMENT.runC[p] >= ARRANGEMENT.runB[p], p);
  }
});

// --- Engine --------------------------------------------------------------------------------------

void test('nothing plays before a user gesture', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('run');
  run(1);
  assert.equal(ctx.sources.length, 0);
  engine.gesture();
  run(1);
  assert.ok(ctx.sources.length > 0);
  assert.equal(engine.mix, 'runA');
});

void test('menu waits for the bar, a run starts on the next beat at run tempo, the result rings at once', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('menu');
  engine.gesture();
  run(0.2);
  assert.equal(engine.mix, 'menu');
  assert.ok(near(engine.stepDur, MENU_STEP));
  assert.equal(partGain(ctx, 'kick').targetAt(99), 0);
  assert.equal(partGain(ctx, 'lead').targetAt(99), ARRANGEMENT.menu.lead);
  run(MENU_STEP * 5);
  engine.setScene('run');
  run(MENU_STEP * 4 + 0.13);
  assert.equal(engine.mix, 'runA', 'within a beat');
  assert.ok(near(engine.stepDur, RUN_STEP));
  assert.equal(partGain(ctx, 'kick').targetAt(99), ARRANGEMENT.runA.kick);

  run(MENU_STEP * 5);
  engine.setScene('result');
  const before = ctx.oscs.filter((o) => o.type === 'sine').length;
  run(RUN_STEP + 0.13);
  assert.equal(engine.mix, 'result', 'next step');
  assert.ok(ctx.oscs.filter((o) => o.type === 'sine').length - before >= RESULT_CHORD.length, 'chord scheduled');
  assert.equal(partGain(ctx, 'lead').targetAt(99), 0);
  run(RESULT_HOLD + MENU_STEP * STEPS_PER_BAR + 0.2);
  assert.equal(engine.mix, 'menu', 'returns to the menu texture after the hold');
  assert.equal(engine.applied, 'result');
});

/** Run a whole 45 s run from setScene('run'); returns the audio time the run clock started. */
const startRun = (s: ReturnType<typeof setup>) => {
  s.engine.setScene('run');
  const t0 = s.ctx.currentTime;
  s.engine.gesture();
  return t0;
};

void test('phases A/B/C land on the first bar line after 15 s and 30 s of run clock; tempo eases up once', () => {
  const s = setup();
  const t0 = startRun(s);
  const steps: number[] = [];
  s.run(RUN_SECONDS + 2, () => steps.push(s.engine.stepDur));
  const [a, b, c] = s.engine.phaseTimes;
  assert.ok(a !== undefined && b !== undefined && c !== undefined);
  const bar = RUN_STEP * STEPS_PER_BAR;
  assert.ok(a - t0 < 0.2, 'run music starts at once');
  const checks: [number, number][] = [
    [b, PHASE_B_AT],
    [c, PHASE_C_AT],
  ];
  for (const [p, at] of checks) {
    assert.ok(p - t0 >= at && p - t0 < at + bar + 1e-6, `phase at ${p - t0}`);
    const bars = (p - a) / bar;
    assert.ok(near(bars, Math.round(bars), 1e-6), `on a bar line (${bars} bars)`);
  }
  assert.equal(s.engine.phase, 2);
  assert.equal(s.engine.mix, 'runC');
  assert.ok(near(s.engine.stepDur, RUSH_STEP), 'phase C tempo');
  assert.ok(Math.min(...steps) >= RUSH_STEP - 1e-9, 'no tempo beyond phase C');
  assert.ok(near(partGain(s.ctx, 'lead2').targetAt(99) ?? 0, ARRANGEMENT.runC.lead2));
});

void test('the riser ends exactly at 45 s of run clock', () => {
  const s = setup();
  const t0 = startRun(s);
  s.run(RUN_SECONDS + 1);
  const risers = s.ctx.bufs.filter((b) => b.loop);
  assert.equal(risers.length, 1);
  const r = risers[0];
  assert.ok(r);
  assert.ok(near(r.startAt, t0 + 40, 1e-6), `starts at ${r.startAt - t0}`);
  assert.ok(near(r.stopAt, t0 + RUN_SECONDS + 0.02, 1e-6), `stops at ${r.stopAt - t0}`);
  const ends = s.ctx.gains.some((g) => g.gain.events.some(([k, v, at]) => k === 'lin' && v === 0 && near(at, t0 + RUN_SECONDS)));
  assert.ok(ends, 'envelope reaches 0 at 45 s');
});

void test('a pause keeps the build; resuming continues it and the riser still ends at 45 s of run clock', () => {
  const s = setup();
  const t0 = startRun(s);
  s.run(20);
  assert.equal(s.engine.phase, 1);
  s.engine.setScene('off');
  s.run(10);
  assert.equal(s.engine.phase, 1, 'kept while paused');
  s.engine.setScene('run');
  s.run(1);
  assert.equal(s.engine.phase, 1, 'not restarted at phase A');
  assert.equal(s.engine.mix, 'runB');
  s.run(25);
  const c = s.engine.phaseTimes[2] ?? NaN;
  assert.ok(c - t0 - 10 >= PHASE_C_AT && c - t0 - 10 < PHASE_C_AT + 2.1, `phase C at run clock ${c - t0 - 10}`);
  const r = s.ctx.bufs.find((b) => b.loop);
  assert.ok(r);
  assert.ok(near(r.stopAt, t0 + 10 + RUN_SECONDS + 0.02, 0.03), `riser stop ${r.stopAt - t0}`);
});

void test('a pause during the riser cuts it; the resume plays the rest, ending at 45 s of run clock', () => {
  const s = setup();
  const t0 = startRun(s);
  s.run(42);
  s.engine.setScene('off');
  s.run(3);
  s.engine.setScene('run');
  s.run(4);
  const rs = s.ctx.bufs.filter((b) => b.loop);
  assert.equal(rs.length, 2);
  assert.ok((rs[0]?.stopAt ?? 99) < t0 + 42.3, 'first riser cut at the pause');
  assert.ok(near(rs[1]?.stopAt ?? 0, t0 + 3 + RUN_SECONDS + 0.02, 0.03));
});

void test('a new run (menu or result in between, or stop) resets the build', () => {
  const ends: ('menu' | 'result' | 'stop')[] = ['menu', 'result', 'stop'];
  for (const between of ends) {
    const s = setup();
    startRun(s);
    s.run(35);
    assert.equal(s.engine.phase, 2);
    if (between === 'stop') s.engine.stop();
    else s.engine.setScene(between);
    s.run(1);
    s.engine.setScene('run');
    s.run(3);
    assert.equal(s.engine.phase, 0, between);
    assert.equal(s.engine.mix, 'runA', between);
    assert.ok(near(s.engine.stepDur, RUN_STEP), between);
    assert.ok(s.engine.elapsed(s.ctx.currentTime) < 3.1, between);
  }
});

void test('sundown forces phase C on the next beat without doubling the tempo raise', () => {
  const s = setup();
  startRun(s);
  s.run(5);
  assert.equal(s.engine.phase, 0);
  s.engine.setScene('sundown');
  s.run(RUN_STEP * 4 + 0.13);
  assert.equal(s.engine.phase, 2);
  assert.equal(s.engine.mix, 'runC');
  const steps: number[] = [];
  s.run(40, () => steps.push(s.engine.stepDur));
  assert.ok(Math.min(...steps) >= RUSH_STEP - 1e-9, 'never faster than phase C');
  assert.ok(near(s.engine.stepDur, RUSH_STEP));
  assert.equal(s.ctx.bufs.filter((b) => b.loop).length, 1, 'one riser');
});

void test('sundown after phase C changes nothing', () => {
  const s = setup();
  startRun(s);
  s.run(36);
  const c = s.engine.phaseTimes[2];
  s.engine.setScene('sundown');
  s.run(2);
  assert.equal(s.engine.phaseTimes[2], c);
  assert.ok(near(s.engine.stepDur, RUSH_STEP));
});

void test('intensity pushes the build one phase early, on a bar line', () => {
  const s = setup();
  startRun(s);
  s.run(3);
  s.engine.setIntensity(0.9);
  s.run(RUN_STEP * STEPS_PER_BAR + 0.15);
  assert.equal(s.engine.phase, 1);
  s.run(12);
  assert.equal(s.engine.phase, 2, 'phase C from 15 s');
});

void test('the result cuts the riser and rings the chord', () => {
  const s = setup();
  const t0 = startRun(s);
  s.run(43);
  s.engine.setScene('result');
  s.run(0.3);
  const r = s.ctx.bufs.find((b) => b.loop);
  assert.ok(r);
  assert.ok(r.stopAt < t0 + 43.5, 'riser cut');
  assert.equal(s.engine.mix, 'result');
  assert.equal(partGain(s.ctx, 'riser').targetAt(99), 0);
});

void test('off fades out and stops scheduling; the previous scene resumes', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('run');
  engine.gesture();
  run(1);
  engine.setScene('off');
  run(0.05);
  assert.equal(ctx.gains[0]?.gain.targetAt(99), 0, 'bus fades to 0');
  const n = ctx.sources.length;
  run(2);
  assert.equal(ctx.sources.length, n);
  assert.equal(engine.voices(), 0, 'finished voices swept');
  assert.ok(engine.idle());
  engine.setScene('run');
  run(0.5);
  assert.ok(ctx.sources.length > n);
});

void test('no scheduling while hidden, muted or music-disabled', () => {
  const FLAGS: ('hidden' | 'muted' | 'enabled')[] = ['hidden', 'muted', 'enabled'];
  for (const flag of FLAGS) {
    const { ctx, engine, flags, run } = setup();
    engine.setScene('run');
    engine.gesture();
    if (flag === 'enabled') flags.enabled = false;
    else flags[flag] = true;
    run(2);
    assert.equal(ctx.sources.length, 0, flag);
    if (flag === 'enabled') flags.enabled = true;
    else flags[flag] = false;
    run(0.5);
    assert.ok(ctx.sources.length > 0, `${flag}: resumes`);
  }
});

void test('dormant (the page timer may stop) once muted, music off, hidden or suspended, after the voices are swept', () => {
  const FLAGS: ('hidden' | 'muted' | 'enabled' | 'suspended')[] = ['hidden', 'muted', 'enabled', 'suspended'];
  for (const flag of FLAGS) {
    const { ctx, engine, flags, run } = setup();
    engine.setScene('run');
    assert.equal(engine.dormant(), true, `${flag}: before the gesture`);
    engine.gesture();
    run(1);
    assert.equal(engine.dormant(), false, `${flag}: playing`);
    if (flag === 'enabled') flags.enabled = false;
    else if (flag === 'suspended') ctx.state = 'suspended';
    else flags[flag] = true;
    if (flag !== 'suspended') {
      engine.tick();
      assert.ok(engine.voices() > 0, `${flag}: voices still ringing`);
      assert.equal(engine.dormant(), false, `${flag}: not before the sweep`);
    }
    run(2);
    assert.equal(engine.dormant(), true, flag);
    if (flag === 'enabled') flags.enabled = true;
    else if (flag === 'suspended') ctx.state = 'running';
    else flags[flag] = false;
    const before = ctx.sources.length;
    run(0.5);
    assert.ok(ctx.sources.length > before, `${flag}: plays again once re-armed`);
    assert.equal(engine.dormant(), false);
  }
});

void test('a suspended or missing context schedules nothing and never throws', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('run');
  engine.gesture();
  ctx.state = 'suspended';
  run(1);
  assert.equal(ctx.sources.length, 0);
  const none = new MusicEngine({ context: () => null, unlock: () => {}, muted: () => false, hidden: () => false, enabled: () => true });
  none.setScene('run');
  none.gesture();
  none.tick();
  assert.equal(none.voices(), 0);
});

void test('a closed and recreated context gets a fresh graph', () => {
  let ctx = new FakeCtx();
  const engine = new MusicEngine({ context: () => ctx, unlock: () => {}, muted: () => false, hidden: () => false, enabled: () => true });
  engine.setScene('run');
  engine.gesture();
  for (let i = 0; i < 20; i++) {
    ctx.currentTime += 0.025;
    engine.tick();
  }
  const old = ctx;
  old.state = 'closed';
  engine.tick();
  assert.ok(old.sources.every((s) => s.disconnected));
  ctx = new FakeCtx();
  for (let i = 0; i < 20; i++) {
    ctx.currentTime += 0.025;
    engine.tick();
  }
  assert.ok(ctx.sources.length > 0);
});

void test('the voice cap holds in phase C with the riser, and finished notes are disconnected', () => {
  const s = setup();
  const { ctx, engine, run } = s;
  startRun(s);
  let peak = 0;
  run(RUN_SECONDS + 1, () => (peak = Math.max(peak, engine.voices())));
  assert.ok(peak <= 20, `peak voices ${peak}`);
  assert.equal(engine.stolen, 0, 'no voice cut early');
  const ended = ctx.sources.filter((s) => s.stopped || s.disconnected);
  assert.ok(ended.length >= ctx.sources.length - peak);
});

void test('stopMusic leaves nothing scheduled or connected', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('run');
  engine.gesture();
  run(41.5);
  engine.stop();
  assert.equal(engine.voices(), 0);
  assert.ok(ctx.sources.every((s) => s.disconnected));
  assert.ok(ctx.gains.every((g) => g.disconnected));
  const n = ctx.sources.length;
  run(1);
  assert.equal(ctx.sources.length, n);
  assert.equal(engine.scene, 'off');
  assert.equal(engine.phase, 0);
});

// --- Game clock re-sync ------------------------------------------------------------------------

/**
 * A game clock beside the audio one: it advances 25 ms per tick except while `frozen` (a slow
 * frame or hitch), and is sent to syncRun() once a second, as the garden view does.
 */
const gameClock = (s: ReturnType<typeof setup>) => {
  const g = { t: 0, frozen: 0, live: true, ticks: 0 };
  const each = () => {
    if (!g.live) return;
    if (g.frozen > 0) g.frozen -= 0.025;
    else g.t += 0.025;
    if (++g.ticks % 40 === 0) s.engine.syncRun(g.t);
  };
  return { g, each };
};

void test('re-sync: no drift changes nothing (same phases, same riser)', () => {
  const plain = setup();
  const p0 = startRun(plain);
  plain.run(RUN_SECONDS + 1);
  const s = setup();
  const t0 = startRun(s);
  const { each } = gameClock(s);
  s.run(RUN_SECONDS + 1, each);
  assert.equal(s.engine.resyncs, 0);
  for (let i = 0; i < 3; i++) assert.ok(near((s.engine.phaseTimes[i] ?? NaN) - t0, (plain.engine.phaseTimes[i] ?? NaN) - p0));
  const r = s.ctx.bufs.filter((b) => b.loop);
  assert.equal(r.length, 1);
  assert.ok(near((r[0]?.startAt ?? 0) - t0, 40, 1e-6));
});

void test('re-sync: 2 s of game-clock lag moves phases B, C and the riser 2 s later; the riser is scheduled once', () => {
  const s = setup();
  const t0 = startRun(s);
  const { g, each } = gameClock(s);
  s.run(5, each);
  g.frozen = 2;
  s.run(RUN_SECONDS - 5 + 3, () => {
    each();
    // More lag while the riser sounds: it is not scheduled again.
    if (near(s.ctx.currentTime - t0, 44, 0.0125)) g.frozen = 0.5;
  });
  assert.ok(s.engine.resyncs >= 2);
  const bar = RUN_STEP * STEPS_PER_BAR;
  const b = (s.engine.phaseTimes[1] ?? NaN) - t0;
  const c = (s.engine.phaseTimes[2] ?? NaN) - t0;
  assert.ok(b >= PHASE_B_AT + 2 - RESYNC_S && b < PHASE_B_AT + 2 + bar + 1, `phase B at ${b}`);
  assert.ok(c >= PHASE_C_AT + 2 - RESYNC_S && c < PHASE_C_AT + 2 + bar + 1, `phase C at ${c}`);
  const r = s.ctx.bufs.filter((x) => x.loop);
  assert.equal(r.length, 1, 'one riser');
  const start = (r[0]?.startAt ?? 0) - t0;
  assert.ok(start >= 42 - RESYNC_S - 0.05 && start <= 42 + 1.05, `riser at ${start}`);
});

void test('re-sync: a pause (game and music both stopped) needs no correction', () => {
  const s = setup();
  const t0 = startRun(s);
  const { g, each } = gameClock(s);
  s.run(10, each);
  s.engine.setScene('off');
  g.live = false;
  s.run(5);
  s.engine.setScene('run');
  g.live = true;
  s.run(30, each);
  assert.equal(s.engine.resyncs, 0);
  const c = (s.engine.phaseTimes[2] ?? NaN) - t0 - 5;
  assert.ok(c >= PHASE_C_AT && c < PHASE_C_AT + 2.1, `phase C at run clock ${c}`);
});

void test('re-sync: a restart begins from the new run clock (the old lag does not carry over)', () => {
  const s = setup();
  startRun(s);
  const first = gameClock(s);
  s.run(3, first.each);
  first.g.frozen = 2;
  s.run(10, first.each);
  assert.ok(s.engine.resyncs >= 1);
  s.engine.setScene('result');
  s.run(1);
  const before = s.engine.resyncs;
  s.engine.setScene('run');
  const t1 = s.ctx.currentTime;
  const second = gameClock(s);
  s.run(20, second.each);
  assert.equal(s.engine.resyncs, before);
  const b = (s.engine.phaseTimes[1] ?? NaN) - t1;
  assert.ok(b >= PHASE_B_AT && b < PHASE_B_AT + 2.1, `phase B at ${b}`);
});
