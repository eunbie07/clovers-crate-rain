// Merges the static meshes under `root` into one mesh per material (fewer draw calls).
// Only plain Meshes with a single material are merged; anything with userData.dynamic stays.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const mergeStatic = (root: THREE.Object3D): void => {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>();
  const merged: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.userData.dynamic) return;
    if (Array.isArray(o.material)) return;
    let p: THREE.Object3D | null = o.parent;
    while (p && p !== root) {
      if (p.userData.dynamic) return;
      p = p.parent;
    }
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()) as THREE.BufferGeometry;
    // Vertex colours survive only for materials that use them (filled white where missing).
    const keepColor = o.material.vertexColors;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(keepColor && name === 'color')) g.deleteAttribute(name);
    if (keepColor && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((g.attributes.position as THREE.BufferAttribute).count * 3).fill(1), 3));
    if (keepColor && (g.attributes.color as THREE.BufferAttribute).itemSize !== 3) return;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.attributes.position as THREE.BufferAttribute).count * 2), 2));
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const b = buckets.get(o.material) ?? { geos: [], cast: false, receive: false };
    b.geos.push(g);
    b.cast ||= o.castShadow;
    b.receive ||= o.receiveShadow;
    buckets.set(o.material, b);
    merged.push(o);
  });
  for (const o of merged) o.removeFromParent();
  for (const [mat, b] of buckets) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    root.add(mesh);
  }
};
