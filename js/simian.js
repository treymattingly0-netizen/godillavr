import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0033.60bc';
import { CONFIG } from './config.js?v=261226.0033.60bc';
import { rubberSound } from './sfx.js?v=261226.0033.60bc';
import { Shock, AIR, DUST, SPARK } from './fistfx.js?v=261226.0033.60bc';
import { balloonHand } from './avatar.js?v=261226.0033.60bc';
import { PunchSwing } from './swing.js?v=261226.0033.60bc';

// The fifth fighter, Slingshot Simian: an ape made of rubber.
//   Snap Punch  a fist (grip + trigger) and a punch: the arm shoots out across the map and springs back
//               Ricochet: off a wall it bounces once, at whoever is closest to there.
//   Slingshot   hold A or X: that hand flies to the spot it points at and holds on; the arm pulls tight.
//               Let go and you're flung there. The longer you held on, the further you get.
//   Wrecking Fist  a fist held at your mouth: you blow your own hand up like a balloon, in three breaths. Once it's huge you keep it
//               for five seconds, whatever your fingers do. Swing it to send people flying, bring it down
//               on them to crush them, and hit the ground to shake it.
//
// Like the other fighters' moves each is one message (see SHOT_GAP in net.js; `r` is the hand), every
// device works out the same, and applies it only to the gorillas it moves itself.

export const SNAP = 13, SLING = 14, SLAM = 15; // message kinds
const DOING = 28;                                 // pose flags: bits 28-30: 1-2 left / right slingshot, 3-4 blowing up the left / right fist, 5-6 it's huge
const G = CONFIG.simian, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1), R = Math.random;

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, bump = (x, at, w) => ease(1 - Math.abs(x - at) / w);

// A blown-up fist: the gorilla's own grey hand, swollen up (see balloonHand in avatar.js). It wobbles, stretches
// when it's swung and goes flat for a moment when it hits something.
const FIST = 0.085, BREATHS = 3; // how big the swollen fist is before it's scaled up; breaths to fill it
class Mitt {
  constructor(scene, i, avatar) {
    this.scene = scene; this.avatar = avatar; this.i = i; this.side = i ? 1 : -1;
    this.hand = balloonHand(this.side);
    this.group = new THREE.Group(); this.group.add(this.hand.group); // the group stretches it along the way it moves
    this.size = 0; this.v = 0;              // how blown up it looks, on a spring
    this.long = 0; this.longV = 0;          // how stretched (+) or squashed (-) it is, on another
    this.way = V().set(0, 0, 1); this.last = null; this.turn = new THREE.Quaternion(); this.ripple = 0; this.t = 0;
    this._c = V(); this._v = V(); this._q = new THREE.Quaternion();
    scene.add(this.group);
  }

  // It hit something, going along `dir`
  bonk(dir) { this.way.copy(dir).normalize(); this.longV = -9; this.ripple = 1; }

  // hand: where the real one is and which way it points. out: away from the body. size: how blown up it should look (0-1).
  // radius(size): metres. wild: it's losing its air
  show(hand, quat, out, size, radius, wild, dt) {
    this.t += dt;
    for (let left = Math.min(dt, 0.2); left > 0; left -= 0.01) { // (small steps, or the springs blow up when frames are slow)
      const h = Math.min(0.01, left);
      this.v += ((size - this.size) * 260 - this.v * 15) * h; this.size += this.v * h;
      this.longV += (-this.long * 230 - this.longV * 9) * h; this.long += this.longV * h;
    }
    this.size = Math.max(0, Math.min(1.25, this.size));
    this.ripple = Math.max(this.ripple * Math.exp(-3.2 * dt), 0.12 * Math.min(1, this.size));
    const big = ease(this.size * 1.6), r = radius(this.size), k = 1 + (Math.max(1, r / FIST) - 1) * big, u = this.hand.uniforms;
    u.puff.value = Math.min(1, this.size * 1.35); u.ripple.value = this.ripple * big; u.time.value = this.t;
    this.hand.material.color.copy(this.avatar?.handMats[this.i].color ?? this.hand.material.color);
    // The hand's own pose, but the bigger it gets the more it points straight on from the arm.
    this.turn.setFromUnitVectors(this._v.copy(AHEAD).applyQuaternion(quat), out);
    this._q.identity().slerp(this.turn, big).multiply(quat);
    if (wild) this._q.multiply(this.turn.setFromEuler(new THREE.Euler(Math.sin(this.t * 47) * 0.7 * big, Math.sin(this.t * 38) * 0.9 * big, Math.sin(this.t * 29) * 0.8 * big))); // it flaps about
    const c = this._c.set(-0.015 * this.side, 0, -0.04), mid = this._v.copy(c).applyQuaternion(this._q).multiplyScalar(1 - big).add(hand).addScaledVector(out, r * 0.85 * big);
    if (this.last && dt > 0) { // swung: it stretches out along its way
      const move = this.last.subVectors(mid, this.last).divideScalar(Math.max(dt, 1e-3)), speed = move.length();
      if (speed > 2.5 && this.long > -0.05) { this.way.lerp(move.divideScalar(speed), 0.5).normalize(); this.longV += Math.min(speed, 14) * 9 * big * Math.min(dt, 0.05); }
    } else this.last = V();
    this.last.copy(mid);
    const l = 1 + Math.max(-0.45, Math.min(0.5, this.long)), g = this.group;
    g.position.copy(mid); g.quaternion.setFromUnitVectors(AHEAD, this.way); g.scale.set(1 / Math.sqrt(l), 1 / Math.sqrt(l), l);
    this.hand.group.quaternion.copy(g.quaternion).invert().multiply(this._q);
    this.hand.group.scale.setScalar(k);
    this.hand.group.position.copy(c).multiplyScalar(-k).applyQuaternion(this.hand.group.quaternion);
    // Fingers as the real hand holds them, but a full one stays a fist.
    const real = this.avatar?.handMeshes[this.i].userData.joints;
    if (real) this.hand.joints.forEach((j, f) => { for (const n of [0, 1]) { j[n].rotation.copy(real[f][n].rotation); if (f < 2) j[n].rotation.x = Math.min(j[n].rotation.x, -j[2 + n] * big); } });
  }

  dispose() { this.scene.remove(this.group); this.hand.material.dispose(); this.hand.mesh.skeleton.dispose(); if (this.avatar?.swell?.i === this.i) this.avatar.swell = null; } // (shapes are shared)
}

export class Simian {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; ruin: digs and shatters
  // api: { hurt(who, hit), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.cooldown = { snap: [0, 0], sling: 0, fist: 0 };
    this.arms = [];          // stretched: { owner, i, kind, o, dir, len, start, tip, hit, quiet, held, back }
    this.mitts = new Map();  // gorilla -> { view, i, size, at, quat }: a blown-up fist
    this.big = null;         // yours: { i, left (seconds), last, v, known, wait }
    this.struck = new Map(); // gorilla -> when a fist last hit them
    this.grow = [0, 0];      // seconds you've been blowing into each fist
    this.recent = [];        // { at, dir, t }: for wayAt
    this.shocks = [];
    this.swing = new PunchSwing(player);
    this._held = [false, false]; this._thumb = [false, false]; this._key = false; this._pulseT = 0;
    this._p = V(); this._q = V(); this._d = V(); this._n = V();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'simian'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() { return [new Mitt(this.scene, 0, null).group]; }

  // input: where the hands are in the play space. thumbs: A / X held. blow: a key that stands for the fist at your mouth
  update(dt, input, { desktop = false, thumbs = [false, false], blow = false } = {}) {
    const c = this.cooldown;
    c.snap = c.snap.map((t) => Math.max(0, t - dt)); c.sling = Math.max(0, c.sling - dt); c.fist = Math.max(0, c.fist - dt);
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.08;
    this._fists(dt, input, desktop, blow);
    this._sling(dt, thumbs);
    this._moveArms(dt);
    this._drawMitts(dt);
    this._swingBig(dt);
    this.shocks = this.shocks.filter((s) => s.update());
  }

  _stateOf(owner) { return owner === 'me' ? this.player : owner?.state; }
  _bodyOf(owner) { return owner === 'me' ? this.remotes.locals[0] : owner; }
  _busy(i) { return this.arms.some((a) => a.owner === 'me' && a.i === i); }
  _shock(at, dir, reach, seconds) { if (this.shocks.length < 14) this.shocks.push(new Shock(this.scene, at.clone(), dir, reach, seconds, 0xbffcf0)); }

  // How far something gets before it meets a wall
  _reach(o, dir, most) {
    let d = 0.1;
    for (let i = 0; i < 160 && d < most; i++) { const s = this.world.signedDistance(this._p.copy(o).addScaledVector(dir, d)); if (s < 0.05) return d; d += Math.max(0.05, s); }
    return most;
  }

  // ---------- Fists: Snap Punch, and blowing one up ----------
  _fists(dt, input, desktop, key) {
    const p = this.player, can = this.on && !p.helpless, way = this._d, F = G.fist;
    if (this.big) { // it stays for five seconds, open hand or not
      const b = this.big;
      b.left -= dt;
      if (!can || !p.hands[b.i].tracked || b.left <= 0) { this.big = null; this.cooldown.fist = F.cooldown; this.api.pulse(b.i, 0.6, 250); }
      else {
        p.orbFlags |= (5 + b.i) << DOING;
        if (b.left < 1 && this._pulseT === 0.08) this.api.pulse(b.i, 0.35, 40); // nearly over
      }
    }
    const mouth = this._q.set(0, -0.07, -0.1).applyQuaternion(p.headQuat).add(p.headPos);
    let blowing = false;
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i], was = this._held[i], fist = this._held[i] = can && h.tracked && h.curl[1] > 0.6 && h.curl[0] > 0.6 && !this._busy(i) && this.big?.i !== i;
      const near = desktop ? key && i === 1 : h.view.distanceTo(mouth) < (this.grow[i] ? F.keep : F.near);
      const more = fist && near && !blowing && !this.big && this.cooldown.fist === 0 && !this.grow[1 - i];
      if (more) {
        blowing = true; this.grow[i] += dt;
        if (this._pulseT === 0.08) this.api.pulse(i, 0.1 + 0.6 * Math.min(1, this.grow[i] / F.charge), 60);
        if (this.grow[i] >= F.charge) {
          this.big = { i, left: F.time, last: V(), v: V(), known: false, wait: 0.15 }; this.grow[i] = 0;
          rubberSound('ready', h.view); this.api.pulse(i, 1, 300);
          p.orbFlags |= (5 + i) << DOING;
        } else p.orbFlags |= (3 + i) << DOING;
      } else this.grow[i] = 0; // taken away too early: it goes flat
      if (this.big?.i === i) { this.swing.update(i, dt, input, false, way); continue; }
      if (desktop) { // on a computer, letting go of the key punches
        if (can && was && !fist && !key && !this._key && !this._busy(i) && this.cooldown.snap[i] === 0) this._snap(i, p.pointing(i, way));
      } else if (this.swing.update(i, dt, input, fist && !more && this.cooldown.snap[i] === 0, way)) this._snap(i, p.pointing(i, way));
    }
    this._key = key;
  }

  _snap(i, way) {
    const o = this.player.hands[i].view.clone(), dir = way.clone().normalize();
    this.cooldown.snap[i] = G.snap.cooldown;
    this.api.pulse(i, 1, 160);
    this._stretch(SNAP, 'me', i, o, dir);
    this.api.send(SNAP, o.toArray(), dir.toArray(), i);
  }

  // ---------- Slingshot ----------
  _sling(dt, thumbs) {
    const p = this.player, can = this.on && !p.helpless, mine = this.arms.find((a) => a.owner === 'me' && a.kind === SLING && !a.back);
    if (mine) {
      const on = can && thumbs[mine.i] && !p.lost(mine.i), there = mine.t * G.sling.speed >= mine.len;
      if (on) {
        p.orbFlags |= (1 + mine.i) << DOING;
        if (there) { mine.held += dt; if (this._pulseT === 0.08) this.api.pulse(mine.i, 0.15 + 0.7 * Math.min(1, mine.held / G.sling.full), 60); }
      } else { this._letGo(mine); if (can && there && !p.lost(mine.i)) this._fling(mine); }
    } else if (can && this.cooldown.sling === 0) for (let i = 0; i < 2; i++) {
      if (!thumbs[i] || this._thumb[i] || !p.hands[i].tracked || this._busy(i) || this.grow[i] || this.big?.i === i) continue;
      const o = p.hands[i].view.clone(), dir = p.pointing(i, V()), len = this._reach(o, dir, G.sling.reach);
      this._thumb[i] = true;
      if (len >= G.sling.reach) { this.api.pulse(i, 0.3, 40); rubberSound('miss', o); break; } // nothing there to hold on to
      if (len < 1) break;
      this._stretch(SLING, 'me', i, o, dir);
      p.orbFlags |= (1 + i) << DOING;
      this.api.send(SLING, o.toArray(), dir.toArray(), i);
      break;
    }
    for (let i = 0; i < 2; i++) this._thumb[i] = thumbs[i];
  }

  // Thrown so you'd come down where the hand is, if you held on for long enough
  _fling(a) {
    const S = G.sling, p = this.player, to = this._q.copy(a.tip).sub(p.torsoPos), k = 0.55 + 0.45 * Math.min(1, a.held / S.full);
    const t = Math.max(0.4, to.length() / S.fling), v = V().copy(to).divideScalar(t);
    v.y += -CONFIG.gravity * t / 2 + 0.6;
    p.knock(v.multiplyScalar(k));
    this.cooldown.sling = S.cooldown;
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300);
    rubberSound('fling', p.torsoPos);
    this._shock(p.torsoPos, v.clone().normalize(), 2.6, 0.35);
  }

  // ---------- Stretched arms ----------
  _stretch(kind, owner, i, o, dir) {
    if (this.arms.length > 24) return;
    const S = kind === SNAP ? G.snap : G.sling, len = this._reach(o, dir, S.reach);
    rubberSound(kind === SNAP ? 'snap' : 'reach', o);
    this._shock(o, dir, kind === SNAP ? 1.8 : 1.2, 0.25);
    this.arms = this.arms.filter((a) => a.owner !== owner || a.i !== i || this._rest(a));
    this.arms.push({ owner, i, kind, o: o.clone(), dir: dir.clone(), len, t: 0, reached: 0, tip: o.clone(), hit: new Set(), quiet: 0, held: 0, back: 0, wall: len < S.reach });
  }

  // Back to a normal arm. (false: so it can be used in a filter)
  _rest(a) { const b = this._bodyOf(a.owner)?.avatar; if (b?.stretch) b.stretch[a.i] = null; return false; }
  _letGo(a) { if (!a.back) { a.back = 1e-6; a.from = a.tip.clone(); if (a.kind === SLING) rubberSound('back', a.tip); } }

  _moveArms(dt) {
    this.arms = this.arms.filter((a) => {
      const S = a.kind === SNAP ? G.snap : G.sling, s = this._stateOf(a.owner), body = this._bodyOf(a.owner);
      if (!s || !body || s.torn || s.orbFlags & 8192 || (a.owner !== 'me' && !this.remotes.has(a.owner))) return this._rest(a);
      const hand = s.hands[a.i].view || s.hands[a.i].pos;
      a.t += dt;
      if (!a.back) {
        const was = a.reached; a.reached = Math.min(a.len, a.t * S.speed);
        a.tip.copy(a.o).addScaledVector(a.dir, a.reached);
        if (a.kind === SNAP) this._strike(a, was);
        if (was < a.len && a.reached >= a.len) {
          if (a.wall) { rubberSound(a.kind === SNAP ? 'thud' : 'grab', a.tip); this.puffs.blast(DUST, 7, a.tip, this._q.copy(a.dir).negate(), { speed: 3, spread: 0.6, size: 0.4, life: 0.7, drag: 3 }); }
          if (a.owner === 'me') this.api.pulse(a.i, 0.9, 80);
          if (a.kind === SNAP && !this._ricochet(a)) this._letGo(a);
        }
        // Someone else let go: their flag says so.
        if (a.kind === SLING && a.owner !== 'me') { a.quiet = ((s.orbFlags >> DOING) & 7) === 1 + a.i ? 0 : a.quiet + dt; if (a.quiet > 0.25 && a.t > 0.5) this._letGo(a); }
      } else {
        a.back += dt / S.back;
        if (a.back >= 1) return this._rest(a);
        a.tip.lerpVectors(a.from, hand, a.back * a.back);
      }
      // The arm is drawn to here instead of to the hand (js/avatar.js). It trembles while it's pulled tight.
      const st = body.avatar.stretch ??= [null, null], x = st[a.i] ??= { at: V(), shake: 0 };
      x.at.copy(a.tip); x.shake = a.back ? 0.16 * (1 - a.back) : a.kind === SLING && a.reached >= a.len ? 0.015 + 0.03 * Math.min(1, a.t) : 0;
      return true;
    });
  }

  // Off a wall, and on to whoever is closest to there. (Everyone works it out alike: it goes by where that wall is.)
  _ricochet(a) {
    const S = G.snap.ricochet; if (!a.wall || a.bounced) return false;
    let best = null, most = S.reach;
    for (const who of [...this.remotes.locals, ...this.remotes.others()]) {
      const s = who.state; if (who === a.owner || (who.me && a.owner === 'me') || s.torn || s.orbFlags & 8192 || a.hit.has(who)) continue;
      const d = s.torsoPos.distanceTo(a.tip); if (d < most) { most = d; best = who; }
    }
    a.bounced = true; if (!best) return false;
    const dir = V().subVectors(best.state.torsoPos, a.tip).normalize(), o = a.tip.clone().addScaledVector(dir, 0.08), len = this._reach(o, dir, S.reach + 0.6);
    if (len < most - 0.35) return false; // (something in between)
    rubberSound('ricochet', a.tip); this._shock(a.tip, dir, 1.4, 0.25); this.puffs.blast(SPARK, 10, a.tip, dir, { speed: 8, spread: 0.4, size: 0.015, life: 0.4, drag: 1 });
    Object.assign(a, { o, dir, len, t: 0, reached: 0, wall: false });
    return true;
  }

  // The fist passes everyone between where it was and where it is now.
  _strike(a, was) {
    const S = G.snap;
    for (const who of this.remotes.targets(a.owner)) {
      if (a.hit.has(who)) continue;
      const s = who.state, off = (q) => { const d = this._q.subVectors(q, a.o); return d.addScaledVector(a.dir, -Math.max(was, Math.min(a.reached, d.dot(a.dir)))).length(); };
      if (Math.min(off(s.torsoPos) - 0.2, off(s.headPos) - 0.1) - s.girth > S.wide) continue;
      a.hit.add(who);
      const kill = this.api.tally(who, 'snap') >= S.kills;
      this._hit(who, a.dir, { wounds: 1, heavy: kill, torn: kill }, S.push, S.up, a);
      this._shock(s.torsoPos, null, 1.3, 0.28);
      this.puffs.blast(SPARK, 14, s.torsoPos, a.dir, { speed: 9, spread: 0.5, size: 0.016, life: 0.5, drag: 1 });
    }
  }

  _hit(who, dir, hit, push, up, by) {
    const s = who.state, now = clock();
    this.recent = this.recent.filter((r) => now - r.t < 900); this.recent.push({ at: s.torsoPos.clone(), dir: dir.clone(), t: now });
    rubberSound('hit', s.torsoPos);
    if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 1, 260);
    this.api.hurt(who, { ...hit, dir, by });
    if (s.torn) return;
    const v = V().set(dir.x, 0, dir.z);
    if (v.lengthSq() > 0.01) v.normalize();
    s.knock(v.multiplyScalar(push).setY(up));
  }

  // The way something that just hit a gorilla here was going, or null (see Gore).
  wayAt(at) { const n = clock(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 4)?.dir ?? null; }

  // ---------- Wrecking Fist ----------
  // Everyone's blown-up fists. They sit past the end of the arm, so your own doesn't cover your eyes.
  _drawMitts(dt) {
    const F = G.fist;
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const s = who.state, doing = s.torn || s.orbFlags & 8192 ? 0 : (s.orbFlags >> DOING) & 7, on = doing > 2 && doing < 7, i = on ? (doing - 3) % 2 : 0, blowing = doing === 3 || doing === 4;
      let m = this.mitts.get(who);
      if (m && on && m.i !== i) { m.view.dispose(); this.mitts.delete(who); m = null; }
      if (!m) { if (!on) continue; this.mitts.set(who, m = { view: new Mitt(this.scene, i, who.avatar), i, size: 0, at: V(), breath: -1, full: false, flat: false }); }
      if (!on && !m.flat) { m.flat = true; m.breath = -1; rubberSound('deflate', m.at); } else if (on) m.flat = false;
      m.size = on ? (doing > 4 ? Math.min(1, m.size + dt * 4) : Math.min(0.8, m.size + dt * 0.8 / F.charge)) : m.size - dt * 1.7; // (the last bit pops out at once)
      const hand = s.hands[m.i].view || s.hands[m.i].pos;
      if (m.size <= 0 || s.torn || s.orbFlags & 8192 || who.avatar.gone[m.i]) { m.view.dispose(); this.mitts.delete(who); continue; }
      const mine = who.me && blowing ? 0.5 : 1, radius = (size) => F.radius * (0.12 + 0.88 * size) * mine, out = this._d.copy(hand).sub(s.torsoPos); out.y -= 0.1;
      if (out.lengthSq() < 0.01) out.copy(AHEAD).applyQuaternion(s.headQuat);
      out.normalize();
      m.at.copy(hand).addScaledVector(out, radius(m.size) * 0.85); // (what hits; how it looks lags behind and wobbles)
      // It fills breath by breath: each runs down the arm as a bulge, and then the hand jumps up a size.
      const air = Math.min(BREATHS - 0.001, m.size / 0.8 * BREATHS), n = Math.floor(air), f = air - n;
      if (blowing && n !== m.breath) {
        m.breath = n; rubberSound('grow', hand, n);
        const mouth = this._q.set(0, -0.07, -0.1).applyQuaternion(s.headQuat).add(s.headPos), way = this._p.copy(hand).sub(mouth).normalize();
        this.puffs.blast(AIR, 7, mouth, way, { speed: 1.6, spread: 0.35, size: 0.12, life: 0.35, drag: 2 });
      }
      if (doing > 4 && !m.full) { m.full = true; m.view.v += 7; m.view.ripple = 1; this._shock(m.at, null, 1.1, 0.3); } // there: it pops out to its full size
      m.view.show(hand, s.hands[m.i].quat ?? s.headQuat, out, blowing ? 0.8 * (n + ease((f - 0.35) / 0.4)) / BREATHS : m.size, radius, m.flat, dt);
      const full = Math.min(1, m.view.size), beat = 0.05 * Math.sin(clock() / 160);
      who.avatar.swell = { i: m.i, upper: blowing ? 0.55 * bump(f, 0.1, 0.22) : 0.12 * full, fore: (blowing ? 0.75 * bump(f, 0.32, 0.22) : 0) + (0.55 + beat) * full };
      if (!on && R() < dt * 90) this.puffs.add(AIR, hand.x, hand.y, hand.z, -out.x * 5 + R() * 2 - 1, -out.y * 5 + R() * 2 - 1, -out.z * 5 + R() * 2 - 1, 0.3, 0.3, 1); // the air rushing out
    }
    for (const [who, m] of this.mitts) if (!who.me && !this.remotes.has(who)) { m.view.dispose(); this.mitts.delete(who); }
  }

  // Yours: does it hit someone, the ground or a block? Speed is measured from the head, so running doesn't count.
  _swingBig(dt) {
    const b = this.big, m = this.mitts.get(this.remotes.locals[0]), p = this.player, F = G.fist, n = this._n;
    if (!b || !m) return;
    const local = this._q.copy(m.at).sub(p.headPos);
    b.wait = Math.max(0, b.wait - dt);
    if (b.known) b.v.lerp(this._p.subVectors(local, b.last).divideScalar(Math.max(dt, 1e-3)), 0.6);
    const from = b.known ? b.last.clone().add(p.headPos) : m.at.clone();
    b.last.copy(local); b.known = true;
    const speed = b.v.length();
    if (b.wait > 0 || speed < F.fast) return;
    const way = b.v.clone().divideScalar(speed), path = V().subVectors(m.at, from), l2 = path.lengthSq();
    // The whole way it went since the last frame
    let hit = null;
    for (const who of [...this.remotes.targets('me'), ...this.remotes.others()]) {
      const s = who.state; if (s.torn || s.orbFlags & 8192) continue;
      for (const q of [s.torsoPos, s.headPos]) {
        const k = l2 ? Math.max(0, Math.min(1, this._p.subVectors(q, from).dot(path) / l2)) : 1, at = this._p.copy(from).addScaledVector(path, k);
        if (at.distanceTo(q) < F.radius + 0.2 && this._q.subVectors(q, p.headPos).dot(way) > -0.3) { hit = at.clone(); break; }
      }
      if (hit) break;
    }
    if (!hit) {
      const d = this.world.signedDistance(m.at, n);
      if (d > F.radius * 0.75 || b.v.dot(n) > -F.fast * 0.8) return;
      hit = m.at.clone();
    }
    b.wait = F.every;
    this.api.pulse(b.i, 1, 350);
    this._slam('me', hit, way);
    this.api.send(SLAM, hit.toArray(), way.toArray(), b.i);
  }

  _slam(owner, o, dir) {
    const F = G.fist, now = clock(), ground = o.y < F.radius + 0.15, down = dir.y < -0.55, m = this.mitts.get(this._bodyOf(owner));
    if (m) m.view.bonk(dir);
    rubberSound(ground ? 'slam' : 'crush', o);
    this._shock(o, null, ground ? F.quake : 1.6, 0.35);
    for (const box of [...this.world.boxes]) if (box.breakable && box.distanceToPoint(o) < F.radius * 0.9) this.ruin.shatter(box, dir);
    if (ground && dir.y < -0.3) {
      this.ruin.dig([{ x: o.x, z: o.z, r: 1.25, depth: 0.4 }]);
      this.puffs.blast(DUST, 16, V().set(o.x, 0.1, o.z), UP, { speed: 6, spread: 0.85, size: 0.7, life: 1, drag: 3 });
      for (let i = 0; i < 12; i++) this.ruin.rock(this._p.set(o.x + (R() - 0.5) * 1.6, 0.2, o.z + (R() - 0.5) * 1.6), V().set((R() - 0.5) * 7, 2.5 + R() * 5, (R() - 0.5) * 7), 0.07 + R() * 0.2);
    }
    for (const who of this.remotes.targets(owner)) {
      const s = who.state, d = Math.min(o.distanceTo(s.torsoPos), o.distanceTo(s.headPos)) - s.girth, hit = d < F.radius + 0.45, near = ground && dir.y < -0.3 && d < F.quake;
      if (!hit && !near || now - (this.struck.get(who) ?? -1e9) < 400) continue;
      this.struck.set(who, now);
      if (hit) { // from above: flat as a pancake
        const flat = down || (s.gore?.wounds ?? 0) >= 3;
        this._hit(who, dir, { heavy: true, wounds: 2, torn: flat }, F.push, F.up, null);
        this.puffs.blast(SPARK, 16, s.torsoPos, dir, { speed: 10, spread: 0.5, size: 0.02, life: 0.5, drag: 1 });
      } else this._hit(who, V().subVectors(s.torsoPos, o).normalize(), { wounds: 1 }, F.push * 0.45, F.up * 0.6, null);
    }
    for (const who of this.struck.keys()) if (!who.me && !this.remotes.has(who)) this.struck.delete(who);
  }

  // Someone else's move (the network layer has checked the numbers).
  receive(kind, o, v, peerId, r) {
    const owner = this.remotes.byPeer(peerId), from = V().fromArray(o), dir = V().fromArray(v).normalize();
    if (r !== 0 && r !== 1) return;
    if (!owner) return;
    if (kind === SLAM) this._slam(owner, from, dir); else this._stretch(kind, owner, r, from, dir);
  }
}
