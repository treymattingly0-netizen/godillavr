import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.0756.7c20';
import { goreSound } from './sfx.js?v=261222.0756.7c20';

// Blood and gore when someone is hit by Red or Purple: flying drops that land as wet, drying
// splats, lumps of flesh and bone that tumble and bleed, wounds on the body, and bloody handprints.
// It's only for looks: nobody dies, and movement never depends on it.
//
// The player who is hit counts it in their pose flags (packGore); everyone else sees the count
// change and makes their own blood. So there's no extra message, and it can't get lost.
// All drops are one draw call, all splats another, and each kind of lump one more.

const G = CONFIG.gore;
const DROPS = 420, SPLATS = 240, LUMPS = 14; // most at once (the oldest are reused)
const GRAVITY = -9.8;

// ---------- Flags: bits 8-9 number of hits (mod 4), bit 10 the last one was heavy, bits 11-12 wounds ----------
export const packGore = (g) => (g.hits & 3) << 8 | (g.heavy ? 1024 : 0) | g.wounds << 11;
const readGore = (f) => ({ hits: (f >> 8) & 3, heavy: !!(f & 1024), wounds: (f >> 11) & 3 });

// ---------- Textures ----------
// Smooth noise that repeats, 0-1.
function noise(w, h, cells, octaves, stretch = 1) {
  const out = new Float32Array(w * h);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, cells *= 2, amp /= 2) {
    const cx = cells, cy = Math.max(1, Math.round(cells * stretch)), g = Float32Array.from({ length: cx * cy }, Math.random);
    total += amp;
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy, y0 = Math.floor(fy), v = fy - y0, sv = v * v * (3 - 2 * v), r0 = (y0 % cy) * cx, r1 = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx, x0 = Math.floor(fx), u = fx - x0, su = u * u * (3 - 2 * u), a = x0 % cx, b = (x0 + 1) % cx;
        out[y * w + x] += amp * ((g[r0 + a] * (1 - su) + g[r0 + b] * su) * (1 - sv) + (g[r1 + a] * (1 - su) + g[r1 + b] * su) * sv);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// paint(x, y, i) -> [r, g, b, a] 0-255 and a height 0-1, as a color and a bump texture.
function painted(w, h, paint) {
  const col = new Uint8Array(w * h * 4), bump = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, [r, g, b, a, z] = paint(x / w, y / h, i);
    col.set([r, g, b, a].map((v) => Math.max(0, Math.min(255, v))), i * 4);
    bump.fill(Math.max(0, Math.min(255, z * 255)), i * 4, i * 4 + 4);
  }
  return [col, bump].map((d, k) => {
    const t = new THREE.DataTexture(d, w, h);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    if (k === 0) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  });
}
// Muscle: dark red fibres with threads of white fat.
const muscle = (fibre, blotch) => {
  const f = step(0.25, 0.75, fibre), fat = step(0.63, 0.74, fibre) * step(0.42, 0.62, blotch);
  return [mix(mix(62, 158, f), 214, fat), mix(mix(6, 26, f), 168, fat), mix(mix(8, 26, f), 134, fat)];
};

let T = null;
function textures() {
  if (T) return T;
  const N = 128, fibre = noise(N, N, 5, 4, 5), blotch = noise(N, N, 4, 4);
  const meat = painted(N, N, (x, y, i) => [...muscle(fibre[i], blotch[i]), 255, fibre[i] * 0.7 + blotch[i] * 0.3]);
  const bone = painted(64, 64, (x, y) => {
    const i = Math.floor(y * N) * N + Math.floor(x * N), b = step(0.42, 0.66, blotch[i]), p = fibre[i] * 26;
    return [mix(226, 120, b) - p, mix(210, 14, b) - p * 0.6, mix(178, 14, b) - p * 0.6, 255, blotch[i]];
  });

  // The wound wraps once around the body; its middle (x 0.5) is the chest. Alpha is how badly hurt
  // you have to be to see that spot: the more wounds, the more of it shows.
  const W = 512, H = 256, wf = noise(W, H, 14, 4, 2), wb = noise(W, H, 8, 5), fine = noise(W, H, 40, 2), run = noise(W, 8, 60, 2);
  const stain = (x, y, i) => {
    const drip = run[Math.floor(x * W)], long = step(0.5, 0.8, drip) * 0.42;
    return Math.max(step(0.4, 0.78, wb[i]) * 0.95, step(0.66, 0.8, fine[i]) * 0.8, y < 0.62 && y > 0.62 - long ? 0.72 : 0);
  };
  const blood = (i) => { const d = step(0.3, 0.7, wb[i]); return [mix(48, 104, d), mix(1, 4, d), mix(3, 6, d)]; };
  const wound = painted(W, H, (x, y, i) => {
    const dx = (x - 0.49) * 6.2, dy = (y - 0.52) * 2.5, tilt = dx * 0.35;
    const g = 1 - Math.hypot(dx, dy + tilt) * 1.12 + (wb[i] - 0.5) * 0.85 + (fine[i] - 0.5) * 0.18; // > 0 inside the tear
    if (g < 0) return [...blood(i), 255 * Math.max(stain(x, y, i), step(-0.5, 0, g) * 0.7), 0.62 + wb[i] * 0.1];
    if (g < 0.07) return [96, 14, 14, 175, 0.8];                                      // torn edge
    if (g < 0.15) { const l = step(0.35, 0.65, fine[i]); return [mix(168, 224, l), mix(96, 178, l), mix(58, 112, l), 170, 0.66 + l * 0.12]; } // fat
    if (g < 0.36) return [...muscle(wf[i], wb[i]), 165, 0.36 + wf[i] * 0.2];
    const rib = Math.abs(((y * 7.5 + dx * dx * 0.5 + tilt * 0.6) % 1 + 1) % 1 - 0.5); // ribs across the hole
    if (rib < 0.2) { const r = 1 - rib / 0.2, d = step(0.45, 0.7, wb[i]); return [mix(232, 118, d) * (0.6 + 0.4 * r), mix(208, 12, d) * (0.55 + 0.45 * r), mix(172, 14, d) * (0.5 + 0.5 * r), 160, 0.3 + 0.35 * Math.sqrt(r)]; }
    return [mix(18, 70, wf[i]), 2 + wf[i] * 6, 4 + wf[i] * 8, 160, 0.05 + wf[i] * 0.12];
  });
  const stains = painted(W, H, (x, y, i) => [...blood(i), 255 * stain(x, y, i), 0.5 + wb[i] * 0.2]);

  // Four splat shapes: 0-1 splashes, 2 a pool, 3 a handprint. Soft blobs that melt together;
  // the shader cuts them off at half strength and uses the slope for the wet shine.
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  g.globalCompositeOperation = 'lighter';
  const R = Math.random;
  const blob = (x, y, r, a = 1) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(0.5, `rgba(255,255,255,${a * 0.5})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const cell = (n, draw) => { g.save(); g.beginPath(); g.rect((n % 2) * 256 + 4, (n >> 1) * 256 + 4, 248, 248); g.clip(); g.translate((n % 2) * 256 + 128, (n >> 1) * 256 + 128); draw(); g.restore(); };
  for (const n of [0, 1]) cell(n, () => {
    for (let i = 0; i < 12; i++) blob((R() - 0.5) * 60, (R() - 0.5) * 60, 26 + R() * 30, 0.7);
    for (let i = 0; i < 24; i++) { // fingers of blood thrown outwards, ending in a drop
      const a = R() * 6.283, far = 45 + R() * 62;
      for (let d = 24; d < far; d += 4) blob(Math.cos(a) * d, Math.sin(a) * d, 13 * (1 - d / 150), 0.75);
      blob(Math.cos(a) * far, Math.sin(a) * far, 7 + R() * 9, 1);
    }
    for (let i = 0; i < 46; i++) { const a = R() * 6.283, d = 60 + R() * 58; blob(Math.cos(a) * d, Math.sin(a) * d, 3 + R() * R() * 11, 1); }
  });
  cell(2, () => { for (let i = 0; i < 30; i++) { const a = R() * 6.283, d = R() * 66; blob(Math.cos(a) * d, Math.sin(a) * d, 30 + R() * 26, 0.6); } });
  cell(3, () => { // palm, two fingers and a thumb, pointing up
    for (let i = 0; i < 26; i++) blob((R() - 0.5) * 78, 38 + (R() - 0.5) * 66, 14 + R() * 12, 0.65);
    for (const [x0, y0, x1, y1, r] of [[-20, 0, -24, -88, 22], [24, 0, 27, -84, 17], [48, 40, 88, -4, 17]]) for (let t = 0; t <= 1; t += 0.09) if (R() > 0.1) blob(mix(x0, x1, t), mix(y0, y1, t), r * (0.8 + R() * 0.3), 0.8);
  });
  const splat = new THREE.CanvasTexture(c);
  splat.anisotropy = 4;
  return T = { meat, bone, wound, stains, splat };
}

// ---------- Drops and splats ----------
const LIGHT = `
const vec3 SUN = vec3(0.444, 0.832, 0.333);
vec3 wetBlood(vec3 n, vec3 v, float thick, float wet) {
  vec3 c = mix(vec3(0.27, 0.004, 0.005), vec3(0.085, 0.0, 0.001), thick);
  c = mix(vec3(0.055, 0.012, 0.006), c, 0.3 + 0.7 * wet);
  float nv = max(dot(n, v), 0.0);
  c *= 0.55 + 0.75 * max(dot(n, SUN), 0.0);
  c += vec3(1.0, 0.95, 0.9) * pow(max(dot(n, normalize(SUN + v)), 0.0), 120.0) * 1.4 * wet; // the sun
  return c + vec3(0.45, 0.65, 0.85) * (0.003 + 0.22 * pow(1.0 - nv, 5.0)) * wet;                // the sky
}`;
const DROP_VS = `
attribute vec4 a, b; // start and size; speed and birth
attribute vec2 e;    // seconds until it lands; 0 drop, 1 mist
uniform float now;
varying vec2 vQ; varying float vMist, vA; varying vec3 vR, vU, vF;
void main() {
  float t = now - b.w;
  vQ = position.xy; vMist = e.y;
  if (t < 0.0 || t > e.x) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float g = mix(${GRAVITY.toFixed(1)}, -1.2, e.y), k = e.y > 0.5 ? (1.0 - exp(-3.0 * t)) / 3.0 : t;
  vec3 p = a.xyz + b.xyz * k + vec3(0.0, 0.5 * g * t * t, 0.0);
  vec3 vel = b.xyz + vec3(0.0, g * t, 0.0), toEye = cameraPosition - p;
  float d = length(toEye); vF = toEye / d;
  vec3 up = vel - vF * dot(vel, vF);
  float l = length(up);
  up = e.y > 0.5 || l < 0.01 ? vec3(0.0, 1.0, 0.0) : up / l;
  vR = normalize(cross(up, vF)); vU = cross(vF, vR);
  float size = a.w * (e.y > 0.5 ? 0.4 + 1.6 * t / e.x : 1.0), stretch = e.y > 0.5 ? 1.0 : 1.0 + min(l * 0.35, 3.0);
  vA = (e.y > 0.5 ? 0.42 * (1.0 - t / e.x) : 1.0) * smoothstep(0.12, 0.45, d); // never right in your eyes
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (vR * position.x + vU * position.y * stretch) * size, 1.0);
}`;
const DROP_FS = `
varying vec2 vQ; varying float vMist, vA; varying vec3 vR, vU, vF;
${LIGHT}
void main() {
  float r = length(vQ) * 2.0;
  if (r > 1.0) discard;
  if (vMist > 0.5) gl_FragColor = vec4(0.22, 0.004, 0.006, vA * (1.0 - r) * (1.0 - r));
  else { vec3 n = normalize(vR * vQ.x * 2.0 + vU * vQ.y * 2.0 + vF * sqrt(1.0 - r * r)); gl_FragColor = vec4(wetBlood(n, vF, 0.3, 1.0), vA * smoothstep(1.0, 0.8, r)); }
  #include <colorspace_fragment>
}`;
const SPLAT_VS = `
attribute vec4 a, b;       // place and birth; direction and length
attribute vec4 c;          // normal and width
attribute vec4 lo, hi;     // the box it's on, so it never hangs over an edge; shape, growing time
uniform float now;
varying vec2 vUv; varying float vAge; varying vec3 vW, vT, vB, vN, vLo, vHi;
void main() {
  vAge = now - a.w;
  if (vAge < 0.0 || vAge > ${G.stay.toFixed(1)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float grow = hi.w > 0.0 ? mix(0.25, 1.0, 1.0 - exp(-3.0 * vAge / hi.w)) : 1.0;
  vN = c.xyz; vT = b.xyz; vB = cross(vN, vT);
  vW = a.xyz + (vB * position.x * c.w + vT * position.y * b.w) * grow;
  vUv = (vec2(mod(lo.w, 2.0), lo.w < 2.0 ? 1.0 : 0.0) + position.xy + 0.5) * 0.5;
  vLo = lo.xyz; vHi = hi.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const SPLAT_FS = `
uniform sampler2D map;
varying vec2 vUv; varying float vAge; varying vec3 vW, vT, vB, vN, vLo, vHi;
${LIGHT}
void main() {
  if (any(lessThan(vW, vLo)) || any(greaterThan(vW, vHi))) discard;
  float h = texture2D(map, vUv).r;
  float cut = 0.3 + 0.75 * smoothstep(${(G.stay * 0.75).toFixed(1)}, ${G.stay.toFixed(1)}, vAge); // dries away from the edges
  float o = smoothstep(cut, cut + 0.07, h);
  if (o < 0.02) discard;
  vec2 px = vec2(1.5 / 512.0, 0.0);
  vec2 s = vec2(texture2D(map, vUv + px.xy).r - texture2D(map, vUv - px.xy).r, texture2D(map, vUv + px.yx).r - texture2D(map, vUv - px.yx).r);
  float wet = exp(-vAge / ${(G.stay * 0.4).toFixed(1)}), rim = smoothstep(cut + 0.3, cut, h); // thick and rounded at the edge
  vec3 n = normalize(vN - (vB * s.x + vT * s.y) * (1.0 + 5.0 * rim) * (0.4 + wet));
  gl_FragColor = vec4(wetBlood(n, normalize(cameraPosition - vW), smoothstep(cut, 0.95, h), wet), o * 0.96);
  #include <colorspace_fragment>
}`;

// Instanced quads whose numbers live in ring buffers; only what's new is sent to the graphics chip.
class Quads {
  constructor(scene, count, layout, material) {
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = count;
    this.count = count; this.next = 0; this.attrs = {};
    for (const [name, size] of Object.entries(layout)) {
      const at = this.attrs[name] = new THREE.InstancedBufferAttribute(new Float32Array(count * size).fill(-1e6), size);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
    }
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.lastUntil = 0;
    scene.add(this.mesh);
  }

  add(values) {
    for (const name in values) { const at = this.attrs[name]; at.array.set(values[name], this.next * at.itemSize); at.needsUpdate = true; }
    this.next = (this.next + 1) % this.count;
  }
}

// ---------- Lumps: flesh, bone, gut ----------
function lumpShapes() {
  const rough = (geo, amount, sx, sy, sz) => {
    const p = geo.attributes.position, v = new THREE.Vector3(), seen = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const key = v.toArray().map((x) => x.toFixed(4)).join();
      if (!seen.has(key)) seen.set(key, 1 + (Math.random() - 0.5) * amount);
      v.multiplyScalar(seen.get(key)); p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const V = (x, y) => new THREE.Vector2(x, y);
  // A long bone: knuckle at one end, snapped off at the other.
  const bone = new THREE.LatheGeometry([V(0, -0.085), V(0.016, -0.082), V(0.022, -0.07), V(0.018, -0.055), V(0.0105, -0.04), V(0.0095, 0.03), V(0.012, 0.055), V(0.006, 0.066), V(0.007, 0.05), V(0, 0.045)], 9);
  const bp = bone.attributes.position;
  for (let i = 0; i < bp.count; i++) if (bp.getY(i) > 0.05) bp.setY(i, bp.getY(i) + 0.022 * Math.sin(i * 2.4) * Math.cos(i * 1.1));
  bone.computeVertexNormals();
  const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.5, 1, 1.5, 2].map((a) => new THREE.Vector3(Math.cos(a) * 0.1 - 0.05, 0, Math.sin(a) * 0.1 - 0.06))), 12, 0.009, 6).scale(1, 0.7, 1);
  const loops = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.sin(i * 1.7) * 0.055, (i % 3) * 0.016 - 0.012, (i - 4) * 0.021 + Math.cos(i * 2.3) * 0.02));
  return [
    { geo: rough(new THREE.IcosahedronGeometry(0.05, 3), 0.28, 1.25, 0.6, 0.9), mat: 'meat', r: 0.032 },
    { geo: rough(new THREE.IcosahedronGeometry(0.035, 2), 0.5, 0.7, 0.55, 1.7), mat: 'meat', r: 0.02 },
    { geo: bone, mat: 'bone', r: 0.018 },
    { geo: rib, mat: 'bone', r: 0.012 },
    { geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loops), 54, 0.015, 8), mat: 'gut', r: 0.02 },
  ];
}

// ---------- Wounds worn on the body ----------
// A thin shell around a body part. `parts`: [mesh or group to hang it on, its geometry, 'wound' | 'stains', scale].
export class Wounds {
  constructor(parts) {
    const t = textures();
    this.level = -1;
    this.mats = {};
    for (const k of ['wound', 'stains']) this.mats[k] = new THREE.MeshStandardMaterial({ map: t[k][0], bumpMap: t[k][1], bumpScale: 3, roughness: 0.24, metalness: 0, alphaTest: 0.9 });
    this.shells = parts.map(([on, geo, kind, scale]) => { const m = new THREE.Mesh(geo, this.mats[kind]); m.scale.set(...scale); m.receiveShadow = true; on.add(m); return m; });
    this.set(0);
  }

  set(level) {
    if (level === this.level) return;
    this.level = level;
    for (const s of this.shells) s.visible = level > 0;
    // 0.7: drops and smears; 0.5: the chest is open; 0.3: soaked.
    for (const m of Object.values(this.mats)) m.alphaTest = [0.99, 0.72, 0.5, 0.3][level];
  }

  dispose() { for (const m of Object.values(this.mats)) m.dispose(); }
}
// UVs that wrap once around, with the front in the middle.
export function wrapUvs(geo) {
  const g = geo.clone(), p = g.attributes.position, uv = new Float32Array(p.count * 2);
  g.userData = {};
  g.computeBoundingBox();
  const lo = g.boundingBox.min.y, h = g.boundingBox.max.y - lo;
  for (let i = 0; i < p.count; i += 3) {
    const mid = Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), -(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)));
    for (let k = i; k < i + 3; k++) {
      let a = Math.hypot(p.getX(k), p.getZ(k)) < 1e-5 ? mid : Math.atan2(p.getX(k), -p.getZ(k));
      if (a - mid > Math.PI) a -= 2 * Math.PI; else if (mid - a > Math.PI) a += 2 * Math.PI;
      uv[k * 2] = 0.5 + a / (2 * Math.PI); uv[k * 2 + 1] = (p.getY(k) - lo) / h;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export class Gore {
  constructor(scene, world, player, avatar, remotes) {
    this.world = world; this.player = player; this.avatar = avatar; this.remotes = remotes;
    this.mine = { hits: 0, heavy: false, wounds: 0 };
    this.start = performance.now();
    this.now = 0;
    const t = textures(), now = this._uNow = { value: 0 };
    this.drops = new Quads(scene, DROPS, { a: 4, b: 4, e: 2 }, new THREE.ShaderMaterial({ uniforms: { now }, vertexShader: DROP_VS, fragmentShader: DROP_FS, transparent: true, depthWrite: false }));
    this.splats = new Quads(scene, SPLATS, { a: 4, b: 4, c: 4, lo: 4, hi: 4 }, new THREE.ShaderMaterial({ uniforms: { now, map: { value: t.splat } }, vertexShader: SPLAT_VS, fragmentShader: SPLAT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.splats.mesh.renderOrder = -1;
    const mats = {
      meat: new THREE.MeshStandardMaterial({ map: t.meat[0], bumpMap: t.meat[1], bumpScale: 4, roughness: 0.22 }),
      bone: new THREE.MeshStandardMaterial({ map: t.bone[0], bumpMap: t.bone[1], bumpScale: 1, roughness: 0.4 }),
      gut: new THREE.MeshStandardMaterial({ map: t.meat[0], color: 0xffb0a8, bumpMap: t.meat[1], bumpScale: 2, roughness: 0.15, emissive: 0x2a0806 }),
    };
    this.kinds = lumpShapes().map(({ geo, mat, r }) => {
      const mesh = new THREE.InstancedMesh(geo, mats[mat], LUMPS);
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      return { mesh, r, next: 0, lumps: Array.from({ length: LUMPS }, () => ({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), spin: 0, size: 1, born: 0, still: false, marks: 0 })) };
    });
    this.landing = [];        // splats waiting for their drop to land
    this.seen = new Map();    // player -> { hits, touching, drip, prints }
    this._p = new THREE.Vector3(); this._q = new THREE.Vector3(); this._n = new THREE.Vector3(); this._t = new THREE.Vector3(); this._d = new THREE.Vector3(); this._push = new THREE.Vector3();
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._dq = new THREE.Quaternion(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const k of this.kinds) for (let i = 0; i < LUMPS; i++) k.mesh.setMatrixAt(i, this._zero);
    this.warmUp();
  }

  // Draw everything (invisibly) for a moment, so the first hit doesn't stutter while the graphics
  // chip prepares. Also call this when VR starts.
  warmUp() { this.warm = 20; }

  // You were hit. heavy: Purple, or Red right on you.
  hit(heavy, dir) {
    if (!G.on) return;
    const m = this.mine;
    m.hits = (m.hits + 1) & 3; m.heavy = heavy;
    m.wounds = heavy ? 3 : Math.min(3, m.wounds + 1);
    this.healT = G.heal;
    this.burst(this.player.torsoPos, heavy, dir);
  }

  clean() { this.mine.wounds = 0; }

  update(dt) {
    if (!G.on) return;
    this.now = this._uNow.value = (performance.now() - this.start) / 1000;
    const m = this.mine;
    if (m.wounds > 0 && (this.healT -= dt) <= 0) { m.wounds--; this.healT = G.heal; }
    this.player.goreFlags = packGore(m);
    this._bleed(this.player, this.player, this.avatar, m, dt);
    for (const r of this.remotes.players.values()) {
      const g = readGore(r.state.orbFlags || 0), was = this.seen.get(r);
      if (was && was.hits !== g.hits) this.burst(r.state.torsoPos, g.heavy, null);
      this._bleed(r, r.state, r.avatar, g, dt);
      this.seen.get(r).hits = g.hits;
    }
    for (const who of this.seen.keys()) if (who !== this.player && !this.remotes.has(who)) this.seen.delete(who);
    for (let i = this.landing.length - 1; i >= 0; i--) if (this.landing[i].at <= this.now) { this._splat(this.landing[i]); this.landing.splice(i, 1); }
    this._moveLumps(dt);
    if (this.warm > 0) this.warm--;
    this.drops.mesh.visible = this.warm > 0 || this.now < this.drops.lastUntil;
    this.splats.mesh.visible = this.warm > 0 || this.now < this.splats.lastUntil;
  }

  // A wounded player: shows it, drips, and leaves handprints.
  _bleed(who, state, avatar, g, dt) {
    let s = this.seen.get(who);
    if (!s) this.seen.set(who, s = { hits: g.hits, touching: [false, false], drip: 0 });
    avatar.setWounds(g.wounds);
    if (g.wounds > 0 && (s.drip -= dt) <= 0) {
      s.drip = (0.5 + Math.random() * 0.6) / g.wounds;
      this._p.copy(state.torsoPos); this._p.x += (Math.random() - 0.5) * 0.2; this._p.z += (Math.random() - 0.5) * 0.2;
      this._drop(this._p, this._q.set((Math.random() - 0.5) * 0.5, -0.3, (Math.random() - 0.5) * 0.5), 0.012, 0.09 + Math.random() * 0.07);
    }
    for (let i = 0; i < 2; i++) {
      const h = state.hands[i], on = h.touching && h.tracked;
      if (on && !s.touching[i] && g.wounds > 0 && h.quat) {
        const at = h.view || h.pos, n = this._n;
        const d = this.world.signedDistance(at, n);
        if (d < 0.15) this._splat({ pos: this._p.copy(at).addScaledVector(n, -d), n, dir: this._d.set(0, 0, -1).applyQuaternion(h.quat), box: this.world.nearest, w: i ? -0.21 : 0.21, l: 0.21, cell: 3, grow: 0 });
      }
      s.touching[i] = on;
    }
  }

  // The hit itself. dir: which way it was going, if known.
  burst(at, heavy, dir) {
    const R = Math.random, p = this._p, v = this._q, way = this._t.set(0, 0, 0);
    if (dir) way.set(dir.x, 0, dir.z).normalize();
    goreSound(heavy ? 'burst' : 'hit', at);
    for (let i = 0, n = heavy ? 95 : 42; i < n; i++) {
      const a = R() * 6.283, out = (0.6 + R() * R() * 5) * (heavy ? 1.25 : 1);
      p.set(at.x + (R() - 0.5) * 0.22, at.y + (R() - 0.3) * 0.3, at.z + (R() - 0.5) * 0.22);
      v.set(Math.cos(a) * out, 0.5 + R() * (heavy ? 5 : 3.5), Math.sin(a) * out).addScaledVector(way, R() * (heavy ? 5 : 3));
      this._drop(p, v, 0.008 + R() * R() * 0.03, i % 2 ? 0 : 0.12 + R() * R() * (heavy ? 0.7 : 0.45));
    }
    for (let i = 0, n = heavy ? 9 : 5; i < n; i++) this._mist(at, way, 0.35 + R() * 0.4);
    // The pool below
    p.copy(at);
    const land = this._land(p, v.set(0, -1, 0), this._n);
    if (land) this._splat({ pos: p, n: this._n, dir: this._d.set(R() - 0.5, 0, R() - 0.5), box: land.box, w: heavy ? 1.7 : 0.9, l: heavy ? 1.5 : 0.8, cell: 2, grow: 5 });
    // Flesh, strips, bones, ribs, gut
    (heavy ? [7, 7, 2, 4, 1] : [2, 3, 0, 0, 0]).forEach((n, k) => { for (let i = 0; i < n; i++) this._lump(k, at, way, heavy); });
  }

  // Fly a drop along its path until it meets something: seconds and box, and moves p there.
  _land(p, v, n) {
    const dt = 0.04, w = this.world;
    let vy = v.y;
    for (let t = 0; t < 2.6; t += dt) {
      vy += GRAVITY * dt;
      p.x += v.x * dt; p.y += vy * dt; p.z += v.z * dt;
      const d = w.signedDistance(p, n);
      if (d < 0.02) { p.addScaledVector(n, -d); v.y = vy; return { t: t + dt, box: w.nearest }; }
    }
    return null;
  }

  // size: of the drop. mark: how big a splat it leaves (0 = none).
  _drop(p, v, size, mark) {
    const from = [p.x, p.y, p.z, size], vel = [v.x, v.y, v.z, this.now], n = this._n;
    const hit = this._land(p, v, n), life = hit ? hit.t : 2.6;
    this.drops.add({ a: from, b: vel, e: [life, 0] });
    this.drops.lastUntil = Math.max(this.drops.lastUntil, this.now + life);
    if (!hit || !mark) return;
    // Drops that come in at a slant leave long marks.
    const dir = v.clone().addScaledVector(n, -v.dot(n)), slant = Math.min(1.6, dir.length() / Math.max(1, Math.abs(v.dot(n))));
    if (slant < 0.05) dir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    this.landing.push({ at: this.now + life, pos: p.clone(), n: n.clone(), dir, box: hit.box, w: mark, l: mark * (1 + slant), cell: Math.random() < 0.5 ? 0 : 1, grow: 0.12 });
  }

  _mist(at, way, size) {
    const R = Math.random, life = 0.5 + R() * 0.5;
    this.drops.add({ a: [at.x, at.y + 0.05, at.z, size], b: [(R() - 0.5) * 4 + way.x * 3, R() * 2.5, (R() - 0.5) * 4 + way.z * 3, this.now], e: [life, 1] });
    this.drops.lastUntil = Math.max(this.drops.lastUntil, this.now + life);
  }

  _splat({ pos, n, dir, box, w, l, cell, grow }) {
    const d = this._s.copy(dir).addScaledVector(n, -dir.dot(n));
    if (d.lengthSq() < 1e-6) d.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z));
    d.normalize();
    const lift = 0.003 + (this.splats.next % 16) * 0.0004, e = 0.02; // (each a hair higher than the last)
    this.splats.add({
      a: [pos.x + n.x * lift, pos.y + n.y * lift, pos.z + n.z * lift, this.now], b: [d.x, d.y, d.z, l], c: [n.x, n.y, n.z, w],
      lo: [box.min.x - e, box.min.y - e, box.min.z - e, cell], hi: [box.max.x + e, box.max.y + e, box.max.z + e, grow],
    });
    this.splats.lastUntil = this.now + G.stay;
  }

  _lump(kind, at, way, heavy) {
    const K = this.kinds[kind], o = K.lumps[K.next], R = Math.random, a = R() * 6.283, out = 0.8 + R() * (heavy ? 3.2 : 2);
    K.next = (K.next + 1) % LUMPS;
    o.alive = true; o.still = false; o.born = this.now; o.marks = 0; o.size = kind < 2 ? 0.6 + R() * 0.8 : 0.9 + R() * 0.25;
    o.pos.set(at.x + (R() - 0.5) * 0.2, at.y + R() * 0.15, at.z + (R() - 0.5) * 0.2);
    o.vel.set(Math.cos(a) * out, 1.5 + R() * 3.5, Math.sin(a) * out).addScaledVector(way, R() * (heavy ? 4 : 2));
    o.rot.setFromAxisAngle(o.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6);
    o.spin = 5 + R() * 14;
  }

  _moveLumps(dt) {
    for (const K of this.kinds) {
      let any = false, moved = false;
      K.lumps.forEach((o, i) => {
        if (!o.alive) return;
        const age = this.now - o.born, r = K.r * o.size;
        if (age > G.stay) { o.alive = false; K.mesh.setMatrixAt(i, this._zero); moved = true; return; }
        any = true;
        const fade = Math.min(1, (G.stay - age) / 2);
        if (o.still && fade === 1) return;
        if (!o.still) {
          o.vel.y += GRAVITY * dt;
          // Small steps, so fast lumps don't fall through things.
          const steps = Math.min(6, Math.ceil((o.vel.length() * dt) / 0.03));
          for (let s = 0; s < steps; s++) {
            o.pos.addScaledVector(o.vel, dt / steps);
            const res = this.world.pushOut(o.pos, r, this._push);
            if (!res.count) continue;
            o.pos.add(this._push);
            const n = this._n.copy(res.normals[0]), into = -o.vel.dot(n);
            if (into > 0.8 && o.marks < 3) {
              o.marks++;
              this._splat({ pos: this._p.copy(o.pos).addScaledVector(n, -r), n, dir: o.vel, box: res.boxes[0], w: 0.16 + Math.random() * 0.14, l: 0.2 + Math.min(0.4, o.vel.length() * 0.06), cell: o.marks & 1, grow: 0.3 });
              if (o.marks === 1 && this.now - (this._slap ?? -1) > 0.05) { this._slap = this.now; goreSound('slap', o.pos); }
            }
            // Meat hardly bounces: it slaps down and slides a little.
            o.vel.addScaledVector(n, into * 1.18).multiplyScalar(Math.exp(-7 * dt) * 0.86);
            o.spin *= 0.6;
            if (o.vel.lengthSq() < 0.03 && n.y > 0.6) { o.still = true; break; }
          }
          o.rot.premultiply(this._dq.setFromAxisAngle(o.axis, o.spin * dt));
        }
        K.mesh.setMatrixAt(i, this._m.compose(o.pos, o.rot, this._s.setScalar(o.size * fade)));
        moved = true;
      });
      if (moved) K.mesh.instanceMatrix.needsUpdate = true;
      K.mesh.visible = any || this.warm > 0;
    }
  }
}
