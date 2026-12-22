import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.2002.447c';
import { goreSound } from './sfx.js?v=261222.2002.447c';
import { initFlesh, fleshMat, chunks } from './flesh.js?v=261222.2002.447c';
import { Blood, SPLASH, STREAK, PRINT } from './blood.js?v=261222.2002.447c';
import { woundShapes, openMaterial, Wounds } from './wounds.js?v=261222.2002.447c';
import { TornBodies } from './ragdoll.js?v=261222.2002.447c';
import { Atoms } from './atoms.js?v=261222.2002.447c';
import { SHAPES } from './avatar.js?v=261222.2002.447c';

// What happens when someone is hit: Red wounds them, Purple tears them apart. This file decides
// what to show; the looks are in flesh.js (what's inside), wounds.js (hurt but alive),
// ragdoll.js (torn apart) and blood.js.
//
// Whoever is hit counts it in their pose flags (packGore); everyone else sees the count change and
// makes their own blood. So there's no extra message, and it can't get lost. The device that moves
// a gorilla (you for yourself, the host for the NPCs) decides about its wounds.

const G = CONFIG.gore, LUMPS = 16; // most chunks of each kind (the oldest are reused)
const R = Math.random, V = () => new THREE.Vector3();

// Torn apart with one wound means cut to atoms: nothing left but dust.
// Bits 8-9 number of hits (mod 4), bit 10 the last one was heavy, bits 11-12 wounds, bit 13 torn apart
const packGore = (g) => (g.hits & 3) << 8 | (g.heavy ? 1024 : 0) | g.wounds << 11 | (g.torn ? 8192 : 0);
const readGore = (f) => ({ hits: (f >> 8) & 3, heavy: !!(f & 1024), wounds: (f >> 11) & 3, torn: !!(f & 8192), atoms: !!(f & 8192) && ((f >> 11) & 3) === 1 });

export class Gore {
  // api: { wayAt(position) -> direction of an attack near there, or null }
  constructor(scene, renderer, world, remotes, api) {
    this.world = world; this.remotes = remotes; this.api = api;
    initFlesh(renderer);
    this.blood = new Blood(scene, world);
    this.torn = new TornBodies(scene, world, this.blood, (...a) => this._slapped(...a));
    this.atoms = new Atoms(scene);
    this.kinds = chunks().map(([geo, r]) => {
      const mesh = new THREE.InstancedMesh(geo, fleshMat().chunk, LUMPS);
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      return { mesh, r, next: 0, lumps: Array.from({ length: LUMPS }, () => ({ alive: false, pos: V(), vel: V(), rot: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), spin: 0, size: 1, born: 0, still: false, marks: 0 })) };
    });
    this.seen = new Map(); // gorilla -> { hits, torn, touching, drip, ink }
    this._p = V(); this._q = V(); this._n = V(); this._d = V(); this._push = V();
    this._m = new THREE.Matrix4(); this._s = V(); this._dq = new THREE.Quaternion(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(1, 1, 1);
    for (const k of this.kinds) for (let i = 0; i < LUMPS; i++) { k.mesh.setMatrixAt(i, this._zero); k.mesh.setColorAt(i, white); }
    // See warmUp
    const w = woundShapes(SHAPES), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, ...o });
    this.warmGroup = new THREE.Group();
    const probe = new Wounds(SHAPES, { torso: this.warmGroup, head: this.warmGroup, arms: [] });
    probe.set(3);
    this.warmGroup.add(this.atoms.sample, ...this.torn.samples, new THREE.Mesh(w.torso, openMaterial(std({ map: SHAPES.FUR_TEX }), 'torso')), new THREE.Mesh(w.head, openMaterial(std({ map: SHAPES.FACE_TEX, alphaTest: 0.5 }), 'head')));
    this.warmGroup.traverse((o) => { o.frustumCulled = false; o.castShadow = o.isMesh; });
    this.warmGroup.scale.setScalar(1e-4);
    scene.add(this.warmGroup);
    this.warmUp();
  }

  // Draw one of everything, too small to see, so the first hit doesn't stutter while the graphics
  // chip prepares. Also call this when VR starts.
  warmUp() { this.warm = 20; }

  _of(state) { return state.gore ??= { hits: 0, heavy: false, wounds: 0, torn: false, healT: 0 }; }

  // Something hit a gorilla this device moves. who: see `locals` in remote.js.
  // wounds: how many steps (of three) it adds
  hit(who, { heavy = false, torn = false, atoms = false, wounds = 1, dir = null }) {
    if (!G.on) return;
    const g = this._of(who.state);
    if (g.torn) return;
    g.hits = (g.hits + 1) & 3; g.heavy = heavy; g.torn = torn;
    g.wounds = atoms ? 1 : heavy || torn ? 3 : Math.min(3, g.wounds + wounds);
    g.healT = G.heal;
    if (atoms) this._atomise(who, dir); else if (torn) this._rip(who, dir); else this._wound(who, heavy, dir);
  }

  // The ground (or a block) here is gone: so are the marks on it, and loose lumps fall.
  gone(where) {
    this.blood.splats.forget(where);
    this.blood.wetSpots = this.blood.wetSpots.filter((s) => !where(s.x, s.y, s.z));
    for (const k of this.kinds) for (const o of k.lumps) o.still = false;
    for (const b of this.torn.bodies) for (const p of b.pieces) { p.still = false; p.calm = 0; }
  }

  // A fresh body
  clean(state) { const g = this._of(state); g.wounds = 0; g.torn = false; }

  update(dt, eye) {
    if (!G.on) return;
    this.eye = eye;
    this.warmGroup.visible = this.warm > 0;
    this.blood.update(this.warm > 0);
    for (const who of this.remotes.locals) {
      const g = this._of(who.state);
      if (!g.torn && g.wounds > 0 && (g.healT -= dt) <= 0) { g.wounds--; g.healT = G.heal; }
      who.state.goreFlags = packGore(g);
      this._show(who, g, dt);
    }
    for (const who of this.remotes.others()) {
      const g = readGore(who.state.orbFlags || 0), was = this.seen.get(who);
      if (was && was.hits !== g.hits) {
        const at = who.state.torsoPos;
        if (g.torn && !was.torn) { if (g.atoms) this._atomise(who, this.api.wayAt(at)); else this._rip(who, this.api.wayAt(at)); } else if (!g.torn) this._wound(who, g.heavy, null);
      }
      if (was?.torn && !g.torn) who.snap(); // back in one piece, somewhere else
      this._show(who, g, dt);
    }
    for (const who of this.seen.keys()) if (!this.remotes.has(who) && !this.remotes.locals.includes(who)) this.seen.delete(who);
    this._moveLumps(dt);
    this.torn.update(dt, eye);
    this.atoms.update();
    if (this.warm > 0) this.warm--;
  }

  // Someone's wounds, drips, spurts and handprints
  _show(who, g, dt) {
    const { state, avatar } = who;
    let s = this.seen.get(who);
    if (!s) this.seen.set(who, s = { touching: [false, false], drip: 0, ink: [0, 0] });
    s.hits = g.hits; s.torn = g.torn;
    avatar.setTorn(g.torn);
    if (g.torn) { s.ink = [0, 0]; return; }
    avatar.setWounds(g.wounds);
    if (g.wounds > 0 && (s.drip -= dt) <= 0) {
      s.drip = (0.4 + R() * 0.5) / g.wounds;
      this._p.copy(state.torsoPos).add(this._d.set((R() - 0.5) * 0.24, -0.05, (R() - 0.5) * 0.24));
      this.blood.drop(this._p, this._q.set((R() - 0.5) * 0.5, -0.3, (R() - 0.5) * 0.5), 0.007 + R() * 0.006, 0.07 + R() * 0.1);
    }
    if (g.wounds === 3 && avatar.wounds?.beat(this.blood.now)) { // the open chest spurts with every heartbeat
      const front = this._d.set(-0.02, 0.04, -0.17).applyQuaternion(avatar.torso.quaternion), at = this._p.copy(avatar.torso.position).add(front), way = front.setY(0.5).normalize().multiplyScalar(1.6);
      this.blood.spray(at.clone(), way.clone(), { n: 7, speed: 0.5, up: 0.7, size: 0.013, mark: 0.12, threads: 1 });
    }
    for (let i = 0; i < 2; i++) {
      const h = state.hands[i], on = h.touching && h.tracked;
      if (on && !s.touching[i] && h.quat) {
        const at = h.view || h.pos, n = this._n, d = this.world.signedDistance(at, n), box = this.world.nearest;
        // Hands get bloody from your own wounds, or from putting them in someone's blood.
        if (g.wounds > 0 || this.blood.isWet(at)) s.ink[i] = 7;
        if (s.ink[i] > 0 && d < 0.15) {
          const k = (0.5 + 0.5 * s.ink[i] / 7) * 0.24;
          this.blood.splat({ pos: this._p.copy(at).addScaledVector(n, -d), n, dir: this._d.set(0, 0, -1).applyQuaternion(h.quat), box, w: i ? -k : k, l: k, cell: PRINT });
          if (g.wounds === 0) s.ink[i]--;
        }
      }
      s.touching[i] = on;
      avatar.setBloodyHand(i, Math.max([0, 0.35, 0.65, 0.85][g.wounds], s.ink[i] / 9));
    }
  }

  // One of many quick cuts makes less of a mess than a single big hit.
  _wound(who, heavy, dir) {
    const now = this.blood.now, soon = now - (who.lastHit ?? -9) < 0.7, at = who.state.torsoPos;
    who.lastHit = now;
    if (heavy || !soon) { this.burst(at, heavy, dir, who.avatar.fur.color); return; }
    const a = R() * 6.283, way = V().set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(2.5);
    goreSound('cut', at);
    this.blood.spray(at, way, { n: 15, speed: 1.6, up: 2.6, size: 0.015, mark: 0.26, threads: 4, mist: 1 });
    this._lumps([0, R() < 0.3 ? 1 : 0, R() < 0.6 ? 1 : 0, R() < 0.4 ? 1 : 0, 0, 0, 0], at, way, false, who.avatar.fur.color);
  }

  // Nothing left but dust and a red cloud
  _atomise(who, dir) {
    const at = who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize();
    this.atoms.scatter(who.avatar, way);
    who.avatar.setTorn(true);
    goreSound('atoms', at);
    this.blood.spray(at, way, { n: 90, speed: 3.5, up: 3.5, size: 0.008, mark: 0.22, mist: 30 });
    this.blood.pool(at, 1.3, 5);
  }

  // A hit that leaves them in one piece. dir: which way, if known.
  burst(at, heavy, dir, color) {
    const way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize().multiplyScalar(heavy ? 5 : 3);
    goreSound(heavy ? 'burst' : 'hit', at);
    this.blood.spray(at, way, heavy ? { n: 120, speed: 5.5, up: 4.5, size: 0.022, mark: 0.5, threads: 14, mist: 12 } : { n: 55, speed: 4, up: 3.4, size: 0.018, mark: 0.36, threads: 6, mist: 6 });
    this.blood.pool(at, heavy ? 1.5 : 0.8, 7);
    // slab with fur, meat, small meat, rag, bone, rib, vertebra
    this._lumps(heavy ? [4, 5, 7, 4, 2, 3, 0] : [1, 2, 3, 1, 0, 0, 0], at, way, heavy, color);
  }

  _rip(who, dir) {
    const at = who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize(); else way.set(R() - 0.5, 0, R() - 0.5).normalize();
    way.multiplyScalar(5.5);
    this.torn.rip(who.avatar, way, !!who.me);
    who.avatar.setTorn(true);
    goreSound('rip', at);
    this.blood.spray(at, way, { n: 230, speed: 6.5, up: 5.5, size: 0.025, mark: 0.65, threads: 30, mist: 26 });
    this.blood.pool(at, 2.1, 8);
    this._lumps([7, 8, 12, 7, 4, 6, 4], at, way, true, who.avatar.fur.color);
  }

  // A piece of a body landed.
  _slapped(at, n, slide, box, speed, r) {
    const long = slide.lengthSq() > 1e-4, w = Math.min(0.75, 0.16 + r * 2 + speed * 0.03);
    this.blood.splat({ pos: at, n, dir: long ? slide : this._d.set(R() - 0.5, R() - 0.5, R() - 0.5), box, w, l: w * (long ? 1.7 : 1.1), cell: long ? STREAK : SPLASH[Math.floor(R() * 3)], grow: 0.15 });
    this._slapSound(at, r > 0.09);
  }

  _slapSound(at, big) {
    if (this.blood.now - (this._slap ?? -1) < 0.06) return;
    this._slap = this.blood.now;
    goreSound(big ? 'thud' : 'slap', at);
  }

  // ---------- Loose chunks ----------
  _lumps(counts, at, way, heavy, color) {
    counts.forEach((n, k) => {
      const K = this.kinds[k];
      for (let i = 0; i < n; i++) {
        const o = K.lumps[K.next], a = R() * 6.283, out = 0.8 + R() * (heavy ? 3.6 : 2);
        K.mesh.setColorAt(K.next, color); K.mesh.instanceColor.needsUpdate = true;
        K.next = (K.next + 1) % LUMPS;
        o.alive = true; o.still = false; o.born = this.blood.now; o.marks = 0; o.trail = 0; o.size = k < 4 ? 0.65 + R() * 0.7 : 0.85 + R() * 0.3;
        o.pos.set(at.x + (R() - 0.5) * 0.2, at.y + R() * 0.15, at.z + (R() - 0.5) * 0.2);
        o.vel.set(Math.cos(a) * out, 1.4 + R() * (heavy ? 4.4 : 3), Math.sin(a) * out).addScaledVector(way, R() * 0.9);
        o.rot.setFromAxisAngle(o.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6);
        o.spin = 5 + R() * 14;
      }
    });
  }

  _moveLumps(dt) {
    const now = this.blood.now;
    for (const K of this.kinds) {
      let any = false, moved = false;
      K.lumps.forEach((o, i) => {
        if (!o.alive) return;
        const age = now - o.born, r = K.r * o.size;
        if (age > G.stay) { o.alive = false; K.mesh.setMatrixAt(i, this._zero); moved = true; return; }
        any = true;
        const fade = Math.min(1, (G.stay - age) / 2);
        if (o.still && fade === 1) return;
        if (!o.still) {
          o.vel.y -= 9.8 * dt;
          // It trails blood through the air.
          if ((o.trail += dt) > 0.05 && age < 1.2) { o.trail = 0; this.blood.drop(this._p.copy(o.pos), this._q.copy(o.vel).multiplyScalar(0.5), 0.004 + R() * 0.007, R() < 0.3 ? 0.07 : 0, R() < 0.12 ? 2 : 0); }
          // Small steps, so fast ones don't fall through things.
          const steps = Math.min(6, Math.ceil((o.vel.length() * dt) / 0.03));
          for (let s = 0; s < steps; s++) {
            o.pos.addScaledVector(o.vel, dt / steps);
            const res = this.world.pushOut(o.pos, r, this._push);
            if (!res.count) continue;
            o.pos.add(this._push);
            const n = this._n.copy(res.normals[0]), into = -o.vel.dot(n);
            if (into > 0.8 && o.marks < 3) {
              o.marks++;
              const w = 0.1 + R() * 0.16;
              this.blood.splat({ pos: this._p.copy(o.pos).addScaledVector(n, -r), n, dir: o.vel, box: res.boxes[0], w, l: w * (1 + Math.min(1.5, o.vel.length() * 0.25)), cell: o.vel.length() > 2.4 ? STREAK : SPLASH[o.marks % 3], grow: 0.2 });
              if (o.marks === 1) this._slapSound(o.pos, false);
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
