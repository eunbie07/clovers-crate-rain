// Heraldic charges for the four crest colours, drawn as woodcut marks: a thick brown ink
// outline, flat bone fill, one shade stroke. Stored as SVG path data so the Phaser textures
// (Canvas Path2D) and the inline SVG sprites in game.html / splash.html share one drawing.
// After editing, regenerate the HTML sprites: node --experimental-strip-types tools/crest-sprites.ts
//
// Silhouettes are chosen to differ with no colour at all: an upright notched block (tower),
// a sideways head with ear and tusk (boar), an X with rings (keys), a leaning lobed leaf (oak).

export const INK = '#2b1a0f';
export const BONE = '#f3e5c4';
/** Enamel field per crest colour: lip (dark) and face (base). Index = tile type id. */
export const FIELDS: { base: string; dark: string }[] = [
  { base: '#2d62c4', dark: '#173a7a' }, // tower
  { base: '#c23a2f', dark: '#7a1d16' }, // boar
  { base: '#d9a521', dark: '#8a6510' }, // keys
  { base: '#2f9a58', dark: '#175c32' }, // oak
];
/** Visible outline width in 128px tile units (the stroke is drawn at twice this under the fill). */
export const OUTLINE = 6;

type Pt = [number, number];
/** translate(x, y) rotate(r deg) scale(s), optionally mirrored. */
export type Place = {
  x: number;
  y: number;
  r: number;
  s: number;
  flip?: boolean;
};
export type Part = {
  /** body: outlined bone shape. hole: outlined cut-out showing the field. ink: solid ink. line/stem: ink strokes. */
  kind: 'body' | 'hole' | 'ink' | 'line' | 'stem';
  d: string;
  w?: number;
  at?: Place;
};
export type Charge = { name: string; parts: Part[] };

/** Small seeded PRNG (mulberry32) so every boot draws the same hand. */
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

const n = (v: number): string => String(Math.round(v * 10) / 10);

/** Nudges every coordinate by up to `amp` (paths use only absolute M/L/Q/C/Z, so every number is a coordinate). */
const hand = (d: string, rand: () => number, amp: number): string =>
  d.replace(/-?\d+(\.\d+)?/g, (m) => n(Number(m) + (rand() * 2 - 1) * amp));

const circle = (cx: number, cy: number, r: number): string => {
  const k = r * 0.5523;
  return (
    `M${n(cx + r)} ${n(cy)}C${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)}` +
    `C${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)}` +
    `C${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)}` +
    `C${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)}Z`
  );
};

/** Rounded lobes between sinuses: [sinus, lobeTip, sinus, lobeTip, ..., sinus]. Each lobe passes through its tip. */
const lobes = (pts: Pt[]): string => {
  const first = pts[0] ?? [0, 0];
  let d = `M${n(first[0])} ${n(first[1])}`;
  for (let i = 1; i + 1 < pts.length; i += 2) {
    const a = pts[i - 1] ?? first;
    const l = pts[i] ?? first;
    const b = pts[i + 1] ?? first;
    const tx = (b[0] - a[0]) * 0.42;
    const ty = (b[1] - a[1]) * 0.42;
    const ox = (l[0] - (a[0] + b[0]) / 2) * 0.33;
    const oy = (l[1] - (a[1] + b[1]) / 2) * 0.33;
    d += `C${n(l[0] - tx + ox)} ${n(l[1] - ty + oy)} ${n(l[0] + tx + ox)} ${n(l[1] + ty + oy)} ${n(b[0])} ${n(b[1])}`;
  }
  return d;
};

const tower = (): Part[] => [
  {
    kind: 'body',
    d: 'M37 107L41 53L34 49L34 21L46 21L46 35L58 35L58 20L70 20L70 35L82 35L82 21L94 22L94 49L87 53L92 107Z',
  },
  { kind: 'ink', d: 'M56 108L56 92Q56 81 64 80Q72 81 72 92L72 108Z' },
  { kind: 'ink', d: 'M61 57L67 57L67 70L61 70Z' },
  { kind: 'line', w: 3.5, d: 'M81 58L84 100' },
];

const boar = (): Part[] => [
  {
    kind: 'body',
    d:
      'M16 58Q40 54 57 40L66 34L74 17L86 33L91 33L95 26L99 35L104 30L105 41L112 48L103 55L111 63' +
      'L102 69L109 78L99 83L104 94Q86 98 72 95Q60 93 50 86L33 80L16 75Z',
  },
  { kind: 'line', w: 3.5, d: 'M22 60L22 73' },
  { kind: 'line', w: 3.5, d: 'M17 74Q30 78 44 83' },
  { kind: 'body', d: 'M31 84Q29 62 47 49Q37 66 42 84Z' },
  { kind: 'ink', d: circle(57, 51, 3.8) },
  { kind: 'line', w: 3.5, d: 'M71 88Q84 78 82 60' },
];

// One key, upright, wards at the top, centred near (0, 0).
const KEY_BODY =
  'M-6 -46L6 -46L7 23L-6 24Z' +
  'M5 -46L20 -45L20 -37L13 -37L13 -31L21 -30L20 -22L5 -23Z' +
  circle(0, 37, 16);
const keys = (): Part[] => [
  { kind: 'body', d: KEY_BODY, at: { x: 64, y: 62, r: 40, s: 0.92 } },
  { kind: 'hole', d: circle(0, 37, 6.5), at: { x: 64, y: 62, r: 40, s: 0.92 } },
  {
    kind: 'body',
    d: KEY_BODY,
    at: { x: 65, y: 63, r: -42, s: 0.92, flip: true },
  },
  {
    kind: 'hole',
    d: circle(0, 37, 6.5),
    at: { x: 65, y: 63, r: -42, s: 0.92, flip: true },
  },
  {
    kind: 'line',
    w: 3.5,
    d: 'M2 -40L3 6',
    at: { x: 65, y: 63, r: -42, s: 0.92, flip: true },
  },
];

const LEAF_AT: Place = { x: 63, y: 60, r: 32, s: 1.08 };
const oak = (): Part[] => [
  { kind: 'stem', d: 'M0 28Q1 44 -6 52', at: LEAF_AT },
  {
    kind: 'body',
    d:
      lobes([
        [5, 33],
        [25, 21],
        [8, 7],
        [30, -4],
        [8, -15],
        [25, -27],
        [7, -31],
        [0, -50],
        [-7, -30],
        [-24, -24],
        [-8, -14],
        [-30, -2],
        [-7, 8],
        [-24, 22],
        [-5, 33],
      ]) + 'Z',
    at: LEAF_AT,
  },
  { kind: 'line', w: 3.5, d: 'M0 30Q4 -2 1 -38', at: LEAF_AT },
];

const RAW: [string, () => Part[]][] = [
  ['tower', tower],
  ['boar', boar],
  ['keys', keys],
  ['oak', oak],
];

/** Charges by crest colour index, each with its own seeded hand-wobble. */
export const CHARGES: Charge[] = RAW.map(([name, make], i) => {
  const rand = seeded(0x51ed + i * 977);
  return {
    name,
    parts: make().map((p) => ({
      ...p,
      d: hand(p.d, rand, p.kind === 'hole' || p.kind === 'ink' ? 0.5 : 1.1),
    })),
  };
});

/** Rounded rect traced by hand: the outline drifts up to `amp` px, smoothed through midpoints. */
export const wobblyRectPath = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  amp: number,
  rand: () => number
): string => {
  const pts: Pt[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const k = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
    for (let i = 0; i < k; i++)
      pts.push([x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k]);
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
  const j = pts.map(([px, py]): Pt => [
    px + (rand() * 2 - 1) * amp,
    py + (rand() * 2 - 1) * amp,
  ]);
  const mid = (i: number): Pt => {
    const p = j[i % j.length] ?? [0, 0];
    const q = j[(i + 1) % j.length] ?? [0, 0];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  };
  const m0 = mid(0);
  let d = `M${n(m0[0])} ${n(m0[1])}`;
  for (let i = 1; i <= j.length; i++) {
    const p = j[i % j.length] ?? [0, 0];
    const m = mid(i);
    d += `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}`;
  }
  return d + 'Z';
};

/** Tile face for crest `i`: seeded lip + face outlines and the charge's offset/tilt, shared by canvas and SVG. */
export const tileLayout = (
  seed: number
): { lip: string; face: string; dx: number; dy: number; rot: number } => {
  const rand = seeded(seed);
  const lip = wobblyRectPath(4, 4, 120, 120, 20, 2.5, rand);
  const face = wobblyRectPath(10, 8, 108, 106, 16, 2, rand);
  return {
    lip,
    face,
    dx: (rand() * 2 - 1) * 2,
    dy: (rand() * 2 - 1) * 2,
    rot: (rand() * 2 - 1) * 0.04,
  };
};

/** Inline-SVG markup for one charge (used to build the HTML sprites). `field` fills key-bow holes. */
export const chargeSvg = (c: Charge, field: string): string =>
  c.parts
    .map((p) => {
      const at = p.at;
      const tf = at
        ? ` transform="translate(${n(at.x)} ${n(at.y)}) rotate(${n(at.r)}) scale(${at.flip ? -at.s : at.s} ${at.s})"`
        : '';
      const sw = (w: number): string => n(at ? w / at.s : w);
      switch (p.kind) {
        case 'body':
          return `<path d="${p.d}"${tf} fill="${BONE}" stroke="${INK}" stroke-width="${sw(OUTLINE * 2)}" stroke-linejoin="round" paint-order="stroke" />`;
        case 'hole':
          return `<path d="${p.d}"${tf} fill="${field}" stroke="${INK}" stroke-width="${sw(4)}" />`;
        case 'ink':
          return `<path d="${p.d}"${tf} fill="${INK}" />`;
        case 'line':
          return `<path d="${p.d}"${tf} fill="none" stroke="${INK}" stroke-width="${sw(p.w ?? 3.5)}" stroke-linecap="round" />`;
        case 'stem':
          return (
            `<path d="${p.d}"${tf} fill="none" stroke="${INK}" stroke-width="${sw(11)}" stroke-linecap="round" />` +
            `<path d="${p.d}"${tf} fill="none" stroke="${BONE}" stroke-width="${sw(4)}" stroke-linecap="round" />`
          );
      }
    })
    .join('');
