import * as THREE from 'three';
import { OUTFITS } from './outfits.js?v=261226.0138.2b2f';
import { WARDROBE } from './wardrobe.js?v=261226.0138.2b2f';
import { MODE } from './roster.js?v=261226.0138.2b2f';

// Puts on what the fighters wear and carry (js/outfits.js, js/wardrobe.js).
// Each place is one mesh with colors in its corners, and one more for what glows.

const cache = new Map(), mats = {};
// All parts of one fighter that move and show together, as one mesh each
function built(id) {
  if (cache.has(id)) return cache.get(id);
  const sets = new Map(), c = new THREE.Color();
  for (const o of (OUTFITS[id] ?? WARDROBE[id])()) {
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
      if (u.spin && !u.spin.notch) { const p = u.spin.side < 2 ? this.power[u.spin.side] : Math.max(...this.power); m.rotation.y = (m.rotation.y + dt * u.spin.speed * (1 + 11 * p)) % (Math.PI * 2); m.scale.setScalar(1 + 0.12 * p); } else if (u.spin) m.rotation.y = this.turn;
    }
  }

  dispose() { for (const g of Object.values(this.on)) this.avatar.root.remove(g); }
}
export const gearSamples = () => { const g = new THREE.BoxGeometry(0.1, 0.1, 0.1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(72).fill(1), 3)); return [new THREE.Mesh(g, mat(false)), new THREE.Mesh(g, mat(true))]; };
