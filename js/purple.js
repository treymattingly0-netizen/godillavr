import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0233.b5f9';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { orbSound, OrbHum } from './sfx.js?v=261226.0233.b5f9';
import { touched, holeAt, CHEST, SKULL } from './bite.js?v=261226.0233.b5f9';
import { Orb, Burst, BLUE, RED, PURPLE, VOID } from './orbfx.js?v=261226.0233.b5f9';

// The first fighter, Strongest Gorilla of Today. (The others are in js/king.js and js/hero.js.)
// The first fighter's powers (they can be given an end date, CONFIG.purple.until; there is none now):
//   Blue (left hand)    flies out, stops, and drags everyone nearby into it
//   Red (right hand)    explodes on the first thing it meets and wounds everyone near it
//   Collapse            Red fired into your own Blue while that hangs still: hurts everyone around it
//   Hollow Purple       both merged: goes through everything and tears apart whoever it touches
//
// Hold a grip to charge an orb at the tip of that hand's index finger, then press that hand's trigger to fire. With both
// charged, bring your hands together to merge them. The purple orb then stays on your right index
// finger for as long as you hold the right grip; press the right trigger to fire it.
// None of them affect the player who fires. You can only use them after switching them on (the
// SETTINGS page of the computer); being hit by someone else's doesn't depend on that.
//
// Everyone sees the orbs on your hands (three bits in the pose flags, see ORB_*) and the shots
// (one message each, see Net.sendShot). Every player then works out the same flight, and checks
// only what it does to themselves (and the host what it does to the NPCs): `remotes.locals`.

export const ORB_LEFT = 16, ORB_RIGHT = 32, ORB_MERGED = 64, ORB_VOID = 128;
const SPEC = [CONFIG.purple.blue, CONFIG.purple.red, CONFIG.purple.purple];
const SIZES = [0.08, CONFIG.purple.red.radius * 2, 0.16, 0.12]; // on the finger, metres across: purple is twice blue, red stays this small in flight

export class HollowPurple {
  // api: { hurt(who, { heavy, torn, dir }), send(kind, origin, dir), pulse(hand, strength, ms) }
  constructor(scene, world, player, avatar, remotes, api) {
    this.avatar = avatar;
    this.scene = scene; this.world = world; this.player = player; this.remotes = remotes; this.api = api;
    this.until = CONFIG.purple.until ? Date.parse(CONFIG.purple.until) : Infinity;
    this.ruin = null;      // set by main.js: digs and drills (js/ruin.js)
    this.enabled = false;  // powers switched on by the player? (for every fighter)
    this.fighter = 'strongest'; // the player's fighter: this one, 'king' (king.js) or 'onehit' (hero.js)
    this.charge = [0, 0];
    this.domainHeld = false; // set by js/domain.js: the right grip is being used for that
    this.voidCharge = 0;   // set by js/domain.js: its orb is drawn here with the others
    this.merged = 0;       // 0 = not merged, up to 1 = ready to fire
    this.cooldown = [0, 0, 0];
    this.shots = [];       // { kind, orb, hum, origin, dir, start, dist, owner, hit, stopped }
    this.bursts = [];
    this.orbs = new Map(); // player (or 'me') -> { orbs, hums, level }
    this._trigger = [false, false]; // held down?
    this._mid = new THREE.Vector3(); this._look = new THREE.Vector3();
    this._pos = new THREE.Vector3(); this._ghost = new THREE.Vector3(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
    this._pulseT = 0;
  }

  get active() { return Date.now() < this.until; }

  get chosen() { return this.fighter === 'strongest'; }
  // Can this player use these powers now?
  get on() { return this.enabled && this.chosen && this.active; }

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
    const full = [this.charge[0] === 1, this.charge[1] === 1];
    const wasMerged = this.merged, released = [false, false], pressed = [false, false];
    for (let i = 0; i < 2; i++) {
      const h = hands[i], holding = this.merged === 1 && i === 0; // purple is on the right hand: the left is free
      const held = !holding && !p.helpless && !(i === 1 && this.domainHeld) && this.on && this.cooldown[i] === 0 && h.tracked && h.curl[1] > 0.7;
      released[i] = full[i] && h.tracked && h.curl[1] <= 0.7;
      this.charge[i] = held ? Math.min(1, this.charge[i] + dt / C.chargeTime) : 0;
      if (this.charge[i] === 1 && !full[i]) { orbSound('ready', i, this._tip(this.avatar, i, 1)); this.api.pulse(i, 0.7, 60); }
      // Down past 60%, up again below 40%: only a fresh press fires, never one that was held all along.
      const down = h.curl[0] > (this._trigger[i] ? 0.4 : 0.6);
      pressed[i] = down && !this._trigger[i];
      this._trigger[i] = down;
    }

    const both = this.charge[0] === 1 && this.charge[1] === 1 && this.cooldown[PURPLE] === 0;
    const apart = both ? Math.min(L.pos.distanceTo(R.pos), this._tip(this.avatar, 0, 1).distanceTo(this._tip(this.avatar, 1, 1, this._v))) : Infinity;
    if (this.merged === 1 ? this.charge[1] === 1 : apart < (this.merged > 0 ? 0.6 : C.mergeDistance)) this.merged = Math.min(1, this.merged + dt / C.mergeTime);
    else this.merged = 0;
    if (this.merged === 1 && wasMerged < 1) orbSound('ready', PURPLE, this._purpleAt(this.avatar, 1));

    // On a computer there's no trigger: letting go of the key fires.
    if (desktop && this.on && (released[0] || released[1])) {
      if (wasMerged === 1) this._fire(PURPLE);
      else if (wasMerged === 0) for (let i = 0; i < 2; i++) if (released[i]) this._fire(i);
    } else if (!desktop) {
      if (wasMerged === 1 && this.merged === 1) {
        if (pressed[1]) this._fire(PURPLE);
      } else if (this.merged === 0 && wasMerged === 0) {
        for (let i = 0; i < 2; i++) if (pressed[i] && full[i] && this.charge[i] === 1) this._fire(i);
      }
    }

    if ((this._pulseT -= dt) <= 0) {
      this._pulseT = 0.08;
      for (let i = 0; i < 2; i++) if (this.charge[i] > 0) this.api.pulse(i, this.merged > 0 ? 0.2 + 0.5 * this.merged : 0.12 * this.charge[i], 50);
    }
    p.orbFlags = this.merged > 0 ? ORB_MERGED | (this.merged < 1 ? ORB_LEFT | ORB_RIGHT : 0) : (this.charge[0] > 0.2 ? ORB_LEFT : 0) | (this.charge[1] > 0.2 ? ORB_RIGHT : 0);
    if (this.voidCharge > 0.04) p.orbFlags |= ORB_VOID;
  }

  // The middle of an orb that sits on the end of an index finger. level: how big it is (0-1).
  _tip(avatar, i, level, out = this._pos, kind = i) { return avatar.fingertip(i, SIZES[kind] * 0.5 * level, out); }

  // The purple orb forms between the fingers, then settles on the right one.
  _purpleAt(avatar, merged) {
    const t = merged * merged * (3 - 2 * merged);
    const right = this._tip(avatar, 1, merged, this._mid, PURPLE);
    if (t >= 1) return right;
    return right.lerp(this._tip(avatar, 0, 1).add(this._tip(avatar, 1, 1, this._v)).multiplyScalar(0.5), 1 - t);
  }

  _fire(kind) {
    const origin = (kind === PURPLE ? this._purpleAt(this.avatar, 1) : this._tip(this.avatar, kind, 1)).clone(), dir = this.player.pointing(kind === BLUE ? 0 : 1, new THREE.Vector3());
    this.cooldown[kind] = SPEC[kind].cooldown;
    for (let i = 0; i < 2; i++) if (kind === PURPLE || kind === i) {
      this.charge[i] = 0;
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
    const owner = this.remotes.byPeer(peerId);
    this._launch(kind, new THREE.Vector3().fromArray(origin), new THREE.Vector3().fromArray(dir).normalize(), owner);
  }

  _launch(kind, origin, dir, owner) {
    this.shots.push({ kind, orb: new Orb(this.scene, kind, true), hum: new OrbHum(kind), origin, dir, start: clock(), dist: 0, owner, hit: new Set(), stopped: 0 });
    orbSound('fire', kind, origin);
    if (kind !== BLUE) this._burst(kind, origin, kind === PURPLE ? 1.6 : 0.3, 0.35);
  }

  _burst(kind, pos, radius, seconds) { this.bursts.push(new Burst(this.scene, kind, pos, radius, seconds)); }

  // Where a shot is after `dist` metres. Purple skims along the ground instead of sinking into it, and so does Blue unless it's aimed down.
  _shotAt(s, dist, out = this._pos) {
    out.copy(s.origin).addScaledVector(s.dir, dist);
    if (s.kind === PURPLE || (s.kind === BLUE && s.dir.y > -0.35)) out.y = Math.max(out.y, SPEC[s.kind].radius * 0.8 + 0.1);
    return out;
  }

  _end(i) {
    const s = this.shots[i];
    s.orb.dispose(); s.hum.level(0);
    this.shots.splice(i, 1);
  }

  // All that's in flight is gone (js/rewind.js)
  undo() { while (this.shots.length) this._end(0); }

  _moveShots() {
    const now = clock();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], S = SPEC[s.kind], t = (now - s.start) / 1000;
      if (!this.active || s.over) { this._end(i); continue; }
      const from = s.dist, to = Math.min(t, S.fly) * S.speed;
      let size = S.radius * 2 * (s.kind === RED ? 1 : 0.4 + 0.6 * Math.min(1, t * 5));
      if (s.kind === PURPLE) {
        if (t > S.fly) { this._end(i); continue; }
        s.dist = to;
        this._bore(s, to);
        for (const who of this._targets(s)) {
          const p = who.state;
          if (s.hit.has(who) || !this._passes(s, from, to, p.torsoPos)) continue;
          s.hit.add(who);
          orbSound('hit', PURPLE, p.torsoPos); this._burst(PURPLE, p.torsoPos, 1.6, 0.5);
          this.api.hurt(who, { heavy: true, torn: true, bite: holeAt(who.avatar, CHEST, this._shotAt(s, Math.max(0, this._along(s, p.torsoPos)), this._w), s.dir, S.hole, 0.13), dir: s.dir, by: s });
          if (!p.torn) this._throw(who, s.dir, S.push, S.up); // (gore is switched off)
          else if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 600);
        }
        size *= Math.min(1, (S.fly - t) * 4);
      } else {
        // Blue and red notice blocks and players. Small steps, so nothing is skipped when frames are slow.
        let met = s.stopped > 0;
        while (!met && s.dist < to) {
          s.dist = Math.min(to, s.dist + (s.kind === RED ? 0.05 : 0.15));
          met = this.world.signedDistance(this._shotAt(s, s.dist)) < S.radius * 0.7 || (s.kind === RED && (this._touchesSomeone(s, S.touch) || this._meetsBlue(s)));
        }
        if (s.kind === RED) {
          if (met && !s.into) { this._shotAt(s, s.dist); this._meetsBlue(s, CONFIG.purple.collapse.held); } // (stopped by someone Blue is holding)
          if (s.into) { this._collapse(s); this._end(i); continue; }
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
          this._pullIn(s, S);
        }
      }
      const at = this._shotAt(s, s.dist);
      s.orb.show(at, size, s.stopped ? 1 : 0, s.dir);
      s.orb.showTrail((n) => this._shotAt(s, Math.max(0, s.dist - n * S.speed * 0.022), this._ghost), s.stopped ? 0 : size * 0.7);
      s.hum.level(1, at);
    }
  }

  // Purple leaves nothing where it has been: tunnels through blocks, a trench in the ground.
  // It looks every 20 cm of the way, so every device finds the same.
  _bore(s, to) {
    const at = this._mid, S = SPEC[PURPLE];
    for (s.bored ??= 0; s.bored + 0.2 <= to; ) {
      s.bored = Math.round((s.bored + 0.2) * 10) / 10;
      this._shotAt(s, s.bored, at);
      for (const b of [...this.world.boxes]) if (b.breakable && !s.hit.has(b) && this.world.distanceTo(at, b, null) < S.radius) {
        s.hit.add(b);
        const way = this._shotAt(s, s.bored + 0.4, new THREE.Vector3()).sub(at).normalize();
        if (this.ruin.carver.drill(b, at, way, S.radius)) this._burst(PURPLE, at, 1.5, 0.4);
      }
      if (s.bored % 1 > 0.05 || s.bored < 2) continue;
      if (at.y > 0.8 || this.ruin._room(at.x, at.z, 0.75) < 0.75) { s.trench = null; continue; }
      if (s.trench) this.ruin.extend(s.trench, Math.hypot(at.x - s.trench.x, at.z - s.trench.z));
      else { const l = Math.hypot(s.dir.x, s.dir.z); if (l > 0.3) s.trench = this.ruin.trench(at.x, at.z, s.dir.x / l, s.dir.z / l, 0.75, 0.36); }
      if (s.trench) for (let i = 0; i < 2; i++) this.ruin.rock(this._w.set(at.x, 0.2, at.z), new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5), 0.05 + Math.random() * 0.14);
    }
  }

  _targets(s) { return this.remotes.targets(s.owner); }

  // The way a purple shot near this place is flying, or null.
  purpleWay(at) {
    for (const s of this.shots) if (s.kind === PURPLE && this._shotAt(s, s.dist).distanceTo(at) < 5) return s.dir;
    return null;
  }

  // How far a shot has flown when it's closest to `target`
  _along(s, target) {
    const v = this._v.subVectors(target, s.origin), d = v.dot(s.dir), flat = s.dir.x ** 2 + s.dir.z ** 2;
    // Skimming along the ground by then? Then only the way over the ground counts.
    return this._shotAt(s, d).y > s.origin.y + s.dir.y * d + 0.001 && flat > 1e-4 ? (v.x * s.dir.x + v.z * s.dir.z) / flat : d;
  }

  // Did it touch `target` on the stretch it covered since last frame?
  _passes(s, from, to, target) {
    return this._shotAt(s, Math.min(to, Math.max(from, this._along(s, target)))).distanceTo(target) < SPEC[s.kind].radius + CONFIG.torsoRadius;
  }

  // Red touched someone (not the shooter)? Then s.met says who and where: chest, head or which bit of an arm. (this._pos is where the shot is.)
  _touchesSomeone(s, radius) {
    const near = (w) => { const on = touched(w.avatar, this._pos, radius); if (on) s.met = { who: w, on }; return !!on; };
    for (const w of this._targets(s)) if (near(w)) return true;
    for (const r of this.remotes.others()) if (r !== s.owner && !(r.state.orbFlags & 8192) && near(r)) return true;
    return false;
  }

  // Red passes close to the Blue of the same gorilla, which hangs still? (this._pos is where Red is.)
  _meetsBlue(s, near = CONFIG.purple.collapse.near) {
    s.into = this.shots.find((b) => b.kind === BLUE && b.owner === s.owner && b.stopped && !b.over && this._shotAt(b, b.dist, this._w).distanceTo(this._pos) < near) ?? null;
    return !!s.into;
  }

  // Both fall into each other: as bad as a Red, for everyone who's near. No knockback, like Red.
  _collapse(s) {
    const C = CONFIG.purple.collapse, at = this._shotAt(s.into, s.into.dist, new THREE.Vector3());
    s.into.over = true;
    orbSound('hit', PURPLE, at); this._burst(BLUE, at, C.reach, 0.3); this._burst(PURPLE, at, C.reach * 0.75, 0.6); this._burst(RED, at, C.reach * 0.4, 0.45);
    for (const who of this._targets(s)) {
      const away = new THREE.Vector3().subVectors(who.state.torsoPos, at); if (away.length() > C.reach) continue;
      if (away.lengthSq() < 0.01) away.copy(s.dir);
      this.api.hurt(who, { heavy: true, limb: 0, dir: away, by: s }); who.state.knock(who.state.velocity.clone());
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 400);
    }
    if (s.owner === 'me') { for (let i = 0; i < 2; i++) { this.cooldown[i] = Math.max(this.cooldown[i], C.cooldown); this.api.pulse(i, 1, 300); } }
  }

  _explode(s, S) {
    const at = this._shotAt(s, s.dist);
    orbSound('hit', RED, at); this._burst(RED, at, S.reach * 0.35, 0.5);
    for (const who of this._targets(s)) {
      const away = this._w.subVectors(who.state.torsoPos, at), d = away.length(), on = s.met?.who === who ? s.met.on : null;
      if (d > S.reach && !on) continue;
      if (Math.hypot(away.x, away.z) < 0.3) away.copy(s.dir); // right on top of it: the way it was flying
      // It takes away exactly what it touches: a round hole there, or the arm from there on. Nobody survives one through
      // the head, or one through the chest when they were already badly hurt.
      if (on?.part !== undefined) this.api.hurt(who, { heavy: true, torn: on.part === SKULL || who.state.gore?.wounds === 3, bite: holeAt(who.avatar, on.part, at, s.dir, S.hole), dir: away, by: s });
      else this.api.hurt(who, { arm: on, limb: 0, dir: away, by: s });
      // No knockback: they only go limp for a moment, so their hands let go.
      who.state.knock(who.state.velocity.clone());
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300);
    }
  }

  // Blue: dragged towards it, slowing down close to the middle.
  _pullIn(s, S) {
    for (const who of this._targets(s)) {
      const to = this._v.subVectors(this._shotAt(s, s.dist), who.state.torsoPos), d = to.length();
      if (d > S.reach) continue;
      const speed = S.pull * Math.min(1, d / 1.2) * (1 - 0.5 * (d / S.reach));
      who.state.drag(to.multiplyScalar(speed / Math.max(d, 0.01)));
      if (who.me && this._pulseT === 0.08) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.4, 60);
    }
  }

  _throw(who, dir, push, up) {
    this._v.set(dir.x, 0, dir.z);
    if (this._v.lengthSq() > 1e-4) this._v.normalize();
    who.state.knock(this._v.multiplyScalar(push).setY(up));
    if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300);
  }

  _drawOrbs(dt) {
    this._drawFor('me', this.avatar, this.charge[0], this.charge[1], this.merged, this.voidCharge);
    for (const r of this.remotes.players.values()) {
      const f = this.active ? r.state.orbFlags || 0 : 0;
      // We only hear on/off from others: ease it, so their orbs grow like ours.
      const o = this.orbs.get(r), lv = o ? o.level : [0, 0, 0, 0];
      const want = [f & ORB_LEFT, f & ORB_RIGHT, f & ORB_MERGED, f & ORB_VOID];
      for (let k = 0; k < 4; k++) lv[k] = want[k] ? Math.min(1, lv[k] + dt * (k === VOID ? 1 / CONFIG.purple.domain.hold : 1.6)) : Math.max(0, lv[k] - dt * 6);
      this._drawFor(r, r.avatar, ...lv);
      if (!o && this.orbs.has(r)) this.orbs.get(r).level = lv;
    }
    for (const [who, o] of this.orbs) {
      if (who === 'me' || this.remotes.has(who)) continue;
      for (let k = 0; k < 4; k++) { o.orbs[k].dispose(); o.hums[k].level(0); }
      this.orbs.delete(who);
    }
  }

  _drawFor(who, avatar, left, right, merged, hole) {
    let o = this.orbs.get(who);
    if (!o) {
      if (!left && !right && !merged && !hole) return;
      const kinds = [BLUE, RED, PURPLE, VOID];
      this.orbs.set(who, o = { orbs: kinds.map((k) => new Orb(this.scene, k)), hums: kinds.map((k) => new OrbHum(k)), level: [0, 0, 0, 0] });
    }
    // As the purple orb grows, the blue and red ones shrink into it.
    const lv = [left * (1 - merged), right * (1 - merged), merged, hole];
    for (let k = 0; k < 4; k++) {
      if (lv[k] <= 0) { o.orbs[k].show(this._pos, 0); o.hums[k].level(0); continue; }
      const middle = merged > 0 ? this._purpleAt(avatar, merged) : null;
      const at = k === PURPLE ? middle : this._tip(avatar, k === VOID ? 1 : k, lv[k], this._pos, k);
      if (middle && k < PURPLE) at.lerp(middle, merged);
      o.orbs[k].show(at, SIZES[k] * lv[k]);
      o.hums[k].level(lv[k], at);
    }
  }
}
