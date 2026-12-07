// Procedural castle-siege textures, drawn once at boot with Canvas 2D (no image files).
// Each crest has a distinct colour AND a woodcut charge with its own silhouette (tower, boar head,
// crossed keys, oak leaf) so colour-blind players can tell them apart.

import type * as Phaser from 'phaser';
import {
  BONE,
  CHARGES,
  FIELDS,
  INK,
  OUTLINE,
  tileLayout,
  type Charge,
} from './charges';

export const TEX = 128;
/** Hand-inked variants per crest colour; a board tile picks one from its spawn position. */
export const TILE_VARIANTS = 4;
export const gemKey = (color: number, variant = 0): string =>
  variant > 0 ? `gem${color}-${variant}` : `gem${color}`;
/** Deterministic variant for a tile spawned at (x, y). */
export const tileVariant = (x: number, y: number): number =>
  (((Math.round(x) * 73856093) ^ (Math.round(y) * 19349663)) >>> 0) %
  TILE_VARIANTS;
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
  /** Every other drop column, a shade lighter than the courtyard. */
  lane: 0x37312c,
  mortar: 0x26221f,
  gold: 0xe5b22a,
  danger: 0xb3261e,
};

/** Crest field colours by tile type id; the charge on each is in charges.ts (tower, boar, keys, oak). */
export const CRESTS = FIELDS;

/** CSS hex for a crest colour (used by HUD text). */
export const crestCss = (color: number): string =>
  CRESTS[color]?.base ?? '#888888';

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

/** Woodcut charge: ink outline laid under a flat bone fill, then ink details and one shade stroke. */
const drawCharge = (
  g: CanvasRenderingContext2D,
  charge: Charge,
  field: string
): void => {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const part of charge.parts) {
    g.save();
    const at = part.at;
    if (at) {
      g.translate(at.x, at.y);
      g.rotate((at.r * Math.PI) / 180);
      g.scale(at.flip ? -at.s : at.s, at.s);
    }
    const k = at ? 1 / at.s : 1;
    const path = new Path2D(part.d);
    g.strokeStyle = INK;
    switch (part.kind) {
      case 'body':
        g.lineWidth = OUTLINE * 2 * k;
        g.stroke(path);
        g.fillStyle = BONE;
        g.fill(path);
        break;
      case 'hole':
        g.fillStyle = field;
        g.fill(path);
        g.lineWidth = 4 * k;
        g.stroke(path);
        break;
      case 'ink':
        g.fillStyle = INK;
        g.fill(path);
        break;
      case 'line':
        g.lineWidth = (part.w ?? 3.5) * k;
        g.stroke(path);
        break;
      case 'stem':
        g.lineWidth = 11 * k;
        g.stroke(path);
        g.strokeStyle = BONE;
        g.lineWidth = 4 * k;
        g.stroke(path);
        break;
    }
    g.restore();
  }
};

const drawCrestTile = (
  g: CanvasRenderingContext2D,
  color: number,
  seed: number
) => {
  // Flat enamel on a darker stone lip; edges and charge are slightly off, like a hand-inked tile.
  const field = FIELDS[color];
  const charge = CHARGES[color];
  if (!field || !charge) return;
  const t = tileLayout(seed);
  g.fillStyle = field.dark;
  g.fill(new Path2D(t.lip));
  g.fillStyle = field.base;
  g.fill(new Path2D(t.face));
  g.save();
  g.translate(t.dx, t.dy);
  g.translate(64, 64);
  g.rotate(t.rot);
  g.translate(-64, -64);
  drawCharge(g, charge, field.base);
  g.restore();
};

const drawStone = (g: CanvasRenderingContext2D): void => {
  // Irregular catapult boulder (fixed offsets so it is identical every boot).
  const offs = [
    0.95, 1.02, 0.9, 1.05, 0.97, 0.88, 1.0, 0.93, 1.04, 0.9, 0.98, 1.03,
  ];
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
  CRESTS.forEach((_, i) => {
    for (let v = 0; v < TILE_VARIANTS; v++)
      canvasTexture(scene, gemKey(i, v), TEX, TEX, (g) =>
        drawCrestTile(g, i, i * 101 + v * 7919 + 1)
      );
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
