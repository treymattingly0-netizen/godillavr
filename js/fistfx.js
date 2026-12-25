import * as THREE from 'three';
import { clock } from './clock.js?v=261225.0004.2148';
import { sharedFx } from './orbfx.js?v=261225.0004.2148';
import { Quads } from './blood.js?v=261225.0004.2148';

// How One Hit Kill's punches look: flames, dust, sparks and torn air (all one draw call), the wind
// around a fully charged fist, and shock waves. What they do is in js/hero.js.

const R = Math.random;
export const FIRE = 0, DUST = 1, SMOKE = 1.25, SPARK = 2, AIR = 3; // (smoke is grey dust)

const PUFF_VS = `
attribute vec4 a, b; attribute vec4 c; // place + birth, speed + size, life + kind + random + drag
uniform float now;
varying vec2 vQ; varying float vU, vK, vR, vA;
void main() {
  float t = now - a.w, u = t / c.x;
  if (t < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vQ = position.xy * 2.0; vU = u; vK = c.y; vR = c.z;
  float go = c.w > 0.01 ? (1.0 - exp(-c.w * t)) / c.w : t;
  vec3 p = a.xyz + b.xyz * go;
  if (c.y < 0.5) p.y += t * t * 1.6;
  else if (c.y < 1.5) p.y = max(p.y + t * 0.18, b.w * 0.15);
  else if (c.y < 2.5) p.y = max(p.y - 4.9 * t * t, 0.02);
  float s = b.w * (c.y < 0.5 ? (0.55 + u) * (1.25 - u) : c.y < 1.5 ? 0.35 + 1.3 * sqrt(u) : 1.0);
  vec3 toEye = cameraPosition - p; float d = length(toEye); toEye /= d;
  vA = smoothstep(0.12, c.y > 0.5 && c.y < 1.5 ? 1.4 : 0.3, d); // never a cloud right in your eyes
  if (c.y > 1.5) { // drawn out along the way they fly
    vec3 v = b.xyz * exp(-c.w * t) - vec3(0.0, c.y < 2.5 ? 9.8 * t : 0.0, 0.0);
    float l = length(v); vec3 w = v / max(l, 1e-4);
    p += w * position.x * (c.y < 2.5 ? s * 2.0 + l * 0.03 : s * (0.5 + l * 0.12)) + normalize(cross(w, toEye) + vec3(1e-5)) * position.y * s * (c.y < 2.5 ? 1.0 : 0.09);
  } else {
    float r = c.z * 6.28 + (c.y < 0.5 ? 0.0 : u * (c.z - 0.5));
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), toEye) + vec3(1e-5)), y = cross(toEye, x);
    vec2 q = c.y < 0.5 ? position.xy * vec2(1.0, 1.35) : mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy;
    p += (x * q.x + y * q.y) * s;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const PUFF_FS = `
uniform sampler2D map; uniform float now;
varying vec2 vQ; varying float vU, vK, vR, vA;
void main() {
  float d = length(vQ); vec4 o; // o: color, already times how solid it is
  if (vK < 0.5) { // flame: licks eaten away from the top as it cools
    float n = texture2D(map, vQ * vec2(0.42, 0.26) + vec2(vR * 7.0, vR * 3.0 - now * 1.1)).r * 0.65 + texture2D(map, vQ * 0.85 + vec2(vR * 3.0, -now * 1.7)).r * 0.35;
    float f = (1.0 - d) * 1.1 + (n - 0.52) * 2.6 - vU * 0.7 - max(0.0, vQ.y) * 0.25, h = clamp(f * 1.5, 0.0, 1.0);
    vec3 c = mix(vec3(0.75, 0.03, 0.0), vec3(1.0, 0.36, 0.02), smoothstep(0.05, 0.45, h));
    c = mix(c, vec3(1.0, 0.86, 0.35), smoothstep(0.55, 1.1, h));
    float k = smoothstep(0.0, 0.4, f) * smoothstep(1.0, 0.85, d);
    o = vec4(c * k, k * 0.8);
  } else if (vK < 1.5) {
    float n = texture2D(map, vQ * 0.3 + vR * 5.0).r, m = texture2D(map, vQ * 0.3 + vR * 5.0 + vec2(0.05, 0.06)).r;
    float k = smoothstep(0.1, 0.75, (1.0 - d) + (n - 0.5) * 0.9) * smoothstep(1.0, 0.8, d) * smoothstep(1.0, 0.25, vU) * smoothstep(0.0, 0.06, vU) * 0.8;
    float grey = step(1.1, vK);
    o = vec4(mix(mix(vec3(0.17, 0.115, 0.07), vec3(0.2, 0.21, 0.24), grey), mix(vec3(0.5, 0.4, 0.28), vec3(0.78, 0.8, 0.84), grey), clamp(0.45 + (n - m) * 4.0 + vQ.y * 0.2, 0.0, 1.0)) * k, k);
  } else if (vK < 2.5) {
    float k = smoothstep(1.0, 0.2, abs(vQ.y)) * smoothstep(1.0, 0.3, abs(vQ.x)) * (1.0 - vU);
    o = vec4(mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.85, 0.5), k) * k * 1.5, k * 0.6);
  } else {
    float k = smoothstep(1.0, 0.0, abs(vQ.y)) * (1.0 - vQ.x * vQ.x) * (1.0 - vU) * smoothstep(0.0, 0.1, vU) * 0.75;
    o = vec4(vec3(0.95, 0.98, 1.0) * k, k);
  }
  o *= vA;
  if (o.a < 0.01) discard;
  gl_FragColor = vec4(o.rgb / o.a, 1.0);
  #include <colorspace_fragment>
  gl_FragColor *= vec4(vec3(o.a), o.a);
}`;
// Colors that already carry their own alpha: fire can glow and still cover the bright sky.
const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export class Puffs {
  constructor(scene) {
    this.start = clock(); this.now = { value: 0 };
    this.quads = new Quads(scene, 1500, { a: 4, b: 4, c: 4 }, new THREE.ShaderMaterial({ ...premul, uniforms: { now: this.now, map: { value: sharedFx().noise } }, vertexShader: PUFF_VS, fragmentShader: PUFF_FS }));
    this.quads.mesh.renderOrder = 3;
  }

  add(kind, x, y, z, vx, vy, vz, size, life, drag = 0) {
    this.quads.add({ a: [x, y, z, this.now.value], b: [vx, vy, vz, size], c: [life, kind, R(), drag] }, this.now.value + life);
  }

  // Many at once, in a cone. spread: 0 = straight ahead, 1 = every way.
  blast(kind, n, at, dir, { speed = 5, spread = 0.4, size = 0.3, life = 0.6, drag = 2, from = 0.1 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), rx = Math.cos(a) * q, ry = u, rz = Math.sin(a) * q;
      let x = dir.x * (1 - spread) + rx * spread, y = dir.y * (1 - spread) + ry * spread, z = dir.z * (1 - spread) + rz * spread;
      const k = speed * (0.35 + 0.65 * R()) / Math.max(0.2, Math.hypot(x, y, z));
      x *= k; y *= k; z *= k;
      this.add(kind, at.x + rx * from, Math.max(0.05, at.y + ry * from), at.z + rz * from, x, y, z, size * (0.6 + 0.8 * R()), life * (0.6 + 0.6 * R()), drag);
    }
  }

  update(warm) {
    this.now.value = (clock() - this.start) / 1000;
    this.quads.flush();
    this.quads.mesh.visible = warm || this.now.value < this.quads.lastUntil;
  }
}

// ---------- Wind around a fist ----------
// Ribbons that follow the path the fist took, wound around it. The faster it moves, the clearer.
const PATH = 20, RIBBONS = 9;
let WIND_GEO = null;
function windGeo() {
  if (WIND_GEO) return WIND_GEO;
  const pos = [], index = [];
  for (let k = 0; k < RIBBONS; k++) for (let i = 0; i < PATH; i++) {
    const o = pos.length / 3;
    pos.push(i, -1, k, i, 1, k);
    if (i < PATH - 1) index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  WIND_GEO = new THREE.BufferGeometry();
  WIND_GEO.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  WIND_GEO.setIndex(index);
  return WIND_GEO;
}
const WIND_VS = `
uniform vec3 path[${PATH}]; uniform float time, speed, level;
varying float vS, vA;
vec3 onPath(float i, float k) {
  int n = int(i);
  vec3 p = path[n], w = path[max(n - 1, 0)] - path[min(n + 1, ${PATH - 1})];
  float l = length(w), f = i / ${(PATH - 1).toFixed(1)};
  w = mix(vec3(0.0, 1.0, 0.0), w / max(l, 1e-4), smoothstep(0.002, 0.03, l)); w = normalize(w + vec3(1e-4));
  vec3 x = normalize(cross(w, vec3(0.31, 0.22, 0.92))), y = cross(w, x);
  float turn = k * 2.399 + time * (5.0 + mod(k, 3.0)) - i * 0.3, r = 0.085 + 0.035 * mod(k, 3.0) + 0.1 * f * speed;
  return p + (x * cos(turn) + y * sin(turn)) * r + w * (0.05 - 0.02 * mod(k, 4.0));
}
void main() {
  float i = position.x, f = i / ${(PATH - 1).toFixed(1)};
  vec3 p = onPath(i, position.z), t = onPath(min(i + 1.0, ${(PATH - 1).toFixed(1)}), position.z) - onPath(max(i - 1.0, 0.0), position.z);
  p += normalize(cross(t, cameraPosition - p) + vec3(1e-6)) * position.y * mix(0.0035, 0.011, speed) * (1.0 - f * 0.7);
  vS = position.y; vA = level * mix(0.3, 0.95, speed) * smoothstep(0.0, 0.12, f) * (1.0 - f);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const WIND_FS = `
varying float vS, vA;
void main() {
  float a = vA * smoothstep(1.0, 0.2, abs(vS));
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.94, 0.97, 1.0, a);
  #include <colorspace_fragment>
}`;
export class Wind {
  constructor(scene) {
    this.scene = scene; this.fresh = true;
    this.path = Array.from({ length: PATH }, () => new THREE.Vector3());
    this.u = { path: { value: this.path }, time: sharedFx().time, speed: { value: 0 }, level: { value: 0 } };
    this.mesh = new THREE.Mesh(windGeo(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: WIND_VS, fragmentShader: WIND_FS }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  // level: 0-1, speed: of the fist in m/s
  show(at, level, speed) {
    this.mesh.visible = level > 0;
    if (!level) { this.fresh = true; return; }
    if (this.fresh) { this.fresh = false; for (const p of this.path) p.copy(at); }
    this.path.unshift(this.path.pop().copy(at));
    this.u.level.value = level;
    this.u.speed.value += (Math.min(1, speed / 3) - this.u.speed.value) * 0.3;
  }

  dispose() { this.scene.remove(this.mesh); this.mesh.material.dispose(); }
}

// ---------- Shock waves ----------
const WAVE_VS = `
varying vec3 vN, vV; varying float vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; vL = uv.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WAVE_FS = `
uniform sampler2D map; uniform float u, cone; uniform vec3 color;
varying vec3 vN, vV; varying float vL;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV))), a;
  if (cone > 0.5) { // rings of squeezed air running down the cone
    float x = vL - u * 1.25;
    a = exp(-x * x * 90.0) + 0.55 * exp(-(x + 0.16) * (x + 0.16) * 160.0) + 0.3 * exp(-(x + 0.3) * (x + 0.3) * 200.0);
    a *= 0.35 + 0.5 * rim;
  } else a = pow(rim, 3.0) * 1.1;
  a *= (1.0 - u) * smoothstep(0.0, 0.05, u) * smoothstep(0.2, 1.0, length(vV)) * 0.8;
  if (a < 0.01) discard;
  gl_FragColor = vec4(color, a);
  #include <colorspace_fragment>
}`;
let WAVES = null;
export class Shock {
  // dir: for a cone, which way; null makes a ball. reach in metres.
  constructor(scene, at, dir, reach, seconds, color = 0xffffff) {
    WAVES ??= { ball: new THREE.SphereGeometry(1, 32, 20), cone: new THREE.CylinderGeometry(0.55, 0.05, 1, 36, 24, true).translate(0, 0.5, 0) };
    this.scene = scene; this.reach = reach; this.seconds = seconds; this.start = clock(); this.cone = !!dir;
    this.u = { u: { value: 0 }, cone: { value: dir ? 1 : 0 }, map: { value: sharedFx().noise }, color: { value: new THREE.Color(color) } };
    this.mesh = new THREE.Mesh(dir ? WAVES.cone : WAVES.ball, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: WAVE_VS, fragmentShader: WAVE_FS }));
    this.mesh.position.copy(at); this.mesh.renderOrder = 2; this.mesh.frustumCulled = false;
    if (dir) { this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); this.mesh.scale.setScalar(reach); }
    scene.add(this.mesh); this.update();
  }

  // false when it's over
  update() {
    const t = this.u.u.value = Math.min(1, (clock() - this.start) / 1000 / this.seconds);
    if (!this.cone) this.mesh.scale.setScalar(Math.max(0.01, this.reach * (1 - (1 - t) ** 3)));
    if (t < 1) return true;
    this.scene.remove(this.mesh); this.mesh.material.dispose();
    return false;
  }
}
