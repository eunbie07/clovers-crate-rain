// Bramble's side of the garden and everything that crosses it: Bramble himself, sitting on the
// planter's right corner post and throwing each ghost volley by paw; his picnic on the lawn beside
// the planter (which comes apart as your lead grows: bunting droops, the cake slumps, the parasols
// tip); the acorns, which fly up to hang over the planter and follow Clover like the crate does,
// then drop; and the seeds your chains send back. Display only: all timing comes from engine state.

import * as THREE from 'three';
import type { Fx } from './lib/fx';
import { mergeStatic } from './lib/merge';
import { softDot } from './lib/textures';
import { COLS, FACE_Z, ROWS, cellX, cellY } from './bed';
import { meadowHeight as terrainHeight } from './terrain';
import { acornGeometry } from './produce';
import { inkMaterial, outline, outlineGeometry, toon } from './toon';
import { CHARACTER_STYLE } from './style';
import { type Face, type MouthKind, clay, eyeMaterial, eyes as eyeGeo, faceClay, faceTexture, merged as mergeMochi, mouthGeo, noseMouth, onHead, part as mochiPart, softShadow, taperBall, tintOutline, zone } from './mochi';
import { type Blob, type Skin, buildSkin, skinMesh, ss } from './skin';

const MOCHI = CHARACTER_STYLE === 'mochi';

/** Bramble's picnic: on the lawn right of the planter, in front of the fence. */
const FORT_POS = new THREE.Vector3(8.4, 0, -6.5);
/** Where Bramble sits: on top of the right corner post's cap. */
export const PERCH = new THREE.Vector3(3.42, ROWS + 1.42, -0.45);
const FOX_SCALE = 0.4;
/** Acorns hang here over the planter (above the crate) while they follow Clover. */
export const ACORN_HOVER_Y = ROWS + 3.1;
/** Lowest hang height: just over the hovering crate's badge (HOVER_Y + 0.9 in rabbit.ts). */
const ACORN_HOVER_MIN = ROWS + 2.9;
/** Acorn top over its centre (BOULDER_SCALE sized). */
const ACORN_TOP = 0.45;
/** Lowest arc fitArcs settles for (world units of lift over the straight line). */
const ARC_LIFT_MIN = 0.4;
/** Points kept per boulder trail, and their spacing (world units). */
const TRAIL_N = 20;
const TRAIL_STEP = 0.7;
const BOULDER_SCALE = 0.72;
/** Throwing arm angles (about the shoulder's x axis): wound back over his head, thrown, at rest. */
const COCKED = -2.5;
const RELEASE = -0.9;
const SWING_END = 0.5;
const SWING_LEAD = 0.3;
const RELOAD = 1.6;
const REST = 0.15;
/** Seconds an acorn takes from his paw to its place over the planter. */
const RISE = 0.55;
/** Dots per acorn drop line. */
const DOTS_PER = 10;

type Boulder = {
  active: boolean;
  attack: number;
  idx: number;
  col: number;
  /** World x the arc ends over: cellX(col) in Classic; eases after `aim` in Rabbit Run. */
  aimX: number;
  fireT: number;
  landT: number;
  height: number;
  /** 0 flying, 1 diving onto the wall, 2 doomed (bolt in flight) */
  state: number;
  /** Rabbit Run: its landing column is final (it stops following Clover and shakes). */
  locked: boolean;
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

export class Fox {
  readonly group = new THREE.Group();
  private fort = new THREE.Group();
  private arm = new THREE.Group();
  private sling: THREE.Mesh;
  private releaseWorld = new THREE.Vector3();
  private boulders: Boulder[] = [];
  private shots: Shot[] = [];
  private boulderMesh: THREE.InstancedMesh;
  private boulderXray: THREE.InstancedMesh;
  private rockGeo: THREE.BufferGeometry;
  private rockMat: THREE.Material;
  private foxBody = new THREE.Group();
  private trailMesh: THREE.Mesh;
  private shadowMesh: THREE.InstancedMesh;
  private acornInk: THREE.InstancedMesh;
  private camera: THREE.Camera | null = null;
  /** Height of the boulder arcs above the straight line (world units), fitted to the view. */
  arcLift = 2.2;
  /** Whether he shows the acorn in his paw before a throw (off in the start sheet's attract loop). */
  showHeld = true;
  /** Where the acorns hang over the planter (fitArcs lowers it under a tall top HUD). */
  hoverY = ACORN_HOVER_Y;
  private shotMesh: THREE.InstancedMesh;
  /** Dotted drop lines under the hanging acorns (gold while they follow, amber once locked). */
  private dropDots: THREE.InstancedMesh;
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
  private colFire = new THREE.Color(0xffd84a);
  private colBolt = new THREE.Color(0xffffff);
  private colSmoke = new THREE.Color(0xfff4e8);
  private colDust = new THREE.Color(0xe8d6b0);
  private colRock = new THREE.Color(0x8a5428);
  private colDotTrack = new THREE.Color(0xffe08a);
  private colDotLock = new THREE.Color(0xffa020);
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
        aimX: 0,
        fireT: 0,
        landT: 0,
        height: 0,
        state: 0,
        locked: false,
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

    this.rockGeo = acornGeometry();
    this.rockMat = toon(0xffffff, { vertexColors: true });
    this.boulderMesh = new THREE.InstancedMesh(this.rockGeo, this.rockMat, 24);
    // X-ray pass: where a boulder passes behind a tower or the battlements it still shows (slightly
    // dimmed), so a volley can be followed all the way in. Shares the instance matrices.
    this.boulderXray = new THREE.InstancedMesh(
      this.rockGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, depthFunc: THREE.GreaterDepth }),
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
    const acornInk = new THREE.InstancedMesh(outlineGeometry(this.rockGeo, 0.05), inkMaterial(), 24);
    acornInk.instanceMatrix = this.boulderMesh.instanceMatrix;
    acornInk.frustumCulled = false;
    acornInk.count = 0;
    this.acornInk = acornInk;
    this.group.add(this.boulderMesh, acornInk, this.boulderXray, this.shotMesh);
    this.trailMesh = makeTrailMesh(24 * (TRAIL_N - 1));
    this.shadowMesh = makeBlobMesh(24);
    this.group.add(this.trailMesh, this.shadowMesh);

    // Dotted drop lines: a column of gold dots under each hanging acorn, down to just over the
    // landing spot (the spot itself gets a soft shadow under Clover, see rabbit.ts).
    this.dropDots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }), 24 * DOTS_PER);
    this.dropDots.frustumCulled = false;
    this.dropDots.renderOrder = 3;
    this.dropDots.count = 0;
    this.dropDots.setColorAt(0, this.colDotTrack);
    this.group.add(this.dropDots);

    this.buildFortress();
    this.sling = new THREE.Mesh();
    this.buildPerch();
  }

  // ------------------------------------------------------------------ construction

  /** The fox's picnic on the far hill: blanket, cake, basket, teapot, parasols, bunting, and the fox. */
  private buildFortress(): void {
    const base = FORT_POS.clone();
    base.y = terrainHeight(base.x, base.z) - 0.1;
    this.fort.position.copy(base);
    this.fort.scale.setScalar(0.3);
    this.fort.rotation.y = -0.55;
    this.group.add(this.fort);
    const add = (o: THREE.Object3D, style: BreakStyle, at: number, smokeY = 2, radius = 0): void => {
      this.fort.add(o);
      if (o instanceof THREE.Group) mergeStatic(o);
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
    const at = (m: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
      m.position.set(x, y, z);
      return m;
    };
    const inked = (g: THREE.Group, m: THREE.Mesh, w = 0.12): THREE.Mesh => {
      g.add(m, outline(m, w));
      return m;
    };

    // Checked blanket.
    const blanket = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.3, 4), toon(0xffffff, { map: checkTexture() }));
    blanket.rotation.y = Math.PI / 4;
    blanket.position.y = 0.4;
    this.fort.add(blanket);

    // Front row: cake, basket, teapot. Each slumps on its own.
    const cake = new THREE.Group();
    cake.position.set(-5.2, 0.5, 6);
    for (const [r, h, y, c] of [
      [2.4, 1.6, 0.8, 0xfff0e0],
      [1.8, 1.4, 2.3, 0xff9ec7],
      [1.2, 1.2, 3.6, 0xfff0e0],
    ] as const)
      inked(cake, at(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), toon(c)), 0, y, 0));
    const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), toon(0xe23a3a));
    cherry.position.y = 4.6;
    cake.add(cherry);
    add(cake, 'crumble', 0.35, 4);

    const basket = new THREE.Group();
    basket.position.set(0, 0.5, 6.5);
    inked(basket, at(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2, 2.6, 12), toon(0xd9a066)), 0, 1.3, 0));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.2, 6, 16, Math.PI), toon(0xa8693a));
    handle.position.y = 2.6;
    basket.add(handle);
    for (const [x, c] of [
      [-0.9, 0xff8a2a],
      [0.8, 0x5cc05a],
    ] as const) {
      const v = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), toon(c));
      v.position.set(x, 2.7, 0);
      basket.add(v);
    }
    add(basket, 'crumble', 0.5, 4);

    const tea = new THREE.Group();
    tea.position.set(5.2, 0.5, 6);
    inked(tea, at(new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), toon(0x8fd3ff)), 0, 1.5, 0));
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 1.6, 8), toon(0x8fd3ff));
    spout.position.set(1.8, 1.8, 0);
    spout.rotation.z = -0.9;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), toon(0xffffff));
    lid.position.y = 3.1;
    tea.add(spout, lid);
    add(tea, 'crumble', 0.25, 3);

    // Two parasols that tip over.
    [-8.4, 8.4].forEach((x, i) => {
      const t = new THREE.Group();
      t.position.set(x, 0.5, 4.5);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 9, 6), toon(0xfff6e6));
      pole.position.y = 4.5;
      const top = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.8, 10, 1, true), toon(i === 0 ? 0xff6f7d : 0x6fb6ff, { side: THREE.DoubleSide }));
      top.position.y = 9.4;
      t.add(pole);
      inked(t, top, 0.1);
      add(t, 'lean', i === 0 ? 0.6 : 0.72, 9, 1.9);
    });

    // Bunting strings over the picnic: they droop and fall first.
    const flagGeo = new THREE.ConeGeometry(0.55, 1.2, 3);
    flagGeo.rotateZ(Math.PI);
    const flagCols = [0xff6f7d, 0xffd23a, 0x6fb6ff, 0x7fd35a];
    [-5, 5].forEach((x, i) => {
      const b = new THREE.Group();
      b.position.set(x, 8.2, 3);
      for (let k = 0; k < 6; k++) {
        const f = new THREE.Mesh(flagGeo, toon(flagCols[(k + i) % 4]!));
        f.position.set(-3 + k * 1.2, -Math.sin((k / 5) * Math.PI) * 0.8, 0);
        b.add(f);
      }
      const cord = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.08), toon(0xffffff));
      cord.position.y = 0.5;
      b.add(cord);
      this.banners.push(b as unknown as THREE.Mesh);
      add(b, 'burn', i === 0 ? 0.06 : 0.15, 0);
    });

    this.fort.updateMatrixWorld(true);
    for (const [x, y, z] of [
      [-5, 3, 6.5],
      [0, 3, 7],
      [5, 3, 6.5],
      [-8.4, 9, 5],
      [8.4, 9, 5],
      [0, 8, 1.5],
      [-2, 5, 1.5],
      [2, 5, 1.5],
    ] as const)
      this.hitSpots.push(this.fort.localToWorld(new THREE.Vector3(x, y, z)));
  }

  /**
   * Bramble on the right corner post of the planter: sitting on the cap (feet on it), turned toward
   * the board, one throwing arm with the next acorn in his paw while a volley is wound up.
   */
  private buildPerch(): void {
    this.foxBody.position.copy(PERCH);
    // Turned toward the board (mochi: less, so both eyes read from the game camera).
    this.foxBody.rotation.y = MOCHI ? -0.42 : -0.75;
    this.foxBody.scale.setScalar(FOX_SCALE);
    if (MOCHI) this.foxFace = buildMochiFox(this.foxBody);
    else buildFox(this.foxBody);
    this.group.add(this.foxBody);
    if (MOCHI) return this.buildMochiArm();
    // Throwing arm: pivots at the shoulder on the side toward the viewer; points up at angle 0.
    const orange = toon(0xff8a3a);
    const cream = toon(0xfff1de);
    this.arm.position.set(0.72, 1.75, 0.15);
    this.arm.userData.dynamic = true;
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 8), orange);
    upper.position.y = 0.45;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), cream);
    paw.position.y = 0.95;
    for (const m of [upper, paw]) {
      m.castShadow = true;
      this.arm.add(m, outline(m, 0.05));
    }
    this.sling = new THREE.Mesh(this.rockGeo, this.rockMat);
    this.sling.scale.setScalar(BOULDER_SCALE / FOX_SCALE);
    this.sling.position.set(0, 1.45, 0.1);
    this.sling.add(new THREE.Mesh(this.acornInk.geometry, inkMaterial()));
    this.arm.add(this.sling);
    this.foxBody.add(this.arm);
    this.arm.rotation.x = RELEASE;
    this.foxBody.updateMatrixWorld(true);
    this.sling.getWorldPosition(this.releaseWorld);
    this.arm.rotation.x = REST;
    const tail = this.foxBody.getObjectByName('tail');
    if (tail) tail.userData.dynamic = true;
    mergeStatic(this.foxBody);
  }

  /** Mochi eyes and brows (null in classic). */
  private foxFace: FoxFace | null = null;
  private shockT = -10;
  private blinkT = 0;

  /** Mochi: a stubby front paw at his side holding the acorn beside him (never over his face). */
  private buildMochiArm(): void {
    this.arm.position.set(0.88, 1.05, 0.4);
    this.arm.userData.dynamic = true;
    const paw = new THREE.Mesh(
      mergeMochi([mochiPart(0xf07a2a, [0, -0.22, 0], [0.24, 0.36, 0.24]), mochiPart(0x7a3e1e, [0, -0.52, 0.04], [0.21, 0.17, 0.21])]),
      clay(),
    );
    paw.castShadow = true;
    paw.add(tintOutline(paw.geometry, 0.02, 0xb0521c));
    this.arm.add(paw);
    this.sling = new THREE.Mesh(this.rockGeo, this.rockMat);
    this.sling.scale.setScalar((BOULDER_SCALE / FOX_SCALE) * 0.62);
    this.sling.position.set(0.32, -0.62, 0.22);
    this.sling.add(new THREE.Mesh(this.acornInk.geometry, inkMaterial()));
    this.arm.add(this.sling);
    this.foxBody.add(this.arm);
    this.setArm(RELEASE);
    this.foxBody.updateMatrixWorld(true);
    this.sling.getWorldPosition(this.releaseWorld);
    this.setArm(REST);
    const tail = this.foxBody.getObjectByName('tail');
    if (tail) tail.userData.dynamic = true;
    mergeStatic(this.foxBody);
  }

  /** Throwing arm pose from the classic angle (mochi: a short swing at his side, paw down at rest). */
  private setArm(a: number): void {
    if (!MOCHI) {
      this.arm.rotation.x = a;
      return;
    }
    this.arm.rotation.set(-0.35 - (a - REST) * 0.55, 0, 0.3);
  }

  /** World point over Bramble's head (for callouts that name him). */
  headTop(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(PERCH).add(this.v2.set(0, 3.9 * FOX_SCALE, 0));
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
      if (p.style === 'burn' && p.obj instanceof THREE.Mesh) (p.obj.material as THREE.MeshStandardMaterial).color.setRGB(1, 1, 1);
    }
    this.damage = 0;
  }

  /** Bramble throws a volley: each acorn flies up from his paw to hang over its column until `landT`. */
  fire(attack: number, cols: number[], now: number, landT: number): void {
    cols.forEach((col, idx) => {
      const b = this.boulders.find((x) => !x.active);
      if (!b) return;
      b.active = true;
      b.attack = attack;
      b.idx = idx;
      b.col = col;
      b.aimX = cellX(col);
      b.fireT = now;
      b.landT = Math.max(now + 0.8, landT - 0.08 * idx);
      b.height = Math.min(2.2, this.arcLift) * (0.8 + idx * 0.12);
      b.trailN = 0;
      b.state = 0;
      b.locked = false;
      b.ko = false;
      b.spin = Math.random() * 6;
      b.pos.copy(this.releaseWorld);
    });
    this.fx.dust(this.releaseWorld, this.colDust, 6, 0.8, 2.2, 1.2, 0.6);
    this.onLaunch();
  }

  /** Rabbit Run: boulder `idx` of `attack` now heads for column `col` (its arc bends there). */
  aim(attack: number, idx: number, col: number, locked = false): void {
    const b = this.boulders.find((x) => x.active && x.attack === attack && x.idx === idx && x.state === 0);
    if (!b) return;
    b.col = col;
    b.locked ||= locked;
  }

  /** Your chain step smashes `count` boulders of `attack` (the last ones in its list). */
  smash(attack: number, from: number, count: number, now: number): void {
    this.shockT = now;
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
    this.spawnShot(0, this.v.set(x, y, FACE_Z + 0.2), this.v2, now, 0.9 + Math.random() * 0.15, 3 + power);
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
    // The acorns' top (not their centre) must stay in sight, for the higher (odd) slot of a volley.
    const seen = (p: THREE.Vector3): boolean => visible(p.setY(p.y + ACORN_TOP));
    // Hang height first: as high as ACORN_HOVER_Y allows, lowered (never onto the crate's badge)
    // when the top HUD would cover the outer columns' acorns.
    this.hoverY = ACORN_HOVER_MIN;
    for (let hy = ACORN_HOVER_Y; hy >= ACORN_HOVER_MIN; hy -= 0.1) {
      if ([0, COLS - 1].every((col) => [-0.32, 0.32].every((dx) => seen(this.v.set(cellX(col) + dx, hy + 0.35 + 0.08, 0.1))))) {
        this.hoverY = hy;
        break;
      }
    }
    const probe: Boulder = { ...this.boulders[0]!, idx: 1, fireT: 0, landT: 1, pos: new THREE.Vector3() };
    // Down to a low lob (0.4): on every phone frame the old 1.5 floor still carried the arc's top behind the top HUD.
    for (let lift = 14; lift > ARC_LIFT_MIN; lift -= lift > 2 ? 0.5 : 0.1) {
      let ok = true;
      for (const col of [0, COLS - 1]) {
        probe.col = col;
        probe.aimX = cellX(col);
        probe.height = lift * 1.4;
        for (let u = 0.15; u < 0.95 && ok; u += 0.1) ok = seen(this.boulderAt(probe, u, this.v));
      }
      if (ok) {
        this.arcLift = lift;
        return lift;
      }
    }
    this.arcLift = ARC_LIFT_MIN;
    return ARC_LIFT_MIN;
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

  /**
   * Acorn position at time t (into out): a short toss from his paw up to its place over the
   * planter (RISE seconds), then hanging there over the column it aims at, bobbing, side by side
   * with the others of its volley.
   */
  private boulderAt(b: Boulder, t: number, out: THREE.Vector3): THREE.Vector3 {
    const x1 = b.aimX + (b.idx % 2 === 0 ? -1 : 1) * Math.ceil(b.idx / 2) * 0.16;
    const y1 = this.hoverY + (b.idx % 2) * 0.35;
    const z1 = 0.1;
    const rise = Math.min(RISE, Math.max(0.05, (b.landT - b.fireT) * 0.4));
    const u = Math.min(1, Math.max(0, (t - b.fireT) / rise));
    if (u < 1) {
      const p0 = this.releaseWorld;
      const e = 1 - (1 - u) * (1 - u);
      out.set(p0.x + (x1 - p0.x) * e, p0.y + (y1 - p0.y) * e + b.height * 4 * u * (1 - u), p0.z + (z1 - p0.z) * e);
      return out;
    }
    out.set(x1, y1 + Math.sin(t * 4 + b.idx * 1.7) * 0.08, z1);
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
        const ax = cellX(b.col);
        if (b.aimX !== ax) b.aimX = Math.abs(ax - b.aimX) < 0.01 ? ax : b.aimX + (ax - b.aimX) * Math.min(1, dt * 9);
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
        // Drop line while it hangs (only for live, un-doomed acorns once the toss is over).
        if (b.state === 0 && playing && now - b.fireT > RISE * 0.8) {
          const h = (heights[b.col] ?? 0) + (this.landOrder[b.col] ?? 0);
          this.landOrder[b.col] = (this.landOrder[b.col] ?? 0) + 1;
          const top = b.pos.y - 0.55;
          const bottom = Math.min(ROWS, h) + 1.7;
          const step = b.locked ? 0.38 : 0.48;
          const off = (now * (b.locked ? 2.6 : 0.5)) % step;
          const col = b.locked ? this.colDotLock : this.colDotTrack;
          for (let k = 0; k < DOTS_PER; k++) {
            const y = top - off - k * step;
            if (y < bottom) break;
            const sc = (b.locked ? 1.25 : 0.85) * Math.max(0.25, Math.min(1, (top - y) / 0.35, (y - bottom) / 0.3));
            this.m.compose(this.v.set(b.pos.x, y, FACE_Z + 0.14), this.q.identity(), this.s.setScalar(sc));
            this.dropDots.setMatrixAt(nm, this.m);
            this.dropDots.setColorAt(nm++, col);
          }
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
      // The trail marks the toss; once an acorn hangs over the planter it fades away.
      if (b.state === 0 && now - b.fireT > RISE) b.trailN = Math.max(0, b.trailN - 1);
      else this.pushTrail(b);
      const hanging = b.state !== 1 && now - b.fireT > RISE;
      if (hanging) {
        // Upright, cap on top, swaying; a quick shiver once its column is locked.
        b.spin *= Math.max(0, 1 - dt * 10);
        const shiver = b.locked ? Math.sin(now * 46 + b.idx) * 0.12 : 0;
        this.e.set(b.spin * 0.1, now * 0.8 + b.idx, Math.sin(now * 2.2 + b.idx) * 0.12 + shiver);
        if (b.locked) b.pos.x += Math.sin(now * 53 + b.idx * 2) * 0.025;
      } else {
        b.spin += dt * 7;
        this.e.set(b.spin, b.spin * 0.4, 0);
      }
      this.q.setFromEuler(this.e);
      this.s.setScalar(b.state === 1 ? BOULDER_SCALE - 0.5 * Math.min(1, (now - b.diveT0) / 0.17) : BOULDER_SCALE);
      this.m.compose(b.pos, this.q, this.s);
      this.boulderMesh.setMatrixAt(nb++, this.m);
    }
    this.dropDots.count = nm;
    this.dropDots.visible = nm > 0;
    this.dropDots.instanceMatrix.needsUpdate = true;
    if (this.dropDots.instanceColor) this.dropDots.instanceColor.needsUpdate = true;
    this.boulderMesh.count = this.boulderXray.count = this.acornInk.count = nb;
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
          // Kept small: a big additive flare and smoke cloud here fogged the whole picnic.
          this.fx.sparkBurst(s.pos, 0xffa030, 12, 4, 0.45, 0.5, 3);
          this.fx.dust(s.pos, this.colSmoke, 3, 0.5, 1.2, 1.0, 0.6, 0.4);
          this.fx.chunks(s.pos, 0xa89a88, 6, 5, 0.45, 3);
          this.onRivalHit(s.pos);
        }
        continue;
      }
      const glowCol = s.kind === 0 ? this.colFire : this.colBolt;
      this.fx.glow(s.pos, glowCol, s.kind === 0 ? 0.4 : 0.5, s.kind === 0 ? 0.2 : 0.2);
      if (s.kind === 0 && Math.random() < 0.4) this.fx.dust(s.pos, this.colSmoke, 1, 0.1, 0.5, 0.6, 0.2, 0.3);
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
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const alpha = geo.attributes.alpha as THREE.BufferAttribute;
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
    const fade = mesh.geometry.attributes.fade as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const b of this.boulders) {
      if (!b.active) continue;
      const { x, z } = b.pos;
      // Over the planter itself the drop line and the landing shadow mark the spot instead.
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
    // Last volley that has started its throw, and the next one.
    let last = -Infinity;
    let next = Infinity;
    for (const t of this.fireTimes) {
      if (t - SWING_LEAD <= now) last = t;
      else if (t < next) next = t;
    }
    let a: number;
    const since = now - (last - SWING_LEAD);
    if (since < SWING_LEAD) {
      // The throw: from wound back over his head, through the release, to follow through.
      const u = Math.min(1, since / SWING_LEAD);
      a = COCKED + (SWING_END - COCKED) * u * u;
    } else if (since < SWING_LEAD + 0.8) {
      const k = since - SWING_LEAD;
      a = REST + (SWING_END - REST) * Math.exp(-k * 5) * Math.cos(k * 10);
    } else {
      a = REST;
    }
    const toNext = next - SWING_LEAD - now;
    if (toNext < RELOAD && since >= SWING_LEAD + 0.8) {
      // Wind-up: the acorn comes up over his head and he leans back.
      const u = 1 - Math.max(0, toNext - 0.25) / (RELOAD - 0.25);
      const e = u * u * (3 - 2 * u);
      a = REST + (COCKED - REST) * e;
      if (toNext < 0.25) a = COCKED + Math.sin(now * 40) * 0.03;
    }
    this.setArm(a);
    // Body: leans back with the wind-up, forward with the throw; hops when his side scores.
    const lean = Math.max(-1, Math.min(1, (a - REST) / (COCKED - REST)));
    const cheer = Math.max(0, 1 - (now - this.cheerT) / 0.8);
    const hop = cheer > 0 ? Math.abs(Math.sin(cheer * Math.PI * 2)) * 0.35 : 0;
    this.foxBody.position.y = PERCH.y + hop;
    this.foxBody.rotation.x = -0.18 * lean + (since >= 0 && since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.25 : 0);
    // Slumps a little as Clover pulls ahead.
    this.foxBody.rotation.z = -0.12 * this.damage;
    const tail = this.foxBody.getObjectByName('tail');
    if (tail) tail.rotation.z = Math.sin(now * (3 + cheer * 9)) * (0.35 + cheer * 0.3) + (MOCHI ? 0.3 * lean : 0);
    const face = this.foxFace;
    if (face) {
      // Open happy smile; a smug half-lidded squint and grin when his side scores; shocked round
      // eyes and an "o" when his acorns get popped; brows only while he winds up; blinks.
      const shock = now - this.shockT < 0.8;
      const smug = cheer > 0 && !shock;
      const windup = toNext < RELOAD;
      if (now > this.blinkT + 3.6) this.blinkT = now + Math.random() * 1.8;
      const blink = now > this.blinkT && now < this.blinkT + 0.12 ? 0.12 : 1;
      const plain = !(shock && face.shock) && !(smug && face.smug);
      face.brows.visible = windup && plain;
      face.eyes.visible = plain;
      face.eyes.scale.set(1, face.smug ? blink : cheer > 0 ? 0.45 : windup ? 0.8 * blink : blink, 1);
      if (face.shock) face.shock.visible = shock;
      if (face.smug) face.smug.visible = smug;
      const m = face.mouths;
      if (m) {
        m.o.visible = shock;
        m.grin.visible = smug;
        m.open.visible = !shock && !smug;
      }
    }
    // The held acorn (cocked over his head it read as the fox stuck in a giant acorn): hidden while showHeld is off (the attract loop).
    this.sling.visible = this.showHeld && (toNext < RELOAD || (since >= 0 && since < SWING_LEAD * 0.6));
  }

  private updateFortress(now: number, dt: number): void {
    const d = this.debugDamage ?? this.damage;
    for (const p of this.parts) {
      if (p.breakT < 0 && d >= p.at) {
        p.breakT = now;
        this.v.copy(p.smoke);
        this.fort.localToWorld(this.v);
        this.fx.chunks(this.v, 0xff9ec7, p.style === 'burn' ? 4 : 14, 6, 0.6, 4);
        this.fx.dust(this.v, this.colDust, 4, 0.9, 1.5, 1.4, 0.6, 0.45);
      }
      if (p.breakT < 0) continue;
      const e = now - p.breakT;
      p.amt = Math.min(1, p.amt + dt * 1.6);
      const k = p.amt * p.amt * (3 - 2 * p.amt);
      const o = p.obj;
      if (p.style === 'burn') {
        // Char, then shrivel up toward the rod (top edge stays put), then gone.
        const u = Math.min(1, e / 1.6);
        // Bunting: the string snaps at one end, swings down and drops to the blanket.
        o.rotation.z = p.rot.z - p.fallDir * 1.3 * Math.min(1, u * 1.6);
        o.position.y = p.home.y - 7.2 * u * u;
        o.visible = u < 1;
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
          this.fx.chunks(this.v, 0xffe08a, 18, 7, 0.55, 4);
          this.fx.chunks(this.v, 0xff5a6e, 8, 5, 0.5, 3);
          this.fx.dust(this.v, this.colDust, 5, 1, 1.5, 1.4, 0.6, 0.45);
        }
      }
      // A broken part puffs little clouds for a moment.
      if (e > 0.3 && e < 2 && Math.random() < dt * 2) {
        this.v.copy(p.smoke);
        this.v.x += (Math.random() - 0.5) * 2;
        this.fort.localToWorld(this.v);
        this.fx.dust(this.v, this.colSmoke, 1, 0.3, 1.1, 1.6, 1.2, 0.3);
      }
    }
    const cheer = Math.max(0, 1 - (now - this.cheerT) / 1.2);
    for (const [i, b] of this.banners.entries()) {
      if ((this.parts.find((p) => p.obj === b)?.breakT ?? -1) >= 0) continue;
      b.rotation.x = Math.sin(now * 2.1 + i) * 0.18 + cheer * Math.sin(now * 18) * 0.3;
    }
  }
}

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

/** Fox (about 4 units tall at scale 1): orange body, cream chest, dark socks, big brush tail. */
const buildFox = (g: THREE.Group): void => {
  const orange = toon(0xff8a3a);
  const cream = toon(0xfff1de);
  const dark = toon(0x4a2c17);
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, parent: THREE.Object3D = g): THREE.Mesh => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = true;
    // Outline as a child, so later rotations carry it along.
    o.add(new THREE.Mesh(outlineGeometry(geo, Math.min(0.3, 0.07 / ((sx + sy + sz) / 3))), inkMaterial()));
    parent.add(o);
    return o;
  };
  const ball = new THREE.SphereGeometry(1, 14, 10);
  part(ball, orange, 0, 1.1, 0, 0.85, 1.05, 0.75);
  part(ball, cream, 0, 1.15, 0.42, 0.5, 0.75, 0.4);
  part(ball, dark, -0.4, 0.2, 0.3, 0.25, 0.22, 0.35);
  part(ball, dark, 0.4, 0.2, 0.3, 0.25, 0.22, 0.35);
  const head = new THREE.Group();
  head.position.set(0, 2.55, 0.1);
  g.add(head);
  part(ball, orange, 0, 0, 0, 0.78, 0.66, 0.68, head);
  part(ball, cream, 0, -0.2, 0.42, 0.42, 0.3, 0.35, head);
  const snout = part(new THREE.ConeGeometry(0.28, 0.7, 10), cream, 0, -0.12, 0.78, 1, 1, 1, head);
  snout.rotation.x = Math.PI / 2;
  part(ball, dark, 0, -0.08, 1.12, 0.1, 0.08, 0.08, head);
  for (const s of [-1, 1]) {
    const ear = part(new THREE.ConeGeometry(0.3, 0.75, 4), orange, s * 0.42, 0.68, -0.05, 1, 1, 0.5, head);
    ear.rotation.z = -s * 0.25;
    part(ball, dark, s * 0.25, 0.1, 0.6, 0.09, 0.13, 0.06, head);
  }
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0.5, 0.7, -0.5);
  g.add(tail);
  const brush = part(ball, orange, 0.65, 0.55, 0, 0.42, 0.95, 0.42, tail);
  brush.rotation.z = -0.7;
  part(ball, cream, 1.25, 1.15, 0, 0.22, 0.3, 0.22, tail);
};

/** Mochi Bramble's moving face parts (the parts fallback has only eyes and brows). */
type FoxFace = { eyes: THREE.Object3D; brows: THREE.Object3D; smug: THREE.Object3D | null; shock: THREE.Object3D | null; mouths: { open: THREE.Object3D; grin: THREE.Object3D; o: THREE.Object3D } | null };

/** Mochi Bramble's face on his big head: medium-large glossy brown eyes, dark nose, open smile. */
const BRAMBLE_FACE: Face = {
  head: { c: [0, 1.82, 0.05], r: [1.3, 0.89, 0.92] },
  eyeLon: 22,
  eyeLat: 2,
  eye: [0.165, 0.21],
  noseLat: -12,
  nose: [0.1, 0.07, 0.07],
  noseColor: 0x3a2014,
  mouthLat: -24,
  mouth: 0.05,
  ink: 0x2e160c,
  iris: 0x8a4a1c,
};

let foxSkinCache: Skin | null = null;
/**
 * Bramble's clay skin (body space, built once): a big wide head with a cream lower-face mask that
 * runs up beside the eyes, cream brow dots and a soft blush; a short plump body with a cream belly;
 * big ears with cream inners and dark tips; dark front paws, cream-fronted hind feet; a fat tail
 * (bone 1) with a scalloped cream tip.
 */
const foxSkin = (): Skin => {
  if (foxSkinCache) return foxSkinCache;
  const ORANGE = new THREE.Color(0xf07a2a);
  const CREAM = new THREE.Color(0xffe8c8);
  const DARK = new THREE.Color(0x6e3418);
  const BLUSH = new THREE.Color(0xf6907e);
  const f = BRAMBLE_FACE;
  const CHIN = new THREE.Color(0xd96b33);
  // Cream lower-face mask: up between and under the eyes, dipping below them, rising beside them
  // onto the cheeks; a soft blush low on each cheek; a touch darker under the chin.
  const head = (u: THREE.Vector3, out: THREE.Color): void => {
    out.copy(ORANGE).lerp(CHIN, ss(0.35, 1, -u.y) * 0.22);
    const edge = -0.16 + 0.12 * Math.cos(u.x * 9) + 0.08 * Math.abs(u.x);
    out.lerp(CREAM, (1 - ss(edge - 0.05, edge + 0.05, u.y)) * ss(-0.28, 0.06, u.z));
    const blush = Math.exp(-((Math.abs(u.x) - 0.65) ** 2 / 0.027 + (u.y + 0.3) ** 2 / 0.027)) * ss(0.25, 0.65, u.z);
    out.lerp(BLUSH, blush * 0.6);
  };
  const ear = (u: THREE.Vector3, out: THREE.Color): void => {
    const inner = (1 - ss(0.53, 0.67, Math.abs(u.x))) * ss(0.31, 0.61, u.z) * ss(-0.73, -0.5, u.y) * (1 - ss(0.52, 0.74, u.y)) * ss(1.2, 1.02, u.length());
    out.copy(ORANGE).lerp(DARK, ss(0.22, 0.89, u.y) * 0.85).lerp(CREAM, inner);
  };
  const FLUFF = 0xffa04c;
  const blobs: Blob[] = [
    {
      c: [0, 0.8, -0.07], r: [0.9, 0.78, 0.71], taper: 0.15, k: 0.01,
      paint: (u, out) => {
        const w = 0.36 + 0.18 * u.y;
        out.copy(ORANGE).lerp(CREAM, (1 - ss(w, w + 0.06, Math.abs(u.x))) * ss(0.35, 0.65, u.z));
      },
    },
    { c: f.head.c, r: f.head.r, taper: 0.2, k: 0.3, paint: head },
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.8, 2.72, -0.08], r: [0.42, 0.62, 0.25], rot: [0, 0, -s * 0.29], taper: 0.61, k: 0.2, paint: ear })),
    // Cheek fluff and two top tufts.
    ...[-1, 1].map((s): Blob => ({ c: [s * 1.12, 1.66, 0.12], r: [0.3, 0.17, 0.33], rot: [0, 0, s * 0.45], k: 0.18, paint: FLUFF })),
    { c: [-0.02, 2.62, 0.14], r: [0.26, 0.3, 0.24], rot: [0, 0, -0.7], k: 0.16, paint: FLUFF },
    { c: [0.2, 2.56, 0.17], r: [0.19, 0.27, 0.19], rot: [0, 0, -0.9], k: 0.14, paint: FLUFF },
    // Front legs ending in dark paws; big cream hind feet.
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.31, 0.53, 0.47], r: [0.28, 0.48, 0.3], rot: [0, 0, -s * 0.15], k: 0.14, paint: FLUFF })),
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.36, 0.22, 0.67], r: [0.26, 0.21, 0.24], k: 0.1, paint: 0x9b5839 })),
    ...[-1, 1].map((s): Blob => ({ c: [s * 0.64, 0.28, 0.48], r: [0.31, 0.32, 0.32], rot: [0, s * 0.17, 0], k: 0.1, paint: 0xffe8c8 })),
    {
      c: [1.46, 0.95, -0.6], r: [0.66, 1.0, 0.59], rot: [0, 0, -0.62], k: 0.2, bone: 1,
      paint: (u, out) => out.copy(ORANGE).lerp(CREAM, ss(0.25, 0.4, u.y + 0.075 * Math.cos(u.x * 10 + u.z * 5))),
    },
  ];
  foxSkinCache = buildSkin(blobs, 44, 0.03, 0.12, 0.022);
  return foxSkinCache;
};

/**
 * Mochi Bramble (about 3.6 units tall at scale 1) as one clay skin with a green bandana (cream
 * clover on its point) and a face on top; returns the moving face parts. Falls back to the
 * stuck-together parts build if the skin cannot be made.
 */
const buildMochiFox = (g: THREE.Group): FoxFace => {
  let skin: Skin;
  try {
    skin = foxSkin();
  } catch (err) {
    console.warn('mochi skin unavailable, using parts', err);
    return buildMochiFoxParts(g);
  }
  const GREEN = 0x76a346;
  const CREAM = 0xfff1d6;
  const mat = clay();
  const f = BRAMBLE_FACE;
  const rootBone = new THREE.Bone();
  const tail = new THREE.Bone();
  tail.name = 'tail';
  tail.position.set(0.7, 0.75, -0.6);
  rootBone.add(tail);
  g.add(rootBone);
  skinMesh(skin, mat, 0xb0521c, g, g, [rootBone, tail]);
  // Bandana round the neck line, its point on the chest with a cream four-leaf clover.
  const leaf = (a: number): THREE.BufferGeometry => mochiPart(CREAM, [Math.sin(a) * 0.075, 0.97 + Math.cos(a) * 0.075, 0.9], [0.07, 0.07, 0.025], [-0.3, 0, a]);
  const bandana = new THREE.Mesh(
    mergeMochi([
      mochiPart(GREEN, [0, 1.13, -0.02], [1, 1, 0.92], [Math.PI / 2, 0, 0], new THREE.TorusGeometry(0.78, 0.13, 10, 32)),
      mochiPart(GREEN, [0, 1.0, 0.76], [0.46, 0.36, 0.1], [-0.3, 0, Math.PI], taperBall(0.75)),
      ...[0, 1, 2, 3].map((i) => leaf(Math.PI / 4 + (i * Math.PI) / 2)),
      mochiPart(CREAM, [0.035, 0.86, 0.92], [0.016, 0.055, 0.016], [-0.3, 0, 0.5]),
      // Pink pads on the hind feet: a big bean and three toes.
      ...[-1, 1].flatMap((s) => {
        const e = new THREE.Euler(0, s * 0.17, 0);
        const at = (x: number, y: number, z: number): [number, number, number] => {
          const v = new THREE.Vector3(x, y, z).applyEuler(e);
          return [s * 0.64 + v.x, 0.28 + v.y, 0.48 + v.z];
        };
        return [
          mochiPart(0xec9584, at(0, -0.06, 0.315), [0.14, 0.13, 0.03], [0, s * 0.17, 0]),
          ...[-1, 0, 1].map((i) => mochiPart(0xec9584, at(i * 0.1, 0.13 - 0.02 * Math.abs(i), 0.3), [0.048, 0.06, 0.028], [0, s * 0.17, 0])),
        ];
      }),
    ]),
    mat,
  );
  bandana.castShadow = true;
  bandana.add(tintOutline(bandana.geometry, 0.02, 0x4a6a2a));
  g.add(bandana);
  const [nose] = noseMouth(f);
  const em = eyeMaterial();
  const dyn = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0, visible = true): THREE.Mesh => {
    const o = new THREE.Mesh(geo, m);
    o.position.y = y;
    o.visible = visible;
    o.userData.dynamic = true;
    g.add(o);
    return o;
  };
  // Nose and two cream brow dots.
  const q = new THREE.Quaternion();
  const dots: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const at = onHead(f.head, s * (f.eyeLon - 1), f.eyeLat + 25, 0, q);
    dots.push(mochiPart(CREAM, [0, 0, 0], [0.11, 0.06, 0.03]).applyQuaternion(q).translate(...at));
  }
  dyn(mergeMochi(nose ? [nose, ...dots] : dots), mat);
  const eye = (k: 'open' | 'brows' | 'smug' | 'shock'): THREE.Mesh => {
    const { geo, y } = eyeGeo(f, k);
    return dyn(geo, em, y, k === 'open');
  };
  // Blush: two short pink strokes on each cheek.
  const strokes: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1])
    for (const d of [-3.2, 3.2]) {
      const at = onHead(f.head, s * (f.eyeLon + 13) + d, f.eyeLat - 15, 0.01, q);
      strokes.push(mochiPart(0xf07a74, [0, 0, 0], [1, 1, 1], [0, 0, 0], new THREE.CapsuleGeometry(0.018, 0.07, 3, 6).rotateZ(-0.35)).applyQuaternion(q).translate(...at));
    }
  dyn(mergeMochi(strokes), em);
  const mouth = (k: MouthKind): THREE.Mesh => dyn(mouthGeo(f, k, 0.16), em, 0, k === 'open');
  return { eyes: eye('open'), brows: eye('brows'), smug: eye('smug'), shock: eye('shock'), mouths: { open: mouth('open'), grin: mouth('grin'), o: mouth('o') } };
};

/** Mochi Bramble's face: low, wide glossy eyes on a cream muzzle mask, dark nose, "w" mouth. */
const BRAMBLE_FACE_PARTS: Face = {
  head: { c: [0, 2.0, 0.1], r: [1.12, 0.9, 0.98] },
  eyeLon: 30,
  eyeLat: -6,
  eye: [0.165, 0.195],
  noseLat: -22,
  nose: [0.085, 0.06, 0.06],
  noseColor: 0x3a2014,
  mouthLat: -31,
  mouth: 0.045,
  ink: 0x4a2414,
};

/**
 * Mochi Bramble (about 3.6 units tall at scale 1): one big orange head with a cream muzzle mask on a
 * plump body with a cream belly, rounded-triangle ears with dark tips and cream inners, a green
 * bandana, dark front paws and a fat cream-tipped tail. Returns the eyes and brows (dynamic).
 */
const buildMochiFoxParts = (g: THREE.Group): FoxFace => {
  const ORANGE = 0xf07a2a;
  const CREAM = 0xffe6c4;
  const DARK = 0x7a3e1e;
  const GREEN = 0x76a346;
  const mat = clay();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material = mat, parent: THREE.Object3D = g): THREE.Mesh => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = true;
    o.add(tintOutline(geo, 0.02, 0xb0521c));
    parent.add(o);
    return o;
  };
  const f = BRAMBLE_FACE_PARTS;
  const earPart = (s: number): THREE.BufferGeometry[] => [
    mochiPart(zone(ORANGE, DARK, [0, 1, 0], 0.45, 0.8), [s * 0.66, 2.72, -0.08], [0.4, 0.55, 0.22], [0, 0, -s * 0.32], taperBall(0.7)),
    mochiPart(CREAM, [s * 0.64, 2.66, 0.08], [0.24, 0.34, 0.1], [0, 0, -s * 0.32], taperBall(0.7)),
  ];
  add(
    mergeMochi([
      mochiPart(zone(ORANGE, CREAM, [0, -0.15, 1], 0.45, 0.8), [0, 0.78, 0], [0.82, 0.78, 0.76]),
      // Bandana knotted round the neck line, its point on the chest.
      mochiPart(GREEN, [0, 1.25, 0.04], [1, 1, 1], [Math.PI / 2, 0, 0], new THREE.TorusGeometry(0.7, 0.13, 10, 32)),
      mochiPart(GREEN, [0, 1.08, 0.66], [0.34, 0.3, 0.1], [-0.3, 0, Math.PI], taperBall(0.75)),
      // Stubby paws: dark front paws, cream-padded hind feet; a little top tuft.
      mochiPart(DARK, [-0.3, 0.14, 0.68], [0.2, 0.16, 0.22]),
      mochiPart(DARK, [0.3, 0.14, 0.68], [0.2, 0.16, 0.22]),
      mochiPart(zone(ORANGE, CREAM, [0, 0, 1], 0.3, 0.6), [-0.68, 0.17, 0.35], [0.27, 0.19, 0.32]),
      mochiPart(zone(ORANGE, CREAM, [0, 0, 1], 0.3, 0.6), [0.68, 0.17, 0.35], [0.27, 0.19, 0.32]),
      mochiPart(ORANGE, [0.05, 2.88, 0.25], [0.2, 0.16, 0.14], [0, 0, -0.4], taperBall(0.6)),
      ...earPart(-1),
      ...earPart(1),
    ]),
  );
  const tex = faceTexture('#f07a2a', '#ffe6c4', '#ff8a84', f, [74, 40], -34);
  add(mergeMochi([mochiPart(0xffffff, f.head.c, f.head.r), ...noseMouth(f)]), faceClay(tex));
  const em = eyeMaterial();
  const make = (k: 'open' | 'brows'): THREE.Mesh => {
    const { geo, y } = eyeGeo(f, k);
    const o = new THREE.Mesh(geo, em);
    o.position.y = y;
    o.userData.dynamic = true;
    g.add(o);
    return o;
  };
  const eyes = make('open');
  const brows = make('brows');
  brows.visible = false;
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0.55, 0.45, -0.55);
  g.add(tail);
  add(mergeMochi([mochiPart(zone(ORANGE, CREAM, [0, 1, 0], 0.4, 0.62), [0.55, 0.75, -0.1], [0.55, 0.9, 0.52], [0, 0, -0.55])]), mat, tail);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false, opacity: 0.5 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.15, 0.03, 0.1);
  g.add(shadow);
  return { eyes, brows, smug: null, shock: null, mouths: null };
};

/** Picnic check: red and cream squares. */
const checkTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff4e6';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(232, 72, 82, 0.55)';
  for (let i = 0; i < 8; i++) {
    g.fillRect(i * 16, 0, 8, 128);
    g.fillRect(0, i * 16, 128, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
};
