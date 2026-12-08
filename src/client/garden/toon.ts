// Storybook shading for the garden: three-band toon materials and ink outlines (inverted hulls).

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let ramp: THREE.DataTexture | null = null;
/**
 * Four soft bands, picture-book style: shadows go cool lilac rather than grey, the lit side warms a
 * touch (the ramp's colour multiplies the light).
 */
export const toonRamp = (): THREE.DataTexture => {
  if (ramp) return ramp;
  const data = new Uint8Array([128, 124, 156, 255, 176, 174, 196, 255, 226, 222, 226, 255, 255, 250, 238, 255]);
  ramp = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
};

export const toon = (color: number, extra: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial =>
  new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), ...extra });

export const INK = 0x4a2c17;
const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** Ink outline: a back-face copy of `mesh`, pushed out along its normals by `width`. */
export const outline = (mesh: THREE.Mesh, width = 0.035): THREE.Mesh => {
  const o = new THREE.Mesh(outlineGeometry(mesh.geometry, width), inkMat);
  o.position.copy(mesh.position);
  o.rotation.copy(mesh.rotation);
  o.scale.copy(mesh.scale);
  return o;
};

/** Ink outline geometry for instanced pieces (same matrices as the piece mesh). */
export const outlineGeometry = (geo: THREE.BufferGeometry, width: number): THREE.BufferGeometry => {
  // Welded, smooth normals so the hull stays closed on faceted shapes.
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', (geo.attributes.position as THREE.BufferAttribute).clone());
  if (geo.index) g.setIndex(geo.index.clone());
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * width, pos.getY(i) + nor.getY(i) * width, pos.getZ(i) + nor.getZ(i) * width);
  }
  return g;
};

export const inkMaterial = (): THREE.MeshBasicMaterial => inkMat;
