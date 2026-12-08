// The garden: bright storybook daylight, a rolling meadow with flowers and round trees, a windmill
// on the hill, puffy clouds. Its own renderer setup and scenery; the camera rig is shared.

import * as THREE from 'three';
import { CameraRig, type Insets } from './lib/world';
import { mergeStatic } from './lib/merge';
import { seeded } from './lib/textures';
import { MILL_SITE, PICNIC_SITE, meadowHeight } from './terrain';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outline, toon } from './toon';

/** Vertex paint: from `lo` at y0 to `hi` at y1, plus a little extra light on up-facing sides. */
const paint = (geo: THREE.BufferGeometry, lo: number, hi: number, y0: number, y1: number): THREE.BufferGeometry => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  const a = new THREE.Color(lo);
  const b = new THREE.Color(hi);
  const c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))) * 0.75 + Math.max(0, n.getY(i)) * 0.25;
    c.copy(a).lerp(b, k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};

/**
 * A storybook garden tree (about 1 unit to the crown base at scale 1): a tapered trunk and a crown
 * of a few overlapping round puffs shaded from a deep leaf green below to a sunny green on top;
 * `blossom` gives a pink orchard tree instead.
 */
/** Round puff with smooth normals (soft toon bands, no facets), painted dark underneath. */
const puff = (r: number, x: number, y: number, z: number, sy: number, lo: number, hi: number, y0: number, y1: number): THREE.BufferGeometry => {
  const g = paint(new THREE.SphereGeometry(r, 12, 8).scale(1, sy, 1).translate(x, y, z), lo, hi, y0, y1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - x, (p.getY(i) - y) / (sy * sy), p.getZ(i) - z).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
};

/** Tree shapes: round, broad and low, tall and narrow (shape variety across the meadow). */
type TreeShape = 'round' | 'broad' | 'tall';

const treeGeometry = (blossom: boolean, seed: number, shape: TreeShape = 'round'): THREE.BufferGeometry => {
  const rand = seeded(seed);
  const trunkH = shape === 'tall' ? 1.9 : 1.5;
  // Trunk with a fork of two short branches into the canopy.
  const parts = [
    paint(new THREE.CylinderGeometry(0.15, 0.27, trunkH, 7).translate(0, trunkH / 2, 0), 0x5a361e, 0x9a6a3e, 0, trunkH),
    paint(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 5).rotateZ(0.6).translate(0.25, trunkH + 0.1, 0), 0x6a4226, 0x9a6a3e, trunkH - 0.3, trunkH + 0.5),
    paint(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 5).rotateZ(-0.55).translate(-0.25, trunkH + 0.05, 0.05), 0x6a4226, 0x9a6a3e, trunkH - 0.3, trunkH + 0.5),
  ];
  // Layered canopy: a darker under-layer, then lighter puffs on top.
  const under = blossom ? 0xa8507a : 0x2c6a33;
  const lo = blossom ? 0xd77aa0 : 0x3d8a3a;
  const hi = blossom ? 0xffd9e6 : 0xb4e27a;
  const sx = shape === 'broad' ? 1.3 : shape === 'tall' ? 0.72 : 1;
  const sy = shape === 'tall' ? 1.45 : shape === 'broad' ? 0.85 : 1;
  const base = trunkH + 0.25;
  parts.push(puff(1.05 * sx, 0, base + 0.2, 0, 0.62 * sy, under, lo, base - 0.5, base + 0.9));
  const puffs: [number, number, number, number][] = [
    [0, 0.75, 0, 0.95],
    [0.72, 0.45, 0.15, 0.7],
    [-0.7, 0.5, -0.1, 0.72],
    [0.1, 1.35, -0.05, 0.64],
    [0.25, 0.7, 0.6, 0.58],
    [-0.3, 1.0, 0.45, 0.5],
  ];
  for (const [x, y, z, r] of puffs) {
    const j = 0.88 + rand() * 0.24;
    parts.push(puff(r * j, x * sx, base + y * sy, z * sx, sy > 1 ? 1.15 : 1, lo, hi, base - 0.2, base + 1.9 * sy));
  }
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('tree merge');
  return g;
};

const SKY_TOP = new THREE.Color(0x6cc4ff);
const SKY_LOW = new THREE.Color(0xfff1d0);
export const SUN = new THREE.Vector3(-0.45, 0.75, 0.5).normalize();

export class GardenWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.3, 700);
  readonly rig: CameraRig;
  pointScale = 600;
  private blades = new THREE.Group();
  private clouds: THREE.Object3D[] = [];

  /** `touch`: phone guards (cheaper PCF shadows, 512 shadow map); desktop keeps the soft 2048 map. */
  constructor(canvas: HTMLCanvasElement, touch = false) {
    const mobile = Math.min(window.screen.width, window.screen.height) < 700 || /Mobi|Android/i.test(navigator.userAgent);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = touch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene.background = SKY_TOP.clone();
    // Haze that tints toward the warm horizon colour, never grey.
    this.scene.fog = new THREE.Fog(new THREE.Color(0xdff2ff), 70, 300);
    this.scene.add(this.makeSky());

    // Warm late-morning sun from the left, cool sky fill, and a soft back light that rims the
    // planter, Clover and Bramble against the meadow.
    this.scene.add(new THREE.HemisphereLight(0xd6ecff, 0x9acb6a, 1.35));
    const rim = new THREE.DirectionalLight(0xbfe0ff, 0.7);
    rim.position.set(8, 10, -14);
    this.scene.add(rim);
    const sun = new THREE.DirectionalLight(0xffe6bc, 2.3);
    sun.position.copy(SUN).multiplyScalar(40).add(new THREE.Vector3(0, 5, 0));
    sun.target.position.set(0, 5, -1);
    sun.castShadow = true;
    const sz = touch ? 512 : mobile ? 1024 : 2048;
    sun.shadow.mapSize.set(sz, sz);
    const sc = sun.shadow.camera;
    sc.left = -12;
    sc.right = 12;
    sc.top = 16;
    sc.bottom = -8;
    sc.near = 5;
    sc.far = 90;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    this.makeMeadow();
    this.makeMill();
    this.makeClouds();
    this.rig = new CameraRig(this.camera);
    this.rig.rabbit = true;
  }

  private makeSky(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTop: { value: SKY_TOP }, uLow: { value: SKY_LOW } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uLow;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 2.2, 0.0, 1.0);
          gl_FragColor = vec4(mix(uLow, uTop, smoothstep(0.0, 1.0, h)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    return sky;
  }

  private makeMeadow(): void {
    const geo = new THREE.PlaneGeometry(440, 280, 110, 70);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -100);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const a = new THREE.Color(0x8fd45e);
    const b = new THREE.Color(0x6cc04c);
    const far = new THREE.Color(0x9fd8a0);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, meadowHeight(x, z));
      c.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.13) * Math.sin(z * 0.05));
      c.lerp(far, Math.min(1, Math.max(0, (-z - 60) / 120)));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, toon(0xffffff, { vertexColors: true }));
    ground.receiveShadow = true;
    this.scene.add(ground);

    // The garden plot in front of the planter: a soft lawn with a mown stripe.
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(15, 40), toon(0xffffff, { map: lawnTexture() }));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0.02, 6);
    lawn.scale.set(1.3, 0.75, 1);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    // Storybook trees: vertex-painted puffs, a few blossom trees among them; one merged mesh.
    const rand = seeded(17);
    const static_ = new THREE.Group();
    const trees: THREE.BufferGeometry[] = [];
    const kinds = [treeGeometry(false, 1), treeGeometry(false, 2, 'broad'), treeGeometry(true, 3), treeGeometry(false, 4, 'tall'), treeGeometry(true, 5, 'broad')];
    for (let i = 0, k = 0; k < 30 && i < 600; i++) {
      const x = (rand() - 0.5) * 140;
      const z = -12 - rand() * 80;
      if (Math.abs(x - PICNIC_SITE.x) < 8 && Math.abs(z - PICNIC_SITE.z) < 8) continue;
      if (Math.abs(x) < 12 && z > -22) continue;
      // Leave the sky over the planter clear behind Bramble's post.
      if (x > 2 && x < 16 && z > -40) continue;
      const y = meadowHeight(x, z);
      const sc = 1.6 + rand() * 1.5;
      // Same draws as before (the layout stays put); the shape varies with the tree's index.
      const pick = rand() < 0.2 ? 2 : rand() < 0.5 ? 0 : 1;
      const t = kinds[pick === 2 ? (k % 2 ? 4 : 2) : k % 3 === 0 ? 3 : pick]!.clone();
      t.rotateY(rand() * 6.28);
      t.scale(sc, sc * (0.9 + rand() * 0.2), sc);
      t.translate(x, y - 0.1, z);
      trees.push(t);
      k++;
    }
    // Mid-ground on the hills: hedgerows, a sandy path winding back to the windmill, and a
    // post-and-rail fence along a rise.
    const h = (x: number, z: number): number => meadowHeight(x, z);
    for (const [x0, x1, z0, dz] of [
      [-62, -16, -30, 3],
      [-44, -10, -52, -4],
      [26, 62, -44, 5],
    ] as const) {
      for (let x = x0; x <= x1; x += 1.25) {
        const z = z0 + dz * Math.sin(x * 0.11);
        const r = 0.85 + rand() * 0.3;
        trees.push(puff(r, x, h(x, z) + r * 0.45, z, 0.72, 0x2c6a33, 0x6fb54a, h(x, z), h(x, z) + 1.4));
      }
    }
    const fence: THREE.BufferGeometry[] = [];
    const fz = (x: number): number => -40 + 4 * Math.sin(x * 0.09);
    for (let x = -58; x <= -20; x += 2.4) {
      fence.push(paint(new THREE.BoxGeometry(0.22, 1.2, 0.22).translate(x, h(x, fz(x)) + 0.5, fz(x)), 0x8a5a33, 0xc89a62, 0, 1));
      const nx = x + 2.4;
      if (nx > -20) continue;
      const a = new THREE.Vector3(x, 0, fz(x));
      const b = new THREE.Vector3(nx, 0, fz(nx));
      const len = a.distanceTo(b);
      const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
      const tilt = Math.atan2(h(nx, fz(nx)) - h(x, fz(x)), len);
      for (const ry of [0.45, 0.85]) {
        const rail = new THREE.BoxGeometry(len, 0.1, 0.1).rotateZ(tilt).rotateY(yaw);
        rail.translate((x + nx) / 2, (h(x, fz(x)) + h(nx, fz(nx))) / 2 + ry, (a.z + b.z) / 2);
        fence.push(paint(rail, 0x9a6a3e, 0xd8aa72, 0, 1));
      }
    }
    trees.push(...fence);
    const treeMesh = new THREE.Mesh(mergeGeometries(trees, false)!, toon(0xffffff, { vertexColors: true }));
    treeMesh.castShadow = true;
    this.scene.add(treeMesh);
    // The path: a ribbon laid on the meadow from the garden toward the windmill.
    const path: number[] = [];
    const px = (z: number): number => -2 + 11 * Math.sin((-z - 4) * 0.035) + (-z - 4) * 0.12;
    // Heights follow the meadow mesh as drawn (its 4-unit triangles, see makeMeadow), not only the
    // smooth curve, so the ribbon never dips under a facet; across in 4 strips, along in half units.
    const cell = (i: number, j: number): number => h(-220 + 4 * i, -240 + 4 * j);
    const meshH = (x: number, z: number): number => {
      const fx = (x + 220) / 4;
      const fz = (z + 240) / 4;
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      const u = fx - i;
      const v = fz - j;
      const [h00, h10, h01, h11] = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)];
      return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
    };
    const lay = (x: number, z: number): number[] => [x, Math.max(h(x, z), meshH(x, z)) + 0.06 + (-z / 62) * 0.1, z];
    const ACROSS = 4;
    for (let z = -6; z > -64; z -= 0.5) {
      const z2 = z - 0.5;
      const w1 = 0.9 + (-z / 62) * 0.3;
      const w2 = 0.9 + (-z2 / 62) * 0.3;
      const [a, b] = [px(z), px(z2)];
      for (let k = 0; k < ACROSS; k++) {
        const s0 = (k / ACROSS) * 2 - 1;
        const s1 = ((k + 1) / ACROSS) * 2 - 1;
        const q0 = lay(a + s0 * w1, z);
        const q1 = lay(a + s1 * w1, z);
        const q2 = lay(b + s0 * w2, z2);
        const q3 = lay(b + s1 * w2, z2);
        path.push(...q0, ...q2, ...q1, ...q1, ...q2, ...q3);
      }
    }
    const pathGeo = new THREE.BufferGeometry();
    pathGeo.setAttribute('position', new THREE.Float32BufferAttribute(path, 3));
    pathGeo.computeVertexNormals();
    const pathMesh = new THREE.Mesh(pathGeo, toon(0xe9d6a6, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    pathMesh.receiveShadow = true;
    this.scene.add(pathMesh);
    // A low picket fence left of the planter (Bramble's picnic sits on the right).
    const picket = toon(0xfff6e6);
    for (const side of [-1]) {
      for (let k = 0; k < 9; k++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.5, 0.12), picket);
        p.position.set(side * (5.0 + k * 0.62), 0.75, -1.6 - k * 0.32);
        p.rotation.y = side * 0.45;
        p.castShadow = true;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 4), picket);
        tip.position.set(p.position.x, 1.65, p.position.z);
        tip.rotation.y = Math.PI / 4 + side * 0.45;
        static_.add(p, tip);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.16, 0.1), picket);
      rail.position.set(side * 7.5, 1.0, -2.9);
      rail.rotation.y = side * 0.45;
      static_.add(rail);
    }
    mergeStatic(static_);
    this.scene.add(static_);

    // Flowers in deliberate patches (daisies, buttercups, a few pink clover heads), not confetti,
    // plus clumps of grass tufts along the lawn edge and the fence.
    const n = 420;
    const petal = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const sv = new THREE.Vector3();
    const p = new THREE.Vector3();
    const col = new THREE.Color();
    const patches: [number, number, number, number][] = [
      // x, z, radius, palette (0 daisies, 1 buttercups, 2 clover)
      [-8.5, 3.5, 2.2, 0],
      [-13, -1, 2.6, 1],
      [9.5, 4.2, 2.0, 2],
      [14, 1.5, 2.4, 0],
      [-5.6, 6.5, 1.4, 1],
      [6, 7, 1.6, 0],
      [-18, -8, 3.5, 0],
      [20, -10, 3.5, 1],
      [-26, -18, 4, 2],
      [3, -16, 3, 0],
    ];
    const pal = [
      [0xffffff, 0xffffff, 0xfff6c8],
      [0xffe35a, 0xffd23a, 0xfff08a],
      [0xff9ec7, 0xffb6d4, 0xffffff],
    ];
    let fi = 0;
    for (const [cx, cz, r, kind] of patches) {
      const count = Math.round(r * r * 9);
      for (let i = 0; i < count && fi < n; i++) {
        const a = rand() * 6.28;
        const d = Math.sqrt(rand()) * r;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d * 0.7;
        if (Math.abs(x) < 4.4 && z > -1.8 && z < 1.4) continue;
        p.set(x, meadowHeight(x, z) + 0.05, z);
        sv.setScalar(0.7 + rand() * 0.6);
        m.compose(p, q, sv);
        petal.setMatrixAt(fi, m);
        petal.setColorAt(fi++, col.setHex(pal[kind]![i % 3]!));
      }
    }
    petal.count = fi;
    this.scene.add(petal);

    const tuftGeo = mergeGeometries(
      [-0.12, 0, 0.12].map((x, i) => paint(new THREE.ConeGeometry(0.07, 0.55 - i * 0.08, 4).rotateZ(x * 1.6).translate(x, 0.26, 0), 0x3f8f34, 0x9ad65a, 0, 0.55)),
      false,
    )!;
    const tufts = new THREE.InstancedMesh(tuftGeo, toon(0xffffff, { vertexColors: true }), 260);
    let ti = 0;
    const clumps: [number, number, number][] = [
      [-4.4, 0.9, 0.8],
      [4.4, 0.9, 0.8],
      [-6, -1.2, 1.4],
      [-9, -3.2, 1.6],
      [6.2, 2.6, 1.2],
      [-7, 4.6, 1.5],
      [11, 3, 1.6],
      [-12, 2, 1.8],
      [2.5, 5.5, 1.2],
      [-2.5, 5.2, 1.2],
    ];
    for (const [cx, cz, r] of clumps) {
      for (let i = 0; i < 24 && ti < 260; i++) {
        const a = rand() * 6.28;
        const d = Math.sqrt(rand()) * r;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d * 0.6;
        // Nothing tall right in front of the planter: tufts there hid the bottom row (crates read as sunk into the lawn).
        if (Math.abs(x) < 4.2 && z > -1.5 && z < 7.5) continue;
        p.set(x, meadowHeight(x, z), z);
        sv.setScalar(0.7 + rand() * 0.7);
        m.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6.28, 0)), sv);
        tufts.setMatrixAt(ti++, m);
      }
    }
    tufts.count = ti;
    this.scene.add(tufts);

    // Clover's own patch left of the planter: two raised beds of growing veg (carrot tops, clover
    // sprigs, turnip leaves), the same produce he catches in the crates.
    const patch: THREE.BufferGeometry[] = [];
    for (const [bx, bz] of [
      [-8.6, 1.2],
      [-8.6, -1.6],
    ] as const) {
      patch.push(paint(new THREE.BoxGeometry(4.2, 0.4, 1.6).translate(bx, 0.2, bz), 0x6a4024, 0x8a5634, 0, 0.4));
      patch.push(paint(new THREE.BoxGeometry(4.5, 0.5, 0.18).translate(bx, 0.25, bz + 0.88), 0xb8783e, 0xe0a866, 0, 0.5));
      for (let k = 0; k < 6; k++) {
        const x = bx - 1.75 + k * 0.7;
        const kind = (k + (bz > 0 ? 0 : 1)) % 3;
        if (kind === 0) {
          for (const r of [-0.35, 0, 0.35]) patch.push(paint(new THREE.ConeGeometry(0.06, 0.5, 4).rotateZ(r).translate(x + r * 0.3, 0.62, bz), 0x3e9e3a, 0x8fdc5a, 0.4, 0.9));
          patch.push(paint(new THREE.ConeGeometry(0.1, 0.16, 6).rotateX(Math.PI).translate(x, 0.44, bz), 0xd9691a, 0xff9a3a, 0.36, 0.5));
        } else if (kind === 1) {
          // A four-leaf clover sprig facing the camera: a stem and four round leaves in a cross.
          patch.push(paint(new THREE.CylinderGeometry(0.025, 0.03, 0.32, 5).translate(x, 0.56, bz), 0x3e9e3a, 0x6cc04a, 0.4, 0.72));
          for (const [dx, dy] of [[-0.12, 0], [0.12, 0], [0, -0.12], [0, 0.12]] as const) patch.push(paint(new THREE.SphereGeometry(0.11, 8, 6).scale(1, 1, 0.35).translate(x + dx, 0.78 + dy, bz), 0x3e9e3a, 0x8fdc5a, 0.62, 0.92));
        } else {
          patch.push(paint(new THREE.SphereGeometry(0.17, 8, 6).translate(x, 0.5, bz), 0xd65aa8, 0xfff0f6, 0.38, 0.66));
          for (const r of [-0.4, 0.4]) patch.push(paint(new THREE.IcosahedronGeometry(0.1, 0).scale(0.6, 2, 0.4).rotateZ(r).translate(x + r * 0.25, 0.85, bz), 0x3e9e3a, 0x8fdc5a, 0.6, 1.1));
        }
      }
    }
    // A watering can by the beds.
    patch.push(paint(new THREE.CylinderGeometry(0.32, 0.36, 0.6, 12).translate(-5.8, 0.3, 2.6), 0x3f8fd6, 0x8fd3ff, 0, 0.6));
    patch.push(paint(new THREE.CylinderGeometry(0.05, 0.08, 0.7, 6).rotateZ(-0.9).translate(-5.4, 0.62, 2.6), 0x3f8fd6, 0x8fd3ff, 0.3, 0.9));
    const patchMesh = new THREE.Mesh(mergeGeometries(patch, false)!, toon(0xffffff, { vertexColors: true }));
    patchMesh.castShadow = patchMesh.receiveShadow = true;
    this.scene.add(patchMesh);
  }

  private makeMill(): void {
    const g = new THREE.Group();
    const y = meadowHeight(MILL_SITE.x, MILL_SITE.z);
    g.position.set(MILL_SITE.x, y - 0.3, MILL_SITE.z);
    // Nearer and smaller than it was, so the whole mill, sails and all, stays in frame.
    g.scale.setScalar(0.8);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 6, 8), toon(0xfff3dc));
    body.position.y = 3;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.2, 8), toon(0xe0574a));
    roof.position.y = 7.1;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, 0.2), toon(0x8a5a33));
    door.position.set(0, 0.7, 1.9);
    g.add(body, roof, door, outline(body, 0.06), outline(roof, 0.06));
    this.blades.position.set(0, 5.6, 1.75);
    const sailMat = toon(0xfff9ee);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.6, 0.08), sailMat);
      sail.position.y = 2.1;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.2, 0.12), toon(0x8a5a33));
      spar.position.y = 2.0;
      arm.add(sail, spar);
      this.blades.add(arm);
    }
    g.add(this.blades);
    this.scene.add(g);
  }

  private makeClouds(): void {
    const mat = toon(0xffffff, { fog: false });
    const rand = seeded(5);
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(5 + rand() * 4, 1), mat);
        puff.position.set(k * 6 - 9, rand() * 3, rand() * 3);
        puff.scale.y = 0.7;
        c.add(puff);
      }
      c.position.set((rand() - 0.5) * 300, 60 + rand() * 40, -170 - rand() * 120);
      this.clouds.push(c);
      this.scene.add(c);
    }
  }

  resize(w: number, h: number, insets: Insets): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.rig.fit(w, h, insets);
    const dbh = h * this.renderer.getPixelRatio();
    this.pointScale = dbh / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  update(dt: number): void {
    this.blades.rotation.z -= dt * 0.8;
    for (const c of this.clouds) {
      c.position.x += dt * 1.5;
      if (c.position.x > 200) c.position.x = -200;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}

/** The mown lawn in front of the planter: soft alternating stripes. */
const lawnTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#a4e270' : '#94d862';
    g.fillRect(i * 32, 0, 32, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
