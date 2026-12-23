import * as THREE from 'three';
import { CONFIG } from './config.js?v=261223.0032.85d2';
import { rubberSound } from './sfx.js?v=261223.0032.85d2';
import { Shock, AIR, DUST, SPARK } from './fistfx.js?v=261223.0032.85d2';
import { PunchSwing } from './swing.js?v=261223.0032.85d2';

// The fifth fighter, Slingshot Simian: an ape made of rubber.
//   Snap Punch  a fist (grip + trigger) and a punch: the arm shoots out across the map and springs back
//   Slingshot   hold A or X: that hand flies to the spot you look at and holds on; the arm pulls tight.
//               Let go and you're flung there. The longer you held on, the further you get.
//   Bouncer     a fist held above your head: a rubber ball grows over it. Punch to throw it. It bounces
//               around, cracks the ground, bowls people over, and bursts.
//
// Like the other fighters' moves each is one message (see SHOT_GAP in net.js; `r` is the hand), every
// device works out the same, and applies it only to the gorillas it moves itself.

export const SNAP = 13, SLING = 14, BOUNCER = 15; // message kinds
const DOING = 28;                                 // pose flags: bits 28-30: 1-2 left / right slingshot, 3-4 left / right ball
const G = CONFIG.simian, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1), R = Math.random;
const STEP = 1 / 90; // the ball moves in fixed steps, so it bounces the same way everywhere

let SKIN = null;
// Teal rubber with cream bands and a grid of small dimples
function skin() {
  if (SKIN) return SKIN;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 256; c.height = 128;
  g.fillStyle = '#12a594'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#fff1cf'; for (const y of [22, 58, 94]) g.fillRect(0, y, 256, 12);
  g.fillStyle = 'rgba(0,40,40,0.22)';
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { g.beginPath(); g.arc(x * 8 + (y % 2) * 4, y * 8 + 4, 1.4, 0, 7); g.fill(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return SKIN = { geo: new THREE.SphereGeometry(1, 28, 18), mat: new THREE.MeshStandardMaterial({ map, roughness: 0.32, emissive: 0x0a4a44, emissiveIntensity: 0.5 }) };
}

class Ball {
  constructor(scene) {
    this.scene = scene; this.squash = 0; this.way = V().copy(UP);
    const { geo, mat } = skin();
    this.group = new THREE.Group(); this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true;
    this.group.add(this.mesh); scene.add(this.group);
  }

  // Flattened along `way` when it has just bounced, then wobbling back
  show(at, r, dt = 0) {
    this.squash *= Math.exp(-5 * dt);
    const k = 1 - this.squash * Math.cos(performance.now() / 28) * 0.4;
    this.group.position.copy(at); this.group.quaternion.setFromUnitVectors(UP, this.way);
    this.group.scale.set(r / Math.sqrt(k), r * k, r / Math.sqrt(k));
  }

  dispose() { this.scene.remove(this.group); } // (shape and skin are shared)
}

export class Simian {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; ruin: digs and shatters
  // api: { hurt(who, hit), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.cooldown = { snap: [0, 0], sling: 0, ball: 0 };
    this.arms = [];          // stretched: { owner, i, kind, o, dir, len, start, tip, hit, quiet, held, back }
    this.balls = [];         // flying: { owner, p, v, r, start, done, bounces, view, last }
    this.held = new Map();   // gorilla -> { view, size, i }: a ball growing over their fist
    this.grow = [0, 0];      // seconds your fist has been up there
    this.recent = [];        // { at, dir, t }: for wayAt
    this.shocks = [];
    this.swing = new PunchSwing(player);
    this._held = [false, false]; this._thumb = [false, false]; this._key = false; this._pulseT = 0;
    this._p = V(); this._q = V(); this._d = V(); this._n = V();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'simian'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() { return [new Ball(this.scene).group]; }

  // input: where the hands are in the play space. thumbs: A / X held. ball: a key that stands for the raised fist
  update(dt, input, { desktop = false, thumbs = [false, false], ball = false } = {}) {
    const c = this.cooldown;
    c.snap = c.snap.map((t) => Math.max(0, t - dt)); c.sling = Math.max(0, c.sling - dt); c.ball = Math.max(0, c.ball - dt);
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.08;
    this._fists(dt, input, desktop, ball);
    this._sling(dt, thumbs);
    this._moveArms(dt);
    this._drawHeld(dt);
    this._moveBalls(dt);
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

  // ---------- Fists: Snap Punch, and growing the Bouncer ----------
  _fists(dt, input, desktop, key) {
    const p = this.player, can = this.on && !p.helpless, way = this._d;
    let growing = -1;
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i], was = this._held[i], fist = this._held[i] = can && h.tracked && h.curl[1] > 0.6 && h.curl[0] > 0.6 && !this._busy(i);
      const up = desktop ? key && i === 1 : fist && h.view.y > p.headPos.y + 0.1;
      // Once it has started, it stays until you open your fist.
      const more = growing < 0 && this.cooldown.ball === 0 && fist && (up || this.grow[i] > 0) && (!desktop || key) && this.grow[1 - i] === 0;
      const full = this.grow[i] >= G.ball.charge;
      if (more) {
        growing = i; this.grow[i] += dt;
        if (this._pulseT === 0.08) this.api.pulse(i, 0.1 + 0.6 * Math.min(1, this.grow[i] / G.ball.charge), 60);
        if (!full && this.grow[i] >= G.ball.charge) { rubberSound('ready', h.view); this.api.pulse(i, 1, 200); }
        p.orbFlags |= (3 + i) << DOING;
      }
      if (desktop) { // on a computer, letting go of the key does it
        if (!more && full && can && !key) this._throw(i, way.copy(AHEAD).applyQuaternion(p.headQuat));
        else if (can && was && !fist && !this.grow[i] && !this._key && !this._busy(i) && this.cooldown.snap[i] === 0) this._snap(i, way.copy(AHEAD).applyQuaternion(p.headQuat));
      } else if (this.swing.update(i, dt, input, fist && (more ? full : this.cooldown.snap[i] === 0), way)) { if (more) this._throw(i, way); else this._snap(i, way); }
      if (!more) this.grow[i] = 0;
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

  _throw(i, way) {
    const p = this.player, o = p.hands[i].view.clone(), dir = way.clone().normalize();
    this.grow[i] = 0; this.cooldown.ball = G.ball.cooldown; this.cooldown.snap[i] = G.snap.cooldown;
    p.orbFlags &= ~(7 << DOING);
    this.api.pulse(i, 1, 400);
    this._launch('me', o, dir);
    this.api.send(BOUNCER, o.toArray(), dir.toArray(), i);
  }

  // ---------- Slingshot ----------
  _sling(dt, thumbs) {
    const p = this.player, can = this.on && !p.helpless, mine = this.arms.find((a) => a.owner === 'me' && a.kind === SLING && !a.back);
    if (mine) {
      const on = can && thumbs[mine.i], there = mine.t * G.sling.speed >= mine.len;
      if (on) {
        p.orbFlags |= (1 + mine.i) << DOING;
        if (there) { mine.held += dt; if (this._pulseT === 0.08) this.api.pulse(mine.i, 0.15 + 0.7 * Math.min(1, mine.held / G.sling.full), 60); }
      } else { this._letGo(mine); if (can && there) this._fling(mine); }
    } else if (can && this.cooldown.sling === 0) for (let i = 0; i < 2; i++) {
      if (!thumbs[i] || this._thumb[i] || !p.hands[i].tracked || this._busy(i) || this.grow[i]) continue;
      const eye = p.headPos, look = V().copy(AHEAD).applyQuaternion(p.headQuat), d = this._reach(eye, look, G.sling.reach);
      this._thumb[i] = true;
      if (d >= G.sling.reach) { this.api.pulse(i, 0.3, 40); rubberSound('miss', eye); break; } // nothing there to hold on to
      const o = p.hands[i].view.clone(), dir = V().copy(eye).addScaledVector(look, d).sub(o), len = dir.length();
      if (len < 1) break;
      dir.divideScalar(len);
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
          if (a.kind === SNAP) this._letGo(a);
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

  // The fist passes everyone between where it was and where it is now.
  _strike(a, was) {
    const S = G.snap;
    for (const who of this.remotes.targets(a.owner)) {
      if (a.hit.has(who)) continue;
      const s = who.state, off = (q) => { const d = this._q.subVectors(q, a.o); return d.addScaledVector(a.dir, -Math.max(was, Math.min(a.reached, d.dot(a.dir)))).length(); };
      if (Math.min(off(s.torsoPos) - 0.2, off(s.headPos) - 0.1) > S.wide) continue;
      a.hit.add(who);
      this._hit(who, a.dir, { wounds: 1 }, S.push, S.up, a);
      this._shock(s.torsoPos, null, 1.3, 0.28);
      this.puffs.blast(SPARK, 14, s.torsoPos, a.dir, { speed: 9, spread: 0.5, size: 0.016, life: 0.5, drag: 1 });
    }
  }

  _hit(who, dir, hit, push, up, by) {
    const s = who.state, now = performance.now();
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
  wayAt(at) { const n = performance.now(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 4)?.dir ?? null; }

  // ---------- Bouncer ----------
  _launch(owner, o, dir) {
    if (this.balls.length >= 8) return;
    const B = G.ball, p = V().copy(o).addScaledVector(dir, 0.3); p.y = Math.max(p.y, B.radius + 0.05);
    rubberSound('throw', o); this._shock(o, dir, 3, 0.3);
    this.balls.push({ owner, p, v: V().copy(dir).multiplyScalar(B.speed).setY(dir.y * B.speed + B.lift), start: performance.now(), steps: 0, bounces: 0, view: new Ball(this.scene), last: new Map() });
  }

  _moveBalls(dt) {
    const B = G.ball, now = performance.now();
    this.balls = this.balls.filter((b) => {
      const until = Math.min(B.life, (now - b.start) / 1000) / STEP;
      let over = false;
      for (let k = 0; b.steps < until && k < 120 && !over; k++) { b.steps++; over = this._ballStep(b); }
      if (!over && b.steps * STEP >= B.life) { this._burst(b); over = true; }
      if (over) { b.view.dispose(); return false; }
      const turn = b.v.length() * dt / B.radius, axis = this._q.set(b.v.z, 0, -b.v.x);
      if (axis.lengthSq() > 0.01) b.view.mesh.rotateOnWorldAxis(axis.normalize(), turn);
      b.view.show(b.p, B.radius, dt);
      if (R() < dt * 40) this.puffs.add(AIR, b.p.x + (R() - 0.5) * 0.8, b.p.y + (R() - 0.5) * 0.8, b.p.z + (R() - 0.5) * 0.8, b.v.x * 0.5, b.v.y * 0.5, b.v.z * 0.5, 0.5, 0.35, 1);
      return true;
    });
  }

  // One step of its flight. true: it burst
  _ballStep(b) {
    const B = G.ball, n = this._n;
    b.v.y -= B.gravity * STEP; b.p.addScaledVector(b.v, STEP);
    for (const who of this.remotes.targets(b.owner)) { // straight into someone
      const s = who.state, at = b.steps - (b.last.get(who) ?? -1e9);
      if (at * STEP < 0.7 || Math.min(b.p.distanceTo(s.torsoPos), b.p.distanceTo(s.headPos)) > B.radius + 0.28) continue;
      b.last.set(who, b.steps);
      this._hit(who, this._d.copy(b.v).normalize(), { heavy: true, wounds: 2 }, B.push, B.up, b);
    }
    if (b.p.y < -4) return true; // over the edge
    const d = this.world.signedDistance(b.p, n), into = b.v.dot(n);
    if (d >= B.radius || into >= 0) return false;
    b.p.addScaledVector(n, B.radius - d);
    if (-into < 0.8) { b.v.addScaledVector(n, -into); return false; } // it rolls
    if (++b.bounces > B.bounces) { this._burst(b); return true; }
    b.v.addScaledVector(n, -into).multiplyScalar(B.grip).addScaledVector(n, Math.max(-B.spring * into, n.y > 0.7 ? B.hop : 0)); // (grip: or it would be gone over the edge of the map)
    b.view.squash = 1; b.view.way.copy(n);
    const at = V().copy(b.p).addScaledVector(n, -B.radius);
    rubberSound('bounce', at, b.bounces);
    this._shock(at, null, B.quake * 0.8, 0.35);
    this.puffs.blast(DUST, 10, at, n, { speed: 5, spread: 0.8, size: 0.5, life: 0.8, drag: 3 });
    if (n.y > 0.7 && at.y < 0.3) {
      this.ruin.dig([{ x: at.x, z: at.z, r: 0.9, depth: 0.22 }]);
      for (let i = 0; i < 7; i++) this.ruin.rock(this._p.set(at.x + (R() - 0.5), 0.2, at.z + (R() - 0.5)), V().set((R() - 0.5) * 6, 2 + R() * 4, (R() - 0.5) * 6), 0.06 + R() * 0.14);
    }
    this._quake(b, at, B.quake, 0.55, false);
    return false;
  }

  // Everyone near `at` is thrown off their feet.
  _quake(b, at, reach, k, burst) {
    const B = G.ball;
    for (const who of this.remotes.targets(b.owner)) {
      const away = V().subVectors(who.state.torsoPos, at), d = away.length();
      if (d > reach || (b.steps - (b.last.get(who) ?? -1e9)) * STEP < (burst ? 0 : 0.7)) continue;
      b.last.set(who, b.steps);
      if (Math.hypot(away.x, away.z) < 0.2) away.copy(b.v);
      this._hit(who, away.normalize(), burst ? { heavy: true, wounds: d < reach / 2 ? 2 : 1 } : { wounds: 1 }, B.push * k * (1 - 0.4 * d / reach), B.up * k, b);
    }
  }

  _burst(b) {
    const B = G.ball, at = b.p.clone(), way = V();
    rubberSound('burst', at);
    this._shock(at, null, B.burst * 1.3, 0.5); this._shock(at, null, 1.6, 0.25);
    this.puffs.blast(AIR, 60, at, UP, { speed: 20, spread: 0.9, size: 0.9, life: 0.5, drag: 2.5, from: 0.4 });
    this.puffs.blast(DUST, 22, at, UP, { speed: 7, spread: 0.8, size: 0.9, life: 1.3, drag: 2.5, from: 0.4 });
    for (const box of [...this.world.boxes]) if (box.breakable && box.distanceToPoint(at) < B.radius + 0.5) this.ruin.shatter(box, way.set((box.min.x + box.max.x) / 2 - at.x, 0, (box.min.z + box.max.z) / 2 - at.z).normalize());
    if (at.y < 1.6) this.ruin.dig([{ x: at.x, z: at.z, r: 2.1, depth: 0.7 }]);
    for (let i = 0; i < 20; i++) this.ruin.rock(this._p.copy(at), V().set((R() - 0.5) * 10, 3 + R() * 6, (R() - 0.5) * 10), 0.08 + R() * 0.2, i % 2 ? null : new THREE.Color(0x12a594)); // (and shreds of rubber)
    this._quake(b, at, B.burst, 1, true);
  }

  // The balls growing over everyone's fists
  _drawHeld(dt) {
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const s = who.state, doing = s.torn || s.orbFlags & 8192 ? 0 : (s.orbFlags >> DOING) & 7, on = doing === 3 || doing === 4;
      let b = this.held.get(who);
      if (!on) { if (b) { b.view.dispose(); this.held.delete(who); } continue; }
      const i = doing - 3, hand = s.hands[i].view || s.hands[i].pos;
      if (!b) { this.held.set(who, b = { view: new Ball(this.scene), size: 0 }); rubberSound('grow', hand); }
      b.size = Math.min(1, b.size + dt / G.ball.charge);
      const r = 0.05 + 0.37 * b.size;
      b.view.mesh.rotation.y += dt * (1 + 3 * b.size);
      b.view.show(this._p.copy(hand).setY(hand.y + 0.06 + r), r * (1 + 0.03 * Math.sin(performance.now() / 60)));
    }
    for (const [who, b] of this.held) if (!who.me && !this.remotes.has(who)) { b.view.dispose(); this.held.delete(who); }
  }

  // Someone else's move (the network layer has checked the numbers).
  receive(kind, o, v, peerId, r) {
    const owner = this.remotes.byPeer(peerId), from = V().fromArray(o), dir = V().fromArray(v).normalize();
    if (r !== 0 && r !== 1) return;
    if (kind === BOUNCER) this._launch(owner, from, dir); else if (owner) this._stretch(kind, owner, r, from, dir);
  }
}
