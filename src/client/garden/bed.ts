// The garden planter: a chunky wooden box of soil the produce crates stack in (6 x 10) with
// Clover inside on top of the stack, a decorative top rail, flower pots that topple as you fall behind, and the falling crates.
// Same piece bookkeeping as Classic's wall (it mirrors engine events); only the look differs.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EMPTY, STONE, type Fall, type PoppedCell, type Pos } from '../../shared/engine/board';
import { mergeStatic } from './lib/merge';
import { PRODUCE, acornGeometry, artKind, crateTexture, produceGeometry } from './produce';
import { inkMaterial, outlineGeometry, toon } from './toon';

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

/** Produce model on a crate's front face. */
const crestGeometry = (id: number): THREE.BufferGeometry => {
  const g = produceGeometry(id);
  // As big as fits inside the crate's frame (leaf tips and turnip roots never poke into the
  // crates above or below), centred on the face.
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const k = Math.min(1.25, 0.74 / (bb.max.y - bb.min.y), 0.74 / (bb.max.x - bb.min.x));
  g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, 0);
  g.scale(k, k, k);
  g.translate(0, 0, FACE_Z + 0.08);
  return g;
};

export class Bed {
  readonly group = new THREE.Group();
  private pieces: Piece[] = [];
  private grid: (Piece | null)[] = new Array<Piece | null>(COLS * ROWS).fill(null);
  private actions: Action[] = [];
  private busy = 0;
  private bodies: THREE.InstancedMesh;
  private crests: THREE.InstancedMesh[] = [];
  private stones: THREE.InstancedMesh;
  private stoneInk: THREE.InstancedMesh;
  private stoneRim: THREE.InstancedMesh;
  private stoneShadow: THREE.InstancedMesh;
  private shadowM = new THREE.Matrix4();
  private shadowP = new THREE.Vector3();
  private shadowS = new THREE.Vector3();
  private shadowQ = new THREE.Quaternion();
  private lane: THREE.Mesh;
  private laneMat: THREE.MeshBasicMaterial;
  private ghost: THREE.Group;
  private ghostCrest: THREE.Mesh[] = [];
  private hand: THREE.Group;
  private handCrest: THREE.Mesh[] = [];
  private handBody: THREE.Mesh;
  private handBodyMat: THREE.MeshToonMaterial;
  private ghostBodyMat: THREE.MeshToonMaterial;
  private dangerGlows: THREE.Mesh[] = [];
  private merlons: { mesh: THREE.Mesh; home: THREE.Vector3; fallT: number; dir: number; at: number }[] = [];
  private flags: THREE.Mesh[] = [];
  private fieldColors: THREE.Color[];
  private inkBodies: THREE.InstancedMesh;
  private white = new THREE.Color(1, 1, 1);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private laneCol = -1;
  private laneFlash = 0;
  private laneAlert = false;
  private handCol = 2;
  private handX = cellX(2);
  private handColor = -1;
  private damage = 0;
  /** Rabbit Run: where the held crest is (it hovers over the rabbit and falls); null in Classic. */
  handPose: { x: number; y: number; z: number; s: number } | null = null;
  /** Called when a pop becomes visible (one call per popped crest group summary). */
  onPop: (info: PopInfo, cells: PoppedCell[], stones: Pos[]) => void = () => {};
  /** Called when a piece lands (drop) for a thud. */
  onLand: (x: number, y: number, v: number) => void = () => {};
  onStoneBreak: (x: number, y: number) => void = () => {};

  constructor() {
    for (let i = 0; i < CAP; i++)
      this.pieces.push({ alive: false, v: 0, x: 0, y: 0, y0: 0, y1: 0, t0: 0, dur: 0, mode: 0, squashT: -1, tilt: 0 });
    this.fieldColors = PRODUCE.map((c) => new THREE.Color(c.crate).lerp(new THREE.Color(0xffffff), 0.15));

    const bodyGeo = new RoundedBoxGeometry(BLOCK - 0.04, BLOCK - 0.04, 0.82, 3, 0.14);
    const bodyMat = toon(0xffffff, { map: crateTexture() });
    this.bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, CAP);
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bodies.setColorAt(0, this.white);
    this.bodies.castShadow = true;
    this.bodies.receiveShadow = true;
    this.bodies.frustumCulled = false;
    this.group.add(this.bodies);
    // Ink outlines around each crate (shares the crate instance matrices).
    this.inkBodies = new THREE.InstancedMesh(outlineGeometry(bodyGeo, 0.035), inkMaterial(), CAP);
    this.inkBodies.instanceMatrix = this.bodies.instanceMatrix;
    this.inkBodies.frustumCulled = false;
    this.group.add(this.inkBodies);

    const crestMat = toon(0xffffff, { vertexColors: true });
    for (let id = 0; id < PRODUCE.length; id++) {
      const mesh = new THREE.InstancedMesh(crestGeometry(id), crestMat, CAP);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.white);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.crests.push(mesh);
      this.group.add(mesh);
    }
    // Acorns that landed in the planter: one big acorn lying in its cell (cap up, tipped a little).
    const stoneGeo = acornGeometry();
    // At 0.85 size (never taller than the cell), resting on the block or soil below: its lowest
    // point on the cell floor, the contact shadow under it (at 0.7 and centred it seemed to float).
    stoneGeo.rotateZ(0.5);
    stoneGeo.computeBoundingBox();
    const sb = stoneGeo.boundingBox ?? new THREE.Box3(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 0.5, 0));
    const sk = Math.min(0.85, 0.96 / Math.max(0.01, sb.max.y - sb.min.y));
    stoneGeo.scale(sk, sk, sk);
    stoneGeo.translate(0, -0.48 - sb.min.y * sk, 0);
    this.stones = new THREE.InstancedMesh(stoneGeo, toon(0xffffff, { vertexColors: true }), CAP);
    const stoneInk = new THREE.InstancedMesh(outlineGeometry(stoneGeo, 0.035), inkMaterial(), CAP);
    stoneInk.instanceMatrix = this.stones.instanceMatrix;
    stoneInk.frustumCulled = false;
    this.stoneInk = stoneInk;
    // A thin pale rim outside the ink, so a landed acorn always separates from the soil.
    const stoneRim = new THREE.InstancedMesh(outlineGeometry(stoneGeo, 0.075), new THREE.MeshBasicMaterial({ color: 0xfff0d2, side: THREE.BackSide }), CAP);
    stoneRim.instanceMatrix = this.stones.instanceMatrix;
    stoneRim.frustumCulled = false;
    this.stoneRim = stoneRim;
    // The pale rim read as a flat sticker on the crates: the acorn sits in its cell on a soft contact
    // shadow instead, with the same ink weight as the crates (the rim mesh stays, unused).
    this.stoneShadow = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x2a170a, transparent: true, opacity: 0.3, depthWrite: false }),
      CAP,
    );
    this.stoneShadow.frustumCulled = false;
    this.stoneShadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.stoneShadow, stoneInk);
    this.stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stones.castShadow = true;
    this.stones.receiveShadow = true;
    this.stones.frustumCulled = false;
    this.group.add(this.stones);

    this.buildPlanter();

    // Column highlight under the pointer.
    this.laneMat = new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    // On the planter face only (rail to floor): above the rail it read as a pale square floating in the sky.
    this.lane = new THREE.Mesh(new THREE.BoxGeometry(0.98, ROWS, 0.04), this.laneMat);
    this.lane.position.set(0, ROWS / 2 - 0.05, FACE_Z + 0.06);
    this.lane.renderOrder = 3;
    this.group.add(this.lane);

    // Landing preview and the held piece.
    this.ghostBodyMat = new THREE.MeshToonMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false });
    this.ghost = new THREE.Group();
    this.ghost.add(new THREE.Mesh(bodyGeo, this.ghostBodyMat));
    const ghostCrestMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
    for (let id = 0; id < PRODUCE.length; id++) {
      const g = this.crests[id]!.geometry;
      const mesh = new THREE.Mesh(g, ghostCrestMat);
      this.ghostCrest.push(mesh);
      this.ghost.add(mesh);
    }
    this.ghost.visible = false;
    this.group.add(this.ghost);

    this.handBodyMat = toon(0xffffff, { map: bodyMat.map, emissive: 0x221100, emissiveIntensity: 0.3 });
    this.hand = new THREE.Group();
    this.handBody = new THREE.Mesh(bodyGeo, this.handBodyMat);
    this.handBody.castShadow = true;
    this.hand.add(this.handBody, new THREE.Mesh(this.inkBodies.geometry, inkMaterial()));
    const handCrestMat = crestMat;
    for (let id = 0; id < PRODUCE.length; id++) {
      const mesh = new THREE.Mesh(this.crests[id]!.geometry, handCrestMat);
      this.handCrest.push(mesh);
      this.hand.add(mesh);
    }
    this.hand.visible = false;
    this.group.add(this.hand);
  }

  private buildPlanter(): void {
    const st = new THREE.Group();
    const wood = toon(0xd9a066, { map: plankTexture() });
    const woodDark = toon(0xa8693a);
    const ink = (m: THREE.Mesh, w = 0.045): THREE.Mesh => {
      const o = new THREE.Mesh(outlineGeometry(m.geometry, w), inkMaterial());
      o.position.copy(m.position);
      o.rotation.copy(m.rotation);
      return o;
    };
    // Soil bed behind the crates: dark crumbly earth with faint row furrows.
    const back = new THREE.Mesh(new THREE.BoxGeometry(6.3, ROWS + 0.2, 0.7), toon(0x7a4a2a));
    back.position.set(0, ROWS / 2 - 0.05, -0.8);
    back.receiveShadow = true;
    st.add(back);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS), toon(0xffffff, { map: soilTexture() }));
    face.position.set(0, ROWS / 2, -0.44);
    face.receiveShadow = true;
    st.add(face);
    // Side boards: chunky planks with rounded post caps.
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new RoundedBoxGeometry(0.75, ROWS + 1.1, 1.5, 3, 0.18), wood);
      post.position.set(side * 3.42, (ROWS + 1.1) / 2 - 0.05, -0.45);
      post.castShadow = post.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 10), woodDark);
      cap.position.set(side * 3.42, ROWS + 1.15, -0.45);
      cap.scale.y = 0.7;
      cap.castShadow = true;
      st.add(post, cap, ink(post), ink(cap));
      // A big sunflower on each side.
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 6), toon(0x4fa83a));
      stem.position.set(side * 4.5, 3, -1.4);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), toon(0x5cc04a));
      leaf.scale.set(1, 0.3, 0.5);
      leaf.position.set(side * 4.85, 2.4, -1.4);
      leaf.rotation.z = side * 0.4;
      st.add(stem, leaf);
      const head = new THREE.Group();
      head.position.set(side * 4.5, 6.2, -1.3);
      const petals = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 14), toon(0xffd23a));
      petals.rotation.x = Math.PI / 2;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 14), toon(0x7a4520));
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 0.05;
      head.add(petals, disc, ink(petals, 0.04));
      this.flags.push(head as unknown as THREE.Mesh);
      this.group.add(head);
    }
    // The top rail: a broad plank with an ink edge (decoration; Clover lives inside the planter).
    // It sits behind the crates so falling crates and Clover on a full column pass in front of it.
    const rail = new THREE.Mesh(new RoundedBoxGeometry(6.9, 0.55, 0.55, 3, 0.14), wood);
    rail.position.set(0, ROWS + 0.36, -0.98);
    rail.castShadow = rail.receiveShadow = true;
    st.add(rail, ink(rail));
    // Bottom board and a strip of grass at the foot.
    const foot = new THREE.Mesh(new RoundedBoxGeometry(6.9, 0.5, 1.5, 3, 0.14), woodDark);
    foot.position.set(0, -0.2, -0.3);
    st.add(foot);
    // Knock-out line: a red and white ribbon just under the rail.
    const koLine = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.07, 0.05), new THREE.MeshBasicMaterial({ color: 0xff5a5a }));
    koLine.position.set(0, ROWS + 0.02, -0.42);
    st.add(koLine);
    mergeStatic(st);
    this.group.add(st);

    // Flower pots along the back of the rail: they topple off one by one as you fall behind.
    const potGeo = new THREE.CylinderGeometry(0.26, 0.19, 0.42, 10);
    const potMat = toon(0xe0784a);
    const bloomMats = [0xff6fa3, 0xffd23a, 0xb38cff, 0xff8a5a].map((c) => toon(c));
    const potInk = outlineGeometry(potGeo, 0.03);
    for (let i = 0; i <= COLS; i++) {
      const mesh = new THREE.Mesh(potGeo, potMat);
      const bloom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), bloomMats[i % bloomMats.length]);
      bloom.position.y = 0.42;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), toon(0x4fa83a));
      leaf.scale.set(1.5, 0.4, 0.8);
      leaf.position.set(0.12, 0.26, 0);
      mesh.add(bloom, leaf, new THREE.Mesh(potInk, inkMaterial()));
      // Small and low on the rail, so the crate hovering over the planter has a clear band above them.
      const home = new THREE.Vector3(i - COLS / 2, ROWS + 0.76, -0.95);
      mesh.position.copy(home);
      mesh.scale.setScalar(0.78);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.merlons.push({ mesh, home, fallT: -1, dir: i < COLS / 2 ? -1 : 1, at: [0.55, 0.3, 0.8, 0.15, 0.65, 0.4, 0.9][i] ?? 1 });
    }

    // Danger glow behind the top of each column.
    const dangerMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0, depthWrite: false });
    for (let c = 0; c < COLS; c++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 3.2), dangerMat.clone());
      mesh.position.set(cellX(c), ROWS - 1.5, -0.43);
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

  /** A crate lands in (col, row), falling from `fromY` (the held piece's height by default). */
  drop(col: number, row: number, color: number, now: number, fromY = HAND_Y): void {
    this.enqueue(now, 0.13, () => {
      const old = this.grid[row * COLS + col];
      if (old) old.alive = false;
      const p = this.alloc(color, col, Math.max(fromY, cellY(row)));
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

  /** Rabbit Run: the lane marks the column a crate is committed to (warm, pulsing). */
  setLaneAlert(on: boolean): void {
    if (on === this.laneAlert) return;
    this.laneAlert = on;
    this.laneMat.color.setHex(on ? 0xff8a2a : 0xfff6b0);
  }

  /** World y of the top of the stack in column c as shown (0 on the soil): what Clover stands on. */
  surfaceY(c: number): number {
    let top = 0;
    if (c < 0 || c >= COLS) return top;
    for (let r = 0; r < ROWS; r++) {
      const p = this.grid[r * COLS + c];
      if (p && p.alive) top = Math.max(top, p.y + (BLOCK - 0.04) / 2);
    }
    return Math.min(ROWS, top);
  }

  flashLane(col: number): void {
    this.laneCol = col;
    this.laneFlash = 1;
  }

  /** Held piece above the battlements and landing preview (null hides both). */
  setHand(kind: number | null, landRow: number | null): void {
    const color = kind === null ? null : artKind(kind);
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
      (glow.material as THREE.MeshBasicMaterial).opacity = lvl * (0.35 + 0.25 * Math.sin(t * 9 + c));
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
        this.shadowP.set(p.x, p.y - 0.47 * scale + 0.01, 0.08);
        this.shadowS.set(0.9 * scale, 1, 0.75 * scale);
        this.shadowM.compose(this.shadowP, this.shadowQ, this.shadowS);
        this.stoneShadow.setMatrixAt(ns, this.shadowM);
        this.stones.setMatrixAt(ns++, this.m);
        continue;
      }
      const art = artKind(p.v);
      const base = this.fieldColors[art] ?? this.white;
      this.c.copy(base).lerp(this.white, flash * 0.85);
      this.bodies.setMatrixAt(nb, this.m);
      this.bodies.setColorAt(nb++, this.c);
      const cm = this.crests[art];
      if (cm) {
        const k = nc[art]!;
        cm.setMatrixAt(k, this.m);
        cm.setColorAt(k, this.white);
        nc[art] = k + 1;
      }
    }
    this.bodies.count = nb;
    this.inkBodies.count = nb;
    this.bodies.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    this.stones.count = this.stoneInk.count = this.stoneRim.count = this.stoneShadow.count = ns;
    this.stoneShadow.instanceMatrix.needsUpdate = true;
    this.stones.instanceMatrix.needsUpdate = true;
    this.crests.forEach((cm, i) => {
      cm.count = nc[i] ?? 0;
      cm.instanceMatrix.needsUpdate = true;
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
    });

    // Lane and held piece.
    this.laneFlash = Math.max(0, this.laneFlash - dt * 4);
    if (this.laneCol >= 0) this.lane.position.x = cellX(this.laneCol);
    const target = this.laneCol >= 0 ? (this.laneAlert ? 0.2 + 0.07 * Math.sin(now * 18) : 0.1) + this.laneFlash * 0.3 : this.laneFlash * 0.3;
    this.laneMat.opacity += (target - this.laneMat.opacity) * Math.min(1, dt * 14);
    const hx = cellX(this.handCol);
    this.handX += (hx - this.handX) * Math.min(1, dt * 18);
    if (this.handPose) {
      this.hand.position.set(this.handPose.x, this.handPose.y, this.handPose.z);
      this.hand.scale.setScalar(this.handPose.s);
    } else {
      this.hand.position.set(this.handX, HAND_Y + Math.sin(now * 3) * 0.06, 0.1);
      this.hand.scale.setScalar(1);
    }
    this.hand.rotation.set(Math.sin(now * 1.7) * 0.05, Math.sin(now * 1.3) * 0.12, 0);
    this.ghostBodyMat.opacity = 0.28 + 0.12 * Math.sin(now * 6);

    // Flags flutter.
    for (const f of this.flags) f.rotation.z = Math.sin(now * 1.4 + f.position.x) * 0.08;

    // Damage.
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

/**
 * Soil face, painted like a picture-book cutaway: three soft strata (warm topsoil, mid loam, deep
 * clay) with wavy borders and a few fine lines, a handful of placed pebbles and root threads near
 * the top, and quiet grooves on the column lines so the six columns read. No random speckle.
 */
const soilTexture = (): THREE.CanvasTexture => {
  const W = 384;
  const H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const band = (y0: number, y1: number, top: string, bottom: string, amp: number, ph: number): void => {
    const grd = g.createLinearGradient(0, y0, 0, y1);
    grd.addColorStop(0, top);
    grd.addColorStop(1, bottom);
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, y0);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.021 + ph) * amp + Math.sin(x * 0.057 + ph * 2) * amp * 0.4);
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  // Light, cool loam (not dark warm brown), so acorns, shadows and all four crate colours read
  // clearly against it.
  band(0, 230, '#b49e88', '#a8927c', 0, 0);
  band(190, 440, '#9c8a7a', '#93806f', 9, 1.3);
  band(410, 640, '#8a7a6e', '#827165', 11, 4.1);
  // Fine strata lines.
  g.lineWidth = 2;
  for (const [y, a, ph] of [
    [120, 0.1, 0.4],
    [300, 0.12, 2.2],
    [360, 0.08, 5.1],
    [520, 0.12, 3.3],
    [590, 0.08, 1.7],
  ] as const) {
    g.strokeStyle = `rgba(40, 20, 8, ${a})`;
    g.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const yy = y + Math.sin(x * 0.03 + ph) * 4;
      if (x === 0) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
  // Root threads hanging from the top.
  g.strokeStyle = 'rgba(236, 214, 182, 0.6)';
  g.lineCap = 'round';
  for (const [x, len, bend] of [
    [44, 70, 10],
    [150, 52, -8],
    [262, 84, 12],
    [338, 46, -6],
  ] as const) {
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + bend, len * 0.35, x - bend, len * 0.7, x + bend * 0.5, len);
    g.stroke();
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x + bend * 0.2, len * 0.45);
    g.quadraticCurveTo(x + bend * 1.6, len * 0.6, x + bend * 2.2, len * 0.75);
    g.stroke();
  }
  // Placed pebbles: pale stones with a lit top and a shadow below.
  for (const [x, y, r] of [
    [86, 270, 9],
    [100, 282, 5],
    [300, 210, 7],
    [212, 470, 10],
    [36, 560, 7],
    [350, 600, 8],
    [176, 140, 5],
  ] as const) {
    g.fillStyle = 'rgba(30, 14, 4, 0.35)';
    g.beginPath();
    g.ellipse(x + 1, y + 3, r * 1.25, r * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c9b293';
    g.beginPath();
    g.ellipse(x, y, r * 1.25, r * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 246, 225, 0.7)';
    g.beginPath();
    g.ellipse(x - r * 0.3, y - r * 0.3, r * 0.55, r * 0.28, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Column grooves: a soft dark line with a lit edge.
  for (let i = 1; i < 6; i++) {
    const x = i * 64;
    g.fillStyle = 'rgba(30, 14, 4, 0.28)';
    g.fillRect(x - 2, 0, 3, H);
    g.fillStyle = 'rgba(255, 220, 170, 0.12)';
    g.fillRect(x + 1, 0, 2, H);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Planks: soft horizontal boards with darker seams. */
const plankTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(110, 60, 25, 0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    g.beginPath();
    g.moveTo(0, 6 + i * 11);
    g.bezierCurveTo(40, 3 + i * 11, 90, 9 + i * 11, 128, 6 + i * 11);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
