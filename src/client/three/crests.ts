// Heraldic crests as plain polygons in a unit box (x, y in -0.5..0.5, y up). The same outlines
// are extruded into 3D relief (wall blocks) and filled on Canvas 2D (HUD piece icons), so the
// board and the HUD always agree. Silhouettes differ with no colour at all: a notched tower,
// a boar head with ear and tusk, two crossed keys, a lobed oak leaf.

export type Pt = [number, number];
/** One filled outline with optional holes (holes strictly inside the outline). */
export type CrestPart = { outline: Pt[]; holes: Pt[][]; lift?: number };
export type Crest = { name: string; parts: CrestPart[] };

/** Field (block enamel) and relief colours per crest id. Same hues as the 2D game. */
export const CREST_COLORS: { field: number; dark: number; css: string; cssDark: string }[] = [
  { field: 0x2d62c4, dark: 0x173a7a, css: '#2d62c4', cssDark: '#173a7a' }, // tower
  { field: 0xc23a2f, dark: 0x7a1d16, css: '#c23a2f', cssDark: '#7a1d16' }, // boar
  { field: 0xd9a521, dark: 0x8a6510, css: '#d9a521', cssDark: '#8a6510' }, // keys
  { field: 0x2f9a58, dark: 0x175c32, css: '#2f9a58', cssDark: '#175c32' }, // oak
];
export const BONE = 0xf3e5c4;
export const BONE_CSS = '#f3e5c4';
export const INK_CSS = '#2b1a0f';

const circle = (cx: number, cy: number, r: number, n = 20, clockwise = false): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((clockwise ? -i : i) / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
};

const transform = (pts: Pt[], rot: number, s: number, dx = 0, dy = 0): Pt[] => {
  const c = Math.cos(rot);
  const si = Math.sin(rot);
  return pts.map(([x, y]) => [(x * c - y * si) * s + dx, (x * si + y * c) * s + dy]);
};

const tower: Crest = {
  name: 'Tower',
  parts: [
    {
      outline: [
        [-0.27, -0.43],
        [0.27, -0.43],
        [0.27, 0.16],
        [0.35, 0.16],
        [0.35, 0.43],
        [0.21, 0.43],
        [0.21, 0.32],
        [0.07, 0.32],
        [0.07, 0.43],
        [-0.07, 0.43],
        [-0.07, 0.32],
        [-0.21, 0.32],
        [-0.21, 0.43],
        [-0.35, 0.43],
        [-0.35, 0.16],
        [-0.27, 0.16],
      ],
      holes: [
        archGate(),
        // Arrow slit.
        [
          [-0.035, 0.02],
          [0.035, 0.02],
          [0.035, 0.2],
          [-0.035, 0.2],
        ],
      ],
    },
  ],
};

/** Arched gate hole for the tower: flat sill, straight jambs, round head. */
function archGate(): Pt[] {
  const pts: Pt[] = [
    [-0.1, -0.35],
    [0.1, -0.35],
    [0.1, -0.16],
  ];
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    pts.push([Math.cos(a) * 0.1, -0.16 + Math.sin(a) * 0.1]);
  }
  pts.push([-0.1, -0.16]);
  return pts;
}

const boar: Crest = {
  name: 'Boar',
  parts: [
    {
      outline: [
        [-0.47, 0.03],
        [-0.3, 0.1],
        [-0.12, 0.2],
        [0.0, 0.27],
        [0.06, 0.46],
        [0.16, 0.43],
        [0.21, 0.29],
        [0.28, 0.33],
        [0.32, 0.27],
        [0.38, 0.3],
        [0.41, 0.21],
        [0.47, 0.2],
        [0.44, 0.08],
        [0.46, -0.04],
        [0.4, -0.22],
        [0.26, -0.33],
        [0.06, -0.34],
        [-0.1, -0.27],
        [-0.21, -0.18],
        [-0.24, -0.08],
        [-0.33, 0.1],
        [-0.37, 0.0],
        [-0.31, -0.1],
        [-0.4, -0.11],
        [-0.47, -0.07],
      ],
      holes: [circle(-0.03, 0.09, 0.045, 12, true), circle(-0.43, -0.02, 0.022, 8, true)],
    },
  ],
};

const keyShape = (): CrestPart[] => {
  const bit: Pt[] = [
    [-0.035, 0.175],
    [0.035, 0.175],
    [0.035, -0.19],
    [0.14, -0.19],
    [0.14, -0.26],
    [0.08, -0.26],
    [0.08, -0.31],
    [0.14, -0.31],
    [0.14, -0.39],
    [0.035, -0.39],
    [0.035, -0.45],
    [-0.035, -0.45],
  ];
  const ring = circle(0, 0.3, 0.135, 22);
  const hole = circle(0, 0.3, 0.065, 14, true);
  return [
    { outline: bit, holes: [] },
    { outline: ring, holes: [hole] },
  ];
};

const keys: Crest = {
  name: 'Keys',
  parts: (() => {
    const out: CrestPart[] = [];
    const k = keyShape();
    for (const [i, rot] of [-0.68, 0.68].entries()) {
      for (const p of k) {
        out.push({
          outline: transform(p.outline, rot, 0.95, 0, -0.01),
          holes: p.holes.map((h) => transform(h, rot, 0.95, 0, -0.01)),
          lift: i * 0.03,
        });
      }
    }
    return out;
  })(),
};

const oakLeaf = (): Pt[] => {
  const right: Pt[] = [];
  const left: Pt[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const env = 0.26 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.75);
    const lobe = 0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 4.5));
    const w = env * lobe;
    const y = -0.34 + t * 0.78;
    right.push([w, y]);
    left.push([-w, y]);
  }
  const stem: Pt[] = [
    [-0.03, -0.34],
    [-0.035, -0.48],
    [0.035, -0.48],
    [0.03, -0.34],
  ];
  // Stem at the bottom, right edge up to the tip, then left edge back down.
  const pts: Pt[] = [...stem.slice(1, 3), ...right.slice(1), ...left.slice(1, -1).reverse()];
  return transform(pts, -0.38, 1, 0.02, 0);
};

const oak: Crest = {
  name: 'Oak',
  parts: [
    {
      outline: oakLeaf(),
      holes: [
        transform(
          [
            [-0.016, -0.26],
            [0.016, -0.26],
            [0.012, 0.3],
            [-0.012, 0.3],
          ],
          -0.38,
          1,
          0.02,
          0,
        ),
      ],
    },
  ],
};

export const CRESTS: Crest[] = [tower, boar, keys, oak];

/** Fills crest `id` on a 2D canvas centred at (cx, cy) with size `size` (px), bone on ink outline. */
export const drawCrest2D = (
  g: CanvasRenderingContext2D,
  id: number,
  cx: number,
  cy: number,
  size: number,
  fill = BONE_CSS,
  stroke = INK_CSS,
): void => {
  const crest = CRESTS[id];
  if (!crest) return;
  g.save();
  g.translate(cx, cy);
  g.scale(size, -size);
  g.lineJoin = 'round';
  for (const pass of [0, 1]) {
    for (const part of crest.parts) {
      g.beginPath();
      for (const poly of [part.outline, ...part.holes]) {
        poly.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
        g.closePath();
      }
      if (pass === 0) {
        g.strokeStyle = stroke;
        g.lineWidth = 0.07;
        g.stroke();
      } else {
        g.fillStyle = fill;
        g.fill('evenodd');
      }
    }
  }
  g.restore();
};
