// Pooled effects: rock debris (one instanced mesh), glowing sparks and dust/smoke (two point
// clouds). Fixed-size typed arrays, no allocation per frame or per spawn.

import * as THREE from 'three';
import { softDot, smokeDot } from './textures';
import { terrainHeight } from './world';

const pointsMaterial = (map: THREE.Texture, additive: boolean): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMap: { value: map }, uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float size;
      attribute float alpha;
      attribute float spin;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSpin;
      void main() {
        vColor = color;
        vAlpha = alpha;
        vSpin = spin;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = alpha <= 0.0 ? 0.0 : size * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSpin;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vSpin), s = sin(vSpin);
        p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
        vec4 t = texture2D(uMap, p);
        gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
        #include <colorspace_fragment>
      }`,
  });

/** A point-cloud particle pool. */
class PointPool {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private size0: Float32Array;
  private grow: Float32Array;
  private alpha: Float32Array;
  private alpha0: Float32Array;
  private spin: Float32Array;
  private life: Float32Array;
  private age: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private next = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(
    private n: number,
    map: THREE.Texture,
    additive: boolean,
  ) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.size0 = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.alpha0 = new Float32Array(n);
    this.spin = new Float32Array(n);
    this.life = new Float32Array(n);
    this.age = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.grav = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('spin', new THREE.BufferAttribute(this.spin, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = pointsMaterial(map, additive);
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    size: number,
    life: number,
    opts: { grow?: number; drag?: number; grav?: number; alpha?: number } = {},
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const k = i * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.vel[k] = vx;
    this.vel[k + 1] = vy;
    this.vel[k + 2] = vz;
    this.col[k] = color.r;
    this.col[k + 1] = color.g;
    this.col[k + 2] = color.b;
    this.size[i] = this.size0[i] = size;
    this.grow[i] = opts.grow ?? 0;
    this.alpha[i] = this.alpha0[i] = opts.alpha ?? 1;
    this.spin[i] = Math.random() * 6.28;
    this.life[i] = life;
    this.age[i] = 0;
    this.drag[i] = opts.drag ?? 1.5;
    this.grav[i] = opts.grav ?? 0;
  }

  update(dt: number, scale: number): void {
    this.material.uniforms.uScale!.value = scale;
    let live = false;
    for (let i = 0; i < this.n; i++) {
      if (this.alpha[i]! <= 0) continue;
      live = true;
      const a = (this.age[i] = this.age[i]! + dt);
      const life = this.life[i]!;
      if (a >= life) {
        this.alpha[i] = 0;
        continue;
      }
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i]! * dt);
      this.vel[k] = this.vel[k]! * d;
      this.vel[k + 1] = this.vel[k + 1]! * d - this.grav[i]! * dt;
      this.vel[k + 2] = this.vel[k + 2]! * d;
      this.pos[k] = this.pos[k]! + this.vel[k]! * dt;
      this.pos[k + 1] = this.pos[k + 1]! + this.vel[k + 1]! * dt;
      this.pos[k + 2] = this.pos[k + 2]! + this.vel[k + 2]! * dt;
      const u = a / life;
      this.size[i] = this.size0[i]! * (1 + this.grow[i]! * u);
      this.alpha[i] = this.alpha0[i]! * (1 - u) * Math.min(1, u * 12 + 0.3);
      this.spin[i] = this.spin[i]! + dt * 0.6;
    }
    if (!live) return;
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.spin as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.alpha.fill(0);
    (this.points.geometry.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
  }
}

const DEBRIS = 260;

export class Fx {
  readonly group = new THREE.Group();
  private sparks: PointPool;
  private smoke: PointPool;
  private debris: THREE.InstancedMesh;
  private dPos = new Float32Array(DEBRIS * 3);
  private dVel = new Float32Array(DEBRIS * 3);
  private dRot = new Float32Array(DEBRIS * 3);
  private dSpin = new Float32Array(DEBRIS * 3);
  private dSize = new Float32Array(DEBRIS);
  private dLife = new Float32Array(DEBRIS);
  private dNext = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  /** `shards`: debris are split, wedge-shaped stone flakes instead of rounded pebbles. */
  constructor(opts: { shards?: boolean } = {}) {
    this.sparks = new PointPool(700, softDot(), true);
    this.smoke = new PointPool(420, smokeDot(), false);
    const geo = opts.shards ? new THREE.TetrahedronGeometry(0.62, 0).scale(1, 0.55, 1.35) : new THREE.DodecahedronGeometry(0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.debris = new THREE.InstancedMesh(geo, mat, DEBRIS);
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris.setColorAt(0, new THREE.Color(1, 1, 1));
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debris.count = 0;
    this.group.add(this.smoke.points, this.sparks.points, this.debris);
  }

  /** Burst of glowing sparks in `color`. */
  sparkBurst(p: THREE.Vector3, color: THREE.Color | number, n: number, speed = 5, size = 0.35, life = 0.6, grav = 6): void {
    const col = typeof color === 'number' ? this.c.setHex(color) : color;
    for (let i = 0; i < n; i++) {
      this.randomDir(speed * (0.4 + Math.random() * 0.8));
      this.sparks.emit(p.x, p.y, p.z, this.v.x, this.v.y, this.v.z, col, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.8), {
        drag: 2.2,
        grav,
      });
    }
  }

  /** Single glow particle (trails, muzzle flashes). */
  glow(p: THREE.Vector3, color: THREE.Color | number, size: number, life: number, vx = 0, vy = 0, vz = 0): void {
    const col = typeof color === 'number' ? this.c.setHex(color) : color;
    this.sparks.emit(p.x, p.y, p.z, vx, vy, vz, col, size, life, { drag: 1, grow: -0.5 });
  }

  /** Dust or smoke puffs. */
  dust(p: THREE.Vector3, color: THREE.Color | number, n: number, spread = 0.6, size = 1.2, life = 1.4, rise = 0.8, alpha = 0.7): void {
    const col = typeof color === 'number' ? this.c.setHex(color) : color;
    for (let i = 0; i < n; i++) {
      this.randomDir(spread * 2);
      this.smoke.emit(
        p.x + this.v.x * 0.2,
        p.y + Math.abs(this.v.y) * 0.1,
        p.z + this.v.z * 0.2,
        this.v.x,
        Math.abs(this.v.y) * 0.4 + rise,
        this.v.z,
        col,
        size * (0.6 + Math.random() * 0.7),
        life * (0.7 + Math.random() * 0.6),
        { grow: 1.6, drag: 1.8, alpha },
      );
    }
  }

  /** Tumbling rock chunks that bounce once on the ground and fade. */
  chunks(p: THREE.Vector3, color: THREE.Color | number, n: number, speed = 4, size = 0.22, up = 3): void {
    const col = typeof color === 'number' ? this.c.setHex(color) : color;
    for (let i = 0; i < n; i++) {
      const k = this.dNext;
      this.dNext = (this.dNext + 1) % DEBRIS;
      this.randomDir(speed * (0.4 + Math.random() * 0.8));
      const j = k * 3;
      this.dPos[j] = p.x + (Math.random() - 0.5) * 0.3;
      this.dPos[j + 1] = p.y + (Math.random() - 0.5) * 0.3;
      this.dPos[j + 2] = p.z + (Math.random() - 0.5) * 0.3;
      this.dVel[j] = this.v.x;
      this.dVel[j + 1] = this.v.y + up;
      this.dVel[j + 2] = this.v.z;
      this.dRot[j] = Math.random() * 6;
      this.dRot[j + 1] = Math.random() * 6;
      this.dRot[j + 2] = Math.random() * 6;
      this.dSpin[j] = (Math.random() - 0.5) * 14;
      this.dSpin[j + 1] = (Math.random() - 0.5) * 14;
      this.dSpin[j + 2] = (Math.random() - 0.5) * 14;
      this.dSize[k] = size * (0.5 + Math.random() * 0.9);
      this.dLife[k] = 1.6 + Math.random() * 0.8;
      this.debris.setColorAt(k, this.c.copy(col).multiplyScalar(0.75 + Math.random() * 0.4));
    }
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }

  private randomDir(len: number): void {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    this.v.set(r * Math.cos(a), u, r * Math.sin(a)).multiplyScalar(len);
  }

  update(dt: number, pointScale: number): void {
    this.sparks.update(dt, pointScale);
    this.smoke.update(dt, pointScale);
    let maxLive = 0;
    for (let k = 0; k < DEBRIS; k++) {
      const life = this.dLife[k]!;
      const j = k * 3;
      if (life <= 0) {
        if (k < this.debris.count) {
          this.m.makeScale(0, 0, 0);
          this.debris.setMatrixAt(k, this.m);
        }
        continue;
      }
      maxLive = k + 1;
      this.dLife[k] = life - dt;
      this.dVel[j + 1] = this.dVel[j + 1]! - 22 * dt;
      this.dPos[j] = this.dPos[j]! + this.dVel[j]! * dt;
      this.dPos[j + 1] = this.dPos[j + 1]! + this.dVel[j + 1]! * dt;
      this.dPos[j + 2] = this.dPos[j + 2]! + this.dVel[j + 2]! * dt;
      const x = this.dPos[j]!;
      const z = this.dPos[j + 2]!;
      const floor = z > -0.6 && z < 18 && Math.abs(x) < 13 ? 0 : terrainHeight(x, z);
      const r = this.dSize[k]! * 0.5;
      if (this.dPos[j + 1]! < floor + r) {
        this.dPos[j + 1] = floor + r;
        this.dVel[j + 1] = Math.abs(this.dVel[j + 1]!) * 0.3;
        this.dVel[j] = this.dVel[j]! * 0.6;
        this.dVel[j + 2] = this.dVel[j + 2]! * 0.6;
        this.dSpin[j] = this.dSpin[j]! * 0.6;
        this.dSpin[j + 2] = this.dSpin[j + 2]! * 0.6;
      }
      this.dRot[j] = this.dRot[j]! + this.dSpin[j]! * dt;
      this.dRot[j + 1] = this.dRot[j + 1]! + this.dSpin[j + 1]! * dt;
      this.dRot[j + 2] = this.dRot[j + 2]! + this.dSpin[j + 2]! * dt;
      const fade = Math.min(1, this.dLife[k]! * 2.5);
      const s = this.dSize[k]! * fade;
      this.e.set(this.dRot[j]!, this.dRot[j + 1]!, this.dRot[j + 2]!);
      this.q.setFromEuler(this.e);
      this.v.set(this.dPos[j]!, this.dPos[j + 1]!, this.dPos[j + 2]!);
      this.s.set(s, s * 0.8, s);
      this.m.compose(this.v, this.q, this.s);
      this.debris.setMatrixAt(k, this.m);
    }
    this.debris.count = maxLive;
    this.debris.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.sparks.clear();
    this.smoke.clear();
    this.dLife.fill(0);
    this.debris.count = 0;
  }
}
