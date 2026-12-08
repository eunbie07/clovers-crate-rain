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

/** Light dressed-stone face for crest blocks (tinted per crest via instance colour). */
export const blockTexture = (): THREE.CanvasTexture => {
  const [c, g] = canvas(256, 256);
  const rand = seeded(11);
  g.fillStyle = '#e4e0d8';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, rand, 2600, 215, 40);
  // Chisel strokes.
  g.strokeStyle = 'rgba(120,110,100,0.18)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 70; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 6 + rand() * 10, y + (rand() - 0.5) * 4);
    g.stroke();
  }
  // Darker worn rim.
  const grd = g.createRadialGradient(128, 128, 70, 128, 128, 190);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(40,30,20,0.35)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return tex(c);
};

/** Ashlar masonry: staggered blocks with mortar. `tone` picks warm light or dark wall stone. */
export const masonryTexture = (tone: 'light' | 'dark' | 'rival', cols = 4, rows = 8): THREE.CanvasTexture => {
  const [c, g] = canvas(512, 512);
  const rand = seeded(tone === 'light' ? 21 : tone === 'dark' ? 22 : 23);
  const base = tone === 'light' ? [168, 152, 128] : tone === 'dark' ? [92, 82, 70] : [128, 112, 100];
  g.fillStyle = tone === 'dark' ? '#2a241f' : '#4a4038';
  g.fillRect(0, 0, 512, 512);
  const bw = 512 / cols;
  const bh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : bw / 2;
    for (let k = -1; k < cols; k++) {
      const x = k * bw + off;
      const y = r * bh;
      const j = (rand() - 0.5) * 26;
      const [br, bg, bb] = base as [number, number, number];
      g.fillStyle = `rgb(${br + j},${bg + j},${bb + j * 0.8})`;
      g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      // Bevel light on top, shade at the bottom.
      g.fillStyle = 'rgba(255,240,220,0.12)';
      g.fillRect(x + 3, y + 3, bw - 6, 4);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(x + 3, y + bh - 8, bw - 6, 5);
    }
  }
  speckle(g, 512, 512, rand, 5000, tone === 'dark' ? 90 : 150, 50);
  return tex(c, true);
};

/**
 * The bay face: 6 x 10 shallow recesses in weathered dressed stone. Recesses are only a little
 * darker than their frames, with a soft shadow under the upper-left lip (sun from the upper left),
 * a worn lit sill, rain streaks, stains and a little moss, so empty cells read as old wall niches
 * and the enamel crest blocks stand out against them.
 */
export const socketTexture = (cols = 6, rows = 10, px = 96): THREE.CanvasTexture => {
  const W = cols * px;
  const H = rows * px;
  const [c, g] = canvas(W, H);
  const rand = seeded(61);
  g.fillStyle = '#ab9e88';
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, rand, 14000, 150, 45, 1.4);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * px;
      const y = r * px;
      const m = px * 0.075;
      const iw = px - 2 * m;
      const j = (rand() - 0.5) * 12;
      // Frame joints: thin, warm, not black.
      g.strokeStyle = 'rgba(78,64,48,0.38)';
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.75, y + 0.75, px - 1.5, px - 1.5);
      // Niche floor: a touch darker and cooler than the frame.
      g.fillStyle = `rgb(${128 + j},${117 + j},${101 + j})`;
      g.fillRect(x + m, y + m, iw, iw);
      // Soft shadow under the upper and left lips.
      const top = g.createLinearGradient(0, y + m, 0, y + m + iw * 0.3);
      top.addColorStop(0, 'rgba(40,30,20,0.42)');
      top.addColorStop(1, 'rgba(40,30,20,0)');
      g.fillStyle = top;
      g.fillRect(x + m, y + m, iw, iw * 0.3);
      const left = g.createLinearGradient(x + m, 0, x + m + iw * 0.2, 0);
      left.addColorStop(0, 'rgba(40,30,20,0.22)');
      left.addColorStop(1, 'rgba(40,30,20,0)');
      g.fillStyle = left;
      g.fillRect(x + m, y + m, iw * 0.2, iw);
      // Worn, lit sill and right edge.
      g.fillStyle = 'rgba(255,244,220,0.26)';
      g.fillRect(x + m, y + px - m - 3, iw, 3);
      g.fillStyle = 'rgba(255,244,220,0.14)';
      g.fillRect(x + px - m - 2, y + m, 2, iw);
      // Weathering: a stain or two, rain streaks from the lip, moss on some sills, chipped corners.
      for (let i = 0; i < 2; i++) {
        const sx = x + m + rand() * iw;
        const sy = y + m + rand() * iw;
        const sr = 6 + rand() * 18;
        const st = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
        st.addColorStop(0, `rgba(90,74,56,${0.08 + rand() * 0.1})`);
        st.addColorStop(1, 'rgba(90,74,56,0)');
        g.fillStyle = st;
        g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      }
      const streaks = Math.floor(rand() * 3);
      for (let i = 0; i < streaks; i++) {
        const sx = x + m + 6 + rand() * (iw - 12);
        const len = iw * (0.25 + rand() * 0.6);
        const sg = g.createLinearGradient(0, y + m, 0, y + m + len);
        sg.addColorStop(0, 'rgba(70,58,46,0.2)');
        sg.addColorStop(1, 'rgba(70,58,46,0)');
        g.fillStyle = sg;
        g.fillRect(sx, y + m, 1.5 + rand() * 2.5, len);
      }
      if (rand() < 0.35) {
        const mg = g.createLinearGradient(0, y + px - m - 10, 0, y + px - m);
        mg.addColorStop(0, 'rgba(96,112,62,0)');
        mg.addColorStop(1, 'rgba(96,112,62,0.3)');
        g.fillStyle = mg;
        const mx = x + m + rand() * iw * 0.5;
        g.fillRect(mx, y + px - m - 10, iw * (0.2 + rand() * 0.4), 10);
      }
      if (rand() < 0.4) {
        g.fillStyle = 'rgba(200,188,165,0.55)';
        const cx = rand() < 0.5 ? x + m : x + px - m;
        const cy = rand() < 0.5 ? y + m : y + px - m;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + (cx === x + m ? 7 : -7), cy);
        g.lineTo(cx, cy + (cy === y + m ? 6 : -6));
        g.fill();
      }
    }
  }
  const t = tex(c);
  t.anisotropy = 8;
  return t;
};

/** Grass and dirt with darker patches, tiles seamlessly enough at large repeats. */
export const groundTexture = (): THREE.CanvasTexture => {
  const [c, g] = canvas(512, 512);
  const rand = seeded(31);
  g.fillStyle = '#5d6b3a';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 10 + rand() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const dirt = rand() < 0.35;
    grd.addColorStop(0, dirt ? 'rgba(110,92,60,0.35)' : rand() < 0.5 ? 'rgba(60,80,35,0.35)' : 'rgba(120,130,70,0.3)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const v = rand();
    g.fillStyle = v < 0.5 ? 'rgba(40,55,25,0.5)' : 'rgba(140,150,90,0.4)';
    g.fillRect(rand() * 512, rand() * 512, 1, 2 + rand() * 3);
  }
  return tex(c, true);
};

/** Courtyard flagstones in front of the wall. */
export const flagstoneTexture = (): THREE.CanvasTexture => {
  const [c, g] = canvas(512, 512);
  const rand = seeded(41);
  g.fillStyle = '#3b332c';
  g.fillRect(0, 0, 512, 512);
  const n = 6;
  const s = 512 / n;
  for (let r = 0; r < n; r++) {
    for (let k = 0; k < n; k++) {
      const j = (rand() - 0.5) * 30;
      g.fillStyle = `rgb(${120 + j},${110 + j},${96 + j})`;
      const inset = 4 + rand() * 3;
      g.fillRect(k * s + inset, r * s + inset, s - inset * 2, s - inset * 2);
    }
  }
  speckle(g, 512, 512, rand, 6000, 110, 40);
  return tex(c, true);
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
