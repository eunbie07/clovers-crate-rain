// Rabbit Run: Clover, the rabbit inside the planter on top of the stack, plus the target rings for
// homing boulders and the shadow of the crate committed to his column.
// Low-poly flat-shaded parts with baked vertex colours, merged per moving bone (body, head, eyes,
// each ear), garden dungarees, and pooled stars and rings. Display only: the run logic lives in
// src/rabbit/run.ts and is fed in through `update`.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROWS } from './bed';
import { inkMaterial, outlineGeometry, toon } from './toon';
import { CHARACTER_STYLE } from './style';
import { type Blob, type Skin, buildSkin, skinMesh, ss } from './skin';
import { type Face, clay, eyeMaterial, eyes as eyeGeo, faceClay, faceTexture, merged as mergeMochi, mouthGeo, noseMouth, part as mochiPart, tintOutline, zone } from './mochi';

const MOCHI = CHARACTER_STYLE === 'mochi';
/** Mochi Clover: head (with the face) and the thin outline tint. */
const CLOVER_FACE: Face = {
  head: { c: [0, 0.46, 0.01], r: [0.3, 0.205, 0.223] },
  eyeLon: 23,
  eyeLat: 3,
  eye: [0.042, 0.053],
  noseLat: -13,
  nose: [0.02, 0.015, 0.016],
  noseColor: 0xf08496,
  mouthLat: -23,
  mouth: 0.012,
  ink: 0x6a3a30,
  iris: 0x7a4024,
};
const CLOVER_LINE = 0xc8b2a4;

/** Clover's bib: blue cotton, a dashed cream stitch line round the edge, a cream four-leaf clover (lower half of the canvas). */
const bibTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (!g) return t;
  g.fillStyle = '#6fb0f0';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#fff4dc';
  g.lineWidth = 3.5;
  g.setLineDash([7, 5]);
  g.beginPath();
  g.arc(64, 64, 52, 0.12, Math.PI - 0.12);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#fff4dc';
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    g.beginPath();
    g.arc(64 + Math.cos(a) * 9, 90 + Math.sin(a) * 9, 9, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 3;
  g.strokeStyle = '#fff4dc';
  g.beginPath();
  g.moveTo(64, 92);
  g.quadraticCurveTo(66, 104, 72, 110);
  g.stroke();
  t.needsUpdate = true;
  return t;
};

let cloverSkinCache: Skin | null = null;
/** Clover's clay skin (root space, built once and shared): body, head, paws, feet, tail, ear roots. */
const cloverSkin = (white: number, belly: number): Skin => {
  if (cloverSkinCache) return cloverSkinCache;
  const W = new THREE.Color(white);
  const B = new THREE.Color(belly);
  const CHIN = new THREE.Color(0xe9c7ac);
  const BLUSH = new THREE.Color(0xf7a0a8);
  const h = CLOVER_FACE.head;
  // Faintly warmer under the chin, a strong soft blush low on each cheek.
  const head = (u: THREE.Vector3, out: THREE.Color): void => {
    out.copy(W).lerp(CHIN, ss(0.25, 0.95, -u.y) * 0.24);
    const bl = Math.exp(-((Math.abs(u.x) - 0.67) ** 2 / 0.031 + (u.y + 0.26) ** 2 / 0.043)) * ss(0.15, 0.55, u.z);
    out.lerp(BLUSH, bl * 0.75);
  };
  const blobs: Blob[] = [
    { c: [0, 0.205, -0.013], r: [0.205, 0.196, 0.169], taper: 0.14, k: 0.01, paint: (u, out) => out.copy(W).lerp(B, ss(0.35, 0.8, u.z - 0.1 * u.y)) },
    { c: h.c, r: h.r, taper: 0.16, k: 0.06, bone: 1, paint: head },
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.184, 0.229, 0.113], r: [0.062, 0.071, 0.068], k: 0.03, paint: white })),
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.107, 0.042, 0.101], r: [0.073, 0.045, 0.086], k: 0.035, paint: white })),
    { c: [0, 0.116, -0.172], r: [0.071, 0.071, 0.068], k: 0.03, paint: white },
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.1, 0.615, -0.015], r: [0.062, 0.05, 0.045], k: 0.04, bone: 1, paint: white })),
  ];
  cloverSkinCache = buildSkin(blobs, 46, 0.012, 0.02, 0.006);
  return cloverSkinCache;
};

export const RABBIT_NAME = 'Clover';
/** Clover stands on the crates, in their middle plane. */
export const RABBIT_Z = 0;
/** Model scale: big enough to read at a glance next to the crest blocks. */
const SCALE = 1.7;
/** Where the next crate waits: at the top of the planter, just over the knock-out ribbon. */
export const HOVER_Y = ROWS + 1.9;
/** Highest he stands (the planter's top rail; only an overflowed stack goes higher). */
const STAND_MAX = ROWS + 0.9;
/** Height of the rabbit model (ears up), for clearance. */
export const RABBIT_H = 1.35;

const FUR = 0xf2e2cc;
const FUR_DARK = 0xd9bc98;
const CREAM = 0xfffaf0;
const PINK = 0xe89aa4;
const INK = 0x1d1410;

/** One coloured, non-indexed part for merging (position, normal, color). */
const part = (geo: THREE.BufferGeometry, color: number, pos: [number, number, number], scale: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry => {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  // Balls get smooth ellipsoid normals (soft toon bands instead of flat facets).
  const round = geo.type === 'IcosahedronGeometry';
  if (round) g.setAttribute('normal', (g.attributes.position as THREE.BufferAttribute).clone());
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
  if (!round) g.computeVertexNormals();
  const n = (g.attributes.position as THREE.BufferAttribute).count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
};

const merged = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('rabbit merge failed');
  return g;
};

/** Unit ball; one subdivision finer than `detail` so silhouettes read round, not faceted. */
const ball = (detail = 1): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, detail + 1);

/** Dungarees: sky-blue cotton, a front pocket with a stitched carrot, yellow buttons. */
const tabardTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6fb6ff';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.setLineDash([6, 5]);
  g.lineWidth = 3;
  g.strokeRect(96, 36, 64, 52);
  g.setLineDash([]);
  g.fillStyle = '#ff8a2a';
  g.beginPath();
  g.moveTo(118, 50);
  g.lineTo(140, 56);
  g.lineTo(122, 80);
  g.closePath();
  g.fill();
  g.fillStyle = '#3e9e3a';
  g.fillRect(114, 44, 6, 8);
  g.fillStyle = '#ffd23a';
  for (const x of [84, 172]) {
    g.beginPath();
    g.arc(x, 20, 9, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Acorn landing mark: a soft brown shadow with a dashed gold rim (no crosshair, nothing on his body). */
const ringTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 54);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.75, 'rgba(255,255,255,0.3)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 7;
  g.setLineDash([14, 9]);
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Acorn mark colours: following him, and locked. */
const MARK_TRACK = 0xe0a040;
const MARK_LOCK = 0xff8a10;

const blobTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

const starGeometry = (): THREE.BufferGeometry => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.075 : 0.032;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
  g.translate(0, 0, -0.0125);
  return g;
};

/** What the run looks like this frame, for the rabbit's body language. */
export type RabbitView = {
  /** Position in columns (fractional while running). */
  x: number;
  /** Stack surface (world y) under the column behind him and the one ahead (equal when standing). */
  ya: number;
  yb: number;
  dir: -1 | 0 | 1;
  stunned: boolean;
  /** 0..1: something is locked or falling onto his column. */
  threat: number;
  /** 0..1: how much he looks up at what hangs over him. */
  look: number;
  /** World x of what he looks at. */
  lookX: number;
  /** The last ten seconds of the run (determined brows). */
  final?: boolean;
};

export type RingView = { col: number; y: number; locked: boolean; n: number; urgency: number };

export class Rabbit {
  readonly group = new THREE.Group();
  private root = new THREE.Group();
  private bodyPivot = new THREE.Bone();
  private headPivot = new THREE.Bone();
  private eyes: THREE.Mesh;
  private ears: { pivot: THREE.Group; a: number; v: number; side: number }[] = [];
  private stars: THREE.InstancedMesh;
  private rings: THREE.Mesh[] = [];
  private ringMats: THREE.MeshBasicMaterial[] = [];
  private shadow: THREE.Mesh;
  private crestShadow: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private yaw = 0;
  private lastHop = 0;
  private prevY = 0;
  private baseY = 0;
  private fallV = 0;
  private prevVy = 0;
  private squashT = -10;
  private bonkT = -10;
  private danceT = -10;
  private closeT = -10;
  private blinkT = 0;
  private result: 'none' | 'win' | 'lose' = 'none';
  private reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  /** World point over his head (for the speech bubble). */
  headTop(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.root.position.x, this.root.position.y + 1.75, RABBIT_Z);
  }

  /** Visual x (world) of the rabbit, read by the camera-side callouts and the crest pose. */
  worldX = 0;
  /** Visual y (world) of his feet. */
  worldY = 0;

  constructor() {
    if (MOCHI) this.eyes = this.buildMochi();
    else this.eyes = this.buildClassic();
    this.root.add(this.bodyPivot);
    this.finish();
  }

  /** Eye states of the mochi look (null in classic): one visible at a time. */
  private eyeSet: { open: THREE.Mesh; closed: THREE.Mesh; wink: THREE.Mesh; swirl: THREE.Mesh; brows: THREE.Mesh } | null = null;
  /** Mochi mouths: the resting "w" (null on the parts fallback), open smile, surprised "o". */
  private mouths: { w: THREE.Object3D | null; open: THREE.Mesh; o: THREE.Mesh } | null = null;
  private smileT = -10;
  private winkT = -10;

  /**
   * Mochi Clover: one big round head (face low on it) on a small plump body, long soft ears with
   * pink inner, tiny paws, a round tail, a blue scarf and bib. Five moving meshes plus the eye states.
   */
  private buildMochi(): THREE.Mesh {
    const mat = clay();
    const line = 0.006;
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      o.add(tintOutline(g, line, CLOVER_LINE));
      return o;
    };
    const WHITE = 0xfbf4ec;
    const BELLY = 0xfffdf8;
    const BLUE = 0x6fb0f0;
    // Head pivot at the neck line; the face (eyes, nose, mouth) is head-relative.
    this.headPivot.position.set(0, 0.26, 0);
    this.bodyPivot.add(this.headPivot);
    this.root.add(this.bodyPivot);
    const f: Face = { ...CLOVER_FACE, head: { c: [0, CLOVER_FACE.head.c[1] - 0.26, CLOVER_FACE.head.c[2]], r: CLOVER_FACE.head.r } };
    const scarf = [
      // Scarf where head meets body, and a little bib under the chin; bow at the back.
      mochiPart(BLUE, [0, 0.3, 0.0], [1, 1, 0.92], [Math.PI / 2, 0, 0], new THREE.TorusGeometry(0.17, 0.028, 10, 32)),
      // Bow at the back: two loops, a knot and two short tails.
      mochiPart(BLUE, [-0.065, 0.3, -0.18], [0.065, 0.042, 0.03], [0, 0.25, 0.35]),
      mochiPart(BLUE, [0.065, 0.3, -0.18], [0.065, 0.042, 0.03], [0, -0.25, -0.35]),
      mochiPart(BLUE, [0, 0.295, -0.19], [0.028, 0.028, 0.026]),
      mochiPart(BLUE, [-0.03, 0.25, -0.18], [0.02, 0.045, 0.015], [0, 0, -0.35]),
      mochiPart(BLUE, [0.03, 0.25, -0.18], [0.02, 0.045, 0.015], [0, 0, 0.35]),
    ];
    let skin: Skin | null = null;
    let wMouth: THREE.Mesh | null = null;
    try {
      skin = cloverSkin(WHITE, BELLY);
    } catch (err) {
      console.warn('mochi skin unavailable, using parts', err);
    }
    if (skin) {
      // One clay skin (head, body, paws, feet, tail, ear roots), bent by the body and head bones.
      skinMesh(skin, mat, CLOVER_LINE, this.root, this.root, [this.bodyPivot, this.headPivot]);
      this.bodyPivot.add(mesh(mergeMochi(scarf)));
      // Bib under the chin: a curved half disc with a stitched edge and a cream four-leaf clover.
      const bibGeo = new THREE.CircleGeometry(0.09, 28, Math.PI, Math.PI);
      const bp = bibGeo.attributes.position;
      if (bp) for (let i = 0; i < bp.count; i++) bp.setZ(i, -2.6 * bp.getX(i) * bp.getX(i));
      bibGeo.computeVertexNormals();
      const bib = new THREE.Mesh(mochiPart(0xffffff, [0, 0.285, 0.172], [1, 1, 1], [0.25, 0, 0], bibGeo), faceClay(bibTexture()));
      this.bodyPivot.add(bib);
      const [nose, ...w] = noseMouth(f);
      if (nose) this.headPivot.add(new THREE.Mesh(nose, mat));
      wMouth = new THREE.Mesh(mergeMochi(w), mat);
      this.headPivot.add(wMouth);
    } else {
      const body = mergeMochi([
        mochiPart(zone(WHITE, BELLY, [0, -0.1, 1], 0.35, 0.8), [0, 0.17, 0], [0.205, 0.175, 0.185]),
        ...scarf,
        mochiPart(WHITE, [-0.13, 0.2, 0.15], [0.055, 0.05, 0.05]),
        mochiPart(WHITE, [0.13, 0.2, 0.15], [0.055, 0.05, 0.05]),
        mochiPart(WHITE, [-0.165, 0.04, 0.05], [0.066, 0.044, 0.095]),
        mochiPart(WHITE, [0.165, 0.04, 0.05], [0.066, 0.044, 0.095]),
        mochiPart(WHITE, [0, 0.12, -0.19], [0.085, 0.085, 0.08]),
      ]);
      this.bodyPivot.add(mesh(body));
      const tex = faceTexture('#fbf4ec', '#fffefb', '#f59aaa', f, [42, 26], -26);
      const head = mergeMochi([mochiPart(0xffffff, f.head.c, f.head.r), ...noseMouth(f)]);
      this.headPivot.add(mesh(head, faceClay(tex)));
    }
    const em = eyeMaterial();
    const make = (k: 'open' | 'closed' | 'wink' | 'swirl' | 'brows'): THREE.Mesh => {
      const { geo, y } = eyeGeo(f, k);
      const o = new THREE.Mesh(geo, em);
      o.position.y = y;
      o.visible = k === 'open';
      this.headPivot.add(o);
      return o;
    };
    this.eyeSet = { open: make('open'), closed: make('closed'), wink: make('wink'), swirl: make('swirl'), brows: make('brows') };
    const mouth = (k: 'open' | 'o'): THREE.Mesh => {
      const o = new THREE.Mesh(mouthGeo(f, k, 0.036), em);
      o.visible = false;
      this.headPivot.add(o);
      return o;
    };
    this.mouths = { w: wMouth, open: mouth('open'), o: mouth('o') };
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.1, f.head.c[1] + 0.15, -0.015);
      const ear = mergeMochi([
        mochiPart(WHITE, [0, 0.12, 0], [0.079, 0.17, 0.056]),
        mochiPart(0xffb2aa, [0, 0.13, 0.034], [0.048, 0.125, 0.026]),
      ]);
      pivot.add(mesh(ear));
      this.headPivot.add(pivot);
      this.ears.push({ pivot, a: 0, v: 0, side });
    }
    return this.eyeSet.open;
  }

  private buildClassic(): THREE.Mesh {
    const mat = toon(0xffffff, { vertexColors: true });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      o.add(new THREE.Mesh(outlineGeometry(g, 0.017), inkMaterial()));
      return o;
    };

    // Body: round sitting body, cream belly, big back feet, front paws, tail puff.
    const body = merged([
      part(ball(1), FUR, [0, 0.27, 0], [0.25, 0.28, 0.24]),
      part(ball(1), CREAM, [0, 0.22, 0.1], [0.16, 0.19, 0.13]),
      part(ball(1), FUR_DARK, [-0.15, 0.055, 0.04], [0.085, 0.055, 0.16]),
      part(ball(1), FUR_DARK, [0.15, 0.055, 0.04], [0.085, 0.055, 0.16]),
      part(ball(0), CREAM, [-0.085, 0.07, 0.19], [0.055, 0.05, 0.07]),
      part(ball(0), CREAM, [0.085, 0.07, 0.19], [0.055, 0.05, 0.07]),
      part(ball(1), CREAM, [0, 0.17, -0.24], [0.09, 0.09, 0.08]),
    ]);
    this.bodyPivot.add(mesh(body));

    // Dungarees: a short flared bib in sky blue.
    const tabGeo = new THREE.CylinderGeometry(0.215, 0.268, 0.25, 12, 1, true, -0.62, 1.24);
    const tabard = new THREE.Mesh(
      tabGeo,
      toon(0xffffff, { map: tabardTexture(), side: THREE.DoubleSide }),
    );
    tabard.position.set(0, 0.29, 0.01);
    tabard.castShadow = true;
    this.bodyPivot.add(tabard);

    // Head: round head, cheeks, nose; eyes separate so they can blink.
    this.headPivot.position.set(0, 0.5, 0.03);
    const head = merged([
      part(ball(1), FUR, [0, 0.13, 0.02], [0.2, 0.18, 0.18]),
      part(ball(1), CREAM, [-0.065, 0.06, 0.14], [0.075, 0.062, 0.06]),
      part(ball(1), CREAM, [0.065, 0.06, 0.14], [0.075, 0.062, 0.06]),
      part(ball(0), PINK, [0, 0.105, 0.195], [0.032, 0.024, 0.022]),
      part(ball(0), CREAM, [0, 0.02, 0.17], [0.025, 0.03, 0.015]),
    ]);
    this.headPivot.add(mesh(head));
    const eyes = mesh(
      merged([
        part(ball(1), INK, [-0.085, 0.16, 0.15], [0.04, 0.046, 0.03]),
        part(ball(1), INK, [0.085, 0.16, 0.15], [0.04, 0.046, 0.03]),
        part(ball(0), 0xffffff, [-0.073, 0.178, 0.178], [0.013, 0.013, 0.008]),
        part(ball(0), 0xffffff, [0.097, 0.178, 0.178], [0.013, 0.013, 0.008]),
        // Centred on the eye line before the ink hull is built, so the hull stays on the eyes
        // (it used to sit 0.16 higher, as two dark blobs on his brow).
      ]).translate(0, -0.16, 0),
    );
    eyes.castShadow = false;
    eyes.position.set(0, 0.16, 0);
    this.headPivot.add(eyes);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.075, 0.27, -0.01);
      const ear = merged([
        part(ball(1), FUR, [0, 0.21, 0], [0.065, 0.23, 0.035]),
        part(ball(1), PINK, [0, 0.21, 0.018], [0.038, 0.17, 0.02]),
      ]);
      pivot.add(mesh(ear));
      this.headPivot.add(pivot);
      this.ears.push({ pivot, a: 0, v: 0, side });
    }
    this.bodyPivot.add(this.headPivot);
    return eyes;
  }

  /** Stars, shadows and rings (both looks). */
  private finish(): void {
    // Dizzy stars (one instanced mesh).
    this.stars = new THREE.InstancedMesh(starGeometry(), new THREE.MeshBasicMaterial({ color: 0xffd84a }), 5);
    this.stars.frustumCulled = false;
    this.stars.visible = false;
    this.root.add(this.stars);

    // Soft contact shadow on the crate he stands on.
    const blob = blobTexture();
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.44),
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    this.group.add(this.root, this.shadow);
    // Shadow of the committed crate: grows on the stack top (and on him) as it comes down.
    this.crestShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.75),
      // Drawn over him (no depth test) so it reads on his head as well as on the crates.
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, depthTest: false, opacity: 0.3, color: 0x1a0500 }),
    );
    this.crestShadow.rotation.x = -Math.PI / 2 + 0.35;
    this.crestShadow.renderOrder = 5;
    this.group.add(this.crestShadow);

    // Target rings for homing boulders: tilted toward the viewer so they read from every camera.
    const rt = ringTexture();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, color: MARK_TRACK });
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      ring.renderOrder = 4;
      ring.visible = false;
      this.rings.push(ring);
      this.ringMats.push(m);
      this.group.add(ring);
    }
    this.group.visible = false;
  }

  reset(x: number, y = 0): void {
    this.worldX = x - 2.5;
    this.worldY = this.baseY = y;
    this.fallV = 0;
    this.yaw = 0;
    this.squashT = this.bonkT = this.danceT = this.closeT = this.smileT = this.winkT = -10;
    this.result = 'none';
    for (const ear of this.ears) ear.a = ear.v = 0;
    this.stars.visible = false;
    for (const r of this.rings) r.visible = false;
  }

  bonk(now: number): void {
    this.bonkT = now;
  }

  /** A pop of chain step `step`: open smile; a dance from step 2, a wink from step 3. */
  cheer(now: number, step = 2): void {
    this.smileT = now;
    if (step >= 3) this.winkT = now;
    if (step >= 2 && now - this.danceT > 0.5) this.danceT = now;
  }

  close(now: number): void {
    this.closeT = now;
  }

  setResult(r: 'none' | 'win' | 'lose'): void {
    this.result = r;
  }

  /** Shadow of the committed crate on the stack top at (x, y), growing with `k` (0..1); null hides it. */
  setCrestShadow(x: number | null, y: number, k: number): void {
    this.crestShadow.visible = x !== null;
    if (x === null) return;
    this.crestShadow.position.set(x, y + 0.04, RABBIT_Z + 0.12);
    this.crestShadow.scale.setScalar(0.5 + 0.9 * k);
    (this.crestShadow.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.65 * k;
  }

  /** The crate shadow on screen (debug and QA): world point and size, or null. */
  crestShadowShown(): { x: number; y: number; scale: number } | null {
    const s = this.crestShadow;
    return s.visible ? { x: s.position.x, y: s.position.y, scale: s.scale.x } : null;
  }

  setRings(rings: RingView[], now: number): void {
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]!;
      const r = rings[i];
      ring.visible = !!r;
      if (!r) continue;
      const mat = this.ringMats[i]!;
      mat.color.setHex(r.locked ? MARK_LOCK : MARK_TRACK);
      // A shadow that grows and darkens as the acorn comes (lying on the stack top).
      const pulse = r.locked ? 1 + 0.05 * Math.sin(now * (12 + r.urgency * 14)) : 1;
      const size = (0.85 + 0.15 * (r.n - 1) + 0.35 * r.urgency) * pulse;
      ring.scale.set(size, size * 0.8, 1);
      mat.opacity = r.locked ? 0.95 : 0.65;
      ring.position.set(r.col - 2.5, r.y + 0.06 + 0.5 * size * Math.sin(0.22), RABBIT_Z + 0.1);
      ring.rotation.set(-Math.PI / 2 + 0.22, 0, r.locked ? 0 : now * 0.8);
    }
  }

  /** Target rings on screen (debug and QA). */
  ringsShown(): { x: number; locked: boolean }[] {
    return this.rings.flatMap((r, i) => (r.visible ? [{ x: r.position.x, locked: this.ringMats[i]!.color.getHex() === MARK_LOCK }] : []));
  }

  update(now: number, dt: number, v: RabbitView): void {
    const g = this.root;
    const wx = v.x - 2.5;
    this.worldX = wx;
    const frac = v.x - Math.floor(v.x);
    const moving = frac > 1e-3;
    const panic = Math.min(1, v.threat);
    const motion = this.reduce ? 0.5 : 1;

    // Hop: one arc per column crossed, over the taller of the two columns (a higher hop for a
    // taller step); squash when a hop lands. Standing, he rides the stack: straight up with a
    // rising row, and down with gravity when crates under him burst.
    let base: number;
    let hop = 0;
    if (moving) {
      const right = v.dir >= 0;
      const y0 = right ? v.ya : v.yb;
      const y1 = right ? v.yb : v.ya;
      const u = right ? frac : 1 - frac;
      const dh = Math.abs(y1 - y0);
      const peak = Math.max(y0, y1) + (0.22 + 0.12 * panic + 0.05 * dh) * motion;
      const apex = y1 > y0 + 0.1 ? 0.62 : y1 < y0 - 0.1 ? 0.38 : 0.5;
      base = u < apex ? y0 + (peak - y0) * Math.sin((u / apex) * (Math.PI / 2)) : peak + (y1 - peak) * (1 - Math.cos(((u - apex) / (1 - apex)) * (Math.PI / 2)));
      hop = Math.max(0, base - Math.max(y0, y1)) + 0.15 * Math.sin(Math.PI * u);
      this.baseY = base;
      this.fallV = 0;
    } else {
      const target = v.ya;
      if (target >= this.baseY) {
        this.baseY = target;
        this.fallV = 0;
      } else {
        this.fallV += 30 * dt;
        this.baseY = Math.max(target, this.baseY - this.fallV * dt);
      }
      base = this.baseY;
    }
    this.worldY = base;
    const hopIdx = Math.floor(v.x + 0.5);
    if (!moving && this.lastHop !== hopIdx) this.squashT = now;
    if (!moving) this.lastHop = hopIdx;

    // Dance on chains, bonk squash, near-miss flinch, end-of-run mood.
    let spin = 0;
    const du = (now - this.danceT) / 0.65;
    if (du >= 0 && du < 1 && !v.stunned) {
      hop += Math.sin(Math.PI * du) * 0.32 * motion;
      spin = du * Math.PI * 2;
    }
    if (this.result === 'win') {
      const k = (now * 1.6) % 1;
      hop += Math.abs(Math.sin(Math.PI * k * 2)) * 0.22 * motion;
      spin = Math.sin(now * 3) * 0.9;
    }

    let sy = 1 + Math.sin(now * 3.1) * 0.015;
    let sxz = 1;
    if (moving) {
      const st = Math.min(0.35, hop);
      sy *= 1 + st * 0.55;
      sxz = 1 - st * 0.25;
    }
    const su = (now - this.squashT) / 0.14;
    if (su >= 0 && su < 1) {
      const k = Math.sin(Math.PI * su) * 0.22;
      sy *= 1 - k;
      sxz *= 1 + k * 0.6;
    }
    const bu = (now - this.bonkT) / 0.5;
    if (bu >= 0 && bu < 1) {
      // Flattened, then boings back with a wobble.
      const k = bu < 0.25 ? 1 - bu / 0.25 : Math.exp(-(bu - 0.25) * 7) * Math.cos((bu - 0.25) * 22);
      sy *= 1 - 0.55 * Math.max(-0.4, k);
      sxz *= 1 + 0.35 * Math.max(-0.4, k);
    }
    if (this.result === 'lose') sy *= 0.92;

    // Facing: profile toward where he runs, otherwise toward the viewer; a tremble when targeted.
    const targetYaw = v.stunned ? 0.15 : moving || v.dir !== 0 ? (v.dir || (frac < 0.5 ? 1 : -1)) * 1.15 : 0.15;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 16);
    const tremble = panic > 0 && !moving && !v.stunned ? Math.sin(now * 70) * 0.012 * panic * motion : 0;
    // After an overflow the stack rises over the rail: he stays on the rail lip, in front of it, so
    // he never climbs out of the frame during the end count-up.
    const over = base > STAND_MAX;
    g.position.set(wx + tremble, Math.min(base, STAND_MAX) + (moving ? 0 : hop), over ? RABBIT_Z + 0.95 : RABBIT_Z);
    g.rotation.set(0, this.yaw + spin, 0);
    g.scale.setScalar(SCALE);
    this.bodyPivot.scale.set(sxz, sy, sxz);
    // The head keeps most of its round shape when the body squashes or stretches (a flattened
    // head read as a creepy face); it only rides down with the body.
    const hk = MOCHI ? -0.35 : -0.8;
    this.headPivot.scale.set(Math.pow(sxz, hk), Math.pow(sy, hk), Math.pow(sxz, hk));
    const hsxz = Math.pow(sxz, 1 + hk);
    const hsy = Math.pow(sy, 1 + hk);
    this.bodyPivot.rotation.x = moving ? 0.28 : 0;
    const cu = (now - this.closeT) / 0.5;
    if (cu >= 0 && cu < 1) this.bodyPivot.rotation.z = Math.sin(cu * Math.PI) * 0.25 * (frac < 0.5 ? 1 : -1);
    else this.bodyPivot.rotation.z = 0;

    // Head: look up at what hangs over him; dizzy circles while stunned; sad droop on a loss.
    const hp = this.headPivot;
    if (v.stunned) {
      hp.rotation.set(Math.sin(now * 7) * 0.18, Math.sin(now * 5) * 0.2, Math.cos(now * 7) * 0.22);
    } else {
      const lookYaw = Math.max(-0.6, Math.min(0.6, (v.lookX - wx) * 0.4)) - this.yaw * 0.5;
      const pitch = this.result === 'lose' ? 0.3 : -0.55 * v.look;
      hp.rotation.x += (pitch - hp.rotation.x) * Math.min(1, dt * 10);
      hp.rotation.y += ((v.look > 0.1 ? lookYaw : 0) - hp.rotation.y) * Math.min(1, dt * 8);
      hp.rotation.z += (0 - hp.rotation.z) * Math.min(1, dt * 8);
    }

    // Blink every few seconds (eyes wide when panicking).
    if (now > this.blinkT + 3.2) this.blinkT = now + Math.random() * 1.5;
    const blink = now > this.blinkT && now < this.blinkT + 0.11 ? 0.12 : 1;
    const wide = 1 + panic * 0.25;
    const set = this.eyeSet;
    if (set) {
      // Mochi: happy arcs on a dance or a win (a wink on a 3+ chain), spirals while stunned or
      // knocked out, round and a touch larger when the crate locks on him; otherwise blinking
      // glossy eyes glancing toward the crate. Determined brows in the last ten seconds.
      const happy = (du >= 0 && du < 1) || this.result === 'win';
      const ko = this.result === 'lose' && base > STAND_MAX;
      const wink = now - this.winkT < 0.7;
      const kind = ko || v.stunned ? 'swirl' : wink ? 'wink' : happy ? 'closed' : 'open';
      set.open.visible = kind === 'open';
      set.closed.visible = kind === 'closed';
      set.wink.visible = kind === 'wink';
      set.swirl.visible = kind === 'swirl';
      set.brows.visible = !!v.final && kind === 'open';
      const round = panic >= 0.6 ? 1.18 : 1;
      set.open.scale.set(round, blink * round, 1);
      set.open.position.x = v.look > 0.1 ? Math.max(-0.012, Math.min(0.012, (v.lookX - wx) * 0.01)) : 0;
      const m = this.mouths;
      if (m) {
        const mk = ko || v.stunned ? 'w' : now - this.smileT < 0.6 || happy || wink ? 'open' : panic >= 0.6 ? 'o' : 'w';
        if (m.w) m.w.visible = mk === 'w';
        m.open.visible = mk === 'open';
        m.o.visible = mk === 'o';
      }
    } else this.eyes.scale.set(wide, (v.stunned ? 0.35 : blink) * wide, 1);

    // Ears: damped springs driven by the body's vertical acceleration (they flop on hops),
    // pinned back in a panic, drooping when dizzy, wiggling on a dance.
    const y = g.position.y;
    const vy = dt > 0 ? (y - this.prevY) / dt : 0;
    const ay = dt > 0 ? (vy - this.prevVy) / dt : 0;
    this.prevY = y;
    this.prevVy = vy;
    for (const ear of this.ears) {
      const base = v.stunned ? 1.25 : this.result === 'lose' ? 1.0 : -0.12 + panic * 0.75 + (moving ? 0.45 : 0);
      const wig = du >= 0 && du < 1 ? Math.sin(now * 30 + ear.side) * 0.3 : 0;
      const acc = (base + wig - ear.a) * 160 - ear.v * 13 + Math.max(-60, Math.min(60, ay)) * 0.35 * motion;
      ear.v += acc * Math.min(dt, 0.05);
      ear.a += ear.v * Math.min(dt, 0.05);
      ear.a = Math.max(-0.6, Math.min(1.6, ear.a));
      // Folded ears tip back and splay out to the sides (never forward into the head), so they
      // keep their long silhouette; they keep their length when the body squashes.
      // Never forward over the face (from the raised camera that reads as ears in the skull).
      const fold = Math.min(0.85, Math.max(0, ear.a * 0.6));
      // Mochi: they splay outward (a V, drooping to the sides when sad or dizzy), never crossing.
      const splay = MOCHI ? -1 : 1;
      ear.pivot.rotation.set(-fold * (MOCHI ? 0.6 : 1), 0, splay * ear.side * (0.16 + Math.max(0, ear.a) * (MOCHI ? 0.75 : 0.45) + (v.stunned ? 0.35 : 0)));
      ear.pivot.scale.set(1 / hsxz, 1 / hsy, 1);
    }

    // Stars orbit his head while stunned.
    this.stars.visible = v.stunned;
    if (v.stunned) {
      for (let i = 0; i < 5; i++) {
        const a = now * 5 + (i / 5) * Math.PI * 2;
        if (MOCHI) this.v.set(Math.cos(a) * 0.27, 0.8 + Math.sin(a) * 0.05, Math.sin(a) * 0.2);
        else this.v.set(Math.cos(a) * 0.3, 1.0 + Math.sin(a * 2) * 0.03, Math.sin(a) * 0.3);
        this.e.set(0, -this.yaw - spin, a * 2);
        this.q.setFromEuler(this.e);
        this.s.setScalar((MOCHI ? 0.7 : 1) * (1 + 0.2 * Math.sin(now * 9 + i)));
        this.m.compose(this.v, this.q, this.s);
        this.stars.setMatrixAt(i, this.m);
      }
      this.stars.instanceMatrix.needsUpdate = true;
    }

    const under = frac < 0.5 ? v.ya : v.yb;
    this.shadow.position.set(wx, Math.min(STAND_MAX, moving ? under : base) + 0.015, RABBIT_Z + (base > STAND_MAX ? 0.97 : 0.02));
    this.shadow.scale.setScalar(SCALE * (1 - Math.min(0.4, Math.max(0, (moving ? base - under : hop)) * 0.5)));
  }
}
