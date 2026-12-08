// Mochi skin: one continuous clay surface per character. A smooth union (polynomial smooth-min) of
// soft ellipsoids is meshed once with surface nets; normals come from the field gradient, and the
// vertex colours and bone weights from the same primitives with a soft falloff, so the head, body,
// paws, ear roots and tail read as one piece of clay (no creases, one shading, one outline).

import * as THREE from 'three';
import type { V3 } from './mochi';

export type Blob = {
  c: V3;
  r: V3;
  rot?: V3;
  /** Taper toward +y (0: plain ellipsoid), as taperBall. */
  taper?: number;
  /** Blend radius where it joins what was listed before it. */
  k: number;
  /** Bone index (skin weights); 0 by default. */
  bone?: number;
  /** Colour, or paint from the point in the blob's unit coordinates. */
  paint: number | ((u: THREE.Vector3, out: THREE.Color) => void);
};

type Prep = Blob & { inv: THREE.Quaternion; col: THREE.Color };

export type Skin = { geo: THREE.BufferGeometry; outline: THREE.BufferGeometry; tris: number; ms: number };

const q = new THREE.Vector3();

/** Approximate signed distance to a (tapered) ellipsoid; `u` receives the unit coordinates. */
const dist = (b: Prep, x: number, y: number, z: number, u: THREE.Vector3 | null): number => {
  q.set(x - b.c[0], y - b.c[1], z - b.c[2]).applyQuaternion(b.inv);
  const t = b.taper ?? 0;
  const yy = q.y / b.r[1];
  const s = t ? Math.max(0.05, 1 - t * Math.max(0, yy) - 0.12 * t * Math.max(0, -yy)) : 1;
  const rx = b.r[0] * s;
  const ry = b.r[1];
  const rz = b.r[2] * s;
  const ax = q.x / rx;
  const ay = q.y / ry;
  const az = q.z / rz;
  if (u) u.set(ax, ay, az);
  const k0 = Math.hypot(ax, ay, az);
  const k1 = Math.hypot(ax / rx, ay / ry, az / rz);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
};

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/**
 * Meshes the smooth union of `blobs` (about `cells` cells on the long axis). `colorSoft` and
 * `boneSoft` are the distance falloffs that blend neighbouring paints and bone weights; `line` is
 * the outline hull width. Throws if the surface comes out empty.
 */
export const buildSkin = (blobs: Blob[], cells: number, colorSoft: number, boneSoft: number, line: number): Skin => {
  const t0 = performance.now();
  const P: Prep[] = blobs.map((b) => ({
    ...b,
    k: Math.max(1e-4, b.k),
    inv: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(b.rot ?? [0, 0, 0]))).invert(),
    col: new THREE.Color(typeof b.paint === 'number' ? b.paint : 0xffffff),
  }));
  const R = P.map((b) => Math.max(...b.r));
  const field = (x: number, y: number, z: number): number => {
    let d = Infinity;
    for (let i = 0; i < P.length; i++) {
      const b = P[i];
      if (!b) continue;
      // Exact skip: a blob whose bounding sphere is further than d + k cannot change the smooth min.
      const dx = x - b.c[0];
      const dy = y - b.c[1];
      const dz = z - b.c[2];
      if (d !== Infinity && Math.sqrt(dx * dx + dy * dy + dz * dz) - (R[i] ?? 0) >= d + b.k) continue;
      const e = dist(b, x, y, z, null);
      d = d === Infinity ? e : smin(d, e, b.k);
    }
    return d;
  };
  const box = new THREE.Box3();
  for (const b of P) {
    const R = Math.max(...b.r) + b.k;
    box.expandByPoint(q.set(b.c[0] - R, b.c[1] - R, b.c[2] - R)).expandByPoint(q.set(b.c[0] + R, b.c[1] + R, b.c[2] + R));
  }
  const { x: lx, y: ly, z: lz } = box.min;
  const { x: hx, y: hy, z: hz } = box.max;
  const h = Math.max(hx - lx, hy - ly, hz - lz) / cells;
  const ox = lx - h;
  const oy = ly - h;
  const oz = lz - h;
  const nx = Math.ceil((hx - lx) / h) + 2;
  const ny = Math.ceil((hy - ly) / h) + 2;
  const nz = Math.ceil((hz - lz) / h) + 2;
  const px = nx + 1;
  const py = ny + 1;
  const val = new Float32Array(px * py * (nz + 1));
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) val[i + px * (j + py * k)] = field(ox + i * h, oy + j * h, oz + k * h);

  // Surface nets: one vertex per cell the surface crosses (mean of its edge crossings).
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner = new Float32Array(8);
  const edges: [number, number][] = [];
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = val[i + (c & 1) + px * (j + ((c >> 1) & 1) + py * (k + ((c >> 2) & 1)))] ?? 0;
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of edges) {
          const va = corner[a] ?? 0;
          const vb = corner[b] ?? 0;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cellV[i + nx * (j + ny * k)] = pos.length / 3;
        pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
      }
  const nv = pos.length / 3;
  if (nv < 4) throw new Error('mochi skin empty');

  // Project each vertex onto the surface (one Newton step) and take the field gradient as normal.
  const nor = new Float32Array(nv * 3);
  const e = h * 0.25;
  const grad = (x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 =>
    out.set(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).divideScalar(2 * e);
  const grad1 = (x: number, y: number, z: number, f0: number, out: THREE.Vector3): THREE.Vector3 =>
    out.set(field(x + e, y, z) - f0, field(x, y + e, z) - f0, field(x, y, z + e) - f0).divideScalar(e);
  const g = new THREE.Vector3();
  for (let v = 0; v < nv; v++) {
    let x = pos[v * 3] ?? 0;
    let y = pos[v * 3 + 1] ?? 0;
    let z = pos[v * 3 + 2] ?? 0;
    {
      const d = field(x, y, z);
      grad1(x, y, z, d, g);
      const l2 = Math.max(1e-9, g.lengthSq());
      const step = Math.max(-h, Math.min(h, d / Math.sqrt(l2)));
      g.normalize();
      x -= g.x * step;
      y -= g.y * step;
      z -= g.z * step;
    }
    grad(x, y, z, g).normalize();
    pos[v * 3] = x;
    pos[v * 3 + 1] = y;
    pos[v * 3 + 2] = z;
    nor.set([g.x, g.y, g.z], v * 3);
  }

  // Quads around every grid edge with a sign change, each triangle wound to face out.
  const idx: number[] = [];
  const at = (i: number, j: number, k: number): number => cellV[i + nx * (j + ny * k)] ?? -1;
  const fa = new THREE.Vector3();
  const fb = new THREE.Vector3();
  const tri = (a: number, b: number, c: number): void => {
    if (a < 0 || b < 0 || c < 0) return;
    fa.set((pos[b * 3] ?? 0) - (pos[a * 3] ?? 0), (pos[b * 3 + 1] ?? 0) - (pos[a * 3 + 1] ?? 0), (pos[b * 3 + 2] ?? 0) - (pos[a * 3 + 2] ?? 0));
    fb.set((pos[c * 3] ?? 0) - (pos[a * 3] ?? 0), (pos[c * 3 + 1] ?? 0) - (pos[a * 3 + 1] ?? 0), (pos[c * 3 + 2] ?? 0) - (pos[a * 3 + 2] ?? 0));
    fa.cross(fb);
    let dot = 0;
    for (const w of [a, b, c]) dot += fa.x * (nor[w * 3] ?? 0) + fa.y * (nor[w * 3 + 1] ?? 0) + fa.z * (nor[w * 3 + 2] ?? 0);
    if (dot >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  const quad = (a: number, b: number, c: number, d: number): void => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const inside = (i: number, j: number, k: number): boolean => (val[i + px * (j + py * k)] ?? 0) < 0;
  for (let k = 1; k < nz; k++)
    for (let j = 1; j < ny; j++)
      for (let i = 1; i < nx; i++) {
        const s = inside(i, j, k);
        if (s !== inside(i + 1, j, k)) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
        if (s !== inside(i, j + 1, k)) quad(at(i - 1, j, k - 1), at(i, j, k - 1), at(i, j, k), at(i - 1, j, k));
        if (s !== inside(i, j, k + 1)) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
      }

  // Colours and bone weights: soft-min blend of the blobs nearest each vertex.
  const col = new Float32Array(nv * 3);
  const si = new Uint16Array(nv * 4);
  const sw = new Float32Array(nv * 4);
  const ds = new Float32Array(P.length);
  const us = P.map(() => new THREE.Vector3());
  const c = new THREE.Color();
  const acc = new THREE.Color();
  const bw = [0, 0, 0, 0];
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3] ?? 0;
    const y = pos[v * 3 + 1] ?? 0;
    const z = pos[v * 3 + 2] ?? 0;
    let dmin = Infinity;
    P.forEach((b, i) => {
      const d = dist(b, x, y, z, us[i] ?? null);
      ds[i] = d;
      dmin = Math.min(dmin, d);
    });
    acc.setRGB(0, 0, 0);
    let wsum = 0;
    bw.fill(0);
    P.forEach((b, i) => {
      const d = (ds[i] ?? 0) - dmin;
      const bone = Math.min(3, b.bone ?? 0);
      bw[bone] = (bw[bone] ?? 0) + Math.exp(-d / boneSoft);
      const w = Math.exp(-d / colorSoft);
      if (w < 1e-4) return;
      const u = us[i];
      if (typeof b.paint === 'number' || !u) c.copy(b.col);
      else b.paint(u, c);
      acc.r += c.r * w;
      acc.g += c.g * w;
      acc.b += c.b * w;
      wsum += w;
    });
    col.set([acc.r / wsum, acc.g / wsum, acc.b / wsum], v * 3);
    const bs = bw.reduce((a, b) => a + b, 0);
    for (let b = 0; b < 4; b++) {
      si[v * 4 + b] = b;
      sw[v * 4 + b] = (bw[b] ?? 0) / bs;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const skinIndex = new THREE.Uint16BufferAttribute(si, 4);
  const skinWeight = new THREE.BufferAttribute(sw, 4);
  geo.setAttribute('skinIndex', skinIndex);
  geo.setAttribute('skinWeight', skinWeight);
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const out = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) out[i] = (pos[i] ?? 0) + (nor[i] ?? 0) * line;
  const outline = new THREE.BufferGeometry();
  outline.setAttribute('position', new THREE.BufferAttribute(out, 3));
  outline.setAttribute('skinIndex', skinIndex);
  outline.setAttribute('skinWeight', skinWeight);
  outline.setIndex(idx);
  outline.computeBoundingSphere();
  return { geo, outline, tris: idx.length / 3, ms: performance.now() - t0 };
};

/**
 * The skin as a skinned mesh with its single outline (a back-face hull) under `parent`, bound to
 * `bones` (the first is the root; all must already sit under `top`, which holds `parent` too).
 */
export const skinMesh = (s: Skin, mat: THREE.Material, lineColor: number, parent: THREE.Object3D, top: THREE.Object3D, bones: THREE.Bone[]): THREE.SkinnedMesh => {
  const m = new THREE.SkinnedMesh(s.geo, mat);
  const o = new THREE.SkinnedMesh(s.outline, new THREE.MeshBasicMaterial({ color: lineColor, side: THREE.BackSide }));
  m.castShadow = true;
  m.frustumCulled = o.frustumCulled = false;
  m.userData.dynamic = o.userData.dynamic = true;
  parent.add(m, o);
  top.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  m.bind(skel, m.matrixWorld);
  o.bind(skel, o.matrixWorld);
  return m;
};

/** Smoothstep helper for paints. */
export const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
