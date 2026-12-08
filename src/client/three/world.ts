// Renderer, sky, terrain, light and the camera rig. Coordinates: your wall's board face sits on
// the z = 0 plane (cell (c, r) centre at x = c - 2.5, y = r + 0.5), the courtyard is +z (where the
// camera stands) and the valley and the rival's fortress lie toward -z.

import * as THREE from 'three';
import { flagstoneTexture, groundTexture, seeded, smokeDot } from './textures';
import { FORT_SITE, TREB_SITE, terrainHeight } from './terrain';
import { frameCamera, type Frame } from './frame';

export { terrainHeight };

export const SKY_HORIZON = new THREE.Color(0xf0d2a4);
const SKY_ZENITH = new THREE.Color(0x5f86b8);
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

    this.scene.fog = new THREE.Fog(SKY_HORIZON.clone().multiplyScalar(0.93), 38, 250);
    this.scene.add(this.makeSky());

    const hemi = new THREE.HemisphereLight(0xc9dcf2, 0x5a4a30, 1.25);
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
    this.scene.add(this.sun, this.sun.target);
    // Soft fill from the camera side so the crest faces never go flat.
    const fill = new THREE.DirectionalLight(0xbfd0ff, 0.55);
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
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x8a9a5a);
    const dry = new THREE.Color(0xb3a36e);
    const rock = new THREE.Color(0x8a8275);
    const c = new THREE.Color();
    const rand = seeded(7);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);
      const slope = Math.abs(terrainHeight(x + 1, z) - y) + Math.abs(terrainHeight(x, z + 1) - y);
      c.copy(grass).lerp(dry, Math.min(1, Math.max(0, 0.35 + Math.sin(x * 0.05 + z * 0.08) * 0.35 + rand() * 0.1)));
      c.lerp(rock, Math.min(1, slope * 0.5 + (y > 12 ? 0.5 : 0)));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const map = groundTexture();
    map.repeat.set(36, 22);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95 }));
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Courtyard flagstones in front of the wall.
    const flag = flagstoneTexture();
    flag.repeat.set(5, 3.5);
    const yard = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 18),
      new THREE.MeshStandardMaterial({ map: flag, roughness: 0.9, color: 0xb8ab98 }),
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, 0.01, 7.5);
    yard.receiveShadow = true;
    this.scene.add(yard);

    // A scatter of trees in the valley for scale (instanced cones and trunks: 2 draw calls).
    const n = 90;
    const crown = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 2.6, 7),
      new THREE.MeshStandardMaterial({ color: 0x3f5a2c, roughness: 1, flatShading: true }),
      n,
    );
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.9, 5),
      new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 }),
      n,
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    let k = 0;
    for (let i = 0; k < n && i < 1000; i++) {
      const x = (rand() - 0.5) * 120;
      const z = -10 - rand() * 75;
      if (Math.abs(x - FORT_SITE.x) < 20 && z < FORT_SITE.z + 19) continue; // keep the rival crag clear
      if (Math.abs(x - TREB_SITE.x) < 9 && z < TREB_SITE.z + 10 && z > TREB_SITE.z - 10) continue; // and the trebuchet knoll
      // Keep the boulders' flight path clear: no trees in a lane from the wall to the trebuchet.
      const lane = Math.min(1, Math.max(0, z / TREB_SITE.z));
      if (z < 0 && z > TREB_SITE.z && Math.abs(x - TREB_SITE.x * lane) < 7) continue;
      const y = terrainHeight(x, z);
      const sc = 0.7 + rand() * 0.9;
      s.set(sc, sc * (0.8 + rand() * 0.5), sc);
      p.set(x, y + 0.45 * s.y + 1.3 * s.y, z);
      m.compose(p, q, s);
      crown.setMatrixAt(k, m);
      p.set(x, y + 0.45 * s.y, z);
      m.compose(p, q, s);
      trunk.setMatrixAt(k, m);
      k++;
    }
    crown.count = trunk.count = k;
    crown.castShadow = false;
    this.scene.add(crown, trunk);
  }

  private makeClouds(): void {
    const map = smokeDot();
    const rand = seeded(99);
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.SpriteMaterial({ map, color: 0xfff4e6, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(mat);
      const sc = 40 + rand() * 50;
      sp.scale.set(sc * 2.2, sc, 1);
      sp.position.set((rand() - 0.5) * 300, 55 + rand() * 45, -180 - rand() * 120);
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
      c.position.x += dt * 1.2;
      if (c.position.x > 200) c.position.x = -200;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}

/** Screen space the HUD leaves free (CSS px). `dock` is the right edge of side-docked panels, or 0. */
export type Insets = { top: number; bottom: number; dock: number };

export type Layout = 'portrait' | 'docked' | 'centred';

const DEG = THREE.MathUtils.degToRad;
const pt = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Top of the battlements behind the bay (merlon tops). */
const BATTLE_TOP = 11.2;
/** Board, battlements and the held piece: what every layout must show whole. */
const WALL_POINTS = [pt(-3, 0, 0.43), pt(3, 0, 0.43), pt(-3, 10, 0.43), pt(3, 10, 0.43), pt(-3, BATTLE_TOP, -1.05), pt(3, BATTLE_TOP, -1.05), pt(-2.5, 11.4, 0.1), pt(2.5, 11.4, 0.1)];
/** Portrait: the bay plus a sliver of each tower, from the courtyard edge to the battlements. */
const PORTRAIT_POINTS = [pt(-3.6, -0.3, 0.43), pt(3.6, -0.3, 0.43), pt(-3.6, BATTLE_TOP, 0.43), pt(3.6, BATTLE_TOP, 0.43)];

/**
 * Per layout:
 * - portrait: a raised camera looking down on the wall, so the valley, the trebuchet on its knoll
 *   and the fortress behind it stand in the band between the top HUD and the battlements (at
 *   least 28% of the free height is kept for that band) and every volley is seen leaving.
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

  constructor(private camera: THREE.PerspectiveCamera) {}

  fit(w: number, h: number, ins: Insets): void {
    const aspect = w / h;
    const portrait = aspect < 0.8;
    const docked = !portrait && ins.dock > 0;
    this.layout = portrait ? 'portrait' : docked ? 'docked' : 'centred';
    // Drift (see apply) moves the view by up to ~0.8 deg: keep a few px of slack at the edges.
    if (portrait) {
      const free = h - ins.top - ins.bottom;
      // Short webviews (inline post, 375x600) give the board the room: only a sliver of valley.
      const band = h < 720 ? Math.max(free * 0.06, 16) : Math.max(free * 0.28, 120);
      const f = frameCamera(this.camera, {
        w,
        h,
        fov: 54,
        yaw: DEG(-3),
        pitch: DEG(22),
        points: PORTRAIT_POINTS,
        rect: { l: 0, t: ins.top + band, r: w, b: h - ins.bottom },
        alignX: 'center',
        alignY: 'bottom',
      });
      this.setFrame(f, DEG(-3), DEG(22));
    } else {
      const fov = 30;
      const yaw = DEG(11);
      const pitch = DEG(3);
      const rect = docked
        ? { l: ins.dock + 26, t: 2, r: w - 8, b: h - 2 }
        : { l: 8, t: ins.top, r: w - 8, b: h - ins.bottom };
      const f = frameCamera(this.camera, { w, h, fov, yaw, pitch, points: WALL_POINTS, rect, alignX: docked ? 'left' : 'center', alignY: 'center' });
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
    if (this.reduce) return;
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
