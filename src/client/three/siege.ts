// The rival's side of the valley and everything that crosses it: the fortress (which crumbles
// as your lead grows), the trebuchet (which really throws each ghost volley), the boulders on
// their arcs, your interceptor bolts that smash them and the fire shots your chains send back.
// Display only: all timing comes from engine state (attacks, events, scores).

import * as THREE from 'three';
import type { Fx } from './fx';
import { mergeStatic } from './merge';
import { masonryTexture, bannerTexture, softDot } from './textures';
import { CREST_COLORS } from './crests';
import { COLS, FACE_Z, ROWS, cellX, cellY, rockGeometry } from './wall';
import { FORT_SITE, TREB_SITE, terrainHeight } from './terrain';

const TREB_POS = new THREE.Vector3(TREB_SITE.x, 0, TREB_SITE.z);
const FORT_POS = new THREE.Vector3(FORT_SITE.x, 0, FORT_SITE.z);
/** Points kept per boulder trail, and their spacing (world units). */
const TRAIL_N = 20;
const TRAIL_STEP = 0.7;
const BOULDER_SCALE = 1.45;
const ARM_LONG = 6.2;
const ARM_SHORT = 1.7;
const PIVOT_Y = 4.3;
const COCKED = -0.5;
const RELEASE = 1.75;
const SWING_END = 2.45;
const SWING_LEAD = 0.42;
const RELOAD = 2.4;

type Boulder = {
  active: boolean;
  attack: number;
  idx: number;
  col: number;
  fireT: number;
  landT: number;
  height: number;
  /** 0 flying, 1 diving onto the wall, 2 doomed (bolt in flight) */
  state: number;
  diveT0: number;
  diveFrom: THREE.Vector3;
  diveTo: THREE.Vector3;
  ko: boolean;
  doomT: number;
  pos: THREE.Vector3;
  spin: number;
  /** Recent positions, newest first (count in `trailN`). */
  trail: THREE.Vector3[];
  trailN: number;
};

type Shot = {
  active: boolean;
  kind: 0 | 1; // 0 fire shot to the rival, 1 interceptor bolt
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  dur: number;
  height: number;
  pos: THREE.Vector3;
  target: Boulder | null;
};

/**
 * How a fortress part breaks. Every style keeps the part on the plinth and out of its neighbours:
 * - burn: a banner chars and shrivels up toward its rod, then is gone.
 * - crumble: a wall section (pivot at its foot) slumps to a low ruin; nothing sinks into the plinth.
 * - lean: a tower (pivot at its foot) tips outward about its outer foot, cap and drum as one piece.
 * - topple: the keep roof lifts clear of the battlements, slides off sideways, drops beside the
 *   keep and shatters on the plinth, leaving an open, smoking keep top.
 */
type BreakStyle = 'burn' | 'crumble' | 'lean' | 'topple';

type Part = {
  obj: THREE.Object3D;
  style: BreakStyle;
  at: number;
  /** Visual clock time the part broke (-1: intact). Breaks are one-way within a run. */
  breakT: number;
  amt: number;
  home: THREE.Vector3;
  rot: THREE.Euler;
  fallDir: number;
  /** Fort-local point the smoke rises from once broken. */
  smoke: THREE.Vector3;
  /** Lean: drum radius at the foot. */
  radius: number;
};

export class Siege {
  readonly group = new THREE.Group();
  private fort = new THREE.Group();
  private treb = new THREE.Group();
  private arm = new THREE.Group();
  private counterweight: THREE.Mesh;
  private sling: THREE.Mesh;
  private releaseWorld = new THREE.Vector3();
  private boulders: Boulder[] = [];
  private shots: Shot[] = [];
  private boulderMesh: THREE.InstancedMesh;
  private boulderXray: THREE.InstancedMesh;
  private rockGeo: THREE.BufferGeometry;
  private rockMat: THREE.MeshStandardMaterial;
  private trailMesh: THREE.Mesh;
  private shadowMesh: THREE.InstancedMesh;
  private camera: THREE.Camera | null = null;
  /** Height of the boulder arcs above the straight line (world units), fitted to the view. */
  arcLift = 2.2;
  private shotMesh: THREE.InstancedMesh;
  private markers: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private beams: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private parts: Part[] = [];
  private hitSpots: THREE.Vector3[] = [];
  private banners: THREE.Mesh[] = [];
  private fireTimes: number[] = [];
  private damage = 0;
  private cheerT = -10;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private s = new THREE.Vector3();
  private ta = new THREE.Vector3();
  private tc = new THREE.Vector3();
  private colFire = new THREE.Color(0xffa040);
  private colBolt = new THREE.Color(0xfff0b0);
  private colSmoke = new THREE.Color(0x3a332c);
  private colDust = new THREE.Color(0xb9a888);
  private colRock = new THREE.Color(0x8a8378);
  private landOrder: number[] = new Array<number>(COLS).fill(0);
  /** Boulder smashed in the air. */
  onSmash: (p: THREE.Vector3) => void = () => {};
  /** Boulder crashed into the wall (ko: it hit the battlements of a full column). */
  onCrash: (p: THREE.Vector3, ko: boolean) => void = () => {};
  /** A fire shot hit the rival fortress. */
  onRivalHit: (p: THREE.Vector3) => void = () => {};
  onLaunch: () => void = () => {};

  constructor(private fx: Fx) {
    for (let i = 0; i < 24; i++)
      this.boulders.push({
        active: false,
        attack: 0,
        idx: 0,
        col: 0,
        fireT: 0,
        landT: 0,
        height: 0,
        state: 0,
        diveT0: 0,
        diveFrom: new THREE.Vector3(),
        diveTo: new THREE.Vector3(),
        ko: false,
        doomT: 0,
        pos: new THREE.Vector3(),
        spin: 0,
        trail: Array.from({ length: TRAIL_N }, () => new THREE.Vector3()),
        trailN: 0,
      });
    for (let i = 0; i < 40; i++)
      this.shots.push({ active: false, kind: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), t0: 0, dur: 1, height: 0, pos: new THREE.Vector3(), target: null });

    this.rockGeo = rockGeometry(9, 0.5, 6);
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x9a9285, roughness: 0.9, vertexColors: true });
    this.boulderMesh = new THREE.InstancedMesh(this.rockGeo, this.rockMat, 24);
    // X-ray pass: where a boulder passes behind a tower or the battlements it still shows (slightly
    // dimmed), so a volley can be followed all the way in. Shares the instance matrices.
    this.boulderXray = new THREE.InstancedMesh(
      this.rockGeo,
      new THREE.MeshStandardMaterial({ color: 0x9a9285, roughness: 0.9, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, depthFunc: THREE.GreaterDepth }),
      24,
    );
    this.boulderXray.instanceMatrix = this.boulderMesh.instanceMatrix;
    this.boulderXray.frustumCulled = false;
    this.boulderXray.renderOrder = 6;
    this.boulderXray.count = 0;
    this.boulderMesh.castShadow = true;
    this.boulderMesh.frustumCulled = false;
    this.boulderMesh.count = 0;
    this.shotMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.22, 1),
      new THREE.MeshBasicMaterial({ color: 0xffd080 }),
      40,
    );
    this.shotMesh.frustumCulled = false;
    this.shotMesh.count = 0;
    this.shotMesh.setColorAt(0, this.colFire);
    this.group.add(this.boulderMesh, this.boulderXray, this.shotMesh);
    this.trailMesh = makeTrailMesh(24 * (TRAIL_N - 1));
    this.shadowMesh = makeBlobMesh(24);
    this.group.add(this.trailMesh, this.shadowMesh);

    // Landing reticles and drop beams.
    const ret = reticleTexture();
    for (let i = 0; i < 12; i++) {
      const mk = new THREE.Mesh(
        new THREE.PlaneGeometry(1.25, 1.25),
        new THREE.MeshBasicMaterial({ map: ret, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, color: 0xff5040 }),
      );
      mk.renderOrder = 8;
      mk.visible = false;
      this.markers.push(mk);
      const beam = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 1),
        new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      beam.renderOrder = 3;
      beam.visible = false;
      this.beams.push(beam);
      this.group.add(mk, beam);
    }

    this.buildFortress();
    this.counterweight = new THREE.Mesh();
    this.sling = new THREE.Mesh();
    this.buildTrebuchet();
  }

  // ------------------------------------------------------------------ construction

  private buildFortress(): void {
    const base = FORT_POS.clone();
    base.y = terrainHeight(base.x, base.z) - 0.4;
    this.fort.position.copy(base);
    this.fort.scale.setScalar(1.05);
    this.group.add(this.fort);
    const wallTex = masonryTexture('rival', 4, 8);
    const mat = (rx: number, ry: number): THREE.MeshStandardMaterial => {
      const t = wallTex.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, color: 0xc9b9a6 });
    };
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8e2a20, roughness: 0.75 });
    const merGeo = new THREE.BoxGeometry(0.7, 0.8, 0.7);
    const merMat = mat(0.4, 0.4);
    const add = (o: THREE.Object3D, style: BreakStyle, at: number, smokeY = 2, radius = 0): void => {
      this.fort.add(o);
      if (o instanceof THREE.Group) mergeStatic(o);
      o.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = false;
          c.receiveShadow = false;
        }
      });
      this.parts.push({
        obj: o,
        style,
        at,
        breakT: -1,
        amt: 0,
        home: o.position.clone(),
        rot: o.rotation.clone(),
        fallDir: o.position.x >= 0 ? 1 : -1,
        smoke: o.position.clone().add(new THREE.Vector3(0, smokeY, 0)),
        radius,
      });
    };

    // Plinth on the hilltop.
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(13, 15, 2.4, 9), mat(6, 0.6));
    plinth.position.y = 0.4;
    this.fort.add(plinth);

    // Curtain wall segments (front) with merlons; each segment breaks on its own.
    const segs = [-5.2, 0, 5.2];
    segs.forEach((x, i) => {
      const seg = new THREE.Group();
      seg.position.set(x, 1.6, 6.5);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5, 1.6), mat(2, 1.2));
      wall.position.y = 2.5;
      seg.add(wall);
      for (let k = 0; k < 4; k++) {
        const mer = new THREE.Mesh(merGeo, merMat);
        mer.position.set(-1.95 + k * 1.3, 5.4, 0.3);
        seg.add(mer);
      }
      if (i === 1) {
        // Gatehouse arch (dark) and a hanging banner.
        const gate = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 0.2), new THREE.MeshBasicMaterial({ color: 0x1a120c }));
        gate.position.set(0, 1.3, 0.82);
        seg.add(gate);
      }
      add(seg, 'crumble', [0.35, 0.5, 0.25][i] ?? 0.5, 5);
    });

    // Corner towers.
    const towerGeo = new THREE.CylinderGeometry(1.7, 1.9, 9, 14);
    const capGeo = new THREE.ConeGeometry(2.1, 3.4, 14);
    [-8.4, 8.4].forEach((x, i) => {
      const t = new THREE.Group();
      t.position.set(x, 1.6, 6.2);
      const body = new THREE.Mesh(towerGeo, mat(3, 2));
      body.position.y = 4.5;
      t.add(body);
      const cap = new THREE.Mesh(capGeo, roofMat);
      cap.position.y = 10.7;
      t.add(cap);
      add(t, 'lean', i === 0 ? 0.6 : 0.72, 9, 1.9);
    });

    // Keep: tall block, battlements, pyramid roof, banner pole.
    const keep = new THREE.Group();
    keep.position.set(0, 1.6, 0);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(7, 11, 6), mat(3, 2.5));
    kb.position.y = 5.5;
    keep.add(kb);
    for (let k = 0; k < 5; k++) {
      for (const z of [-2.7, 2.7]) {
        const mer = new THREE.Mesh(merGeo, merMat);
        mer.position.set(-2.8 + k * 1.4, 11.4, z);
        keep.add(mer);
      }
    }
    const win = new THREE.MeshBasicMaterial({ color: 0x2a1810 });
    for (const [x, y] of [
      [-1.6, 7.5],
      [1.6, 7.5],
      [0, 4.2],
    ] as const) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.1), win);
      w.position.set(x, y, 3.03);
      keep.add(w);
    }
    add(keep, 'crumble', 0.95, 11);
    const roof = new THREE.Group();
    roof.position.set(0, 12.6, 0);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(4.4, 4.2, 4), roofMat);
    rf.rotation.y = Math.PI / 4;
    rf.position.y = 2.1;
    roof.add(rf);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4), new THREE.MeshStandardMaterial({ color: 0x2a1a10 }));
    pole.position.y = 5.6;
    roof.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.9, 8, 1),
      new THREE.MeshStandardMaterial({ map: bannerTexture(CREST_COLORS[1]!.css, '#2b1a0f', 1), side: THREE.DoubleSide }),
    );
    flag.rotation.z = -Math.PI / 2;
    flag.position.set(1.4, 6.4, 0);
    flag.scale.set(0.7, 1, 1);
    roof.add(flag);
    this.banners.push(flag);
    add(roof, 'topple', 0.85, 0);

    // Hanging war banners on the curtain wall (they burn first: the earliest visible sign of
    // damage). Each banner has its own material so it can char on its own.
    const bTex = bannerTexture(CREST_COLORS[1]!.css, '#2b1a0f', 1);
    [-5.2, 5.2].forEach((x, i) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), new THREE.MeshStandardMaterial({ map: bTex, side: THREE.DoubleSide }));
      b.position.set(x, 5.2, 7.35);
      this.banners.push(b);
      add(b, 'burn', i === 0 ? 0.06 : 0.15, 0);
    });

    this.fort.updateMatrixWorld(true);
    for (const [x, y, z] of [
      [-5, 5, 7.3],
      [0, 6, 7.3],
      [5, 5, 7.3],
      [-8.4, 9, 7.6],
      [8.4, 9, 7.6],
      [0, 11, 3.1],
      [-2, 9, 3.1],
      [2, 9, 3.1],
    ] as const)
      this.hitSpots.push(this.fort.localToWorld(new THREE.Vector3(x, y + 1.6, z)));
  }

  private buildTrebuchet(): void {
    const pos = TREB_POS.clone();
    pos.y = terrainHeight(pos.x, pos.z);
    this.treb.position.copy(pos);
    this.treb.scale.setScalar(1.0);
    // Face the wall.
    this.treb.lookAt(new THREE.Vector3(0, pos.y, 0));
    this.group.add(this.treb);
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5535, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.9 });
    const beam = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0, m = wood): THREE.Mesh => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.rotation.set(rx, 0, rz);
      b.castShadow = true;
      this.treb.add(b);
      return b;
    };
    // Skids and cross beams.
    beam(0.35, 0.35, 6, -1.1, 0.2, 0);
    beam(0.35, 0.35, 6, 1.1, 0.2, 0);
    beam(2.6, 0.3, 0.3, 0, 0.3, -2.6);
    beam(2.6, 0.3, 0.3, 0, 0.3, 2.6);
    // A-frames.
    for (const x of [-1.0, 1.0]) {
      beam(0.25, 4.8, 0.25, x, 2.2, -0.95, -0.42);
      beam(0.25, 4.8, 0.25, x, 2.2, 0.95, 0.42);
    }
    beam(2.4, 0.22, 0.22, 0, PIVOT_Y, 0, 0, 0, dark);
    // Wheels.
    const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.2, 12);
    for (const x of [-1.35, 1.35])
      for (const z of [-2.2, 2.2]) {
        const w = new THREE.Mesh(wheelGeo, dark);
        w.rotation.z = Math.PI / 2;
        w.position.set(x, 0.5, z);
        this.treb.add(w);
      }
    // Arm (rotates about local x through the pivot). Long end points to local -z at angle 0.
    this.arm.position.set(0, PIVOT_Y, 0);
    this.arm.userData.dynamic = true;
    this.treb.add(this.arm);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, ARM_LONG + ARM_SHORT), wood);
    armMesh.position.z = (ARM_SHORT - ARM_LONG) / 2;
    armMesh.castShadow = true;
    this.arm.add(armMesh);
    this.counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.1), dark);
    this.counterweight.position.set(0, -0.8, ARM_SHORT);
    this.counterweight.castShadow = true;
    this.arm.add(this.counterweight);
    this.sling = new THREE.Mesh(this.rockGeo, this.rockMat);
    this.sling.scale.setScalar(BOULDER_SCALE);
    this.sling.position.set(0, -0.35, -ARM_LONG);
    this.arm.add(this.sling);
    // Precompute the release point in world space.
    this.arm.rotation.x = RELEASE;
    this.treb.updateMatrixWorld(true);
    this.sling.getWorldPosition(this.releaseWorld);
    this.arm.rotation.x = COCKED;
    mergeStatic(this.treb);
  }

  // ------------------------------------------------------------------ run control

  reset(fireTimes: number[]): void {
    this.fireTimes = fireTimes.slice();
    for (const b of this.boulders) {
      b.active = false;
      b.trailN = 0;
    }
    for (const s of this.shots) s.active = false;
    for (const p of this.parts) {
      p.amt = 0;
      p.breakT = -1;
      p.obj.position.copy(p.home);
      p.obj.rotation.copy(p.rot);
      p.obj.scale.setScalar(1);
      p.obj.visible = true;
      if (p.style === 'burn' && p.obj instanceof THREE.Mesh) { const m = p.obj.material; if (m instanceof THREE.MeshStandardMaterial) m.color.setRGB(1, 1, 1); }
    }
    this.damage = 0;
  }

  /** The trebuchet looses a volley: one boulder per stone, arcs end at `landT` over each column. */
  fire(attack: number, cols: number[], now: number, landT: number): void {
    cols.forEach((col, idx) => {
      const b = this.boulders.find((x) => !x.active);
      if (!b) return;
      b.active = true;
      b.attack = attack;
      b.idx = idx;
      b.col = col;
      b.fireT = now;
      b.landT = Math.max(now + 0.8, landT - 0.08 * idx);
      b.height = this.arcLift * (0.85 + idx * 0.1 + (col % 2) * 0.08);
      b.trailN = 0;
      b.state = 0;
      b.ko = false;
      b.spin = Math.random() * 6;
      b.pos.copy(this.releaseWorld);
    });
    this.fx.dust(this.releaseWorld, this.colDust, 6, 0.8, 2.2, 1.2, 0.6);
    this.onLaunch();
  }

  /** Your chain step smashes `count` boulders of `attack` (the last ones in its list). */
  smash(attack: number, from: number, count: number, now: number): void {
    for (let i = from; i < from + count; i++) {
      const b = this.boulders.find((x) => x.active && x.attack === attack && x.idx === i && x.state === 0);
      if (!b) continue;
      b.state = 2;
      const dur = 0.22;
      b.doomT = now + dur;
      const to = this.boulderAt(b, b.doomT, this.v2);
      const sh = this.spawnShot(1, this.v.set(cellX(b.col), ROWS + 0.9, -0.4), to, now, dur, 0.6);
      if (sh) sh.target = b;
      this.fx.glow(this.v, this.colBolt, 1.2, 0.25);
    }
  }

  /**
   * Boulders of `attack` (indices 0..cols.length-1) dive into their columns. `rows[i]` is the
   * landing row, or -1 if the column was full (they crash into the battlements: knock-out).
   */
  land(attack: number, rows: number[], now: number): number {
    const dive = 0.17;
    rows.forEach((row, i) => {
      const b = this.boulders.find((x) => x.active && x.attack === attack && x.idx === i && x.state === 0);
      if (!b) return;
      b.state = 1;
      b.diveT0 = now;
      b.diveFrom.copy(b.pos);
      b.ko = row < 0;
      b.diveTo.set(cellX(b.col), row < 0 ? ROWS + 0.4 : cellY(row), row < 0 ? -0.6 : 0);
    });
    return dive;
  }

  /** A fire shot from your popped crests toward the rival fortress. */
  answer(x: number, y: number, now: number, power: number): void {
    const spot = this.hitSpots[Math.floor(Math.random() * this.hitSpots.length)] ?? this.fort.position;
    this.v2.copy(spot).add(this.v.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, 0));
    this.spawnShot(0, this.v.set(x, y, FACE_Z + 0.2), this.v2, now, 1.25 + Math.random() * 0.15, 9 + power * 2);
  }

  /** World positions of boulders in the air (debug / capture script). */
  boulderPositions(): THREE.Vector3[] {
    return this.boulders.filter((b) => b.active).map((b) => b.pos.clone());
  }

  /** Boulders currently in the air (flying, doomed or diving). */
  inFlight(): number {
    let n = 0;
    for (const b of this.boulders) if (b.active) n++;
    return n;
  }

  /** The camera the trails face. */
  setCamera(cam: THREE.Camera): void {
    this.camera = cam;
  }

  /**
   * Picks the tallest arc (up to 14 units) whose boulders stay where `visible` says the player can
   * see them, for the outer columns and the highest volley slot. Display only: the flight time and
   * the landing are unchanged.
   */
  fitArcs(visible: (p: THREE.Vector3) => boolean): number {
    const probe: Boulder = { ...this.boulders[0]!, fireT: 0, landT: 1, pos: new THREE.Vector3() };
    for (let lift = 14; lift > 1.5; lift -= 0.5) {
      let ok = true;
      for (const col of [0, COLS - 1]) {
        probe.col = col;
        probe.height = lift * 1.4;
        for (let u = 0.15; u < 0.95 && ok; u += 0.1) ok = visible(this.boulderAt(probe, u, this.v));
      }
      if (ok) {
        this.arcLift = lift;
        return lift;
      }
    }
    this.arcLift = 1.5;
    return 1.5;
  }

  cheer(now: number): void {
    this.cheerT = now;
  }

  setDamage(d: number): void {
    this.damage = d;
  }

  /** Debug only (?debug): force the fortress damage level, null to follow the duel again. */
  debugDamage: number | null = null;

  /** Debug only: a camera spot that frames the fortress (position, look-at). */
  fortressView(): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const look = this.fort.position.clone().add(new THREE.Vector3(0, 7, 0));
    return { pos: look.clone().add(new THREE.Vector3(-6, 6, 38)), look };
  }

  private spawnShot(kind: 0 | 1, from: THREE.Vector3, to: THREE.Vector3, now: number, dur: number, height: number): Shot | null {
    const s = this.shots.find((x) => !x.active);
    if (!s) return null;
    s.active = true;
    s.kind = kind;
    s.from.copy(from);
    s.to.copy(to);
    s.pos.copy(from);
    s.t0 = now;
    s.dur = dur;
    s.height = height;
    s.target = null;
    return s;
  }

  /** Boulder position at time t on its arc (into out). */
  private boulderAt(b: Boulder, t: number, out: THREE.Vector3): THREE.Vector3 {
    const u = Math.min(1, Math.max(0, (t - b.fireT) / (b.landT - b.fireT)));
    const x1 = cellX(b.col);
    const y1 = ROWS + 1.1;
    const z1 = 0.1;
    const p0 = this.releaseWorld;
    out.set(p0.x + (x1 - p0.x) * u, p0.y + (y1 - p0.y) * u + b.height * 4 * u * (1 - u), p0.z + (z1 - p0.z) * u);
    return out;
  }

  // ------------------------------------------------------------------ frame

  update(now: number, dt: number, heights: number[], playing: boolean): void {
    this.updateTrebuchet(now);
    this.landOrder.fill(0);
    let nb = 0;
    let nm = 0;
    for (const b of this.boulders) {
      if (!b.active) continue;
      if (b.state === 0 || b.state === 2) {
        this.boulderAt(b, now, b.pos);
        if (now >= b.landT) b.pos.y += Math.sin(now * 14 + b.idx) * 0.04; // held at the wall: wobble
        if (b.state === 2 && now >= b.doomT) {
          b.active = false;
          this.fx.chunks(b.pos, this.colRock, 10, 6, 0.28, 2);
          this.fx.sparkBurst(b.pos, 0xffc060, 24, 7, 0.45, 0.5);
          this.fx.dust(b.pos, this.colDust, 5, 0.8, 1.6, 1.0, 0.2);
          this.onSmash(b.pos);
          continue;
        }
        // Landing reticle while it is in the air (only for live, un-doomed boulders).
        if (b.state === 0 && playing && nm < this.markers.length) {
          const h = (heights[b.col] ?? 0) + (this.landOrder[b.col] ?? 0);
          this.landOrder[b.col] = (this.landOrder[b.col] ?? 0) + 1;
          const mk = this.markers[nm]!;
          const beam = this.beams[nm]!;
          nm++;
          const row = Math.min(ROWS - 1, h);
          const u = Math.min(1, Math.max(0, (now - b.fireT) / (b.landT - b.fireT)));
          mk.visible = true;
          mk.position.set(cellX(b.col), cellY(row), FACE_Z + 0.12);
          const pulse = 0.85 + 0.15 * Math.sin(now * (8 + u * 14));
          mk.scale.setScalar(pulse * (1.25 - 0.35 * u));
          mk.material.opacity = 0.55 + 0.45 * u;
          const top = ROWS + 1.2;
          const bottom = cellY(row) + 0.5;
          beam.visible = top > bottom;
          beam.position.set(cellX(b.col), (top + bottom) / 2, FACE_Z + 0.1);
          beam.scale.set(1, Math.max(0.01, top - bottom), 1);
          beam.material.opacity = 0.06 + 0.12 * u;
        }
      } else if (b.state === 1) {
        const u = Math.min(1, (now - b.diveT0) / 0.17);
        b.pos.lerpVectors(b.diveFrom, b.diveTo, u * u);
        if (u >= 1) {
          b.active = false;
          this.fx.chunks(b.pos, this.colRock, b.ko ? 22 : 12, b.ko ? 8 : 5, 0.3, 3);
          this.fx.dust(b.pos, this.colDust, b.ko ? 14 : 8, 1.2, 2.0, 1.6, 0.5);
          this.fx.sparkBurst(b.pos, 0xffd090, 10, 4, 0.3, 0.4);
          this.onCrash(b.pos, b.ko);
          continue;
        }
      }
      if (b.state === 0 && Math.random() < 0.3) this.fx.dust(b.pos, this.colDust, 1, 0.05, 0.9, 0.9, 0.1, 0.3);
      this.pushTrail(b);
      b.spin += dt * 4;
      this.e.set(b.spin, b.spin * 0.7, 0);
      this.q.setFromEuler(this.e);
      this.s.setScalar(b.state === 1 ? BOULDER_SCALE - 0.5 * Math.min(1, (now - b.diveT0) / 0.17) : BOULDER_SCALE);
      this.m.compose(b.pos, this.q, this.s);
      this.boulderMesh.setMatrixAt(nb++, this.m);
    }
    for (let i = nm; i < this.markers.length; i++) {
      this.markers[i]!.visible = false;
      this.beams[i]!.visible = false;
    }
    this.boulderMesh.count = this.boulderXray.count = nb;
    this.boulderMesh.visible = this.boulderXray.visible = nb > 0;
    this.boulderMesh.instanceMatrix.needsUpdate = true;
    this.updateTrails();
    this.updateShadows();

    let ns = 0;
    for (const s of this.shots) {
      if (!s.active) continue;
      const u = Math.min(1, (now - s.t0) / s.dur);
      s.pos.lerpVectors(s.from, s.to, u);
      s.pos.y += s.height * 4 * u * (1 - u);
      if (s.kind === 1 && s.target) {
        // Home in on the boulder's actual position.
        s.pos.lerp(s.target.pos, u * u);
      }
      if (u >= 1) {
        s.active = false;
        if (s.kind === 0) {
          this.fx.sparkBurst(s.pos, 0xffa030, 34, 7, 1.3, 0.8, 3);
          this.fx.dust(s.pos, this.colSmoke, 6, 1.0, 3.5, 2.2, 1.2, 0.6);
          this.fx.chunks(s.pos, 0xa89a88, 6, 5, 0.45, 3);
          this.onRivalHit(s.pos);
        }
        continue;
      }
      const glowCol = s.kind === 0 ? this.colFire : this.colBolt;
      this.fx.glow(s.pos, glowCol, s.kind === 0 ? 1.5 : 0.6, s.kind === 0 ? 0.45 : 0.2);
      if (s.kind === 0 && Math.random() < 0.7) this.fx.dust(s.pos, this.colSmoke, 1, 0.1, 1.0, 1.1, 0.3, 0.4);
      this.s.setScalar(s.kind === 0 ? 1.3 : 0.7);
      this.m.compose(s.pos, this.q.identity(), this.s);
      this.shotMesh.setMatrixAt(ns, this.m);
      this.shotMesh.setColorAt(ns++, glowCol);
    }
    this.shotMesh.count = ns;
    this.shotMesh.visible = ns > 0;
    this.shotMesh.instanceMatrix.needsUpdate = true;
    if (this.shotMesh.instanceColor) this.shotMesh.instanceColor.needsUpdate = true;

    this.updateFortress(now, dt);
  }

  private pushTrail(b: Boulder): void {
    // The head follows the rock; a new fixed point is laid down every TRAIL_STEP of travel.
    if (b.trailN >= 2 && b.trail[1]!.distanceToSquared(b.pos) < TRAIL_STEP * TRAIL_STEP) {
      b.trail[0]!.copy(b.pos);
      return;
    }
    // Shift (recycling the last vector) and insert the new head.
    const last = b.trail.pop()!;
    b.trail.unshift(last.copy(b.pos));
    b.trailN = Math.min(TRAIL_N, b.trailN + 1);
  }

  /** One camera-facing ribbon per flying boulder, wide at the rock and fading to nothing. */
  private updateTrails(): void {
    const geo = this.trailMesh.geometry;
    const pos = geo.getAttribute('position');
    const alpha = geo.getAttribute('alpha');
    const cam = this.camera;
    let n = 0;
    if (cam) {
      const view = this.v;
      const side = this.v2;
      const a = this.ta;
      const c = this.tc;
      for (const b of this.boulders) {
        if (!b.active || b.trailN < 2) continue;
        const segs = b.trailN - 1;
        for (let i = 0; i < segs; i++) {
          const p0 = b.trail[i]!;
          const p1 = b.trail[i + 1]!;
          const w0 = 0.58 * (1 - i / segs) + 0.04;
          const w1 = 0.58 * (1 - (i + 1) / segs) + 0.04;
          const al0 = 0.7 * (1 - i / segs);
          const al1 = 0.7 * (1 - (i + 1) / segs);
          view.copy(cam.position).sub(p0);
          side.copy(p0).sub(p1).cross(view);
          if (side.lengthSq() < 1e-8) continue;
          side.normalize();
          // Quad p0-p1 as two triangles.
          a.copy(p0).addScaledVector(side, w0);
          c.copy(p0).addScaledVector(side, -w0);
          const b1x = p1.x + side.x * w1;
          const b1y = p1.y + side.y * w1;
          const b1z = p1.z + side.z * w1;
          const b2x = p1.x - side.x * w1;
          const b2y = p1.y - side.y * w1;
          const b2z = p1.z - side.z * w1;
          const k = n * 6;
          pos.setXYZ(k, a.x, a.y, a.z);
          pos.setXYZ(k + 1, c.x, c.y, c.z);
          pos.setXYZ(k + 2, b1x, b1y, b1z);
          pos.setXYZ(k + 3, c.x, c.y, c.z);
          pos.setXYZ(k + 4, b2x, b2y, b2z);
          pos.setXYZ(k + 5, b1x, b1y, b1z);
          alpha.setX(k, al0);
          alpha.setX(k + 1, al0);
          alpha.setX(k + 2, al1);
          alpha.setX(k + 3, al0);
          alpha.setX(k + 4, al1);
          alpha.setX(k + 5, al1);
          n++;
          if (n * 6 >= pos.count) break;
        }
      }
    }
    geo.setDrawRange(0, n * 6);
    this.trailMesh.visible = n > 0;
    if (n > 0) {
      pos.needsUpdate = true;
      alpha.needsUpdate = true;
    }
  }

  /** Soft contact shadows straight below each boulder: on the terrain, the courtyard or the wall top. */
  private updateShadows(): void {
    const mesh = this.shadowMesh;
    const fade = mesh.geometry.getAttribute('fade');
    let n = 0;
    for (const b of this.boulders) {
      if (!b.active) continue;
      const { x, z } = b.pos;
      // Over the wall itself the landing reticle marks the spot instead.
      if (Math.abs(x) < 5.6 && z > -2.6) continue;
      const floor = z > -2.5 && Math.abs(x) < 14 ? 0.03 : terrainHeight(x, z) + 0.12;
      const hgt = Math.max(0, b.pos.y - floor);
      const k = Math.min(1, hgt / 26);
      this.s.setScalar(1.5 + hgt * 0.05);
      this.m.compose(this.v.set(x, floor, z), this.q.identity(), this.s);
      mesh.setMatrixAt(n, this.m);
      fade.setX(n, 0.55 * (1 - k));
      n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    fade.needsUpdate = true;
  }

  private updateTrebuchet(now: number): void {
    // Last volley that has started its swing, and the next one.
    let last = -Infinity;
    let next = Infinity;
    for (const t of this.fireTimes) {
      if (t - SWING_LEAD <= now) last = t;
      else if (t < next) next = t;
    }
    let a: number;
    const since = now - (last - SWING_LEAD);
    if (since < 0.5) {
      const u = Math.min(1, since / 0.5);
      a = COCKED + (SWING_END - COCKED) * u * u;
    } else if (since < 2.2) {
      const k = since - 0.5;
      a = Math.PI / 2 + (SWING_END - Math.PI / 2) * Math.exp(-k * 3) * Math.cos(k * 9);
    } else {
      a = Math.PI / 2;
    }
    const toNext = next - SWING_LEAD - now;
    if (toNext < RELOAD && since >= 2.2) {
      const u = 1 - Math.max(0, toNext - 0.4) / (RELOAD - 0.4);
      const e = u * u * (3 - 2 * u);
      a = Math.PI / 2 + (COCKED - Math.PI / 2) * e;
      if (toNext < 0.4) a = COCKED + Math.sin(now * 40) * 0.01; // straining before release
    }
    this.arm.rotation.x = a;
    this.counterweight.rotation.x = -a;
    this.sling.visible = toNext < RELOAD && (since >= 0.42 || since < 0);
  }

  private updateFortress(now: number, dt: number): void {
    const d = this.debugDamage ?? this.damage;
    for (const p of this.parts) {
      if (p.breakT < 0 && d >= p.at) {
        p.breakT = now;
        this.v.copy(p.smoke);
        this.fort.localToWorld(this.v);
        this.fx.chunks(this.v, 0xa89a88, p.style === 'burn' ? 4 : 14, 6, 0.6, 4);
        this.fx.dust(this.v, this.colDust, 10, 1.8, 4, 2.4, 1.2, 0.7);
      }
      if (p.breakT < 0) continue;
      const e = now - p.breakT;
      p.amt = Math.min(1, p.amt + dt * 1.6);
      const k = p.amt * p.amt * (3 - 2 * p.amt);
      const o = p.obj;
      if (p.style === 'burn') {
        // Char, then shrivel up toward the rod (top edge stays put), then gone.
        const u = Math.min(1, e / 1.6);
        const mat = o instanceof THREE.Mesh ? o.material : null;
        if (mat instanceof THREE.MeshStandardMaterial) mat.color.setRGB(1 - 0.85 * u, 1 - 0.9 * u, 1 - 0.92 * u);
        const sy = Math.max(0.02, 1 - u * u);
        o.scale.set(1, sy, 1);
        o.position.y = p.home.y + 1.3 * (1 - sy);
        o.visible = u < 1;
        if (u < 1 && Math.random() < dt * 14) {
          o.getWorldPosition(this.v);
          this.v.y -= 1.3 * sy * this.fort.scale.y;
          this.fx.glow(this.v, this.colFire, 1.1, 0.4, 0, 1.6, 0);
        }
        continue;
      }
      if (p.style === 'crumble') {
        // Slump to a low ruin about the foot (group origin): never below the plinth.
        o.scale.set(1 + 0.04 * k, 1 - 0.58 * k, 1 + 0.06 * k);
        o.rotation.set(p.rot.x + 0.06 * k, p.rot.y, p.rot.z - p.fallDir * 0.04 * k);
      } else if (p.style === 'lean') {
        // Tip outward about the outer foot: rotate about the centre of the foot and lift by
        // r * sin(a) so the outer rim stays on the plinth.
        const a = 0.16 * k;
        o.rotation.set(p.rot.x + 0.05 * k, p.rot.y, p.rot.z - p.fallDir * a);
        o.position.set(p.home.x + p.fallDir * p.radius * (1 - Math.cos(a)), p.home.y + p.radius * Math.sin(a), p.home.z);
      } else {
        // Topple: lift clear of the merlons, slide off past the keep wall (and back, away from the
        // front towers), tip backward as it drops, shatter on the plinth.
        const lift = 1.2 * Math.min(1, e / 0.25);
        const slide = 7.2 * smoothstep(Math.min(1, Math.max(0, (e - 0.15) / 0.55)));
        const tf = Math.max(0, e - 0.6);
        const drop = Math.min(p.home.y - 1.0, 0.5 * 26 * tf * tf);
        o.position.set(p.home.x + p.fallDir * slide, p.home.y + lift - drop, p.home.z - slide * 0.12);
        o.rotation.set(p.rot.x - 0.25 * Math.min(1, e / 0.7) - tf * 2, p.rot.y, p.rot.z - p.fallDir * (0.35 * Math.min(1, e / 0.7) + tf * 3));
        if (o.visible && drop >= p.home.y - 1.0) {
          o.visible = false;
          o.getWorldPosition(this.v);
          this.fx.chunks(this.v, 0x8e2a20, 18, 7, 0.55, 4);
          this.fx.chunks(this.v, 0xa89a88, 8, 5, 0.5, 3);
          this.fx.dust(this.v, this.colDust, 12, 2, 4, 2.4, 1.2, 0.7);
        }
      }
      // A broken part smokes (the open keep top too, once its roof is gone).
      if (e > 0.6 && Math.random() < dt * 4) {
        this.v.copy(p.smoke);
        this.v.x += (Math.random() - 0.5) * 2;
        this.fort.localToWorld(this.v);
        this.fx.dust(this.v, this.colSmoke, 1, 0.3, 3.2, 3.0, 2.2, 0.55);
        if (Math.random() < 0.5) this.fx.glow(this.v, this.colFire, 0.8, 0.45, 0, 1.2, 0);
      }
    }
    const cheer = Math.max(0, 1 - (now - this.cheerT) / 1.2);
    for (const [i, b] of this.banners.entries()) {
      b.rotation.x = Math.sin(now * 2.1 + i) * 0.18 + cheer * Math.sin(now * 18) * 0.3;
    }
  }
}

const reticleTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.strokeStyle = '#ffffff';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(64, 64, 46, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 7;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * 18, 64 + Math.sin(a) * 18);
      g.lineTo(64 + Math.cos(a) * 36, 64 + Math.sin(a) * 36);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  return t;
};

/** Ribbon buffer for the boulder trails (positions and alpha rewritten each frame). */
const makeTrailMesh = (segments: number): THREE.Mesh => {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(segments * 6 * 3), 3);
  const alpha = new THREE.BufferAttribute(new Float32Array(segments * 6), 1);
  pos.setUsage(THREE.DynamicDrawUsage);
  alpha.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setAttribute('alpha', alpha);
  geo.setDrawRange(0, 0);
  // No depth test: like the x-ray boulders, the streak stays readable behind the towers.
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xd9ccb2) } },
    vertexShader: /* glsl */ `
      attribute float alpha;
      varying float vAlpha;
      void main() {
        vAlpha = alpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(uColor, vAlpha * vAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
};

/** Instanced soft dark discs lying flat (per-instance strength in the `fade` attribute). */
const makeBlobMesh = (n: number): THREE.InstancedMesh => {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.setAttribute('fade', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: { uMap: { value: softDot() } },
    vertexShader: /* glsl */ `
      attribute float fade;
      varying float vFade;
      varying vec2 vUv;
      void main() {
        vFade = fade;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vFade;
      varying vec2 vUv;
      void main() {
        float a = texture2D(uMap, vUv).a * vFade;
        gl_FragColor = vec4(0.08, 0.06, 0.04, a);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 2;
  return mesh;
};

const smoothstep = (u: number): number => u * u * (3 - 2 * u);
