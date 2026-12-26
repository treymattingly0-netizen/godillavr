import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0252.a811';
import { CONFIG } from './config.js?v=261226.0252.a811';
import { Carver } from './carve.js?v=261226.0252.a811';
import { sharedFx } from './orbfx.js?v=261226.0252.a811';

// Destruction: real holes in the ground (you can climb into them), blocks that shatter, flying
// rocks and slabs of earth pushed up around the edge. After a while the ground closes and the
// blocks grow back. js/hero.js decides where; the shape of a hole for hands and bodies is in
// World.distanceTo (js/world.js).

const Q = CONFIG.hero.ruin, R = Math.random, UP = new THREE.Vector3(0, 1, 0);
const TILE = 2, FINE = 8, HALF = 50; // squares of ground in metres, steps per square, squares from the middle to the edge
const CRACKS = 1.85; // cracks reach this many times the size of the hole
const V = () => new THREE.Vector3();
const EARTH = [0x4a2f1b, 0x5d3d24, 0x3b3530, 0x6b6257, 0x4f4a45];

// Distance to the edge between random cells, which looks like cracked earth. Repeats without a seam.
function crackTexture() {
  const N = 256, C = 9, px = new Uint8Array(N * N * 4), pts = Array.from({ length: C * C }, () => [R(), R()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = (x / N) * C, fy = (y / N) * C, cx = Math.floor(fx), cy = Math.floor(fy);
    let a = 9, b = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const p = pts[((cy + j + C) % C) * C + ((cx + i + C) % C)], d = Math.hypot(cx + i + p[0] - fx, cy + j + p[1] - fy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    px.fill(Math.min(255, (b - a) * 300), (y * N + x) * 4, (y * N + x) * 4 + 4);
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// The ground around holes: grass, cracked near the edge, then earth, then rock.
function groundMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1 }), cells = { value: crackTexture() }, noise = { value: sharedFx().noise };
  m.onBeforeCompile = (s) => {
    s.uniforms.cells = cells; s.uniforms.noiseMap = noise;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 hole; varying vec2 vHole; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHole = hole; vAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D cells, noiseMap; varying vec2 vHole; varying vec3 vAt;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 q = vAt.xz + vec2(vAt.y * 0.7);
        float n = texture2D(noiseMap, q * 0.37).r, big = texture2D(cells, q * 0.13).r, small = texture2D(cells, q * 0.41 + 0.3).r;
        float in_ = smoothstep(1.03, 0.96, vHole.x + (n - 0.5) * 0.16) * min(1.0, vHole.y * 5.0);
        float w = max(0.0, ${CRACKS.toFixed(2)} - vHole.x) * 0.3 * vHole.y;
        float crack = 1.0 - smoothstep(w * 0.45, w + 0.01, big), fine = 1.0 - smoothstep(w * 0.2, w * 0.6 + 0.01, small);
        vec3 earth = mix(vec3(0.075, 0.038, 0.018), vec3(0.2, 0.115, 0.06), n);
        earth = mix(earth, vec3(0.1, 0.09, 0.082) * (0.6 + n), smoothstep(-0.45, -1.2, vAt.y + (n - 0.5) * 0.8) * 0.85);
        // Broken plates of different heights, rubble between them, a few deep cracks
        float plate = texture2D(cells, q * 0.057 + 0.6).r, dust = texture2D(noiseMap, q * 1.3).r, wide = texture2D(noiseMap, q * 0.09 + 0.2).r;
        earth *= mix(1.0, mix(0.3, 1.0, smoothstep(0.02, 0.2, small)), smoothstep(0.42, 0.62, wide)) * mix(0.18, 1.0, smoothstep(0.01, 0.1, big)) * mix(0.55, 1.25, plate) * (0.55 + 0.9 * dust);
        vec3 top = mix(diffuseColor.rgb, vec3(0.09, 0.06, 0.03), max(0.0, 1.35 - vHole.x) * 1.4 * n * vHole.y);
        top = mix(top, vec3(0.008, 0.005, 0.003), max(crack, fine * 0.7));
        diffuseColor.rgb = mix(top, earth, in_);
      }`);
  };
  return m;
}

// A lump of rock with flat faces, about 1 m across.
function rockGeo() {
  const g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(3)).join();
    if (!seen.has(k)) seen.set(k, 0.72 + R() * 0.5);
    const s = seen.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.85, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

// A broken-off slab of ground, 1 m long: grass on top, earth below.
function slabGeo(grass) {
  const n = 7, rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, r = 0.38 + R() * 0.17; return [Math.cos(a) * r, Math.sin(a) * r * 0.8]; });
  const pos = [], col = [], e = new THREE.Color(0x4a2f1b), t = (c, ...ps) => { for (const p of ps) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let i = 0; i < n; i++) {
    const [a, b] = [rim[i], rim[(i + 1) % n]], A = [a[0], 0, a[1]], B = [b[0], 0, b[1]], C = [a[0] * 0.75, -0.3, a[1] * 0.75], D = [b[0] * 0.75, -0.3, b[1] * 0.75];
    t(grass, [0, 0.01, 0], B, A); t(e, A, B, C); t(e, B, D, C); t(e, C, D, [0, -0.42, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const ROCKS = 220, SLABS = 90;
export class Ruin {
  // clearMarks(gone(x, y, z)): wipe blood and other marks off places that no longer exist
  constructor(scene, world, clearMarks) {
    this.scene = scene; this.world = world; this.clearMarks = clearMarks;
    this.pits = world.pits;  // { x, z, r, depth, born, s: how open 0-1, R, h }, and for a trench { dx, dz, len }
    this.carver = new Carver(scene, world, this);
    this.broken = [];        // blocks: { box, at }
    const ground = this.ground = world.ground.mesh;
    this.whole = ground.geometry;
    this.patch = new THREE.Mesh(new THREE.BufferGeometry(), groundMaterial(ground.material.map));
    this.patch.receiveShadow = true; this.patch.frustumCulled = false; this.patch.visible = false;
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < n; i++) m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); scene.add(m); return m; };
    this.rockMesh = inst(rockGeo(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), ROCKS);
    this.rockMesh.setColorAt(0, new THREE.Color());
    this.slabMesh = inst(slabGeo(new THREE.Color(0x6aa84f)), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, vertexColors: true }), SLABS);
    this.rocks = new Array(ROCKS).fill(null); this.slabs = new Array(SLABS).fill(null); this._rock = this._slab = 0;
    scene.add(this.patch);
    this._setPatch([], []); // (something to prepare)
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = V(); this._n = V(); this._s = V(); this._c = new THREE.Color();
    this.warm = 0;
  }

  // Keep holes away from things that can't break (the computer, the gorilla machine), or they'd float.
  _room(x, z, r) {
    for (const b of this.world.boxes) if (b !== this.world.ground && !b.breakable) r = Math.min(r, Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z)) - 0.3);
    return Math.min(r, 97 - Math.max(Math.abs(x), Math.abs(z)));
  }

  // list: [{ x, z, r, depth }]. Returns the holes that were made.
  dig(list) {
    const now = clock(), made = [];
    for (const { x, z, r: want, depth } of list) {
      const r = this._room(x, z, want);
      if (r < 0.3 || this.pits.length >= Q.most) continue;
      const p = { x, z, r, depth: depth * Math.min(1, r / want), born: now, s: 1 };
      this._shape(p); this.pits.push(p); made.push(p);
    }
    if (!made.length) return made;
    this._rebuild();
    this.clearMarks((px, py, pz) => py < 0.06 && made.some((p) => Math.hypot(px - p.x, pz - p.z) < p.r));
    return made;
  }

  // A trench that starts here and grows with `extend`. null if there's no room.
  trench(x, z, dx, dz, r, depth) {
    if (this._room(x, z, r) < r || this.pits.length >= Q.most) return null;
    const p = { x, z, dx, dz, len: 0, r, depth, born: clock(), s: 1 };
    this._shape(p); this.pits.push(p); this.dirty = true;
    return p;
  }

  extend(p, len) {
    const from = p.len; p.len = len; p.born = clock(); this.dirty = true;
    this.clearMarks((x, y, z) => { if (y > 0.06) return false; const k = (x - p.x) * p.dx + (z - p.z) * p.dz; return k > from - p.r && k < len + p.r && Math.abs((x - p.x) * p.dz - (z - p.z) * p.dx) < p.r; });
  }

  // From (x, z) to the nearest point of the middle line of a hole
  _to(p, x, z) {
    const k = p.len ? Math.max(0, Math.min(p.len, (x - p.x) * p.dx + (z - p.z) * p.dz)) : 0;
    return [x - p.x - (p.dx ?? 0) * k, z - p.z - (p.dz ?? 0) * k];
  }

  // A hole is where a big ball cuts the ground: its middle is h above ground, its radius R.
  _shape(p) { const d = Math.max(0.004, p.depth * p.s); p.R = (p.r * p.r + d * d) / (2 * d); p.h = p.R - d; }

  // Shatter a block. dir: which way the pieces fly.
  shatter(box, dir) {
    const i = this.world.boxes.indexOf(box);
    if (i < 0 || !box.breakable) return;
    this.carver.restore(box);
    this.world.boxes.splice(i, 1);
    box.mesh.visible = false;
    this.broken.push({ box, at: clock() });
    const size = box.getSize(V()), n = Math.round(Math.min(46, 14 + size.x * size.y * size.z * 3)), big = Math.min(0.75, Math.cbrt((size.x * size.y * size.z) / n) * 1.5), p = V(), v = V();
    for (let k = 0; k < n; k++) {
      p.set(R(), R(), R()).multiply(size).add(box.min);
      v.set((R() - 0.5) * 5, 1 + R() * 5, (R() - 0.5) * 5).addScaledVector(dir, 3 + R() * 8);
      this.rock(p, v, big * (0.4 + R() * 0.8), box.mesh.material.color);
    }
    const e = 0.06;
    this.clearMarks((x, y, z) => x > box.min.x - e && x < box.max.x + e && y > Math.max(0.02, box.min.y - e) && y < box.max.y + e && z > box.min.z - e && z < box.max.z + e);
  }

  // Its whole flight (and up to two bounces) is worked out now.
  _flight(at, v, size) {
    const p = this._p.copy(at), w = this._s.copy(v), n = this._n, hops = [], dt = 0.035;
    let t = 0;
    for (let hop = 0; hop < 3; hop++) {
      hops.push({ t, x: p.x, y: p.y, z: p.z, vx: w.x, vy: w.y, vz: w.z });
      let hit = false;
      for (let k = 0; k < 110 && !hit; k++) {
        t += dt; w.y -= 9.8 * dt; p.addScaledVector(w, dt);
        const d = this.world.signedDistance(p, n);
        if (d < size * 0.3) { p.addScaledVector(n, size * 0.3 - d); hit = k > 0 || w.y < 0; }
      }
      if (!hit) break;
      const into = w.dot(n);
      if (into < 0) w.addScaledVector(n, -into * 1.28).multiplyScalar(0.55);
      if (w.lengthSq() < 0.6) break;
    }
    return { start: clock(), hops, end: t, x: p.x, y: p.y, z: p.z, size, axis: V().set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), spin: (R() - 0.5) * 16, still: false, at: at.clone(), quat: new THREE.Quaternion(), from: null };
  }

  // Throw a rock. Returns which one it is.
  rock(at, v, size, color = null) {
    for (let k = 0; k < 4 && this.rocks[this._rock]?.held; k++) this._rock = (this._rock + 1) % ROCKS;
    const i = this._rock; this._rock = (i + 1) % ROCKS;
    this.rocks[i] = this._flight(at, v, size);
    this.rockMesh.setColorAt(i, color ? this._c.copy(color).multiplyScalar(0.7 + R() * 0.4) : this._c.setHex(EARTH[Math.floor(R() * EARTH.length)]));
    this.rockMesh.instanceColor.needsUpdate = true;
    return i;
  }

  // In someone's hand (js/hold.js), and thrown again
  carryRock(i, pos, quat) {
    const r = this.rocks[i];
    r.at.copy(pos); r.quat.copy(quat);
    this.rockMesh.setMatrixAt(i, this._m.compose(pos, quat, this._s.setScalar(r.size))); this.rockMesh.instanceMatrix.needsUpdate = true; this.rockMesh.visible = true;
  }
  tossRock(i, v) { const r = this.rocks[i]; return this.rocks[i] = Object.assign(this._flight(r.at, v, r.size), { from: r.quat }); }

  // A slab of ground pushed up at (x, z), leaning away from (cx, cz).
  slab(x, z, cx, cz, size, lean) {
    if (this._room(x, z, 1) < size * 0.5) return;
    const i = this._slab; this._slab = (i + 1) % SLABS;
    const out = V().set(x - cx, 0, z - cz).normalize(), q = new THREE.Quaternion().setFromAxisAngle(V().set(out.z, 0, -out.x), -lean);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, R() * 6.283));
    this.slabs[i] = { start: clock(), x, z, size, q, y: size * (0.16 + Math.sin(lean) * 0.2), wait: R() * 0.08, still: false };
  }

  // How deep the ground is here (0 or less), and { x: distance from the middle of the nearest hole, 1 = its edge; y: how open that is }
  _height(x, z, out, n) {
    let y = 0; out.x = 9; out.y = 0; n.set(0, 1, 0);
    for (const c of this.pits) {
      const [dx, dz] = this._to(c, x, z), d2 = dx * dx + dz * dz, rho = Math.sqrt(d2) / c.r;
      if (rho > CRACKS) continue;
      if (rho < out.x) { out.x = rho; out.y = c.s; }
      if (rho >= 1) continue;
      const h = c.h - Math.sqrt(c.R * c.R - d2);
      if (h < y) { y = h; n.set(-dx, c.h - h, -dz).divideScalar(c.R); }
    }
    return y;
  }

  // Swap the squares around holes for finely divided ones, and cut them out of the big flat ground.
  _rebuild() {
    const tiles = new Set();
    let x0 = 99, x1 = -99, z0 = 99, z1 = -99;
    for (const p of this.pits) {
      const reach = p.r * CRACKS, ex = (p.dx ?? 0) * (p.len ?? 0), ez = (p.dz ?? 0) * (p.len ?? 0), lo = (v, e) => Math.max(-HALF, Math.floor((v + Math.min(0, e) - reach) / TILE)), hi = (v, e) => Math.min(HALF - 1, Math.floor((v + Math.max(0, e) + reach) / TILE));
      for (let i = lo(p.x, ex); i <= hi(p.x, ex); i++) for (let j = lo(p.z, ez); j <= hi(p.z, ez); j++) {
        if (Math.hypot(...this._to(p, (i + 0.5) * TILE, (j + 0.5) * TILE)) > reach + TILE * 0.71) continue;
        tiles.add(i * 1000 + j); x0 = Math.min(x0, i); x1 = Math.max(x1, i); z0 = Math.min(z0, j); z1 = Math.max(z1, j);
      }
    }
    const open = tiles.size > 0;
    if (!open) { if (this.ground.geometry !== this.whole) this.ground.geometry.dispose(); this.ground.geometry = this.whole; this.patch.visible = false; return; }
    // What's left of the big ground: four strips around, and the rows in between
    const rects = [[-HALF, HALF, -HALF, z0], [-HALF, HALF, z1 + 1, HALF], [-HALF, x0, z0, z1 + 1], [x1 + 1, HALF, z0, z1 + 1]];
    for (let j = z0; j <= z1; j++) for (let i = x0, from = null; i <= x1 + 1; i++) {
      const flat = i <= x1 && !tiles.has(i * 1000 + j);
      if (flat && from === null) from = i;
      if (!flat && from !== null) { rects.push([from, i, j, j + 1]); from = null; }
    }
    const pos = [], uv = [], nor = [], index = [];
    for (const [a, b, c, d] of rects) {
      if (b <= a || d <= c) continue;
      const o = pos.length / 3;
      for (const [x, z] of [[a, c], [a, d], [b, d], [b, c]]) { pos.push(x * TILE, 0, z * TILE); uv.push(x / (2 * HALF), -z / (2 * HALF)); nor.push(0, 1, 0); }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(index);
    if (this.ground.geometry !== this.whole) this.ground.geometry.dispose();
    this.ground.geometry = g.translate(-this.ground.position.x, -this.ground.position.y, -this.ground.position.z);

    const at = [], idx = [], W = FINE + 1;
    for (const k of tiles) {
      const i = Math.round(k / 1000), j = k - i * 1000, o = at.length / 2;
      for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) at.push((i + a / FINE) * TILE, (j + b / FINE) * TILE);
      for (let b = 0; b < FINE; b++) for (let a = 0; a < FINE; a++) { const q = o + b * W + a; idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
    }
    this._setPatch(at, idx);
    this.patch.visible = true;
  }

  _setPatch(at, idx) {
    const n = Math.max(3, at.length / 2), g = new THREE.BufferGeometry(), attr = (name, size) => { const a = new THREE.BufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = at;
    const P = attr('position', 3), U = attr('uv', 2); attr('normal', 3); attr('hole', 2);
    for (let i = 0; i < at.length / 2; i++) { P.setXYZ(i, at[i * 2], 0, at[i * 2 + 1]); U.setXY(i, at[i * 2] / (2 * HALF * TILE), -at[i * 2 + 1] / (2 * HALF * TILE)); }
    g.setIndex(idx.length ? idx : [0, 1, 2]);
    this.patch.geometry.dispose(); this.patch.geometry = g;
    this._lift();
  }

  // Put every point of the fine ground at its depth (also while a hole is closing).
  _lift() {
    const { position: P, normal: N, hole: H } = this.patch.geometry.attributes, o = { x: 0, y: 0 }, n = this._n;
    for (let i = 0; i < this.at.length / 2; i++) {
      const y = this._height(this.at[i * 2], this.at[i * 2 + 1], o, n);
      P.array[i * 3 + 1] = y; N.setXYZ(i, n.x, n.y, n.z); H.setXY(i, o.x, o.y);
    }
    P.needsUpdate = N.needsUpdate = H.needsUpdate = true;
  }

  update(dt = 1 / 60) {
    this.carver.update(dt);
    const now = clock(), warm = this.warm > 0;
    if (warm) this.warm--;
    // Holes close slowly, so the ground lifts whoever is in them.
    let closing = false, gone = false;
    for (let i = this.pits.length - 1; i >= 0; i--) {
      const p = this.pits[i], t = (now - p.born) / 1000 - Q.stay;
      if (t <= 0) continue;
      const u = Math.min(1, t / Q.close);
      p.s = 1 - u * u * (3 - 2 * u); this._shape(p); closing = true;
      if (u >= 1) { this.pits.splice(i, 1); gone = true; }
    }
    if (gone || this.dirty) { this.dirty = false; this._rebuild(); } else if (closing) this._lift();
    // Blocks grow back out of the ground, and are solid again once they're done.
    for (let i = this.broken.length - 1; i >= 0; i--) {
      const { box, at } = this.broken[i], u = ((now - at) / 1000 - Q.stay) / Q.close, h = box.max.y - box.min.y;
      if (u <= 0) continue;
      const k = Math.max(0.01, Math.min(1, u));
      box.mesh.visible = true; box.mesh.scale.y = k; box.mesh.position.y = box.min.y + (h * k) / 2;
      if (u >= 1) { this.world.boxes.push(box); this.broken.splice(i, 1); }
    }
    this._moveRocks(now); this._moveSlabs(now);
    if (warm) this.patch.visible = this.rockMesh.visible = this.slabMesh.visible = true;
    else if (!this.pits.length) this.patch.visible = false;
  }

  // What broke in the last so many seconds is whole again soon (js/rewind.js). Holes close slowly enough to lift whoever is in them.
  undo(seconds) {
    const now = clock(), since = now - seconds * 1000, soon = now - (Q.stay + Q.close * 0.6) * 1000, C = this.carver;
    for (const p of this.pits) if (p.born > since) p.born = soon;
    for (const b of this.broken) if (b.at > since) b.at = soon;
    for (const r of this.rocks) if (r && !r.held && r.start > since) { r.start = soon + 400; r.still = false; }
    for (const r of this.slabs) if (r && r.start > since) r.start = soon;
    for (const c of C.cut.values()) if (c.at > since) c.at = soon;
    for (const b of C.pieces) if (!b.held && b.start > since) b.start = now - Q.stay * 800 + 400;
  }

  _moveRocks(now) {
    let any = false, moved = false;
    this.rocks.forEach((r, i) => {
      if (!r) return;
      if (r.held) { any = true; return; }
      const t = (now - r.start) / 1000, fade = Math.max(0, Math.min(1, (Q.stay + Q.close * 0.6 - t) / 1.5));
      any = true;
      if (r.still && fade === 1) return;
      const s = r.size * fade, p = this._p;
      if (t < r.end) {
        let h = r.hops[0];
        for (const x of r.hops) if (x.t <= t) h = x;
        const u = t - h.t;
        p.set(h.x + h.vx * u, h.y + h.vy * u - 4.9 * u * u, h.z + h.vz * u);
      } else { p.set(r.x, r.y - (1 - fade) * r.size * 0.4, r.z); r.still = true; }
      this.rockMesh.setMatrixAt(i, this._m.compose(r.at.copy(p), r.from ? r.quat.setFromAxisAngle(r.axis, r.spin * Math.min(t, r.end)).multiply(r.from) : r.quat.setFromAxisAngle(r.axis, r.spin * Math.min(t, r.end)), this._s.setScalar(s)));
      moved = true;
      if (!fade) this.rocks[i] = null;
    });
    this.rockMesh.visible = any;
    if (moved) this.rockMesh.instanceMatrix.needsUpdate = true;
  }

  _moveSlabs(now) {
    let any = false, moved = false;
    this.slabs.forEach((r, i) => {
      if (!r) return;
      const t = (now - r.start) / 1000 - r.wait, up = Math.max(0, Math.min(1, t / 0.16)), down = Math.max(0, Math.min(1, (t - Q.stay) / Q.close));
      any = true;
      if (r.still && !down) return;
      const over = up < 1 ? up : 1 + 0.18 * Math.exp(-t * 7) * Math.sin(t * 16); // it overshoots, and settles
      this.slabMesh.setMatrixAt(i, this._m.compose(this._p.set(r.x, r.y * over - (1 - up) * r.size * 0.5 - down * r.size * 0.8, r.z), r.q, this._s.setScalar(r.size)));
      moved = true; r.still = t > 1.2;
      if (down === 1) { this.slabs[i] = null; this.slabMesh.setMatrixAt(i, this._m.makeScale(0, 0, 0)); }
    });
    this.slabMesh.visible = any;
    if (moved) this.slabMesh.instanceMatrix.needsUpdate = true;
  }
}
