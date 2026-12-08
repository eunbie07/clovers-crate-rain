// Renderer, sky, terrain, light and the camera rig. Coordinates: your wall's board face sits on
// the z = 0 plane (cell (c, r) centre at x = c - 2.5, y = r + 0.5), the courtyard is +z (where the
// camera stands) and the valley and the rival's fortress lie toward -z.

import * as THREE from 'three';
import { cloudTexture, contactShadowTexture, flagstoneTexture, groundTexture, seeded, trimTexture } from './textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORT_SITE, TREB_SITE, terrainHeight } from './terrain';
import { frameCamera, type Frame } from './frame';

export { terrainHeight };

// Art direction (Classic): a painted toy diorama on a late-summer afternoon. Warm low key light
// from the upper left, cool sky fill, a hazy blue-grey distance (aerial perspective) behind sunlit
// sage meadows and wheat strips, layered two-tone trees in groves, cream cumulus with lavender
// undersides, and pale dressed stone with trim courses on every built thing.
export const SKY_HORIZON = new THREE.Color(0xf1dcb8);
const SKY_ZENITH = new THREE.Color(0x6797c9);
/** Distance haze: cooler and greyer than the horizon so far ridges step back in layers. */
const HAZE = new THREE.Color(0xc9cfc8);
export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();

export const isMobileish = (): boolean =>
  Math.min(window.screen.width, window.screen.height) < 700 || /Mobi|Android/i.test(navigator.userAgent);

export const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.3, 700);
  readonly sun: THREE.DirectionalLight;
  readonly rig: CameraRig;
  /** Pixels per world unit of point size (for particle shaders); updated on resize. */
  pointScale = 600;
  private clouds: THREE.Sprite[] = [];

  constructor(canvas: HTMLCanvasElement) {
    const mobile = isMobileish();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.fog = new THREE.Fog(HAZE, 42, 235);
    this.scene.add(this.makeSky());

    const hemi = new THREE.HemisphereLight(0xc4d8f0, 0x6a5c3c, 1.2);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xffe0b0, 2.9);
    this.sun.position.copy(SUN_DIR).multiplyScalar(40).add(new THREE.Vector3(0, 5, 0));
    this.sun.target.position.set(0, 5, -1);
    this.sun.castShadow = true;
    const sz = mobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sz, sz);
    const cam = this.sun.shadow.camera;
    cam.left = -11;
    cam.right = 11;
    cam.top = 13;
    cam.bottom = -9;
    cam.near = 5;
    cam.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target);
    // Soft fill from the camera side so the crest faces never go flat.
    const fill = new THREE.DirectionalLight(0xb8ccff, 0.6);
    fill.position.set(6, 4, 20);
    this.scene.add(fill);

    this.makeTerrain();
    this.makeClouds();
    this.rig = new CameraRig(this.camera);
  }

  private makeSky(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(500, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uHorizon: { value: SKY_HORIZON },
        uZenith: { value: SKY_ZENITH },
        uSun: { value: SUN_DIR.clone().setZ(-Math.abs(SUN_DIR.z)) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uSun;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(max(h, 0.0), 0.55));
          col = mix(col, uHorizon * 0.8, clamp(-h * 4.0, 0.0, 1.0));
          float s = max(dot(normalize(vDir), normalize(uSun)), 0.0);
          col += vec3(1.0, 0.82, 0.55) * (pow(s, 40.0) * 0.6 + pow(s, 6.0) * 0.18);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    return sky;
  }

  private makeTerrain(): void {
    const geo = new THREE.PlaneGeometry(420, 260, 105, 66);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -95);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    // Painted palette: sunlit sage meadow, deeper hedgerow green, wheat strips, a little bare rock
    // only on the steepest faces. Patches have soft but definite edges (fields, not mud).
    const meadow = new THREE.Color(0x7a9247);
    const deep = new THREE.Color(0x587436);
    const wheat = new THREE.Color(0xc9ae62);
    const rock = new THREE.Color(0xa29682);
    const upland = new THREE.Color(0x8e9c66);
    const c = new THREE.Color();
    const rand = seeded(7);
    const band = (a: number, b: number, x: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);
      const slope = Math.abs(terrainHeight(x + 1, z) - y) + Math.abs(terrainHeight(x, z + 1) - y);
      // Patchwork: squarish fields from two crossed waves, a little skewed.
      const f = Math.sin(x * 0.12 + z * 0.02 + 0.7) * Math.sin(z * 0.1 - x * 0.015 - 0.3) + 0.25 * Math.sin(x * 0.31 - z * 0.23);
      c.copy(meadow).lerp(deep, band(-0.3, -0.5, f) * 0.85);
      // Wheat fields on the gentler ground beyond the walls.
      const fieldOk = z < -6 && slope < 1.5 ? 1 : 0;
      c.lerp(wheat, band(0.42, 0.55, f) * fieldOk * 0.8);
      c.lerp(upland, band(8, 18, y) * 0.7);
      c.lerp(rock, band(1.6, 2.6, slope) * 0.8);
      c.multiplyScalar(0.97 + rand() * 0.05);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const map = groundTexture();
    map.repeat.set(70, 44);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1 }));
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Courtyard paving, finished on purpose: a dressed kerb round the outer edges, so the flags
    // end on a stone border instead of a cut line in the grass.
    const flag = flagstoneTexture();
    flag.repeat.set(6, 4);
    const yard = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 18),
      new THREE.MeshStandardMaterial({ map: flag, roughness: 0.92, color: 0xc4b6a0 }),
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, 0.01, 7.5);
    yard.receiveShadow = true;
    this.scene.add(yard);
    const trim = trimTexture();
    trim.repeat.set(6, 1);
    const kerbMat = new THREE.MeshStandardMaterial({ map: trim, roughness: 0.9, color: 0xb8aa92 });
    const kerbs = [
      new THREE.BoxGeometry(0.7, 0.32, 18.7).translate(-13, 0.12, 7.5),
      new THREE.BoxGeometry(0.7, 0.32, 18.7).translate(13, 0.12, 7.5),
      new THREE.BoxGeometry(26.7, 0.32, 0.7).translate(0, 0.12, 16.85),
    ];
    const kerbGeo = mergeGeometries(kerbs, false);
    if (kerbGeo) {
      const kerb = new THREE.Mesh(kerbGeo, kerbMat);
      kerb.receiveShadow = true;
      this.scene.add(kerb);
    }
    // Soft contact shadow where the wall and towers stand on the paving.
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 6),
      new THREE.MeshBasicMaterial({ map: contactShadowTexture([{ x: -4.35, z: -1.05, r: 1.3 }, { x: 4.35, z: -1.05, r: 1.3 }]), transparent: true, depthWrite: false, color: 0x1a120a, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, 0.02, 1);
    ao.renderOrder = 1;
    this.scene.add(ao);

    this.makeTrees(rand);
  }

  /**
   * Trees in groves, two species, each one instanced mesh with baked two-tone colour: pines of
   * three stacked tiers (dark skirts, sunlit tips) and round oaks of clustered crowns (shadowed
   * underside, lit top). Per-tree tint and size vary. 2 draw calls.
   */
  private makeTrees(rand: () => number): void {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
    const pine = treeGeometry('pine');
    const oak = treeGeometry('oak');
    const n = 70;
    const pines = new THREE.InstancedMesh(pine, mat, n);
    const oaks = new THREE.InstancedMesh(oak, mat, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const tint = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    let kp = 0;
    let ko = 0;
    const ok = (x: number, z: number): boolean => {
      if (Math.abs(x - FORT_SITE.x) < 20 && z < FORT_SITE.z + 19) return false; // the rival crag
      if (Math.abs(x - TREB_SITE.x) < 9 && z < TREB_SITE.z + 10 && z > TREB_SITE.z - 10) return false; // the trebuchet knoll
      // Keep the boulders' flight path clear: no trees in a lane from the wall to the trebuchet.
      const lane = Math.min(1, Math.max(0, z / TREB_SITE.z));
      if (z < 0 && z > TREB_SITE.z && Math.abs(x - TREB_SITE.x * lane) < 7) return false;
      return z < -6;
    };
    // Grove centres, then trees scattered round each (denser in the middle).
    for (let gi = 0; gi < 26 && (kp < n || ko < n); gi++) {
      const gx = (rand() - 0.5) * 130;
      const gz = -12 - rand() * 80;
      const kind = rand() < 0.5 ? 'pine' : 'oak';
      const count = 3 + Math.floor(rand() * 6);
      for (let t = 0; t < count; t++) {
        const r = Math.sqrt(rand()) * (3 + count * 0.6);
        const a = rand() * Math.PI * 2;
        const x = gx + Math.cos(a) * r;
        const z = gz + Math.sin(a) * r;
        if (!ok(x, z)) continue;
        const y = terrainHeight(x, z);
        const sc = (kind === 'pine' ? 0.8 : 0.75) + rand() * 0.6;
        s.set(sc, sc * (0.85 + rand() * 0.35), sc);
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        p.set(x, y - 0.1, z);
        m.compose(p, q, s);
        tint.setHSL(0, 0, 0.88 + rand() * 0.2);
        tint.r *= 1 + (rand() - 0.5) * 0.08;
        if (kind === 'pine' && kp < n) {
          pines.setMatrixAt(kp, m);
          pines.setColorAt(kp++, tint);
        } else if (kind === 'oak' && ko < n) {
          oaks.setMatrixAt(ko, m);
          oaks.setColorAt(ko++, tint);
        }
      }
    }
    pines.count = kp;
    oaks.count = ko;
    pines.castShadow = oaks.castShadow = false;
    this.scene.add(pines, oaks);
  }

  private makeClouds(): void {
    const rand = seeded(99);
    const maps = [cloudTexture(3), cloudTexture(5), cloudTexture(8)];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({ map: maps[i % 3]!, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(mat);
      // Spread across the views (azimuth), riding just over the far ridges (elevation 5.5 to 10.5 degrees).
      const az = THREE.MathUtils.degToRad(-55 + i * 22 + (rand() - 0.5) * 10);
      const el = THREE.MathUtils.degToRad(5.5 + rand() * 5);
      const d = 230 + rand() * 40;
      const sc = 30 + rand() * 22;
      sp.scale.set(sc * 2 * (rand() < 0.5 ? -1 : 1), sc, 1);
      sp.position.set(Math.sin(az) * d, 6 + Math.tan(el) * d, -Math.cos(az) * d);
      this.clouds.push(sp);
      this.scene.add(sp);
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
    for (const c of this.clouds) {
      c.position.x += dt * 0.6;
      if (c.position.x > 260) c.position.x = -260;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}

/** Baked tree geometry (unit size, base at y = 0) with per-vertex colour. */
const treeGeometry = (kind: 'pine' | 'oak'): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, lo: number, hi: number, y0: number, y1: number): THREE.BufferGeometry => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    ng.computeVertexNormals();
    const p = ng.attributes.position as THREE.BufferAttribute;
    const nrm = ng.attributes.normal as THREE.BufferAttribute;
    const a = new THREE.Color(lo);
    const b = new THREE.Color(hi);
    const c = new THREE.Color();
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))) * 0.7 + Math.max(0, nrm.getY(i)) * 0.3;
      c.copy(a).lerp(b, k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return ng;
  };
  parts.push(paint(new THREE.CylinderGeometry(0.1, 0.15, 1.0, 5).translate(0, 0.5, 0), 0x3e2c1e, 0x5a4230, 0, 1));
  if (kind === 'pine') {
    const tiers: [number, number, number][] = [
      [1.05, 1.5, 1.35],
      [0.8, 1.25, 2.1],
      [0.52, 1.05, 2.8],
    ];
    tiers.forEach(([r, h, y], i) => {
      parts.push(paint(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), [0x24402a, 0x2c4c2e, 0x335632][i]!, [0x4f7a3c, 0x5d8a42, 0x6f9a4a][i]!, y - h / 2, y + h / 2));
    });
  } else {
    const blobs: [number, number, number, number][] = [
      [0, 1.75, 0, 0.95],
      [0.55, 1.45, 0.2, 0.7],
      [-0.5, 1.5, -0.15, 0.72],
      [0.05, 2.35, -0.05, 0.62],
    ];
    for (const [x, y, z, r] of blobs) parts.push(paint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), 0x3a5628, 0x7e9a48, 1.0, 2.9));
  }
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('tree merge failed');
  return g;
};

/** Screen space the HUD leaves free (CSS px). `dock` is the right edge of side-docked panels, or 0. */
export type Insets = { top: number; bottom: number; dock: number };

export type Layout = 'portrait' | 'docked' | 'centred';

const DEG = THREE.MathUtils.degToRad;
const pt = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Top of the battlements behind the bay (merlon tops). */
const BATTLE_TOP = 11.2;
/** Board, battlements and the held piece: what every layout must show whole. */
const WALL_POINTS = [pt(-3, 0, 0.43), pt(3, 0, 0.43), pt(-3, 10, 0.43), pt(3, 10, 0.43), pt(-3, BATTLE_TOP, -1.05), pt(3, BATTLE_TOP, -1.05), pt(-2.5, 11.4, 0.1), pt(2.5, 11.4, 0.1)];
/** Classic landscape: the wall plus both towers to their flag tops, so no roof is ever cropped. */
const CLASSIC_WIDE_POINTS = [...WALL_POINTS, pt(-4.35, 17.7, -1.25), pt(4.35, 17.7, -1.25), pt(-5.6, 13.2, -1.05), pt(5.6, 13.2, -1.05)];
/** Rabbit Run adds the hovering crest over the wall walk, and Bramble on the right post with the acorns he throws. */
/** Garden: the planter posts' outer faces, so the frame never crops them (bed.ts posts at x +-3.42, 0.75 wide). */
const GARDEN_POSTS = [pt(-3.8, 0, 0.3), pt(3.8, 0, 0.3), pt(-3.8, 11, 0.3), pt(3.8, 11, 0.3)];
const RABBIT_POINTS = [...WALL_POINTS, pt(-2.5, 14.55, -0.2), pt(2.5, 14.55, -0.2), pt(4.1, 13.2, -0.45), pt(2.9, 11.0, -0.45), ...GARDEN_POSTS];
/** Garden on wide screens: the same, mirrored about the planter, so the planter sits in the middle of the screen. */
const RABBIT_CENTRED_POINTS = [...RABBIT_POINTS, pt(-4.1, 13.2, -0.45)];
/** Portrait: the bay plus a sliver of each tower, from the courtyard edge to the battlements. */
const PORTRAIT_POINTS = [pt(-3.52, -0.3, 0.43), pt(3.52, -0.3, 0.43), pt(-3.52, BATTLE_TOP, 0.43), pt(3.52, BATTLE_TOP, 0.43)];
/** Portrait 3/4: the board face, the battlements behind it and the held piece. */
const PORTRAIT_34_POINTS = [pt(-3, -0.2, 0.43), pt(3, -0.2, 0.43), pt(-3, 10, 0.43), pt(3, 10, 0.43), pt(-3, BATTLE_TOP, -1.05), pt(3, BATTLE_TOP, -1.05), pt(-2.5, 11.9, 0.1), pt(2.5, 11.9, 0.1)];
/** Garden portrait: the planter face, the crate and acorns hanging over it (with a little sky for their arcs: 14.6) and Bramble on the right post. */
const PORTRAIT_34_GARDEN_POINTS = [pt(-3, -0.2, 0.43), pt(3, -0.2, 0.43), pt(-3, 10, 0.43), pt(3, 10, 0.43), pt(-3, BATTLE_TOP, -1.05), pt(3, BATTLE_TOP, -1.05), pt(-2.9, 14.6, 0.1), pt(2.9, 14.6, 0.1), pt(3.75, 13.0, -0.45), ...GARDEN_POSTS];
type PortraitView = { yaw: number; pitch: number; fov: number; band: number; alignX: 'center' | 'left' };
/**
 * Classic: from the left, so the rival fortress stands clear over the battlements (from the right
 * the tall right tower hides it at phone width); the left tower and curtain recede beside the bay.
 */
const PORTRAIT_34: PortraitView = { yaw: DEG(-10), pitch: DEG(18), fov: 60, band: 0.24, alignX: 'center' };
/** Garden: from the right like the wide view; the low planter post leaves the fox's knoll in sight. */
const PORTRAIT_34_GARDEN: PortraitView = { yaw: DEG(8), pitch: DEG(16), fov: 58, band: 0, alignX: 'center' };

/**
 * Per layout:
 * - portrait (default): a 3/4 view (PORTRAIT_34 / PORTRAIT_34_GARDEN), the bay filling the width
 *   below a sky band where the rival and the incoming volleys are seen.
 * - portrait with ?cam=front: a raised camera looking down on the wall, so the valley and the whole rival fortress
 *   stand in the band between the top HUD and the battlements (at least 28% of the free height is
 *   kept for that band; a wide lens at a 20 degree pitch keeps the fortress roofs below the HUD while
 *   the trebuchet's arm still swings up over the merlons) and every volley is seen leaving.
 * - Rabbit Run (rabbit = true): landscape layouts look down a little more (9 degrees) and also fit
 *   the crest hovering over the wall walk; portrait is the same view as Classic.
 * - docked (wide screens, HUD panels on the left): a long-lens 3/4 view from the right; the wall
 *   fills the full height right of the panels and the valley with both siege sites lies beside it.
 * - centred (in-between aspects): the same 3/4 view, fitted between the HUD bars.
 */
export class CameraRig {
  private target = new THREE.Vector3(0, 6, 0);
  private base = new THREE.Vector3();
  private dist = 24;
  private yaw = DEG(-11);
  private pitch = DEG(19);
  private push = 0;
  private pushVel = 0;
  private trauma = 0;
  private time = 0;
  private reduce = reducedMotion();
  private tmp = new THREE.Vector3();
  private look = new THREE.Vector3();
  layout: Layout = 'centred';
  /** Rabbit Run framing: a little higher, with room for the crest hovering over the wall walk. */
  rabbit = false;
  /** ?cam=front keeps the straight-on portrait view (the one before the 3/4 view). */
  readonly front = false; // Crate Rain on Reddit: no ?cam query (the page URL is not ours).

  constructor(private camera: THREE.PerspectiveCamera) {}

  fit(w: number, h: number, ins: Insets): void {
    const aspect = w / h;
    const portrait = aspect < 0.8;
    const docked = !portrait && ins.dock > 0;
    this.layout = portrait ? 'portrait' : docked ? 'docked' : 'centred';
    // Drift (see apply) moves the view by up to ~0.8 deg: keep a few px of slack at the edges.
    if (portrait && !this.front) {
      // The 3/4 portrait view: the bay fills the width below a sky band, seen from one side.
      const v = this.rabbit ? PORTRAIT_34_GARDEN : PORTRAIT_34;
      const free = h - ins.top - ins.bottom;
      const f = frameCamera(this.camera, {
        w,
        h,
        fov: v.fov,
        yaw: v.yaw,
        pitch: v.pitch,
        points: this.rabbit ? PORTRAIT_34_GARDEN_POINTS : PORTRAIT_34_POINTS,
        rect: { l: 6, t: ins.top + free * v.band, r: w - 6, b: h - ins.bottom },
        alignX: v.alignX,
        alignY: 'bottom',
      });
      this.setFrame(f, v.yaw, v.pitch);
    } else if (portrait) {
      const free = h - ins.top - ins.bottom;
      const band = Math.max(free * 0.28, 120);
      const f = frameCamera(this.camera, {
        w,
        h,
        fov: 62,
        yaw: DEG(-3),
        pitch: DEG(20),
        points: PORTRAIT_POINTS,
        rect: { l: 0, t: ins.top + band, r: w, b: h - ins.bottom },
        alignX: 'center',
        alignY: 'bottom',
      });
      this.setFrame(f, DEG(-3), DEG(20));
    } else {
      const fov = 30;
      const yaw = DEG(11);
      const pitch = DEG(this.rabbit ? 9 : 3);
      // Garden docked: the planter in the middle of the screen (the HUD panels sit beside it).
      const rect = docked
        ? this.rabbit
          ? { l: 8, t: 2, r: w - 8, b: h - 2 }
          : { l: ins.dock + 26, t: 2, r: w - 8, b: h - 2 }
        : { l: 8, t: ins.top, r: w - 8, b: h - ins.bottom };
      const points = this.rabbit ? (docked ? RABBIT_CENTRED_POINTS : RABBIT_POINTS) : CLASSIC_WIDE_POINTS;
      const f = frameCamera(this.camera, { w, h, fov, yaw, pitch, points, rect, alignX: docked && !this.rabbit ? 'left' : 'center', alignY: 'center' });
      this.setFrame(f, yaw, pitch);
    }
    this.camera.near = Math.max(0.3, this.dist * 0.2);
    this.camera.updateProjectionMatrix();
    this.apply();
  }

  private setFrame(f: Frame, yaw: number, pitch: number): void {
    this.target.copy(f.target);
    this.dist = f.dist;
    this.yaw = yaw;
    this.pitch = pitch;
  }

  /** Push-in toward the wall for big chains (fraction of distance, decays on a spring). */
  kick(amount: number): void {
    if (this.reduce) return;
    this.pushVel += amount * 4;
  }

  shake(amount: number): void {
    if (this.reduce) amount *= 0.15;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.time += dt;
    // Critically damped-ish spring back to 0.
    this.pushVel += (-this.push * 30 - this.pushVel * 9) * dt;
    this.push += this.pushVel * dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.apply();
  }

  /** Debug only (?debug): a fixed camera that replaces the rig's view while set. */
  override: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  private apply(): void {
    if (this.override) {
      this.camera.position.copy(this.override.pos);
      this.camera.lookAt(this.override.look);
      return;
    }
    const drift = this.reduce ? 0 : 1;
    const yaw = this.yaw + Math.sin(this.time * 0.17) * 0.01 * drift;
    const pitch = this.pitch + Math.sin(this.time * 0.13 + 1) * 0.004 * drift;
    const d = this.dist * (1 - Math.min(0.12, Math.max(-0.05, this.push)));
    this.base.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(this.target);
    this.camera.position.copy(this.base);
    this.look.copy(this.target);
    if (this.trauma > 0) {
      const s = this.trauma * this.trauma * 0.35;
      const t = this.time * 38;
      this.tmp.set(Math.sin(t * 1.1) + Math.sin(t * 2.3) * 0.5, Math.sin(t * 1.7 + 2) + Math.sin(t * 2.9) * 0.4, 0).multiplyScalar(s);
      this.camera.position.add(this.tmp);
      this.look.addScaledVector(this.tmp, 0.6);
    }
    this.camera.lookAt(this.look);
  }
}
