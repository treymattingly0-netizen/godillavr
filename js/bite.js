import * as THREE from 'three';
import { make, step, fbm, lerp3, mix, musclePaint, MUSCLE } from './flesh.js?v=261223.0509.4489';

// The clean round hole that Red and Purple punch through a body: one side of the chest is simply gone, with the
// shoulder and the arm that hung on it. It goes from front to back: a shader leaves the fur out inside a circle, and
// a wall of cut flesh and ribs lines it. Used by avatar.js (still alive) and ragdoll.js (dead).

const X = 0.142, Y = 0.05, SIZE = 0.142, STEPS = 8;

// The circle on side 0 (left) / 1 (right), for the shader. k: 1 whole, smaller while it heals
export const biteAt = (side, k = 1) => new THREE.Vector3(side ? X : -X, Y, SIZE * k);
// Holes heal in steps: every step has its own wall.
export const biteStep = (k) => Math.ceil(Math.max(0, Math.min(1, k)) * STEPS) / STEPS;

// The same material with the hole in it. where: { value: biteAt(...) }
export function bitten(material, where) {
  const m = material.clone(), before = material.onBeforeCompile, key = material.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    s.uniforms.bite = where;
    s.vertexShader = 'varying vec3 vBite;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBite = position;');
    s.fragmentShader = 'uniform vec3 bite; varying vec3 vBite;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  {
    vec2 away = vBite.xy - bite.xy;
    float edge = length(away) - bite.z, a = atan(away.y, away.x);
    if (edge < 0.0) discard;
    float wet = 0.016 + 0.007 * sin(a * 17.0 + vBite.z * 40.0) + 0.006 * sin(a * 41.0) + max(0.0, -away.y) * 0.12 * (0.5 + 0.5 * sin(vBite.x * 260.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.004, 0.004), 1.0 - smoothstep(wet * 0.7, wet, edge));
  }`);
  };
  m.customProgramCacheKey = () => 'bite|' + key;
  return m;
}

const walls = new Map();
// The inside of the hole. shapes: SHAPES from avatar.js, size: see woundShapes
export function biteWall(side, k, { TORSO, BODY }, size) {
  const id = side + ':' + k;
  if (walls.has(id)) return walls.get(id);
  const at = biteAt(side, k), y0 = TORSO[0][0], y1 = TORSO.at(-1)[0], front = BODY.filter((p) => p[0] >= 0 && p[1] < 0).map(([x, z]) => [x, -z]);
  // Half the depth of the body at this place, or 0 outside it
  const deep = (x, y) => {
    if (y <= y0 || y >= y1) return 0;
    const [w, d] = size(y), u = Math.abs(x) / w;
    for (let i = 0; i + 1 < front.length; i++) { const [a, b] = [front[i], front[i + 1]]; if (u <= b[0]) return d * mix(a[1], b[1], (u - a[0]) / (b[0] - a[0])); }
    return 0;
  };
  const spot = (a) => [at.x + Math.cos(a) * at.z, at.y + Math.sin(a) * at.z], N = 180, M = 18, pos = [], index = [], col = [];
  const rows = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, is = deep(...spot(a)) > 0, then = deep(...spot(b)) > 0;
    if (is) rows.push(a); else rows.push(null);
    if (is !== then) { let [p, q] = is ? [a, b] : [b, a]; for (let t = 0; t < 12; t++) { const m = (p + q) / 2; if (deep(...spot(m)) > 0) p = m; else q = m; } if (is) rows.push(p, null); else rows.push(p); }
  }
  let last = -1;
  for (const a of rows) {
    if (a === null) { last = -1; continue; }
    const [x, y] = spot(a), z = deep(x, y), first = pos.length / 3;
    for (let j = 0; j <= M; j++) {
      const t = (j / M) * 2 - 1, u = Math.abs(t), lump = fbm(x * 42 + 3, y * 42, t * z * 42), into = 0.026 * lump * step(1, 0.86, u) * k;
      pos.push(x + Math.cos(a) * into, y + Math.sin(a) * into, t * z);
      // Skin and fat at the edge, ribs just under it, then muscle; the middle is dark, with lung in it.
      let c = lerp3(musclePaint(new THREE.Vector3(x, y, t * z)), MUSCLE, 0.4);
      c = lerp3(c, lerp3([0.05, 0.002, 0.003], [0.2, 0.03, 0.035], step(0.45, 0.75, lump)), step(0.88, 0.45, u));
      const rib = Math.hypot((((y + 0.21) % 0.052) - 0.026) / 0.0125, (u - 0.79) / (0.014 / Math.max(z, 0.03)));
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
  make(g, () => [col[n++], col[n++], col[n++]], null, 14);
  g.userData.shared = true;
  walls.set(id, g);
  return g;
}
