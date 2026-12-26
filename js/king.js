import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0252.a811';
import { CONFIG } from './config.js?v=261226.0252.a811';
import { slashSound } from './sfx.js?v=261226.0252.a811';
import { SlashWave, SlashStorm, CutMarks, CrownMark } from './slashfx.js?v=261226.0252.a811';

// The King of Capuchins, the second fighter:
//   Slash      hold a grip and swing that hand: a cut flies out in front of you, tilted like your
//              swing. Three wounds, and the next one takes them apart.
//   Cross Cut  whoever a slash hits gets a little crown over their head for 3 seconds. Slash them the other way before it's
//              gone, and that cut goes twice as deep.
//   Barrage    hold both grips with your hands together: a box in front of you fills with slashes
//              for a few seconds. Whoever stays in it is cut to atoms.
//   Malevolent Shrine (hold both grips, A and X) is in js/domain.js.
//
// Like the other fighter's shots (js/purple.js), each is one message, every device works out the
// same flight, and checks only what it does to the gorillas it moves itself.

export const SLASH = 4, BARRAGE = 5, SHRINE = 6; // message kinds (0-3 are in purple.js and domain.js)
export const ORB_CUTS = 16384;                   // pose flag: slashes flicker around the hands
const K = CONFIG.king;
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class King {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen
  // api: { hurt(who, hit), send(kind, origin, dir, tilt), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, api) {
    Object.assign(this, { scene, world, player, remotes, powers, api });
    this.waves = [];     // { view, origin, dir, along, start, dist, marked, owner, hit }
    this.barrages = [];  // { view, centre, dir, yaw, start, owner, inside: Map(who -> { t, next }) }
    this.charge = 0;     // of the barrage, 0-1
    this.cooldown = [0, 0, 0]; // left slash, right slash, barrage
    this.domainHeld = false; this.domainCharge = 0; // set by js/domain.js
    this.auras = new Map(); // gorilla -> { storm, level }
    this.crowns = new Map(); // gorilla -> { owner, along, until, view }: who was just cut, and which way
    this.marks = new CutMarks(scene, world);
    this.ruin = null;    // set by main.js: cuts blocks (js/ruin.js, js/carve.js)
    this._swing = [0, 1].map(() => ({ last: V(), v: V(), path: V(), peak: 0, ready: false, known: false, still: 0 }));
    this._held = [false, false]; this._spent = false; this._pulseT = 0; this._tilt = 1; this._markT = 0;
    this._look = V(); this._p = V(); this._q = V(); this._d = V();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'king'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() {
    const wave = new SlashWave(this.scene, V(), V()), storm = new SlashStorm(this.scene, 1);
    return [wave.mesh, storm.mesh, new CrownMark(this.scene).mesh];
  }

  // input: what the player's hands are doing in the play space (so running doesn't count as a swing)
  // All that's in flight is gone (js/rewind.js)
  undo() { for (const x of [...this.waves, ...this.barrages]) x.view.dispose(); this.waves = []; this.barrages = []; }

  update(dt, input, { desktop = false } = {}) {
    const rested = this.cooldown[0] > 0 && this.cooldown[0] <= dt && this.on;
    for (let i = 0; i < 3; i++) this.cooldown[i] = Math.max(0, this.cooldown[i] - dt);
    if (rested) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.25, 40); // you can slash again
    this._look.set(0, 0, -1).applyQuaternion(this.player.headQuat);
    this._gestures(dt, input, desktop);
    this._moveWaves();
    this._showCrowns();
    this._runBarrages();
    this._drawAuras(dt);
    this.marks.update(this.warm > 0);
    if (this.warm > 0) this.warm--;
  }

  _gestures(dt, input, desktop) {
    const p = this.player, hands = p.hands, can = this.on && !p.helpless;
    const held = hands.map((h) => can && h.tracked && h.curl[1] > 0.7), both = held[0] && held[1];
    // Barrage: hands together
    const near = both && hands[0].pos.distanceTo(hands[1].pos) < (this.charge > 0 ? 0.4 : K.barrage.together);
    if (!both) this._spent = false; // let go before the next one
    this.charge = near && !this.domainHeld && !this._spent && this.cooldown[2] === 0 ? Math.min(1, this.charge + dt / K.barrage.hold) : 0;
    if (this.charge > 0 && (this._pulseT -= dt) <= 0) { this._pulseT = 0.07; for (let i = 0; i < 2; i++) this.api.pulse(i, 0.2 + 0.5 * this.charge, 50); }
    if (this.charge === 1) { this.charge = 0; this._spent = true; this.cooldown[2] = K.barrage.cooldown; this._castBarrage(); }

    for (let i = 0; i < 2; i++) {
      const s = this._swing[i], local = input.hands[i];
      if (desktop) { // no swinging on a computer: letting go of the key does it
        if (this._held[i] && !held[i] && can && !both && !this._held[1 - i] && this.cooldown[i] === 0) { this._tilt = -this._tilt; this._castSlash(i, this._tilt * (0.35 + Math.random() * 0.5)); }
        continue;
      }
      if (!local) { s.known = false; continue; }
      if (s.known) s.v.subVectors(local, s.last).divideScalar(Math.max(dt, 1e-3));
      s.last.copy(local); s.known = true;
      const speed = s.v.length();
      // Over once it's slow for a moment. (One frame isn't enough: a late tracking update looks like a stop.)
      s.still = speed < K.slash.slow ? s.still + dt : 0;
      if (s.still > 0 && s.still < 0.03) continue;
      if (s.still) { s.ready = true; s.path.set(0, 0, 0); s.peak = 0; continue; } // the swing is over: ready for another
      s.path.addScaledVector(s.v, dt); s.peak = Math.max(s.peak, speed);
      if (!s.ready || !held[i] || hands[i].touching || this.domainHeld || this.charge > 0 || this.cooldown[i] > 0) continue;
      if (s.peak < K.slash.fast || s.path.length() < K.slash.swing) continue;
      // Which way the hand went, seen from the player. A punch or a running stroke isn't a slash.
      const way = this._d.copy(s.path).normalize(), look = this._q.set(0, 0, -1).applyQuaternion(input.headQuat);
      if (Math.abs(way.dot(look)) > 0.75) continue;
      // Hands coming together are about to start a barrage.
      if (both && input.hands[1 - i] && this._p.subVectors(input.hands[1 - i], local).normalize().dot(way) > 0.75) continue;
      const right = this._p.set(1, 0, 0).applyQuaternion(input.headQuat), x = way.dot(right), y = way.dot(right.cross(look));
      s.ready = false;
      this._castSlash(i, Math.atan2(y, x));
    }
    this._held = held;
    if (this.charge > 0 || this.domainCharge > 0.02) p.orbFlags |= ORB_CUTS;
  }

  // tilt: angle of the edge as the player sees it, 0 = flat, up to +-pi/2 = upright
  _castSlash(i, tilt) {
    const dir = this._look.clone(), origin = this.player.headPos.clone().addScaledVector(dir, 0.55);
    origin.y -= 0.12;
    this.cooldown[0] = this.cooldown[1] = K.slash.cooldown; // (for both hands: one slash at a time)
    this.api.pulse(i, 1, 90);
    this._slash(origin, dir, tilt, 'me');
    this.api.send(SLASH, origin.toArray(), dir.toArray(), tilt);
  }

  _castBarrage() {
    const dir = this._look.clone().setY(0);
    if (dir.lengthSq() < 1e-3) dir.set(0, 0, -1).applyAxisAngle(UP, this.player.headYaw);
    dir.normalize();
    const [, h, d] = K.barrage.size, at = this.player.headPos.clone().addScaledVector(dir, 0.6 + d / 2);
    at.y += h / 2 - 0.75;
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 500);
    this._barrage(at, dir, 'me');
    this.api.send(BARRAGE, at.toArray(), dir.toArray());
  }

  // Someone else did it (the network layer has checked the numbers).
  receive(kind, o, v, peerId, tilt = 0) {
    const owner = this.remotes.byPeer(peerId), at = V().fromArray(o), dir = V().fromArray(v).normalize();
    if (kind === SLASH && this.waves.length < 40) this._slash(at, dir, tilt, owner);
    if (kind === BARRAGE && this.barrages.length < 8) this._barrage(at, dir.setY(0).normalize(), owner);
  }

  _slash(origin, dir, tilt, owner) {
    const right = V().crossVectors(dir, UP);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    const along = right.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(V().crossVectors(right, dir), Math.sin(tilt));
    this.waves.push({ view: new SlashWave(this.scene, along, dir), origin, dir, along, start: clock(), dist: 0, marked: 0, owner, hit: new Set(), cut: new Set() });
    slashSound('swing', origin);
  }

  _barrage(centre, dir, owner) {
    this.barrages.push({ view: new SlashStorm(this.scene, 110, { rate: 7, len: 1.7 }), centre, dir, yaw: Math.atan2(-dir.x, -dir.z), start: clock(), owner, inside: new Map(), cuts: 0 });
    slashSound('barrage', centre);
  }

  // The way something that just hit a gorilla here was going, or null (see Gore).
  wayAt(at) {
    for (const w of this.waves) if (this._p.copy(w.origin).addScaledVector(w.dir, w.dist).distanceTo(at) < 4) return w.dir;
    for (const b of this.barrages) if (b.centre.distanceTo(at) < 5) return b.dir;
    return null;
  }

  _moveWaves() {
    const now = clock(), S = K.slash;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i], t = (now - w.start) / 1000, from = w.dist, to = Math.min(t, S.fly) * S.speed, at = this._p;
      let size = S.half * 0.45;
      let over = t > S.fly;
      // Small steps, so it stops at the first wall and nobody is skipped when frames are slow.
      while (!over && w.dist < to) {
        w.dist = Math.min(to, w.dist + 0.2);
        at.copy(w.origin).addScaledVector(w.dir, w.dist);
        size = S.half * (0.45 + 0.55 * Math.min(1, (w.dist / S.speed) * 9));
        this._slice(w, at, size);
        if (this.world.signedDistance(at) < 0.12 && !this.world.nearest.breakable) { over = true; if (this.marks.add(at, w.along, S.half * 1.9, 0.1, 0.4)) slashSound('wall', at); }
        // The low end cuts the ground (or a block) along the way.
        if (w.dist - w.marked > 0.9) {
          w.marked = w.dist;
          at.addScaledVector(w.along, w.along.y > 0 ? -size : size);
          this.marks.add(at, w.dir, 1.05, 0.045, 0.04);
        }
      }
      for (const who of this.remotes.targets(w.owner)) if (!w.hit.has(who) && (this._cuts(w, from, w.dist, size, who.state.torsoPos, 0.2 + who.state.girth) || this._cuts(w, from, w.dist, size, who.state.headPos, 0.12 + who.state.girth))) {
        w.hit.add(who);
        slashSound('hit', who.state.torsoPos);
        // The fourth cut goes right through: the neck if it passes there, or the waist.
        const head = this._cuts(w, from, w.dist, size, who.state.headPos, 0.12);
        const deep = this._crown(who, w);
        this.api.hurt(who, { torn: (who.state.gore?.wounds ?? 0) >= 3, wounds: deep ? K.cross.wounds : 1, cut: head ? 'head' : 'waist', limb: 0.45, dir: w.dir, by: w });
        if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 0.9, 120);
      }
      // (what others' slashes and yours do to those who are moved elsewhere is decided there; here it's only for the crown)
      for (const who of this.remotes.others()) if (who !== w.owner && !w.hit.has(who) && !(who.state.orbFlags & 8192) && this._cuts(w, from, w.dist, size, who.state.torsoPos, 0.2)) { w.hit.add(who); this._crown(who, w); }
      if (over) { w.view.dispose(); this.waves.splice(i, 1); continue; }
      w.view.show(at.copy(w.origin).addScaledVector(w.dir, w.dist), size, Math.min(1, (S.fly - t) * 5));
    }
  }

  // Someone was cut. true if it went across a cut they just got from the same gorilla
  _crown(who, w) {
    const c = this.crowns.get(who), deep = !!c && !c.broke && c.owner === w.owner && clock() < c.until && Math.abs(c.along.dot(w.along)) < K.cross.turned;
    if (deep) { c.broke = clock(); c.until = c.broke + 450; slashSound('cross', who.state.torsoPos); return true; }
    c?.view.dispose();
    this.crowns.set(who, { owner: w.owner, along: w.along.clone(), until: clock() + K.cross.time * 1000, view: new CrownMark(this.scene), broke: 0 });
    return false;
  }

  _showCrowns() {
    const now = clock();
    for (const [who, c] of this.crowns) {
      if (now >= c.until || (!c.broke && (who.state.torn || who.state.orbFlags & 8192)) || (!who.me && !who.npc && !this.remotes.has(who))) { c.view.dispose(); this.crowns.delete(who); continue; }
      this._p.copy(who.state.headPos); this._p.y += 0.36 * (who.avatar?.size ?? 1); if (who.avatar?.nameTag) this._p.y += 0.16;
      c.view.show(this._p, c.broke ? 0 : (c.until - now) / 1000, c.broke ? (now - c.broke) / 450 : 0);
    }
  }

  // Blocks the edge meets are cut in two, and it flies on.
  _slice(w, at, size) {
    for (const b of [...this.world.boxes]) {
      if (!b.breakable || w.cut.has(b)) continue;
      let met = false;
      for (let k = -2; k <= 2 && !met; k++) met = this.world.distanceTo(this._q.copy(at).addScaledVector(w.along, (k / 2) * size * 0.95), b, null) < 0.05;
      if (!met) continue;
      w.cut.add(b);
      this.ruin.carver.slice(b, w.origin, V().crossVectors(w.dir, w.along).normalize(), w.dir);
    }
  }

  // Did the edge pass through a ball at p on the stretch it covered since last frame?
  _cuts(w, from, to, size, p, r) {
    const d = this._d.subVectors(p, w.origin), z = d.dot(w.dir);
    if (z < from - r - 0.1 || z > to + r) return false;
    d.addScaledVector(w.dir, -z);
    d.addScaledVector(w.along, -Math.max(-size, Math.min(size, d.dot(w.along))));
    return d.length() < r + 0.07;
  }

  _runBarrages() {
    const now = clock(), B = K.barrage, half = this._q.fromArray(B.size).multiplyScalar(0.5);
    for (let i = this.barrages.length - 1; i >= 0; i--) {
      const b = this.barrages[i], t = (now - b.start) / 1000;
      if (t > B.time + 0.3) { b.view.dispose(); this.barrages.splice(i, 1); continue; }
      b.view.show(b.centre, half, Math.min(1, t * 8, (B.time + 0.3 - t) / 0.3), b.yaw);
      if (t > B.time) continue;
      // Blocks inside are cut again and again.
      for (; b.cuts < 5 && t > 0.3 + b.cuts * 0.45; b.cuts++) this.ruin.carver.shred(b.centre, half, b.centre.x * 3.1 + b.centre.z * 5.7 + b.cuts);
      const dt = Math.min(0.4, t - (b.t ?? 0)); b.t = t;
      for (const who of this.remotes.targets(b.owner)) {
        const d = this._d.subVectors(who.state.torsoPos, b.centre).applyAxisAngle(UP, -b.yaw);
        if (Math.abs(d.x) > half.x + 0.15 || Math.abs(d.y) > half.y + 0.15 || Math.abs(d.z) > half.z + 0.15) continue;
        let s = b.inside.get(who);
        if (!s) b.inside.set(who, s = { t: 0, next: 0 });
        s.t += dt;
        if (s.t < s.next) continue;
        s.next = s.t + B.every;
        const atoms = s.t >= B.atoms;
        this.api.hurt(who, { torn: atoms, atoms, dir: b.dir, by: b });
        if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 1, atoms ? 600 : 70);
      }
      if (now > this._markT) { // the ground inside is cut to pieces too
        this._markT = now + 45;
        this.cutGround(b.centre, half.x, half.z, b.yaw);
      }
    }
  }

  // One random cut in the ground in a box around `at`.
  cutGround(at, hx, hz, yaw = 0) {
    const R = () => Math.random() * 2 - 1, p = this._p.set(R() * hx, 0, R() * hz).applyAxisAngle(UP, yaw).add(at).setY(0.02);
    this.marks.add(p, this._d.set(R(), 0, R()).normalize(), 0.5 + Math.random() * 1.3, 0.05, 0.3);
  }

  // Slashes flickering around hands that are charging something.
  _drawAuras(dt) {
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const on = who.state.orbFlags & ORB_CUTS && !who.state.torn, [l, r] = who.state.hands;
      let a = this.auras.get(who);
      if (!a) { if (!on) continue; this.auras.set(who, a = { storm: new SlashStorm(this.scene, 16, { rate: 6, len: 0.3 }), level: 0 }); }
      a.level = Math.max(0, Math.min(1, a.level + dt * (on ? 2.5 : -6)));
      const at = this._p.addVectors(l.pos, r.pos).multiplyScalar(0.5), h = this._d.subVectors(l.pos, r.pos);
      a.storm.show(at, this._q.set(Math.abs(h.x) / 2 + 0.09, Math.abs(h.y) / 2 + 0.09, Math.abs(h.z) / 2 + 0.09), a.level);
    }
    for (const [who, a] of this.auras) if (!who.me && !this.remotes.has(who)) { a.storm.dispose(); this.auras.delete(who); }
  }
}
