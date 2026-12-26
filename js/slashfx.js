import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0138.2b2f';
import { sharedFx } from './orbfx.js?v=261226.0138.2b2f';
import { Quads } from './blood.js?v=261226.0138.2b2f';

// How cuts look: one flying slash, a storm of them, and the marks they leave on the world.

// Across a slash (0 = middle, 1 = edge): white-hot, then black, then a thin red glow.
const LINE = `
vec4 slashColor(float d, float fade) {
  float core = smoothstep(0.42, 0.2, d), ink = smoothstep(0.72, 0.5, d), glow = pow(max(0.0, 1.0 - d), 1.5);
  vec3 c = mix(vec3(0.9, 0.02, 0.03), vec3(0.02, 0.0, 0.0), ink);
  c = mix(c, vec3(1.0, 0.93, 0.9), core * smoothstep(0.0, 0.5, fade));
  return vec4(c, max(max(core, ink * 0.9), glow * 0.75) * fade);
}`;

// ---------- One slash, flying ----------
// A crescent: points along an arc (position.x, -1 to 1). Part of it is a ribbon that always turns
// its flat side to you, so it's never too thin to see; the rest is the torn air behind it.
let WAVE_GEO = null;
function waveGeo() {
  if (WAVE_GEO) return WAVE_GEO;
  const N = 28, pos = [], index = [];
  for (const kind of [1, 0]) for (let i = 0; i <= N; i++) {
    const o = pos.length / 3, a = (i / N) * 2 - 1;
    pos.push(a, -1, kind, a, 1, kind);
    if (i < N) index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const g = WAVE_GEO = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
const WAVE_VS = `
uniform vec3 at, along, ahead; uniform float size;
varying vec3 vQ;
void main() {
  vQ = position;
  float a = position.x * 1.15, thin = pow(max(0.0, 1.0 - position.x * position.x), 0.8);
  vec3 p = at + (along * sin(a) / sin(1.15) + ahead * (cos(a) - 1.0) * 0.9) * size;
  if (position.z < 0.5) {
    vec3 t = normalize(along * cos(a) - ahead * sin(a) * 0.9);
    p += normalize(cross(t, cameraPosition - p)) * position.y * (0.015 + 0.1 * thin) * size;
  } else p -= ahead * (position.y * 0.5 + 0.5) * thin * 1.5 * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const WAVE_FS = `
uniform float fade, time; uniform sampler2D map;
varying vec3 vQ;
${LINE}
void main() {
  if (vQ.z < 0.5) gl_FragColor = slashColor(abs(vQ.y), fade);
  else {
    float back = vQ.y * 0.5 + 0.5, n = texture2D(map, vec2(vQ.x * 1.5, back * 0.12 - time * 0.9)).r;
    gl_FragColor = vec4(mix(vec3(0.5, 0.0, 0.01), vec3(0.03, 0.0, 0.0), n), fade * (1.0 - back) * smoothstep(0.35, 0.75, n) * 0.6 * (1.0 - vQ.x * vQ.x));
  }
  #include <colorspace_fragment>
}`;
const overlay = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o });

export class SlashWave {
  // along: the direction of the edge; ahead: where it flies
  constructor(scene, along, ahead) {
    const fx = sharedFx();
    this.scene = scene;
    this.u = { at: { value: new THREE.Vector3() }, along: { value: along }, ahead: { value: ahead }, size: { value: 0 }, fade: { value: 0 }, time: fx.time, map: { value: fx.noise } };
    this.mesh = new THREE.Mesh(waveGeo(), overlay({ uniforms: this.u, vertexShader: WAVE_VS, fragmentShader: WAVE_FS }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  show(at, size, fade) { this.u.at.value.copy(at); this.u.size.value = size; this.u.fade.value = fade; }
  dispose() { this.scene.remove(this.mesh); this.mesh.material.dispose(); }
}

// ---------- The crown over someone who was just cut (js/king.js) ----------
let CROWN_GEO = null;
function crownGeo() {
  if (CROWN_GEO) return CROWN_GEO;
  const list = [new THREE.CylinderGeometry(0.1, 0.09, 0.03, 9, 1, true), ...Array.from({ length: 9 }, (_, i) => new THREE.ConeGeometry(0.02, i % 2 ? 0.07 : 0.13, 4).scale(1, 1, 0.4).translate(0, i % 2 ? 0.045 : 0.075, 0.1).rotateY(i / 9 * 6.2832))];
  const pos = list.flatMap((g) => [...g.toNonIndexed().attributes.position.array]);
  CROWN_GEO = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); CROWN_GEO.userData.shared = true;
  return CROWN_GEO;
}
export class CrownMark {
  constructor(scene) {
    this.scene = scene;
    this.mesh = new THREE.Mesh(crownGeo(), new THREE.MeshBasicMaterial({ color: 0xff3a1c, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  // left: seconds until it's gone; broke: 0, or 0-1 while it bursts
  show(at, left, broke) {
    const m = this.mesh, t = clock() / 1000; m.position.copy(at); m.rotation.y = t * 1.8;
    m.scale.setScalar(broke ? 1 + broke * 2.4 : 1 + 0.06 * Math.sin(t * 9));
    m.material.color.set(broke ? 0xffd8a0 : 0xff3a1c);
    m.material.opacity = broke ? 1 - broke : left < 1 && Math.sin(t * 26) < 0 ? 0.25 : 0.9; // (flickers in its last second)
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.material.dispose(); }
}

// ---------- Hundreds of slashes at once ----------
// Each quad jumps to a new random place in the box (or dome) several times a second. The graphics
// chip picks the places, so any number of them costs one draw call and no work here.
const STORM_VS = `
attribute vec4 seed;
uniform float time, rate, len, alpha, dome; uniform vec3 at, half3; uniform vec2 face;
varying vec2 vQ; varying float vT, vA;
vec3 hash(float n) { return fract(sin(vec3(n, n + 17.3, n + 41.7)) * vec3(43758.55, 22578.15, 19642.35)); }
void main() {
  float k = time * rate * (0.7 + 0.6 * seed.x) + seed.y * 9.0, n = floor(k);
  vT = fract(k); vQ = position.xy * 2.0;
  vec3 r = hash(seed.z * 91.7 + n * 1.37), d = normalize(hash(seed.w * 57.1 + n * 2.11) * 2.0 - 1.0 + vec3(0.001));
  vec3 p = r * 2.0 - 1.0;
  if (dome > 0.5) { float a = r.x * 6.2832, q = sqrt(r.y); p = vec3(cos(a) * q, r.z * r.z * sqrt(max(0.0, 1.0 - q * q)), sin(a) * q); }
  p *= half3;
  p = at + vec3(p.x * face.x + p.z * face.y, p.y, p.z * face.x - p.x * face.y);
  float l = len * (0.45 + 0.9 * seed.w);
  vec3 toEye = cameraPosition - p;
  vA = alpha * smoothstep(0.25, 0.8, length(toEye)); // never right in your eyes
  p += d * position.x * l + normalize(cross(d, toEye)) * position.y * l * 0.055;
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const STORM_FS = `
varying vec2 vQ; varying float vT, vA;
${LINE}
void main() {
  float w = max(0.02, 1.0 - vQ.x * vQ.x) * (1.0 - vT * 0.7), front = vT * 9.0 - 1.0; // drawn in a blink, then thinner
  if (vQ.x > front) discard;
  gl_FragColor = slashColor(min(1.0, abs(vQ.y) / w), vA * smoothstep(1.0, 0.35, vT));
  if (gl_FragColor.a < 0.02) discard;
  #include <colorspace_fragment>
}`;

export class SlashStorm {
  constructor(scene, count, { rate = 4, len = 1.4, dome = false } = {}) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
    g.instanceCount = count;
    this.scene = scene;
    this.u = { time: sharedFx().time, rate: { value: rate }, len: { value: len }, alpha: { value: 0 }, dome: { value: dome ? 1 : 0 }, at: { value: new THREE.Vector3() }, half3: { value: new THREE.Vector3(1, 1, 1) }, face: { value: new THREE.Vector2(1, 0) } };
    this.mesh = new THREE.Mesh(g, overlay({ uniforms: this.u, vertexShader: STORM_VS, fragmentShader: STORM_FS }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  // yaw: which way the box is turned
  show(at, half, alpha, yaw = 0) {
    this.u.at.value.copy(at); this.u.half3.value.copy(half); this.u.alpha.value = alpha;
    this.u.face.value.set(Math.cos(yaw), Math.sin(yaw));
    this.mesh.visible = alpha > 0;
  }

  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------- Cuts in the ground and in walls ----------
const MARK_STAY = 14;
const MARK_VS = `
attribute vec4 a, b, c; attribute vec3 lo, hi; // place + birth, direction + length, normal + width, the box it's in
uniform float now;
varying vec2 vQ; varying float vAge, vL; varying vec3 vW, vLo, vHi;
void main() {
  vAge = now - a.w; vL = b.w; vQ = position.xy * 2.0; vLo = lo; vHi = hi;
  if (vAge < 0.0 || vAge > ${MARK_STAY.toFixed(1)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vW = a.xyz + b.xyz * position.x * b.w + cross(c.xyz, b.xyz) * position.y * c.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const MARK_FS = `
uniform sampler2D map;
varying vec2 vQ; varying float vAge, vL; varying vec3 vW, vLo, vHi;
void main() {
  if (any(lessThan(vW, vLo)) || any(greaterThan(vW, vHi))) discard;
  float n = texture2D(map, vec2(vQ.x * vL * 0.7, vW.x + vW.z) * 0.5).r - 0.5;
  float w = pow(max(0.0, 1.0 - vQ.x * vQ.x), 0.6), d = abs(vQ.y + n * 0.35) / max(0.05, w * (0.42 + n * 0.5));
  float hot = exp(-vAge * 1.6), gone = smoothstep(${MARK_STAY.toFixed(1)}, ${(MARK_STAY - 4).toFixed(1)}, vAge);
  float cut = smoothstep(1.0, 0.8, d), glow = smoothstep(2.6, 0.7, d) * hot;
  vec3 c = mix(vec3(1.0, 0.12, 0.05), vec3(0.012, 0.008, 0.006), cut * (1.0 - 0.75 * hot * smoothstep(0.5, 1.0, d)));
  float o = max(cut * 0.95, glow) * gone;
  if (o < 0.02) discard;
  gl_FragColor = vec4(c, o);
  #include <colorspace_fragment>
}`;

export class CutMarks {
  constructor(scene, world) {
    this.world = world; this.start = clock();
    this.now = { value: 0 };
    this.quads = new Quads(scene, 220, { a: 4, b: 4, c: 4, lo: 3, hi: 3 }, overlay({ uniforms: { now: this.now, map: { value: sharedFx().noise } }, vertexShader: MARK_VS, fragmentShader: MARK_FS }));
    this.quads.mesh.renderOrder = -1;
    this._n = new THREE.Vector3(); this._d = new THREE.Vector3(); this._p = new THREE.Vector3();
  }

  // Cut whatever is within `reach` of this place. false if there's nothing.
  add(at, dir, length, width = 0.07, reach = 0.12) {
    const n = this._n, gap = this.world.signedDistance(at, n), box = this.world.nearest;
    if (gap > reach) return false;
    const d = this._d.copy(dir).addScaledVector(n, -dir.dot(n));
    if (d.lengthSq() < 0.02) return false;
    d.normalize();
    const p = this._p.copy(at).addScaledVector(n, -gap + 0.014 + (this.quads.next % 20) * 0.0004), e = 0.03;
    this.quads.add({ a: [p.x, p.y, p.z, this.now.value], b: [d.x, d.y, d.z, length], c: [n.x, n.y, n.z, width * 2], lo: [box.min.x - e, box.min.y - e, box.min.z - e], hi: [box.max.x + e, box.max.y + e, box.max.z + e] }, this.now.value + MARK_STAY);
    return true;
  }

  update(warm) {
    this.now.value = (clock() - this.start) / 1000;
    this.quads.flush();
    this.quads.mesh.visible = warm || this.now.value < this.quads.lastUntil;
  }
}
