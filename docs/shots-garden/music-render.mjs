// Offline render of the garden music. The real MusicEngine from src/client/music.ts runs against a
// recording fake AudioContext (25 ms ticks, as the page timer); the recorded node graph and its
// automation are then rendered sample by sample with plain math (no Web Audio). Writes, next to
// this file:
//   music-run45.wav  a whole 45 s run (phases A, B, C, the riser) then the result chord (to 49.5 s)
//   music-result.wav the last seconds of that run into the result chord and the menu return
//   music-menu.wav   two menu loops
// and prints numeric checks. Nobody has listened to the output: these are signal checks only.
//
//   node --experimental-strip-types --no-warnings=ExperimentalWarning docs/shots-garden/music-render.mjs

import { writeFileSync } from 'node:fs';
import * as M from '../../src/client/music.ts';

const SR = 44100;
/** Run RMS of the previous (flat) run music, measured by the previous version of this script. */
const OLD_RUN_RMS = 0.0202;

let seed = 12345;
Math.random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

// --- Recording fake context -----------------------------------------------------------------------

class Param {
  constructor(v = 0) {
    this.value = v;
    this.events = [];
  }
  setValueAtTime(v, t) {
    this.events.push({ k: 'set', v, t });
  }
  linearRampToValueAtTime(v, t) {
    this.events.push({ k: 'lin', v, t });
  }
  exponentialRampToValueAtTime(v, t) {
    this.events.push({ k: 'exp', v, t });
  }
  setTargetAtTime(v, t, tau) {
    this.events.push({ k: 'target', v, t, tau });
  }
  setValueCurveAtTime(curve, t, dur) {
    this.events.push({ k: 'curve', v: curve[0], t, curve: Float64Array.from(curve), dur });
  }
  cancelScheduledValues(t) {
    this.events = this.events.filter((e) => e.t < t);
  }
}
class Node {
  constructor(kind) {
    this.kind = kind;
    this.outs = [];
    this.startAt = Infinity;
    this.stopAt = Infinity;
    this.offset = 0;
  }
  connect(d) {
    this.outs.push(d);
  }
  disconnect() {}
  start(when = 0, offset = 0) {
    this.startAt = when;
    this.offset = offset;
  }
  stop(when) {
    this.stopAt = when ?? ctxNow;
  }
}
let ctxNow = 0;
class Ctx {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.sampleRate = SR;
    this.destination = new Node('dest');
    this.sources = [];
    this.gains = [];
  }
  createOscillator() {
    const o = Object.assign(new Node('osc'), { type: 'sine', frequency: new Param(440), detune: new Param(0) });
    this.sources.push(o);
    return o;
  }
  createGain() {
    const g = Object.assign(new Node('gain'), { gain: new Param(1) });
    this.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    return Object.assign(new Node('filter'), { type: 'lowpass', frequency: new Param(350), Q: new Param(1) });
  }
  createDelay() {
    return Object.assign(new Node('delay'), { delayTime: new Param(0) });
  }
  createBuffer(_c, len) {
    const data = new Float32Array(len);
    return { data, getChannelData: () => data };
  }
  createBufferSource() {
    const s = Object.assign(new Node('buf'), { buffer: null, loop: false });
    this.sources.push(s);
    return s;
  }
}

/** Drive the engine: `script(t)` is called before each tick with the current time. */
const simulate = (seconds, script) => {
  const ctx = new Ctx();
  const engine = new M.MusicEngine({ context: () => ctx, unlock: () => {}, muted: () => false, hidden: () => false, enabled: () => true });
  engine.gesture();
  for (let t = 0; t <= seconds; t = Math.round((t + 0.025) * 1000) / 1000) {
    ctx.currentTime = ctxNow = t;
    script(t, engine);
    engine.tick();
  }
  return { ctx, engine };
};

// --- Automation and graph rendering -----------------------------------------------------------------

/** Sequential (monotonic time) evaluator for a recorded param, following Web Audio's event rules. */
const sampler = (p) => {
  const ev = p.events.slice().sort((a, b) => a.t - b.t);
  const n = ev.length;
  const V = new Float64Array(n);
  const from = (j, x) => {
    if (j < 0) return p.value;
    const e = ev[j];
    const nx = ev[j + 1];
    if (nx && (nx.k === 'lin' || nx.k === 'exp') && x < nx.t) {
      const v0 = e.k === 'curve' ? e.curve[e.curve.length - 1] : V[j];
      const u = (x - e.t) / (nx.t - e.t);
      if (nx.k === 'lin') return v0 + (nx.v - v0) * u;
      return v0 > 0 && nx.v > 0 ? v0 * Math.pow(nx.v / v0, u) : v0;
    }
    if (e.k === 'target') return e.v + (V[j] - e.v) * Math.exp(-(x - e.t) / e.tau);
    if (e.k === 'curve') {
      const u = (x - e.t) / e.dur;
      if (u >= 1) return e.curve[e.curve.length - 1];
      const f = u * (e.curve.length - 1);
      const i = Math.floor(f);
      return e.curve[i] + (e.curve[i + 1] - e.curve[i]) * (f - i);
    }
    return e.v;
  };
  for (let i = 0; i < n; i++) V[i] = ev[i].k === 'target' ? from(i - 1, ev[i].t) : ev[i].k === 'curve' ? ev[i].curve[0] : ev[i].v;
  let i = -1;
  return (x) => {
    while (i + 1 < n && ev[i + 1].t <= x) i++;
    return from(i, x);
  };
};

/** RBJ biquad (lowpass / bandpass), coefficients refreshed every 32 samples from `freqAt`. */
const biquad = (type, freqAt, q) => {
  let c = null;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, k = 0;
  return (x, t) => {
    if (k++ % 32 === 0) {
      const w = (2 * Math.PI * Math.min(freqAt(t), SR * 0.45)) / SR;
      const a = Math.sin(w) / (2 * q);
      const cw = Math.cos(w);
      const b = type === 'lowpass' ? [(1 - cw) / 2, 1 - cw, (1 - cw) / 2] : [a, 0, -a];
      const a0 = 1 + a;
      c = [b[0] / a0, b[1] / a0, b[2] / a0, (-2 * cw) / a0, (1 - a) / a0];
    }
    const y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
};

const tri = (ph) => {
  const p = ph - Math.floor(ph);
  return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
};

const render = (ctx, seconds) => {
  const N = Math.round(seconds * SR);
  const [bus, send, feedback] = ctx.gains;
  const parts = new Map(M.PART_NAMES.map((name, i) => [ctx.gains[3 + i], new Float64Array(N)]));
  const partName = new Map(M.PART_NAMES.map((name, i) => [ctx.gains[3 + i], name]));
  const voices = {};
  for (const src of ctx.sources) {
    const chain = [];
    let node = src.outs[0];
    while (node && !parts.has(node)) {
      chain.push(node);
      node = node.outs[0];
    }
    if (!node) continue;
    voices[partName.get(node)] = (voices[partName.get(node)] ?? 0) + 1;
    const out = parts.get(node);
    const s0 = Math.max(0, Math.ceil(src.startAt * SR));
    const s1 = Math.min(N, Math.floor(Math.min(src.stopAt, seconds) * SR));
    const stages = chain.map((n) => {
      if (n.kind === 'gain') {
        const g = sampler(n.gain);
        return (x, t) => x * g(t);
      }
      return biquad(n.type, sampler(n.frequency), n.Q.value);
    });
    let gen;
    if (src.kind === 'osc') {
      const f = sampler(src.frequency);
      const dt = sampler(src.detune);
      let ph = 0;
      gen = (t) => {
        const v = src.type === 'sine' ? Math.sin(2 * Math.PI * ph) : tri(ph);
        ph += (f(t) * Math.pow(2, dt(t) / 1200)) / SR;
        return v;
      };
    } else {
      const d = src.buffer.data;
      let idx = Math.round(src.offset * SR);
      gen = () => {
        if (idx >= d.length) {
          if (!src.loop) return 0;
          idx = 0;
        }
        return d[idx++];
      };
    }
    for (let s = s0; s < s1; s++) {
      const t = s / SR;
      let x = gen(t);
      for (const st of stages) x = st(x, t);
      out[s] += x;
    }
  }
  // Parts -> bus (+ delay send), delay with feedback -> bus, bus gain -> low-pass.
  const dry = new Float64Array(N);
  const sendIn = new Float64Array(N);
  for (const [gNode, buf] of parts) {
    const g = sampler(gNode.gain);
    const toSend = gNode.outs.includes(send);
    for (let s = 0; s < N; s++) {
      const v = buf[s] * g(s / SR);
      dry[s] += v;
      if (toSend) sendIn[s] += v * send.gain.value;
    }
  }
  const delayNode = send.outs[0];
  const dTime = sampler(delayNode.delayTime);
  const dIn = new Float64Array(N);
  const dOut = new Float64Array(N);
  for (let s = 0; s < N; s++) {
    const back = s - dTime(s / SR) * SR;
    const i0 = Math.floor(back);
    const fr = back - i0;
    dOut[s] = i0 >= 0 ? dIn[i0] * (1 - fr) + (i0 + 1 < s ? dIn[i0 + 1] : 0) * fr : 0;
    dIn[s] = sendIn[s] + feedback.gain.value * dOut[s];
  }
  const busG = sampler(bus.gain);
  const lpNode = bus.outs[0];
  const lp = biquad('lowpass', sampler(lpNode.frequency), lpNode.Q.value);
  const out = new Float32Array(N);
  for (let s = 0; s < N; s++) out[s] = lp(busG(s / SR) * (dry[s] + dOut[s]), s / SR);
  return { out, voices };
};

const wav = (data) => {
  const buf = Buffer.alloc(44 + data.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + data.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2);
  return buf;
};

// --- Checks ---------------------------------------------------------------------------------------

let ok = true;
const check = (label, pass, detail) => {
  ok &&= pass;
  console.log(`${pass ? 'OK  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
};
const stats = (out, a = 0, b = out.length) => {
  let peak = 0, sum = 0, sq = 0;
  for (let i = a; i < b; i++) {
    peak = Math.max(peak, Math.abs(out[i]));
    sum += out[i];
    sq += out[i] * out[i];
  }
  return { peak, dc: sum / (b - a), rms: Math.sqrt(sq / (b - a)) };
};
/** Jump across sample b vs the largest sample-to-sample step within +-256 samples around it. */
const seam = (out, b) => {
  const jump = Math.abs(out[b] - out[b - 1]);
  let nearby = 0;
  for (let i = b - 256; i < b + 256; i++) if (i !== b) nearby = Math.max(nearby, Math.abs(out[i] - out[i - 1]));
  return { jump, nearby, pass: jump <= nearby };
};
const db = (a, b) => 20 * Math.log10(a / b);
const save = (name, data) => writeFileSync(new URL(name, import.meta.url), wav(data));

// 45 s run: 'run' at t = 0.5 s; the host sends 'result' when the clock reaches 45 s.
const T0 = 0.5;
const END = T0 + M.RUN_SECONDS + 4.5;
const runSim = simulate(END, (t, e) => {
  if (t === T0) e.setScene('run');
  if (t === T0 + M.RUN_SECONDS) e.setScene('result');
});
const { out: run, voices } = render(runSim.ctx, END);
save('music-run45.wav', run);
const [pa, pb, pc] = runSim.engine.phaseTimes;
const S = (t) => Math.round(t * SR);
const total = stats(run, S(T0), S(T0 + M.RUN_SECONDS));
console.log(`run45   ${(run.length / SR).toFixed(2)}s, voices by part ${JSON.stringify(voices)}`);
console.log(`phases  A at ${(pa - T0).toFixed(3)}s, B at ${(pb - T0).toFixed(3)}s, C at ${(pc - T0).toFixed(3)}s of run clock`);
check('no clipping (whole file)', stats(run).peak < 0.5, `peak ${stats(run).peak.toFixed(4)} (${(20 * Math.log10(stats(run).peak)).toFixed(1)} dBFS)`);
check('no DC', Math.abs(stats(run).dc) < 1e-3, stats(run).dc.toExponential(2));
const phases = [
  ['A', pa, pb],
  ['B', pb, pc],
  ['C', pc, T0 + M.RUN_SECONDS],
];
const rms = phases.map(([name, a, b]) => {
  const st = stats(run, S(a), S(b));
  console.log(`phase ${name} ${(a - T0).toFixed(2)}-${(b - T0).toFixed(2)}s rms ${st.rms.toFixed(5)} (${db(st.rms, OLD_RUN_RMS).toFixed(2)} dB vs old run) peak ${st.peak.toFixed(4)}`);
  return st.rms;
});
check('rms rises A < B < C', rms[0] < rms[1] && rms[1] < rms[2]);
check('whole-run rms within +3 dB of the old run', db(total.rms, OLD_RUN_RMS) <= 3, `${total.rms.toFixed(5)} (${db(total.rms, OLD_RUN_RMS).toFixed(2)} dB)`);
check('loudest phase within +3.5 dB of the old run', db(Math.max(...rms), OLD_RUN_RMS) <= 3.5, `${db(Math.max(...rms), OLD_RUN_RMS).toFixed(2)} dB`);
for (const [label, t] of [
  ['phase B boundary', pb],
  ['phase C boundary', pc],
  ['riser end / 45 s', T0 + M.RUN_SECONDS],
]) {
  const r = seam(run, S(t));
  check(`no discontinuity at ${label}`, r.pass, `jump ${r.jump.toExponential(2)} <= nearby ${r.nearby.toExponential(2)}`);
}
// Tempo per phase from the kick onsets (beats 1 and 3: two beats apart).
const kickGain = runSim.ctx.gains[3 + M.PART_NAMES.indexOf('kick')];
const kicks = runSim.ctx.sources
  .filter((s) => s.kind === 'osc' && s.outs[0]?.outs[0] === kickGain)
  .map((s) => s.startAt)
  .sort((a, b) => a - b);
const tempo = (a, b) => {
  const k = kicks.filter((t) => t >= a && t < b);
  return (120 * (k.length - 1)) / (k[k.length - 1] - k[0]);
};
const bpmA = tempo(pa, pb);
const bpmB = tempo(pb, pc);
const bpmC = tempo(pc + M.RAMP_BARS * 16 * M.RUSH_STEP + 0.3, T0 + M.RUN_SECONDS);
console.log(`tempo   A ${bpmA.toFixed(2)} BPM, B ${bpmB.toFixed(2)} BPM, C (after the ramp) ${bpmC.toFixed(2)} BPM (+${((bpmC / bpmB - 1) * 100).toFixed(1)}%)`);
check('tempo A = B = run, C = run x rush', Math.abs(bpmA - M.RUN_BPM) < 0.05 && Math.abs(bpmB - M.RUN_BPM) < 0.05 && Math.abs(bpmC - M.RUN_BPM * M.RUSH_RATE) < 0.05);
const riser = runSim.ctx.sources.find((s) => s.kind === 'buf' && s.loop);
check('riser 40 s -> 45 s of run clock', Math.abs(riser.startAt - T0 - 40) < 1e-6 && Math.abs(riser.stopAt - 0.02 - T0 - M.RUN_SECONDS) < 1e-6, `${(riser.startAt - T0).toFixed(3)} -> ${(riser.stopAt - 0.02 - T0).toFixed(3)} s`);
const tail = stats(run, S(T0 + M.RUN_SECONDS + 0.4), S(T0 + M.RUN_SECONDS + 2));
check('result chord rings after 45 s', tail.rms > 0.003, `rms ${tail.rms.toFixed(5)}`);

// Result: the run's last 3 s into the chord and the menu return.
const result = run.slice(S(T0 + 42));
save('music-result.wav', result);
const rs = stats(result);
check('result file peak / DC', rs.peak < 0.5 && Math.abs(rs.dc) < 1e-3, `peak ${rs.peak.toFixed(4)} dc ${rs.dc.toExponential(2)}`);

// Menu: two loops.
const loop = M.LOOP_STEPS * M.MENU_STEP;
const menuSim = simulate(0.2 + 2 * loop + 0.5, (t, e) => {
  if (t === 0) e.setScene('menu');
});
const { out: menu } = render(menuSim.ctx, 0.2 + 2 * loop + 0.5);
save('music-menu.wav', menu);
const ms = stats(menu, S(0.2), menu.length);
const firstStep = menuSim.ctx.sources.reduce((m, s) => Math.min(m, s.startAt), Infinity);
const mseam = seam(menu, S(firstStep + loop));
console.log(`menu    ${(menu.length / SR).toFixed(2)}s at ${M.MENU_BPM} BPM rms ${ms.rms.toFixed(5)}`);
check('menu peak / DC / loop seam', ms.peak < 0.5 && Math.abs(ms.dc) < 1e-3 && mseam.pass, `peak ${ms.peak.toFixed(4)} dc ${ms.dc.toExponential(2)} seam ${mseam.jump.toExponential(2)} <= ${mseam.nearby.toExponential(2)}`);
check('menu quieter than phase A', ms.rms < rms[0]);
if (!ok) process.exit(1);
