// Offline render of the garden music with plain math (no Web Audio), from the same tables and
// constants as src/client/music.ts. Writes music-{menu,run,sundown}.wav (2 loops each) next to this
// file and prints numeric checks. Nobody has listened to the output: these are signal checks only.
//
//   node --experimental-strip-types --no-warnings=ExperimentalWarning docs/shots-garden/music-render.mjs

import { writeFileSync } from 'node:fs';
import * as M from '../../src/client/music.ts';

const SR = 44100;
const LOOPS = 2;

/** Envelope value at `x` seconds after note start; mirrors the engine's automation calls. */
const pluckEnv = (x, dur, peak, bass) => {
  const exp = (a, b, u) => a * Math.pow(b / a, Math.min(1, Math.max(0, u)));
  if (x < 0) return 0;
  if (bass) {
    const { attack, sustain, release } = M.BASS_ENV;
    const d = dur * 0.6;
    const end = dur + release;
    if (x < attack) return (peak * x) / attack;
    if (x < d) return exp(peak, peak * sustain, (x - attack) / (d - attack));
    if (x < end) return exp(peak * sustain, 0.0001, (x - d) / (end - d));
    return 0;
  }
  const { attack, sustain, decay, release } = M.PLUCK;
  const d = Math.min(decay, dur * 0.7);
  const end = dur + release;
  if (x < attack) return (peak * x) / attack;
  if (x < d) return exp(peak, peak * sustain, (x - attack) / (d - attack));
  if (x < end) return exp(peak * sustain, 0.0001, (x - d) / (end - d));
  return 0;
};

const tri = (ph) => {
  const p = ph - Math.floor(ph);
  return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
};

/** RBJ biquad, direct form I. */
const biquad = (type, f, q) => {
  const w = (2 * Math.PI * f) / SR;
  const a = Math.sin(w) / (2 * q);
  const cw = Math.cos(w);
  let b0, b1, b2;
  if (type === 'lowpass') [b0, b1, b2] = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2];
  else [b0, b1, b2] = [a, 0, -a];
  const a0 = 1 + a;
  const c = [b0 / a0, b1 / a0, b2 / a0, (-2 * cw) / a0, (1 - a) / a0];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
};

let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;

const render = (scene) => {
  const sd = scene === 'sundown';
  const arr = M.ARRANGEMENT[scene];
  const stepDur = M.stepSeconds(sd);
  const loopLen = Math.round(M.LOOP_STEPS * stepDur * SR);
  const n = loopLen * LOOPS;
  const dry = new Float64Array(n);
  const wetIn = new Float64Array(n);
  const addPluck = (table, part, peak, wave, bassEnv) => {
    for (let loop = 0; loop < LOOPS; loop++) {
      for (let s = 0; s < M.LOOP_STEPS; s++) {
        const m = table.midi[s];
        if (!m) continue;
        const dur = table.len[s] * stepDur;
        const t0 = loop * loopLen + Math.round(s * stepDur * SR);
        const f = M.midiHz(m);
        const tail = Math.ceil((dur + 0.08) * SR);
        let ph = 0;
        for (let i = 0; i < tail && t0 + i < n; i++) {
          const x = i / SR;
          const cents = part === 'lead' && table.len[s] >= 3 && x <= dur ? M.vibratoCents(x) : 0;
          ph += (f * Math.pow(2, cents / 1200)) / SR;
          const v = arr[part] * pluckEnv(x, dur, peak, bassEnv) * (wave === 'sine' ? Math.sin(2 * Math.PI * ph) : tri(ph));
          dry[t0 + i] += v;
          if (part !== 'bass') wetIn[t0 + i] += v;
        }
      }
    }
  };
  if (arr.lead) addPluck(M.LEAD, 'lead', M.LEAD_PEAK, 'triangle', false);
  if (arr.bass) addPluck(M.BASS, 'bass', M.BASS_PEAK, 'triangle', true);
  if (arr.counter) addPluck(M.COUNTER, 'counter', M.COUNTER_PEAK, 'sine', false);
  if (arr.tick) {
    for (let loop = 0; loop < LOOPS; loop++) {
      for (let s = 0; s < M.LOOP_STEPS; s++) {
        const k = M.TICK_KIND[s];
        if (!k) continue;
        const spec = k === 2 ? M.WOOD : M.SHAKER;
        const peak = (k === 2 ? M.WOOD_PEAK : M.SHAKER_PEAK) * M.TICK_VEL[s];
        const bp = biquad('bandpass', spec.freq, spec.q);
        const t0 = loop * loopLen + Math.round(s * stepDur * SR);
        const len = Math.ceil((spec.dur + 0.02) * SR);
        for (let i = 0; i < len && t0 + i < n; i++) {
          const x = i / SR;
          const env = x < 0.002 ? (peak * x) / 0.002 : x < spec.dur ? peak * Math.pow(0.0001 / peak, (x - 0.002) / (spec.dur - 0.002)) : 0;
          dry[t0 + i] += arr.tick * env * bp(rand());
        }
      }
    }
  }
  // Delay: send -> delay (feedback) -> bus. Loop 1's tail rings into loop 2 as in the game.
  const d = Math.round(M.DELAY.steps * stepDur * SR);
  const dl = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const back = i >= d ? M.DELAY.send * wetIn[i - d] + M.DELAY.feedback * dl[i - d] : 0;
    dl[i] = back;
  }
  const lp = biquad('lowpass', M.LOWPASS.freq, M.LOWPASS.q);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = lp(M.MUSIC_LEVEL * (dry[i] + dl[i]));
  return { out, loopLen };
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

const results = {};
let ok = true;
for (const scene of ['menu', 'run', 'sundown']) {
  const { out, loopLen } = render(scene);
  let peak = 0, sum = 0, sq = 0;
  for (const v of out) {
    peak = Math.max(peak, Math.abs(v));
    sum += v;
    sq += v * v;
  }
  const dc = sum / out.length;
  const rms = Math.sqrt(sq / out.length);
  // Seam check: the jump across the loop boundary vs the largest sample-to-sample step nearby.
  const b = loopLen;
  const seam = Math.abs(out[b] - out[b - 1]);
  let near = 0;
  for (let i = b - 256; i < b + 256; i++) if (i !== b) near = Math.max(near, Math.abs(out[i] - out[i - 1]));
  const file = new URL(`music-${scene}.wav`, import.meta.url);
  writeFileSync(file, wav(out));
  const pass = peak < 0.9 && Math.abs(dc) < 1e-3 && seam <= near;
  ok &&= pass;
  results[scene] = { rms };
  console.log(
    `${scene.padEnd(8)} ${(out.length / SR).toFixed(2)}s peak ${peak.toFixed(4)} (${(20 * Math.log10(peak)).toFixed(1)} dBFS)` +
      ` rms ${rms.toFixed(5)} dc ${dc.toExponential(2)} seam ${seam.toExponential(2)} <= nearby max ${near.toExponential(2)} ${pass ? 'OK' : 'FAIL'}`,
  );
}
const order = results.menu.rms < results.run.rms && results.run.rms <= results.sundown.rms;
console.log(`rms order menu < run <= sundown: ${order ? 'OK' : 'FAIL'}`);
if (!ok || !order) process.exit(1);
