// Dev only: close-up lab for the two characters (not part of the app build). Bundled by charlab.mjs.
import * as THREE from 'three';
import { Rabbit, type RabbitView } from '../../src/client/garden/rabbit';
import { Fox, PERCH } from '../../src/client/garden/fox';
import { Fx } from '../../src/client/garden/lib/fx';

const W = 400;
const states: [string, Partial<RabbitView> & { act?: string }][] = [
  ['idle', {}], ['look', { look: 1, lookX: 1.2 }], ['lock', { threat: 1, look: 1 }], ['pop', { act: 'cheer' }], ['wink', { act: 'wink' }], ['final', { final: true }], ['bonk', { stunned: true, act: 'bonk' }], ['ko', { act: 'ko' }],
];
const foxStates = ['idle', 'windup', 'gloat', 'shock'];
const canvas = document.createElement('canvas');
document.body.style.margin = '0';
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xfbf1e4);
scene.add(new THREE.HemisphereLight(0xd6ecff, 0x9acb6a, 1.35));
const rim = new THREE.DirectionalLight(0xbfe0ff, 0.7);
rim.position.set(8, 10, -14);
const sun = new THREE.DirectionalLight(0xffe6bc, 2.3);
sun.position.set(-0.45, 0.75, 0.5).multiplyScalar(40);
scene.add(rim, sun);
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
let t0 = performance.now();
const rabbit = new Rabbit();
const msClover = performance.now() - t0;
t0 = performance.now();
rabbit.group.visible = true;
const fox = new Fox(new Fx());
const msBramble = performance.now() - t0;
scene.add(rabbit.group, fox.group);
const view = (o: Partial<RabbitView>): RabbitView => ({ x: 3, ya: 0, yb: 0, dir: 0, stunned: false, threat: 0, look: 0, lookX: 0, ...o });

const shoot = (which: 'clover' | 'bramble'): void => {
  const n = which === 'clover' ? states.length : foxStates.length;
  renderer.setSize(W * n, W);
  renderer.setScissorTest(true);
  for (let i = 0; i < n; i++) {
    rabbit.group.visible = which === 'clover';
    fox.group.visible = which === 'bramble';
    if (which === 'clover') {
      const [, s] = states[i]!;
      rabbit.reset(3, 0);
      rabbit.setResult(s.act === 'ko' ? 'lose' : 'none');
      const t = 10;
      if (s.act === 'cheer') rabbit.cheer(t - 0.03, 2);
      if (s.act === 'wink') rabbit.cheer(t - 0.03, 3);
      if (s.act === 'bonk') rabbit.bonk(t - 0.45);
      for (let k = 0; k < 30; k++) rabbit.update(t - 0.5 + k / 60, 1 / 60, view({ ...s, ya: s.act === 'ko' ? 30 : 0, yb: s.act === 'ko' ? 30 : 0 }));
      const p = rabbit.headTop(new THREE.Vector3());
      const far = s.act === 'ko' ? 1.35 : 1;
      cam.position.set(p.x + 1.5 * far, p.y - 0.3, p.z + 5.6 * far);
      cam.lookAt(p.x, p.y - 1.0, p.z);
    } else {
      const s = foxStates[i]!;
      const t = 20;
      fox.reset(s === 'windup' ? [t + 0.9] : [t + 50]);
      fox.cheer(s === 'gloat' ? t - 0.2 : -100);
      fox.smash(0, 0, 0, s === 'shock' ? t - 0.1 : -100);
      fox.update(t, 1 / 60, [0, 0, 0, 0, 0, 0], false);
      cam.position.set(PERCH.x - 0.5, PERCH.y + 1.3, PERCH.z + 4.6);
      cam.lookAt(PERCH.x, PERCH.y + 0.75, PERCH.z);
    }
    renderer.setViewport(i * W, 0, W, W);
    renderer.setScissor(i * W, 0, W, W);
    renderer.render(scene, cam);
  }
};
// Second instances reuse the cached skins: the difference is the one-off skin build (plus first-use setup).
t0 = performance.now();
new Rabbit();
const msClover2 = performance.now() - t0;
t0 = performance.now();
new Fox(new Fx());
const msBramble2 = performance.now() - t0;
Object.assign(window, { shoot, buildMs: { clover: msClover, cloverCached: msClover2, bramble: msBramble, brambleCached: msBramble2 } });
