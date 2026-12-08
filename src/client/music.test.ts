import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARRANGEMENT,
  BASS,
  BASS_BARS,
  COUNTER,
  COUNTER_BARS,
  LEAD,
  LEAD_BARS,
  LOOP_BARS,
  LOOP_STEPS,
  MusicEngine,
  RESULT_CHORD,
  RESULT_HOLD,
  SCALE_PCS,
  STEPS_PER_BAR,
  TICK_BAR,
  TICK_KIND,
  stepSeconds,
  type BufferLike,
  type MusicCtx,
  type MusicDeps,
  type Note,
  type ParamLike,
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
  connect() {
    this.connected++;
    return undefined;
  }
  disconnect() {
    this.disconnected = true;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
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
}

class FakeCtx implements MusicCtx {
  currentTime = 0;
  state: AudioContextState = 'running';
  sampleRate = 8000;
  destination = new FakeNode();
  sources: FakeNode[] = [];
  gains: FakeGain[] = [];
  oscs: FakeOsc[] = [];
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
  /** Advance fake time in 25 ms ticks, as the page timer would. */
  const run = (seconds: number) => {
    const end = ctx.currentTime + seconds;
    while (ctx.currentTime < end) {
      ctx.currentTime += 0.025;
      engine.tick();
    }
  };
  return { ctx, engine, flags, run };
};

// Part gains are the 2nd..6th gains built (bus first, then send, feedback, then lead..chord).
const partGain = (ctx: FakeCtx, i: number): FakeParam => {
  const g = ctx.gains[3 + i];
  assert.ok(g);
  return g.gain;
};
const PART_INDEX = { lead: 0, bass: 1, counter: 2, tick: 3, chord: 4 };

// --- Pattern tables ------------------------------------------------------------------------------

const inScale = (m: number) => SCALE_PCS.includes(((m % 12) + 12) % 12);

void test('every pitched note is in G major', () => {
  for (const bars of [LEAD_BARS, BASS_BARS, COUNTER_BARS]) for (const bar of bars) for (const [, m] of bar) assert.ok(inScale(m), `note ${m}`);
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
  const lens = [check(LEAD_BARS), check(BASS_BARS), check(COUNTER_BARS)];
  assert.deepEqual(lens, [LOOP_STEPS, LOOP_STEPS, LOOP_STEPS]);
  for (const t of [LEAD, BASS, COUNTER]) {
    assert.equal(t.midi.length, LOOP_STEPS);
    assert.equal(t.len.length, LOOP_STEPS);
  }
  assert.equal(TICK_KIND.length, LOOP_STEPS);
  for (const [s, k, v] of TICK_BAR) assert.ok(s < STEPS_PER_BAR && (k === 1 || k === 2) && v > 0 && v <= 1);
  // The last lead note of the loop ends exactly on the loop boundary.
  const last = LEAD_BARS[LOOP_BARS - 1]?.at(-1);
  assert.ok(last);
  assert.equal(last[0] + last[2], STEPS_PER_BAR);
});

void test('arrangements: menu is sparse and quieter, run adds the tick, sundown adds the counter-line', () => {
  assert.equal(ARRANGEMENT.menu.tick, 0);
  assert.equal(ARRANGEMENT.menu.counter, 0);
  assert.ok(ARRANGEMENT.menu.lead < ARRANGEMENT.run.lead);
  assert.ok(ARRANGEMENT.run.tick > 0);
  assert.equal(ARRANGEMENT.run.counter, 0);
  assert.ok(ARRANGEMENT.sundown.counter > 0);
  assert.ok(stepSeconds(true) < stepSeconds(false));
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
  assert.equal(engine.texture, 'run');
});

void test('scene changes land on the next bar (sundown: next beat) and request the right arrangement', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('menu');
  engine.gesture();
  run(0.2);
  assert.equal(engine.texture, 'menu');
  assert.equal(partGain(ctx, PART_INDEX.tick).targetAt(99), 0);
  assert.equal(partGain(ctx, PART_INDEX.lead).targetAt(99), ARRANGEMENT.menu.lead);
  run(stepSeconds(false) * 3);
  engine.setScene('run');
  run(0.05);
  assert.equal(engine.texture, 'menu', 'waits for the bar line');
  run(stepSeconds(false) * STEPS_PER_BAR);
  assert.equal(engine.texture, 'run');
  assert.equal(partGain(ctx, PART_INDEX.tick).targetAt(99), ARRANGEMENT.run.tick);

  run(stepSeconds(false) * 5);
  engine.setScene('sundown');
  run(stepSeconds(false) * 4 + 0.13);
  assert.equal(engine.texture, 'sundown', 'within a beat');
  assert.equal(engine.sundown, true);
  assert.equal(partGain(ctx, PART_INDEX.counter).targetAt(99), ARRANGEMENT.sundown.counter);

  engine.setScene('result');
  const before = ctx.oscs.filter((o) => o.type === 'sine').length;
  run(stepSeconds(true) * STEPS_PER_BAR + 0.13);
  assert.equal(engine.texture, 'result');
  assert.equal(engine.sundown, false);
  assert.ok(ctx.oscs.filter((o) => o.type === 'sine').length - before >= RESULT_CHORD.length, 'chord scheduled');
  assert.equal(partGain(ctx, PART_INDEX.lead).targetAt(99), 0);
  run(RESULT_HOLD + stepSeconds(false) * STEPS_PER_BAR + 0.2);
  assert.equal(engine.texture, 'menu', 'returns to the menu texture after the hold');
  assert.equal(engine.applied, 'result');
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

void test('voices stay few and finished notes are disconnected', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('sundown');
  engine.gesture();
  let peak = 0;
  for (let i = 0; i < 400; i++) {
    run(0.025);
    peak = Math.max(peak, engine.voices());
  }
  assert.ok(peak <= 12, `peak voices ${peak}`);
  const ended = ctx.sources.filter((s) => s.stopped || s.disconnected);
  assert.ok(ended.length >= ctx.sources.length - peak);
});

void test('stopMusic leaves nothing scheduled or connected', () => {
  const { ctx, engine, run } = setup();
  engine.setScene('run');
  engine.gesture();
  run(1.5);
  engine.stop();
  assert.equal(engine.voices(), 0);
  assert.ok(ctx.sources.every((s) => s.disconnected));
  assert.ok(ctx.gains.every((g) => g.disconnected));
  const n = ctx.sources.length;
  run(1);
  assert.equal(ctx.sources.length, n);
  assert.equal(engine.scene, 'off');
});
