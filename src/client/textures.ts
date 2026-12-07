// Procedural castle-siege textures, drawn once at boot with Canvas 2D (no image files).
// Each crest has a distinct colour AND silhouette so colour-blind players can tell them apart.

import type * as Phaser from 'phaser';

export const TEX = 128;
/** Hand-inked variants per crest colour; a board tile picks one from its spawn position. */
export const TILE_VARIANTS = 4;
export const gemKey = (color: number, variant = 0): string => (variant > 0 ? `gem${color}-${variant}` : `gem${color}`);
/** Deterministic variant for a tile spawned at (x, y). */
export const tileVariant = (x: number, y: number): number =>
  (((Math.round(x) * 73856093) ^ (Math.round(y) * 19349663)) >>> 0) % TILE_VARIANTS;
export const STONE_KEY = 'stone';
export const SPARK_KEY = 'spark';
export const SHARD_KEY = 'shard';
export const DANGER_KEY = 'danger-glow';
export const CRACK_KEY = 'crack';

export const PALETTE = {
  parchment: 0xefe0bd,
  parchmentDark: 0xd9c393,
  ink: 0x3a2a1a,
  wall: 0x5a5148,
  wallDark: 0x3c352f,
  courtyard: 0x2f2a26,
  mortar: 0x26221f,
  gold: 0xe5b22a,
  danger: 0xb3261e,
};

type Crest = { base: string; dark: string; light: string; icon: string; iconStroke: string };

export const CRESTS: Crest[] = [
  { base: '#2d62c4', dark: '#173a7a', light: '#6f9be6', icon: '#fff4dc', iconStroke: '#0f2550' }, // shield
  { base: '#c23a2f', dark: '#7a1d16', light: '#e9786d', icon: '#fff4dc', iconStroke: '#4d0f0a' }, // sword
  { base: '#e5b22a', dark: '#8a6510', light: '#f7d978', icon: '#5a3d05', iconStroke: '#3b2802' }, // crown
  { base: '#2f9a58', dark: '#175c32', light: '#79cf97', icon: '#fff4dc', iconStroke: '#0c3a1e' }, // gem
];

/** CSS hex for a crest colour (used by HUD text). */
export const crestCss = (color: number): string => CRESTS[color]?.base ?? '#888888';

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

const poly = (g: CanvasRenderingContext2D, pts: number[]): void => {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] ?? 0;
    const y = pts[i + 1] ?? 0;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
};

const finishIcon = (g: CanvasRenderingContext2D, c: Crest): void => {
  g.fillStyle = c.icon;
  g.strokeStyle = c.iconStroke;
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.stroke();
  g.fill();
};

const drawShield = (g: CanvasRenderingContext2D, c: Crest): void => {
  g.beginPath();
  g.moveTo(34, 28);
  g.lineTo(94, 28);
  g.lineTo(94, 62);
  g.quadraticCurveTo(94, 92, 64, 108);
  g.quadraticCurveTo(34, 92, 34, 62);
  g.closePath();
  finishIcon(g, c);
  // Heraldic cross on the shield.
  g.fillStyle = c.base;
  g.fillRect(59, 36, 10, 56);
  g.fillRect(44, 52, 40, 10);
};

const drawSword = (g: CanvasRenderingContext2D, c: Crest): void => {
  // Diagonal sword so its silhouette differs strongly from the upright shield/crown.
  g.save();
  g.translate(64, 64);
  g.rotate(Math.PI / 4);
  g.translate(-64, -64);
  poly(g, [64, 10, 73, 24, 73, 78, 55, 78, 55, 24]);
  finishIcon(g, c);
  g.beginPath();
  roundRect(g, 38, 76, 52, 11, 4);
  finishIcon(g, c);
  g.beginPath();
  g.rect(58, 87, 12, 18);
  finishIcon(g, c);
  g.beginPath();
  g.arc(64, 111, 8, 0, Math.PI * 2);
  finishIcon(g, c);
  g.restore();
};

const drawCrown = (g: CanvasRenderingContext2D, c: Crest): void => {
  poly(g, [28, 94, 28, 44, 46, 64, 64, 32, 82, 64, 100, 44, 100, 94]);
  finishIcon(g, c);
  g.fillStyle = c.base;
  g.fillRect(34, 80, 60, 7);
  for (const [x, y] of [
    [28, 42],
    [64, 30],
    [100, 42],
  ] as const) {
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    finishIcon(g, c);
  }
};

const drawGem = (g: CanvasRenderingContext2D, c: Crest): void => {
  poly(g, [42, 34, 86, 34, 104, 58, 64, 108, 24, 58]);
  finishIcon(g, c);
  g.strokeStyle = c.iconStroke;
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(24, 58);
  g.lineTo(104, 58);
  g.moveTo(42, 34);
  g.lineTo(52, 58);
  g.lineTo(64, 108);
  g.lineTo(76, 58);
  g.lineTo(86, 34);
  g.moveTo(52, 58);
  g.lineTo(64, 34);
  g.lineTo(76, 58);
  g.stroke();
};

const ICONS = [drawShield, drawSword, drawCrown, drawGem];

/** Small seeded PRNG (mulberry32) so every boot draws the same wobble. */
const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Rounded rect traced by hand: the outline drifts up to `amp` px, smoothed through midpoints. */
const wobblyRect = (
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  amp: number,
  rand: () => number
): void => {
  const pts: [number, number][] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i < 3; i++) {
      const a = a0 + (i * Math.PI) / 6;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  edge(x + r, y, x + w - r, y);
  corner(x + w - r, y + r, -Math.PI / 2);
  edge(x + w, y + r, x + w, y + h - r);
  corner(x + w - r, y + h - r, 0);
  edge(x + w - r, y + h, x + r, y + h);
  corner(x + r, y + h - r, Math.PI / 2);
  edge(x, y + h - r, x, y + r);
  corner(x + r, y + r, Math.PI);
  const j = pts.map(([px, py]): [number, number] => [px + (rand() * 2 - 1) * amp, py + (rand() * 2 - 1) * amp]);
  const mid = (i: number): [number, number] => {
    const p = j[i % j.length] ?? [0, 0];
    const q = j[(i + 1) % j.length] ?? [0, 0];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  };
  g.beginPath();
  g.moveTo(...mid(0));
  for (let i = 1; i <= j.length; i++) {
    const p = j[i % j.length] ?? [0, 0];
    g.quadraticCurveTo(p[0], p[1], ...mid(i));
  }
  g.closePath();
};

const drawCrestTile = (
  g: CanvasRenderingContext2D,
  c: Crest,
  icon: (g: CanvasRenderingContext2D, c: Crest) => void,
  seed: number
) => {
  // Flat enamel on a darker stone lip; edges and charge are slightly off, like a hand-inked tile.
  const rand = seeded(seed);
  wobblyRect(g, 4, 4, TEX - 8, TEX - 8, 20, 2.5, rand);
  g.fillStyle = c.dark;
  g.fill();
  wobblyRect(g, 10, 8, TEX - 20, TEX - 22, 16, 2, rand);
  g.fillStyle = c.base;
  g.fill();
  g.save();
  g.translate(64 + (rand() * 2 - 1) * 2, 64 + (rand() * 2 - 1) * 2);
  g.rotate((rand() * 2 - 1) * 0.04);
  g.translate(-64, -64);
  icon(g, c);
  g.restore();
};

const drawStone = (g: CanvasRenderingContext2D): void => {
  // Irregular catapult boulder (fixed offsets so it is identical every boot).
  const offs = [0.95, 1.02, 0.9, 1.05, 0.97, 0.88, 1.0, 0.93, 1.04, 0.9, 0.98, 1.03];
  const pts: number[] = [];
  offs.forEach((o, i) => {
    const a = (i / offs.length) * Math.PI * 2;
    pts.push(64 + Math.cos(a) * 54 * o, 66 + Math.sin(a) * 52 * o);
  });
  poly(g, pts);
  const grad = g.createRadialGradient(48, 44, 8, 64, 66, 60);
  grad.addColorStop(0, '#b9b3aa');
  grad.addColorStop(0.6, '#8a837a');
  grad.addColorStop(1, '#5d5750');
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = '#2f2b27';
  g.lineWidth = 5;
  g.stroke();
  g.strokeStyle = '#4a453f';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(40, 80);
  g.lineTo(56, 70);
  g.lineTo(52, 92);
  g.moveTo(78, 40);
  g.lineTo(86, 56);
  g.lineTo(100, 58);
  g.stroke();
};

const canvasTexture = (
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void
): void => {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  draw(tex.getContext());
  tex.refresh();
};

export const createTextures = (scene: Phaser.Scene): void => {
  CRESTS.forEach((crest, i) => {
    const icon = ICONS[i];
    if (!icon) return;
    for (let v = 0; v < TILE_VARIANTS; v++)
      canvasTexture(scene, gemKey(i, v), TEX, TEX, (g) => drawCrestTile(g, crest, icon, i * 101 + v * 7919 + 1));
  });
  canvasTexture(scene, STONE_KEY, TEX, TEX, drawStone);
  canvasTexture(scene, SPARK_KEY, 24, 24, (g) => {
    const grad = g.createRadialGradient(12, 12, 1, 12, 12, 12);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 24, 24);
  });
  canvasTexture(scene, SHARD_KEY, 20, 20, (g) => {
    poly(g, [2, 18, 10, 2, 18, 14]);
    g.fillStyle = '#9a938a';
    g.fill();
    g.strokeStyle = '#2f2b27';
    g.lineWidth = 2;
    g.stroke();
  });
  // Red heat rising from the top of an endangered column (fades downwards).
  canvasTexture(scene, DANGER_KEY, 32, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(229,57,43,0.95)');
    grad.addColorStop(0.35, 'rgba(179,38,30,0.55)');
    grad.addColorStop(1, 'rgba(179,38,30,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 128);
  });
  // Jagged fracture spreading down from the wall's top lip.
  canvasTexture(scene, CRACK_KEY, 64, 64, (g) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const crack = (w: number, color: string): void => {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(30, 0);
      g.lineTo(26, 14);
      g.lineTo(34, 24);
      g.lineTo(28, 40);
      g.lineTo(33, 58);
      g.moveTo(26, 14);
      g.lineTo(12, 22);
      g.lineTo(6, 34);
      g.moveTo(34, 24);
      g.lineTo(50, 30);
      g.lineTo(56, 44);
      g.stroke();
    };
    crack(7, '#ffb199');
    crack(3.5, '#1a0d08');
  });
};
