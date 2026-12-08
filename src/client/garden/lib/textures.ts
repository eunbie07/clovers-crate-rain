// Every texture is drawn once at boot on Canvas 2D (no image files, no network).

import * as THREE from 'three';
import { CREST_COLORS, drawCrest2D } from './crests';

/** Small seeded PRNG (mulberry32) so every boot draws the same stones. */
export const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [c, g];
};

const tex = (c: HTMLCanvasElement, repeat = false, srgb = true): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};

/** Speckle noise in a grey range: base +- amp, n dots. */
const speckle = (g: CanvasRenderingContext2D, w: number, h: number, rand: () => number, n: number, base: number, amp: number, maxR = 2.2): void => {
  for (let i = 0; i < n; i++) {
    const v = Math.round(base + (rand() * 2 - 1) * amp);
    g.fillStyle = `rgba(${v},${v},${v},${0.25 + rand() * 0.35})`;
    const r = 0.5 + rand() * maxR;
    g.beginPath();
    g.arc(rand() * w, rand() * h, r, 0, Math.PI * 2);
    g.fill();
  }
};

/**
 * Painted stone for crest blocks (the field colour comes from the instance colour). RGB is pale
 * limestone with brush marks in the paint and a soft grime line inside the bevel; ALPHA is the
 * paint mask: 1 where painted, about 0.55 where the paint has chipped off the edges and corners
 * (the block shader shows bare stone there instead of the field colour).
 */
export const blockTexture = (): THREE.CanvasTexture => {
  const S = 256;
  const [c, g] = canvas(S, S);
  const rand = seeded(11);
  g.fillStyle = '#ece6da';
  g.fillRect(0, 0, S, S);
  speckle(g, S, S, rand, 1800, 225, 30, 1.6);
  // Brush marks: long soft horizontal strokes, a little lighter or darker.
  for (let i = 0; i < 60; i++) {
    const y = rand() * S;
    g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(60,50,40,0.05)';
    g.fillRect(rand() * 40 - 20, y, S * (0.5 + rand() * 0.6), 2 + rand() * 4);
  }
  // Grime settles just inside the bevel.
  const edge = (x0: number, y0: number, x1: number, y1: number, w: number, h: number): void => {
    const grd = g.createLinearGradient(x0, y0, x1, y1);
    grd.addColorStop(0, 'rgba(40,30,20,0.3)');
    grd.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grd;
    g.fillRect(Math.min(x0, x1), Math.min(y0, y1), w, h);
  };
  edge(0, 0, 0, 14, S, 14);
  edge(0, S, 0, S - 14, S, 14);
  edge(0, 0, 14, 0, 14, S);
  edge(S, 0, S - 14, 0, 14, S);
  // Chips: knock paint off along the edges and corners (alpha only).
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.45)';
  const chip = (x: number, y: number, r: number): void => {
    g.beginPath();
    const n = 6 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = r * (0.5 + rand() * 0.7);
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr * (0.6 + rand() * 0.5);
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  };
  for (const [x, y] of [
    [0, 0],
    [S, 0],
    [0, S],
    [S, S],
  ] as const)
    if (rand() < 0.7) chip(x, y, 16 + rand() * 14);
  for (let i = 0; i < 5; i++) {
    const side = Math.floor(rand() * 4);
    const t = 20 + rand() * (S - 40);
    const d = rand() * 4;
    const [x, y] = side === 0 ? [t, d] : side === 1 ? [S - d, t] : side === 2 ? [t, S - d] : [d, t];
    chip(x, y, 9 + rand() * 9);
  }
  g.globalCompositeOperation = 'source-over';
  return tex(c);
};

/**
 * Coursed ashlar: courses of two or three heights, blocks of varied length in each course (the
 * joints never line up course to course), every block its own tone with a lit top arris and a
 * shaded bed joint, a few weathered or lichened stones. Tiles seamlessly both ways, so towers and
 * curtains repeat without reading as a brick wallpaper. `tone` picks the stone.
 */
export const masonryTexture = (tone: 'light' | 'dark' | 'rival', cols = 4, rows = 8): THREE.CanvasTexture => {
  const S = 512;
  const [c, g] = canvas(S, S);
  const rand = seeded(tone === 'light' ? 21 : tone === 'dark' ? 22 : 23);
  const base = tone === 'light' ? [176, 160, 136] : tone === 'dark' ? [96, 86, 74] : [150, 132, 116];
  g.fillStyle = tone === 'dark' ? '#2e2822' : '#6a5c4c';
  g.fillRect(0, 0, S, S);
  // Course heights: mostly one height, some taller and some thin "bonder" courses; sum to S.
  const unit = S / rows;
  const courses: number[] = [];
  let used = 0;
  while (used < S - unit * 0.6) {
    const r = rand();
    const h = Math.round(unit * (r < 0.18 ? 0.7 : r < 0.82 ? 1 : 1.35));
    courses.push(Math.min(h, S - used));
    used += h;
  }
  courses[courses.length - 1]! += S - used;
  const mortar = 3;
  let y = 0;
  for (const ch of courses) {
    // Blocks along the course, wrapping at the right edge so the tile is seamless.
    const off = rand() * S;
    let x = 0;
    while (x < S) {
      const bw = Math.min(S - x, Math.round((S / cols) * (0.55 + rand() * 0.95)));
      const w = S - x - bw < (S / cols) * 0.35 ? S - x : bw;
      const j = (rand() - 0.5) * 30;
      const warm = (rand() - 0.5) * 12;
      const [br, bg, bb] = base as [number, number, number];
      const fill = `rgb(${br + j + warm},${bg + j},${bb + j - warm})`;
      for (const dx of [0, -S]) {
        const bx = ((x + off) % S) + dx;
        g.fillStyle = fill;
        g.fillRect(bx + mortar, y + mortar, w - mortar * 2, ch - mortar * 2);
        // Lit top arris, shaded bed, a soft darker right edge.
        g.fillStyle = 'rgba(255,244,222,0.16)';
        g.fillRect(bx + mortar, y + mortar, w - mortar * 2, 3);
        g.fillStyle = 'rgba(30,20,10,0.22)';
        g.fillRect(bx + mortar, y + ch - mortar - 4, w - mortar * 2, 4);
        g.fillStyle = 'rgba(30,20,10,0.1)';
        g.fillRect(bx + w - mortar - 3, y + mortar, 3, ch - mortar * 2);
        // Weathering: a pale worn face, or lichen low on the stone.
        if (rand() < 0.12) {
          g.fillStyle = 'rgba(240,230,210,0.12)';
          g.fillRect(bx + mortar + 4, y + mortar + 4, w * 0.5, ch * 0.4);
        }
        if (rand() < 0.08) {
          g.fillStyle = 'rgba(110,124,70,0.22)';
          g.fillRect(bx + mortar + w * rand() * 0.5, y + ch * 0.55, w * 0.3, ch * 0.3);
        }
      }
      x += w;
    }
    y += ch;
  }
  speckle(g, S, S, rand, 4200, tone === 'dark' ? 90 : 160, 45, 1.6);
  return tex(c, true);
};

/** Cut trim stone (string courses, copings, slit frames): pale, fine-grained, few joints. */
export const trimTexture = (): THREE.CanvasTexture => {
  const [c, g] = canvas(256, 64);
  const rand = seeded(27);
  g.fillStyle = '#cbbda4';
  g.fillRect(0, 0, 256, 64);
  speckle(g, 256, 64, rand, 900, 190, 30, 1.2);
  g.fillStyle = 'rgba(70,56,40,0.35)';
  for (let x = 0; x < 256; x += 64 + Math.floor(rand() * 20)) g.fillRect(x, 0, 2, 64);
  g.fillStyle = 'rgba(255,248,230,0.25)';
  g.fillRect(0, 0, 256, 6);
  g.fillStyle = 'rgba(40,30,20,0.25)';
  g.fillRect(0, 56, 256, 8);
  return tex(c, true);
};

/**
 * The bay face: one wall of warm coursed ashlar (two courses per row, staggered joints, mortar only
 * a shade darker than the stone), with a carved groove down every column boundary (dark line, lit
 * right lip) so columns read at a glance, and each cell a very shallow sunk panel: a soft shadow
 * under its upper and left edges, nothing more. Rows are felt rather than drawn.
 */
export const socketTexture = (cols = 6, rows = 10, px = 96): THREE.CanvasTexture => {
  const W = cols * px;
  const H = rows * px;
  const [c, g] = canvas(W, H);
  const rand = seeded(61);
  // Mortar ground, then the stones.
  g.fillStyle = '#8c7d66';
  g.fillRect(0, 0, W, H);
  const ch = px / 2;
  for (let r = 0; r < rows * 2; r++) {
    const y = r * ch;
    let x = -rand() * px * 0.8;
    while (x < W) {
      const w = px * (0.55 + rand() * 0.7);
      const j = (rand() - 0.5) * 14;
      const warm = (rand() - 0.5) * 8;
      g.fillStyle = `rgb(${166 + j + warm},${151 + j},${128 + j - warm})`;
      g.fillRect(x + 1.5, y + 1.5, w - 3, ch - 3);
      g.fillStyle = 'rgba(255,246,226,0.1)';
      g.fillRect(x + 1.5, y + 1.5, w - 3, 2);
      x += w;
    }
  }
  speckle(g, W, H, rand, 12000, 160, 40, 1.3);
  // Weathering: soft stains and rain streaks, a little moss low down.
  for (let i = 0; i < 40; i++) {
    const sx = rand() * W;
    const sy = rand() * H;
    const sr = 10 + rand() * 30;
    const st = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
    st.addColorStop(0, `rgba(96,80,60,${0.05 + rand() * 0.07})`);
    st.addColorStop(1, 'rgba(96,80,60,0)');
    g.fillStyle = st;
    g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }
  for (let i = 0; i < 26; i++) {
    const sx = rand() * W;
    const sy = rand() * H * 0.8;
    const len = 30 + rand() * 90;
    const sg = g.createLinearGradient(0, sy, 0, sy + len);
    sg.addColorStop(0, 'rgba(80,66,50,0.14)');
    sg.addColorStop(1, 'rgba(80,66,50,0)');
    g.fillStyle = sg;
    g.fillRect(sx, sy, 2 + rand() * 3, len);
  }
  const moss = g.createLinearGradient(0, H - px * 1.2, 0, H);
  moss.addColorStop(0, 'rgba(100,116,64,0)');
  moss.addColorStop(1, 'rgba(100,116,64,0.18)');
  g.fillStyle = moss;
  g.fillRect(0, H - px * 1.2, W, px * 1.2);
  // Shallow sunk panels: soft shade under the top and left edges of each cell (low contrast).
  const m = px * 0.06;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * px + m;
      const y = r * px + m;
      const iw = px - 2 * m;
      const top = g.createLinearGradient(0, y, 0, y + iw * 0.22);
      top.addColorStop(0, 'rgba(50,38,26,0.3)');
      top.addColorStop(1, 'rgba(50,38,26,0)');
      g.fillStyle = top;
      g.fillRect(x, y, iw, iw * 0.22);
      const left = g.createLinearGradient(x, 0, x + iw * 0.14, 0);
      left.addColorStop(0, 'rgba(50,38,26,0.16)');
      left.addColorStop(1, 'rgba(50,38,26,0)');
      g.fillStyle = left;
      g.fillRect(x, y, iw * 0.14, iw);
      g.fillStyle = 'rgba(255,246,226,0.14)';
      g.fillRect(x, y + iw - 2, iw, 2);
      g.strokeStyle = 'rgba(60,46,32,0.14)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, iw - 1, iw - 1);
    }
  }
  // Column grooves: carved, full height (the only crisp lines on the face).
  for (let k = 1; k < cols; k++) {
    const x = k * px;
    g.fillStyle = 'rgba(56,42,28,0.62)';
    g.fillRect(x - 2.5, 0, 4.5, H);
    g.fillStyle = 'rgba(30,22,14,0.3)';
    g.fillRect(x - 4.5, 0, 2, H);
    g.fillStyle = 'rgba(255,244,222,0.32)';
    g.fillRect(x + 2, 0, 2, H);
  }
  const t = tex(c);
  t.anisotropy = 8;
  return t;
};

/**
 * Painted meadow: near-white so the terrain's vertex colours carry the palette, broken up by short
 * directional brush strokes (light and dark), like grass painted on a toy diorama base.
 */
export const groundTexture = (): THREE.CanvasTexture => {
  const [c, g] = canvas(256, 256);
  const rand = seeded(31);
  g.fillStyle = '#e6e6e0';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const dark = rand() < 0.55;
    g.strokeStyle = dark ? `rgba(60,70,40,${0.1 + rand() * 0.12})` : `rgba(255,255,235,${0.12 + rand() * 0.15})`;
    g.lineWidth = 1 + rand() * 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 2 + rand() * 3, y - 4 - rand() * 6);
    g.stroke();
  }
  return tex(c, true);
};

/** Courtyard paving: irregular dressed flags in running courses, worn pale centres, dark joints. */
export const flagstoneTexture = (): THREE.CanvasTexture => {
  const S = 512;
  const [c, g] = canvas(S, S);
  const rand = seeded(41);
  g.fillStyle = '#4a4036';
  g.fillRect(0, 0, S, S);
  const rows = 5;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const off = rand() * S;
    let x = 0;
    while (x < S) {
      let w = Math.round(70 + rand() * 90);
      if (S - x - w < 50) w = S - x;
      const j = (rand() - 0.5) * 26;
      for (const dx of [0, -S]) {
        const bx = ((x + off) % S) + dx;
        g.fillStyle = `rgb(${142 + j},${130 + j},${112 + j})`;
        g.fillRect(bx + 3, r * rh + 3, w - 6, rh - 6);
        const grd = g.createRadialGradient(bx + w / 2, r * rh + rh / 2, 4, bx + w / 2, r * rh + rh / 2, w * 0.7);
        grd.addColorStop(0, 'rgba(255,248,230,0.12)');
        grd.addColorStop(1, 'rgba(40,30,20,0.14)');
        g.fillStyle = grd;
        g.fillRect(bx + 3, r * rh + 3, w - 6, rh - 6);
      }
      x += w;
    }
  }
  speckle(g, S, S, rand, 5000, 120, 40, 1.4);
  return tex(c, true);
};

/**
 * Fair-weather cumulus: a cluster of round puffs on a flat base, sunlit cream on top and a cool
 * lavender shadow underneath, with a crisp painted edge (no airbrush fog).
 */
export const cloudTexture = (seed: number): THREE.CanvasTexture => {
  const W = 256;
  const H = 128;
  const [c, g] = canvas(W, H);
  const rand = seeded(seed);
  const base = H * 0.78;
  const puffs: [number, number, number][] = [];
  const n = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const r = H * (0.16 + 0.22 * Math.sin(t * Math.PI) + rand() * 0.08);
    puffs.push([W * (0.12 + 0.76 * t) + (rand() - 0.5) * 12, base - r * 0.55, r]);
  }
  const shape = (): void => {
    g.beginPath();
    for (const [x, y, r] of puffs) {
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, Math.PI * 2);
    }
  };
  g.save();
  g.beginPath();
  g.rect(0, 0, W, base);
  g.clip();
  shape();
  g.fillStyle = '#cfcbd8';
  g.fill();
  // Sunlit tops: the same puffs nudged up and left, clipped to the cloud.
  g.save();
  shape();
  g.clip();
  g.fillStyle = '#fff7ea';
  g.beginPath();
  for (const [x, y, r] of puffs) {
    g.moveTo(x - 4 + r * 0.92, y - r * 0.18);
    g.arc(x - 4, y - r * 0.18, r * 0.92, 0, Math.PI * 2);
  }
  g.fill();
  g.restore();
  g.restore();
  return tex(c);
};

/**
 * Contact shadow for the wall foot: a dark band where the bay and the towers meet the paving and
 * soft pools round the tower feet. Laid flat on the courtyard (x -8..8, z -2..4 world units).
 */
export const contactShadowTexture = (towers: { x: number; z: number; r: number }[]): THREE.CanvasTexture => {
  const W = 512;
  const H = 192;
  const [c, g] = canvas(W, H);
  const px = (x: number): number => ((x + 8) / 16) * W;
  const pz = (z: number): number => ((z + 2) / 6) * H;
  const band = g.createLinearGradient(0, pz(-0.45), 0, pz(1.4));
  band.addColorStop(0, 'rgba(0,0,0,0.55)');
  band.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = band;
  g.fillRect(px(-3.2), pz(-0.45), px(3.2) - px(-3.2), pz(1.4) - pz(-0.45));
  for (const t of towers) {
    const cx = px(t.x);
    const cz = pz(t.z);
    const r0 = (t.r / 16) * W;
    const r1 = ((t.r + 1.3) / 16) * W;
    const grd = g.createRadialGradient(cx, cz, r0 * 0.9, cx, cz, r1);
    grd.addColorStop(0, 'rgba(0,0,0,0.5)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(cx - r1, cz - r1, r1 * 2, r1 * 2);
  }
  return tex(c, false, false);
};

/** Transparent crack network for damage overlays (alpha-only use). */
export const crackTexture = (seed: number): THREE.CanvasTexture => {
  const [c, g] = canvas(256, 256);
  const rand = seeded(seed);
  g.clearRect(0, 0, 256, 256);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number): void => {
    g.strokeStyle = `rgba(20,14,10,${0.55 + 0.35 * (w / 5)})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    let cx = x;
    let cy = y;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      a += (rand() - 0.5) * 0.9;
      cx += Math.cos(a) * (len / steps);
      cy += Math.sin(a) * (len / steps);
      g.lineTo(cx, cy);
    }
    g.stroke();
    if (depth > 0) {
      branch(cx, cy, a + 0.6 + rand() * 0.4, len * 0.6, w * 0.65, depth - 1);
      branch(cx, cy, a - 0.6 - rand() * 0.4, len * 0.55, w * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < 3; i++) branch(128 + (rand() - 0.5) * 40, 128 + (rand() - 0.5) * 40, rand() * Math.PI * 2, 70, 5, 3);
  return tex(c);
};

/** Soft round particle sprite (white, alpha falloff). */
export const softDot = (): THREE.CanvasTexture => {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return tex(c, false, false);
};

/** Puffy smoke sprite (lumpy, for dust and smoke). */
export const smokeDot = (): THREE.CanvasTexture => {
  const [c, g] = canvas(128, 128);
  const rand = seeded(51);
  for (let i = 0; i < 14; i++) {
    const x = 64 + (rand() - 0.5) * 50;
    const y = 64 + (rand() - 0.5) * 50;
    const r = 18 + rand() * 24;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  // Fade to clear inside the edge: the particle shader spins the sprite, so its corners sample past
  // the texture, and a lump left on the border would clamp into a hard square.
  const mask = g.createRadialGradient(64, 64, 40, 64, 64, 60);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = mask;
  g.fillRect(0, 0, 128, 128);
  return tex(c, false, false);
};

/**
 * Heraldic banner cloth: field colour, a bone charge, a darker swallowtail edge.
 * Drawn as a 128x192 texture (top is the pole edge).
 */
export const bannerTexture = (fieldCss: string, edgeCss: string, crest: number): THREE.CanvasTexture => {
  const [c, g] = canvas(128, 192);
  g.fillStyle = fieldCss;
  g.fillRect(0, 0, 128, 192);
  g.fillStyle = edgeCss;
  g.fillRect(0, 0, 128, 10);
  g.fillRect(0, 0, 8, 192);
  g.fillRect(120, 0, 8, 192);
  drawCrest2D(g, crest, 64, 86, 84);
  return tex(c);
};

/** Square crest icon for the HUD (data stays on canvas; drawn into DOM canvases directly). */
export const drawIcon = (g: CanvasRenderingContext2D, id: number, size: number): void => {
  const col = CREST_COLORS[id];
  g.clearRect(0, 0, size, size);
  if (!col) return;
  const r = size * 0.16;
  g.beginPath();
  g.roundRect(size * 0.04, size * 0.04, size * 0.92, size * 0.92, r);
  g.fillStyle = col.cssDark;
  g.fill();
  g.beginPath();
  g.roundRect(size * 0.08, size * 0.08, size * 0.84, size * 0.8, r * 0.8);
  g.fillStyle = col.css;
  g.fill();
  drawCrest2D(g, id, size / 2, size * 0.48, size * 0.66);
};
