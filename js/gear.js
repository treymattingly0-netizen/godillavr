import * as THREE from 'three';
import { OUTFITS } from './outfits.js?v=261225.1738.61d1';
import { WARDROBE } from './wardrobe.js?v=261225.1738.61d1';
import { MODE } from './roster.js?v=261225.1738.61d1';

// What the fighters in js/roster.js wear and carry: a few simple shapes on the head, the back and the hands. Our own designs.
// Each place is one mesh with colors in its corners, and one more for what glows.

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), C = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), K = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n), S = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const T = (r, w, n = 20, arc = 6.2832) => new THREE.TorusGeometry(r, w, 6, n, arc);
const H = 1.5708;
// A blade along the way the hand points, tipped up a little; turn: edge up or down
const blade = (on, len, wide, color, hilt = 0x33251c, more = {}) => {
  const part = (geo, c, x, y, z, o = {}) => ({ on, geo: geo.translate(x, y, z).rotateX(0.55), c, ...more, ...o });
  return [part(B(0.014, wide, len), color, 0, 0, -len / 2 - 0.07), part(new THREE.CylinderGeometry(0, wide * 0.72, wide * 1.2, 4).rotateY(Math.PI / 4).scale(0.014 / wide, 1, 1).rotateX(-H), color, 0, 0, -len - 0.07 - wide * 0.55),
    part(B(0.05, wide * 1.7 + 0.02, 0.02), 0xc8a040, 0, 0, -0.06), part(C(0.014, 0.014, 0.17, 8).rotateX(H), hilt, 0, 0, 0.02)];
};
// Something long and bent: from here, turning a bit at every piece
const tail = (on, color, at, turn, bend, n, w, more = {}) => {
  const out = [], p = new THREE.Vector3(...at), d = new THREE.Vector3(...turn).normalize(), q = new THREE.Quaternion(), step = 0.13, up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const r = w * (1 - i / n * 0.8), geo = i === n - 1 ? K(r * 1.3, step * 1.7, 5) : C(r * 0.9, r, step * 1.12, 6);
    geo.applyQuaternion(q.setFromUnitVectors(up, d)).translate(p.x + d.x * step / 2, p.y + d.y * step / 2, p.z + d.z * step / 2);
    out.push({ on, geo, c: color, ...more }); p.addScaledVector(d, step); d.add(new THREE.Vector3(...bend)).normalize();
  }
  return out;
};
const both = (f) => [...f('L', -1), ...f('R', 1)], sides = (f) => [...f(-1), ...f(1)];
const p = (on, geo, c, x = 0, y = 0, z = 0, more = {}) => ({ on, geo: geo.translate(x, y, z), c, ...more });
const cape = (c, len = 0.42) => [p('torso', B(0.34, len, 0.02).rotateX(0.18), c, 0, -len / 2 + 0.17, 0.25)];
const hair = (c, n = 9, h = 0.15) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.28, r = i % 3 ? 0.075 : 0.02; return p('head', K(0.045, h, 5).rotateX(Math.sin(a) * 0.6).rotateZ(-Math.cos(a) * 0.6), c, Math.cos(a) * r, 0.14, Math.sin(a) * r + 0.01); });
const gun = (c, glow, len = 0.4, r = 0.035) => [p('R', B(r * 1.7, r * 2.2, len * 0.6), c, 0, 0.055, -len * 0.25), p('R', C(r * 0.55, r * 0.55, len, 10).rotateX(H), 0x23262c, 0, 0.065, -len * 0.55), p('R', C(r * 0.6, r * 0.6, 0.02, 10).rotateX(H), glow, 0, 0.065, -len * 1.05, { glow: true })];
const plates = (c, line) => [p('torso', B(0.34, 0.16, 0.05), c, 0, 0.05, -0.19), ...sides((s) => [p('torso', B(0.13, 0.1, 0.18), c, s * 0.22, 0.15, 0)]), p('torso', B(0.2, 0.015, 0.02), line, 0, 0.04, -0.225, { glow: true })];
const wing = (c, s, more = {}) => Array.from({ length: 5 }, (_, i) => ({ on: 'torso', geo: K(0.05, 0.42 + 0.06 * (4 - i), 4).scale(1, 1, 0.25).translate(0, 0.24, 0).rotateZ(-s * (0.35 + i * 0.32)).translate(s * 0.08, 0.08, 0.24), c, ...more }));

const LOOKS = {
  scout: () => [...cape(0x4a6b48, 0.36), ...both((h) => blade(h, 0.62, 0.035, 0xdfe6ec, 0x5a5f66, { normal: true })), ...sides((s) => [p('torso', B(0.07, 0.12, 0.3), 0x8a9098, s * 0.22, -0.06, 0.05)]),
    ...hair(0x8a4a20, 9, 0.12).map((o) => ({ ...o, mode: true })), ...sides((s) => [p('head', S(0.018), 0x9affc8, s * 0.045, 0.025, -0.115, { glow: true, mode: true })])],
  nullblade: () => [...blade('R', 1.15, 0.17, 0x24242c), p('R', B(0.02, 0.05, 1).rotateX(0.55).translate(0, 0.34, -0.55), 0x8a1c28), p('head', B(0.25, 0.04, 0.25), 0x1c1c22, 0, 0.07, 0), ...hair(0xb8b8c0, 7, 0.11),
    ...[1].flatMap((s) => wing(0x15151c, s, { mode: true })), p('head', K(0.025, 0.16, 5).rotateZ(-0.4), 0x15151c, 0.07, 0.17, 0, { mode: true }), p('head', S(0.02), 0xff2a3c, 0.045, 0.025, -0.115, { glow: true, mode: true })],
  gale: () => [...blade('R', 0.7, 0.03, 0x9ff5d0, 0xe8e0c0).map((o, i) => ({ ...o, glow: i < 2 })), ...cape(0x2f6b5c), p('head', T(0.115, 0.012).rotateX(H), 0xe8c860, 0, 0.09, 0), p('head', S(0.022, 0), 0x9ff5d0, 0, 0.1, -0.118, { glow: true })],
  retry: () => [p('torso', B(0.33, 0.24, 0.04), 0x2a2a30, 0, 0, -0.17), p('torso', B(0.05, 0.24, 0.045), 0xff9a3c, 0, 0, -0.172), p('torso', B(0.34, 0.2, 0.04), 0x2a2a30, 0, 0, 0.18), ...hair(0x18181c, 8, 0.09), p('L', B(0.13, 0.02, 0.09), 0xf4f4ee, 0, -0.07, 0.02)],
  ember: () => [...blade('R', 0.78, 0.032, 0x2a2c38, 0x222222), ...sides((s) => [p('head', C(0.028, 0.028, 0.004, 14).rotateX(H), 0xfff2d0, s * 0.1, -0.03, -0.075), p('head', C(0.012, 0.012, 0.006, 10).rotateX(H), 0xd8402c, s * 0.1, -0.025, -0.077)]),
    ...Array.from({ length: 16 }, (_, i) => p('torso', B(0.08, 0.08, 0.02), (i + (i >> 2)) % 2 ? 0x1e6e58 : 0x14181a, ((i % 4) - 1.5) * 0.08, ((i >> 2) - 1.5) * 0.08, 0.215)), ...hair(0x7a2424, 7, 0.1), p('torso', B(0.16, 0.28, 0.12), 0x5a3a22, 0, -0.02, 0.3)],
  tyrant: () => [p('head', C(0.1, 0.1, 0.1, 18), 0x141418, 0, 0.17, 0.01), p('head', C(0.16, 0.16, 0.012, 22), 0x141418, 0, 0.12, 0.01), p('head', C(0.102, 0.102, 0.022, 18), 0x9a1030, 0, 0.135, 0.01), p('torso', B(0.3, 0.16, 0.03), 0xf2f2ee, 0, 0.05, -0.2), p('torso', B(0.05, 0.13, 0.02), 0x9a1030, 0, 0.03, -0.215),
    ...sides((s) => [...tail('torso', 0x9a1030, [s * 0.12, 0.02, 0.2], [s, 0.5, 0.6], [s * 0.1, 0.12, -0.16], 6, 0.03), p('head', S(0.016), 0xff3050, s * 0.045, 0.025, -0.115, { glow: true })])],
  kaiju: () => [...plates(0x23282e, 0x40e0ff), p('head', B(0.26, 0.1, 0.24), 0x23282e, 0, 0.1, 0.01), ...sides((s) => [p('head', K(0.03, 0.14, 5).rotateZ(-s * 0.7), 0xdfe8ea, s * 0.13, 0.15, 0), p('head', B(0.05, 0.012, 0.01), 0x40e0ff, s * 0.05, 0.03, -0.122, { glow: true })]), ...both((h) => [p(h, B(0.09, 0.1, 0.09), 0x23282e, 0, 0, 0.06), p(h, B(0.095, 0.012, 0.095), 0x40e0ff, 0, 0, 0.06, { glow: true })]),
    ...Array.from({ length: 5 }, (_, i) => p('torso', K(0.035, 0.13, 5).rotateX(1), 0xdfe8ea, 0, 0.16 - i * 0.075, 0.23))],
  frost: () => [...gun(0x3a4a5a, 0xa0e4ff, 0.46), ...plates(0x34424e, 0xa0e4ff), ...hair(0xe8eef4, 9, 0.09), p('R', K(0.03, 0.08, 5).rotateX(-1), 0xc8f0ff, 0, 0.12, -0.12)],
  psychic: () => [p('head', S(0.135, 2).scale(1, 0.82, 1), 0x141418, 0, 0.055, 0.012), p('head', B(0.24, 0.05, 0.06), 0x141418, 0, 0.055, -0.095), p('torso', B(0.3, 0.26, 0.03), 0x1c1c26, 0, 0, -0.18), ...Array.from({ length: 4 }, (_, i) => p('torso', S(0.012), 0xe8c860, 0, 0.09 - i * 0.06, -0.2)), ...both((h) => [p(h, T(0.055, 0.008, 14), 0xa8b8ff, 0, 0, 0.05, { glow: true })])],
  conman: () => [p('torso', B(0.33, 0.28, 0.035), 0x9a9aa2, 0, -0.01, -0.175), p('torso', B(0.1, 0.24, 0.04), 0xf4f4f0, 0, 0.01, -0.178), p('torso', B(0.04, 0.2, 0.045), 0xd86a9a, 0, 0, -0.182), ...hair(0xd8a050, 8, 0.07), p('L', C(0.028, 0.032, 0.09, 10), 0xf6f6f2, 0, 0.03, -0.05), p('L', C(0.029, 0.029, 0.02, 10), 0x6a7a8a, 0, 0.08, -0.05)],
  hungry: () => [...hair(0xf0f0f4, 10, 0.1), p('head', B(0.2, 0.075, 0.05), 0x1c1c20, 0, -0.05, -0.095), ...Array.from({ length: 5 }, (_, i) => p('head', B(0.012, 0.03, 0.01), 0xf0f0ea, (i - 2) * 0.03, -0.045, -0.123)), p('head', S(0.018), 0xff2030, -0.045, 0.025, -0.115, { glow: true }),
    ...sides((s) => [0, 1].flatMap((k) => tail('torso', 0xb01424, [s * 0.09, 0.05 - k * 0.14, 0.18], [s, 0.6 - k, 0.9], [s * 0.05, 0.14 - k * 0.1, -0.2], 7, 0.034)))],
  crimson: () => [...hair(0x2a3a6a, 9, 0.08), p('head', B(0.03, 0.12, 0.04), 0x2a3a6a, 0.075, 0.03, -0.1), ...sides((s) => [...wing(0xff4a98, s, { glow: true }), ...wing(0x5a3a9a, s).map((o) => ({ ...o, geo: o.geo.scale(0.8, 0.8, 1).translate(0, -0.02, 0.012) }))])],
  runner: () => [p('torso', B(0.34, 0.3, 0.04), 0xe8c820, 0, 0, 0.18), ...sides((s) => [p('torso', B(0.1, 0.3, 0.3), 0xe8c820, s * 0.2, 0, 0.02)]), ...Array.from({ length: 6 }, (_, i) => p('torso', B(0.05, 0.022, 0.03), 0x40ffd0, 0, 0.13 - i * 0.05, 0.21, { glow: true })), ...hair(0x2a2430, 5, 0.12), ...both((h) => [p(h, B(0.075, 0.09, 0.07), 0xb8bcc4, 0, 0, 0.05), p(h, B(0.02, 0.094, 0.02), 0x40ffd0, 0, 0, 0.05, { glow: true })])],
  brute: () => [...plates(0x5a6068, 0xff4a20), p('head', B(0.27, 0.2, 0.25), 0x4a4f56, 0, 0.05, 0.01), p('head', B(0.2, 0.025, 0.02), 0xff3a18, 0, 0.03, -0.125, { glow: true }), ...gun(0x4a4f56, 0xff7a30, 0.5, 0.055), p('L', B(0.13, 0.13, 0.14), 0x5a6068, 0, 0, 0), ...sides((s) => [p('torso', B(0.12, 0.12, 0.2), 0x3c4046, s * 0.16, 0.27, 0.12), ...[0, 1].map((k) => p('torso', C(0.022, 0.022, 0.01, 10).rotateX(H), 0xff7a30, s * 0.16 + (k - 0.5) * 0.05, 0.27, 0.015, { glow: true }))])],
  symbol: () => [...cape(0xd83a3a, 0.44), p('torso', B(0.33, 0.12, 0.03), 0x2a4ab8, 0, 0.09, -0.19), p('torso', B(0.28, 0.05, 0.035), 0xf4d83a, 0, -0.02, -0.2), ...hair(0xf4c830, 5, 0.08), ...sides((s) => [p('head', K(0.025, 0.2, 5).rotateZ(-s * 0.35), 0xf4c830, s * 0.045, 0.2, -0.06)]), ...both((h) => [p(h, B(0.09, 0.1, 0.08), 0x2a4ab8, 0, 0, 0.05)])],
  wanderer: () => [...both((h) => blade(h, 0.72, 0.03, 0xe8eef0, 0x1c3a28)), ...hair(0x3a9a5a, 11, 0.05), p('head', B(0.6, 0.026, 0.01), 0xe8eef0, -0.24, -0.055, -0.135), p('head', C(0.012, 0.012, 0.15, 8).rotateZ(H), 0xf4f4f0, 0.13, -0.055, -0.135), p('torso', T(0.2, 0.03).rotateX(H), 0x3a9a5a, 0, -0.1, 0), ...Array.from({ length: 3 }, (_, i) => p('head', K(0.009, 0.05, 4).rotateX(Math.PI), 0xf0c040, -0.125, -0.02, -0.02 + i * 0.022))],
  storm: () => [...blade('R', 0.76, 0.028, 0xc8d8ff, 0x181824), ...hair(0x14141e, 10, 0.13), p('torso', B(0.3, 0.24, 0.03), 0xe8e8f0, 0, 0, -0.18), p('torso', T(0.19, 0.022).rotateX(H), 0x7a4ac8, 0, -0.12, 0), ...sides((s) => [p('head', S(0.016), s < 0 ? 0xff3040 : 0xa060ff, s * 0.045, 0.025, -0.115, { glow: true })])],
  burner: () => [...hair(0xf4d060, 10, 0.1), ...both((h) => [p(h, B(0.095, 0.11, 0.12), 0x2a2c30, 0, 0, 0.03), p(h, C(0.026, 0.026, 0.012, 12).rotateZ(H), 0xffa030, h === 'L' ? 0.05 : -0.05, 0, 0.02, { glow: true }), ...[0, 1].map((k) => p(h, B(0.1, 0.01, 0.02), 0xffa030, 0, 0.02 - k * 0.04, 0.07, { glow: true }))]), ...plates(0x34363c, 0xffa030), p('torso', C(0.045, 0.045, 0.02, 14).rotateX(H), 0xffc050, 0, 0.06, -0.225, { glow: true }), ...sides((s) => [p('torso', C(0.04, 0.055, 0.16, 8), 0x34363c, s * 0.14, 0.2, 0.17)])],
  prince: () => [...Array.from({ length: 9 }, (_, i) => { const a = (i - 4) * 0.2; return p('head', K(0.05, 0.27 - Math.abs(i - 4) * 0.025, 5).rotateZ(-a), 0x15151c, Math.sin(a) * 0.11, 0.2, 0.02 + (i % 2) * 0.03); }), p('torso', B(0.32, 0.22, 0.05), 0xf2f0e6, 0, 0.02, -0.185), ...[0, 1, 2].map((i) => p('torso', B(0.2, 0.03, 0.055), 0xd8a838, 0, -0.03 - i * 0.045, -0.187)), ...sides((s) => [p('torso', B(0.2, 0.05, 0.22).rotateZ(-s * 0.25), 0xd8a838, s * 0.25, 0.17, 0)]), ...both((h) => [p(h, B(0.085, 0.095, 0.08), 0xf4f4f4, 0, 0, 0.05)]), p('head', K(0.03, 0.05, 5), 0x4ac84a, 0, 0.32, 0.02)],
  wheel: () => [p('head', T(0.17, 0.016, 28).rotateX(H), 0xd8b050, 0, 0.27, 0, { spin: true }), ...Array.from({ length: 4 }, (_, i) => p('head', B(0.4, 0.014, 0.018).rotateY(i * Math.PI / 4), 0xd8b050, 0, 0.27, 0, { spin: true })), ...Array.from({ length: 8 }, (_, i) => p('head', S(0.024), 0xf0d890, Math.cos(i * Math.PI / 4) * 0.2, 0.27, Math.sin(i * Math.PI / 4) * 0.2, { spin: true })),
    ...sides((s) => wing(0xf0ece0, s).slice(1, 4).map((o) => ({ on: 'head', geo: o.geo.scale(0.45, 0.45, 0.6).translate(s * 0.06, 0, -0.17), c: o.c }))), ...blade('R', 0.6, 0.07, 0xf4e8c0, 0xd8b050), p('torso', T(0.2, 0.028).rotateX(H), 0x2a2a30, 0, -0.12, 0)],
};

const cache = new Map(), mats = {};
// All parts of one fighter that move and show together, as one mesh each
function built(id) {
  if (cache.has(id)) return cache.get(id);
  const sets = new Map(), c = new THREE.Color();
  for (const o of (OUTFITS[id] ?? WARDROBE[id] ?? LOOKS[id])()) {
    const when = o.mode ? 'mode' : o.normal ? 'normal' : 'always', key = [o.on, when, o.glow ? 1 : 0, o.whole ? 1 : 0, o.spin ? o.spin.id ?? 1 : 0, o.lamp?.stage ?? 0].join(), g = o.geo.index ? o.geo.toNonIndexed() : o.geo;
    let s = sets.get(key); if (!s) sets.set(key, s = { on: o.on, when, glow: !!o.glow, whole: !!o.whole, spin: o.spin ?? null, lamp: o.lamp ?? null, pos: [], col: [] });
    c.set(o.c); s.pos.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) s.col.push(c.r, c.g, c.b);
  }
  const all = [...sets.values()].map((s) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3)); g.computeVertexNormals(); g.userData.shared = true;
    return { ...s, geo: g };
  });
  cache.set(id, all); return all;
}
function mat(glow) {
  const m = mats[glow] ??= glow ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, flatShading: true, side: THREE.DoubleSide });
  m.userData.shared = true; return m;
}

// The gear of one gorilla. It follows the parts of its avatar (js/avatar.js).
export class Gear {
  constructor(avatar, id) {
    this.avatar = avatar; this.id = id; this.on = {}; this.turn = 0; this.goal = 0; this.power = [0, 0];
    this.meshes = built(id).map((s) => {
      const at = this.on[s.on] ??= avatar.root.add(new THREE.Group()) && avatar.root.children.at(-1), m = new THREE.Mesh(s.geo, mat(s.glow));
      m.castShadow = !s.glow; Object.assign(m.userData, { when: s.when, spin: s.spin, whole: s.whole, lamp: s.lamp });
      if (s.spin?.at) { const hub = new THREE.Group(); hub.position.set(...s.spin.at); hub.rotation.set(...s.spin.tilt); hub.add(m); at.add(hub); } else at.add(m);
      return m;
    });
  }

  // charging: which hands are filling up with something [left, right]
  // stages: how far each fist is wound up, 0-3 (js/hero.js)
  update(dt, doing, charging = null, stages = null) {
    const a = this.avatar, put = (g, o, gone) => { if (!g) return; g.visible = o.visible && !gone; g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale); };
    put(this.on.head, a.head); put(this.on.torso, a.torso);
    for (const [i, s] of ['L', 'R'].entries()) {
      put(this.on[s], a.handMeshes[i]); put(this.on['U' + s], a.arms[i].upper, a.gone[i]); put(this.on['F' + s], a.arms[i].fore, a.gone[i]);
      this.power[i] += ((charging?.[i] ? 1 : 0) - this.power[i]) * (1 - Math.exp(-5 * dt));
    }
    this.turn += (this.goal - this.turn) * (1 - Math.exp(-6 * dt));
    const open = a.holes.length > 0 || a._hurt > 2;
    for (const m of this.meshes) {
      const u = m.userData; m.visible = (u.when === 'always' || (u.when === 'mode') === (doing === MODE)) && !(u.whole && open) && !(u.lamp && !(stages?.[u.lamp.side] >= u.lamp.stage));
      if (u.spin?.at && !u.spin.wheel) { const p = u.spin.side < 2 ? this.power[u.spin.side] : Math.max(...this.power); m.rotation.y = (m.rotation.y + dt * u.spin.speed * (1 + 11 * p)) % (Math.PI * 2); m.scale.setScalar(1 + 0.12 * p); } else if (u.spin) m.rotation.y = this.turn;
    }
  }

  dispose() { for (const g of Object.values(this.on)) this.avatar.root.remove(g); }
}
export const gearSamples = () => { const g = new THREE.BoxGeometry(0.1, 0.1, 0.1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(72).fill(1), 3)); return [new THREE.Mesh(g, mat(false)), new THREE.Mesh(g, mat(true))]; };
