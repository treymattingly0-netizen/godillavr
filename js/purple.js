import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.0557.242f';
import { orbSound, OrbHum } from './sfx.js?v=261222.0557.242f';
import { Orb, Burst, BLUE, RED, PURPLE } from './orbfx.js?v=261222.0557.242f';

// Limited-time powers (they switch themselves off at CONFIG.purple.until):
//   Blue (left hand)    flies out, stops, and drags everyone nearby into it
//   Red (right hand)    explodes on the first thing it meets and blasts everyone away
//   Hollow Purple       both merged: goes through everything and throws whoever it touches
//
// Hold a trigger to charge an orb on that hand, then punch it forward to fire. With both charged,
// bring your hands together to merge them, and push. None of them affect the player who fires.
//
// Everyone sees the orbs on your hands (three bits in the pose flags, see ORB_*) and the shots
// (one message each, see Net.sendShot). Every player then works out the same flight, and checks
// only what it does to themselves.

export const ORB_LEFT = 16, ORB_RIGHT = 32, ORB_MERGED = 64;
const SPEC = [CONFIG.purple.blue, CONFIG.purple.red, CONFIG.purple.purple];
const SIZES = [0.17, 0.17, 0.32];
// Running swings your hands forward too. Only a hand that has been off the ground this long can fire.
const FREE_TIME = 0.5;

export class HollowPurple {
  // api: { send(kind, origin, dir), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, api) {
    this.scene = scene; this.world = world; this.player = player; this.remotes = remotes; this.api = api;
    this.until = Date.parse(CONFIG.purple.until);
    this.charge = [0, 0];
    this.merged = 0;       // 0 = not merged, up to 1 = ready to fire
    this.cooldown = [0, 0, 0];
    this.shots = [];       // { kind, orb, hum, origin, dir, start, dist, owner, hit, stopped }
    this.bursts = [];
    this.orbs = new Map(); // player (or 'me') -> { orbs, hums, level }
    this._free = [0, 0]; this._push = [0, 0, 0];
    this._last = [new THREE.Vector3(), new THREE.Vector3()];
    this._mid = new THREE.Vector3(); this._look = new THREE.Vector3();
    this._pos = new THREE.Vector3(); this._ghost = new THREE.Vector3(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
    this._pulseT = 0;
  }

  get active() { return Date.now() < this.until; }

  // Whole days left, for the computer screen (0 = over).
  get daysLeft() { return Math.max(0, Math.ceil((this.until - Date.now()) / 86400000)); }

  update(dt, { desktop = false } = {}) {
    this._chargeUp(dt, desktop);
    this._drawOrbs(dt);
    this._moveShots();
    for (let i = this.bursts.length - 1; i >= 0; i--) if (!this.bursts[i].update()) this.bursts.splice(i, 1);
  }

  _chargeUp(dt, desktop) {
    const p = this.player, C = CONFIG.purple, hands = p.hands, [L, R] = hands;
    for (let k = 0; k < 3; k++) this.cooldown[k] = Math.max(0, this.cooldown[k] - dt);
    this._look.set(0, 0, -1).applyQuaternion(p.headQuat);
    const full = [this.charge[0] === 1, this.charge[1] === 1];
    const wasMerged = this.merged, released = [false, false];
    for (let i = 0; i < 2; i++) {
      const h = hands[i], held = this.active && this.cooldown[i] === 0 && h.tracked && h.curl[0] > 0.8;
      released[i] = full[i] && h.tracked && h.curl[0] <= 0.8;
      this.charge[i] = held ? Math.min(1, this.charge[i] + dt / C.chargeTime) : 0;
      if (this.charge[i] === 1 && !full[i]) { orbSound('ready', i, this._handOrb(i)); this.api.pulse(i, 0.7, 60); }
      // How fast this hand moves away from the head, the way you're looking.
      this._free[i] = h.touching ? 0 : this._free[i] + dt;
      const rel = this._v.subVectors(h.pos, p.headPos);
      const speed = this._w.subVectors(rel, this._last[i]).dot(this._look) / Math.max(dt, 1e-3);
      this._last[i].copy(rel);
      this._push[i] = full[i] ? this._push[i] + (speed - this._push[i]) * 0.5 : 0;
    }

    const both = this.charge[0] === 1 && this.charge[1] === 1 && this.cooldown[PURPLE] === 0;
    const apart = L.pos.distanceTo(R.pos);
    this._mid.addVectors(L.pos, R.pos).multiplyScalar(0.5);
    if (both && apart < (this.merged > 0 ? 0.6 : C.mergeDistance)) this.merged = Math.min(1, this.merged + dt / C.mergeTime);
    else this.merged = 0;
    if (this.merged === 1 && wasMerged < 1) orbSound('ready', PURPLE, this._mid);

    // On a computer there's no punching: letting go of the key fires.
    if (desktop && this.active && (released[0] || released[1])) {
      if (wasMerged === 1) this._fire(PURPLE);
      else if (wasMerged === 0) for (let i = 0; i < 2; i++) if (released[i]) this._fire(i);
    } else if (!desktop) {
      const free = this._free.map((t) => t > FREE_TIME);
      if (wasMerged === 1 && this.merged === 1) {
        if (free[0] && free[1] && (this._push[0] + this._push[1]) / 2 > C.pushSpeed) this._fire(PURPLE);
      } else if (this.merged === 0 && wasMerged === 0) {
        for (let i = 0; i < 2; i++) if (this.charge[i] === 1 && full[i] && free[i] && this._push[i] > C.pushSpeed) this._fire(i);
      }
    }

    if ((this._pulseT -= dt) <= 0) {
      this._pulseT = 0.08;
      for (let i = 0; i < 2; i++) if (this.charge[i] > 0) this.api.pulse(i, this.merged > 0 ? 0.2 + 0.5 * this.merged : 0.12 * this.charge[i], 50);
    }
    p.orbFlags = this.merged > 0 ? ORB_MERGED : (this.charge[0] > 0.2 ? ORB_LEFT : 0) | (this.charge[1] > 0.2 ? ORB_RIGHT : 0);
  }

  // The orb on a hand floats just above it.
  _handOrb(i, hands = this.player.hands) { this._pos.copy(hands[i].pos); this._pos.y += 0.13; return this._pos; }

  _fire(kind) {
    const origin = (kind === PURPLE ? this._mid : this._handOrb(kind)).clone(), dir = this._look.clone();
    dir.y = Math.max(dir.y, -0.3); // looking down at the ground still sends it forward
    dir.normalize();
    this.cooldown[kind] = SPEC[kind].cooldown;
    for (let i = 0; i < 2; i++) if (kind === PURPLE || kind === i) {
      this.charge[i] = 0; this._push[i] = 0;
      if (kind === PURPLE) this.cooldown[i] = Math.max(this.cooldown[i], 2);
      this.api.pulse(i, 1, kind === PURPLE ? 300 : 150);
    }
    this.merged = 0;
    this._launch(kind, origin, dir, 'me');
    this.api.send(kind, origin.toArray(), dir.toArray());
  }

  // Someone else fired (the network layer has checked the numbers).
  receive(kind, origin, dir, peerId) {
    if (!this.active || this.shots.length >= 16) return;
    let owner = null;
    for (const r of this.remotes.players.values()) if (r.peerId === peerId) owner = r;
    this._launch(kind, new THREE.Vector3().fromArray(origin), new THREE.Vector3().fromArray(dir).normalize(), owner);
  }

  _launch(kind, origin, dir, owner) {
    this.shots.push({ kind, orb: new Orb(this.scene, kind, true), hum: new OrbHum(kind), origin, dir, start: performance.now(), dist: 0, owner, hit: false, stopped: 0 });
    orbSound('fire', kind, origin);
    if (kind !== BLUE) this._burst(kind, origin, kind === PURPLE ? 1.6 : 0.7, 0.35);
  }

  _burst(kind, pos, radius, seconds) { this.bursts.push(new Burst(this.scene, kind, pos, radius, seconds)); }

  // Where a shot is after `dist` metres. It skims along the ground instead of sinking into it.
  _shotAt(s, dist, out = this._pos) {
    out.copy(s.origin).addScaledVector(s.dir, dist);
    out.y = Math.max(out.y, SPEC[s.kind].radius * 0.8 + 0.1);
    return out;
  }

  _end(i) {
    const s = this.shots[i];
    s.orb.dispose(); s.hum.level(0);
    this.shots.splice(i, 1);
  }

  _moveShots() {
    const now = performance.now();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], S = SPEC[s.kind], t = (now - s.start) / 1000;
      if (!this.active) { this._end(i); continue; }
      const from = s.dist, to = Math.min(t, S.fly) * S.speed;
      let size = S.radius * 2 * (0.4 + 0.6 * Math.min(1, t * 5));
      if (s.kind === PURPLE) {
        if (t > S.fly) { this._end(i); continue; }
        s.dist = to;
        if (s.owner !== 'me' && !s.hit && this._passes(s, from, to, this.player.torsoPos)) {
          s.hit = true;
          this._throw(s.dir, S.push, S.up);
          orbSound('hit', PURPLE, this.player.torsoPos); this._burst(PURPLE, this.player.torsoPos, 1.6, 0.5);
        }
        size *= Math.min(1, (S.fly - t) * 4);
      } else {
        // Blue and red notice blocks and players. Small steps, so nothing is skipped when frames are slow.
        let met = s.stopped > 0;
        while (!met && s.dist < to) {
          s.dist = Math.min(to, s.dist + 0.15);
          met = this.world.signedDistance(this._shotAt(s, s.dist)) < S.radius * 0.7 || (s.kind === RED && this._touchesSomeone(s, S.radius));
        }
        if (s.kind === RED) {
          if (met || t > S.fly) { this._explode(s, S); this._end(i); continue; }
        } else {
          if (!s.stopped && (met || t >= S.fly)) s.stopped = now;
          if (s.stopped) {
            const left = S.hold - (now - s.stopped) / 1000;
            if (left <= 0) {
              const at = this._shotAt(s, s.dist);
              orbSound('hit', BLUE, at); this._burst(BLUE, at, 2.2, 0.4);
              this._end(i); continue;
            }
            size *= 1.35 * Math.min(1, left * 5);
          }
          if (s.owner !== 'me') this._pullIn(s, S);
        }
      }
      const at = this._shotAt(s, s.dist);
      s.orb.show(at, size);
      s.orb.showTrail((n) => this._shotAt(s, Math.max(0, s.dist - n * S.speed * 0.022), this._ghost), s.stopped ? 0 : size * 0.7);
      s.hum.level(1, at);
    }
  }

  // Did it touch `target` on the stretch it covered since last frame?
  _passes(s, from, to, target) {
    const along = this._v.subVectors(target, s.origin).dot(s.dir);
    return this._shotAt(s, Math.min(to, Math.max(from, along))).distanceTo(target) < SPEC[s.kind].radius + CONFIG.torsoRadius;
  }

  // Any player's body or head except the shooter's (this._pos is where the shot is).
  _touchesSomeone(s, radius) {
    const near = (p) => this._pos.distanceTo(p.torsoPos) < radius + 0.24 || this._pos.distanceTo(p.headPos) < radius + 0.15;
    if (s.owner !== 'me' && near(this.player)) return true;
    for (const r of this.remotes.players.values()) if (r !== s.owner && near(r.state)) return true;
    return false;
  }

  _explode(s, S) {
    const at = this._shotAt(s, s.dist);
    orbSound('hit', RED, at); this._burst(RED, at, S.reach * 0.6, 0.6);
    if (s.owner === 'me') return;
    const away = this._w.subVectors(this.player.torsoPos, at), d = away.length();
    if (d > S.reach) return;
    if (Math.hypot(away.x, away.z) < 0.3) away.copy(s.dir); // right on top of it: the way it was flying
    const k = 1 - 0.6 * (d / S.reach);
    this._throw(away, S.push * k, S.up * k);
  }

  // Blue: dragged towards it, slowing down close to the middle.
  _pullIn(s, S) {
    const to = this._v.subVectors(this._shotAt(s, s.dist), this.player.torsoPos), d = to.length();
    if (d > S.reach) return;
    const speed = S.pull * Math.min(1, d / 1.2) * (1 - 0.5 * (d / S.reach));
    this.player.drag(to.multiplyScalar(speed / Math.max(d, 0.01)));
    if (this._pulseT === 0.08) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.4, 60);
  }

  _throw(dir, push, up) {
    this._v.set(dir.x, 0, dir.z);
    if (this._v.lengthSq() > 1e-4) this._v.normalize();
    this.player.knock(this._v.multiplyScalar(push).setY(up));
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300);
  }

  _drawOrbs(dt) {
    this._drawFor('me', this.player.hands, this.charge[0], this.charge[1], this.merged);
    for (const r of this.remotes.players.values()) {
      const f = this.active ? r.state.orbFlags || 0 : 0;
      // We only hear on/off from others: ease it, so their orbs grow like ours.
      const o = this.orbs.get(r), lv = o ? o.level : [0, 0, 0];
      const want = [f & ORB_LEFT, f & ORB_RIGHT, f & ORB_MERGED];
      for (let k = 0; k < 3; k++) lv[k] = want[k] ? Math.min(1, lv[k] + dt * 1.6) : Math.max(0, lv[k] - dt * 6);
      this._drawFor(r, r.state.hands, ...lv);
      if (!o && this.orbs.has(r)) this.orbs.get(r).level = lv;
    }
    for (const [who, o] of this.orbs) {
      if (who === 'me' || this.remotes.has(who)) continue;
      for (let k = 0; k < 3; k++) { o.orbs[k].dispose(); o.hums[k].level(0); }
      this.orbs.delete(who);
    }
  }

  _drawFor(who, hands, left, right, merged) {
    let o = this.orbs.get(who);
    if (!o) {
      if (!left && !right && !merged) return;
      const kinds = [BLUE, RED, PURPLE];
      this.orbs.set(who, o = { orbs: kinds.map((k) => new Orb(this.scene, k)), hums: kinds.map((k) => new OrbHum(k)), level: [0, 0, 0] });
    }
    // As the purple orb grows, the blue and red ones shrink into it.
    const lv = [left * (1 - merged), right * (1 - merged), merged];
    for (let k = 0; k < 3; k++) {
      const at = k === PURPLE ? this._pos.addVectors(hands[0].pos, hands[1].pos).multiplyScalar(0.5) : this._handOrb(k, hands);
      o.orbs[k].show(at, SIZES[k] * lv[k]);
      o.hums[k].level(lv[k], at);
    }
  }
}
