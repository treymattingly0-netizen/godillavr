import * as THREE from 'three';
import { clock } from './clock.js?v=261225.1738.61d1';
import { sharedFx } from './orbfx.js?v=261225.1738.61d1';

// A gorilla cut so finely that only dust is left: thousands of grains, first in the shape of the
// body, then drifting apart and fading.

const GRAINS = 2600, SECONDS = 3;
const VS = `
attribute vec3 color; attribute vec4 seed;
uniform float age, viewH; uniform vec3 way;
varying vec3 vC; varying float vA;
void main() {
  float t = max(0.0, age - seed.w * 0.9), k = 1.0 - exp(-2.2 * t);
  vec3 d = seed.xyz * 2.0 - 1.0, p = position;
  p += (d * 0.75 + way * (0.4 + seed.x)) * k;
  p += vec3(sin(t * 3.0 + seed.y * 20.0), 0.0, cos(t * 2.6 + seed.z * 20.0)) * 0.12 * t;
  p.y = max(0.01, p.y + (0.5 + d.y * 0.4) * t * 0.55);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vC = color * (1.0 + 1.2 * exp(-t * 7.0) * step(0.001, t));
  vA = smoothstep(${(SECONDS - 0.9).toFixed(1)}, 0.4, t) * smoothstep(0.15, 0.4, -mv.z);
  gl_PointSize = clamp((0.017 + 0.012 * seed.y) * (1.0 - 0.6 * min(1.0, t * 0.6)) * viewH * projectionMatrix[1][1] * 0.5 / max(0.05, -mv.z), 1.5, 40.0);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
varying vec3 vC; varying float vA;
void main() {
  if (vA < 0.02 || length(gl_PointCoord - 0.5) > 0.5) discard;
  gl_FragColor = vec4(vC, vA);
  #include <colorspace_fragment>
}`;

export class Atoms {
  constructor(scene) {
    this.scene = scene; this.clouds = [];
    this.sample = new THREE.Points(new THREE.BufferGeometry(), this._material(new THREE.Vector3()));
    for (const [k, n] of [['position', 3], ['color', 3], ['seed', 4]]) this.sample.geometry.setAttribute(k, new THREE.Float32BufferAttribute(new Array(n).fill(0), n));
  }

  _material(way) { return new THREE.ShaderMaterial({ uniforms: { age: { value: 0 }, viewH: sharedFx().viewH, way: { value: way } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false }); }

  // avatar: still in its last pose. way: which way the dust blows.
  scatter(avatar, way) {
    if (this.clouds.length >= 6) this._remove(0);
    avatar.root.updateMatrixWorld(true);
    const fur = avatar.fur.color, R = Math.random, pos = new Float32Array(GRAINS * 3), col = new Float32Array(GRAINS * 3), v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3();
    const hand = (i) => avatar.handMeshes[i].getObjectByProperty('isSkinnedMesh', true);
    const parts = [[avatar.torso.children[0], 0.36], [avatar.head.children[0], 0.24], ...avatar.arms.flatMap((a, i) => [avatar.gone[i] < 2 && [a.upper, 0.075], !avatar.gone[i] && [a.fore, 0.075], !avatar.gone[i] && [hand(i), 0.05]]).filter(Boolean)];
    let o = 0;
    parts.forEach(([mesh, share], k) => {
      const P = mesh.geometry.attributes.position, tris = P.count / 3, end = k === parts.length - 1 ? GRAINS : Math.min(GRAINS, o + Math.round(GRAINS * share));
      for (; o < end; o++) {
        const t = Math.floor(R() * tris) * 3;
        let a = R(), b = R();
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        v.forEach((q, i) => q.fromBufferAttribute(P, t + i).applyMatrix4(mesh.matrixWorld));
        v[1].sub(v[0]); v[2].sub(v[0]); n.crossVectors(v[1], v[2]).normalize();
        const deep = R() ** 3 * 0.09, light = 0.55 + 0.5 * Math.max(0, n.x * 0.444 + n.y * 0.832 + n.z * 0.333), r = R();
        v[0].addScaledVector(v[1], a).addScaledVector(v[2], b).addScaledVector(n, -deep).toArray(pos, o * 3);
        const c = r < 0.42 ? [fur.r, fur.g, fur.b] : r < 0.8 ? [0.3 + R() * 0.2, 0.012, 0.014] : r < 0.93 ? [0.09, 0.002, 0.003] : [0.75, 0.66, 0.48];
        for (let i = 0; i < 3; i++) col[o * 3 + i] = c[i] * light;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: GRAINS * 4 }, R), 4));
    const cloud = new THREE.Points(g, this._material(way.clone()));
    cloud.frustumCulled = false; cloud.renderOrder = 1; cloud.userData.start = clock();
    this.scene.add(cloud); this.clouds.push(cloud);
  }

  _remove(i) { const [c] = this.clouds.splice(i, 1); this.scene.remove(c); c.geometry.dispose(); c.material.dispose(); }

  update() {
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i], age = c.material.uniforms.age.value = (clock() - c.userData.start) / 1000;
      if (age > SECONDS + 1) this._remove(i);
    }
  }
}
