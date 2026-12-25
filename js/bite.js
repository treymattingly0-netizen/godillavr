import * as THREE from 'three';
import { make, step, fbm, lerp3, musclePaint, MUSCLE } from './flesh.js?v=261225.0743.cce9';
import { SHAPES } from './avatar.js?v=261225.0743.cce9';

// Round holes that Red and Purple punch through a body, exactly where they hit, and arms cut through anywhere.
//
// A hole is { part: 0 chest or 1 head, o: a point on its middle line, d: which way that goes, r: how wide, k: 1, less while
// it heals }, seen from the part it's in. A shader leaves out the fur inside the holes, and a wall of cut flesh lines each.
// Used by avatar.js (still alive) and ragdoll.js (dead).

export const CHEST = 0, SKULL = 1, MOST = 3; // most holes in one body
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), STEPS = 8;

// They heal in steps, because every step needs a new wall.
export const sizeOf = (h) => h.r * Math.ceil(Math.max(0, Math.min(1, h.k ?? 1)) * STEPS) / STEPS;

// ---------- Shapes ----------
const solids = [];
// The flat sides of a chest or a head: [normal, how far out]. Both bulge outwards everywhere, so that's all there is to know.
function solid(part) {
  if (solids[part]) return solids[part];
  const p = SHAPES.barrel(part ? SHAPES.HEAD : SHAPES.TORSO).attributes.position, out = new Map(), a = V(), b = V(), c = V();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const n = V().crossVectors(b, c);
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    out.set([n.x, n.y, n.z].map((v) => v.toFixed(3)).join(), [n, n.dot(a)]);
  }
  return solids[part] = [...out.values()];
}
const outside = (part, p) => { let far = -9; for (const [n, d] of solid(part)) far = Math.max(far, n.dot(p) - d); return far; };
// Where a line goes in and comes out, or null
function through(part, o, d) {
  let from = -9, to = 9;
  for (const [n, c] of solid(part)) {
    const v = n.dot(d), h = c - n.dot(o);
    if (Math.abs(v) < 1e-7) { if (h < 0) return null; } else if (v > 0) to = Math.min(to, h / v); else from = Math.max(from, h / v);
  }
  return to - from > 1e-4 ? [from, to] : null;
}

// How much of an arm is still there: 0 nothing, 1 up to the elbow, 2 all of it
export const armLeft = (gone, cut) => (!gone ? 2 : gone === 1 ? (cut >= 1 && cut < 2 ? cut : 1) : cut > 0 && cut < 1 ? cut : 0);

const _p = V(), _q = new THREE.Quaternion(), _a = V(), _z = V();
const _at = new THREE.Vector3();
const inside = (group, at, out) => out.copy(at).sub(group.position).applyQuaternion(_q.copy(group.quaternion).invert());
// Which part of a gorilla a ball at `at` touches: { part } or { arm, cut: how far along (see armLeft) }, or null.
export function touched(avatar, at, radius) {
  const size = avatar.size ?? 1; at = _at.copy(at).divideScalar(size); // (in a giant's own measure, see Avatar.update)
  let best = null, near = radius / size;
  if (avatar.torso.position.distanceTo(at) > 14) return null;
  for (const [part, group] of [[CHEST, avatar.torso], [SKULL, avatar.head]]) { const d = outside(part, inside(group, at, _p)); if (d < near) { near = d; best = { part }; } }
  for (let i = 0; i < 2; i++) {
    const left = armLeft(avatar.gone[i], avatar.cut[i]), { upper, fore } = avatar.arms[i];
    for (const [k, m] of [[0, upper], [1, fore]]) {
      const some = Math.min(1, left - k);
      if (some <= 0 || !m.visible) continue;
      _z.set(0, 0, 1).applyQuaternion(m.quaternion);
      const t = Math.max(0, Math.min(some * m.scale.z, _a.subVectors(at, m.position).dot(_z))), d = _a.addScaledVector(_z, -t).length() - 0.066 * m.scale.x;
      if (d < near) { near = d; best = { arm: i, cut: k + Math.max(0.1, Math.min(0.9, t / m.scale.z)) }; }
    }
    if (left === 2 && avatar.handMeshes[i].visible) { const d = avatar.handMeshes[i].position.distanceTo(at) - 0.06; if (d < near) { near = d; best = { arm: i, cut: 1.9 }; } }
  }
  return best;
}

// A hole where a ball flying along `dir` met this part. most: how far from the middle it can be
export function holeAt(avatar, part, at, dir, r, most = 1) {
  const group = part ? avatar.head : avatar.torso, o = inside(group, _at.copy(at).divideScalar(avatar.size ?? 1), V()), d = dir.clone().normalize().applyQuaternion(_q.copy(group.quaternion).invert());
  o.addScaledVector(d, -o.dot(d)); // sideways from the middle
  const off = o.length();
  if (off > 0.001) o.setLength(Math.min(most, Math.max(0, off - 0.03))); // (well into the body, not just a scratch)
  for (const v of [o, d]) for (const x of ['x', 'y', 'z']) v[x] = Math.round(v[x] * 1000) / 1000; // (as others get it)
  return { part, o, d: d.normalize(), r, k: 1 };
}
const line = V();
// Did this hole take the shoulder on side i with it?
export const takesArm = (h, i) => h.part === CHEST && line.set(i ? 0.155 : -0.155, 0.1, 0).sub(h.o).cross(h.d).length() < h.r + 0.015;

// ---------- Looks ----------
export const noHoles = () => ({ o: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, d: { value: Array.from({ length: MOST }, () => V(0, 0, 1)) } });
export function setHoles(u, holes) {
  for (let i = 0; i < MOST; i++) { const h = holes[i]; if (h) { u.o.value[i].set(h.o.x, h.o.y, h.o.z, sizeOf(h)); u.d.value[i].copy(h.d); } else u.o.value[i].set(0, 0, 0, 0); }
}

function patched(material, key, uniforms, head, code) {
  const m = material.clone(), before = material.onBeforeCompile, old = material.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'varying vec3 vBite;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBite = position;');
    s.fragmentShader = `${head} varying vec3 vBite;\n` + s.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n{ ${code} }`);
  };
  m.customProgramCacheKey = () => key + '|' + old;
  return m;
}
const RIM = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.004, 0.004), 1.0 - smoothstep(wet * 0.7, wet, edge));';

// The same material with holes in it. u: see noHoles. wall: for the inside of the holes themselves
export const bitten = (material, u, wall = false) => patched(material, wall ? 'wall' : 'bite', { biteO: u.o, biteD: u.d }, `uniform vec4 biteO[${MOST}]; uniform vec3 biteD[${MOST}];`, `
  float edge = 9.0;
  for (int i = 0; i < ${MOST}; i++) if (biteO[i].w > 0.0) edge = min(edge, length(cross(vBite - biteO[i].xyz, biteD[i])) - biteO[i].w);
  ${wall ? 'if (edge < -0.004) discard;' : `if (edge < 0.0) discard;
  float wet = 0.016 + 0.009 * sin(vBite.x * 130.0) * sin(vBite.y * 110.0 + vBite.z * 90.0) + 0.006 * sin((vBite.x + vBite.y) * 290.0 + vBite.z * 170.0);
  ${RIM}`}`);

// An arm (one half: 0 to 1 along Z) that ends at `cut`
export const sliced = (material, cut) => patched(material, 'slice', { cut }, 'uniform float cut;', `
  float a = atan(vBite.y, vBite.x), edge = cut - vBite.z + 0.03 * sin(a * 5.0) + 0.02 * sin(a * 11.0 + 2.0);
  if (edge < 0.0) discard;
  float wet = 0.13 + 0.05 * sin(a * 9.0);
  ${RIM}`);

// The inside of a hole
export function holeWall(h) {
  const r = sizeOf(h), k = r / h.r, d = h.d, e = V(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize(), f = V().crossVectors(d, e);
  const spot = (a, out = _p) => out.copy(h.o).addScaledVector(e, Math.cos(a) * r).addScaledVector(f, Math.sin(a) * r), N = 96, M = 12, rows = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, is = !!through(h.part, spot(a), d), then = !!through(h.part, spot(b), d);
    rows.push(is ? a : null);
    if (is !== then) { let [p, q] = is ? [a, b] : [b, a]; for (let t = 0; t < 12; t++) { const m = (p + q) / 2; if (through(h.part, spot(m), d)) p = m; else q = m; } if (is) rows.push(p, null); else rows.push(p); }
  }
  const pos = [], index = [], col = [], c0 = V(), at = V();
  let last = -1;
  for (const a of rows) {
    const cut = a !== null && through(h.part, spot(a, c0), d);
    if (!cut) { last = -1; continue; }
    const first = pos.length / 3, half = (cut[1] - cut[0]) / 2, mid = (cut[1] + cut[0]) / 2;
    for (let j = 0; j <= M; j++) {
      const t = (j / M) * 2 - 1, u = Math.abs(t);
      at.copy(c0).addScaledVector(d, mid + t * half);
      const lump = fbm(at.x * 42 + 3, at.y * 42, at.z * 42), into = 0.026 * lump * step(1, 0.86, u) * k;
      pos.push(...at.clone().addScaledVector(e, Math.cos(a) * into).addScaledVector(f, Math.sin(a) * into));
      // Skin and fat at the edge, ribs (or skull) just under it, then muscle; the middle is dark.
      let c = lerp3(musclePaint(at), MUSCLE, 0.4);
      c = lerp3(c, lerp3([0.05, 0.002, 0.003], [0.2, 0.03, 0.035], step(0.45, 0.75, lump)), step(0.88, 0.45, u));
      const rib = h.part ? Math.abs(u - 0.84) / 0.07 : Math.hypot((((at.y + 0.21) % 0.052) - 0.026) / 0.0125, (u - 0.79) / (0.014 / Math.max(half, 0.03)));
      if (rib < 1.25) c = lerp3([0.8, 0.7, 0.5], [0.3, 0.02, 0.02], step(0.45, 0.2, rib) * 0.8 + step(0.95, 1.25, rib)); // bone, with marrow in it
      if (u > 0.93) c = lerp3([0.62, 0.36, 0.14], [0.3, 0.01, 0.01], step(0.3, 0.6, lump));
      col.push(...c);
      if (last >= 0 && j < M) { const p = last + j, q = first + j; index.push(p, q, p + 1, q, q + 1, p + 1); }
    }
    last = first;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  let n = 0;
  return make(g, () => [col[n++], col[n++], col[n++]], null, 14);
}

// ---------- For others (js/remote.js) ----------
// How far each arm is cut, and the holes: only sent by who has any
export function packBody(g) {
  if (!g || !(g.holes?.length || g.arms[0] || g.arms[1])) return [];
  return [0, 1].map((i) => armLeft(g.arms[i], g.cut?.[i])).concat(...(g.holes ?? []).map((h) => [h.part, ...h.o.toArray(), ...h.d.toArray(), sizeOf(h)])).map((v) => Math.round(v * 1000) / 1000);
}
export const readBody = (d) => ({
  cut: d.length ? d.slice(0, 2) : [0, 0],
  holes: Array.from({ length: Math.max(0, d.length - 2) / 8 }, (_, i) => { const h = d.slice(2 + i * 8, 10 + i * 8); return { part: h[0] ? SKULL : CHEST, o: V(h[1], h[2], h[3]), d: V(h[4], h[5], h[6]).normalize(), r: h[7], k: 1 }; }).filter((h) => h.r > 0.004 && h.d.lengthSq() > 0.5),
});
