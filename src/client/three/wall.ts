// Your castle wall. The board is the wall itself: every crest is a chunky stone block with a
// carved bone relief on an enamel field, stacked in a 6 x 10 bay between two towers, with the
// battlements at the knock-out height. Pieces are drawn with instanced meshes (one for block
// bodies, one per crest relief, one for landed boulders) from a small pooled piece list.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EMPTY, STONE, type Fall, type PoppedCell, type Pos } from '../../shared/engine/board';
import { BONE, CREST_COLORS, CRESTS } from './crests';
import { mergeStatic } from './merge';
import { bannerTexture, blockTexture, crackTexture, masonryTexture, seeded, socketTexture } from './textures';

export const COLS = 6;
export const ROWS = 10;
export const cellX = (c: number): number => c - (COLS - 1) / 2;
export const cellY = (r: number): number => r + 0.5;
/** Front face of the blocks. */
export const FACE_Z = 0.43;
/** Where the held piece hovers: over the knock-out cord, in front of the battlements. */
export const HAND_Y = 10.9;

const BLOCK = 0.94;
/** Side towers sit back so they never hide the outer columns at a 3/4 angle. */
const TOWER_Z = -1.05;
const CAP = 140;

type Piece = {
  alive: boolean;
  v: number;
  x: number;
  y: number;
  y0: number;
  y1: number;
  t0: number;
  dur: number;
  /** 0 idle, 1 falling (accelerating), 2 rising (smooth), 3 popping, 4 shatter (stone) */
  mode: number;
  /** Landing squash start time (or -1). */
  squashT: number;
  tilt: number;
};

type Action = { at: number; run: () => void };

export type PopInfo = { x: number; y: number; step: number; color: number; count: number };

/** Builds a crest relief geometry: extruded outlines, scaled into a block face. */
const crestGeometry = (id: number): THREE.BufferGeometry => {
  const crest = CRESTS[id];
  if (!crest) throw new Error(`crest ${id}`);
  const geos: THREE.BufferGeometry[] = [];
  for (const part of crest.parts) {
    const shape = new THREE.Shape(part.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of part.holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.016,
      bevelSegments: 2,
      curveSegments: 4,
    });
    g.translate(0, 0, (part.lift ?? 0) * 0.6);
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  const merged = mergeGeometries(geos, false);
  if (!merged) throw new Error('merge failed');
  merged.scale(0.74, 0.74, 0.8);
  merged.translate(0, 0, FACE_Z - 0.005);
  merged.computeVertexNormals();
  return merged;
};

/**
 * A rounded field boulder: a smooth-shaded icosphere pushed out by a few broad lobes (so it reads
 * as one rock, not a die) plus fine ridges, with baked vertex shading: crevices darker, knobs
 * lighter, and a mottled warm/cool tint. Multiply with a mid-grey material colour.
 */
export const rockGeometry = (seed: number, radius = 0.5, detail = 2): THREE.BufferGeometry => {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const rand = seeded(seed);
  const lobes = Array.from({ length: 8 }, () => {
    const d = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return { d, a: (rand() - 0.42) * 0.32, k: 1.5 + rand() * 3.5 };
  });
  const ph = rand() * 6.28;
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 1;
    for (const l of lobes) r += l.a * Math.pow(Math.max(0, v.dot(l.d)), l.k);
    const ridge = Math.sin(v.x * 9 + v.y * 4 + ph) * Math.sin(v.z * 8 - v.y * 3 + ph * 0.7);
    r += ridge * 0.035 + Math.sin(v.y * 17 + v.x * 6 + ph) * 0.015;
    pos.setXYZ(i, v.x * r * radius, v.y * r * radius * 0.88, v.z * r * radius);
    // Baked light: cavities and the underside darker, knobs and the top a touch lighter.
    const shade = Math.min(1.12, Math.max(0.52, 0.86 + (r - 1) * 1.5 + ridge * 0.06 + v.y * 0.1));
    const mott = 0.5 + 0.5 * Math.sin(v.x * 5.3 + v.z * 3.1 + ph * 1.3) * Math.sin(v.y * 4.7 - ph);
    col[i * 3] = shade * (0.97 + mott * 0.07);
    col[i * 3 + 1] = shade * (0.97 + mott * 0.03);
    col[i * 3 + 2] = shade * (1.0 - mott * 0.05);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
};

export class Wall {
  readonly group = new THREE.Group();
  private pieces: Piece[] = [];
  private grid: (Piece | null)[] = new Array<Piece | null>(COLS * ROWS).fill(null);
  private actions: Action[] = [];
  private busy = 0;
  private bodies: THREE.InstancedMesh;
  private crests: THREE.InstancedMesh[] = [];
  private stones: THREE.InstancedMesh;
  private lane: THREE.Mesh;
  private laneMat: THREE.MeshBasicMaterial;
  private ghost: THREE.Group;
  private ghostCrest: THREE.Mesh[] = [];
  private hand: THREE.Group;
  private handCrest: THREE.Mesh[] = [];
  private handBody: THREE.Mesh;
  private handBodyMat: THREE.MeshStandardMaterial;
  private ghostBodyMat: THREE.MeshStandardMaterial;
  private dangerGlows: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private cracks: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; at: number }[] = [];
  private merlons: { mesh: THREE.Mesh; home: THREE.Vector3; fallT: number; dir: number; at: number }[] = [];
  private flags: THREE.Mesh[] = [];
  private fieldColors: THREE.Color[];
  private white = new THREE.Color(1, 1, 1);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private laneCol = -1;
  private laneFlash = 0;
  private handCol = 2;
  private handX = cellX(2);
  private handColor = -1;
  private damage = 0;
  /** Called when a pop becomes visible (one call per popped crest group summary). */
  onPop: (info: PopInfo, cells: PoppedCell[], stones: Pos[]) => void = () => {};
  /** Called when a piece lands (drop) for a thud. */
  onLand: (x: number, y: number, v: number) => void = () => {};
  onStoneBreak: (x: number, y: number) => void = () => {};

  constructor() {
    for (let i = 0; i < CAP; i++)
      this.pieces.push({ alive: false, v: 0, x: 0, y: 0, y0: 0, y1: 0, t0: 0, dur: 0, mode: 0, squashT: -1, tilt: 0 });
    this.fieldColors = CREST_COLORS.map((c) => new THREE.Color(c.field));

    const bodyGeo = new RoundedBoxGeometry(BLOCK, BLOCK, 0.86, 2, 0.085);
    const bodyMat = new THREE.MeshStandardMaterial({ map: blockTexture(), roughness: 0.72, metalness: 0.04 });
    this.bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, CAP);
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bodies.setColorAt(0, this.white);
    this.bodies.castShadow = true;
    this.bodies.receiveShadow = true;
    this.bodies.frustumCulled = false;
    this.group.add(this.bodies);

    const crestMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.1 });
    for (let id = 0; id < CRESTS.length; id++) {
      const mesh = new THREE.InstancedMesh(crestGeometry(id), crestMat, CAP);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.white);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.crests.push(mesh);
      this.group.add(mesh);
    }
    this.stones = new THREE.InstancedMesh(
      rockGeometry(5, 0.5, 4),
      new THREE.MeshStandardMaterial({ color: 0x8e877c, roughness: 0.93, vertexColors: true }),
      CAP,
    );
    this.stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stones.castShadow = true;
    this.stones.receiveShadow = true;
    this.stones.frustumCulled = false;
    this.group.add(this.stones);

    this.buildCastle();

    // Column highlight under the pointer.
    this.laneMat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.lane = new THREE.Mesh(new THREE.BoxGeometry(0.98, ROWS + 1.6, 0.04), this.laneMat);
    this.lane.position.set(0, (ROWS + 1.6) / 2 - 0.05, FACE_Z + 0.06);
    this.lane.renderOrder = 3;
    this.group.add(this.lane);

    // Landing preview and the held piece.
    this.ghostBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false, roughness: 0.6 });
    this.ghost = new THREE.Group();
    this.ghost.add(new THREE.Mesh(bodyGeo, this.ghostBodyMat));
    const ghostCrestMat = new THREE.MeshStandardMaterial({ color: BONE, transparent: true, opacity: 0.55, depthWrite: false });
    for (let id = 0; id < CRESTS.length; id++) {
      const g = this.crests[id]!.geometry;
      const mesh = new THREE.Mesh(g, ghostCrestMat);
      this.ghostCrest.push(mesh);
      this.ghost.add(mesh);
    }
    this.ghost.visible = false;
    this.group.add(this.ghost);

    this.handBodyMat = new THREE.MeshStandardMaterial({ map: bodyMat.map, roughness: 0.6, emissive: 0x332211, emissiveIntensity: 0.4 });
    this.hand = new THREE.Group();
    this.handBody = new THREE.Mesh(bodyGeo, this.handBodyMat);
    this.handBody.castShadow = true;
    this.hand.add(this.handBody);
    const handCrestMat = new THREE.MeshStandardMaterial({ color: BONE, roughness: 0.45, metalness: 0.1 });
    for (let id = 0; id < CRESTS.length; id++) {
      const mesh = new THREE.Mesh(this.crests[id]!.geometry, handCrestMat);
      this.handCrest.push(mesh);
      this.hand.add(mesh);
    }
    this.hand.visible = false;
    this.group.add(this.hand);
  }

  private buildCastle(): void {
    const st = new THREE.Group();
    const light = masonryTexture('light', 4, 8);
    const backTex = light.clone();
    backTex.needsUpdate = true;
    backTex.repeat.set(1.6, 2.7);
    // Wall body behind the bay (the same dressed stone as the towers, so the band above the top
    // row reads as wall, not timber), and the bay face: a 6 x 10 grid of shallow weathered niches
    // the crest blocks slot into (empty cells read as wall, and columns read at a glance).
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 10.7, 0.7),
      new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.95, color: 0xc9bfae }),
    );
    back.position.set(0, 10.7 / 2 - 0.05, -0.8);
    back.receiveShadow = true;
    back.castShadow = true;
    st.add(back);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(COLS, ROWS),
      new THREE.MeshStandardMaterial({ map: socketTexture(), roughness: 0.92 }),
    );
    face.position.set(0, ROWS / 2, -0.44);
    face.receiveShadow = true;
    st.add(face);

    const stoneMat = (rx: number, ry: number, tint = 0xffffff): THREE.MeshStandardMaterial => {
      const t = light.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, color: tint });
    };

    // Parapet and walkway at the knock-out height.
    const parapetMat = stoneMat(3, 0.4);
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 0.8), parapetMat);
    parapet.position.set(0, ROWS + 0.25, -1.0);
    parapet.castShadow = parapet.receiveShadow = true;
    st.add(parapet);
    const merlonGeo = new THREE.BoxGeometry(0.56, 0.7, 0.62);
    const merlonMat = stoneMat(0.5, 0.5);
    for (let i = 0; i <= COLS; i++) {
      const mesh = new THREE.Mesh(merlonGeo, merlonMat);
      const home = new THREE.Vector3(i - COLS / 2, ROWS + 0.85, -1.05);
      mesh.position.copy(home);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.merlons.push({ mesh, home, fallT: -1, dir: i < COLS / 2 ? -1 : 1, at: [0.55, 0.3, 0.8, 0.15, 0.65, 0.4, 0.9][i] ?? 1 });
    }
    // Knock-out line: a red-gold cord just under the battlements.
    const koLine = new THREE.Mesh(
      new THREE.BoxGeometry(6.1, 0.05, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xb3261e, emissive: 0xb3261e, emissiveIntensity: 0.6 }),
    );
    koLine.position.set(0, ROWS + 0.01, -0.42);
    st.add(koLine);

    // Side towers with crenellated tops, conical caps and banners.
    const towerGeo = new THREE.CylinderGeometry(1.12, 1.25, 13.2, 20, 1, false);
    const towerMat = stoneMat(3, 3.2);
    const capGeo = new THREE.ConeGeometry(1.0, 2.2, 16);
    const capMat = new THREE.MeshStandardMaterial({ color: 0x2f4f8a, roughness: 0.7 });
    const ringGeo = new THREE.CylinderGeometry(1.42, 1.3, 0.5, 20);
    const tMerlonGeo = new THREE.BoxGeometry(0.42, 0.55, 0.32);
    const flagTex = bannerTexture(CREST_COLORS[0]!.css, '#e5b22a', 0);
    for (const side of [-1, 1]) {
      const x = side * 4.35;
      const tower = new THREE.Mesh(towerGeo, towerMat);
      tower.position.set(x, 13.2 / 2 - 0.1, TOWER_Z);
      tower.castShadow = tower.receiveShadow = true;
      st.add(tower);
      const ring = new THREE.Mesh(ringGeo, towerMat);
      ring.position.set(x, 13.2, TOWER_Z);
      ring.castShadow = true;
      st.add(ring);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2;
        const mer = new THREE.Mesh(tMerlonGeo, merlonMat);
        mer.position.set(x + Math.cos(a) * 1.28, 13.7, TOWER_Z + Math.sin(a) * 1.28);
        mer.rotation.y = -a;
        mer.castShadow = true;
        st.add(mer);
      }
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 1.2, 14), towerMat);
      turret.position.set(x, 14.0, TOWER_Z - 0.2);
      st.add(turret);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(x, 15.7, TOWER_Z - 0.2);
      cap.castShadow = true;
      st.add(cap);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6), new THREE.MeshStandardMaterial({ color: 0x3a2a1a }));
      pole.position.set(x, 17.4, TOWER_Z - 0.2);
      st.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 1.4, 8, 1),
        new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }),
      );
      flag.rotation.z = -Math.PI / 2;
      flag.position.set(x + side * 0.72, 17.75, TOWER_Z - 0.2);
      flag.scale.x = 0.62;
      if (side < 0) flag.scale.y = -1;
      this.flags.push(flag);
      this.group.add(flag);
      // Arrow slits.
      for (const y of [4, 8]) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), new THREE.MeshBasicMaterial({ color: 0x15100c }));
        slit.position.set(x - side * 0.25, y, TOWER_Z + 1.16);
        st.add(slit);
      }
      // Curtain wall running off to the side, angled back into the distance.
      const run = new THREE.Group();
      // The right-hand run (the valley side) is a low outer wall so it never hides the trebuchet.
      const runH = side > 0 ? 2.6 : 4.8;
      run.position.set(x + side * 0.9, 0, TOWER_Z - 0.2);
      run.rotation.y = side * 0.5;
      const curtain = new THREE.Mesh(new THREE.BoxGeometry(10, runH, 1.4), stoneMat(4.5, runH / 4.8, 0xd0c6b8));
      curtain.position.set(side * 5, runH / 2 - 0.05, 0);
      curtain.castShadow = curtain.receiveShadow = true;
      run.add(curtain);
      for (let k = 0; k < 8; k++) {
        const mer = new THREE.Mesh(merlonGeo, merlonMat);
        mer.position.set(side * (0.6 + k * 1.25), runH + 0.3, 0.3);
        mer.castShadow = true;
        run.add(mer);
      }
      st.add(run);
    }
    mergeStatic(st);
    this.group.add(st);

    // Damage: crack decals that fade in as you fall behind or get hit.
    const crackMats = [crackTexture(101), crackTexture(202), crackTexture(303)].map(
      (map) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, color: 0x000000 }),
    );
    const crackSpots: Array<[number, number, number, number, number, number]> = [
      // x, y, z, size, ry, threshold
      [-4.2, 9.5, TOWER_Z + 1.2, 2.2, -0.25, 0.15],
      [4.4, 6.0, TOWER_Z + 1.24, 2.4, 0.2, 0.3],
      [-4.5, 3.2, TOWER_Z + 1.24, 2.0, -0.2, 0.5],
      [1.6, 10.3, -0.59, 1.6, 0, 0.4],
      [4.2, 11.3, TOWER_Z + 1.18, 1.8, 0.25, 0.65],
      [-1.8, 10.3, -0.59, 1.5, 0, 0.8],
    ];
    crackSpots.forEach(([x, y, z, size, ry, at], i) => {
      const mat = crackMats[i % crackMats.length]!.clone();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = ry;
      mesh.renderOrder = 2;
      this.cracks.push({ mesh, at });
      this.group.add(mesh);
    });

    // Danger glow behind the top of each column.
    const dangerMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let c = 0; c < COLS; c++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 3.2), dangerMat.clone());
      mesh.position.set(cellX(c), ROWS - 1.5, -0.44);
      this.dangerGlows.push(mesh);
      this.group.add(mesh);
    }
  }

  // ------------------------------------------------------------------ pieces

  private alloc(v: number, c: number, y: number): Piece {
    const p = this.pieces.find((x) => !x.alive) ?? this.pieces[0]!;
    p.alive = true;
    p.v = v;
    p.x = cellX(c);
    p.y = p.y0 = p.y1 = y;
    p.t0 = 0;
    p.dur = 0;
    p.mode = 0;
    p.squashT = -1;
    p.tilt = (Math.random() - 0.5) * 0.03;
    return p;
  }

  private moveTo(p: Piece, y1: number, now: number, dur: number, mode: number): void {
    p.y0 = p.y;
    p.y1 = y1;
    p.t0 = now;
    p.dur = dur;
    p.mode = mode;
  }

  private enqueue(minAt: number, dur: number, run: () => void, now: number): void {
    // Keep visual lag bounded: compress when actions pile up.
    const lag = this.busy - now;
    const k = lag > 0.6 ? 0.4 : lag > 0.3 ? 0.7 : 1;
    const at = Math.max(now, this.busy, minAt);
    this.busy = at + dur * k;
    this.actions.push({ at, run });
  }

  /** Replaces the whole board instantly (new run / resync). */
  reset(cells: number[]): void {
    for (const p of this.pieces) p.alive = false;
    this.grid.fill(null);
    this.actions.length = 0;
    this.busy = 0;
    cells.forEach((v, i) => {
      if (v === EMPTY) return;
      const c = i % COLS;
      const r = Math.floor(i / COLS);
      this.grid[i] = this.alloc(v, c, cellY(r));
    });
    for (const mer of this.merlons) {
      mer.fallT = -1;
      mer.mesh.position.copy(mer.home);
      mer.mesh.rotation.set(0, 0, 0);
      mer.mesh.visible = true;
    }
    this.damage = 0;
  }

  drop(col: number, row: number, color: number, now: number): void {
    this.enqueue(now, 0.13, () => {
      const old = this.grid[row * COLS + col];
      if (old) old.alive = false;
      const p = this.alloc(color, col, HAND_Y);
      this.grid[row * COLS + col] = p;
      this.moveTo(p, cellY(row), this.clock, 0.13, 1);
      this.handColor = -1;
    }, now);
  }

  pop(cells: PoppedCell[], stones: Pos[], falls: Fall[], step: number, now: number): void {
    this.enqueue(now, 0.12, () => {
      let sx = 0;
      let sy = 0;
      const counts = [0, 0, 0, 0];
      for (const cell of cells) {
        const p = this.grid[cell.r * COLS + cell.c];
        sx += cellX(cell.c);
        sy += cellY(cell.r);
        counts[cell.color] = (counts[cell.color] ?? 0) + 1;
        if (p) {
          p.mode = 3;
          p.t0 = this.clock;
          p.y = cellY(cell.r);
          this.grid[cell.r * COLS + cell.c] = null;
        }
      }
      for (const st of stones) {
        const p = this.grid[st.r * COLS + st.c];
        if (p) {
          p.mode = 4;
          p.t0 = this.clock;
          this.grid[st.r * COLS + st.c] = null;
        }
        this.onStoneBreak(cellX(st.c), cellY(st.r));
      }
      let best = 0;
      for (let i = 1; i < 4; i++) if ((counts[i] ?? 0) > (counts[best] ?? 0)) best = i;
      const n = Math.max(1, cells.length);
      this.onPop({ x: sx / n, y: sy / n, step, color: best, count: cells.length }, cells, stones);
    }, now);
    this.enqueue(now, 0.11, () => {
      // Apply falls bottom-up so a piece never overwrites one that still has to move.
      for (const f of falls) {
        const from = f.fromR * COLS + f.c;
        const p = this.grid[from];
        if (!p) continue;
        this.grid[from] = null;
        this.grid[f.toR * COLS + f.c] = p;
        this.moveTo(p, cellY(f.toR), this.clock, 0.11, 1);
      }
    }, now);
  }

  rise(row: number[], now: number): void {
    this.enqueue(now, 0.24, () => {
      for (let r = ROWS - 1; r >= 0; r--) {
        for (let c = 0; c < COLS; c++) {
          const p = this.grid[r * COLS + c];
          if (!p) continue;
          this.grid[r * COLS + c] = null;
          if (r + 1 < ROWS) {
            this.grid[(r + 1) * COLS + c] = p;
            this.moveTo(p, cellY(r + 1), this.clock, 0.24, 2);
          } else {
            p.alive = false;
          }
        }
      }
      row.forEach((v, c) => {
        const p = this.alloc(v, c, cellY(-1));
        this.grid[c] = p;
        this.moveTo(p, cellY(0), this.clock, 0.24, 2);
      });
    }, now);
  }

  /** Boulders that landed on the stack. `delay` lets the boulder finish its dive first. */
  land(cells: Pos[], now: number, delay: number): void {
    this.enqueue(now + delay, 0.05, () => {
      for (const cell of cells) {
        const i = cell.r * COLS + cell.c;
        if (this.grid[i]) this.grid[i]!.alive = false;
        const p = this.alloc(STONE, cell.c, cellY(cell.r) + 0.25);
        p.squashT = this.clock;
        this.grid[i] = p;
        this.moveTo(p, cellY(cell.r), this.clock, 0.06, 1);
      }
    }, now);
  }

  /** Reconciles the visual grid with the engine board after the queued animations. */
  sync(cells: number[], now: number): void {
    const snap = cells.slice();
    this.enqueue(now, 0, () => {
      for (let i = 0; i < COLS * ROWS; i++) {
        const v = snap[i] ?? EMPTY;
        const p = this.grid[i];
        if (v === EMPTY) {
          if (p) {
            p.alive = false;
            this.grid[i] = null;
          }
        } else if (!p || p.v !== v) {
          if (p) p.alive = false;
          const r = Math.floor(i / COLS);
          this.grid[i] = this.alloc(v, i % COLS, cellY(r));
        } else if (p.mode === 0) {
          p.y = cellY(Math.floor(i / COLS));
        }
      }
    }, now);
  }

  // ------------------------------------------------------------------ pointer UI

  setLane(col: number | null): void {
    this.laneCol = col ?? -1;
    if (col !== null) this.handCol = col;
  }

  flashLane(col: number): void {
    this.laneCol = col;
    this.laneFlash = 1;
  }

  /** Held piece above the battlements and landing preview (null hides both). */
  setHand(color: number | null, landRow: number | null): void {
    this.hand.visible = color !== null;
    this.ghost.visible = color !== null && landRow !== null && this.laneCol >= 0;
    if (color === null) return;
    if (color !== this.handColor) {
      this.handColor = color;
      this.handBodyMat.color.copy(this.fieldColors[color] ?? this.white);
      this.ghostBodyMat.color.copy(this.fieldColors[color] ?? this.white);
      this.handCrest.forEach((m, i) => (m.visible = i === color));
      this.ghostCrest.forEach((m, i) => (m.visible = i === color));
    }
    if (landRow !== null && this.laneCol >= 0) this.ghost.position.set(cellX(this.laneCol), cellY(landRow), 0);
  }

  setDanger(heights: number[], t: number): void {
    for (let c = 0; c < COLS; c++) {
      const h = heights[c] ?? 0;
      const lvl = h >= ROWS - 1 ? 1 : h >= ROWS - 2 ? 0.6 : 0;
      const glow = this.dangerGlows[c]!;
      glow.material.opacity = lvl * (0.35 + 0.25 * Math.sin(t * 9 + c));
      glow.visible = lvl > 0;
    }
  }

  /** 0..1 wall damage (display only): cracks appear and merlons topple. */
  setDamage(d: number): void {
    this.damage = d;
  }

  /** Battlement merlon index nearest column x (for a KO breach). */
  breach(x: number, now: number): void {
    let best = this.merlons[0];
    for (const m of this.merlons) if (best && Math.abs(m.home.x - x) < Math.abs(best.home.x - x)) best = m;
    if (best && best.fallT < 0) best.fallT = now;
  }

  // ------------------------------------------------------------------ frame

  private clock = 0;

  update(now: number, dt: number): void {
    this.clock = now;
    while (this.actions.length > 0 && (this.actions[0]?.at ?? Infinity) <= now) this.actions.shift()?.run();

    let nb = 0;
    let ns = 0;
    const nc = [0, 0, 0, 0];
    for (const p of this.pieces) {
      if (!p.alive) continue;
      let scale = 1;
      let sqY = 1;
      let flash = 0;
      if (p.mode === 1 || p.mode === 2) {
        const u = p.dur > 0 ? Math.min(1, (now - p.t0) / p.dur) : 1;
        const e = p.mode === 1 ? u * u : u * u * (3 - 2 * u);
        p.y = p.y0 + (p.y1 - p.y0) * e;
        if (u >= 1) {
          p.mode = 0;
          if (p.y1 < p.y0 - 0.5 && p.v !== STONE) {
            p.squashT = now;
            this.onLand(p.x, p.y, p.v);
          }
        }
      } else if (p.mode === 3) {
        const u = (now - p.t0) / 0.13;
        if (u >= 1) {
          p.alive = false;
          continue;
        }
        flash = 1 - u * 0.5;
        scale = u < 0.35 ? 1 + 0.22 * (u / 0.35) : 1.22 * (1 - (u - 0.35) / 0.65);
      } else if (p.mode === 4) {
        const u = (now - p.t0) / 0.12;
        if (u >= 1) {
          p.alive = false;
          continue;
        }
        scale = 1 - u;
      }
      if (p.squashT >= 0) {
        const u = (now - p.squashT) / 0.16;
        if (u >= 1) p.squashT = -1;
        else sqY = 1 - 0.14 * Math.sin(u * Math.PI);
      }
      this.p.set(p.x, p.y - (1 - sqY) * 0.45, 0);
      this.e.set(0, 0, p.tilt);
      this.q.setFromEuler(this.e);
      this.s.set(scale * (2 - sqY), scale * sqY, scale);
      this.m.compose(this.p, this.q, this.s);
      if (p.v === STONE) {
        this.stones.setMatrixAt(ns++, this.m);
        continue;
      }
      const base = this.fieldColors[p.v] ?? this.white;
      this.c.copy(base).lerp(this.white, flash * 0.85);
      this.bodies.setMatrixAt(nb, this.m);
      this.bodies.setColorAt(nb++, this.c);
      const cm = this.crests[p.v];
      if (cm) {
        const k = nc[p.v]!;
        cm.setMatrixAt(k, this.m);
        cm.setColorAt(k, this.c.setHex(BONE).lerp(this.white, flash));
        nc[p.v] = k + 1;
      }
    }
    this.bodies.count = nb;
    this.bodies.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    this.stones.count = ns;
    this.stones.instanceMatrix.needsUpdate = true;
    this.crests.forEach((cm, i) => {
      cm.count = nc[i] ?? 0;
      cm.instanceMatrix.needsUpdate = true;
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
    });

    // Lane and held piece.
    this.laneFlash = Math.max(0, this.laneFlash - dt * 4);
    if (this.laneCol >= 0) this.lane.position.x = cellX(this.laneCol);
    const target = this.laneCol >= 0 ? 0.14 + this.laneFlash * 0.3 : this.laneFlash * 0.3;
    this.laneMat.opacity += (target - this.laneMat.opacity) * Math.min(1, dt * 14);
    const hx = cellX(this.handCol);
    this.handX += (hx - this.handX) * Math.min(1, dt * 18);
    this.hand.position.set(this.handX, HAND_Y + Math.sin(now * 3) * 0.06, 0.1);
    this.hand.rotation.set(Math.sin(now * 1.7) * 0.05, Math.sin(now * 1.3) * 0.12, 0);
    this.ghostBodyMat.opacity = 0.28 + 0.12 * Math.sin(now * 6);

    // Flags flutter.
    for (const f of this.flags) f.rotation.x = Math.sin(now * 2.3 + f.position.x) * 0.25;

    // Damage.
    for (const cr of this.cracks) {
      const mat = cr.mesh.material;
      const target = this.damage >= cr.at ? Math.min(0.85, (this.damage - cr.at) * 4 + 0.35) : 0;
      mat.opacity += (target - mat.opacity) * Math.min(1, dt * 3);
      cr.mesh.visible = mat.opacity > 0.01;
    }
    for (const mer of this.merlons) {
      if (mer.fallT < 0 && this.damage >= mer.at) mer.fallT = now;
      if (mer.fallT < 0) continue;
      const u = Math.min(1, (now - mer.fallT) / 0.7);
      mer.mesh.position.set(mer.home.x + mer.dir * u * 0.4, mer.home.y - u * u * 3.2, mer.home.z - u * 1.2);
      mer.mesh.rotation.set(-u * 1.6, 0, mer.dir * u * 0.8);
      mer.mesh.visible = u < 1;
    }
  }
}
