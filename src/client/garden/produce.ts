// The four kinds of produce in the crates, told apart by shape and colour: blueberries (a cluster
// of round berries), a turnip (white bulb, magenta shoulders, two leaves), a carrot (a long orange
// spike with a leafy top) and a four-leaf clover (four heart leaves in a cross on a curved stem).
// Plus the fox's acorn.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PRODUCE = [
  { name: 'Blueberries', crate: 0x4f86e8, css: '#4f86e8', dark: '#2a54a8' },
  { name: 'Turnip', crate: 0xd65aa8, css: '#d65aa8', dark: '#94306e' },
  { name: 'Carrot', crate: 0xff8a2a, css: '#ff8a2a', dark: '#b8540c' },
  { name: 'Clover', crate: 0x5cc05a, css: '#5cc05a', dark: '#2f7d2e' },
] as const;

/**
 * Art for an engine crate kind. Days with three kinds (r3) show the four-leaf clover for kind 2
 * instead of the carrot (whose orange read like the lock lane). Display only: kinds, rules and
 * scoring are unchanged. The duel sets it for the day it plays.
 */
let threeKinds = false;
export const setCrateKinds = (colors: number): void => {
  threeKinds = colors === 3;
};
export const artKind = (kind: number): number => (threeKinds && kind === 2 ? 3 : kind);

type Part = { geo: THREE.BufferGeometry; color: number; pos?: [number, number, number]; scale?: [number, number, number]; rot?: [number, number, number] };

const build = (parts: Part[]): THREE.BufferGeometry => {
  const geos = parts.map(({ geo, color, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0] }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = (g.attributes.position as THREE.BufferAttribute).count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const m = mergeGeometries(geos, false);
  if (!m) throw new Error('produce merge');
  return m;
};

const ball = (d = 1): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, d);
const LEAF = 0x3e9e3a;
const LEAF_LIGHT = 0x7fd35a;

/** Produce model for kind `id`, sized to sit on a crate's front face (centre at z = 0). */
export const produceGeometry = (id: number): THREE.BufferGeometry => {
  switch (id) {
    case 0:
      return build([
        { geo: ball(1), color: 0x4f7fe0, pos: [-0.14, -0.08, 0], scale: [0.16, 0.16, 0.13] },
        { geo: ball(1), color: 0x3d6ad0, pos: [0.15, -0.1, 0], scale: [0.16, 0.16, 0.13] },
        { geo: ball(1), color: 0x5a8ff0, pos: [0, 0.15, 0.02], scale: [0.17, 0.17, 0.14] },
        { geo: ball(0), color: 0x24305e, pos: [-0.14, -0.06, 0.12], scale: [0.04, 0.04, 0.03] },
        { geo: ball(0), color: 0x24305e, pos: [0.15, -0.08, 0.12], scale: [0.04, 0.04, 0.03] },
        { geo: ball(0), color: 0x24305e, pos: [0, 0.17, 0.15], scale: [0.04, 0.04, 0.03] },
        { geo: ball(0), color: LEAF, pos: [0.12, 0.3, 0], scale: [0.1, 0.04, 0.05], rot: [0, 0, 0.5] },
      ]);
    case 1:
      return build([
        { geo: ball(2), color: 0xfff6ee, pos: [0, -0.06, 0], scale: [0.25, 0.23, 0.2] },
        { geo: ball(2), color: 0xd65aa8, pos: [0, 0.07, 0], scale: [0.235, 0.13, 0.19] },
        { geo: new THREE.ConeGeometry(0.05, 0.16, 6), color: 0xfff6ee, pos: [0, -0.33, 0], rot: [Math.PI, 0, 0] },
        { geo: ball(1), color: LEAF, pos: [-0.09, 0.3, 0], scale: [0.07, 0.14, 0.04], rot: [0, 0, 0.45] },
        { geo: ball(1), color: LEAF_LIGHT, pos: [0.09, 0.31, 0], scale: [0.07, 0.15, 0.04], rot: [0, 0, -0.45] },
      ]);
    case 2:
      // A fat deep-orange spike with dark ridges: it has to stand out on the light orange face.
      return build([
        { geo: new THREE.ConeGeometry(0.19, 0.64, 8), color: 0xf06a10, pos: [0, -0.06, 0], rot: [0, 0, Math.PI + 0.5] },
        { geo: new THREE.TorusGeometry(0.12, 0.02, 4, 10), color: 0xa84506, pos: [-0.04, 0.03, 0.03], rot: [0, 0, 0.5] },
        { geo: new THREE.TorusGeometry(0.07, 0.018, 4, 10), color: 0xa84506, pos: [-0.12, -0.12, 0.03], rot: [0, 0, 0.5] },
        { geo: ball(1), color: LEAF, pos: [0.15, 0.28, 0], scale: [0.06, 0.15, 0.05], rot: [0, 0, -0.1] },
        { geo: ball(1), color: LEAF_LIGHT, pos: [0.23, 0.24, 0], scale: [0.06, 0.14, 0.05], rot: [0, 0, -0.8] },
        { geo: ball(1), color: LEAF, pos: [0.07, 0.25, 0], scale: [0.06, 0.13, 0.05], rot: [0, 0, 0.6] },
      ]);
    default: {
      // Four-leaf clover: four puffy heart leaves in an X, each with a pale cream heart inside, and
      // a short curved stem between the two lower leaves.
      const leaf = new THREE.ExtrudeGeometry(heartShape(), { depth: 4, bevelEnabled: true, bevelThickness: 3, bevelSize: 2, bevelSegments: 2, curveSegments: 8 });
      const parts: Part[] = [
        { geo: new THREE.TorusGeometry(1, 0.032, 5, 16, 0.46), color: 0x2f8a2c, pos: [1, 0, -0.02], rot: [0, 0, Math.PI] },
      ];
      for (const a of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
        parts.push({ geo: leaf, color: 0x46b041, scale: [0.0105, 0.0105, 0.01], rot: [0, 0, a] });
        parts.push({ geo: leaf, color: 0xeaf8cf, pos: [Math.sin(-a) * 0.07, Math.cos(a) * 0.07, 0.04], scale: [0.0045, 0.0045, 0.006], rot: [0, 0, a] });
      }
      parts.push({ geo: ball(1), color: 0x2f8a2c, pos: [0, 0, 0.05], scale: [0.035, 0.035, 0.03] });
      return build(parts);
    }
  }
};

/** One clover leaf (a heart), tip at the origin pointing down, lobes up; about 34 x 31 units. */
const heartShape = (): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(-5, 5, -17, 9, -17, 20);
  s.bezierCurveTo(-17, 29, -6, 31, 0, 23);
  s.bezierCurveTo(6, 31, 17, 29, 17, 20);
  s.bezierCurveTo(17, 9, 5, 5, 0, 0);
  return s;
};

/**
 * The fox's acorn (about 1.2 tall at scale 1, centre near the origin): a glossy amber nut with a
 * pointed tip under a wide dark-chocolate cap with a rolled lip and knobbly scales, and a stalk.
 * Bright and warm against the sky, two clear values against the planter wood and soil.
 */
export const acornGeometry = (): THREE.BufferGeometry => {
  // Nut: a lathe egg, pointed at the bottom; vertex colours from a lit amber top to a deeper base.
  const profile = [
    [0.0, -0.66],
    [0.07, -0.6],
    [0.18, -0.5],
    [0.3, -0.34],
    [0.38, -0.16],
    [0.41, 0.0],
    [0.4, 0.12],
    [0.3, 0.2],
    [0.0, 0.22],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  let nut: THREE.BufferGeometry = new THREE.LatheGeometry(profile, 16);
  nut = nut.toNonIndexed();
  nut.deleteAttribute('uv');
  nut.computeVertexNormals();
  const np = nut.attributes.position as THREE.BufferAttribute;
  const nc = new Float32Array(np.count * 3);
  const top = new THREE.Color(0xffc25a);
  const base = new THREE.Color(0xd9822a);
  const shine = new THREE.Color(0xffe6a8);
  const c = new THREE.Color();
  for (let i = 0; i < np.count; i++) {
    const y = np.getY(i);
    const x = np.getX(i);
    const z = np.getZ(i);
    c.copy(base).lerp(top, Math.min(1, Math.max(0, (y + 0.55) / 0.6)));
    // A soft vertical highlight on the front-left of the nut.
    const a = Math.atan2(z, x);
    if (Math.abs(a - 2.2) < 0.35 && y > -0.4 && y < 0.05) c.lerp(shine, 0.6);
    nc.set([c.r, c.g, c.b], i * 3);
  }
  nut.setAttribute('color', new THREE.BufferAttribute(nc, 3));
  const CAP = 0x5e3418;
  const SCALE = 0x8a5228;
  const parts: Part[] = [
    { geo: new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: CAP, pos: [0, 0.12, 0], scale: [1, 0.62, 1] },
    { geo: new THREE.TorusGeometry(0.47, 0.065, 6, 18), color: SCALE, pos: [0, 0.13, 0], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.045, 0.06, 0.24, 6), color: 0x3e2210, pos: [0, 0.52, 0], rot: [0, 0, 0.25] },
  ];
  // Knobbly scales: two rings of small bumps on the cap.
  for (const [r, y, n] of [
    [0.4, 0.24, 9],
    [0.24, 0.36, 6],
  ] as const)
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2 + (y > 0.3 ? 0.3 : 0);
      parts.push({ geo: ball(0), color: SCALE, pos: [Math.cos(t) * r, y, Math.sin(t) * r], scale: [0.06, 0.04, 0.06] });
    }
  const rest = build(parts);
  const m = mergeGeometries([nut, rest], false);
  if (!m) throw new Error('acorn merge');
  return m;
};

/** Crate texture: light planks, a darker frame and corner nails (tinted per kind by instance colour). */
export const crateTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4e4d0';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(120, 70, 30, 0.45)';
  g.lineWidth = 3;
  for (const y of [42, 86]) {
    g.beginPath();
    g.moveTo(14, y);
    g.lineTo(114, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(120, 70, 30, 0.18)';
  g.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.moveTo(14, 20 + i * 11);
    g.bezierCurveTo(50, 18 + i * 11, 80, 24 + i * 11, 114, 20 + i * 11);
    g.stroke();
  }
  // A light frame round a slightly deeper face: each crate reads as its own box, in two values
  // of its colour, against the soil and its neighbours.
  g.fillStyle = '#fffbf4';
  g.fillRect(0, 0, 128, 14);
  g.fillRect(0, 114, 128, 14);
  g.fillRect(0, 0, 14, 128);
  g.fillRect(114, 0, 14, 128);
  g.fillStyle = '#6a4020';
  for (const [x, y] of [
    [7, 7],
    [121, 7],
    [7, 121],
    [121, 121],
  ])
    g.fillRect(x! - 3, y! - 3, 6, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** One clover leaf as SVG path data (tip at 0,0, lobes up; about 34 x 31): HUD icons and tiles. */
export const CLOVER_LEAF = 'M0 0C-5 -5 -17 -9 -17 -20C-17 -29 -6 -31 0 -23C6 -31 17 -29 17 -20C17 -9 5 -5 0 0Z';

/** Hex colour `hex` darkened (k < 1) or lightened toward white (k > 1). */
const shade = (hex: string, k: number): string => {
  const c = new THREE.Color(hex);
  if (k <= 1) c.multiplyScalar(k);
  else c.lerp(new THREE.Color(0xffffff), k - 1);
  return `#${c.getHexString()}`;
};

/**
 * 2D icon of kind `id` for the HUD, drawn like the feed card's tiles: a rounded crate in the kind's
 * colour with corner nails and an ink outline, a cream panel, and the produce (same shapes as
 * produceGeometry, ink-outlined) on it.
 */
export const drawProduceIcon = (g: CanvasRenderingContext2D, id: number, size: number): void => {
  const k = PRODUCE[id];
  g.clearRect(0, 0, size, size);
  if (!k) return;
  const s = size / 100;
  const ink = '#4a2c17';
  g.save();
  g.scale(s, s);
  // Crate body with an ink outline and a lit face.
  g.fillStyle = ink;
  g.beginPath();
  g.roundRect(3, 3, 94, 94, 18);
  g.fill();
  g.fillStyle = shade(k.css, 0.86);
  g.beginPath();
  g.roundRect(8, 8, 84, 84, 14);
  g.fill();
  // A cream panel like the feed card's tiles: every produce reads on it, whatever the crate colour.
  g.fillStyle = '#fff8e8';
  g.beginPath();
  g.roundRect(16, 15, 68, 70, 10);
  g.fill();
  g.fillStyle = '#6a4020';
  for (const [x, y] of [
    [13, 13],
    [87, 13],
    [13, 87],
    [87, 87],
  ])
    g.fillRect(x! - 2.5, y! - 2.5, 5, 5);
  const blob = (x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.stroke();
  };
  if (id === 0) {
    blob(39, 58, 13, 13, '#4f7fe0');
    blob(62, 59, 13, 13, '#3d6ad0');
    blob(50, 38, 14, 14, '#5a8ff0');
    for (const [x, y] of [
      [39, 56],
      [62, 57],
      [50, 36],
    ])
      blob(x!, y!, 3, 3, '#24305e');
    blob(61, 26, 8, 3.5, '#3e9e3a', -0.5);
  } else if (id === 1) {
    blob(43, 28, 5, 11, '#3e9e3a', -0.45);
    blob(57, 28, 5, 11, '#7fd35a', 0.45);
    g.fillStyle = '#fff6ee';
    g.beginPath();
    g.moveTo(50, 78);
    g.lineTo(44, 66);
    g.lineTo(56, 66);
    g.closePath();
    g.fill();
    blob(50, 54, 19, 16, '#fff6ee');
    g.fillStyle = '#d65aa8';
    g.beginPath();
    g.ellipse(50, 50, 18.5, 11, 0, Math.PI, 0);
    g.fill();
  } else if (id === 2) {
    blob(56, 27, 4.5, 10, '#3e9e3a', -0.1);
    blob(65, 29, 4.5, 10, '#7fd35a', -0.8);
    blob(48, 29, 4.5, 9, '#3e9e3a', 0.6);
    g.fillStyle = '#f06a10';
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(44, 33);
    g.lineTo(70, 43);
    g.lineTo(33, 81);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = '#a84506';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(49, 46);
    g.lineTo(55, 50);
    g.moveTo(44, 58);
    g.lineTo(49, 62);
    g.stroke();
  } else {
    // Four-leaf clover: four heart leaves in an X on a short curved stem (same leaf as the tiles).
    g.strokeStyle = '#2b7a2a';
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(50, 50);
    g.quadraticCurveTo(51, 70, 62, 82);
    g.stroke();
    const leaf = new Path2D(CLOVER_LEAF);
    g.lineJoin = 'round';
    g.lineWidth = 3.5;
    for (const a of [45, 135, 225, 315]) {
      g.save();
      g.translate(50, 48);
      g.rotate((a * Math.PI) / 180);
      g.scale(0.92, 0.92);
      g.fillStyle = '#7fd35a';
      g.fill(leaf);
      g.stroke(leaf);
      g.restore();
    }
  }
  g.restore();
};
