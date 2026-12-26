import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0233.b5f9';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { slashSound } from './sfx.js?v=261226.0233.b5f9';
import { sharedFx } from './orbfx.js?v=261226.0233.b5f9';

// Cutting blocks: a slash slices one clean in two and the smaller piece falls off; Hollow Purple
// drills a tunnel right through. Hands and bodies feel the new shape (World.distanceTo).
//
// A cut block is its box, minus everything beyond some flat cuts, minus some tunnels:
//   flat   { x, y, z (which way it faces), c, ... }   gone where p·(x,y,z) > c
//   tunnel { x, y, z (which way it runs), o, r, ... } gone closer than r to that line
// Nothing is really remodelled: every surface (box, cut faces, tunnel walls) is drawn whole, and the
// graphics chip leaves out what the other cuts took away. After a while the block grows back.

const Q = CONFIG.hero.ruin, R = Math.random, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const MOST = 12, PIECES = 24, GRID = 12; // cuts per block, loose pieces at once, sample points per side

const CSG = `
uniform vec4 cutA[${MOST}], cutB[${MOST}]; uniform int cuts; uniform vec3 lo, hi;
varying vec3 vAt; varying float vOwn;
// Throws away what the cuts took. Returns how much this spot glows: x like hot metal, y purple.
vec2 carve(float now) {
  int own = int(floor(vOwn + 0.5)); vec2 glow = vec2(0.0);
  if (own >= 0 && (any(lessThan(vAt, lo - 0.0005)) || any(greaterThan(vAt, hi + 0.0005)))) discard;
  for (int i = 0; i < cuts; i++) {
    vec4 a = cutA[i], b = cutB[i]; bool tunnel = b.w < 0.0; float age = now - abs(b.w), d;
    if (tunnel) { vec3 q = vAt - a.xyz; d = a.w - length(q - b.xyz * dot(q, b.xyz)); } else d = dot(vAt, a.xyz) - a.w;
    if (i != own && d > 0.0) discard;
    float hot = i == own ? 0.55 * exp(-age * 1.5) : exp(d / 0.05) * exp(-age * 0.9);
    if (tunnel) glow.y += hot; else glow.x += hot;
  }
  return glow;
}`;
const VERT = (s, at) => s.replace('#include <common>', '#include <common>\nattribute float own; uniform vec3 mid; varying vec3 vAt; varying float vOwn;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvAt = position + mid; vOwn = own;${at}`);

const start = clock(), secs = () => 1 + (clock() - start) / 1000, time = { value: 1 };
function materials(color) {
  const u = { cutA: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, cutB: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, cuts: { value: 0 }, lo: { value: V() }, hi: { value: V() }, mid: { value: V() }, carveNow: time, grit: { value: sharedFx().noise } };
  const look = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  look.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERT(s.vertexShader, '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float carveNow; uniform sampler2D grit;${CSG}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 glow = carve(carveNow);
      if (vOwn > -0.5) { // the inside: rougher and a bit darker, with layers
        float n = texture2D(grit, vAt.xz * 0.9 + vAt.y * 0.31).r, m = texture2D(grit, vec2(vAt.x + vAt.z, vAt.y * 3.0) * 0.6).r;
        diffuseColor.rgb *= 0.42 + 0.55 * n * m * 2.0;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += mix(vec3(0.9, 0.05, 0.01), vec3(1.0, 0.62, 0.35), min(1.0, glow.x)) * glow.x * 1.6 + mix(vec3(0.32, 0.02, 0.85), vec3(0.95, 0.6, 1.0), min(1.0, glow.y * 0.8)) * glow.y * 1.7;`);
  };
  look.customProgramCacheKey = () => 'carve';
  const shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  shade.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERT(s.vertexShader, '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${CSG}`).replace('#include <map_fragment>', '#include <map_fragment>\ncarve(0.0);');
  };
  shade.customProgramCacheKey = () => 'carveShade';
  return { u, look, shade };
}

// Is this spot still there?
const solid = (cuts, p) => cuts.every((k) => (k.o ? distToLine(k, p) >= k.r : p.x * k.x + p.y * k.y + p.z * k.z <= k.c));
const distToLine = (k, p) => { const x = p.x - k.o.x, y = p.y - k.o.y, z = p.z - k.o.z, t = x * k.x + y * k.y + z * k.z; return Math.hypot(x - k.x * t, y - k.y * t, z - k.z * t); };

// A block (or a loose piece of one) with its cuts, as something to look at.
class Shape {
  constructor(scene, color) {
    this.scene = scene; this.mats = materials(color);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mats.look);
    this.mesh.customDepthMaterial = this.mats.shade; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  set(box, cuts, mid) {
    const { u } = this.mats, pos = [], nor = [], own = [];
    u.lo.value.copy(box.min); u.hi.value.copy(box.max); u.mid.value.copy(mid); u.cuts.value = cuts.length;
    cuts.forEach((k, i) => { u.cutA.value[i].set(...(k.o ? [k.o.x, k.o.y, k.o.z, k.r] : [k.x, k.y, k.z, k.c])); u.cutB.value[i].set(...(k.o ? [k.x, k.y, k.z, -k.at] : [0, 0, 0, k.at])); });
    // Triangles that face the right way whatever order the corners come in
    const e1 = V(), e2 = V(), tri = (i, a, b, c, na, nb, nc) => {
      if (e1.subVectors(b, a).cross(e2.subVectors(c, a)).dot(na) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
      for (const [p, n] of [[a, na], [b, nb], [c, nc]]) { pos.push(p.x - mid.x, p.y - mid.y, p.z - mid.z); nor.push(n.x, n.y, n.z); own.push(i); }
    };
    const quad = (i, at, x, y, n) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at.clone().addScaledVector(x, a).addScaledVector(y, b)); tri(i, c[0], c[1], c[2], n, n, n); tri(i, c[0], c[2], c[3], n, n, n); };
    const c = box.getCenter(V()), h = box.getSize(V()).multiplyScalar(0.5), far = h.length() + 0.05, A = [V(h.x), V(0, h.y), V(0, 0, h.z)];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) quad(-1, c.clone().addScaledVector(A[a], s), A[(a + 1) % 3], A[(a + 2) % 3], A[a].clone().normalize().multiplyScalar(s));
    cuts.forEach((k, i) => {
      const n = V(k.x, k.y, k.z), x = V(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize(), y = n.clone().cross(x);
      if (!k.o) { const away = k.c - c.dot(n); if (Math.abs(away) < far) quad(i, c.clone().addScaledVector(n, away), x.multiplyScalar(far), y.multiplyScalar(far), n); return; }
      if (k.r < 0.01) return;
      const at = k.o.clone().addScaledVector(n, c.clone().sub(k.o).dot(n)), N = 36, ring = Array.from({ length: N + 1 }, (_, j) => x.clone().multiplyScalar(Math.cos((j / N) * 6.28319)).addScaledVector(y, Math.sin((j / N) * 6.28319)));
      for (let j = 0; j < N; j++) {
        const [p, q] = [ring[j], ring[j + 1]], P = [-1, 1].map((s) => at.clone().addScaledVector(n, s * far).addScaledVector(p, k.r)), U = [-1, 1].map((s) => at.clone().addScaledVector(n, s * far).addScaledVector(q, k.r)), np = p.clone().negate(), nq = q.clone().negate();
        tri(i, P[0], P[1], U[1], np, np, nq); tri(i, P[0], U[1], U[0], np, nq, nq);
      }
    });
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['own', own, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    this.mesh.position.copy(mid);
    return this;
  }

  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mats.look.dispose(); this.mats.shade.dispose(); }
}

export class Carver {
  // ruin: for rocks, shattering what's left, and wiping marks off what's gone
  constructor(scene, world, ruin) {
    Object.assign(this, { scene, world, ruin });
    this.cut = new Map(); // box -> { shape, at }
    this.pieces = [];     // { shape, pos, q, vel, spin, points, k2, start, calm, still, hits }
    this._n = V(); this._p = V(); this._r = V(); this._v = V(); this._dq = new THREE.Quaternion(); this._t = V();
  }

  // For the graphics chip to prepare (see Gore.warmUp)
  sample() { const b = new THREE.Box3(V(), V(1, 1, 1)); return new Shape(this.scene, 0xffffff).set(b, [{ x: 1, y: 0, z: 0, c: 0.5, at: 1 }], V()).mesh; }

  // Points spread evenly through what's left of a block
  _points(box, cuts) {
    const out = [], s = box.getSize(V());
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) for (let k = 0; k < GRID; k++) {
      const p = V(box.min.x + ((i + 0.5) / GRID) * s.x, box.min.y + ((j + 0.5) / GRID) * s.y, box.min.z + ((k + 0.5) / GRID) * s.z);
      if (solid(cuts, p)) out.push(p);
    }
    return out;
  }

  // Slice a block along a flat cut through `at`. way: where the slash was going. True if it was cut.
  slice(box, at, normal, way) {
    if (!box.breakable || !this.world.boxes.includes(box)) return false;
    const cuts = box.cuts ?? [], c = at.dot(normal), all = this._points(box, cuts), over = all.filter((p) => p.dot(normal) > c), few = all.length * 0.012;
    if (over.length < few || all.length - over.length < few) return false; // hardly touches it
    // The smaller side comes off.
    const flip = over.length * 2 > all.length ? -1 : 1, off = flip > 0 ? over : all.filter((p) => p.dot(normal) <= c), k = { x: normal.x * flip, y: normal.y * flip, z: normal.z * flip, c: c * flip, at: secs() };
    if (cuts.length < MOST) this._piece(box, [...cuts, { x: -k.x, y: -k.y, z: -k.z, c: -k.c, at: k.at }], off, V(k.x, k.y, k.z), way);
    this._add(box, k, all.length - off.length, way);
    slashSound('slice', at);
    return true;
  }

  // Drill a tunnel along a line. True if it hit anything.
  drill(box, o, dir, r) {
    if (!box.breakable || !this.world.boxes.includes(box)) return false;
    const k = { x: dir.x, y: dir.y, z: dir.z, o: o.clone(), r, full: r, at: secs() }, all = this._points(box, box.cuts ?? []), left = all.filter((p) => distToLine(k, p) >= r);
    if (left.length === all.length) return false;
    for (let i = 0; i < 12; i++) { const p = all[Math.floor(R() * all.length)]; if (distToLine(k, p) < r) this.ruin.rock(p, V((R() - 0.5) * 4, 1 + R() * 3, (R() - 0.5) * 4).addScaledVector(dir, 3 + R() * 6), 0.05 + R() * 0.13, box.mesh.material.color); }
    this._add(box, k, left.length, dir);
    slashSound('drill', o);
    return true;
  }

  _add(box, k, left, way) {
    if (left < GRID ** 3 * 0.09 || (box.cuts?.length ?? 0) >= MOST) { this.ruin.shatter(box, way); return; } // too little left to stand
    (box.cuts ??= []).push(k);
    let c = this.cut.get(box);
    if (!c) this.cut.set(box, c = { shape: new Shape(this.scene, box.mesh.material.color), at: 0 });
    c.at = clock();
    box.mesh.visible = false;
    c.shape.set(box, box.cuts, box.getCenter(V()));
    const p = this._p, b = box, e = 0.05;
    this.ruin.clearMarks((x, y, z) => x > b.min.x - e && x < b.max.x + e && y > b.min.y - e && y < b.max.y + e && z > b.min.z - e && z < b.max.z + e && this.world.distanceTo(p.set(x, y, z), b, null) > 0.04);
  }

  // Whole again (or about to be shattered)
  restore(box) {
    this.cut.get(box)?.shape.dispose(); this.cut.delete(box);
    box.cuts = null; box.mesh.visible = true;
  }

  // The piece that comes off: it slides, tips over and tumbles down.
  _piece(box, cuts, points, out, way) {
    if (points.length < 4) return;
    if (this.pieces.length >= PIECES) this.pieces.shift().shape.dispose();
    const mid = points.reduce((a, p) => a.add(p), V()).divideScalar(points.length), cell = 1 + 0.9 / GRID;
    let k2 = 0; for (const p of points) k2 += p.distanceToSquared(mid) / points.length;
    // Its outermost points in many directions stand for its shape when it hits things.
    const ends = new Set();
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) ends.add(points.reduce((a, p) => ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z > 1e-9 ? p : a)));
    const shape = new Shape(this.scene, box.mesh.material.color).set(box, cuts, mid);
    this.pieces.push({ size: Math.max(...points.map((p) => p.distanceTo(mid))), shape, pos: mid.clone().addScaledVector(out, 0.03), q: new THREE.Quaternion(), vel: out.clone().multiplyScalar(1.5).addScaledVector(way, 1.1), spin: V(0, 1, 0).cross(out).multiplyScalar(1.1).add(V((R() - 0.5) * 0.4, (R() - 0.5) * 0.4, (R() - 0.5) * 0.4)), points: [...ends].map((p) => p.clone().sub(mid).multiplyScalar(cell)), k2: Math.max(0.004, k2), start: clock(), calm: 0, still: false, hits: 0, age: 0 });
  }

  // In someone's hand (js/hold.js), and let go again
  carry(b, pos, quat) { b.pos.copy(pos); b.q.copy(quat); b.start = clock(); b.shape.mesh.position.copy(pos); b.shape.mesh.quaternion.copy(quat); b.shape.mesh.scale.setScalar(1); }
  toss(b, v, w) { b.held = b.still = false; b.vel.copy(v); b.spin.copy(w).clampLength(0, 12); b.calm = b.hits = 0; b.age = 1; }

  _step(b, h) {
    const n = this._n, P = this._p, r = this._r, v = this._v, t = this._t;
    b.vel.y -= 9.8 * h; b.age += h;
    const rub = Math.min(0.55, 0.04 + Math.max(0, b.age - 0.9) * 0.5); // freshly cut faces are slick, so it slides off instead of balancing
    b.pos.addScaledVector(b.vel, h);
    const w = b.spin.length();
    if (w > 1e-5) b.q.premultiply(this._dq.setFromAxisAngle(t.copy(b.spin).divideScalar(w), w * h)).normalize();
    let touching = 0;
    for (const p of b.points) {
      r.copy(p).applyQuaternion(b.q); P.addVectors(b.pos, r);
      const d = this.world.signedDistance(P, n);
      if (d > 0) continue;
      touching++;
      b.pos.addScaledVector(n, Math.min(0.05, -d * 0.35));
      v.copy(b.spin).cross(r).add(b.vel);
      const into = v.dot(n);
      if (into >= 0) continue;
      if (into < -2 && b.hits < 3) { b.hits++; slashSound('crash', P); }
      const push = (dir, j) => { b.vel.addScaledVector(dir, j); b.spin.addScaledVector(t.copy(r).cross(dir), j / b.k2); }, give = (dir) => 1 / (1 + t.copy(r).cross(dir).lengthSq() / b.k2);
      const j = -into * (into < -1.5 ? 1.15 : 1) * give(n);
      push(n, j);
      v.addScaledVector(n, -into); // rubbing
      const slide = v.length();
      if (slide > 1e-4) { v.divideScalar(-slide); push(v, Math.min(rub * j, slide * give(v))); }
    }
    if (touching) { b.vel.multiplyScalar(0.995); b.spin.multiplyScalar(0.97); }
    b.calm = touching && b.age > 1.5 && b.vel.lengthSq() + b.spin.lengthSq() * b.k2 < 0.05 ? b.calm + h : 0;
    if (b.calm > 0.5) b.still = true;
  }

  update(dt) {
    time.value = secs();
    const now = clock();
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const b = this.pieces[i];
      if (b.held) continue;
      const left = Q.stay * 0.8 - (now - b.start) / 1000;
      if (left <= 0 || b.pos.y < -20) { b.shape.dispose(); this.pieces.splice(i, 1); continue; }
      if (!b.still) for (let k = 0, n = Math.max(1, Math.round(dt * 90)); k < n && !b.still; k++) this._step(b, dt / n);
      b.shape.mesh.position.copy(b.pos); b.shape.mesh.quaternion.copy(b.q); b.shape.mesh.scale.setScalar(Math.min(1, left / 1.2));
    }
    // Growing back: flat cuts move out of the block, tunnels close.
    for (const [box, c] of this.cut) {
      const u = ((now - c.at) / 1000 - Q.stay) / Q.close;
      if (u <= 0) continue;
      if (u >= 1) { this.restore(box); continue; }
      const mid = box.getCenter(V()), h = box.getSize(V()).multiplyScalar(0.5);
      for (const k of box.cuts) if (k.o) k.r = k.full * (1 - u); else { k.from ??= k.c; k.c = k.from + (mid.x * k.x + mid.y * k.y + mid.z * k.z + Math.abs(h.x * k.x) + Math.abs(h.y * k.y) + Math.abs(h.z * k.z) - k.from) * u; }
      c.shape.set(box, box.cuts, mid);
    }
  }

  // Wild cuts through every block in a box around `at`, the same on every device (barrage and shrine).
  // seed: any number they agree on.
  shred(at, half, seed) {
    let s = Math.abs(Math.sin(seed) * 43758.5) % 1;
    const rnd = () => (s = (s * 7919.13 + 0.371) % 1);
    for (const b of [...this.world.boxes]) if (b.breakable && Math.abs(b.min.x + b.max.x - 2 * at.x) < b.max.x - b.min.x + 2 * half.x && Math.abs(b.min.y + b.max.y - 2 * at.y) < b.max.y - b.min.y + 2 * half.y && Math.abs(b.min.z + b.max.z - 2 * at.z) < b.max.z - b.min.z + 2 * half.z) {
      const p = V(), n = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      for (const a of 'xyz') { const lo = Math.max(b.min[a], at[a] - half[a]), hi = Math.min(b.max[a], at[a] + half[a]); p[a] = lo + (0.15 + 0.7 * rnd()) * (hi - lo); }
      this.slice(b, p, n, V(rnd() - 0.5, 0, rnd() - 0.5).normalize());
    }
  }
}
