import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0252.a811';
import { CONFIG } from './config.js?v=261226.0252.a811';
import { mix, step } from './flesh.js?v=261226.0252.a811';

// Blood: drops, threads and mist in the air (one draw call), and everything it leaves on surfaces
// (one more). The graphics chip works out the flights; the processor only works out, once per
// drop, where and when it lands.

const STAY = CONFIG.gore.stay, DROPS = 1700, SPLATS = 760; // most at once (the oldest are reused)
const G = -9.8;
export const SPLASH = [0, 1, 2], STREAK = 3, POOL = 4, PRINT = 5, SPECKS = 6, RUN = 7; // the shapes in the picture

// Soft blobs that melt together. The shader cuts them off at a third of full strength, and takes
// the slope as the shape of the liquid, so edges are round and shiny.
function splatTexture() {
  const S = 320, c = document.createElement('canvas');
  c.width = S * 4; c.height = S * 2;
  const g = c.getContext('2d'), R = Math.random, TAU = 6.2832;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  const blob = (x, y, r, a = 1) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(0.45, `rgba(255,255,255,${a * 0.55})`); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const line = (x0, y0, x1, y1, r0, r1, a = 0.8) => { const n = Math.max(2, Math.hypot(x1 - x0, y1 - y0) / 2.5); for (let i = 0; i <= n; i++) blob(mix(x0, x1, i / n), mix(y0, y1, i / n), mix(r0, r1, i / n), a); };
  const cell = (n, draw) => { g.save(); g.beginPath(); g.rect((n % 4) * S + 3, (n >> 2) * S + 3, S - 6, S - 6); g.clip(); g.translate((n % 4 + 0.5) * S, ((n >> 2) + 0.5) * S); draw(S / 2); g.restore(); };
  for (const n of SPLASH) cell(n, (h) => {
    // An uneven middle that bulges out into a few thick fingers with a heavy bead at the end, and hundreds of
    // round specks, thicker on the side it went to.
    const mid = h * (0.26 + n * 0.05), lean = R() * TAU, side = (a) => 0.72 + 0.28 * Math.cos(a - lean);
    for (let i = 0; i < 34; i++) { const a = R() * TAU, d = mid * Math.sqrt(R()) * side(a); blob(Math.cos(a) * d, Math.sin(a) * d, mid * (0.28 + R() * 0.42), 0.5); }
    for (let i = 0; i < 9 + n * 4; i++) {
      const a = R() * TAU, far = mid * (0.95 + R() * 0.3) + R() ** 1.6 * h * 0.5 * side(a), w = 3 + R() ** 2 * 9, bend = (R() - 0.5) * 0.3;
      line(Math.cos(a) * mid * 0.6, Math.sin(a) * mid * 0.6, Math.cos(a + bend) * far, Math.sin(a + bend) * far, w * 2.4, w * 0.8, 0.6);
      blob(Math.cos(a + bend) * far, Math.sin(a + bend) * far, w * 1.7, 1);
      if (R() < 0.7) { const d = far + w + 4 + R() * 14; blob(Math.cos(a + bend) * d, Math.sin(a + bend) * d, w * (0.7 + R() * 0.8), 1); }
    }
    for (let i = 0; i < 260; i++) { const a = R() * TAU, k = R() ** 0.8, d = mid * 0.95 + k * (h * 0.94 - mid) * side(a); blob(Math.cos(a) * d, Math.sin(a) * d, 1.5 + R() ** 4 * 11 * (1.15 - k), 1); }
  });
  cell(STREAK, (h) => { // came in at a slant: round behind, stretched out ahead (upwards)
    for (let i = 0; i < 16; i++) blob((R() - 0.5) * h * 0.24, h * (0.5 + R() * 0.2), h * (0.1 + R() * 0.1), 0.6);
    for (let i = 0; i < 17; i++) { const x = (R() - 0.5) * h * 0.4, y = h * 0.45, top = -h * (R() ** 1.4 * 1.1 - 0.15), x1 = x * (1 + (y - top) / h * 0.9); line(x * 0.7, y, x1, top, 8 + R() * 7, 1.6, 0.6); if (R() < 0.7) blob(x1 * 1.04, top - 8, 2.5 + R() * 3.5, 1); }
    for (let i = 0; i < 150; i++) { const y = h * (0.7 - R() * 1.6), x = (R() - 0.5) * h * (0.3 + (h - y) / h * 0.6); blob(x, y, 1.3 + R() ** 4 * 5, 1); }
  });
  cell(POOL, (h) => {
    for (let i = 0; i < 60; i++) { const a = R() * TAU, d = R() ** 0.7 * h * 0.5; blob(Math.cos(a) * d * 1.05, Math.sin(a) * d * 0.9, h * (0.16 + R() * 0.2), 0.42); }
    for (let i = 0; i < 40; i++) { const a = R() * TAU, d = h * (0.68 + R() * 0.26); blob(Math.cos(a) * d, Math.sin(a) * d, 1.5 + R() ** 3 * 8, 1); }
  });
  cell(PRINT, (h) => { // palm, two fingers and a thumb, pointing up; patchy, as real ones are
    const k = h / 128;
    for (let i = 0; i < 60; i++) blob((R() - 0.5) * 80 * k, (38 + (R() - 0.5) * 68) * k, (5 + R() * 11) * k, 0.6);
    for (const [x0, y0, x1, y1, r] of [[-20, 0, -24, -88, 19], [24, 0, 27, -84, 14], [48, 40, 88, -4, 14]]) for (let t = 0; t <= 1; t += 0.05) if (R() > 0.22) blob((mix(x0, x1, t) + (R() - 0.5) * r * 0.7) * k, mix(y0, y1, t) * k, r * (0.45 + R() * 0.45) * k, 0.7);
    for (let i = 0; i < 30; i++) blob((R() - 0.5) * 200 * k, (R() - 0.5) * 200 * k, 1 + R() * 3, 0.9);
  });
  cell(SPECKS, (h) => { for (let i = 0; i < 420; i++) { const a = R() * TAU, d = R() ** 0.8 * h * 0.96; blob(Math.cos(a) * d, Math.sin(a) * d, 1.2 + R() ** 6 * 9, 1); } });
  cell(RUN, (h) => { // running down a wall: from the top, each ending in a heavy drop
    for (let i = 0; i < 7; i++) { const x = (R() - 0.5) * h * 1.1, end = h * (R() * 1.5 - 0.7); let px = x; for (let y = -h * 0.95; y < end; y += 5) { const nx = px + (R() - 0.5) * 1.6; line(px, y, nx, y + 5, 5.5, 5.5, 0.6); px = nx; } blob(px, end + 2, 11, 1); }
    for (let i = 0; i < 14; i++) blob((R() - 0.5) * h * 1.2, -h * (0.75 + R() * 0.15), 12 + R() * 12, 0.7);
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

// Light on blood: dark where it's deep, bright red where it's thin; mirrors the sun and the sky.
const LIGHT = `
const vec3 SUN = vec3(0.444, 0.832, 0.333);
vec3 blood(vec3 n, vec3 v, float deep, float wet) {
  vec3 c = mix(vec3(0.25, 0.004, 0.004), vec3(0.06, 0.0, 0.001), deep);
  c = mix(vec3(0.042, 0.011, 0.006), c, 0.18 + 0.82 * wet);
  float nv = max(dot(n, v), 0.0), nl = max(dot(n, SUN), 0.0);
  c *= 0.5 + 0.85 * nl;
  vec3 r = reflect(-v, n);
  float f = 0.028 + 0.7 * pow(1.0 - nv, 5.0), sun = max(dot(r, SUN), 0.0);
  vec3 sky = mix(vec3(0.62, 0.74, 0.86), vec3(0.2, 0.42, 0.75), clamp(r.y * 1.4, 0.0, 1.0));
  sky = mix(vec3(0.05, 0.09, 0.03), sky, smoothstep(-0.12, 0.08, r.y));
  float gloss = wet * wet;
  return c + sky * f * (0.08 + 0.27 * wet) + vec3(1.0, 0.96, 0.9) * (pow(sun, 420.0) * 5.0 + pow(sun, 50.0) * 0.16) * gloss;
}`;

// kind (e.y): 0 drop, 1 mist, 2 a thread of blood that stretches and breaks up
const DROP_VS = `
attribute vec4 a, b; attribute vec3 e; // start, size; speed, birth; seconds until it lands, kind, random
uniform float now;
varying vec2 vQ; varying float vKind, vA, vAge, vSeed; varying vec3 vR, vU, vF;
void main() {
  float t = now - b.w;
  vQ = position.xy; vKind = e.y; vSeed = e.z;
  if (t < 0.0 || t > e.x) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool mist = e.y > 0.5 && e.y < 1.5;
  float g = mist ? -1.0 : ${G.toFixed(1)}, k = mist ? (1.0 - exp(-3.5 * t)) / 3.5 : t;
  vec3 p = a.xyz + b.xyz * k + vec3(0.0, 0.5 * g * t * t, 0.0);
  vec3 vel = b.xyz + vec3(0.0, g * t, 0.0), toEye = cameraPosition - p;
  float d = length(toEye); vF = toEye / d; vAge = t;
  vec3 up = vel - vF * dot(vel, vF);
  float l = length(up);
  up = mist || l < 0.01 ? vec3(0.0, 1.0, 0.0) : up / l;
  vR = normalize(cross(up, vF)); vU = cross(vF, vR);
  float size = a.w, tall = 1.0, wide = 1.0;
  if (mist) size *= 0.3 + 1.9 * sqrt(t / e.x);
  else if (e.y > 1.5) { tall = 5.0 + min(l * 1.6, 9.0) * (0.4 + t); wide = 1.0 / (1.0 + t * 1.5); }
  else { tall = 1.0 + min(l * 0.3, 2.6); wide = 1.0 + 0.16 * sin(t * 48.0 + e.z * 40.0) / tall; } // wobbling
  vA = (mist ? 0.3 * (1.0 - t / e.x) : 1.0) * smoothstep(0.14, 0.5, d); // never right in your eyes
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (vR * position.x * wide + vU * position.y * tall) * size, 1.0);
}`;
const DROP_FS = `
uniform sampler2D map;
varying vec2 vQ; varying float vKind, vA, vAge, vSeed; varying vec3 vR, vU, vF;
${LIGHT}
void main() {
  vec2 q = vQ * 2.0;
  if (vKind > 0.5 && vKind < 1.5) {
    float n = texture2D(map, vec2(0.51, 0.03) + (vQ + 0.5) * vec2(0.22, 0.44)).r; // torn up by the picture's specks
    float r = length(q);
    gl_FragColor = vec4(0.2, 0.003, 0.004, vA * smoothstep(1.0, 0.0, r) * (0.7 + 0.3 * n));
  } else {
    if (vKind > 1.5) { // beads on a string, thinner as it stretches
      float w = 0.34 + 0.3 * sin(q.y * 7.0 + vSeed * 30.0) * sin(q.y * 3.1 + vSeed * 11.0) + 0.16 * sin(q.y * 17.0 + vSeed * 50.0);
      w = (w - vAge * 0.35 * abs(sin(q.y * 9.0 + vSeed * 20.0))) * sqrt(max(0.0, 1.0 - q.y * q.y));
      q.x = (q.x + 0.22 * sin(q.y * 4.0 + vSeed * 17.0)) / max(w, 0.001);
      if (w < 0.03) discard;
      q.y = 0.0;
    } else q.x *= 1.0 + 0.55 * max(q.y, 0.0) * step(0.0, q.y) * -1.0 + 0.55 * max(-q.y, 0.0); // a tail behind
    float r = length(q);
    if (r > 1.0) discard;
    vec3 n = normalize(vR * q.x + vU * q.y + vF * sqrt(1.0 - r * r));
    vec3 c = blood(n, vF, 0.35 * (1.0 - r * r), 1.0);
    c += vec3(0.3, 0.01, 0.01) * pow(max(dot(-vF, SUN) * 0.5 + 0.5, 0.0), 3.0) * r; // light shining through the edge
    gl_FragColor = vec4(c, vA * smoothstep(1.0, 0.86, r));
  }
  #include <colorspace_fragment>
}`;
const SPLAT_VS = `
attribute vec4 a, b;       // place and birth; direction and length
attribute vec4 c;          // normal and width
attribute vec4 lo, hi;     // the box it's on, so it never hangs over an edge; shape, growing time
uniform float now;
varying vec2 vUv; varying float vAge, vKind, vSeed; varying vec3 vW, vT, vB, vN, vLo, vHi;
void main() {
  vAge = now - a.w; vKind = lo.w; vSeed = fract(a.x * 7.3 + a.z * 3.7);
  if (vAge < 0.0 || vAge > ${STAY.toFixed(1)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float grow = hi.w > 0.0 ? 1.0 - exp(-3.0 * vAge / hi.w) : 1.0;
  vN = c.xyz; vT = b.xyz; vB = cross(vN, vT);
  vec2 q = position.xy * vec2(1.0, 1.0);
  if (vKind > 6.5) q.y = (position.y + 0.5) * mix(0.08, 1.0, grow); // runs down from where it started
  else q *= mix(vKind > 3.5 && vKind < 4.5 ? 0.12 : 0.4, 1.0, grow);
  vW = a.xyz + vB * q.x * c.w + vT * q.y * b.w;
  vec2 uv = position.xy + 0.5;
  if (vKind > 6.5) uv.y = 1.0 - uv.y;
  vUv = (vec2(mod(lo.w, 4.0), lo.w < 4.0 ? 1.0 : 0.0) + uv) * vec2(0.25, 0.5);
  vLo = lo.xyz; vHi = hi.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const SPLAT_FS = `
uniform sampler2D map;
varying vec2 vUv; varying float vAge, vKind, vSeed; varying vec3 vW, vT, vB, vN, vLo, vHi;
${LIGHT}
void main() {
  if (any(lessThan(vW, vLo)) || any(greaterThan(vW, vHi))) discard;
  float h = texture2D(map, vUv).r;
  float cut = 0.24 + 0.8 * smoothstep(${(STAY * 0.8).toFixed(1)}, ${STAY.toFixed(1)}, vAge); // dries away from the edges
  float o = smoothstep(cut, cut + 0.06, h);
  if (o < 0.02) discard;
  vec2 px = vec2(1.4 / 1280.0, 1.4 / 640.0);
  vec2 s = vec2(texture2D(map, vUv + vec2(px.x, 0.0)).r - texture2D(map, vUv - vec2(px.x, 0.0)).r, texture2D(map, vUv + vec2(0.0, px.y)).r - texture2D(map, vUv - vec2(0.0, px.y)).r);
  if (vKind > 6.5) s.y = -s.y;
  bool pool = vKind > 3.5 && vKind < 4.5;
  float dry = pool ? ${(STAY * 0.8).toFixed(1)} : ${(STAY * 0.33).toFixed(1)}, edge = smoothstep(cut + 0.34, cut, h);
  float wet = exp(-vAge * (1.0 + edge) / dry); // thin edges dry first
  vec3 n = normalize(vN - (vB * s.x + vT * s.y) * (0.5 + 4.5 * edge) * (0.35 + 0.65 * wet));
  float deep = smoothstep(cut, pool ? 0.45 : 0.6, h);
  vec3 c = blood(n, normalize(cameraPosition - vW), deep, wet);
  c *= 1.0 - 0.35 * edge * (1.0 - wet); // the dark ring a dried stain has
  gl_FragColor = vec4(c, o * mix(0.86, 0.98, deep));
  #include <colorspace_fragment>
}`;

// Instanced quads whose numbers live in ring buffers.
export class Quads {
  constructor(scene, count, layout, material) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = count;
    this.count = count; this.next = 0; this.attrs = {}; this.lastUntil = 0; this.fresh = 0;
    for (const [name, size] of Object.entries(layout)) {
      const at = this.attrs[name] = new THREE.InstancedBufferAttribute(new Float32Array(count * size).fill(-1e6), size);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
    }
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  add(values, until) {
    for (const name in values) { const at = this.attrs[name]; at.array.set(values[name], this.next * at.itemSize); }
    this.next = (this.next + 1) % this.count; this.fresh++;
    this.lastUntil = Math.max(this.lastUntil, until);
  }

  // Take away those that are at a place `gone(x, y, z)` says no longer exists. (`a` is place + birth.)
  forget(gone) {
    const a = this.attrs.a.array;
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] > -1e5 && gone(a[i], a[i + 1], a[i + 2])) a[i + 3] = -1e6;
    this.fresh = this.count;
  }

  // Send only what's new to the graphics chip.
  flush() {
    if (!this.fresh) return;
    const n = Math.min(this.fresh, this.count), first = (this.next - n + this.count) % this.count;
    for (const at of Object.values(this.attrs)) {
      at.clearUpdateRanges();
      at.addUpdateRange(first * at.itemSize, Math.min(n, this.count - first) * at.itemSize);
      if (first + n > this.count) at.addUpdateRange(0, (first + n - this.count) * at.itemSize);
      at.needsUpdate = true;
    }
    this.fresh = 0;
  }
}

const R = Math.random;
export class Blood {
  constructor(scene, world) {
    this.world = world;
    this.start = clock(); this.now = 0;
    const now = this._uNow = { value: 0 }, map = { value: splatTexture() };
    const mat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: { now, map }, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.drops = new Quads(scene, DROPS, { a: 4, b: 4, e: 3 }, mat(DROP_VS, DROP_FS));
    this.splats = new Quads(scene, SPLATS, { a: 4, b: 4, c: 4, lo: 4, hi: 4 }, mat(SPLAT_VS, SPLAT_FS));
    this.splats.mesh.renderOrder = -1;
    this.landing = []; // splats waiting for their drop to land
    this.wetSpots = []; // where hands can pick up blood: { x, y, z, r, until }
    this._p = new THREE.Vector3(); this._v = new THREE.Vector3(); this._n = new THREE.Vector3(); this._d = new THREE.Vector3(); this._down = new THREE.Vector3(0, -1, 0);
  }

  update(warm) {
    this.now = this._uNow.value = (clock() - this.start) / 1000;
    for (let i = this.landing.length - 1; i >= 0; i--) if (this.landing[i].at <= this.now) {
      const s = this.landing[i];
      this.landing.splice(i, 1);
      this.splat(s);
      if (s.crown) this._crown(s);
      // Too much for a wall to hold: it runs down.
      if (Math.abs(s.n.y) < 0.4 && s.w > 0.16 && R() < 0.75) this.splat({ ...s, dir: this._down, w: s.w * (0.5 + R() * 0.4), l: 0.25 + s.w * (1 + R() * 2), cell: RUN, grow: 5 + R() * 5 });
    }
    this.drops.flush(); this.splats.flush();
    this.drops.mesh.visible = warm || this.now < this.drops.lastUntil;
    this.splats.mesh.visible = warm || this.now < this.splats.lastUntil;
  }

  // Follow a drop until it meets something: how long, and which box. Moves p there.
  land(p, v, n) {
    const dt = 0.04;
    let vy = v.y;
    for (let t = dt; t < 2.6; t += dt) {
      vy += G * dt; p.x += v.x * dt; p.y += vy * dt; p.z += v.z * dt;
      const d = this.world.signedDistance(p, n);
      if (d < 0.02) { p.addScaledVector(n, -d); v.y = vy; return { t, box: this.world.nearest }; }
    }
    return null;
  }

  // size: of the drop in metres. mark: how big a splat it leaves (0 = none). Uses up p and v.
  drop(p, v, size, mark, kind = 0) {
    const a = [p.x, p.y, p.z, size], b = [v.x, v.y, v.z, this.now], n = this._n;
    const hit = this.land(p, v, n), life = hit ? hit.t : 2.6;
    this.drops.add({ a, b, e: [life, kind, R()] }, this.now + life);
    if (!hit || !mark) return;
    const down = Math.abs(v.dot(n)), dir = v.clone().addScaledVector(n, -v.dot(n)), slant = dir.length() / Math.max(1, down);
    if (slant < 0.05) dir.set(R() - 0.5, R() - 0.5, R() - 0.5);
    const streak = slant > 1.05;
    this.landing.push({ at: this.now + life, pos: p.clone(), n: n.clone(), dir, box: hit.box, w: mark * (streak ? 0.75 : 1), l: mark * (1 + Math.min(1.1, slant * 0.7)), cell: streak ? STREAK : SPLASH[Math.floor(R() * 3)], grow: 0.1, crown: mark > 0.2 && down > 3 });
  }

  // Tiny drops thrown up where a big one lands.
  _crown(s) {
    for (let i = 0; i < 5; i++) {
      const a = R() * 6.283, p = this._p.copy(s.pos).addScaledVector(s.n, 0.03), v = this._v.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.4 + R() * 0.9).addScaledVector(s.n, 0.8 + R() * 1.4);
      this.drop(p, v, 0.004 + R() * 0.006, 0);
    }
  }

  mist(at, vel, size, life) {
    this.drops.add({ a: [at.x, at.y, at.z, size], b: [vel.x, vel.y, vel.z, this.now], e: [life, 1, R()] }, this.now + life);
  }

  splat({ pos, n, dir, box, w, l, cell, grow = 0 }) {
    const d = this._d.copy(dir).addScaledVector(n, -dir.dot(n));
    if (d.lengthSq() < 1e-6) d.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z));
    d.normalize();
    const lift = 0.003 + (this.splats.next % 24) * 0.00035, e = 0.02; // (each a hair higher than the last)
    this.splats.add({
      a: [pos.x + n.x * lift, pos.y + n.y * lift, pos.z + n.z * lift, this.now], b: [d.x, d.y, d.z, l], c: [n.x, n.y, n.z, w],
      lo: [box.min.x - e, box.min.y - e, box.min.z - e, cell], hi: [box.max.x + e, box.max.y + e, box.max.z + e, grow],
    }, this.now + STAY);
    if (cell !== PRINT && cell !== SPECKS && Math.abs(w) > 0.15) {
      this.wetSpots.push({ x: pos.x, y: pos.y, z: pos.z, r: Math.abs(w) * 0.3, until: this.now + STAY * 0.4 });
      if (this.wetSpots.length > 80) this.wetSpots.shift();
    }
  }

  // Is there fresh blood here to put your hand in?
  // Take away everything since this moment (js/rewind.js)
  unspill(since) {
    for (const [q, name] of [[this.splats, 'a'], [this.drops, 'b']]) {
      const x = q.attrs[name].array; let any = false;
      for (let i = 3; i < x.length; i += 4) if (x[i] > since) { x[i] = -1e6; any = true; }
      if (any) q.fresh = q.count;
    }
    this.landing = this.landing.filter((l) => l.at <= since); this.wetSpots = this.wetSpots.filter((s) => s.until - STAY * 0.4 <= since);
  }

  isWet(p) { return this.wetSpots.some((s) => s.until > this.now && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < s.r + 0.05); }

  // A pool that spreads out on whatever is below.
  pool(at, size, seconds) {
    const p = this._p.copy(at), n = this._n, hit = this.land(p, this._v.set(0, -0.5, 0), n);
    if (hit) this.splat({ pos: p, n, dir: this._v.set(R() - 0.5, 0, R() - 0.5), box: hit.box, w: size, l: size * (0.8 + R() * 0.3), cell: POOL, grow: seconds });
  }

  // Heavy gouts thrown the way of the blow: they land far behind, or on the wall there and run down it.
  gouts(at, dir, n, speed, mark) {
    const p = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const k = speed * (0.35 + 0.65 * (i + R()) / n);
      p.copy(at); p.y += (R() - 0.3) * 0.2;
      v.set(dir.x * k + (R() - 0.5) * k * 0.35, 0.8 + R() * 2.6, dir.z * k + (R() - 0.5) * k * 0.35);
      this.drop(p, v, 0.016 + R() * 0.014, mark * (0.5 + R() * 0.7), 2);
    }
  }

  // A burst from one point. way: which way most of it goes (its length is how fast).
  spray(at, way, { n = 40, speed = 4, up = 3, size = 0.02, mark = 0.35, threads = 0, mist = 0 } = {}) {
    const p = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n + threads; i++) {
      const a = R() * 6.283, out = 0.4 + R() ** 1.8 * speed, thread = i >= n, s = size * (0.22 + R() ** 2.5 * 1.3);
      p.set(at.x + (R() - 0.5) * 0.16, at.y + (R() - 0.4) * 0.2, at.z + (R() - 0.5) * 0.16);
      v.set(Math.cos(a) * out, 0.3 + R() * up, Math.sin(a) * out).addScaledVector(way, R() ** 0.7);
      this.drop(p, v, thread ? 0.014 + R() * 0.014 : s, thread ? mark * 0.7 : i % 3 ? 0 : mark * (0.25 + (s / size) * 0.75), thread ? 2 : 0);
    }
    for (let i = 0; i < mist; i++) this.mist(p.copy(at).addScaledVector(way, 0.01), v.set((R() - 0.5) * speed, R() * up * 0.6, (R() - 0.5) * speed).addScaledVector(way, 0.7 * R()), 0.3 + R() * 0.4, 0.45 + R() * 0.6);
    // A dusting of specks on the ground all around
    if (mist) { p.copy(at).addScaledVector(way, 0.12); const n2 = this._n, hit = this.land(p, v.set(0, -0.5, 0), n2); if (hit) this.splat({ pos: p, n: n2, dir: way, box: hit.box, w: 1.6, l: 2.2, cell: SPECKS }); }
  }
}
