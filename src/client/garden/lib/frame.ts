// Camera framing without the DOM: place a camera with a fixed orientation so a set of world points
// fills a screen rectangle as tightly as possible. Used by the camera rig on every resize.

import * as THREE from 'three';

export type Rect = { l: number; t: number; r: number; b: number };

export type FrameSpec = {
  /** Viewport size in CSS px. */
  w: number;
  h: number;
  fov: number;
  yaw: number;
  pitch: number;
  /** Points that must land inside `rect`. */
  points: readonly THREE.Vector3[];
  rect: Rect;
  /** Horizontal placement of the points' box inside the rect. */
  alignX: 'center' | 'left';
  alignY: 'center' | 'bottom';
};

export type Frame = { position: THREE.Vector3; target: THREE.Vector3; dist: number };

const v = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Vector3();

/** Screen position (CSS px) of a world point for a camera whose matrices are current. */
export const toScreen = (cam: THREE.Camera, p: THREE.Vector3, w: number, h: number, out = new THREE.Vector2()): THREE.Vector2 => {
  v.copy(p).project(cam);
  return out.set(((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h);
};

/** Bounding box of the projected points (CSS px). */
export const screenBox = (cam: THREE.Camera, pts: readonly THREE.Vector3[], w: number, h: number): Rect => {
  const box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  const s = new THREE.Vector2();
  for (const p of pts) {
    toScreen(cam, p, w, h, s);
    box.l = Math.min(box.l, s.x);
    box.r = Math.max(box.r, s.x);
    box.t = Math.min(box.t, s.y);
    box.b = Math.max(box.b, s.y);
  }
  return box;
};

/**
 * Iteratively moves the camera (orientation fixed by yaw and pitch) along its view axis to scale
 * the points' screen box to the rect, and across it to align the box. Leaves `cam` placed.
 */
export const frameCamera = (cam: THREE.PerspectiveCamera, spec: FrameSpec): Frame => {
  const { w, h, rect } = spec;
  cam.fov = spec.fov;
  cam.aspect = w / h;
  cam.near = 0.3;
  cam.updateProjectionMatrix();
  back.set(Math.sin(spec.yaw) * Math.cos(spec.pitch), Math.sin(spec.pitch), Math.cos(spec.yaw) * Math.cos(spec.pitch));
  const target = new THREE.Vector3();
  for (const p of spec.points) target.add(p);
  target.multiplyScalar(1 / Math.max(1, spec.points.length));
  let dist = 25;
  const tanV = Math.tan(THREE.MathUtils.degToRad(spec.fov) / 2);
  const place = (): void => {
    cam.position.copy(target).addScaledVector(back, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
  };
  for (let i = 0; i < 40; i++) {
    place();
    const box = screenBox(cam, spec.points, w, h);
    const k = Math.max((box.r - box.l) / Math.max(1, rect.r - rect.l), (box.b - box.t) / Math.max(1, rect.b - rect.t));
    // World units per px at the target's depth.
    const upp = (2 * dist * tanV) / h;
    const bw = box.r - box.l;
    const bh = box.b - box.t;
    const wantL = spec.alignX === 'left' ? rect.l : (rect.l + rect.r) / 2 - bw / 2;
    const wantT = spec.alignY === 'bottom' ? rect.b - bh : (rect.t + rect.b) / 2 - bh / 2;
    const dx = box.l - wantL;
    const dy = box.t - wantT;
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    target.addScaledVector(right, dx * upp).addScaledVector(up, -dy * upp);
    dist *= 1 + (k - 1) * 0.9;
    if (Math.abs(k - 1) < 1e-4 && Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) break;
  }
  place();
  return { position: cam.position.clone(), target: target.clone(), dist };
};
