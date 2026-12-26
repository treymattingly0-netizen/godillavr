import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { goreSound, touchSound } from './sfx.js?v=261226.0233.b5f9';
import { Log } from './log.js?v=261226.0233.b5f9';

// Picking things up. Close your grip next to something loose (part of a body, meat, a bone, a rock, a piece cut off
// a block, the ninja's log) and it stays in that hand: swing it, throw it, pass it on, take it out of someone's hand,
// or pull a body apart with two. The trigger squeezes the blood out of it.
//
// Loose things lie a little differently on every device, so what's sent is only what kind of thing each hand holds (one
// number at the end of the pose, see packPlayer in remote.js). Everyone else's device takes the nearest thing of that kind
// it has, or makes one. While a hand holds something its fingers are busy, so its powers see an open hand (busy / free).

const H = CONFIG.hold, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), R = Math.random, UP = V(0, 1, 0);
const SKIN = 0.046; // from the middle of the hand to the skin of its palm

// What can be held, by number. (Only add at the end: others read these numbers.)
export const KINDS = ['', 'head', 'headWhole', 'chest', 'belly', 'trunk', 'chestWhole', 'upper', 'fore', 'upperWhole', 'foreWhole', 'heart', 'log', 'rock', 'block',
  ...Array.from({ length: 24 }, (_, i) => 'lump' + i), 'gut'];
const FAMILY = { headWhole: 'head', upperWhole: 'upper', foreWhole: 'fore', chestWhole: 'trunk' }; // the same thing, torn off
const LIMBS = /^(upper|fore)/, BODIES = /^(chest|belly|trunk)/; // held like a stick; too big: they hang from your hand

const _a = V(), _b = V(), _c = V(), _q = Q();
const toLine = (p, a, b) => { const d = _a.subVectors(b, a), t = Math.max(0, Math.min(1, _b.subVectors(p, a).dot(d) / (d.lengthSq() || 1))); return [_c.copy(a).addScaledVector(d, t).distanceTo(p), t]; };

// Where a hand holds things, seen from that hand. s: -1 left, 1 right. The palm faces sideways, the thumb is up.
const ball = (s, r, turn = Q()) => ({ pos: V(-s * (SKIN + r), 0, -0.02 - r * 0.15), quat: turn });
const STICK = V(0, 0.82, -0.57); // how a stick stands in a fist
function stick(s, r, axis, at) { // axis: along the thing, away from the held end; at: the held spot on it
  const quat = Q().setFromUnitVectors(axis, STICK);
  return { pos: V(-s * (SKIN + r * 0.55), 0, -0.02).sub(at.clone().applyQuaternion(quat)), quat };
}

// ---------- The different kinds of loose things ----------
// Each: kind, end (which end is held), flesh (does it bleed), r (how thick), at (its middle), tip (its far end), near(p), grip(side),
// pose(pos, quat), put(pos, quat), drop(velocity, spin), alive.
class PartThing {
  constructor(torn, body, piece) { Object.assign(this, { torn, body, piece, flesh: true, end: 0 }); }
  get key() { return this.piece; }
  get kind() { return this.piece.name; }
  get r() { return Math.max(this.piece.def.ra, this.piece.def.rb); }
  get alive() { return this.torn.bodies.includes(this.body); }
  get at() { return this.piece.a.clone().lerp(this.piece.b, 0.5); }
  get tip() { return this.end ? this.piece.a : this.piece.b; }
  get spot() { return this.end ? this.piece.b : this.piece.a; } // the held end
  get hangs() { return BODIES.test(this.kind); }
  near(p) { const { a, b, def } = this.piece, [d, t] = toLine(p, a, b); this.end = t > 0.5 ? 1 : 0; return d - def.ra + (def.rb - def.ra) * -t; }
  take() { this.torn.grab(this.piece, this.body); }
  grip(s) {
    const p = this.piece, d = p.def;
    if (LIMBS.test(this.kind)) { const long = d.b.clone().sub(d.a); return stick(s, 0.05, long.clone().normalize().multiplyScalar(this.end ? -1 : 1), d.a.clone().addScaledVector(long, this.end ? 0.8 : 0.16)); }
    if (this.kind === 'head' && this.end) return stick(s, 0.02, UP.clone(), V(0, -0.24, 0.03)); // by the spine: a flail
    if (/^head/.test(this.kind)) return ball(s, 0.098, Q().setFromAxisAngle(UP, s * 2.6)); // looking at you, a little to the side
    return ball(s, d.ra);
  }
  pose(pos, quat) { pos.copy(this.piece.obj.position); quat.copy(this.piece.obj.quaternion); }
  put(pos, quat) { this.torn.carry(this.piece, pos, quat); }
  hang(pos) { this.torn.hang(this.piece, this.end, pos); }
  drop(v, w) { this.torn.let(this.piece, this.body, v, w); }
}

class LumpThing {
  constructor(gore, k, i) { Object.assign(this, { gore, k, i, K: gore.kinds[k], o: gore.kinds[k].lumps[i], flesh: k < 4 || k > 8 && !gore.kinds[k].dry, end: 0 }); this.born = this.o.made; }
  get key() { return this.o; }
  get kind() { return 'lump' + this.k; }
  get r() { return this.K.r * this.o.size; }
  get alive() { return this.o.alive && this.o.made === this.born; }
  get at() { return this.o.pos; }
  get tip() { return this.o.pos; }
  near(p) { return this.o.pos.distanceTo(p) - this.r - (this.K.long ?? 0) * 0.4; }
  take() { this.o.held = true; this.o.still = false; }
  grip(s) { const r = this.r; return this.K.long ? stick(s, r, UP.clone(), V(0, -this.K.long * 0.3 * this.o.size, 0)) : ball(s, r * 0.8, Q().setFromAxisAngle(V(0, 0, 1), s * Math.PI / 2)); }
  pose(pos, quat) { pos.copy(this.o.pos); quat.copy(this.o.rot); }
  put(pos, quat) { this.o.pos.copy(pos); this.o.rot.copy(quat); this.gore.placeLump(this.K, this.i, 1); }
  drop(v, w) { const o = this.o; o.held = false; o.vel.copy(v); o.still = false; o.marks = 0; o.trail = 0; o.fly = this.gore.blood.now; o.born = Math.max(o.born, this.gore.blood.now - CONFIG.gore.stay + H.stay); const l = w.length(); if (l > 0.01) o.axis.copy(w).divideScalar(l); o.spin = Math.min(20, l); }
}

class LogThing {
  constructor(logs, log) { Object.assign(this, { logs, log, kind: 'log', r: 0.13, end: 0 }); }
  get key() { return this.log; }
  get alive() { return this.logs().includes(this.log); }
  get at() { return this.log.mesh.position; }
  get tip() { return this.log.ends[this.end ? 0 : 1].p; }
  near(p) { const [a, b] = this.log.ends, [d, t] = toLine(p, a.p, b.p); this.end = t > 0.5 ? 1 : 0; return d - 0.13; }
  take() { this.log.held = true; }
  grip(s) { const e = this.end ? -1 : 1; return stick(s, 0.13, V(0, -e, 0), V(0, e * 0.24, 0)); }
  pose(pos, quat) { pos.copy(this.log.mesh.position); quat.copy(this.log.mesh.quaternion); }
  put(pos, quat) { this.log.carry(pos, quat); }
  drop(v, w) { this.log.toss(v, w); }
}

// Gut and sinew that still hangs on a body: pull it out, until it snaps.
class GutThing {
  constructor(torn, body, rope) { Object.assign(this, { torn, body, rope, kind: 'gut', flesh: true, end: 0, r: rope.r, i: 0, hangs: true }); }
  get key() { return this.rope; }
  get alive() { return this.torn.bodies.includes(this.body); }
  get at() { return this.rope.p[this.i]; }
  get spot() { return this.rope.p[this.i]; }
  get tip() { return this.rope.p[this.i]; }
  near(p) { let best = 9; this.rope.p.forEach((q, i) => { const d = q.distanceTo(p); if (d < best) { best = d; this.i = i; } }); return best; }
  take() { this.rope.pin = { i: this.i, at: this.at.clone() }; this.torn._wake(this.body); }
  pose(pos, quat) { pos.copy(this.at); quat.identity(); }
  hang(pos) { this.rope.pin?.at.copy(pos); }
  drop(v) { this.rope.pin = null; for (const q of this.rope.q) q.addScaledVector(v, -1 / 144); this.torn._wake(this.body); }
}

// Rocks and pieces of blocks have any shape, so they stay as they were when you grabbed them.
class RockThing {
  constructor(ruin, i) { Object.assign(this, { ruin, i, rock: ruin.rocks[i], kind: 'rock', end: 0 }); }
  get key() { return this.rock; }
  get r() { return this.rock.size * 0.42; }
  get alive() { return this.ruin.rocks[this.i] === this.rock; }
  get at() { return this.rock.at; }
  get tip() { return this.rock.at; }
  near(p) { return this.rock.at.distanceTo(p) - this.r; }
  take() { this.rock.held = true; }
  grip(s, quat) { return ball(s, this.r, quat); }
  pose(pos, quat) { pos.copy(this.rock.at); quat.copy(this.rock.quat); }
  put(pos, quat) { this.ruin.carryRock(this.i, pos, quat); }
  drop(v) { this.rock = this.ruin.tossRock(this.i, v); }
}
class BlockThing {
  constructor(carver, b) { Object.assign(this, { carver, b, kind: 'block', end: 0 }); }
  get key() { return this.b; }
  get r() { return this.b.size; }
  get alive() { return this.carver.pieces.includes(this.b); }
  get at() { return this.b.pos; }
  get tip() { return this.b.pos; }
  near(p) { return this.b.pos.distanceTo(p) - this.b.size; }
  take() { this.b.held = true; }
  grip(s, quat) { return ball(s, this.b.size * 0.8, quat); }
  pose(pos, quat) { pos.copy(this.b.pos); quat.copy(this.b.q); }
  put(pos, quat) { this.carver.carry(this.b, pos, quat); }
  drop(v, w) { this.carver.toss(this.b, v, w); }
}

export class Hold {
  // things: { gore, ninja, ruin }. api: { pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, things, api) {
    Object.assign(this, { scene, world, player, remotes, api }, things);
    this.held = new Map();  // gorilla -> [left, right], each null or { thing, from, to, t, last: [..], v, w, juice, squeezed }
    this.codes = new Map(); // gorilla -> what their device said they hold
    this.thrown = [];       // { thing, by, t, hit }: may still hit someone
    this._closed = [false, false]; this._near = [null, null]; this._saved = [null, null]; this._scan = 0;
    this._pos = V(); this._quat = Q(); this._v = V();
  }

  has(i) { return !!this.held.get(this.remotes.locals[0])?.[i]; }
  // What this hand holds, as others get it: which kind, and which end
  _code(who, i) { const h = this.held.get(who)?.[i]; return h ? KINDS.indexOf(h.thing.kind) | h.thing.end << 6 : 0; }

  // ---------- What's lying around ----------
  *_loose(at, reach) {
    const { gore, ninja, ruin } = this, far = (reach + 0.7) ** 2, by = (p) => p.distanceToSquared(at) < far;
    if (CONFIG.gore.on) {
      for (const b of gore.torn.bodies) for (const p of b.pieces) if (by(p.a)) yield new PartThing(gore.torn, b, p);
      for (const b of gore.torn.bodies) for (const r of b.ropes) if (by(r.p[r.n >> 1])) yield new GutThing(gore.torn, b, r);
      for (let k = 0; k < gore.kinds.length; k++) for (let i = 0; i < gore.kinds[k].lumps.length; i++) if (gore.kinds[k].lumps[i].alive && by(gore.kinds[k].lumps[i].pos)) yield new LumpThing(gore, k, i);
    }
    for (const l of ninja.logs) if (l.t < 6.9 && by(l.mesh.position)) yield new LogThing(() => ninja.logs, l);
    for (let i = 0; i < ruin.rocks.length; i++) { const r = ruin.rocks[i]; if (r?.at && r.size < H.rock && by(r.at)) yield new RockThing(ruin, i); }
    for (const b of ruin.carver.pieces) if (b.size < H.block && by(b.pos)) yield new BlockThing(ruin.carver, b);
  }

  // Who holds it: { who, i, h }, or null
  _holder(key) { for (const [who, two] of this.held) for (let i = 0; i < 2; i++) if (two[i]?.thing.key === key) return { who, i, h: two[i] }; return null; }

  // The nearest thing to a spot. kind: only that (or the same thing torn off). free: not out of someone's hand
  _nearest(p, reach, kind = null, free = false) {
    let best = null, most = reach;
    for (const t of this._loose(p, reach)) {
      if (kind && t.kind !== kind && FAMILY[t.kind] !== kind && FAMILY[kind] !== t.kind) continue;
      const end = t.end, d = t.near(p) + (t.piece || t.kind === 'log' ? 0 : t.rope ? 0.05 : 0.02); // (a whole arm rather than the crumb on it)
      if (d < most && !(free && this._holder(t.key))) { most = d; best = t; } else t.end = end;
    }
    return best;
  }

  _palm(h, i, out) { return out.set((i ? -1 : 1) * SKIN * 1.3, 0, -0.03).applyQuaternion(h.quat ?? _q.identity()).add(h.view || h.pos); }

  // ---------- Taking and letting go ----------
  _take(who, i, thing) {
    const old = this._holder(thing.key);
    if (old) this.held.get(old.who)[old.i] = null; // out of the other hand, or someone else's
    const hand = who.state.hands[i], inv = _q.copy(hand.quat).invert().clone(), s = i ? 1 : -1, pos = V(), quat = Q();
    thing.take();
    thing.pose(pos, quat);
    const from = { pos: pos.sub(hand.view || hand.pos).applyQuaternion(inv), quat: inv.multiply(quat) };
    if (!this.held.has(who)) this.held.set(who, [null, null]);
    this.held.get(who)[i] = { thing, from, to: thing.hangs ? null : thing.grip(s, from.quat.clone()), t: 0, last: [], v: V(), w: V(), juice: thing.flesh ? 1 : 0, wet: 0, squeezed: false, hit: 0 };
    this.thrown = this.thrown.filter((x) => x.thing.key !== thing.key);
    if (thing.flesh) { goreSound('grab', thing.at); const seen = this.gore.seen.get(who); if (seen) seen.ink[i] = 7; } else touchSound(thing.kind === 'rock' ? 'metal' : 'wood', 0.35);
    if (who.me) this.api.pulse(i, 0.5, 35);
  }

  _let(who, i, throwing = true) {
    const two = this.held.get(who), h = two?.[i];
    if (!h) return;
    two[i] = null;
    if (!h.thing.alive) return;
    const v = throwing ? h.v.clone().multiplyScalar(H.throw).clampLength(0, H.fastest) : V();
    h.thing.drop(v, throwing ? h.w : V());
    if (v.length() > 2) this.thrown.push({ thing: h.thing, by: who, t: 0, was: h.thing.at.clone() });
    if (who.me) this.api.pulse(i, 0.25, 20);
  }

  // Something of this kind for someone else's hand, if there's none of it here
  _make(who, kind, at) {
    const { gore, ninja, ruin } = this;
    if (kind.startsWith('lump')) { const k = +kind.slice(4); return gore.kinds[k] ? new LumpThing(gore, k, gore.oneLump(k, at, who.avatar.fur.color)) : null; }
    if (kind === 'log') { const l = new Log(this.scene, this.world, at, () => {}); ninja.logs.push(l); return new LogThing(() => ninja.logs, l); }
    if (kind === 'rock') return new RockThing(ruin, ruin.rock(at, V(), 0.22));
    if (kind === 'block' || kind === 'gut' || !kind) return null;
    const { body, piece } = gore.torn.single(kind, who.avatar, at);
    return new PartThing(gore.torn, body, piece);
  }

  // Someone else's hand: do what their device says.
  _follow(who, codes) {
    const was = this.codes.get(who) ?? [0, 0];
    for (let i = 0; i < 2; i++) {
      const code = codes[i], kind = KINDS[code & 63] ?? '', hand = who.state.hands[i];
      if (code === was[i]) continue;
      const mine = this.held.get(who)?.[i];
      if (!code) { this._let(who, i); continue; }
      if (!hand.quat) { codes[i] = was[i]; continue; } // (not yet)
      if (mine && FAMILY[mine.thing.kind] === kind) { mine.thing.torn.pull(mine.thing.body, mine.thing.piece); this._regrip(mine, i); continue; } // it came off in their hand
      if (mine && mine.thing.kind === kind) continue;
      this._let(who, i);
      const at = this._palm(hand, i, this._pos).clone(), thing = this._nearest(at, 1.4, kind, true) ?? this._nearest(at, 0.4, kind) ?? this._make(who, kind, at);
      if (!thing) continue;
      if ('hangs' in thing || thing.kind === 'log') thing.end = code >> 6 & 1;
      this._take(who, i, thing);
    }
    this.codes.set(who, [...codes]);
  }

  _regrip(h, i) { if (h.to) h.to = h.thing.grip(i ? 1 : -1, h.from.quat.clone()); }

  // ---------- Every frame, after everyone's hands are where they'll be ----------
  update(dt) {
    const me = this.remotes.locals[0], p = this.player;
    this._scan++;
    // You
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i], able = h.tracked && !p.lost(i) && !p.torn, shut = h.curl[1] > (this._closed[i] ? 0.4 : 0.6), mine = this.held.get(me)?.[i];
      if (mine && (!able || !shut || !mine.thing.alive || p.halted)) this._let(me, i, able && !p.halted); // (halted: time runs backwards)
      const closes = shut && !this._closed[i];
      this._closed[i] = shut;
      if (!able || p.helpless || mine && shut) { this._near[i] = null; continue; }
      if (!closes && (this._scan + i * 2) % 4) continue; // (looking around costs a little, so not every frame)
      const thing = this._nearest(this._palm(h, i, this._pos), H.reach);
      if (closes && thing && !this.busyWith?.(i)) { this._take(me, i, thing); this._near[i] = null; continue; }
      // A little tick in the hand that can take something
      const key = !shut && thing ? thing.key : null;
      if (key && key !== this._near[i] && !this._near[i]) this.api.pulse(i, 0.18, 12);
      this._near[i] = key;
    }
    p.holds = this._code(me, 0) | this._code(me, 1) << 7;
    // Everyone else
    for (const who of this.remotes.players.values()) {
      const c = who.state.orbFlags & 8192 ? 0 : who.state.holds || 0;
      this._follow(who, [c & 127, c >> 7 & 127]);
    }
    for (const who of [...this.held.keys()]) if (who !== me && !this.remotes.has(who)) { this._let(who, 0, false); this._let(who, 1, false); this.held.delete(who); this.codes.delete(who); }
    for (const who of this.codes.keys()) if (!this.remotes.has(who)) this.codes.delete(who);
    for (const [who, two] of this.held) for (let i = 0; i < 2; i++) if (two[i]) this._carry(who, i, two[i], dt);
    this._flying(dt);
  }

  // It follows the hand.
  _carry(who, i, h, dt) {
    const hand = who.state.hands[i], thing = h.thing;
    if (!thing.alive) { this.held.get(who)[i] = null; return; }
    const at = hand.view || hand.pos, pos = this._pos, quat = this._quat;
    h.t = Math.min(1, h.t + dt / (thing.hangs ? 0.3 : 0.14));
    const k = h.t * h.t * (3 - 2 * h.t);
    if (thing.hangs) { // (gently: a jerk would tear the body)
      pos.set((i ? -1 : 1) * (SKIN + thing.r * 0.7), 0, -0.02);
      h.from.spot ??= thing.spot.clone().sub(at).applyQuaternion(_q.copy(hand.quat).invert());
      thing.hang(pos.lerpVectors(h.from.spot, this._v.copy(pos), k).applyQuaternion(hand.quat).add(at));
    } else {
      pos.lerpVectors(h.from.pos, h.to.pos, k).applyQuaternion(hand.quat).add(at);
      quat.slerpQuaternions(h.from.quat, h.to.quat, k).premultiply(hand.quat);
      thing.put(pos, quat);
    }
    // How fast it's going: over the last tenth of a second, so letting go a moment late still throws it
    if (dt > 0) {
      const now = { p: at.clone(), q: hand.quat.clone(), dt };
      h.last.push(now);
      let time = 0, n = h.last.length - 1;
      for (; n > 0 && time < 0.09; n--) time += h.last[n].dt;
      if (n > 0) h.last.splice(0, n);
      const first = h.last[0];
      if (h.last.length > 1 && time > 0) {
        h.v.subVectors(now.p, first.p).divideScalar(time);
        const turn = _q.copy(first.q).invert().premultiply(now.q); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
        const angle = 2 * Math.acos(Math.min(1, turn.w)), s = Math.sqrt(Math.max(1e-9, 1 - turn.w * turn.w));
        h.w.set(turn.x / s, turn.y / s, turn.z / s).multiplyScalar(Math.min(25, angle / time));
      }
    }
    if (thing.flesh) this._wring(who, i, h, hand, dt);
    if ((h.hit -= dt) <= 0) {
      const tip = thing.tip, speed = h.tip && dt > 0 ? tip.distanceTo(h.tip) / dt : 0;
      let hit = null; // (everywhere the far end went since the last frame, and the middle)
      if (speed > 3.2 && speed < 40) for (let k = 1; k <= 3 && !hit; k++) hit = this._touches(this._v.lerpVectors(h.tip, tip, k / 3), thing.r * 0.6, who) ?? this._touches(this._v.lerp(at, 0.5), thing.r * 0.6, who);
      if (hit) { h.hit = 0.3; this._slap(thing, this._v.clone(), h.v, hit); if (who.me) this.api.pulse(i, 0.8, 50); }
      (h.tip ??= V()).copy(tip);
    }
  }

  // Meat in a closed hand drips; the trigger wrings it out.
  _wring(who, i, h, hand, dt) {
    if (dt <= 0) return;
    if (h.juice <= 0) { if (h.thing.o && h.squeezed) this._burst(who, i, h); return; } // nothing left but mush
    const blood = this.gore.blood, tight = (hand.curl?.[0] ?? 0) > 0.6, at = h.thing.hangs ? this._pos : h.thing.at, heart = h.thing.kind === 'heart';
    if (tight && !h.squeezed) {
      goreSound('squeeze', at); if (who.me) this.api.pulse(i, 0.6, 90);
      const out = this._v.set((i ? -1 : 1) * 0.6, 0.9, -1).applyQuaternion(hand.quat).multiplyScalar(heart ? 2.6 : 1.1);
      blood.spray(at.clone(), out.clone(), { n: heart ? 34 : 14, speed: 0.5, up: 0.5, size: 0.014, mark: 0.2, threads: heart ? 9 : 4 });
      h.juice -= h.thing.K?.pops ? 9 : heart ? 0.12 : h.thing.o ? 0.3 : 0.12;
    }
    h.squeezed = tight;
    h.wet += dt * (tight ? 46 : 5) * h.juice;
    if (tight) h.juice -= dt * 0.12;
    for (; h.wet > 1; h.wet--) blood.drop(V().copy(at).add(this._v.set((R() - 0.5) * 0.05, -0.03, (R() - 0.5) * 0.05)), V((R() - 0.5) * 0.35, -0.1 - R() * 0.5, (R() - 0.5) * 0.35).addScaledVector(h.v, 0.5), 0.005 + R() ** 2 * 0.011, R() < 0.4 ? 0.06 + R() * 0.1 : 0, R() < 0.2 ? 2 : 0);
  }

  // Squeezed to bits: an eye pops at once, other meat after three or four good squeezes.
  _burst(who, i, h) {
    const o = h.thing.o, at = o.pos.clone();
    this.held.get(who)[i] = null;
    this.gore.mush(h.thing.K, h.thing.i);
    if (who.me) this.api.pulse(i, 1, 60);
    goreSound('pop', at);
    this.gore.blood.spray(at, V(0, 0.4, 0), { n: 30, speed: 1.7, up: 1.6, size: 0.013, mark: 0.2, threads: 7, mist: 3 });
  }

  // Which gorilla is here: { who, n: away from their middle }, or null
  _touches(at, r, except) {
    for (const all of [this.remotes.locals, this.remotes.others()]) for (const who of all) {
      const s = who.state;
      if (who === except || s.torn || s.orbFlags & 8192 || s.vanished) continue;
      const k = who.avatar.size ?? 1;
      for (const [mid, reach] of [[s.torsoPos, 0.17], [s.headPos, 0.12]]) if (mid.distanceTo(at) < reach * k + r) return { who, n: V().subVectors(at, mid).normalize() };
    }
    return null;
  }

  // Slapped in the face with an arm. It doesn't hurt, but it does leave a mess.
  _slap(thing, at, v, { who, n }) {
    if (thing.flesh) {
      goreSound(thing.r > 0.08 ? 'thud' : 'slap', at);
      this.gore.blood.spray(at.clone(), n.clone().multiplyScalar(1.2).addScaledVector(v, 0.15), { n: 22, speed: 1.6, up: 1.4, size: 0.014, mark: 0.22, threads: 4, mist: 1 });
    } else touchSound('wood', 1);
    if (who.me) for (const i of [0, 1]) this.api.pulse(i, 0.5, 60);
  }

  // Thrown things that hit someone bounce off.
  _flying(dt) {
    this.thrown = this.thrown.filter((x) => {
      x.t += dt;
      if (x.t > 1.6 || !x.thing.alive || this._holder(x.thing.key)) return false;
      const at = x.thing.at, v = V().subVectors(at, x.was).divideScalar(Math.max(dt, 1e-3));
      if (dt > 0) x.was.copy(at);
      const hit = dt > 0 && v.lengthSq() > 4 && this._touches(at, x.thing.r * 0.7, x.t < 0.25 ? x.by : null);
      if (!hit) return true;
      this._slap(x.thing, at.clone(), v, hit);
      x.thing.drop(v.addScaledVector(hit.n, -Math.min(0, v.dot(hit.n)) * 1.4).multiplyScalar(0.45), V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(12));
      return false;
    });
  }

  // A hand that holds something looks open to the powers (they come after this), and closed to everyone else.
  busy() { for (let i = 0; i < 2; i++) { const c = this.player.hands[i].curl; this._saved[i] = null; if (this.has(i)) { this._saved[i] = [...c]; c[0] = c[1] = 0; } } }
  free() { for (let i = 0; i < 2; i++) if (this._saved[i]) { const c = this.player.hands[i].curl; c[0] = this._saved[i][0]; c[1] = this._saved[i][1]; this._saved[i] = null; } }
}
