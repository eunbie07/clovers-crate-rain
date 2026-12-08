// Rabbit Run's core rule drawn on the board, no words needed: the next crate hangs in a round
// badge above the planter and follows Clover; the badge ring fills as the lock comes; at the lock
// it snaps to his column, turns orange and drains over the guaranteed warning while a dotted drop
// line and a ring on the landing spot count down with it. Display only (state comes from the run).

import * as THREE from 'three';
import { FACE_Z } from './bed';

/** Ring shader on a unit quad: a band between `uInner` and 1, an arc filled to `uProgress`
 *  (clockwise from 12 o'clock), the rest faint; `uDash` cuts the band into dashes; `uFill` paints
 *  a soft disc inside the band. */
const ringMaterial = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xffffff) },
      uBack: { value: new THREE.Color(0x5a3417) },
      uFillColor: { value: new THREE.Color(0xfff8e8) },
      uProgress: { value: 1 },
      uInner: { value: 0.74 },
      uDash: { value: 0 },
      uFill: { value: 0 },
      uOpacity: { value: 1 },
      uSpin: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uBack;
      uniform vec3 uFillColor;
      uniform float uProgress;
      uniform float uInner;
      uniform float uDash;
      uniform float uFill;
      uniform float uOpacity;
      uniform float uSpin;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float aa = fwidth(r) * 1.2;
        // Angle clockwise from 12 o'clock, 0..1.
        float a = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
        float band = smoothstep(uInner - aa, uInner + aa, r) * (1.0 - smoothstep(1.0 - aa * 1.5, 1.0, r));
        // Ink edge just outside the band.
        float edge = smoothstep(uInner - 0.09 - aa, uInner - 0.09 + aa, r) * (1.0 - smoothstep(1.0 - aa, 1.0, r)) - band;
        float dash = uDash > 0.5 ? step(0.45, fract((a + uSpin) * 16.0)) : 1.0;
        float lit = step(a, uProgress);
        vec3 col = mix(uBack, uColor, lit);
        float alpha = band * dash * mix(0.38, 1.0, lit);
        float fill = uFill * (1.0 - smoothstep(uInner - 0.1 - aa, uInner - 0.1, r));
        vec3 outCol = mix(uFillColor, col, band > 0.01 ? 1.0 : 0.0);
        float outA = max(alpha, fill * 0.9);
        outCol = mix(outCol, uBack, clamp(edge, 0.0, 1.0) * dash * 0.9);
        outA = max(outA, clamp(edge, 0.0, 1.0) * dash * 0.75);
        gl_FragColor = vec4(outCol, outA * uOpacity);
        #include <colorspace_fragment>
      }`,
  });

const ORANGE = new THREE.Color(0xff7a1a);
const WHITE = new THREE.Color(0xffffff);
const DOTS = 14;
/** Landing ring tilt toward the viewer (kept small so its front half stays above the crate top). */
const TILT = 0.22;

export type CueView = {
  /** Crate centre (world). */
  crateX: number;
  crateY: number;
  /** Where the badge hangs (the hover height: it stays up there while the crate falls). */
  badgeY: number;
  /** 0..1 before the lock (badge filling), null once locked. */
  charge: number | null;
  /** 0..1 left of the warning after the lock (1 at the lock, 0 at landing), null while tracking. */
  left: number | null;
  /** Column centre x and stack top y the crate will land on (tracking: under the crate). */
  targetX: number;
  targetY: number;
  /** Lowest y the drop line may reach (over Clover's ears when he stands there). */
  lineBottom: number;
  /** Seconds since the lock (for the snap). */
  sinceLock: number;
  visible: boolean;
};

/**
 * Where the badge was last drawn, in normalised device coordinates (centre and half extents), so
 * the HUD can keep Bramble's tag off it. Written while rendering; `visible` false when not shown.
 */
export const cueScreen = { visible: false, x: 0, y: 0, rx: 0, ry: 0 };
const ndc = new THREE.Vector3();

export class CrateCue {
  readonly group = new THREE.Group();
  private badge: THREE.Mesh;
  private badgeMat = ringMaterial();
  private target: THREE.Mesh;
  private targetMat = ringMaterial();
  private dots: THREE.InstancedMesh;
  private dotMat: THREE.MeshBasicMaterial;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    // Badge: a cream disc with a ring, just behind the hovering crate (so it never blends into the
    // flower pots on the rail behind).
    this.badgeMat.uniforms.uFill!.value = 1;
    this.badgeMat.uniforms.uInner!.value = 0.72;
    this.badge = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.badgeMat);
    this.badge.renderOrder = 1;
    this.badge.onBeforeRender = (_r, _s, camera) => {
      const p = this.badge.position;
      const half = this.badge.scale.x / 2;
      ndc.set(p.x, p.y, p.z).project(camera);
      const x = ndc.x;
      const y = ndc.y;
      ndc.set(p.x + half, p.y + half, p.z).project(camera);
      cueScreen.visible = this.group.visible;
      cueScreen.x = x;
      cueScreen.y = y;
      cueScreen.rx = Math.abs(ndc.x - x);
      cueScreen.ry = Math.abs(ndc.y - y);
    };
    // Landing ring: lies on the stack top, tilted toward the viewer.
    this.targetMat.uniforms.uInner!.value = 0.66;
    this.target = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.targetMat);
    this.target.rotation.x = -Math.PI / 2 + TILT;
    this.target.renderOrder = 3;
    // Drop line: a column of dots on the board face.
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.065, 10), this.dotMat, DOTS);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.group.add(this.badge, this.target, this.dots);
    this.group.visible = false;
  }

  update(now: number, v: CueView): void {
    this.group.visible = v.visible;
    if (!v.visible) {
      cueScreen.visible = false;
      return;
    }
    const locked = v.left !== null;
    // Snap: the badge punches out and flashes at the lock.
    const snap = locked ? Math.max(0, 1 - v.sinceLock / 0.18) : 0;
    const b = this.badgeMat.uniforms;
    const size = 1.8 * (1 + 0.22 * snap);
    this.badge.position.set(v.crateX, v.badgeY, -0.38);
    this.badge.scale.setScalar(size);
    b.uProgress!.value = locked ? v.left! : v.charge ?? 0;
    (b.uColor!.value as THREE.Color).copy(locked ? ORANGE : WHITE).lerp(WHITE, snap * 0.8);
    (b.uFillColor!.value as THREE.Color).setHex(locked ? 0xffe2c4 : 0xfff8e8);
    b.uDash!.value = 0;
    // Once the crate drops out of the badge, the empty cream disc goes: only a slim draining ring stays.
    const gone = Math.min(1, Math.max(0, (v.badgeY - v.crateY) / 0.8));
    b.uFill!.value = 1 - gone;
    b.uInner!.value = 0.72 + 0.12 * gone;
    b.uOpacity!.value = 1 - 0.35 * gone;

    // Landing ring: dashed and turning while it follows him; solid orange, shrinking, once locked.
    const t = this.targetMat.uniforms;
    const k = locked ? v.left! : 1;
    const rs = locked ? 0.95 + 0.45 * k + 0.25 * snap : 1.35;
    this.target.position.set(v.targetX, v.targetY + 0.05 + 0.5 * rs * Math.sin(TILT), 0.12);
    this.target.scale.set(rs, rs * 0.92, 1);
    t.uDash!.value = locked ? 0 : 1;
    t.uSpin!.value = locked ? 0 : now * 0.35;
    t.uProgress!.value = locked ? v.left! : 1;
    (t.uColor!.value as THREE.Color).copy(locked ? ORANGE : WHITE);
    t.uOpacity!.value = locked ? 1 : 0.75;

    // Drop line from under the crate to the landing ring (or over his ears): white dots drifting
    // down while tracking, bigger orange dots streaming down once locked.
    const top = v.crateY - 0.62;
    const bottom = Math.max(v.targetY + 0.25, v.lineBottom);
    const len = top - bottom;
    let n = 0;
    if (len > 0.3) {
      const step = locked ? 0.42 : 0.5;
      const speed = locked ? 3.2 : 0.6;
      const off = (now * speed) % step;
      for (let i = 0; i < DOTS; i++) {
        const y = top - off - i * step;
        if (y < bottom) break;
        const fade = Math.min(1, (top - y) / 0.4, (y - bottom) / 0.3);
        const sc = (locked ? 1.35 : 0.9) * Math.max(0.2, fade);
        this.p.set(locked ? v.targetX : v.crateX + (v.targetX - v.crateX) * ((top - y) / len), y, FACE_Z + 0.12);
        this.s.set(sc, sc, sc);
        this.m.compose(this.p, this.q, this.s);
        this.dots.setMatrixAt(n++, this.m);
      }
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    this.dotMat.color.copy(locked ? ORANGE : WHITE);
    this.dotMat.opacity = locked ? 0.95 : 0.7;
  }

  /** What the cue shows (debug and QA). */
  shown(): { visible: boolean; badgeX: number; targetX: number; locked: boolean; progress: number } {
    const b = this.badgeMat.uniforms;
    return {
      visible: this.group.visible,
      badgeX: this.badge.position.x,
      targetX: this.target.position.x,
      locked: this.targetMat.uniforms.uDash!.value < 0.5,
      progress: b.uProgress!.value as number,
    };
  }
}
