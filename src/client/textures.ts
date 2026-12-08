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
/** Rock-breaking juice (baked once): a chunky boulder chip and a soft dust cloud. */
export const CHIP_KEY = 'rock-chip';
export const DUST_KEY = 'rock-dust';
/** Rival siege camp: trebuchet frame, its throwing arm (rotates on the pivot) and the tent with banner. */
export const ENGINE_KEY = 'engine';
export const ARM_KEY = 'engine-arm';
export const CAMP_KEY = 'camp';
/** Engine texture size and where the arm pivots on it (texture px). */
export const ENGINE_W = 160;
export const ENGINE_H = 150;
export const ENGINE_PIVOT = { x: 84, y: 34 };
/** Arm texture: pivot point and the long end's reach from it (texture px). */
export const ARM_W = 200;
export const ARM_H = 72;
export const ARM_PIVOT = { x: 56, y: 16 };
export const ARM_REACH = 120;
export const CAMP_W = 140;
export const CAMP_H = 110;
/** Landing mark painted on a column a queued boulder will hit. */
export const TARGET_KEY = 'target';
/** Swallowtail cloth, drawn white so it can be tinted (battle cries, the volley banner). */
export const BANNER_KEY = 'banner';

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
  /** Open air over the wall: washed parchment, a touch cooler than the sheet. */
  sky: 0xe4dfc8,
  /** Far ridge under the rival camp. */
  ridge: 0xcdbf98,
  /** Masonry behind the stacked crests (warm stone, dark enough for every crest to pop). */
  masonry: 0x6a5b49,
  masonryLight: 0x8d7b62,
  timber: 0x8a6238,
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

/** Inked timber: flat fill under a heavy ink outline. */
const timber = (g: CanvasRenderingContext2D, path: Path2D, fill = '#8a6238'): void => {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.stroke(path);
  g.fillStyle = fill;
  g.fill(path);
};

const rect = (x: number, y: number, w: number, h: number): Path2D => {
  const p = new Path2D();
  p.rect(x, y, w, h);
  return p;
};

const beam = (x0: number, y0: number, x1: number, y1: number, w: number): Path2D => {
  const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
  const dx = (Math.cos(a) * w) / 2;
  const dy = (Math.sin(a) * w) / 2;
  const p = new Path2D();
  p.moveTo(x0 + dx, y0 + dy);
  p.lineTo(x1 + dx, y1 + dy);
  p.lineTo(x1 - dx, y1 - dy);
  p.lineTo(x0 - dx, y0 - dy);
  p.closePath();
  return p;
};

/** Trebuchet frame (faces left): base on wheels, A-frame up to the pivot. */
const drawEngine = (g: CanvasRenderingContext2D): void => {
  const { x: px, y: py } = ENGINE_PIVOT;
  timber(g, beam(46, 124, px, py, 12));
  timber(g, beam(124, 124, px, py, 12));
  timber(g, beam(60, 92, 112, 92, 9));
  timber(g, rect(12, 118, 136, 14));
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  // Grain strokes on the base beam.
  g.beginPath();
  g.moveTo(22, 125);
  g.lineTo(60, 125);
  g.moveTo(92, 126);
  g.lineTo(136, 126);
  g.stroke();
  for (const wx of [34, 126]) {
    g.lineWidth = 6;
    g.beginPath();
    g.arc(wx, 136, 11, 0, Math.PI * 2);
    g.fillStyle = '#6b4a2a';
    g.fill();
    g.stroke();
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(wx - 8, 136);
    g.lineTo(wx + 8, 136);
    g.moveTo(wx, 128);
    g.lineTo(wx, 144);
    g.stroke();
  }
  g.beginPath();
  g.arc(px, py, 7, 0, Math.PI * 2);
  g.fillStyle = BONE;
  g.fill();
  g.lineWidth = 4;
  g.stroke();
};

/** Throwing arm: counterweight box on the short (left) end, sling and pouch on the long end. */
const drawArm = (g: CanvasRenderingContext2D): void => {
  const { x: px, y: py } = ARM_PIVOT;
  const tip = px + ARM_REACH;
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(tip, py);
  g.quadraticCurveTo(tip + 6, py + 20, tip - 4, py + 34);
  g.stroke();
  g.beginPath();
  g.ellipse(tip - 4, py + 38, 9, 6, 0, 0, Math.PI * 2);
  g.fillStyle = '#6b4a2a';
  g.fill();
  g.lineWidth = 3.5;
  g.stroke();
  timber(g, beam(14, py, tip, py, 9));
  // Counterweight: rope then an iron-banded box.
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(26, py);
  g.lineTo(26, py + 14);
  g.stroke();
  timber(g, rect(10, py + 14, 34, 34), '#5d5750');
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(10, py + 26);
  g.lineTo(44, py + 26);
  g.moveTo(10, py + 38);
  g.lineTo(44, py + 38);
  g.stroke();
  g.beginPath();
  g.arc(px, py, 5, 0, Math.PI * 2);
  g.fillStyle = BONE;
  g.fill();
  g.stroke();
};

/** Rival pavilion (red and bone stripes) beside a tall swallowtail banner. */
const drawCamp = (g: CanvasRenderingContext2D): void => {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  // Banner pole and flag.
  timber(g, rect(108, 6, 7, 102));
  const flag = new Path2D();
  flag.moveTo(115, 10);
  flag.lineTo(138, 14);
  flag.lineTo(128, 28);
  flag.lineTo(138, 42);
  flag.lineTo(115, 40);
  flag.closePath();
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.stroke(flag);
  g.fillStyle = '#c23a2f';
  g.fill(flag);
  g.lineWidth = 3;
  g.strokeStyle = BONE;
  g.beginPath();
  g.moveTo(118, 18);
  g.lineTo(126, 25);
  g.lineTo(118, 32);
  g.stroke();
  // Pavilion: cone roof over a drum wall, alternating stripes.
  const wall = new Path2D();
  wall.moveTo(8, 106);
  wall.lineTo(14, 64);
  wall.lineTo(86, 64);
  wall.lineTo(92, 106);
  wall.closePath();
  const roof = new Path2D();
  roof.moveTo(50, 22);
  roof.lineTo(94, 66);
  roof.lineTo(6, 66);
  roof.closePath();
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.stroke(wall);
  g.stroke(roof);
  g.fillStyle = BONE;
  g.fill(wall);
  g.fill(roof);
  g.save();
  g.clip(wall);
  g.fillStyle = '#c23a2f';
  for (let x = 8; x < 92; x += 24) g.fillRect(x, 60, 12, 50);
  g.restore();
  g.save();
  g.clip(roof);
  g.fillStyle = '#c23a2f';
  for (let i = 0; i < 4; i++) {
    const p = new Path2D();
    p.moveTo(50, 22);
    p.lineTo(6 + i * 24, 66);
    p.lineTo(18 + i * 24, 66);
    p.closePath();
    g.fill(p);
  }
  g.restore();
  g.lineWidth = 3.5;
  g.stroke(wall);
  g.stroke(roof);
  // Door flap and the finial pennant.
  g.fillStyle = INK;
  const door = new Path2D();
  door.moveTo(44, 106);
  door.lineTo(50, 78);
  door.lineTo(56, 106);
  door.closePath();
  g.fill(door);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(50, 22);
  g.lineTo(50, 8);
  g.stroke();
  g.fillStyle = '#c23a2f';
  const pen = new Path2D();
  pen.moveTo(50, 8);
  pen.lineTo(64, 12);
  pen.lineTo(50, 16);
  pen.closePath();
  g.fill(pen);
  g.stroke(pen);
};

/** Where a queued boulder will land: a red-inked ring with a cross. */
const drawTarget = (g: CanvasRenderingContext2D): void => {
  g.lineCap = 'round';
  const ring = (w: number, color: string): void => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.arc(32, 32, 22, 0, Math.PI * 2);
    g.moveTo(18, 18);
    g.lineTo(46, 46);
    g.moveTo(46, 18);
    g.lineTo(18, 46);
    g.stroke();
  };
  ring(10, INK);
  ring(5, '#d9372b');
};

/** Cloth banner with a swallowtail at each end, drawn white for tinting. */
const drawBanner = (g: CanvasRenderingContext2D): void => {
  const cloth = new Path2D();
  cloth.moveTo(4, 6);
  cloth.lineTo(252, 6);
  cloth.lineTo(232, 32);
  cloth.lineTo(252, 58);
  cloth.lineTo(4, 58);
  cloth.lineTo(24, 32);
  cloth.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.stroke(cloth);
  g.fillStyle = '#ffffff';
  g.fill(cloth);
  // Hems and two folds, lightly inked.
  g.strokeStyle = 'rgba(43,26,15,0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(30, 12);
  g.lineTo(226, 12);
  g.moveTo(30, 52);
  g.lineTo(226, 52);
  g.moveTo(88, 8);
  g.lineTo(84, 56);
  g.moveTo(170, 8);
  g.lineTo(174, 56);
  g.stroke();
};

export const createTextures = (scene: Phaser.Scene): void => {
  canvasTexture(scene, ENGINE_KEY, ENGINE_W, ENGINE_H, drawEngine);
  canvasTexture(scene, ARM_KEY, ARM_W, ARM_H, drawArm);
  canvasTexture(scene, CAMP_KEY, CAMP_W, CAMP_H, drawCamp);
  canvasTexture(scene, TARGET_KEY, 64, 64, drawTarget);
  canvasTexture(scene, BANNER_KEY, 256, 64, drawBanner);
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
  // A boulder chip: dark outline, stone face, one lit facet (reads as broken rock, not a spark).
  canvasTexture(scene, CHIP_KEY, 22, 22, (g) => {
    g.lineJoin = 'round';
    poly(g, [3, 9, 9, 3, 18, 5, 20, 14, 13, 20, 4, 17]);
    g.fillStyle = '#8c857c';
    g.fill();
    g.strokeStyle = '#2f2b27';
    g.lineWidth = 2.5;
    g.stroke();
    poly(g, [6, 9, 10, 5, 16, 7, 11, 11]);
    g.fillStyle = '#c2bbb0';
    g.fill();
  });
  // Dust cloud: three soft warm-grey lobes, drawn once and only scaled / faded at runtime.
  canvasTexture(scene, DUST_KEY, 64, 64, (g) => {
    const lobe = (x: number, y: number, r: number, a: number): void => {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(178,160,132,${a})`);
      grad.addColorStop(0.55, `rgba(150,133,108,${a * 0.65})`);
      grad.addColorStop(1, 'rgba(150,133,108,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    };
    lobe(24, 36, 20, 0.85);
    lobe(40, 34, 22, 0.8);
    lobe(32, 24, 18, 0.7);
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
