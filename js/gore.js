import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { goreSound, regrowSound } from './sfx.js?v=261226.0233.b5f9';
import { initFlesh, fleshMat, chunks } from './flesh.js?v=261226.0233.b5f9';
import { Blood, SPLASH, STREAK, PRINT } from './blood.js?v=261226.0233.b5f9';
import { woundShapes, openMaterial, Wounds } from './wounds.js?v=261226.0233.b5f9';
import { bitten, noHoles, armLeft, takesArm, MOST } from './bite.js?v=261226.0233.b5f9';
import { TornBodies } from './ragdoll.js?v=261226.0233.b5f9';
import { Atoms } from './atoms.js?v=261226.0233.b5f9';
import { SHAPES } from './avatar.js?v=261226.0233.b5f9';

// What happens when someone is hit: Red and Purple punch a hole through them. This file decides
// what to show; the looks are in flesh.js (what's inside), wounds.js (hurt but alive),
// ragdoll.js (torn apart) and blood.js.
//
// Whoever is hit counts it in their pose flags (packGore); everyone else sees the count change and
// makes their own blood. So there's no extra message, and it can't get lost. The device that moves
// a gorilla (you for yourself, the host for the NPCs) decides about its wounds.

const G = CONFIG.gore, LUMPS = 16; // most chunks of each kind (the oldest are reused), if flesh.js doesn't say otherwise
const R = Math.random, V = () => new THREE.Vector3();

// Torn apart with one wound means cut to atoms: nothing left but dust. With two: cut in two, at the neck or the waist.
// With none: dead with a round hole through the chest.
// Bits 20-21 / 22-23 the left / right arm (1 its lower half is off, 2 all of it), bit 24 cut at the waist. A lost arm doesn't work (Player.lost).
// Where exactly an arm was cut, and round holes: extra numbers after the pose (packBody in bite.js).
// Bits 8-9 number of hits (mod 4), bit 10 the last one was heavy, bits 11-12 wounds, bit 13 torn apart
const packGore = (g) => (g.hits & 3) << 8 | (g.heavy ? 1024 : 0) | g.wounds << 11 | (g.torn ? 8192 : 0) | g.arms[0] << 20 | g.arms[1] << 22 | (g.waist ? 1 << 24 : 0);
const readGore = (f) => ({ hits: (f >> 8) & 3, heavy: !!(f & 1024), wounds: (f >> 11) & 3, torn: !!(f & 8192), holed: !!(f & 8192) && ((f >> 11) & 3) === 0, atoms: !!(f & 8192) && ((f >> 11) & 3) === 1, cut: !!(f & 8192) && ((f >> 11) & 3) === 2, arms: [(f >> 20) & 3, (f >> 22) & 3], waist: !!(f & (1 << 24)) });

// How many lumps of each kind: the first nine by position (slab with fur, meat, small meat, rag, bone, rib, vertebra, whole bone, piece of
// spine), the others by name. A half means every other time.
const PARTS = ['eye', 'jaw', 'finger', 'liver', 'lung', 'kidney', 'brain', 'gut', 'tooth'];
const mess = (first, more = {}) => Array.from({ length: 9 }, (_, i) => first[i] ?? 0).concat(PARTS.map((k) => more[k] ?? 0));

export class Gore {
  // api: { wayAt(position) -> direction of an attack near there, or null }
  constructor(scene, renderer, world, remotes, api) {
    this.world = world; this.remotes = remotes; this.api = api;
    initFlesh(renderer);
    this.blood = new Blood(scene, world);
    this.torn = new TornBodies(scene, world, this.blood, (...a) => this._slapped(...a), (...a) => this._came(...a));
    this.atoms = new Atoms(scene);
    this.made = 0; // lumps so far
    this.kinds = chunks().map(([geo, r, long = 0, { most = LUMPS, small = false, ...o } = {}]) => {
      const mesh = new THREE.InstancedMesh(geo, fleshMat().chunk, most);
      mesh.frustumCulled = false; mesh.castShadow = !small; mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      return { ...o, mesh, r, long, next: 0, lumps: Array.from({ length: most }, () => ({ alive: false, pos: V(), vel: V(), rot: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), spin: 0, size: 1, born: 0, still: false, marks: 0 })) };
    });
    this.luck = 1; // 0: arms never come off (for tests)
    this.seen = new Map(); // gorilla -> { hits, torn, touching, drip, ink, arms, spurt }
    this._p = V(); this._q = V(); this._n = V(); this._d = V(); this._push = V();
    this._m = new THREE.Matrix4(); this._s = V(); this._dq = new THREE.Quaternion(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = this.white = new THREE.Color(1, 1, 1);
    this.torn.onSnap = (at) => goreSound('snap', at);
    this.torn.onPump = (at) => goreSound('pump', at);
    this.torn.onStruck = (at, v, k) => { goreSound('thud', at); this.blood.spray(at.clone(), v.clone().multiplyScalar(0.3), { n: Math.round(10 + k * 3), speed: 1.4, up: 1.6, size: 0.015, mark: 0.24, threads: 4, mist: 1 }); };
    this.shoves = Array.from({ length: 24 }, () => ({ at: V(), v: V(), r: 0.045 }));
    for (const k of this.kinds) for (let i = 0; i < k.lumps.length; i++) { k.mesh.setMatrixAt(i, this._zero); k.mesh.setColorAt(i, white); }
    // See warmUp
    const w = woundShapes(SHAPES), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, ...o });
    this.warmGroup = new THREE.Group();
    const probe = new Wounds(SHAPES, { torso: this.warmGroup, head: this.warmGroup, arms: [] });
    probe.set(3);
    this.warmGroup.add(this.atoms.sample, ...this.torn.samples, new THREE.Mesh(w.torso, bitten(std({ map: SHAPES.FUR_TEX }), probe.holes)), new THREE.Mesh(w.torso, bitten(std({ map: SHAPES.CHEST_TEX, alphaTest: 0.5 }), probe.holes)), new THREE.Mesh(w.torso, probe.mats.bitten), new THREE.Mesh(w.torso, openMaterial(std({ map: SHAPES.FUR_TEX }), 'torso')), new THREE.Mesh(w.head, openMaterial(std({ map: SHAPES.FACE_TEX, alphaTest: 0.5 }), 'head')));
    this.warmGroup.traverse((o) => { o.frustumCulled = false; o.castShadow = o.isMesh; });
    this.warmGroup.scale.setScalar(1e-4);
    scene.add(this.warmGroup);
    this.warmUp();
  }

  // Draw one of everything, too small to see, so the first hit doesn't stutter while the graphics
  // chip prepares. Also call this when VR starts.
  warmUp() { this.warm = 20; }

  _of(state) { return state.gore ??= { hits: 0, heavy: false, wounds: 0, torn: false, healT: 0, arms: [0, 0], cut: [0, 0], holes: [], waist: false }; }

  // How many times this attack has hit someone since they were last unhurt, this time included
  tally(who, what) { const t = this._of(who.state).tally ??= {}; return t[what] = (t[what] ?? 0) + 1; }

  // Something hit a gorilla this device moves. who: see `locals` in remote.js.
  // wounds: how many steps (of three) it adds
  // bite: a round hole it punches (see holeAt in bite.js). arm: { arm, cut }: that arm is cut through there
  // cut: when it kills, 'head' or 'waist' for a clean cut there. limb: chance to take an arm off
  hit(who, { heavy = false, torn = false, atoms = false, wounds = 1, dir = null, cut = null, bite = null, arm = null, limb = heavy ? G.limbHeavy : G.limb }) {
    if (!G.on) return;
    const g = this._of(who.state);
    if (g.torn) return;
    g.hits = (g.hits + 1) & 3; g.heavy = heavy; g.torn = torn;
    g.waist = cut === 'waist';
    g.wounds = atoms ? 1 : torn && bite ? 0 : torn && cut ? 2 : heavy || torn ? 3 : Math.min(3, g.wounds + wounds);
    g.healT = G.heal;
    if (bite && !atoms) {
      if (g.holes.length >= MOST) g.holes.shift();
      g.holes.push(bite);
      for (let i = 0; i < 2; i++) if (takesArm(bite, i)) { g.arms[i] = 2; g.cut[i] = 0; }
    } else if (arm) { g.arms[arm.arm] = arm.cut < 1 ? 2 : 1; g.cut[arm.arm] = arm.cut; } else if (!torn && R() < limb * this.luck) this._limb(who, g, dir);
    if (atoms) this._atomise(who, dir); else if (torn && bite) this._holed(who, g.holes, dir); else if (torn && cut) this._cleave(who, g.waist, dir); else if (torn) this._rip(who, dir); else this._wound(who, heavy, dir);
  }

  // Which arm comes off: mostly the one on the side the blow came from. _show makes it fly.
  _limb(who, g, dir) {
    const s = who.state;
    let i = R() < 0.5 ? 0 : 1;
    if (dir && R() < 0.75) { const right = this._d.set(1, 0, 0).applyQuaternion(who.avatar.torso.quaternion); if (Math.abs(right.dot(dir)) > 0.25) i = right.dot(dir) < 0 ? 1 : 0; }
    if (g.arms[i] === 2) i = 1 - i;
    if (g.arms[i] === 2 || (!s.hands[i].tracked && !g.arms[i])) return;
    g.arms[i] = g.arms[i] === 1 || R() < 0.35 ? 2 : 1; g.cut[i] = 2 - g.arms[i];
    g.wounds = Math.max(g.wounds, 1);
  }

  // The ground (or a block) here is gone: so are the marks on it, and loose lumps fall.
  gone(where) {
    this.blood.splats.forget(where);
    this.blood.wetSpots = this.blood.wetSpots.filter((s) => !where(s.x, s.y, s.z));
    for (const k of this.kinds) for (const o of k.lumps) o.still = false;
    for (const b of this.torn.bodies) for (const p of b.pieces) { p.still = false; p.calm = 0; }
  }

  // A fresh body
  clean(state) { const g = this._of(state); g.wounds = 0; g.torn = false; g.tally = null; g.arms = [0, 0]; g.holes = []; }

  update(dt, eye) {
    if (!G.on) return;
    this.eye = eye;
    this.warmGroup.visible = this.warm > 0;
    this.blood.update(this.warm > 0);
    for (const who of this.remotes.locals) {
      const g = this._of(who.state);
      if (!g.torn && g.wounds > 0 && (g.healT -= dt) <= 0) { g.wounds--; g.healT = G.heal; if (g.wounds < 2) { g.arms = [0, 0]; g.holes = []; } } // (arms grow back)
      if (g.torn || !g.wounds) g.tally = null; // healed: attacks that need several hits start over
      who.state.goreFlags = packGore(g);
      this._show(who, g, dt);
    }
    for (const who of this.remotes.others()) {
      const g = Object.assign(readGore(who.state.orbFlags || 0), who.state.body ?? { cut: [0, 0], holes: [] }), was = this.seen.get(who);
      if (was && was.hits !== g.hits) {
        const at = who.state.torsoPos;
        if (g.torn && !was.torn) { if (g.atoms) this._atomise(who, this.api.wayAt(at)); else if (g.holed) this._holed(who, g.holes, this.api.wayAt(at)); else if (g.cut) this._cleave(who, g.waist, this.api.wayAt(at)); else this._rip(who, this.api.wayAt(at)); } else if (!g.torn) this._wound(who, g.heavy, null);
      }
      if (was?.torn && !g.torn) who.snap(); // back in one piece, somewhere else
      this._show(who, g, dt);
    }
    for (const who of this.seen.keys()) if (!this.remotes.has(who) && !this.remotes.locals.includes(who)) this.seen.delete(who);
    if (dt > 0) { this._shove(dt); this._moveLumps(dt); this.torn.update(dt, eye); } // (time can stand still, js/stands.js)
    this.atoms.update();
    if (this.warm > 0) this.warm--;
  }

  // Hands that swing hit what's lying about. (Not one that reaches for something, or that jumped.)
  _shove(dt) {
    const list = [];
    for (const [who, s] of this.seen) for (let i = 0; i < 2 && !s.torn; i++) {
      const h = who.state.hands[i], at = h.view || h.pos, was = (s.hand ??= [V().set(0, -99, 0), V().set(0, -99, 0)])[i], far = was.distanceTo(at);
      if (h.tracked && far > 2.6 * dt && far < Math.min(0.6, 12 * dt) && list.length < this.shoves.length) { const o = this.shoves[list.length]; o.at.copy(at); o.v.subVectors(at, was).divideScalar(dt); list.push(o); }
      was.copy(at);
    }
    if (!list.length) return;
    this.torn.shove(list, dt);
    for (const K of this.kinds) if (K.mesh.visible) for (const o of K.lumps) if (o.alive && !o.held && this.blood.now - o.fly > 0.35) for (const h of list) { // (not what that hand just threw)
      if (o.pos.distanceToSquared(h.at) > (K.r * o.size + h.r) ** 2) continue;
      o.vel.copy(h.v).multiplyScalar(0.7).clampLength(0, 8); o.vel.y += 0.8; o.still = false; o.fly = this.blood.now; o.spin = 6 + R() * 10; o.marks = Math.min(o.marks, 2);
    }
  }

  // Someone's wounds, drips, spurts and handprints
  _show(who, g, dt) {
    const { state, avatar } = who;
    let s = this.seen.get(who);
    if (!s) this.seen.set(who, s = { touching: [false, false], drip: 0, ink: [0, 0], arms: [...g.arms], left: g.arms.map((a, i) => armLeft(a, g.cut[i])), spurt: [9, 9], grow: [0, 0] });
    s.hits = g.hits; s.torn = g.torn;
    avatar.setTorn(g.torn);
    if (g.torn) { s.gory = 0; s.ink = [0, 0]; s.arms = [0, 0]; s.left = [2, 2]; s.grow = [0, 0]; return; }
    avatar.setHoles(g.holes);
    this._arms(who, g, s, dt);
    avatar.setWounds(g.wounds);
    // Blood on the fur: your own and others', and it wears off slowly.
    s.gory = Math.max(0, (s.gory ?? 0) - dt / G.stay, [0, 0, 0.35, 0.6][g.wounds]);
    avatar.setGory(Math.ceil(s.gory * 12) / 12);
    if (g.wounds > 0 && (s.drip -= dt) <= 0) {
      s.drip = (0.4 + R() * 0.5) / g.wounds;
      this._p.copy(state.torsoPos).add(this._d.set((R() - 0.5) * 0.24, -0.05, (R() - 0.5) * 0.24));
      this.blood.drop(this._p, this._q.set((R() - 0.5) * 0.5, -0.3, (R() - 0.5) * 0.5), 0.007 + R() * 0.006, 0.07 + R() * 0.1);
    }
    if (g.wounds === 3 && avatar.wounds?.beat(this.blood.now)) { // the open chest spurts with every heartbeat
      const front = this._d.set(-0.02, 0.04, -0.17).applyQuaternion(avatar.torso.quaternion), at = this._p.copy(state.torsoPos).addScaledVector(front, avatar.size ?? 1), way = front.setY(0.5).normalize().multiplyScalar(1.6);
      this.blood.spray(at.clone(), way.clone(), { n: 7, speed: 0.5, up: 0.7, size: 0.013, mark: 0.12, threads: 1 });
    }
    for (let i = 0; i < 2; i++) {
      const h = state.hands[i], on = h.touching && h.tracked;
      if (on && !s.touching[i] && h.quat) {
        const at = h.view || h.pos, n = this._n, d = this.world.signedDistance(at, n), box = this.world.nearest;
        // Hands get bloody from your own wounds, or from putting them in someone's blood.
        const wet = this.blood.isWet(at);
        if (g.wounds > 0 || wet) s.ink[i] = 7;
        if (wet) { // a hand in a puddle
          goreSound('puddle', at);
          for (let k = 0; k < 7; k++) { const a = R() * 6.283, o = 0.5 + R() * 1.1; this.blood.drop(this._p.copy(at), this._q.set(Math.cos(a) * o, 0.5 + R() * 1.2, Math.sin(a) * o), 0.004 + R() * 0.007, k % 3 ? 0 : 0.08); }
        }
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

  _arms(who, g, s, dt) {
    const { avatar, state } = who;
    for (let i = 0; i < 2; i++) {
      const is = g.arms[i], was = s.left[i], left = armLeft(is, g.cut[i]);
      if (left < was - 0.01) {
        const at = avatar.arms[i].upper.position.lengthSq() > 0 && avatar.plain(() => this.torn.shed(avatar, i, was, left, this.api.wayAt(who.state.torsoPos), !!who.me));
        s.spurt[i] = 0; s.grow[i] = 0;
        goreSound('limb', who.state.torsoPos);
        if (at) { this.blood.spray(at, this._d.set(0, 0, 0), { n: 45, speed: 3, up: 3.2, size: 0.02, mark: 0.4, threads: 10, mist: 6 }); this._lumps(mess([0, 1, 3, 2, 2], { finger: was === 2 ? 0.7 : 0 }), at, this._d.set(0, 0, 0), false, avatar.fur.color); }
      } else if (left > was + 0.01) { s.grow[i] = 0; s.spurt[i] = 9; if (state.mending || state.orbFlags < 0) regrowSound('snap', state.torsoPos); }
      avatar.setArm(i, is, left);
      s.arms[i] = is; s.left[i] = left;
      // Growing back while they heal themselves (js/regrow.js): half an arm at a time. If they stop, it withers.
      const mends = !g.holes.length && (state.mending || (state.orbFlags || 0) < 0); // (first the holes close)
      s.grow[i] = is ? Math.max(0, Math.min(1, s.grow[i] + (mends ? dt / CONFIG.regrow.arm : -dt * 1.5))) : 0;
      avatar.grow[i] = s.grow[i];
      if (s.grow[i] === 1 && state.gore === g) { g.arms[i]--; g.cut[i] = 1; continue; } // (only on the device that moves them)
      if (!is || s.grow[i] > 0) continue;
      // The stump pumps blood with every heartbeat, less and less.
      const old = s.spurt[i], t = s.spurt[i] += dt, beat = t < 6 ? 0.42 : 1.1;
      if (Math.floor(t / beat) === Math.floor(old / beat)) continue;
      const at = avatar.stump(i, V(), this._n), k = Math.max(0.12, 1 - t / 7), way = this._n.clone().multiplyScalar(0.6 + 2.6 * k).add(this._d.set(0, 0.9 * k, 0));
      this.blood.spray(at, way, { n: Math.ceil(12 * k), speed: 0.3 * k, up: 0.5 * k, size: 0.015, mark: 0.22, threads: Math.round(4 * k) });
    }
  }

  // Everyone close by gets it on their hands.
  _soak(at, reach) {
    for (const [who, s] of this.seen) {
      const far = who.state.torsoPos.distanceTo(at);
      if (s.torn) continue;
      if (far < reach) s.ink = [7, 7];
      if (far < reach * 1.5) s.gory = Math.min(1, (s.gory ?? 0) + 0.75 * (1 - far / (reach * 1.5)) + 0.15); // and all over their fur
    }
  }

  // Cut in two: the head flies off a body that slumps down, or the top half slides off the legs.
  _cleave(who, waist, dir) {
    const at = who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize();
    who.avatar.plain(() => this.torn.cleave(who.avatar, waist, way, !!who.me));
    who.avatar.setTorn(true);
    goreSound('limb', at); goreSound('burst', at);
    this.blood.spray(waist ? at : who.state.headPos, way.clone().multiplyScalar(2.5), { n: 130, speed: 3.6, up: 4.6, size: 0.022, mark: 0.5, threads: 22, mist: 14 });
    this.blood.gouts(at, way, 7, 7, 0.6);
    this.blood.pool(at, 1.6, 9);
    this._soak(at, 1.7);
    this._lumps(waist ? mess([2, 4, 5, 3, 1, 2, 3, 0, 1], { liver: 1, kidney: 2, gut: 3 }) : mess([1, 2, 4, 2, 1, 0, 3], { tooth: 1 }), at, way, false, who.avatar.fur.color);
  }

  // Dead, with a round hole right through: they stay on their feet for a moment, then drop.
  _holed(who, holes, dir) {
    const at = holes.at(-1)?.part ? who.state.headPos : who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize(); else way.set(R() - 0.5, 0, R() - 0.5).normalize();
    who.avatar.plain(() => this.torn.hole(who.avatar, holes, way, !!who.me));
    who.avatar.setTorn(true);
    goreSound('limb', at); goreSound('burst', at);
    this.blood.spray(at, way.clone().multiplyScalar(6), { n: 170, speed: 3, up: 3.2, size: 0.022, mark: 0.55, threads: 24, mist: 20 });
    this.blood.gouts(at, way, 10, 11, 0.6);
    this.blood.pool(at, 1.5, 9);
    this._soak(at, 1.7);
    this._lumps(holes.at(-1)?.part ? mess([3, 4, 8, 3, 7, 0, 1], { brain: 1, eye: 1.5, tooth: 6, jaw: 0.6 }) : mess([3, 5, 9, 4, 5, 7, 2], { lung: 1, liver: 0.5, gut: 0.5 }), at, way.multiplyScalar(5), false, who.avatar.fur.color);
  }

  // One of many quick cuts makes less of a mess than a single big hit.
  _wound(who, heavy, dir) {
    const now = this.blood.now, soon = now - (who.lastHit ?? -9) < 0.7, at = who.state.torsoPos;
    who.lastHit = now;
    if (heavy || !soon) { this.burst(at, heavy, dir, who.avatar.fur.color); return; }
    const a = R() * 6.283, way = V().set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(2.5);
    goreSound('cut', at);
    this.blood.spray(at, way, { n: 15, speed: 1.6, up: 2.6, size: 0.015, mark: 0.26, threads: 4, mist: 1 });
    this._lumps(mess([0, 0.3, 0.6, 0.4], { tooth: 0.12, finger: 0.05 }), at, way, false, who.avatar.fur.color);
  }

  // Nothing left but dust and a red cloud
  _atomise(who, dir) {
    const at = who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize();
    who.avatar.plain(() => this.atoms.scatter(who.avatar, way));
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
    if (dir) this.blood.gouts(at, way.clone().normalize(), heavy ? 8 : 4, heavy ? 9 : 6, heavy ? 0.7 : 0.45);
    if (heavy) this._soak(at, 1.5);
    this.blood.pool(at, heavy ? 1.5 : 0.8, 7);
    // slab with fur, meat, small meat, rag, bone, rib, vertebra, whole bone, piece of spine
    this._lumps(heavy ? mess([4, 5, 7, 4, 4, 4, 1], { tooth: 2, finger: 0.4, eye: 0.15 }) : mess([1, 2, 3, 1, 1], { tooth: 0.5 }), at, way, heavy, color);
  }

  _rip(who, dir) {
    const at = who.state.torsoPos, way = V();
    if (dir) way.set(dir.x, 0, dir.z).normalize(); else way.set(R() - 0.5, 0, R() - 0.5).normalize();
    way.multiplyScalar(5.5);
    who.avatar.plain(() => this.torn.rip(who.avatar, way, !!who.me));
    who.avatar.setTorn(true);
    goreSound('rip', at);
    this.blood.spray(at, way, { n: 230, speed: 6.5, up: 5.5, size: 0.025, mark: 0.65, threads: 30, mist: 26 });
    this.blood.pool(at, 2.1, 8);
    this.blood.gouts(at, way.clone().normalize(), 12, 11, 0.8);
    this._soak(at, 2);
    this._lumps(mess([7, 8, 12, 7, 7, 9, 6, 3, 2], { eye: 1.4, jaw: 0.7, finger: 3, liver: 1, lung: 1, kidney: 2, brain: 0.6, gut: 3, tooth: 6 }), at, way, true, who.avatar.fur.color);
  }

  // A piece of a body landed.
  _slapped(at, n, slide, box, speed, r) {
    const long = slide.lengthSq() > 1e-4, w = Math.min(0.75, 0.16 + r * 2 + speed * 0.03);
    this.blood.splat({ pos: at, n, dir: long ? slide : this._d.set(R() - 0.5, R() - 0.5, R() - 0.5), box, w, l: w * (long ? 1.7 : 1.1), cell: long ? STREAK : SPLASH[Math.floor(R() * 3)], grow: 0.15 });
    this._slapSound(at, r > 0.09);
  }

  // An arm or a head that someone pulled off a body
  _came(at, color, big) {
    goreSound('limb', at);
    this.blood.spray(at.clone(), this._d.set(0, 0, 0), { n: big ? 70 : 45, speed: 2.6, up: 2.6, size: 0.02, mark: 0.36, threads: big ? 16 : 10, mist: 5 });
    this._lumps([1, 1, 3, 3, 1, 0, big ? 1 : 0, 0, 0], at, this._d.set(0, 0, 0), false, color);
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
      for (let i = Math.floor(n + R()); i > 0; i--) {
        for (let j = 0; j < K.lumps.length && K.lumps[K.next].held; j++) K.next = (K.next + 1) % K.lumps.length;
        const o = K.lumps[K.next], a = R() * 6.283, out = 0.8 + R() * (heavy ? 3.6 : 2);
        K.mesh.setColorAt(K.next, color); K.mesh.instanceColor.needsUpdate = true;
        K.next = (K.next + 1) % K.lumps.length;
        o.alive = true; o.still = o.held = false; o.born = o.fly = this.blood.now; o.made = ++this.made; o.marks = 0; o.trail = 0; o.size = k < 4 ? 0.65 + R() * 0.7 : k > 8 ? 0.95 + R() * 0.15 : 0.85 + R() * 0.3;
        o.pos.set(at.x + (R() - 0.5) * 0.2, at.y + R() * 0.15, at.z + (R() - 0.5) * 0.2); (o.home ??= V()).copy(o.pos);
        o.vel.set(Math.cos(a) * out, 1.4 + R() * (heavy ? 4.4 : 3), Math.sin(a) * out).addScaledVector(way, R() * 0.9);
        o.rot.setFromAxisAngle(o.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6);
        o.spin = 5 + R() * 14;
      }
    });
  }

  // One lump, lying still in the air until someone's hand takes it (js/hold.js). Returns which.
  oneLump(k, at, color) {
    const K = this.kinds[k];
    this._lumps(this.kinds.map((_, j) => (j === k ? 1 : 0)), at, this._d.set(0, 0, 0), false, color);
    const i = (K.next + K.lumps.length - 1) % K.lumps.length;
    K.lumps[i].pos.copy(at); K.lumps[i].home.copy(at);
    K.lumps[i].vel.set(0, 0, 0);
    return i;
  }

  // Squeezed to bits (js/hold.js)
  mush(K, i) {
    const o = K.lumps[i], at = o.pos.clone();
    o.alive = o.held = false; K.mesh.setMatrixAt(i, this._zero); K.mesh.instanceMatrix.needsUpdate = true;
    if (!K.pops) this._lumps(mess([0, 0, 3, 2]), at, this._d.set(0, -1, 0), false, this.white);
  }

  placeLump(K, i, size) {
    const o = K.lumps[i];
    K.mesh.setMatrixAt(i, this._m.compose(o.pos, o.rot, this._s.setScalar(o.size * size))); K.mesh.instanceMatrix.needsUpdate = true;
  }

  _moveLumps(dt) {
    const now = this.blood.now;
    for (const K of this.kinds) {
      let any = false, moved = false;
      K.lumps.forEach((o, i) => {
        if (!o.alive) return;
        if (o.held) { any = true; o.fly = now; return; }
        const age = now - o.born, r = K.r * o.size;
        if (age > G.stay) { o.alive = false; K.mesh.setMatrixAt(i, this._zero); moved = true; return; }
        any = true;
        const fade = Math.min(1, (G.stay - age) / 2);
        if (o.still && fade === 1) return;
        if (!o.still) {
          o.vel.y -= 9.8 * dt;
          // It trails blood through the air.
          if ((o.trail += dt) > 0.05 && now - o.fly < 1.2) { o.trail = 0; this.blood.drop(this._p.copy(o.pos), this._q.copy(o.vel).multiplyScalar(0.5), 0.004 + R() * 0.007, R() < 0.3 ? 0.07 : 0, R() < 0.12 ? 2 : 0); }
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
