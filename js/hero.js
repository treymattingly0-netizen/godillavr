import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.2002.447c';
import { fistSound } from './sfx.js?v=261222.2002.447c';
import { Puffs, Wind, Shock, FIRE, DUST, SPARK, AIR } from './fistfx.js?v=261222.2002.447c';
import { Ruin } from './ruin.js?v=261222.2002.447c';

// One Hit Kill, the third fighter. There is only one move: a punch. Make a fist (grip + trigger)
// and keep it closed; the longer, the stronger. Each hand charges on its own.
//   2.5 s on fire: hurts and throws whoever it hits
//   5 s   glowing red: splits the ground open in a cone, and everyone in it is hit harder
//   7.5 s air whirls around it: whatever it hits is gone, and so is the ground
//
// A punch is one message (see SHOTS in net.js; `r` is the stage). Every device works out the same
// result, and applies it only to the gorillas it moves itself.

export const PUNCH = 7; // message kind (0-6 are the other fighters')
const FIST_BIT = 15;    // pose flags: bits 15-16 the left fist's stage, 17-18 the right one's
const H = CONFIG.hero, R = Math.random, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const stageOf = (t) => (t >= H.stages[2] ? 3 : t >= H.stages[1] ? 2 : t >= H.stages[0] ? 1 : 0);

export class OneHit {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen
  // api: { hurt(who, hit), send(kind, origin, dir, stage), pulse(hand, strength, ms) }
  constructor(scene, world, player, avatar, remotes, powers, api, clearMarks) {
    Object.assign(this, { scene, world, player, avatar, remotes, powers, api });
    this.time = [0, 0];     // seconds each fist has been closed
    this.stage = [0, 0];
    this.cooldown = 0;
    this.puffs = new Puffs(scene);
    this.ruin = new Ruin(scene, world, clearMarks);
    this.shocks = [];
    this.recent = [];       // { at, dir, t }: for wayAt
    this.fists = new Map(); // gorilla -> [{ wind, heat, red, last, emit }, same for the right]
    this._swing = [0, 1].map(() => ({ last: V(), v: V(), path: V(), peak: 0, ready: false, known: false, still: 0 }));
    this._held = [false, false]; this._pulseT = 0;
    this._p = V(); this._d = V(); this._q = V();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'onehit'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() { return [new Wind(this.scene).mesh, new Shock(this.scene, V(), null, 1, 1e6).mesh, this.ruin.carver.sample()]; }

  // input: where the hands are in the play space (so running doesn't count as punching)
  update(dt, input, { desktop = false } = {}) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this._charge(dt, input, desktop);
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) this._drawFists(who, dt);
    for (const [who, f] of this.fists) if (!who.me && !this.remotes.has(who)) { for (const x of f) x.wind.dispose(); this.fists.delete(who); }
    this.shocks = this.shocks.filter((s) => s.update());
    this.ruin.update(dt);
    this.puffs.update(this.warm > 0);
    if (this.warm > 0) this.warm--;
  }

  _charge(dt, input, desktop) {
    const p = this.player, can = this.on && !p.helpless;
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.1;
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i], fist = can && h.tracked && h.curl[1] > 0.6 && (desktop || h.curl[0] > 0.6);
      if (desktop && can && this._held[i] && !fist && this.stage[i] && this.cooldown === 0) { // on a computer, letting go of the key punches
        this._punch(i, this._d.set(0, 0, -1).applyQuaternion(p.headQuat));
      }
      this._held[i] = fist;
      if (!fist) this.time[i] = 0; else this.time[i] += dt;
      const was = this.stage[i], now = this.stage[i] = stageOf(this.time[i]);
      if (now > was) { fistSound('ready' + now, h.view); this.api.pulse(i, 1, 120 + 100 * now); if (now === 3) this._shock(h.view, null, 0.7, 0.35); }
      if (fist && this._pulseT === 0.1) this.api.pulse(i, [0.06, 0.18, 0.35, 0.6][now], 60);
      if (!desktop && this._swung(i, dt, input)) this._punch(i, this._d);
      p.orbFlags |= this.stage[i] << (FIST_BIT + 2 * i);
    }
  }

  // Did this fist just punch? Leaves the direction in this._d.
  _swung(i, dt, input) {
    const s = this._swing[i], local = input.hands[i], h = this.player.hands[i];
    if (!local) { s.known = false; return false; }
    if (s.known) s.v.subVectors(local, s.last).divideScalar(Math.max(dt, 1e-3));
    s.last.copy(local);
    if (!s.known) { s.known = true; return false; }
    const speed = s.v.length(), begun = s.ready && s.path.length() > H.punch.swing * 0.6 && s.peak > H.punch.fast;
    s.still = speed < H.punch.slow ? s.still + dt : 0; // (one slow frame can be a late tracking update)
    if (s.still > 0 && s.still < 0.03 && !h.touching) return false;
    if (s.still || (h.touching && !begun)) { s.ready = !h.touching && speed < H.punch.slow; s.path.set(0, 0, 0); s.peak = 0; if (!begun || !h.touching) return false; }
    else { s.path.addScaledVector(s.v, dt); s.peak = Math.max(s.peak, speed); }
    if (!this.stage[i] || !s.ready || this.cooldown > 0) return false;
    // (a fist that meets the ground counts a little early)
    if (s.peak < H.punch.fast || s.path.length() < H.punch.swing * (h.touching ? 0.6 : 1)) return false;
    const way = this._d.copy(s.path).normalize();
    // Away from you: pulling your arm back isn't a punch.
    const out = this._q.copy(local).sub(input.head); out.y += 0.25;
    if (way.dot(out.normalize()) < 0.25) return false;
    s.ready = false;
    way.addScaledVector(this._q.set(0, 0, -1).applyQuaternion(input.headQuat), 0.45).normalize().applyQuaternion(this.player.rig.quaternion);
    return true;
  }

  _punch(i, dir) {
    const stage = this.stage[i], origin = this.player.hands[i].view.clone(), way = dir.clone().normalize();
    this.time[i] = 0; this.stage[i] = 0;
    this.cooldown = H.punch.between; // one-two, not both in the same instant (the host would drop one)
    this.api.pulse(i, 1, [0, 200, 400, 900][stage]);
    if (stage === 3) this.api.pulse(1 - i, 1, 600);
    this._land(stage, origin, way, 'me');
    this.api.send(PUNCH, origin.toArray(), way.toArray(), stage);
  }

  // Someone else punched (the network layer has checked the numbers).
  receive(o, v, peerId, stage) {
    if (![1, 2, 3].includes(stage)) return;
    this._land(stage, V().fromArray(o), V().fromArray(v).normalize(), this.remotes.byPeer(peerId));
  }

  // The way something that just hit a gorilla here was going, or null (see Gore).
  wayAt(at) { const n = performance.now(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 12)?.dir ?? null; }

  _shock(at, dir, reach, seconds, color) { if (this.shocks.length < 14) this.shocks.push(new Shock(this.scene, at.clone(), dir, reach, seconds, color)); }

  _land(stage, o, dir, owner) {
    const S = H[['', 'fire', 'red', 'wind'][stage]], P = this.puffs, now = performance.now();
    this.recent = this.recent.filter((r) => now - r.t < 900); this.recent.push({ at: o, dir, t: now });
    const flat = V().set(dir.x, 0, dir.z), level = flat.length();
    if (level > 0.05) flat.divideScalar(level); else flat.set(0, 0, -1);
    fistSound('punch' + stage, o);
    let middle = null; // of the blast

    if (stage === 1) {
      P.blast(FIRE, 80, o, dir, { speed: 10, spread: 0.32, size: 0.34, life: 0.5, drag: 4 });
      P.blast(SPARK, 30, o, dir, { speed: 11, spread: 0.45, size: 0.018, life: 0.7, drag: 1.5 });
      P.blast(DUST, 6, o, dir, { speed: 4, spread: 0.4, size: 0.6, life: 0.9, drag: 3 });
      this._shock(o, dir, 2.2, 0.3, 0xffd9a0);
    } else if (stage === 2) {
      this._shock(o, dir, S.reach, 0.45); this._shock(o, null, 1.6, 0.35, 0xffb0a0);
      P.blast(AIR, 46, o, dir, { speed: 26, spread: 0.3, size: 0.7, life: 0.45, drag: 2.5, from: 0.3 });
      P.blast(SPARK, 20, o, dir, { speed: 14, spread: 0.4, size: 0.018, life: 0.6, drag: 1.5 });
      if (o.y < 2.6) this._split(o, dir, flat, level);
    } else {
      middle = this._destroy(S, o, dir, flat, level);
      this._shock(middle, null, S.reach * 1.5, 0.75); this._shock(o, dir, 15, 0.6); this._shock(o, null, 3, 0.3, 0xffb0a0);
      P.blast(AIR, 90, o, dir, { speed: 40, spread: 0.32, size: 1.1, life: 0.6, drag: 2.5, from: 0.4 });
      P.blast(FIRE, 26, o, dir, { speed: 8, spread: 0.6, size: 0.5, life: 0.35, drag: 5 });
      P.blast(SPARK, 40, middle, UP, { speed: 15, spread: 0.7, size: 0.02, life: 1.1, drag: 0.8 });
    }

    for (const who of this.remotes.targets(owner)) {
      const s = who.state, at = s.torsoPos, straight = Math.min(this._off(o, dir, S.fist, at) - 0.2, this._off(o, dir, S.fist, s.headPos) - 0.1);
      const to = this._p.subVectors(at, o), d = to.length(), ahead = to.dot(dir) / Math.max(d, 0.01);
      const punched = straight < S.wide, near = stage === 2 ? d < S.reach && ahead > S.cone : stage === 3 && (at.distanceTo(middle) < S.reach || (d < 14 && ahead > 0.88));
      if (!punched && !near) continue;
      if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 1, 200 * stage);
      const spent = (s.gore?.wounds ?? 0) >= 3; // badly wounded already: this finishes them
      this.api.hurt(who, { heavy: stage > 1, wounds: S.wounds, torn: spent || (stage === 3 && punched), dir });
      if (s.torn) continue;
      // Thrown the way of the punch, and away from the middle of the blast. Closer is harder.
      const push = flat.clone().multiplyScalar(stage === 3 ? 0.6 : 1.4).add(this._q.subVectors(at, middle ?? o).setY(0).normalize()), k = punched ? 1 : 1 - 0.45 * Math.min(1, d / 12);
      push.setY(0).normalize().multiplyScalar(S.push * k).setY(S.up * k);
      s.knock(push);
    }
  }

  // How far a point is from the straight line of a punch
  _off(o, dir, reach, p) { const d = this._q.subVectors(p, o); return d.addScaledVector(dir, -Math.max(0, Math.min(reach, d.dot(dir)))).length(); }

  // Stage 2: the ground opens in a wedge that gets wider and deeper.
  _split(o, dir, flat, level) {
    const holes = level < 0.35 ? [{ x: o.x, z: o.z, r: 1.7, depth: 0.55 }] : [], P = this.puffs, at = this._p, side = V().set(-flat.z, 0, flat.x);
    if (!holes.length) for (const [s, r, depth] of [[1, 0.35, 0.16], [1.6, 0.52, 0.25], [2.5, 0.85, 0.37], [3.8, 1.3, 0.5], [5.7, 1.9, 0.62], [8.1, 2.5, 0.7]]) {
      at.copy(o).addScaledVector(flat, s).setY(0.35);
      if (this.world.signedDistance(at) < 0.2 && this.world.nearest !== this.world.ground) break; // a block stops it
      holes.push({ x: at.x, z: at.z, r, depth });
    }
    for (const h of this.ruin.dig(holes)) {
      const n = Math.round(3 + h.r * 4);
      for (let i = 0; i < n; i++) {
        const k = i % 2 ? 1 : -1, along = (R() - 0.5) * h.r * 1.2, x = h.x + side.x * k * h.r + flat.x * along, z = h.z + side.z * k * h.r + flat.z * along;
        this.ruin.rock(at.set(h.x + (R() - 0.5) * h.r, 0.15, h.z + (R() - 0.5) * h.r), this._q.copy(flat).multiplyScalar(2 + R() * 4).addScaledVector(side, k * (1 + R() * 3.5)).setY(2.5 + R() * 4), 0.08 + R() * 0.2 * Math.min(1.4, h.r));
        if (i < n * 0.55) this.ruin.slab(x, z, h.x, h.z, 0.3 + R() * 0.5 * Math.min(1.3, h.r), 0.4 + R() * 0.6);
        P.add(DUST, x, 0.15, z, side.x * k * 2.5 + flat.x * 2, 0.8 + R() * 1.6, side.z * k * 2.5 + flat.z * 2, 0.5 + h.r * 0.6 * R(), 1 + R() * 0.9, 2.2);
      }
    }
  }

  // Stage 3: a crater, and every block near it. Returns the middle.
  _destroy(S, o, dir, flat, level) {
    const P = this.puffs, at = this._p, n = this._n ??= V(), hitAt = o.clone().addScaledVector(dir, S.fist);
    // What was punched: the first thing in the way
    for (let d = 0; d <= S.fist + 0.6; d += 0.1) {
      at.copy(o).addScaledVector(dir, d);
      if (this.world.signedDistance(at) < 0.12) { hitAt.copy(at); if (this.world.nearest.breakable) this.ruin.shatter(this.world.nearest, dir); break; }
    }
    const middle = level < 0.35 ? o.clone() : o.clone().addScaledVector(flat, S.ahead);
    if (o.y > 3.5) return hitAt; // too high up to reach the ground
    middle.y = 0;
    for (const b of [...this.world.boxes]) if (b.breakable && b.distanceToPoint(middle) < S.crater * 0.85) this.ruin.shatter(b, n.set((b.min.x + b.max.x) / 2 - middle.x, 0, (b.min.z + b.max.z) / 2 - middle.z).normalize());
    // One big hole with smaller ones biting into its edge, so it isn't a perfect bowl
    const holes = [{ x: middle.x, z: middle.z, r: S.crater, depth: S.depth }], turn = Math.abs(o.x * 7.3 + o.z * 3.1); // (the same for everyone)
    for (let i = 0; i < 6; i++) { const a = turn + i * 1.047 + Math.sin(turn + i * 5) * 0.3, r = 1 + 0.5 * Math.abs(Math.sin(turn * 2 + i * 3)); holes.push({ x: middle.x + Math.cos(a) * S.crater * 0.93, z: middle.z + Math.sin(a) * S.crater * 0.93, r, depth: 0.3 + r * 0.2 }); }
    const [main] = this.ruin.dig(holes), r = main?.r ?? 1.5;
    for (let i = 0; i < 78; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * r, c = Math.cos(a), s = Math.sin(a), out = 1.5 + R() * 7;
      this.ruin.rock(at.set(middle.x + c * d, 0.2, middle.z + s * d), n.set(c * out + flat.x * 2, 4 + R() * 8, s * out + flat.z * 2), 0.1 + R() ** 2 * 0.65);
    }
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * 6.283 + R() * 0.15, d = r * (0.98 + R() * 0.3);
      this.ruin.slab(middle.x + Math.cos(a) * d, middle.z + Math.sin(a) * d, middle.x, middle.z, 0.5 + R() * 0.95, 0.45 + R() * 0.65);
    }
    for (let i = 0; i < 46; i++) { // a ring of dust rolling outwards, and a column in the middle
      const a = R() * 6.283, c = Math.cos(a), s = Math.sin(a), ring = i % 3, d = ring ? r * 0.8 : R() * r * 0.5, v = ring ? 7 + R() * 5 : 1;
      P.add(DUST, middle.x + c * d, 0.3, middle.z + s * d, c * v, ring ? 0.8 + R() : 3 + R() * 6, s * v, 1.2 + R() * 1.5, 1.7 + R() * 1.3, 2);
    }
    return middle.setY(0.3);
  }

  // Everyone's fists: fire, then plain glowing red, then red with wind.
  _drawFists(who, dt) {
    const s = who.state, flags = s.torn ? 0 : s.orbFlags || 0, stages = [(flags >> FIST_BIT) & 3, (flags >> (FIST_BIT + 2)) & 3];
    let f = this.fists.get(who);
    if (!f) { if (!stages[0] && !stages[1] && !(who.me && (this.time[0] || this.time[1]))) return; this.fists.set(who, f = [0, 1].map(() => ({ wind: new Wind(this.scene), heat: 0, red: 0, air: 0, last: V(), v: V(), known: false, emit: 0 }))); }
    for (let i = 0; i < 2; i++) {
      const x = f[i], stage = stages[i], h = s.hands[i], at = this._p.set(0, 0, -0.03).applyQuaternion(who.avatar.handMeshes[i].quaternion).add(h.view || h.pos), ease = (a, on, up) => Math.max(0, Math.min(1, a + dt * (on ? up : -7)));
      if (x.known) x.v.lerp(this._q.subVectors(at, x.last).divideScalar(Math.max(dt, 1e-3)), 0.35); else x.v.set(0, 0, 0);
      x.last.copy(at); x.known = h.tracked;
      x.heat = ease(x.heat, stage === 1, 2.5); x.red = ease(x.red, stage > 1, 2); x.air = ease(x.air, stage === 3, 1.5);
      who.avatar.setFist(i, x.heat, x.red * (0.88 + 0.12 * Math.sin(performance.now() / 90)));
      const speed = x.v.length();
      x.wind.show(at, h.tracked ? x.air : 0, speed);
      // Your own fist gives off a few sparks while it's still warming up.
      const early = who.me && !stage ? this.time[i] / H.stages[0] : 0;
      x.emit = Math.min(8, x.emit + dt * (x.heat * (120 + 14 * Math.min(10, speed)) + early * 14 + x.air * Math.min(1, speed / 2) * 26));
      for (; x.emit >= 1; x.emit--) {
        const a = R() * 6.283, u = R() * 2 - 1, q = Math.sqrt(1 - u * u) * 0.045, px = at.x + Math.cos(a) * q, py = at.y + u * 0.04, pz = at.z + Math.sin(a) * q;
        if (stage === 1 && R() < 0.93) this.puffs.add(FIRE, px, py, pz, x.v.x * 0.15 + (R() - 0.5) * 0.25, 0.35 + R() * 0.7 + x.v.y * 0.15, x.v.z * 0.15 + (R() - 0.5) * 0.25, 0.075 + R() * 0.08, 0.18 + R() * 0.26, 1);
        else if (stage < 2) this.puffs.add(SPARK, px, py, pz, (R() - 0.5) * 1.4, 0.8 + R() * 1.5, (R() - 0.5) * 1.4, 0.006, 0.3 + R() * 0.4, 1);
        else this.puffs.add(AIR, px + (R() - 0.5) * 0.3, py + (R() - 0.5) * 0.3, pz + (R() - 0.5) * 0.3, x.v.x * 0.5, x.v.y * 0.5, x.v.z * 0.5, 0.25, 0.3, 3);
      }
    }
  }
}
