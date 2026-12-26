import * as THREE from 'three';

// What's inside a gorilla: bones, muscle, fat and organs, built in code. Nearly all of it uses one
// material (`fleshMat`): the vertex colors say what a spot is made of, a shared texture adds
// fibres and veins, and a small picture of the sky gives the wet shine.

// ---------- Noise ----------
const PERM = Float32Array.from({ length: 4096 }, Math.random);
const at3 = (x, y, z) => PERM[((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 4095];
const sm = (t) => t * t * (3 - 2 * t);
export const mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => sm(Math.min(1, Math.max(0, (x - a) / (b - a))));
function n3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = sm(x - X), v = sm(y - Y), w = sm(z - Z);
  const f = (k) => mix(mix(at3(X, Y, k), at3(X + 1, Y, k), u), mix(at3(X, Y + 1, k), at3(X + 1, Y + 1, k), u), v);
  return mix(f(Z), f(Z + 1), w);
}
export const fbm = (x, y, z) => n3(x, y, z) * 0.55 + n3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + n3(x * 4.3, y * 4.3, z * 4.3) * 0.15;

// Smooth noise on a grid that repeats, 0-1.
export function noise2(w, h, cx, cy, octaves) {
  const out = new Float32Array(w * h);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, cx *= 2, cy *= 2, amp /= 2) {
    const g = Float32Array.from({ length: cx * cy }, Math.random);
    total += amp;
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy, y0 = Math.floor(fy), v = sm(fy - y0), r0 = (y0 % cy) * cx, r1 = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx, x0 = Math.floor(fx), u = sm(fx - x0), a = x0 % cx, b = (x0 + 1) % cx;
        out[y * w + x] += amp * mix(mix(g[r0 + a], g[r0 + b], u), mix(g[r1 + a], g[r1 + b], u), v);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
export function dataTexture(w, h, px, srgb) {
  const t = new THREE.DataTexture(px, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---------- Materials ----------
let M = null;
export function initFlesh(renderer) {
  if (M) return M;
  // Fibres with dark grooves, thin branching veins, and a bumpy wet film.
  const N = 256, fib = noise2(N, N, 5, 34, 3), blot = noise2(N, N, 4, 4, 4), vein = noise2(N, N, 6, 6, 3), film = noise2(N, N, 24, 24, 2);
  const col = new Uint8Array(N * N * 4), bump = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const groove = step(0.3, 0.55, fib[i]), v = step(0.025, 0.004, Math.abs(vein[i] - 0.5)), b = 0.72 + 0.42 * blot[i];
    const l = b * mix(0.52, 1.02, groove);
    col[i * 4] = Math.min(255, 255 * l * mix(1, 0.62, v)); col[i * 4 + 1] = Math.min(255, 246 * l * mix(1, 0.28, v)); col[i * 4 + 2] = Math.min(255, 240 * l * mix(1, 0.42, v)); col[i * 4 + 3] = 255;
    bump.fill(255 * Math.min(1, groove * 0.5 + film[i] * 0.38 + v * 0.14), i * 4, i * 4 + 4);
  }
  const map = dataTexture(N, N, col, true), bumpMap = dataTexture(N, N, bump, false);

  // A tiny outdoors to reflect: that's what makes it look wet.
  const sky = new THREE.Scene(), ball = new THREE.SphereGeometry(10, 24, 16), c = [], P = ball.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i) / 10, s = Math.max(0, (P.getX(i) * 0.444 + P.getY(i) * 0.832 + P.getZ(i) * 0.333) / 10);
    const k = y < -0.05 ? [0.07, 0.12, 0.05] : [mix(0.75, 0.25, y), mix(0.85, 0.45, y), mix(0.95, 0.8, y)];
    c.push(...k.map((v) => v + (s > 0.93 ? 22 : 0) + Math.pow(s, 12) * 0.8));
  }
  ball.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  sky.add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer), envMap = pm.fromScene(sky, 0.02).texture;
  pm.dispose(); ball.dispose();

  const wet = { map, bumpMap, bumpScale: 2.2, roughness: 0.27, metalness: 0, envMap, envMapIntensity: 0.55, vertexColors: true, side: THREE.DoubleSide };
  const flesh = new THREE.MeshStandardMaterial(wet);
  // Pale spots are bone and teeth: no muscle fibres on those, but fine lines along them, and less shine.
  const tell = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', `float pale = smoothstep(0.54, 0.68, min(vColor.g, vColor.b * 1.25) / max(vColor.r, 0.01)) * smoothstep(0.12, 0.35, vColor.r);
        vec4 skin4 = texture2D(map, vMapUv);
        float pores = texture2D(map, vMapUv.yx * vec2(0.35, 1.9)).g;
        diffuseColor.rgb *= mix(skin4.rgb * (0.82 + 0.5 * texture2D(map, vMapUv * 0.23 + 0.37).g), vec3(0.7 + 0.42 * pores), pale);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * (0.65 + 0.75 * skin4.g), 0.5, pale);')
      .replace('#include <normal_fragment_maps>', 'vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, flatN, pale * 0.8));')
      // Light that comes through thin wet meat at its edges
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); totalEmissiveRadiance += vColor * vec3(0.5, 0.1, 0.08) * rim * rim * 0.4 * (1.0 - pale); }`);
  };
  flesh.onBeforeCompile = tell;
  flesh.customProgramCacheKey = () => 'flesh';
  // The same for loose chunks (instanced). `skin` marks the bits that still have fur on: those
  // take the color of whoever it came from.
  const chunk = new THREE.MeshStandardMaterial(wet);
  chunk.customProgramCacheKey = () => 'chunk';
  chunk.onBeforeCompile = (s) => {
    tell(s);
    s.vertexShader = 'attribute float skin;\n' + s.vertexShader.replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nvColor = mix(vColor, instanceColor * (0.35 + color.r), skin);\n#endif');
  };
  flesh.userData.shared = chunk.userData.shared = true;
  return M = { flesh, chunk, envMap, map, bumpMap };
}
export const fleshMat = () => M;

const BLOOD_FRAG = `
  float soak = 1.0 - vColor.r + drench * 0.72;
  soak = smoothstep(0.42, 0.52, soak + (texture2D(map, vMapUv * 0.31).g - 0.86) * 1.6 + (texture2D(map, vMapUv * 0.9 + 0.4).g - 0.86) * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.003, 0.003) * (0.55 + 0.6 * texture2D(map, vMapUv * 0.5).g), soak * 0.97);`;
// Fur, a face or a chest that has been torn off a body: soaked in blood where vertex red is low.
export function soaked(material) {
  const m = material.clone();
  m.vertexColors = true; m.envMap = M.envMap; m.envMapIntensity = 0.12;
  m.onBeforeCompile = function (s) {
    s.uniforms.drench = this.drench ?? { value: 0 }; // how much blood is on all of it (0-1), besides the torn ends
    s.fragmentShader = 'uniform float drench;\n' + s.fragmentShader.replace('#include <color_fragment>', BLOOD_FRAG).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.38, soak);');
  };
  m.customProgramCacheKey = () => 'soaked';
  return m;
}

// ---------- Building blocks ----------
const C = (hex) => new THREE.Color(hex).toArray();
const MUSCLE = C(0xa01c1e), DARK = C(0x3d0507), FAT = C(0xe3c27e), FRESH = C(0xc92a2b), BONE = C(0xe9dcb8), OLDBLOOD = C(0x5c0709), MEMBRANE = C(0xd09a90);
export const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Finish a shape: optionally push its points about, color every point, and lay the texture on.
// shape(p, n) may move p; paint(p, n) returns a color.
export function make(geo, paint, shape = null, grain = 9) {
  let g = geo;
  const p = g.attributes.position, v = V(), n = V();
  if (shape) {
    // Points that share a place must move together, or it tears open.
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); shape(v); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
  }
  const N = g.attributes.normal, col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); n.fromBufferAttribute(N, i);
    col.set(paint(v, n), i * 3);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    uv.set(ay > ax && ay > az ? [v.x * grain, v.z * grain] : ax > az ? [v.z * grain, v.y * grain] : [v.x * grain, v.y * grain], i * 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// An icosphere without seams between its triangles, so it can be bent smoothly.
function ball(r, detail) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, seen = new Map(), pos = [], index = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    if (!seen.has(k)) { seen.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
    index.push(seen.get(k));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(index); out.computeVertexNormals();
  return out;
}
export function merge(geos, names = ['position', 'normal', 'color', 'uv']) {
  const list = geos.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = list[0].attributes[name].itemSize, arr = new Float32Array(list.reduce((a, g) => a + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
const tube = (pts, r, seg, sides = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, sides);

// Bone: ivory, bloody in patches, with shreds of red still on it. `raw` = how bloody (0-1).
const bonePaint = (raw = 0.5) => (p) => {
  const b = fbm(p.x * 38 + 9, p.y * 38, p.z * 38), s = fbm(p.x * 120, p.y * 40, p.z * 120);
  let c = lerp3(BONE, C(0xb59a6a), step(0.45, 0.75, s) * 0.6);
  c = lerp3(c, OLDBLOOD, step(0.72 - raw * 0.42, 0.86 - raw * 0.42, b) * 0.92);
  return c;
};
const musclePaint = (p) => {
  const b = fbm(p.x * 30, p.y * 30 + 4, p.z * 30), f = fbm(p.x * 60 + 5, p.y * 60, p.z * 60);
  let c = lerp3(DARK, MUSCLE, step(0.18, 0.55, b));
  c = lerp3(c, FRESH, step(0.55, 0.8, b) * 0.6);
  c = lerp3(c, FAT, step(0.68, 0.76, f) * 0.8); // a little marbling
  const seam = Math.abs(fbm(p.x * 24 + 20, p.y * 24, p.z * 24) - 0.5); // pale skins between the bundles
  return lerp3(c, MEMBRANE, step(0.02, 0.006, seam) * 0.65);
};

// A torn end, facing +Y: skin, a rim of fat, bundles of muscle and a dark middle, all ragged, with
// strips of flesh hanging off the edge.
export function tornEnd(rx, rz, { deep = 0.02, strips = 13, length = 0.05 } = {}) {
  const R = 11, S = 30, pos = [], col = [], index = [], q = Math.random() * 50;
  const paintAt = (t, x, z) => {
    const b = fbm(x * 55 + q, 3, z * 55), w = t + (b - 0.5) * 0.16;
    if (w > 0.95) return lerp3(DARK, MUSCLE, b * 0.4);
    if (w > 0.82) return lerp3(FAT, C(0xb9583c), step(0.35, 0.65, fbm(x * 130, q, z * 130)));
    const bundle = Math.abs(fbm(x * 38, q, z * 38) - 0.5);
    return w > 0.24 ? lerp3(MEMBRANE, lerp3(MUSCLE, DARK, b * 0.6), step(0.006, 0.03, bundle)) : lerp3(DARK, [0.02, 0, 0], 0.5);
  };
  for (let r = 0; r <= R; r++) for (let s = 0; s < S; s++) {
    const t = r / R, a = (s / S) * 6.2832, x = Math.cos(a) * rx * t, z = Math.sin(a) * rz * t;
    const rag = (fbm(x * 42 + q, 7, z * 42) - 0.5) * 0.075 * (0.4 + t * 0.6);
    pos.push(x, rag - deep * (1 - t * t), z); col.push(...paintAt(t, x, z));
    if (r < R) { const i = r * S + s, j = r * S + ((s + 1) % S); index.push(i, j, i + S, j, j + S, i + S); }
  }
  const face = new THREE.BufferGeometry();
  face.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); face.setIndex(index); face.computeVertexNormals();
  let k = 0;
  const parts = [make(face, () => [col[k++], col[k++], col[k++]], null, 14)];
  for (let i = 0; i < strips; i++) {
    const a = ((i + Math.random() * 0.8) / strips) * 6.2832;
    parts.push(strip(V(Math.cos(a) * rx * 0.97, -0.012, Math.sin(a) * rz * 0.97), V(Math.cos(a), 0, Math.sin(a)), V(0, 1, 0), length * (0.35 + Math.random() * 0.8), 0.02 + Math.random() * 0.028));
  }
  return merge(parts);
}
// A ragged strip of skin and flesh from `at`, starting along `up` and curling towards `out`.
export function strip(at, out, up, length, width) {
  const n = 5, pos = [], index = [], side = V().crossVectors(up, out).normalize(), p = at.clone(), bend = 0.8 + Math.random() * 1.5, q = Math.random() * 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = (width / 2) * (1 - t * t * t * 0.8) * (0.7 + 0.6 * n3(i * 1.7, q, 0)), l = side.clone().multiplyScalar(w), th = out.clone().multiplyScalar(0.003 * (1 - t));
    for (const v of [p.clone().sub(l), p.clone().add(th), p.clone().add(l), p.clone().sub(th)]) pos.push(v.x, v.y, v.z);
    if (i < n) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); index.push(a, b, a + 4, b, b + 4, a + 4); }
    p.addScaledVector(up, (length / n) * Math.cos(bend * t)).addScaledVector(out, (length / n) * Math.sin(bend * t));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  return make(g, musclePaint, null, 16);
}

// ---------- Skeleton ----------
// A long bone along +Y from 0: a knuckle at 0, and at the far end another one or a splintered break.
export function longBone(len, r, broken) {
  const pts = [[0, 0], [r * 1.5, 0.002], [r * 2, r * 0.9], [r * 1.7, r * 2], [r * 1.05, r * 3.6], [r * 0.92, len * 0.5]];
  if (broken) pts.push([r, len * 0.93], [r * 0.95, len], [r * 0.5, len * 0.985], [r * 0.42, len * 0.8], [0, len * 0.78]);
  else pts.push([r * 1.05, len - r * 3.4], [r * 1.8, len - r * 1.6], [r * 1.7, len - r * 0.5], [r * 0.8, len], [0, len - 0.001]);
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 12);
  const paint = bonePaint(0.55);
  return make(g, (p) => {
    if (broken && p.y > len * 0.78 && Math.hypot(p.x, p.z) < r * 0.6) return C(0x7a0d10); // marrow
    return p.y < r * 2.4 ? lerp3(paint(p), C(0xd8d6cf), 0.5) : paint(p);                   // gristle on the joint
  }, (p) => {
    const a = Math.atan2(p.x, p.z);
    if (!broken) { if (p.y < r * 3 || p.y > len - r * 3) p.x *= 1 + 0.25 * Math.cos(a * 2); return; }
    if (p.y > len * 0.86) p.y += (n3(Math.cos(a) * 2.3 + 7, Math.sin(a) * 2.3, r * 900) - 0.35) * r * 5.5;
  }, 14);
}
const vertebra = () => {
  const P = bonePaint(0.5), body = new THREE.CylinderGeometry(0.0165, 0.0165, 0.02, 10, 2);
  const waist = (p) => { if (Math.abs(p.y) < 0.002) { p.x *= 0.84; p.z *= 0.84; } };
  const spike = (x, z, l, tilt) => { const g = new THREE.ConeGeometry(0.0065, l, 5, 2); g.translate(0, l / 2 + 0.01, 0); g.rotateX(Math.PI / 2 + tilt); g.rotateY(Math.atan2(x, z)); return make(g, P); };
  const disc = make(new THREE.CylinderGeometry(0.015, 0.015, 0.009, 10), () => C(0xb8a7a2)); disc.translate(0, 0.0145, 0);
  return [make(body, P, waist), disc, spike(0, 1, 0.034, 0.5), spike(1, 0.35, 0.02, 0), spike(-1, 0.35, 0.02, 0)];
};
// n vertebrae going up from (0, 0, 0)
export function spine(n, curve = 0) {
  const out = [];
  for (let i = 0; i < n; i++) for (const g of vertebra()) out.push(g.applyMatrix4(new THREE.Matrix4().makeRotationX(curve * i).setPosition(0, i * 0.026, Math.sin(curve * i) * 0.02)));
  return merge(out);
}
// One rib: from the spine, round the side, to the breastbone. w, d: half width and depth of the body there.
export function rib(side, y, w, d, { from = 0, to = 1, r = 0.0072 } = {}) {
  const c = new THREE.CatmullRomCurve3([[0.1, 0.004, 0.62], [0.55, 0.014, 0.8], [0.97, 0, 0.22], [0.93, -0.018, -0.35], [0.58, -0.034, -0.78], [0.13, -0.03, -0.9]].map(([a, b, e]) => V(side * a * w, y + b, e * d)));
  const pts = Array.from({ length: 13 }, (_, i) => c.getPointAt(mix(from, to, i / 12)));
  const P = bonePaint(0.42), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, r, 7);
  const end = pts.at(-1);
  return make(g, (p) => lerp3(P(p), to < 1 && p.distanceTo(end) < 0.012 ? C(0x7a0d10) : C(0xcfd0c4), to < 1 ? (p.distanceTo(end) < 0.012 ? 0.8 : 0) : step(0.06, 0.02, Math.abs(p.x)) * step(0, -0.05, p.z) * 0.7));
}
// The whole chest: ribs, breastbone, collarbones, spine. size(y) -> [half width, half depth].
// `broken` snaps the ribs in front of the wound.
export function ribcage(size, { broken = false, y0 = -0.115, n = 7, spineFrom = -0.19, spineN = 14 } = {}) {
  const out = [];
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const y = y0 + i * 0.037, [w, d] = size(y), snap = broken && i > 0 && i < n - 1 && (s < 0 ? i % 2 : i % 3 === 1);
    out.push(rib(s, y, w, d, { to: snap ? 0.62 + Math.random() * 0.16 : i === 0 ? 0.8 : 1 }));
  }
  const [, d] = size(0.02), P = bonePaint(0.4), plate = new THREE.BoxGeometry(0.03, 0.19, 0.012, 3, 12, 2);
  out.push(make(plate, P, (p) => { p.x *= 0.75 + 0.35 * Math.cos(p.y * 45); }).translate(0, 0.02, -d * 0.91));
  const [w2] = size(0.14);
  for (const s of [-1, 1]) out.push(make(tube([V(s * 0.012, 0.115, -d * 0.86), V(s * w2 * 0.5, 0.142, -d * 0.7), V(s * w2 * 0.98, 0.15, -d * 0.1)], 0.0085, 12), P));
  out.push(spine(spineN).translate(0, spineFrom, d * 0.64));
  return merge(out);
}
// A gorilla's skull: heavy brow, crest, big jaw and teeth. Faces -Z, about as big as the head.
export function skull() {
  const eye = [V(-0.037, 0.018, -0.083), V(0.037, 0.018, -0.083)], nose = V(0, -0.018, -0.105), P = bonePaint(0.36);
  const head = make(ball(1, 14), (p) => {
    let c = P(p);
    for (const e of eye) c = lerp3(c, [0.012, 0.001, 0.001], step(0.031, 0.02, p.distanceTo(e)));
    return lerp3(c, [0.012, 0.001, 0.001], step(0.02, 0.01, Math.hypot(p.x * 1.1, (p.y - nose.y) * 0.8, 0)) * step(-0.06, -0.075, p.z));
  }, (p) => {
    const [x, y, z] = p.toArray();
    p.set(x * 0.08, y * 0.092 + 0.012, z * 0.09 + 0.008);
    p.y += 0.02 * Math.exp(-((x * 5) ** 2)) * step(0.3, 0.9, y);                                       // crest
    if (z < 0) {
      const brow = Math.exp(-(((y - 0.38) * 5.5) ** 2)); p.z -= 0.016 * brow * step(0.1, 0.6, -z); p.x *= 1 + 0.1 * brow;
      const muzzle = step(-0.05, -0.5, y) * step(0.2, 0.8, -z); p.z -= 0.026 * muzzle; p.x *= 1 - 0.22 * muzzle;
      const cheek = Math.exp(-(((y + 0.02) * 6) ** 2)) * step(0.35, 0.75, Math.abs(x)); p.x *= 1 + 0.14 * cheek;
    }
    if (y < -0.62) p.y = mix(p.y, -0.052, 0.8);
    for (const e of eye) { const s = step(0.034, 0.008, Math.hypot(p.x - e.x, (p.y - e.y) * 1.05)) * (z < 0 ? 1 : 0); p.z += s * 0.034; }
    if (z < -0.5) p.z += step(0.019, 0.004, Math.hypot(p.x * 1.2, (p.y - nose.y) * 0.75)) * 0.03;
  }, 12);
  const parts = [head], T = (p) => lerp3(C(0xe6d9a8), OLDBLOOD, step(0.5, 0.75, fbm(p.x * 90, p.y * 60, p.z * 90)) * 0.8);
  // The jaw, a little open, and two rows of teeth
  const jaw = tube([V(-0.062, -0.028, 0.012), V(-0.057, -0.079, -0.02), V(-0.036, -0.094, -0.088), V(0, -0.097, -0.107), V(0.036, -0.094, -0.088), V(0.057, -0.079, -0.02), V(0.062, -0.028, 0.012)], 0.0115, 30, 8);
  parts.push(make(jaw, P));
  for (const [y, up] of [[-0.062, -1], [-0.079, 1]]) for (let i = -5; i <= 5; i++) {
    const a = i * 0.27, fang = Math.abs(i) === 2, h = fang ? 0.026 : 0.0125, t = new THREE.ConeGeometry(fang ? 0.0062 : 0.0078, h, 5, 1);
    if (!fang) t.scale(1, 1, 0.75);
    if (up < 0) t.rotateX(Math.PI);
    parts.push(make(t.translate(Math.sin(a) * 0.043, y + up * h * 0.32, -0.058 - Math.cos(a) * 0.044), T));
  }
  return merge(parts);
}

// ---------- Organs ----------
export const heart = () => {
  const red = C(0x86171a), g = make(ball(0.036, 7), (p) => lerp3(lerp3(red, DARK, fbm(p.x * 50, p.y * 50, p.z * 50) * 0.6), FAT, step(0.55, 0.68, fbm(p.x * 45 + 3, p.y * 70, p.z * 45)) * 0.75),
    (p) => { const t = (p.y + 0.036) / 0.072; p.x = p.x * (0.6 + 0.55 * t) + (1 - t) * 0.012; p.z *= 0.62 + 0.4 * t; p.y *= 1.2; p.multiplyScalar(1 + (fbm(p.x * 40, p.y * 40, p.z * 40) - 0.5) * 0.22); }, 16);
  const pipe = (pts, r, c) => make(tube(pts, r, 9), () => C(c));
  return merge([g, pipe([V(0, 0.03, 0), V(0.004, 0.058, 0.004), V(-0.016, 0.07, 0.01), V(-0.03, 0.056, 0.014)], 0.0095, 0xb5463f), pipe([V(0.014, 0.028, -0.006), V(0.02, 0.052, 0), V(0.032, 0.06, 0.008)], 0.007, 0x46385c), pipe([V(-0.02, 0.02, 0), V(-0.024, 0.05, 0.004)], 0.0065, 0x46385c)]);
};
export const lung = (s) => make(ball(0.062, 8), (p) => lerp3(C(0xc7807a), C(0x6b2528), step(0.4, 0.7, fbm(p.x * 34, p.y * 34, p.z * 34))), (p) => {
  const t = (p.y + 0.062) / 0.124; p.x *= mix(0.84, 0.5, t); p.y *= 1.3; p.z *= 0.98;
  if (s * p.x < 0) p.x *= 0.45;
  p.multiplyScalar(1 + (fbm(p.x * 26, p.y * 26, p.z * 26) - 0.5) * 0.2);
}, 15);
export const liver = () => make(ball(0.06, 7), (p) => lerp3(C(0x5a1516), C(0x2a0608), fbm(p.x * 25, p.y * 25, p.z * 25)), (p) => { p.y *= 0.5 + p.x * 4; p.x *= 1.35; p.z *= 0.8; }, 4);
const gutPaint = (p) => lerp3(lerp3(C(0xcf8c7e), C(0x8e3d3a), step(0.35, 0.7, fbm(p.x * 40, p.y * 40, p.z * 40))), FAT, step(0.62, 0.74, fbm(p.x * 60, p.y * 60 + 8, p.z * 60)) * 0.5);
export function guts(w, d, h) { // a packed coil
  const pts = Array.from({ length: 30 }, (_, i) => V(Math.sin(i * 1.37) * w * (0.55 + 0.4 * ((i * 7) % 5) / 5), -h / 2 + (i / 29) * h, Math.cos(i * 1.9) * d * 0.75));
  return make(tube(pts, 0.0155, 150, 8), gutPaint, (p) => { p.multiplyScalar(1 + (n3(p.x * 70, p.y * 70, p.z * 70) - 0.5) * 0.1); }, 5);
}

// ---------- Loose chunks ----------
// [geometry, radius it lies on, how long if it's a stick, { most at once, small (no shadow), dry (no blood in it), pops (when squeezed) }]. `skin` = 1 where fur is still attached.
// (Only add at the end: js/hold.js sends their numbers.)
export function chunks() {
  const withSkin = (g, f = () => 0) => {
    const p = g.attributes.position, n = g.attributes.normal, s = new Float32Array(p.count), a = V(), b = V();
    for (let i = 0; i < p.count; i++) s[i] = f(a.fromBufferAttribute(p, i), b.fromBufferAttribute(n, i));
    g.setAttribute('skin', new THREE.BufferAttribute(s, 1));
    return g;
  };
  const M4 = (g) => merge(g);
  const meat = (r, sx, sy, sz, q, detail) => make(ball(r, detail), musclePaint, (p) => {
    p.multiplyScalar(0.62 + 0.8 * fbm(p.x * 26 + q, p.y * 26, p.z * 26)).multiply(V(sx, sy, sz));
    p.addScaledVector(p.clone().normalize(), (n3(p.x * 130 + q, p.y * 130, p.z * 130) - 0.5) * r * 0.24);
  }, 14);
  const slab = make(ball(0.055, 9), (p) => (p.y > 0.004 ? lerp3(FAT, C(0xb9583c), fbm(p.x * 90, 1, p.z * 90)) : musclePaint(p)), (p) => {
    const e = 0.75 + 0.7 * (fbm(p.x * 30, 2, p.z * 30) - 0.2); p.x *= e * 1.2; p.z *= e; p.y = p.y * 0.42 + (fbm(p.x * 40, 6, p.z * 40) - 0.5) * 0.014;
  }, 14);
  const rag = M4([0, 1, 2, 3].map((i) => strip(V(i * 0.008 - 0.012, -0.03, 0), V(Math.sin(i * 2), 0, Math.cos(i * 2)), V(0, 1, 0), 0.075 + i * 0.012, 0.022)));
  const shard = longBone(0.115, 0.0095, true).translate(0, -0.055, 0);
  const ribs = rib(1, 0, 0.13, 0.12, { from: 0.18, to: 0.72 }).translate(-0.1, 0, 0);
  // --- Whole organs and small parts ---
  const paintAll = (hex) => () => C(hex);
  const eye = M4([make(ball(0.0175, 12), (p) => { // looks along -Z
    const a = -p.z / p.length(), r = Math.atan2(p.y, p.x);
    if (a > 0.955) return [0.004, 0.003, 0.003];
    if (a > 0.85) return lerp3(C(0x7a3d0c), C(0xd08a2c), fbm(r * 5 + 9, a * 30, 2)).map((v) => v * (a < 0.868 ? 0.3 : 1));
    return lerp3(C(0xf3ece2), C(0xa3161a), step(0.03, 0.008, Math.abs(fbm(p.x * 130, p.y * 130, p.z * 130) - 0.5)) * step(0.7, -0.4, a) + step(-0.75, -1, a));
  }), make(tube([V(0, 0, 0.015), V(0.003, -0.002, 0.03), V(-0.004, 0.003, 0.043), V(0.002, 0.009, 0.054)], 0.0034, 10, 6), paintAll(0xc98a7a)), strip(V(0, 0.004, 0.016), V(0, 1, 0), V(0, 0, 1), 0.024, 0.009)]);
  const enamel = (p) => lerp3(C(0xefe4c0), OLDBLOOD, step(0.55, 0.8, fbm(p.x * 90, p.y * 60, p.z * 90)) * 0.8), bone2 = bonePaint(0.5);
  const jawParts = [make(tube([V(-0.06, 0.05, 0.05), V(-0.056, 0.002, 0.026), V(-0.036, -0.014, -0.034), V(0, -0.017, -0.052), V(0.036, -0.014, -0.034), V(0.056, 0.002, 0.026), V(0.06, 0.05, 0.05)], 0.0115, 30, 8), bone2),
    make(tube([V(-0.045, -0.002, 0), V(-0.031, -0.004, -0.034), V(0, -0.005, -0.05), V(0.031, -0.004, -0.034), V(0.045, -0.002, 0)], 0.0095, 22, 7), (p) => lerp3(C(0xb4474c), C(0x7d1d24), fbm(p.x * 70, p.y * 70, p.z * 70))),
    make(ball(0.024, 7), (p) => lerp3(C(0xbb5a5e), C(0x7c2a30), fbm(p.x * 60, p.y * 60, p.z * 60)), (p) => { p.multiply(V(0.85, 0.36, 1.75)); p.y += 0.009 - p.z * p.z * 5; p.z -= 0.006; }, 16)]; // gums and a tongue
  for (let i = -5; i <= 5; i++) { const a = i * 0.27, fang = Math.abs(i) === 2, t = new THREE.ConeGeometry(fang ? 0.0064 : 0.0074, fang ? 0.028 : 0.0145, 6, 1); if (!fang) t.scale(1, 1, 0.75); jawParts.push(make(t.translate(Math.sin(a) * 0.043, fang ? 0.017 : 0.011, -0.003 - Math.cos(a) * 0.044), enamel)); }
  for (const s of [-1, 1]) jawParts.push(strip(V(s * 0.06, 0.045, 0.05), V(s, 0, 0), V(0, 1, 0), 0.045, 0.026), strip(V(s * 0.03, -0.02, -0.02), V(0, 0, 1), V(0, -1, 0), 0.04, 0.03));
  // A finger of a gorilla's blocky grey hand, bent, with its bone sticking out
  const grey = (p) => lerp3(C(0x5a5450), C(0x2c0a0a), step(0.02, -0.028, p.y) * 0.9 * (0.5 + fbm(p.x * 90, p.y * 90, p.z * 90)));
  const box = (w, h, d, y, z, tilt) => make(new THREE.BoxGeometry(w, h, d, 2, 3, 2).rotateX(tilt).translate(0, y, z), grey);
  const finger = M4([box(0.029, 0.05, 0.029, -0.005, 0, 0), box(0.026, 0.044, 0.026, 0.036, -0.011, -0.5), tornEnd(0.0145, 0.0145, { strips: 7, length: 0.02, deep: 0.004 }).rotateX(Math.PI).translate(0, -0.031, 0), longBone(0.034, 0.0045, true).rotateX(Math.PI).translate(0, -0.022, 0)]);
  const lump = (r, detail, a, b, n, shape) => make(ball(r, detail), (p) => lerp3(C(a), C(b), step(0.3, 0.7, fbm(p.x * n, p.y * n, p.z * n))), shape, 11);
  const kidney = M4([lump(0.031, 8, 0x6d1c1c, 0x3a0d0f, 45, (p) => { p.x *= 0.72; p.z *= 0.55; p.y *= 1.25; p.x -= 14 * (0.0012 - p.y * p.y) * step(-0.01, 0.02, p.x); }), make(tube([V(0.004, 0, 0), V(0.024, -0.004, 0.004), V(0.034, -0.026, 0)], 0.004, 8, 6), paintAll(0xc7886f)), make(tube([V(0.004, 0.006, 0), V(0.028, 0.012, 0)], 0.0045, 6, 6), paintAll(0x8f1b20))]);
  const fold = (p) => { const w = fbm(p.x * 34 + 5, p.y * 34, p.z * 34) * 9; return Math.abs(Math.sin(w * 2.6)); };
  const brain = make(ball(0.058, 17), (p) => lerp3(lerp3(C(0x7c1f24), C(0xd9a194), step(0.1, 0.6, fold(p))), C(0x9c1218), step(0.62, 0.8, fbm(p.x * 26, p.y * 26 + 7, p.z * 26)) * 0.7), (p) => {
    const f = fold(p), gap = step(0.012, 0, Math.abs(p.x)) * step(-0.02, 0.02, p.y);
    p.multiplyScalar(0.94 + 0.1 * step(0, 0.45, f)); p.x *= 0.95; p.y *= 0.82; p.z *= 1.18; p.y -= gap * 0.014;
    if (p.y < -0.018) p.y = -0.018 + (p.y + 0.018) * 0.55;
  }, 5);
  const coil = make(tube(Array.from({ length: 13 }, (_, i) => V(Math.sin(i * 1.5) * (0.034 + 0.012 * n3(i, 3, 1)), (n3(i * 2.3, 1, 5) - 0.5) * 0.045 + (i % 2) * 0.012, Math.cos(i * 1.17) * 0.05)), 0.0145, 84, 9), gutPaint, (p) => { p.multiplyScalar(1 + (n3(p.x * 80, p.y * 80, p.z * 80) - 0.5) * 0.14); }, 5);
  const tooth = make(new THREE.CylinderGeometry(0.0045, 0.0062, 0.013, 7, 2), enamel, (p) => { if (p.y > 0.005) p.multiply(V(0.8, 0.85, 0.8)); });
  const root = make(new THREE.ConeGeometry(0.0055, 0.018, 6, 1).rotateX(Math.PI).translate(0, -0.015, 0), (p) => lerp3(C(0xc9a878), OLDBLOOD, step(-0.008, -0.022, p.y)));
  const joint = M4(vertebra().concat([strip(V(0.012, 0, 0), V(1, 0, 0), V(0, 1, 0), 0.04, 0.014)]));
  return [
    [withSkin(slab, (p, n) => step(0.3, 0.7, n.y) * step(0.05, 0.035, Math.hypot(p.x, p.z))), 0.016],
    [withSkin(meat(0.042, 1.2, 0.75, 0.9, 3, 8)), 0.022],
    [withSkin(meat(0.026, 0.8, 0.7, 1.7, 9, 6)), 0.013],
    [withSkin(rag), 0.008],
    [withSkin(shard), 0.012, 0.115],
    [withSkin(ribs), 0.009],
    [withSkin(joint), 0.016],
    [withSkin(longBone(0.21, 0.0135, false).translate(0, -0.105, 0)), 0.02, 0.21],
    [withSkin(M4([spine(4, 0.16).translate(0, -0.04, 0), strip(V(0.01, 0.05, 0), V(1, 0, 0), V(0, 1, 0), 0.05, 0.018)])), 0.018, 0.13],
    [withSkin(eye), 0.017, 0, { most: 6, small: true, pops: true }],
    [withSkin(M4(jawParts)), 0.022, 0, { most: 3, dry: true }],
    [withSkin(finger), 0.013, 0, { most: 10, small: true }],
    [withSkin(liver()), 0.03, 0, { most: 3 }],
    [withSkin(M4([lung(1), make(tube([V(-0.016, 0.04, 0), V(-0.03, 0.066, 0), V(-0.028, 0.09, 0.004)], 0.0075, 8), paintAll(0xc9a79a))])), 0.045, 0, { most: 4 }],
    [withSkin(kidney), 0.019, 0, { most: 4, small: true }],
    [withSkin(brain), 0.044, 0, { most: 3 }],
    [withSkin(coil), 0.026, 0, { most: 5 }],
    [withSkin(M4([tooth, root])), 0.006, 0, { most: 16, small: true, dry: true }],
  ];
}

// ---------- A body torn open ----------
// The hole in the chest and in the side of the head: > 0 inside. x goes once around (front = 0.5), y up.
export const holeAt = {
  torso: (x, y) => { const dx = (x - 0.49) * 6.4, dy = (y - 0.52) * 2.3 + dx * 0.3; return 0.86 - Math.hypot(dx, dy) + (fbm(x * 26, y * 9, 1) - 0.5) * 0.9; },
  head: (x, y) => { const dx = (x - 0.6) * 6, dy = (y - 0.6) * 2.4 - dx * 0.4; return 0.72 - Math.hypot(dx, dy) + (fbm(x * 24, y * 9, 5) - 0.5) * 0.9; },
};
// Strips of flesh all around such a hole. surface(x, y) -> a point on the body.
export function holeRim(hole, surface, cx, cy) {
  const out = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.2832;
    let k = 0;
    while (k < 0.5 && hole(cx + Math.cos(a) * k * 0.45, cy + Math.sin(a) * k) > 0.05) k += 0.01;
    const x = cx + Math.cos(a) * k * 0.45, y = cy + Math.sin(a) * k, at = surface(x, y), mid = surface(cx, cy);
    const inn = mid.clone().sub(at).normalize(), out3 = V(at.x, 0, at.z).normalize();
    out.push(strip(at.addScaledVector(out3, -0.006), out3, inn, 0.012 + Math.random() * 0.022, 0.022 + Math.random() * 0.016));
  }
  return merge(out);
}
export { gutPaint, bonePaint, musclePaint, DARK, MUSCLE };
