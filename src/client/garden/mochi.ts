// Mochi look (CHARACTER_STYLE 'mochi'): Clover and Bramble as soft matte clay toys. One big
// head-and-body mass, a small plump body tucked under it, the face low on the head (small dark
// oval eyes set wide, tiny nose and "w" mouth, big soft blush on a paler muzzle painted into one
// small canvas texture), stubby paws. Built once: geometries are merged per moving part with baked
// vertex colours; all characters share one clay material (the heads add their face texture).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineGeometry } from './toon';

export type V3 = [number, number, number];

/** Smooth unit ball shared by every part (enough segments for a clean silhouette at close range). */
const UNIT = new THREE.SphereGeometry(1, 36, 24);

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let ramp: THREE.DataTexture | null = null;
/** Very soft clay ramp (filtered, so a gradient, not bands): the shadow side stays light and warm. */
const clayRamp = (): THREE.DataTexture => {
  if (ramp) return ramp;
  const v = [120, 136, 156, 180, 204, 226, 244, 255];
  const data = new Uint8Array(v.length * 4);
  v.forEach((x, i) => data.set([x, x, x, 255], i * 4));
  ramp = new THREE.DataTexture(data, v.length, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
};

const clayParams = (): THREE.MeshToonMaterialParameters => ({ color: 0xffffff, vertexColors: true, gradientMap: clayRamp(), emissive: 0x2a140a });
let clayMat: THREE.MeshToonMaterial | null = null;
/** The shared clay material (vertex colours; warm lift in the shadows). */
export const clay = (): THREE.MeshToonMaterial => (clayMat ??= new THREE.MeshToonMaterial(clayParams()));
/** Clay with a face texture (one per character). */
export const faceClay = (map: THREE.Texture): THREE.MeshToonMaterial => new THREE.MeshToonMaterial({ ...clayParams(), map });

let eyeMat: THREE.MeshBasicMaterial | null = null;
/** Unlit: eyes, highlights and brows stay crisp and dark from every side. */
export const eyeMaterial = (): THREE.MeshBasicMaterial => (eyeMat ??= new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));

const tints = new Map<number, THREE.MeshBasicMaterial>();
/** Very thin outline in a darker tint of the body colour (so they sit beside the inked crates). */
export const tintOutline = (geo: THREE.BufferGeometry, width: number, color: number): THREE.Mesh => {
  let m = tints.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    tints.set(color, m);
  }
  return new THREE.Mesh(outlineGeometry(geo, width), m);
};

/** Per-vertex colour from the part's own unit-ball coordinates (before placement). */
export type Paint = (x: number, y: number, z: number, out: THREE.Color) => void;

/**
 * One coloured part for merging: `src` (the unit ball by default) placed at `pos`, scaled, rotated.
 * `paint` colours each vertex from its local position; `uv` pins every vertex to one texel (parts
 * merged into a textured head take the muzzle colour there, which is near white).
 */
export const part = (color: number | Paint, pos: V3, scale: V3, rot: V3 = [0, 0, 0], src: THREE.BufferGeometry = UNIT, uv: [number, number] | null = null): THREE.BufferGeometry => {
  const g = src.clone();
  const p = g.attributes.position;
  if (!p) return g;
  const n = p.count;
  const arr = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    if (typeof color === 'number') c.setHex(color);
    else color(p.getX(i), p.getY(i), p.getZ(i), c);
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (uv) {
    const u = g.attributes.uv;
    if (u) for (let i = 0; i < u.count; i++) u.setXY(i, uv[0], uv[1]);
  }
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
  return g;
};

export const merged = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('mochi merge failed');
  return g;
};

/** A ball tapered toward +y: a rounded triangle (fox ears) or a soft drop. */
export const taperBall = (k: number): THREE.BufferGeometry => {
  const g = UNIT.clone();
  const p = g.attributes.position;
  if (!p) return g;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const s = 1 - k * Math.max(0, y) - 0.12 * k * Math.max(0, -y);
    p.setXYZ(i, p.getX(i) * s, y, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
};

/** Head shape: an ellipsoid (centre, radii) on which the face is laid out. */
export type Head = { c: V3; r: V3 };

/**
 * Point on the head surface at longitude `lon` (degrees from the front toward +x) and latitude
 * `lat` (degrees up), pushed out by `lift`; `q` receives the rotation that turns +z to the surface normal.
 */
export const onHead = (h: Head, lon: number, lat: number, lift: number, q: THREE.Quaternion): V3 => {
  const lo = (lon * Math.PI) / 180;
  const la = (lat * Math.PI) / 180;
  const dx = Math.sin(lo) * Math.cos(la);
  const dy = Math.sin(la);
  const dz = Math.cos(lo) * Math.cos(la);
  const nrm = new THREE.Vector3(dx / h.r[0], dy / h.r[1], dz / h.r[2]).normalize();
  q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm);
  return [h.c[0] + dx * h.r[0] + nrm.x * lift, h.c[1] + dy * h.r[1] + nrm.y * lift, h.c[2] + dz * h.r[2] + nrm.z * lift];
};

/** Face texture coordinates (SphereGeometry layout) of a head direction. */
export const faceUv = (lon: number, lat: number): [number, number] => [(90 + lon) / 360, (90 + lat) / 180];

const place = (g: THREE.BufferGeometry, pos: V3, q: THREE.Quaternion, extra?: THREE.Quaternion): THREE.BufferGeometry => {
  const qq = extra ? q.clone().multiply(extra) : q;
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), qq, new THREE.Vector3(1, 1, 1)));
};

const coloured = (g: THREE.BufferGeometry, color: number, uv: [number, number] | null = null): THREE.BufferGeometry => part(color, [0, 0, 0], [1, 1, 1], [0, 0, 0], g, uv);

export type Face = {
  head: Head;
  /** Eye longitude (each side) and latitude, eye radii (x, y). */
  eyeLon: number;
  eyeLat: number;
  eye: [number, number];
  /** Nose latitude and radii; mouth latitude and arc radius. */
  noseLat: number;
  nose: V3;
  noseColor: number;
  mouthLat: number;
  mouth: number;
  ink: number;
  /** Glossy eyes: the lower part of each eye warms to this brown (dark ink when unset). */
  iris?: number;
};

/** Nose and "w" mouth, to merge into the head (uv pinned on the muzzle). */
export const noseMouth = (f: Face): THREE.BufferGeometry[] => {
  const q = new THREE.Quaternion();
  const uv = faceUv(0, f.noseLat);
  const out: THREE.BufferGeometry[] = [];
  const np = onHead(f.head, 0, f.noseLat, f.nose[2] * 0.3, q);
  out.push(place(coloured(UNIT.clone().scale(f.nose[0], f.nose[1], f.nose[2]), f.noseColor, uv), np, q));
  const r = f.mouth;
  for (const s of [-1, 1]) {
    const lon = (s * r * 1.05 * 180) / Math.PI / f.head.r[0];
    const arc = new THREE.TorusGeometry(r, r * 0.26, 6, 14, Math.PI).rotateZ(Math.PI);
    out.push(place(coloured(arc, f.ink, uv), onHead(f.head, lon, f.mouthLat, r * 0.12, q), q));
  }
  return out;
};

export type EyeKind = 'open' | 'closed' | 'x' | 'swirl' | 'brows' | 'shock' | 'smug' | 'wink';

/** A ball with its top half pressed flat: a "D" (mouths, half-lidded eyes). */
const halfBall = (): THREE.BufferGeometry => {
  const g = UNIT.clone();
  const p = g.attributes.position;
  if (p) for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) * 0.12);
  return g;
};

/**
 * Eye geometries for both eyes (head space, centred on the eye line so they blink about it):
 * open (dark ovals with one tiny highlight), closed happy arcs, X, swirl; 'brows' are two small
 * slanted brows above the eyes. Returns the geometry and the eye-line y.
 */
export const eyes = (f: Face, kind: EyeKind): { geo: THREE.BufferGeometry; y: number } => {
  const q = new THREE.Quaternion();
  const parts: THREE.BufferGeometry[] = [];
  const [ex, ey] = f.eye;
  const ink = 0x3a1e12;
  const line = Math.min(ex, ey) * 0.32;
  for (const s of [-1, 1]) {
    const lon = s * f.eyeLon;
    const dl = (ex * 180) / Math.PI / f.head.r[0];
    const dt = (ey * 180) / Math.PI / f.head.r[1];
    const iris: number | Paint = f.iris ? zone(ink, f.iris, [0, -1, 0], -0.2, 0.85) : ink;
    const shine = (k: number, dy: number): void => {
      parts.push(place(coloured(UNIT.clone().scale(ex * 0.36 * k, ex * 0.36 * k, ex * 0.2), 0xffffff), onHead(f.head, lon - 0.3 * dl * k, f.eyeLat + dy * dt, ex * 0.42, q), q));
      parts.push(place(coloured(UNIT.clone().scale(ex * 0.16 * k, ex * 0.16 * k, ex * 0.12), 0xffffff), onHead(f.head, lon + 0.36 * dl * k, f.eyeLat - 0.4 * dt * k, ex * 0.4, q), q));
    };
    if (kind === 'open' || (kind === 'wink' && s < 0)) {
      parts.push(place(part(iris, [0, 0, 0], [ex, ey, ex * 0.5]), onHead(f.head, lon, f.eyeLat, 0, q), q));
      shine(1, 0.38);
    } else if (kind === 'shock') {
      // Wide round white eyes with a small dark pupil.
      parts.push(place(coloured(UNIT.clone().scale(ex * 1.15, ex * 1.15, ex * 0.5), 0xfffdf8), onHead(f.head, lon, f.eyeLat, 0, q), q));
      parts.push(place(part(iris, [0, 0, 0], [ex * 0.55, ex * 0.6, ex * 0.3]), onHead(f.head, lon, f.eyeLat, ex * 0.3, q), q));
      parts.push(place(coloured(UNIT.clone().scale(ex * 0.16, ex * 0.16, ex * 0.1), 0xffffff), onHead(f.head, lon - 0.15 * dl, f.eyeLat + 0.2 * dt, ex * 0.55, q), q));
    } else if (kind === 'smug') {
      // Half-lidded: the lower half of the eye under a flat lid line.
      parts.push(place(part(iris, [0, 0, 0], [ex * 1.05, ey * 0.75, ex * 0.5], [0, 0, 0], halfBall()), onHead(f.head, lon, f.eyeLat, 0, q), q));
      const lid = new THREE.CapsuleGeometry(line * 1.1, ex * 1.9, 3, 6).rotateZ(Math.PI / 2);
      parts.push(place(coloured(lid, ink), onHead(f.head, lon, f.eyeLat + 0.05 * dt, line, q), q, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -s * 0.12))));
      parts.push(place(coloured(UNIT.clone().scale(ex * 0.18, ex * 0.18, ex * 0.12), 0xffffff), onHead(f.head, lon - 0.3 * dl, f.eyeLat - 0.3 * dt, ex * 0.42, q), q));
    } else if (kind === 'closed' || kind === 'wink') {
      const arc = new THREE.TorusGeometry(ex * 1.1, line, 6, 14, Math.PI);
      parts.push(place(coloured(arc, ink), onHead(f.head, lon, f.eyeLat - (0.4 * ey * 180) / Math.PI / f.head.r[1], line * 0.5, q), q));
    } else if (kind === 'x') {
      for (const a of [-1, 1]) {
        const bar = new THREE.CapsuleGeometry(line, ey * 1.9, 3, 6);
        parts.push(place(coloured(bar, ink), onHead(f.head, lon, f.eyeLat, line * 0.6, q), q, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a * 0.785))));
      }
    } else if (kind === 'swirl') {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = t * Math.PI * 4 * s;
        pts.push(new THREE.Vector3(Math.cos(a) * ey * 1.1 * t, Math.sin(a) * ey * 1.1 * t, 0));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, line * 0.8, 5, false);
      parts.push(place(coloured(tube, ink), onHead(f.head, lon, f.eyeLat, line * 0.6, q), q));
    } else {
      const bar = new THREE.CapsuleGeometry(line * 0.9, ex * 1.5, 3, 6).rotateZ(Math.PI / 2);
      parts.push(place(coloured(bar, ink), onHead(f.head, lon * 0.92, f.eyeLat + (1.75 * ey * 180) / Math.PI / f.head.r[1], line * 0.5, q), q, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * 0.42))));
    }
  }
  const y = onHead(f.head, 0, f.eyeLat, 0, q)[1];
  return { geo: merged(parts).translate(0, -y, 0), y };
};

export type MouthKind = 'open' | 'o' | 'grin';

/**
 * Mouths in head space (dark, unlit): 'open' a small happy "D" with a pink tongue, 'grin' a wider
 * flatter one, 'o' a small round surprised mouth. `r` is the mouth radius.
 */
export const mouthGeo = (f: Face, kind: MouthKind, r: number): THREE.BufferGeometry => {
  const q = new THREE.Quaternion();
  const at = onHead(f.head, 0, f.mouthLat, r * 0.15, q);
  const dark = 0x6a2418;
  const pink = 0xf27f86;
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'o') {
    parts.push(part(dark, [0, 0, 0], [r * 0.55, r * 0.7, r * 0.3]), part(pink, [0, -r * 0.3, r * 0.12], [r * 0.32, r * 0.25, r * 0.2]));
  } else {
    const w = kind === 'grin' ? 1.45 : 1;
    const hgt = kind === 'grin' ? 0.62 : 0.95;
    parts.push(part(dark, [0, 0, 0], [r * w, r * hgt, r * 0.3], [0, 0, 0], halfBall()), part(pink, [0, -r * hgt * 0.55, r * 0.14], [r * w * 0.55, r * hgt * 0.32, r * 0.2]));
  }
  return merged(parts.map((g) => place(g, at, q)));
};

/** Face paint: base colour, a soft paler muzzle on the lower face and big round blush patches. */
export const faceTexture = (base: string, muzzle: string, blush: string, f: Face, muzzleSize: [number, number], muzzleLat: number): THREE.CanvasTexture => {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (!g) return t;
  const px = (lon: number): number => ((90 + lon) / 360) * W;
  const py = (lat: number): number => ((90 - lat) / 180) * H;
  const blob = (lon: number, lat: number, rx: number, ry: number, color: string, a: number, hard: number): void => {
    g.save();
    g.translate(px(lon), py(lat));
    g.scale((rx / ry) / Math.cos((lat * Math.PI) / 180), 1);
    const r = (ry / 180) * H;
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, color);
    grd.addColorStop(hard, color);
    const n = parseInt(color.slice(1), 16);
    grd.addColorStop(1, `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0)`);
    g.globalAlpha = a;
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  blob(0, muzzleLat, muzzleSize[0], muzzleSize[1], muzzle, 1, 0.55);
  for (const s of [-1, 1]) blob(s * (f.eyeLon + 9), f.eyeLat - 13, 12, 10, blush, 0.85, 0.35);
  t.needsUpdate = true;
  return t;
};

/** Smooth two-zone vertex paint: `b` where the unit-ball point leans toward `dir` (soft edge). */
export const zone = (a: number, b: number, dir: V3, from: number, to: number): Paint => {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return (x, y, z, out) => out.copy(ca).lerp(cb, smooth(from, to, x * dir[0] + y * dir[1] + z * dir[2]));
};

/** Soft contact shadow texture (made once). */
let blobTex: THREE.CanvasTexture | null = null;
export const softShadow = (): THREE.CanvasTexture => {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grd.addColorStop(0, 'rgba(0,0,0,0.7)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.35)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
};
