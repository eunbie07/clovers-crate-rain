// The garden's sound palette: soft marimba plinks on a major pentatonic, wooden knocks, boings and
// slide whistles (Classic keeps its square-wave fanfares and stone crashes). Same synth helpers.

import { hiss, tone } from './lib/audio';

export { isMuted, readStore, setMuted, suspendAudio, unlockAudio, writeStore } from './lib/audio';

/** Major pentatonic degrees above C5. */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const note = (deg: number, base = 523.25): number => base * Math.pow(2, (PENTA[Math.min(PENTA.length - 1, deg)] ?? 0) / 12);
/** Marimba-ish plink: a sine with a quick octave overtone. */
const plink = (f: number, vol = 0.09, delay = 0): void => {
  tone(f, 0.18, 'sine', vol, delay);
  tone(f * 4, 0.04, 'sine', vol * 0.25, delay);
};
const knock = (f: number, vol = 0.12, delay = 0): void => {
  tone(f, 0.07, 'triangle', vol, delay, f * 0.7);
  hiss(0.04, vol * 0.4, 1800, 900, 'bandpass', delay);
};

export const sfx = {
  drop: () => knock(330, 0.08),
  land: () => knock(180, 0.14),
  /** A bright plink that climbs the pentatonic each chain step. */
  pop: (step: number) => {
    plink(note(step + 1), 0.1);
    plink(note(step + 3), 0.06, 0.05);
  },
  thump: (step: number) => tone(140 + step * 20, 0.12, 'sine', 0.12, 0, 100),
  comboUp: (n: number) => plink(note(n + 4, 1046.5), 0.05),
  leadUp: () => [0, 2, 4].forEach((d, i) => plink(note(d + 2), 0.08, i * 0.07)),
  leadDown: () => tone(520, 0.35, 'sine', 0.06, 0, 300),
  heartbeat: () => knock(150, 0.1),
  reject: () => tone(200, 0.12, 'triangle', 0.06, 0, 160),
  rise: () => tone(160, 0.3, 'triangle', 0.08, 0, 240),
  incoming: () => {
    plink(1568, 0.05);
    plink(1318, 0.05, 0.1);
  },
  /** Seesaw: a wooden creak and a slide whistle going up. */
  launch: () => {
    knock(120, 0.08);
    tone(500, 0.45, 'sine', 0.05, 0.05, 1500);
  },
  shoot: () => tone(900, 0.2, 'sine', 0.05, 0, 1800),
  smash: () => {
    knock(420, 0.12);
    plink(note(6), 0.06, 0.03);
  },
  crash: (big: boolean) => {
    knock(big ? 90 : 120, 0.2);
    tone(big ? 300 : 400, 0.3, 'sine', 0.06, 0.03, big ? 120 : 200);
  },
  farHit: () => plink(note(8, 261.6), 0.05),
  /** The server confirmed the Golden Carrot (about 1 s): a knock, a climb up the pentatonic, a held bright chord. */
  goldenCarrot: () => {
    knock(260, 0.1);
    [0, 2, 4, 5, 7, 9].forEach((d, i) => plink(note(d), 0.07, 0.06 + i * 0.06));
    [5, 7, 9].forEach((d) => tone(note(d), 0.55, 'sine', 0.045, 0.45));
    plink(note(9, 1046.5), 0.05, 0.5);
  },
  fanfare: (win: boolean) => {
    const degs = win ? [0, 2, 4, 5, 7] : [4, 3, 2, 0];
    degs.forEach((d, i) => plink(note(d), 0.1, i * 0.12));
  },
  hop: () => tone(1200, 0.03, 'sine', 0.025, 0, 1500),
  /** The crate snaps onto a column: a crisp wooden clack and a bright tick. */
  lock: () => {
    knock(720, 0.1);
    tone(2637, 0.05, 'square', 0.025, 0.012);
    plink(2093, 0.05, 0.03);
  },
  ringLock: () => {
    plink(1760, 0.04);
    plink(1760, 0.04, 0.08);
  },
  /** BONK: a hollow wood block and a wobbling boing. */
  bonk: () => {
    knock(260, 0.18);
    tone(300, 0.4, 'sine', 0.1, 0.04, 120);
    tone(330, 0.4, 'sine', 0.05, 0.06, 140);
  },
  /** A quick slide whistle down: phew. */
  close: () => tone(1800, 0.22, 'sine', 0.05, 0, 700),
};
