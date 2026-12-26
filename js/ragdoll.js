import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0252.a811';
import { fleshMat, soaked, tornEnd, longBone, spine, ribcage, guts, lung, heart, merge, make, step, mix, fbm, lerp3, gutPaint, MUSCLE } from './flesh.js?v=261226.0252.a811';
import { woundShapes, wrapUvs, openMaterial } from './wounds.js?v=261226.0252.a811';
import { SHAPES } from './avatar.js?v=261226.0252.a811';
import { bitten, noHoles, setHoles, holeWall, armLeft, takesArm } from './bite.js?v=261226.0252.a811';
import { STREAK } from './blood.js?v=261226.0252.a811';

// A gorilla torn to pieces: head with the spine hanging out, chest, belly and arms fly apart, held
// together for a moment by gut and sinew that stretch and snap. Each piece is a stick with a ball
// at both ends (simple to compute, and it tumbles and lies down like the real thing).

const G = -9.8, MAX_BODIES = 2, MAX_PARTS = 6; // (parts: single arms)
const R = Math.random, V = (x, y, z) => new THREE.Vector3(x, y, z);

// Vertex red says how clean the fur is: soaked near the torn ends ([y or z position, reach]).
function soak(geo, dist) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3).fill(1), v = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c[i * 3] = Math.min(1, Math.max(0, dist(v) / 0.2 + (fbm(v.x * 20, v.y * 20, v.z * 20) - 0.5) * 0.9)); }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.userData = { shared: true };
  return geo;
}
const facing = (g, dir) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));

let P = null; // the pieces, made once
function pieces() {
  if (P) return P;
  const { barrel, frontPatch, TORSO, HEAD, UPPER_GEO, FORE_GEO } = SHAPES, down = V(0, -1, 0), up = V(0, 1, 0);
  const { inner } = woundShapes(SHAPES);
  const chestRings = [[0.0, 0.172, 0.158], ...TORSO.slice(3)], bellyRings = [...TORSO.slice(0, 2), [-0.035, 0.17, 0.156]];
  const patch = (rings) => { const g = frontPatch(rings), p = g.attributes.position, uv = g.attributes.uv, y0 = TORSO[0][0], y1 = TORSO.at(-1)[0]; for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - y0) / (y1 - y0)); return g; };
  const limb = (g) => g.clone().scale(1, 1, 0.3);
  const armEnds = (p) => Math.min(p.z, 0.3 - p.z) * 1.1;
  const bone = (len, r, broken) => longBone(len, r, broken).rotateX(Math.PI / 2); // along +Z
  const pipe = make(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, -0.1, -0.03), V(0.012, -0.15, -0.035), V(0.002, -0.19, -0.02)]), 14, 0.0125, 9), (p) => lerp3([0.62, 0.42, 0.38], MUSCLE, step(0.3, 0.7, Math.sin(p.y * 700) * 0.5 + 0.5)));
  const arm = (dir) => facing(tornEnd(0.054, 0.054, { strips: 9 }), dir);
  // Second set of UVs: where the holes with ribs and skull go (see openMaterial in wounds.js).
  const holed = (g, rings) => { g.setAttribute('uv1', wrapUvs(g, rings[0][0], rings.at(-1)[0])); return g; }, body = (g) => holed(g, TORSO), skull = woundShapes(SHAPES).skull;
  const clean = (g) => soak(g, () => 9);
  P = {
    // For bodies cut in two: whole parts, and a torso without a head
    trunk: { a: V(0, 0.08, 0), b: V(0, -0.1, 0), ra: 0.14, rb: 0.13, wounds: [V(0, 0.22, 0), V(0, 0.22, 0)], pull: 0.3, gush: 3,
      fur: soak(barrel(TORSO), (p) => 0.2 - p.y + Math.hypot(p.x, p.z) * 0.3), chest: soak(frontPatch(TORSO), (p) => 0.2 - p.y),
      flesh: merge([tornEnd(0.085, 0.08, { strips: 16, length: 0.08 }).translate(0, 0.19, 0), spine(3, 0.1).translate(0, 0.185, 0.015)]) },
    // The same, still with its neck: for round holes (js/bite.js)
    chestWhole: { a: V(0, 0.08, 0), b: V(0, -0.1, 0), ra: 0.14, rb: 0.13, wounds: [], pull: 0.3, fur: clean(barrel(TORSO)), chest: clean(frontPatch(TORSO)) },
    headWhole: { a: V(0, 0.03, 0), b: V(0, -0.1, 0), ra: 0.1, rb: 0.08, wounds: [], pull: 1, fur: clean(barrel(HEAD)), face: clean(frontPatch(HEAD)) },
    upperWhole: { a: V(0, 0, 0), b: V(0, 0, 0.3), ra: 0.055, rb: 0.055, wounds: [], pull: 1, fur: clean(limb(UPPER_GEO)) },
    foreWhole: { a: V(0, 0, 0), b: V(0, 0, 0.37), ra: 0.055, rb: 0.042, wounds: [], pull: 1, fur: clean(limb(FORE_GEO)) },
    head: { a: V(0, 0.02, 0), b: V(0, -0.27, 0.03), ra: 0.1, rb: 0.022, wounds: [V(0, -0.14, 0)], pull: 1.15,
      open: holed(soak(barrel(HEAD), (p) => p.y + 0.12), HEAD), openFace: holed(soak(frontPatch(HEAD), (p) => p.y + 0.1), HEAD),
      flesh: merge([skull.clone(), facing(tornEnd(0.076, 0.078, { strips: 12, length: 0.06 }), down).translate(0, -0.12, 0), spine(8, 0.09).rotateX(Math.PI).translate(0, -0.105, 0.02), pipe]) },
    chest: { a: V(0, 0.09, 0), b: V(0, -0.03, 0), ra: 0.14, rb: 0.12, wounds: [V(0, -0.03, 0), V(0.16, 0.07, 0), V(-0.16, 0.07, 0), V(0, 0.2, 0)], pull: 1,
      openBody: soak(barrel(chestRings), (p) => Math.min(p.y * 0.9, 0.19 - Math.abs(p.x), 0.21 - p.y + Math.hypot(p.x, p.z) * 0.6)), openChest: soak(patch(chestRings), (p) => p.y),
      flesh: merge([facing(tornEnd(0.168, 0.154, { deep: 0.035, strips: 22, length: 0.09 }), down), arm(V(1, 0.15, 0).normalize()).translate(0.15, 0.075, 0), arm(V(-1, 0.15, 0).normalize()).translate(-0.15, 0.075, 0), tornEnd(0.07, 0.07, { strips: 9 }).translate(0, 0.192, 0),
        ribcage((y) => inner(y).map((v) => v * 0.98), { broken: true, y0: -0.095, spineFrom: -0.13, spineN: 13 }), lung(1).translate(0.05, -0.02, 0.01), lung(-1).translate(-0.05, -0.035, 0)]) },
    belly: { a: V(0, -0.15, 0), b: V(0, -0.07, 0), ra: 0.115, rb: 0.13, wounds: [V(0, 0, 0), V(0, 0, 0)], pull: 0.55,
      fur: soak(barrel(bellyRings), (p) => -0.03 - p.y), chest: soak(patch(bellyRings), (p) => -0.03 - p.y),
      flesh: merge([tornEnd(0.166, 0.152, { deep: 0.03, strips: 22, length: 0.07 }).translate(0, -0.035, 0), guts(0.11, 0.1, 0.075).translate(0, -0.015, -0.01), spine(4, 0.12).translate(0, -0.06, 0.09)]) },
    upper: { a: V(0, 0, 0.0), b: V(0, 0, 0.3), ra: 0.055, rb: 0.055, wounds: [V(0, 0, 0)], pull: 1.1,
      fur: soak(limb(UPPER_GEO), armEnds), flesh: merge([arm(V(0, 0, -1)).translate(0, 0, 0.008), arm(V(0, 0, 1)).translate(0, 0, 0.292), bone(0.375, 0.0125, false).translate(0, 0, -0.05)]) },
    fore: { a: V(0, 0, 0), b: V(0, 0, 0.37), ra: 0.055, rb: 0.042, wounds: [V(0, 0, 0)], pull: 1.2,
      fur: soak(limb(FORE_GEO), (p) => p.z * 1.1), flesh: merge([arm(V(0, 0, -1)).translate(0, 0, 0.008), bone(0.12, 0.0085, true).rotateX(Math.PI).translate(0.014, 0, 0.055), bone(0.1, 0.007, true).rotateX(Math.PI).translate(-0.016, 0.006, 0.055)]) },
    heart: { a: V(0, 0.02, 0), b: V(0, -0.02, 0), ra: 0.026, rb: 0.026, wounds: [V(0, 0.03, 0)], pull: 1.3, flesh: heart() },
  };
  body(P.chest.openBody); body(P.chest.openChest);
  // Where an arm was pulled off a body that was still whole
  Object.defineProperty(P, 'sockets', { value: [-1, 1].map((s) => { const g = merge([arm(V(s, 0.15, 0).normalize()).translate(s * 0.15, 0.085, 0)]); g.userData.shared = true; return g; }) });
  for (const p of Object.values(P)) if (p.flesh) p.flesh.userData.shared = true;
  return P;
}

const SINEW = (p) => lerp3(MUSCLE, [0.62, 0.4, 0.36], step(0.4, 0.7, fbm(p.x * 60, p.y * 90, p.z * 90)));

// Gut or sinew: a chain of points drawn as a tube.
class Rope {
  constructor(scene, from, to, { nodes, length, r, color }) {
    Object.assign(this, { scene, from, to, r, length, n: nodes, still: false });
    const a = from.at(V()), b = to.at(V());
    this.p = Array.from({ length: nodes }, (_, i) => a.clone().lerp(b, i / (nodes - 1)).add(V((R() - 0.5) * 0.05, (R() - 0.5) * 0.05, (R() - 0.5) * 0.05)));
    this.q = this.p.map((v) => v.clone());
    const S = this.sides = 7, rings = this.rings = (nodes - 1) * 3 + 1, index = [];
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(rings * S * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(rings * S * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage); this.nor.setUsage(THREE.DynamicDrawUsage);
    const col = [], uv = [];
    this.fat = []; // uneven thickness
    for (let i = 0; i < rings; i++) {
      this.fat.push(0.8 + fbm(i * 0.9, from.seed, 3) * 0.5);
      for (let s = 0; s < S; s++) { col.push(...color(V(i * 0.012, Math.cos(s) * 0.02, Math.sin(s) * 0.02))); uv.push(s / S, i * 0.09); }
      if (i) for (let s = 0; s < S; s++) { const j = (i - 1) * S + s, k = (i - 1) * S + ((s + 1) % S); index.push(j, k, j + S, k, k + S, j + S); }
    }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor);
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, fleshMat().flesh);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    scene.add(this.mesh);
  }

  step(dt, world, tmp) {
    const { p, q, n } = this, seg = this.length / (n - 1);
    const pin = this.pin;
    if (this.from) p[0].copy(this.from.at(tmp.a)); if (this.to) p[n - 1].copy(this.to.at(tmp.a));
    let moving = 0;
    for (let i = 0; i < n; i++) {
      if ((i === 0 && this.from) || (i === n - 1 && this.to)) { q[i].copy(p[i]); continue; }
      const v = tmp.a.subVectors(p[i], q[i]).multiplyScalar(0.985);
      moving += v.lengthSq(); q[i].copy(p[i]); p[i].add(v); p[i].y += G * dt * dt;
    }
    for (let k = 0; k < 6; k++) for (let i = 0; i + 1 < n; i++) {
      const d = tmp.a.subVectors(p[i + 1], p[i]), l = d.length() || 1e-5, f0 = i === 0 && this.from, f1 = i + 1 === n - 1 && this.to;
      if (l < seg) continue;
      d.multiplyScalar((l - seg) / l * (f0 || f1 ? 1 : 0.5));
      if (pin?.i === i) f0 || p[i + 1].sub(d); else if (pin?.i === i + 1) p[i].add(d);
      if (!f0 && pin?.i !== i) p[i].add(d); if (!f1 && pin?.i !== i + 1) p[i + 1].sub(d);
    }
    if (pin) { p[pin.i].copy(pin.at); q[pin.i].copy(pin.at); }
    for (let i = 0; i < n; i++) {
      if (p[i].y > 0.6) continue;
      if (world.signedDistance(p[i], tmp.n) < this.r) { const d = this.r - world.signedDistance(p[i], tmp.n); p[i].addScaledVector(tmp.n, d); q[i].lerp(p[i], 0.6); }
    }
    this.stretch = this.from && this.to ? this.from.at(tmp.a).distanceTo(this.to.at(tmp.b)) / this.length : 0;
    this.half = null;
    if (pin) { // pulled by a hand: which side is tighter
      const a = this.from && pin.i ? this.from.at(tmp.a).distanceTo(pin.at) / (seg * pin.i) : 0, b = this.to && pin.i < n - 1 ? this.to.at(tmp.a).distanceTo(pin.at) / (seg * (n - 1 - pin.i)) : 0;
      this.stretch = Math.max(a, b); this.half = a > b ? 'from' : 'to';
    }
    this.still = !pin && moving < 1e-6 * n;
  }

  draw(tmp, scale) {
    const { p, n, sides: S } = this, side = tmp.a.set(0.3, 0.9, 0.2), P0 = this.pos.array, N0 = this.nor.array;
    const thin = this.stretch > 1 ? 1 / Math.sqrt(this.stretch) : 1;
    let o = 0;
    for (let i = 0; i < this.rings; i++) {
      const k = Math.min(n - 2, Math.floor(i / 3)), t = i / 3 - k, p0 = p[Math.max(0, k - 1)], p1 = p[k], p2 = p[k + 1], p3 = p[Math.min(n - 1, k + 2)];
      const c = tmp.b, d = tmp.c, t2 = t * t, t3 = t2 * t;
      for (const x of ['x', 'y', 'z']) { // a smooth curve through the points
        c[x] = 0.5 * (2 * p1[x] + (p2[x] - p0[x]) * t + (2 * p0[x] - 5 * p1[x] + 4 * p2[x] - p3[x]) * t2 + (3 * p1[x] - p0[x] - 3 * p2[x] + p3[x]) * t3);
        d[x] = 0.5 * (p2[x] - p0[x] + 2 * (2 * p0[x] - 5 * p1[x] + 4 * p2[x] - p3[x]) * t + 3 * (3 * p1[x] - p0[x] - 3 * p2[x] + p3[x]) * t2);
      }
      d.normalize(); side.addScaledVector(d, -side.dot(d)).normalize();
      const up = tmp.n.crossVectors(d, side), r = this.r * this.fat[i] * thin * scale * (i === 0 || i === this.rings - 1 ? 0.3 : 1);
      for (let s = 0; s < S; s++, o += 3) {
        const u = Math.cos((s / S) * 6.2832), w = Math.sin((s / S) * 6.2832);
        for (const [j, x] of [[0, 'x'], [1, 'y'], [2, 'z']]) { N0[o + j] = side[x] * u + up[x] * w; P0[o + j] = c[x] + N0[o + j] * r; }
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }

  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
}

const LAYERS = ['fur', 'face', 'chest', 'flesh', 'open', 'openFace', 'openBody', 'openChest'];

class Piece {
  constructor(scene, def, mats, matrix) {
    this.def = def;
    this.obj = new THREE.Group();
    for (const k of LAYERS) if (def[k]) { const m = new THREE.Mesh(def[k], mats[k]); m.castShadow = !/face|chest/i.test(k); m.receiveShadow = true; m.userData.layer = true; this.obj.add(m); }
    matrix.decompose(this.obj.position, this.obj.quaternion, V());
    this.home = { pos: this.obj.position.clone(), quat: this.obj.quaternion.clone() }; // where it came from (js/rewind.js)
    this.axis = def.b.clone().sub(def.a); this.len = this.axis.length(); this.axis.normalize();
    this.a = this.world(def.a, V()); this.b = this.world(def.b, V());
    this.pa = this.a.clone(); this.pb = this.b.clone();
    this.roll = (R() - 0.5) * 26; this.still = false; this.calm = 0; this.hits = 0;
    scene.add(this.obj);
  }

  world(local, out) { return out.copy(local).applyQuaternion(this.obj.quaternion).add(this.obj.position); }

  // va, vb: speed of both ends
  throwIt(va, vb, dt = 1 / 72) { this.pa.copy(this.a).addScaledVector(va, -dt); this.pb.copy(this.b).addScaledVector(vb, -dt); }

  dispose(scene) { scene.remove(this.obj); }
}

export class TornBodies {
  // onSlap(position, speed): a piece hit something. onTear(position, fur color, a head?): someone pulled one off
  constructor(scene, world, blood, onSlap, onTear) {
    this.scene = scene; this.world = world; this.blood = blood; this.onSlap = onSlap; this.onTear = onTear;
    this.bodies = [];
    const M = fleshMat();
    this.mats = { flesh: M.flesh, face: soaked(new THREE.MeshStandardMaterial({ map: SHAPES.FACE_TEX, alphaTest: 0.5, roughness: 0.9, flatShading: true })), chest: soaked(new THREE.MeshStandardMaterial({ map: SHAPES.CHEST_TEX, color: 0xc9c6c2, alphaTest: 0.5, roughness: 0.9, flatShading: true })) };
    this.furBase = soaked(new THREE.MeshStandardMaterial({ map: SHAPES.FUR_TEX, roughness: 0.9, flatShading: true }));
    // The same with holes in them, so you see the skull and the ribs
    const holes = (map, which, o = {}) => soaked(openMaterial(new THREE.MeshStandardMaterial({ map, roughness: 0.9, flatShading: true, ...o }), which));
    this.furBases = { open: holes(SHAPES.FUR_TEX, 'head'), openBody: holes(SHAPES.FUR_TEX, 'torso') };
    this.bite = noHoles(); // (for the samples)
    this.mats.openFace = holes(SHAPES.FACE_TEX, 'head'); this.mats.openChest = holes(SHAPES.CHEST_TEX, 'torso', { color: 0xc9c6c2 });
    this.hand = new THREE.MeshStandardMaterial({ color: 0x401012, roughness: 0.35, envMap: M.envMap, envMapIntensity: 0.4, flatShading: true });
    this.tmp = { a: V(), b: V(), c: V(), n: V(), q: new THREE.Quaternion(), push: V() };
    // One of everything, for the graphics chip to prepare (see Gore.warmUp).
    this.samples = Object.values(pieces()).flatMap((d) => LAYERS.filter((k) => d[k]).map((k) => new THREE.Mesh(d[k], k === 'fur' ? this.furBase : this.furBases[k] ?? this.mats[k])))
      .concat([[pieces().chestWhole.fur, this.furBase], [pieces().chestWhole.chest, this.mats.chest]].map(([g, m]) => new THREE.Mesh(g, bitten(m, this.bite))), new THREE.Mesh(pieces().heart.flesh, bitten(M.flesh, this.bite, true)));
  }

  // avatar: whose body (still in its last pose). way: speed and direction of what tore it.
  rip(avatar, way, mine) {
    const { body, add } = this._begin(avatar, mine, false);
    const centre = avatar.torso.getWorldPosition(V());
    // Arms that were never tracked have no place yet.
    for (const a of avatar.arms) for (const m of [a.upper, a.fore]) if (m.position.distanceTo(avatar.torso.position) > 1.6) { m.position.copy(avatar.torso.position); m.updateMatrixWorld(true); }
    const head = add('head', avatar.head), chest = add('chest', avatar.torso), belly = add('belly', avatar.torso), hrt = add('heart', avatar.torso);
    const arms = [0, 1].map((i) => {
      const [up, fore] = this._arm(avatar, i, body, add, false);
      if (fore && R() < 0.45) body.links.push([up, fore]); // this arm stays in one piece
      return [up, fore];
    });
    const forward = way.clone(), side = V(-way.z, 0, way.x).normalize();
    for (const p of body.pieces) {
      const from = p.obj.position.clone().sub(centre).setY(0), out = from.lengthSq() > 1e-4 ? from.normalize() : V(R() - 0.5, 0, R() - 0.5).normalize();
      const v = forward.clone().multiplyScalar(p.def.pull * (0.55 + R() * 0.35)).addScaledVector(out, 1.4 + R() * 2.2).addScaledVector(side, (R() - 0.5) * 3);
      v.y = p === belly ? 1 + R() : p === head ? 4.4 + R() * 1.6 : 2 + R() * 3;
      p.throwIt(v.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(p === belly || p === chest ? 1.6 : 5)), v);
    }
    // What still holds it together: gut between chest and belly, sinew everywhere else
    const hook = (p, x, y, z) => ({ at: (o) => p.world(o.set(x, y, z), o), piece: p, seed: R() * 30 });
    const rope = (a, b, o) => body.ropes.push(new Rope(this.scene, a, b, o));
    const red = SINEW;
    rope(hook(chest, 0.03, -0.03, -0.02), hook(belly, -0.02, 0, -0.04), { nodes: 18, length: 1.25, r: 0.0155, color: gutPaint });
    rope(hook(chest, -0.05, -0.04, 0.03), hook(belly, 0.05, 0, 0.02), { nodes: 12, length: 0.7, r: 0.0135, color: gutPaint });
    rope(hook(chest, 0.0, -0.05, 0.05), hook(belly, 0.02, 0.01, 0.05), { nodes: 14, length: 0.95, r: 0.0145, color: gutPaint });
    rope(hook(head, 0.02, -0.14, 0), hook(chest, 0.02, 0.2, 0), { nodes: 7, length: 0.3, r: 0.0055, color: red });
    rope(hook(hrt, 0, 0.05, 0), hook(chest, 0, -0.02, -0.03), { nodes: 6, length: 0.26, r: 0.005, color: red });
    arms.forEach(([up], i) => { if (up) rope(hook(up, 0.01, 0, -0.01), hook(chest, i ? 0.165 : -0.165, 0.07, 0), { nodes: 6, length: 0.28, r: 0.0055, color: red }); });
    this.bodies.push(body);
    return body;
  }

  // A new body to put pieces in. part: only an arm
  _begin(avatar, mine, part) {
    const same = this.bodies.filter((b) => b.part === part);
    if (same.length >= (part ? MAX_PARTS : MAX_BODIES)) { const old = same.find((b) => !b.pieces.some((p) => p.pin)) ?? same[0]; this._remove(old); this.bodies.splice(this.bodies.indexOf(old), 1); } // (not what someone's holding)
    const drench = { value: Math.max(avatar._gory ?? 0, 0.5) }, D = pieces(), tint = (base) => { const m = base.clone(); if (base.map === SHAPES.FUR_TEX) m.color.copy(avatar.fur.color); m.drench = drench; m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = base.customProgramCacheKey; return m; };
    avatar.root.updateMatrixWorld(true);
    const furs = { fur: tint(this.furBase), ...Object.fromEntries(['face', 'chest', 'openFace', 'openChest'].map((k) => [k, tint(this.mats[k])])), ...Object.fromEntries(Object.entries(this.furBases).map(([k, m]) => [k, tint(m)])) };
    const body = { furs, born: this.blood.now, ends: this.blood.now + CONFIG.gore.stay, pieces: [], links: [], joints: [], ropes: [], mine, part };
    const add = (name, obj) => { const p = new Piece(this.scene, D[name], { ...this.mats, ...furs }, obj.matrixWorld); p.name = name; body.pieces.push(p); return p; };
    return { body, add };
  }

  // Put the hand on a loose forearm.
  _hand(avatar, i, fore) {
    const hand = avatar.handMeshes[i].getObjectByProperty('isSkinnedMesh', true), h = new THREE.Mesh(hand.geometry, this.hand);
    h.castShadow = true;
    fore.obj.updateMatrixWorld(true);
    h.applyMatrix4(fore.obj.matrixWorld.clone().invert().multiply(hand.matrixWorld));
    if (h.position.length() > 0.42) h.position.setLength(0.34);
    fore.obj.add(h);
  }

  // The arm pieces of a body, as far as they're still there. whole: with clean ends. Returns [upper, lower] or nulls
  _arm(avatar, i, body, add, whole) {
    const left = armLeft(avatar.gone[i], avatar.cut[i]), arm = avatar.arms[i];
    if (!left) return [null, null];
    const up = add(whole && left === 2 ? 'upperWhole' : 'upper', arm.upper), fore = left > 1 ? add(whole && left === 2 ? 'foreWhole' : 'fore', arm.fore) : null;
    if (left < 1) this._part(up, 0, left);
    if (left > 1 && left < 2) this._part(fore, 0, left - 1);
    if (left === 2) this._hand(avatar, i, fore);
    return [up, fore];
  }

  // Only this part of a piece of arm (0-1)
  _part(piece, from, to) { for (const m of piece.obj.children) { m.scale.z = to - from; m.position.z = 0.3 * from; } }

  // Part of arm i comes off a living gorilla. was, is: how much of it there is (see armLeft). dir: which way, or null. Returns where.
  shed(avatar, i, was, is, dir, mine) {
    const { body, add } = this._begin(avatar, mine, true), arm = avatar.arms[i], out = V(i ? 1 : -1, 0, 0).applyQuaternion(avatar.torso.quaternion);
    const up = is < 1 ? add('upper', arm.upper) : null, fore = was > 1 ? add('fore', arm.fore) : null;
    if (up) this._part(up, is, Math.min(1, was));
    if (fore) this._part(fore, Math.max(0, is - 1), Math.min(1, was - 1));
    if (fore && was === 2) this._hand(avatar, i, fore);
    if (up && fore) body.links.push([up, fore]);
    const v = out.multiplyScalar(1.4 + R()).add(V(R() - 0.5, 2.6 + R() * 1.6, R() - 0.5));
    if (dir) v.x += dir.x * 2.4, v.z += dir.z * 2.4;
    for (const p of body.pieces) { p.throwIt(v, v.clone().add(V((R() - 0.5) * 7, (R() - 0.5) * 5, (R() - 0.5) * 7))); p.twitch = 3 + R() * 2; }
    this.bodies.push(body);
    const one = up ?? fore;
    return one.a.clone().lerp(one.b, Math.min(1, is % 1));
  }

  // Cut in two at the neck or the waist; the rest stays together and goes limp.
  cleave(avatar, waist, way, mine) {
    const { body, add } = this._begin(avatar, mine, false), side = V(-way.z, 0, way.x);
    for (const a of avatar.arms) for (const m of [a.upper, a.fore]) if (m.position.distanceTo(avatar.torso.position) > 1.6) { m.position.copy(avatar.torso.position); m.updateMatrixWorld(true); }
    const top = add(waist ? 'chest' : 'trunk', avatar.torso), belly = waist && add('belly', avatar.torso), head = add(waist ? 'headWhole' : 'head', avatar.head);
    if (waist) body.joints.push([top, V(0, 0.27, 0), head, 'b']);
    [0, 1].forEach((i) => {
      const [up, fore] = this._arm(avatar, i, body, add, true);
      if (up) body.joints.push([top, V(i ? 0.15 : -0.15, 0.11, 0), up, 'a']);
      if (fore) body.links.push([up, fore]);
    });
    for (const p of body.pieces) {
      const v = way.clone().multiplyScalar(waist ? 2.6 : 0.7).setY(waist ? 1.8 : 0.4);
      if (p === belly) v.multiplyScalar(0.12);
      if (p === head && !waist) v.copy(way).multiplyScalar(2.2).addScaledVector(side, (R() - 0.5) * 2).setY(4.6 + R());
      const spin = p === head && !waist ? V((R() - 0.5) * 6, 0, (R() - 0.5) * 6) : p === top ? way.clone().multiplyScalar(waist ? 1.5 : 0.8) : V(0, 0, 0);
      p.throwIt(v.clone().add(spin), v);
      p.roll *= p === head && !waist ? 1 : 0.08;
      p.twitch = p === top ? 2.5 : 0;
    }
    if (waist) for (const [x, len, r] of [[0.03, 1.15, 0.0155], [-0.04, 0.75, 0.0135]]) {
      const hook = (p, a, y, z) => ({ at: (o) => p.world(o.set(a, y, z), o), piece: p, seed: R() * 30 });
      body.ropes.push(new Rope(this.scene, hook(top, x, -0.03, -0.02), hook(belly, -x, 0, -0.03), { nodes: 14, length: len, r, color: gutPaint }));
    }
    this.bodies.push(body);
  }

  // Dead with round holes in it (js/bite.js). They stay up for a moment, then fall over.
  hole(avatar, holes, way, mine) {
    const { body, add } = this._begin(avatar, mine, false);
    for (const a of avatar.arms) for (const m of [a.upper, a.fore]) if (m.position.distanceTo(avatar.torso.position) > 1.6) { m.position.copy(avatar.torso.position); m.updateMatrixWorld(true); }
    const top = add('chestWhole', avatar.torso), head = add('headWhole', avatar.head);
    body.extra = [];
    [top, head].forEach((p, part) => {
      const mine = holes.filter((h) => h.part === part), u = noHoles();
      if (!mine.length) return;
      setHoles(u, mine);
      p.bitten = true;
      for (const m of p.obj.children) body.extra.push(m.material = bitten(m.material, u));
      const flesh = bitten(fleshMat().flesh, u, true); body.extra.push(flesh);
      for (const h of mine) { const w = new THREE.Mesh(holeWall(h), flesh); w.receiveShadow = true; p.obj.add(w); body.extra.push(w.geometry); }
      p.def = { ...p.def, gush: 2, wounds: mine.map((h) => h.o.clone().multiplyScalar(0.8)) };
    });
    body.joints.push([top, V(0, 0.27, 0), head, 'b']);
    [0, 1].forEach((i) => {
      const [up, fore] = this._arm(avatar, i, body, add, true);
      if (up && holes.some((h) => takesArm(h, i))) { // its shoulder is gone: it just drops
        if (fore) body.links.push([up, fore]);
        for (const p of [up, fore]) if (p) p.free = true;
      } else if (up) { body.joints.push([top, V(i ? 0.15 : -0.15, 0.11, 0), up, 'a']); if (fore) body.links.push([up, fore]); }
    });
    for (const p of body.pieces) {
      const v = p.free ? way.clone().multiplyScalar(1.5).setY(1.2) : way.clone().multiplyScalar(0.5).setY(0.1);
      p.throwIt(p === top || p === head ? v.clone().addScaledVector(way, 0.9) : p.free ? v.clone().add(V((R() - 0.5) * 3, R(), (R() - 0.5) * 3)) : v, v);
      p.roll *= 0.05; p.twitch = p === top ? 3 : 0;
    }
    body.hold = top.a.y < 0.8 ? 0.9 : 0; // (not in mid-air)
    this.bodies.push(body);
  }

  // ---------- In someone's hands (js/hold.js) ----------
  // piece.pin: { a, b }, where the hand holds its ends (null: free)
  grab(p, body) { p.pin = { a: null, b: null }; p.roll = 0; p.twitch = 0; body.grabbed = this.blood.now; this._wake(body); }
  _wake(body) { for (const p of body.pieces) { p.still = false; p.calm = 0; } for (const r of body.ropes) r.still = false; }

  // Firmly: both ends go where the hand goes.
  carry(p, pos, quat) {
    p.obj.position.copy(pos); p.obj.quaternion.copy(quat); p.obj.scale.setScalar(1); p.obj.visible = true;
    p.pin.a = p.world(p.def.a, p.pin.a ?? V()); p.pin.b = p.world(p.def.b, p.pin.b ?? V());
    p.a.copy(p.pin.a); p.b.copy(p.pin.b); p.pa.copy(p.a); p.pb.copy(p.b);
  }

  // Too big for one hand: it hangs from it.
  hang(p, end, pos) { const k = end ? 'b' : 'a'; p.pin[k] = (p.pin[k] ?? V()).copy(pos); p.pin[end ? 'a' : 'b'] = null; }

  let(p, body, v, w) {
    const mid = p.a.clone().lerp(p.b, 0.5), at = (x) => w.clone().cross(x.clone().sub(mid)).add(v);
    if (!(p.pin.a && p.pin.b)) for (const q of body.pieces) if (!q.pin) q.throwIt(v, v); // the whole body goes
    p.pin = null; body.loosed = this.blood.now;
    p.throwIt(at(p.a), at(p.b));
    p.roll = w.dot(p.b.clone().sub(p.a).normalize()); p.hits = Math.min(p.hits, 2); p.smears = Math.min(p.smears ?? 0, 5);
    this._wake(body);
  }

  // One piece on its own, for someone else's hand when there's none like it here
  single(name, avatar, at) {
    const { body, add } = this._begin(avatar, false, true), here = new THREE.Object3D(); here.position.copy(at); here.updateMatrixWorld();
    const piece = add(name, here);
    this.bodies.push(body);
    return { body, piece };
  }

  // This piece comes off the rest of its body.
  pull(body, p) {
    const j = body.joints.find((x) => x[2] === p), l = body.links.find((x) => x.includes(p));
    if (l && (l[1] === p || !j)) this._off(body, l, null); else if (j) this._off(body, null, j); else this._torn(body, p, p.name.slice(0, -5));
  }

  _off(body, link, joint) {
    const p = link ? link[1] : joint[2], at = link ? link[0].b.clone() : p[joint[3]].clone();
    if (link) { body.links.splice(body.links.indexOf(link), 1); this._torn(body, link[0], 'upper'); this._torn(body, p, 'fore'); } else {
      const [top, where, , end] = joint, head = end === 'b';
      body.joints.splice(body.joints.indexOf(joint), 1);
      this._torn(body, p, head ? 'head' : 'upper');
      if (top.name !== 'chest' && !(head && top.name === 'trunk')) { const m = new THREE.Mesh(head ? pieces().trunk.flesh : pieces().sockets[where.x > 0 ? 1 : 0], this.mats.flesh); m.castShadow = true; top.obj.add(m); }
      top.def = { ...top.def, gush: 1.5, wounds: [...top.def.wounds, where.clone()] };
    }
    // Sinew still holds on for a moment, stretches, and snaps.
    const [from, a, b] = link ? [link[0], link[0].def.b, p.def.a] : [joint[0], joint[1], p.def[joint[3]]];
    for (let i = 0; i < 3; i++) {
      const hook = (x, v) => { const o = v.clone().add(V((R() - 0.5) * 0.05, (R() - 0.5) * 0.05, (R() - 0.5) * 0.05)); return { at: (out) => x.world(o, out), piece: x, seed: R() * 30 }; };
      body.ropes.push(new Rope(this.scene, hook(from, a), hook(p, b), { nodes: 7, length: 0.2 + R() * 0.16, r: 0.0035 + R() * 0.0035, color: SINEW }));
    }
    body.bled = this.blood.now; // it all starts bleeding again
    this._wake(body);
    this.onTear(at, body.furs.fur.color, !link && joint[3] === 'b');
  }

  // A whole piece turns into the torn one.
  _torn(body, p, name) {
    if (p.bitten || p.name === name || !p.name.endsWith('Whole')) return;
    const d = pieces()[name], mats = { ...this.mats, ...body.furs };
    for (const m of p.obj.children.filter((m) => m.userData.layer)) p.obj.remove(m);
    for (const k of LAYERS) if (d[k]) { const m = new THREE.Mesh(d[k], mats[k]); m.castShadow = !/face|chest/i.test(k); m.receiveShadow = true; m.userData.layer = true; p.obj.add(m); }
    const va = p.a.clone().sub(p.pa), vb = p.b.clone().sub(p.pb);
    p.def = d; p.name = name; p.axis.copy(d.b).sub(d.a); p.len = p.axis.length(); p.axis.normalize();
    p.world(d.a, p.a); p.world(d.b, p.b); p.pa.copy(p.a).sub(va); p.pb.copy(p.b).sub(vb);
  }

  // Has this joint been pulled too far for long enough to come off?
  _strains(j, far, h) { j.strain = far ? (j.strain ?? 0) + h : 0; return j.strain > 0.09; }

  // After everything has pulled at it: back to where the hand is
  _pin(p) { if (p.pin?.a) p.a.copy(p.pin.a); if (p.pin?.b) p.b.copy(p.pin.b); }

  _remove(b) { for (const p of b.pieces) p.dispose(this.scene); for (const r of b.ropes) r.dispose(); for (const m of [...Object.values(b.furs), ...b.extra ?? []]) m.dispose(); }
  clear() { for (const b of this.bodies) this._remove(b); this.bodies = []; }

  update(dt, eye) {
    const now = this.blood.now, T = this.tmp, tear = CONFIG.hold.tear;
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i], age = now - b.born;
      const calm = now - (b.grabbed ?? -9) < 0.5; // (only just taken: nothing tears yet)
      const hands = b.pieces.some((p) => p.pin) || b.ropes.some((r) => r.pin); // someone's holding it
      b.hands = hands;
      if (hands) { b.ends = Math.max(b.ends, now + CONFIG.hold.stay); b.hold = 0; }
      if (now > b.ends) { this._remove(b); this.bodies.splice(i, 1); continue; }
      const fade = Math.min(1, (b.ends - now) / 2), sub = 2, h = dt / sub, fast = 4.5 * h;
      for (let k = 0; k < sub; k++) {
        const held = age < (b.hold ?? 0);
        for (const p of b.pieces) if (!p.still && (!held || p.free) && !(p.pin?.a && p.pin.b)) this._move(p, h, b);
        for (const l of [...b.links]) if (!held || l[0].free) { // the elbow
          const [u, f] = l, d = T.a.subVectors(f.a, u.b);
          if (this._strains(l, hands && !calm && d.lengthSq() > tear * tear, h)) { this._off(b, l, null); continue; }
          if (d.lengthSq() < 4e-7) continue;
          if (u.pin || f.pin) { if (!u.pin) u.b.add(d.clampLength(0, fast)); else if (!f.pin) f.a.sub(d.clampLength(0, fast)); } else { d.multiplyScalar(0.5); u.b.add(d); f.a.sub(d); }
          u.still = f.still = false;
        }
        if (held) continue;
        for (const j of [...b.joints]) { // a shoulder or a neck
          const [p, at, c, end] = j, d = T.a.copy(at).sub(p.def.a).applyQuaternion(p.obj.quaternion).add(p.a).sub(c[end]);
          if (this._strains(j, hands && !calm && d.lengthSq() > tear * tear, h)) { this._off(b, null, j); continue; }
          if (d.lengthSq() < 1e-4) continue;
          if (c.pin) { d.multiplyScalar(-0.8).clampLength(0, fast); p.a.add(d); p.b.add(d); } else { c[end].addScaledVector(d, 0.6); d.multiplyScalar(-0.2); p.a.add(d); p.b.add(d); }
          p.still = c.still = false;
        }
        if (hands) for (const p of b.pieces) this._pin(p);
        for (const r of b.ropes) {
          if (r.still && (!r.from || r.from.piece.still) && (!r.to || r.to.piece.still)) continue;
          r.step(h, this.world, T);
          if (r.stretch > 1) { // pull on both ends; too far and it snaps
            if (r.stretch > (r.half ? 1.75 : 2.1)) { const at = r.p[r.n >> 1]; this.blood.spray(at, V(0, 0.5, 0), { n: 9, speed: 1.5, up: 1.5, size: 0.014, mark: 0.16, threads: 2 }); this.onSnap?.(at); if (r.half ? r.half === 'from' : R() < 0.5) r.from = null; else r.to = null; r.stretch = 0; } else if (r.half) { // by the hand that pulls on it
              const f = r[r.half].piece, d = T.c.subVectors(r.pin.at, f.obj.position).multiplyScalar((f.def.ra > 0.09 ? 0.003 : 0.012) * (r.stretch - 1)).clampLength(0, fast * 0.5); // (a chest is heavy: that gut snaps before it comes along fast)
              if (!f.pin) { f.a.add(d); f.b.add(d); f.still = false; }
            } else {
              const f = r.from.piece, t = r.to.piece, d = T.c.subVectors(t.obj.position, f.obj.position).multiplyScalar(0.0022 * (r.stretch - 1));
              if (!f.still && !f.pin) { f.a.add(d); f.b.add(d); } if (!t.still && !t.pin) { t.a.sub(d); t.b.sub(d); }
            }
          }
        }
      }
      for (const p of b.pieces) {
        if (p.twitch > age && age > 0.8 && R() < dt * 5) { const k = 0.004 + R() * 0.008; p.pa.y -= k * R(); p.pb.y -= k; p.pb.x += (R() - 0.5) * k; p.still = false; p.calm = 0; } // nerves
        if (!(p.pin?.a && p.pin.b) && (!p.still || fade < 1)) { this._pose(p, dt); p.obj.scale.setScalar(fade); }
        // Your own head flies off right where your eyes are.
        if (b.mine) p.obj.visible = !eye || !!p.pin || p.obj.position.distanceTo(eye) > (p.name === 'head' ? 0.5 : 0.3);
        this._bleed(p, Math.min(age, now - (b.bled ?? -99) + 1), dt, b);
      }
      for (const r of b.ropes) if (!r.still || fade < 1) r.draw(T, fade);
    }
  }

  // Hands that swing through a body knock it about. hands: [{ at, v (its speed), r }]
  shove(hands, dt) {
    if (dt <= 0) return;
    const T = this.tmp;
    for (const h of hands) for (const b of this.bodies) if (!b.hands && this.blood.now - (b.loosed ?? -9) > 0.35) for (const p of b.pieces) { // (not what that hand just threw)
      if (p.a.distanceToSquared(h.at) > 0.5) continue;
      const d = T.a.subVectors(p.b, p.a), t = Math.max(0, Math.min(1, T.b.subVectors(h.at, p.a).dot(d) / (d.lengthSq() || 1))), n = T.b.copy(p.a).addScaledVector(d, t).sub(h.at), far = n.length(), r = p.def.ra + (p.def.rb - p.def.ra) * t + h.r;
      if (far > r) continue;
      n.divideScalar(far || 1);
      const k = Math.min(9, h.v.length()), push = T.c.copy(h.v).setLength(k * 0.7).addScaledVector(n, k * 0.35);
      for (const [x, px, w] of [[p.a, p.pa, 1 - t], [p.b, p.pb, t]]) px.copy(x).addScaledVector(push, -dt / 2 * (0.35 + 0.65 * w)); // (dt / 2: two steps a frame)
      p.hits = Math.min(p.hits, 2);
      this._wake(b);
      if (k > 3.5 && this.blood.now - (b.struck ?? -9) > 0.25) { b.struck = this.blood.now; this.onStruck?.(n.multiplyScalar(-h.r).add(p.a).addScaledVector(T.a.subVectors(p.b, p.a), t), h.v, k); }
    }
  }

  _move(p, dt, body) {
    const T = this.tmp;
    let speed = 0;
    for (const [x, px, r] of [[p.a, p.pa, p.def.ra], [p.b, p.pb, p.def.rb]]) {
      const v = T.a.subVectors(x, px).multiplyScalar(0.9985);
      // Never more than a hand's width per step, so nothing goes through a wall.
      if (v.lengthSq() > 0.01) v.setLength(0.1);
      px.copy(x); x.add(v); x.y += G * dt * dt;
      const res = this.world.pushOut(x, r, T.push);
      if (res.count) {
        const n = T.n.copy(res.normals[0]), into = -v.dot(n) / dt;
        x.add(T.push);
        // Meat: hardly any bounce, a lot of friction.
        const slide = T.b.copy(v).addScaledVector(n, -v.dot(n)).multiplyScalar(0.9);
        px.copy(x).sub(slide).addScaledVector(n, -Math.max(0, into - 1) * 0.16 * dt);
        p.roll *= 0.93;
        // Sliding along, it leaves a smear.
        if (p.def.wounds.length && (p.slid = (p.slid ?? 0) + slide.length()) > 0.16 && (p.smears = body.hands ? 0 : p.smears ?? 0) < 9) {
          p.slid = 0; p.smears++;
          const w = r * (1.3 + R() * 0.8);
          this.blood.splat({ pos: T.c.copy(x).addScaledVector(n, -r), n, dir: slide, box: res.boxes[0], w, l: 0.34 + R() * 0.12, cell: STREAK, grow: 0.1 });
        }
        if (into > 1.6 && p.hits < 5) { p.hits++; this.onSlap(T.c.copy(x).addScaledVector(n, -r), n, slide, res.boxes[0], into, r); }
      }
      speed += v.lengthSq() / (dt * dt);
    }
    const d = T.a.subVectors(p.b, p.a), l = d.length() || 1e-5;
    d.multiplyScalar(((l - p.len) / l) * 0.5);
    if (p.pin?.a) p.b.sub(d.multiplyScalar(2)); else if (p.pin?.b) p.a.add(d.multiplyScalar(2)); else { p.a.add(d); p.b.sub(d); }
    this._pin(p);
    p.calm = speed < 0.02 ? p.calm + dt : 0;
    if (p.calm > 0.6) { p.still = true; const size = p.def.ra > 0.09 ? 0.75 + R() * 0.45 : p.name === 'heart' ? 0.2 : 0.38 + R() * 0.2; this.blood.pool(p.a, size, 9); if (p.def.ra > 0.09 && !body.flood && p.def.wounds.length) { body.flood = true; this.blood.pool(p.a, 1.7 + R() * 0.5, 30); } } // (and slowly everything runs out)
  }

  _pose(p, dt) {
    const T = this.tmp, q = p.obj.quaternion, dir = T.a.subVectors(p.b, p.a).normalize(), was = T.b.copy(p.axis).applyQuaternion(q);
    q.premultiply(T.q.setFromUnitVectors(was, dir));
    if (Math.abs(p.roll) > 0.05) q.premultiply(T.q.setFromAxisAngle(dir, p.roll * dt));
    q.normalize();
    p.obj.position.copy(p.a).sub(T.b.copy(p.def.a).applyQuaternion(q));
  }

  // Torn ends gush, then drip.
  _bleed(p, age, dt, body) {
    if (age > 7) return;
    // Where a neck or a waist was cut through, the heart keeps pumping for a while: high arcs, lower every time.
    if (p.def.gush && p.def.wounds.length && Math.floor(age * 2.3) !== Math.floor((age - dt) * 2.3)) {
      const k = Math.max(0, 1 - age / 7), at = p.world(p.def.wounds[Math.floor(age * 2.3) % p.def.wounds.length], V()), out = at.clone().sub(p.obj.position).normalize().multiplyScalar(0.8 + 2.6 * k);
      out.y += 0.9 * k;
      this.blood.spray(at, out, { n: Math.ceil(24 * k), speed: 0.35 * k, up: 0.5 * k, size: 0.017, mark: 0.3, threads: Math.round(8 * k), mist: k > 0.6 ? 2 : 0 });
      if (k > 0.4) this.onPump?.(at);
    }
    const rate = (age < 1.2 ? 26 : age < 3 ? 7 : 1.5) * (p.def.ra > 0.09 ? 1.4 : 0.7) * (p.def.gush && age < 4 ? p.def.gush : 1);
    for (const w of p.def.wounds) if (R() < rate * dt / p.def.wounds.length) {
      const at = p.world(w, V()), v = p.a.clone().sub(p.pa).multiplyScalar(0.35 / Math.max(dt, 0.004)), pump = (age < 3 ? 1 + 0.8 * Math.sin(age * 12) : 0.3) * (p.def.gush ? 2.2 : 1);
      v.add(at.clone().sub(p.obj.position).normalize().multiplyScalar(pump)).add(V((R() - 0.5) * 0.9, R() * 0.6, (R() - 0.5) * 0.9));
      this.blood.drop(at, v, 0.008 + R() ** 2 * 0.018, R() < 0.55 ? 0.08 + R() * 0.16 : 0, R() < 0.16 ? 2 : 0);
    }
  }
}
