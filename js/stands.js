import * as THREE from 'three';
import { CONFIG } from './config.js?v=261224.1824.d239';
import { clock, stopClock, stopped } from './clock.js?v=261224.1824.d239';
import { StandView, Cards, Flurry, SUITS, TOLL, JEST, RIM, kit, standTime } from './standmodel.js?v=261224.1824.d239';
import { StopView, Warning } from './timestop.js?v=261224.1824.d239';
import { AIR, DUST, SPARK, Shock } from './fistfx.js?v=261224.1824.d239';
import { touched } from './bite.js?v=261224.1824.d239';
import { standSound, say } from './sfx.js?v=261224.1824.d239';

// Two fighters with a stand: a spirit that floats behind their shoulder and fights for them.
//   Both      Stand Rush: hold a grip and it storms ahead of you and pummels whoever is there.
//   Midnight Toll    Time Stop: hold A or X. Everyone sees and hears it coming, and a wound breaks it off. Then for four seconds only you can move. Whatever your stand hits meanwhile
//                    feels all of it at once when time moves on.
//   Four of a Kind   Cards: a trigger throws the next of four, where that hand points. Spade cuts, heart heals you, diamond
//                    explodes, club knocks the grip out of their hands. All four on one gorilla: that's the end of them.
//                    52 Pickup: hold A or X, and the whole deck flies out around you and comes back.
//
// Which stand someone has and if it's fighting travels in one number at the end of the pose (packStand; the ninja uses the
// same place for smaller numbers). Stopping time, cards and the pickup are messages. As always, every device works out
// what all that does to the gorillas it moves itself.
//
// Stopped time: everyone is frozen (`halted`), and so is the clock that attacks and effects go by (js/clock.js).

export const STOP = 17, CARD = 18, PICKUP = 19; // message kinds; r of a card = its suit
const S = CONFIG.stand, R = Math.random, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, -1);
export const FIGHTERS = ['toll', 'jest'];
// which stand, is it rushing, is something big coming, how many cards are left
export const packStand = (which, rush, wind, cards) => 512 | which | (rush ? 2 : 0) | (wind ? 4 : 0) | cards << 3;
export const readStand = (n) => (n >= 512 ? { which: n & 1, rush: !!(n & 2), wind: !!(n & 4), cards: Math.min(4, (n >> 3) & 7) } : null);
const ease = (dt, k) => 1 - Math.exp(-dt * k);

export class Stands {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; lights: see StopView
  // api: { hurt(who, hit), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, lights, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.rush = 0;             // how long yours has been going, 0: not
    this.tired = 0;            // seconds until it can again
    this.wind = 0;             // 0-1: holding A or X
    this.cooldown = [0, 0];    // of the Time Stop and the Pickup
    this.deal = this._shuffle(); this.wait = 0; this.shuffling = 0;
    this.stops = [];           // { owner, at, start }
    this.cards = []; this.stuck = []; this.pickups = []; this.fx = [];
    this.views = new Map();    // gorilla -> how its stand looks and what it's doing
    this.touch = new Map();    // gorilla here -> Map(attacker -> { t, wounds, last, dir })
    this.loose = new Map();    // gorilla here -> until when no rush gets hold of it: it was just punched away
    this.owed = new Map();     // gorilla here -> what it will feel when time moves on
    this.lives = new WeakMap(); // gorilla -> was it dead?
    this.stopView = new StopView(scene, lights);
    this.deck = new Cards(scene); this.flurry = null;
    this._grip = [false, false]; this._trigger = [true, true]; this._spent = false; this._pulseT = 0; this._tick = 0; this._now = 0;
    this._p = V(); this._d = V(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._m = new THREE.Matrix4();
  }

  get which() { return FIGHTERS.indexOf(this.powers.fighter); }
  get on() { return this.powers.enabled && this.which >= 0; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() {
    const all = []; // (both stands share their shaders, so one ghost will do)
    for (const w of [TOLL, JEST]) { const v = new StandView(this.scene, w, w === TOLL); for (const m of [v.solid, ...v.ghosts]) { m.visible = true; all.push(m); } }
    this.flurry = [TOLL, JEST].map((w) => new Flurry(this.scene, w));
    const one = (o) => { const m = new THREE.InstancedMesh(o.mesh.geometry, o.mesh.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); return m; };
    const v = this.stopView;
    return [...all, ...this.flurry.map(one), one(this.deck), ...[v.dial, ...v.balls, new Warning(this.scene).hide().clock].map((m) => new THREE.Mesh(m.geometry, m.material))];
  }

  // ---------- Who can move ----------
  // Is this gorilla caught in someone's stopped time? Whoever has the same stand can move in it too.
  _caught(who) {
    if (!this.stops.length) return false;
    const s = who.state, mine = who.me ? this.on && this.which === TOLL : readStand(s.stand || 0)?.which === TOLL;
    return !mine && this.stops.some((t) => t.owner !== (who.me ? 'me' : who) && s.torsoPos.distanceTo(t.at) < S.stop.area);
  }

  // Before anybody moves. dt: real time
  halt(dt) {
    const now = performance.now();
    this.stops = this.stops.filter((s) => {
      const o = s.owner, w = o === 'me' ? this.remotes.locals[0] : o, here = o === 'me' || this.remotes.has(o);
      if (now - s.start < S.stop.time * 1000 && here && !w.state.torn && !(w.state.orbFlags & 8192) && w.state.torsoPos.distanceTo(s.at) < S.stop.area) return true;
      this.stopView.end(w.state.torsoPos); standSound('go', w.state.torsoPos); const v = this.views.get(w); if (v) { v.fought = this._now; this._say(v, 'go', 0, 2); } return false;
    });
    const me = this.remotes.locals[0], near = this.stops.find((s) => me.state.torsoPos.distanceTo(s.at) < S.stop.area), was = stopped();
    stopClock(!!near);
    for (const w of this.remotes.locals) {
      const on = this._caught(w);
      if (on === !!w.state.halted) continue;
      w.state.halted = on; w.state.freeze(on);
      if (w.me && on) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 400);
    }
    if (!this.stops.length && this.owed.size) this._settle();
    if (near) { const left = 1 - (now - near.start) / (S.stop.time * 1000), tick = Math.ceil(left * S.stop.time); if (tick !== this._tick) { this._tick = tick; if (tick < S.stop.time) standSound('tick', me.state.headPos); } this._left = left; } else { this._left = null; this._tick = 0; }
    return was;
  }

  // Everything your stand did to them while time stood still
  _settle() {
    for (const [who, list] of this.owed) for (const o of list.values()) {
      if (who.state.torn || o.t < 0.1) continue;
      this.remotes.attacker = o.owner; this.loose.set(who, this._now + 900);
      const e = S.rush.every[TOLL], wounds = Math.min(S.stop.most, Math.max(1, Math.floor(o.t / e))), dead = o.t >= 2 * e && (who.state.gore?.wounds ?? 0) >= 2;
      this._boom(who.state.torsoPos, o.dir, TOLL, 1.3);
      this.api.hurt(who, { heavy: dead, torn: dead, wounds, dir: o.dir, by: o });
      if (!who.state.torn) who.state.knock(o.dir.clone().setY(0).normalize().multiplyScalar(S.rush.push * Math.min(1, 0.4 + o.t / S.rush.kill[TOLL])).setY(S.rush.up));
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 600);
    }
    this.owed.clear();
  }

  // Off to the lobby or the map: nothing goes on.
  clear() {
    this.stops = []; this.owed.clear(); this.touch.clear(); this.loose.clear(); this.cards = []; this.stuck = []; this.pickups = []; stopClock(false);
    for (const w of this.remotes.locals) w.state.halted = false;
    this.rush = this.wind = this.tired = this.shuffling = 0; this.cooldown.fill(0); this.deal = this._shuffle();
  }

  _shuffle() { const a = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------- What you do ----------
  // thumbs: A and X; fp: are you looking through your own eyes?
  update(dt, { thumbs = [false, false], eye, fp = true } = {}) {
    standTime(performance.now() / 1000);
    const p = this.player, can = this.on && !p.helpless, w = this.which, c = this.cooldown;
    for (let i = 0; i < 2; i++) c[i] = Math.max(0, c[i] - dt);
    this.wait = Math.max(0, this.wait - dt); if ((this._pulseT -= dt) <= 0) this._pulseT = 0.07;
    const held = p.hands.map((h, i) => can && h.tracked && !p.lost(i) && h.curl[1] > (this._grip[i] ? 0.45 : 0.65)), thumb = can && thumbs.some((t, i) => t && p.hands[i].tracked && !p.lost(i));
    this._grip = held;
    // Rush
    const grip = held[0] || held[1];
    if (!grip) this._spent = false;
    if (this.rush && (!grip || (this.rush += dt) > S.rush.time)) { this.tired = 0.35 + S.rush.rest[w] * Math.min(1, this.rush / S.rush.time); this.rush = 0; this._spent = grip; }
    else if (!this.rush && grip && !this._spent && !(this.tired > 0)) this.rush = 1e-3;
    if (!this.rush) this.tired -= dt;
    if (this.rush && this._pulseT === 0.07) for (let i = 0; i < 2; i++) if (held[i]) this.api.pulse(i, 0.45, 40);
    // Time Stop or 52 Pickup
    if (!thumb) this._cast = false;
    const M = w === JEST ? S.pickup : S.stop;
    this.wind = thumb && !this._cast && c[w] === 0 && !this.rush && !(w === TOLL && this.stops.some((s) => s.owner === 'me')) ? Math.min(1, this.wind + dt / M.hold) : 0;
    if (this.wind && this._pulseT === 0.07) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.15 + 0.7 * this.wind, 50);
    if (this.wind === 1) {
      this.wind = 0; this._cast = true; c[w] = M.cooldown; const at = p.torsoPos.clone();
      if (w === TOLL) this._stop('me', at); else this._pickup('me', at);
      this.api.send(w === TOLL ? STOP : PICKUP, at.toArray(), [0, 1, 0]);
      for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 500);
    }
    // Cards
    for (let i = 0; i < 2; i++) {
      const t = p.hands[i].curl[0], ready = this._trigger[i];
      if (t < 0.35) this._trigger[i] = true; else if (t > 0.65) this._trigger[i] = false;
      if (can && w === JEST && ready && t > 0.65 && !this.rush && !this.wait && this.deal.length && p.hands[i].tracked && !p.lost(i)) this._throw(i);
    }
    if (!this.deal.length && (this.shuffling -= dt) <= 0) { this.deal = this._shuffle(); if (this.on && w === JEST) { standSound('shuffle', p.headPos); this.api.pulse(1, 0.4, 80); } }
    p.stand = w >= 0 && !p.torn && (this.powers.enabled || this.powers.peace) ? packStand(w, this.rush > 0, this.wind > 0, w === JEST ? this.deal.length : 0) : 0;

    this._rushes(dt); this._fly(); this._pickups();
    this.fx = this.fx.filter((f) => f.update());
    this._draw(dt, eye, fp);
    this.stopView.update(dt, this._left, eye ?? p.headPos);
  }

  _throw(i) {
    const p = this.player, dir = p.pointing(i, V()), at = (p.hands[i].view ?? p.hands[i].pos).clone().addScaledVector(dir, 0.12), suit = this.deal.shift();
    this.wait = S.card.between; if (!this.deal.length) this.shuffling = S.card.shuffle;
    this._card('me', at, dir, suit); this.api.pulse(i, 0.7, 60);
    this.api.send(CARD, at.toArray(), dir.toArray(), suit);
  }

  // Someone else's (the network layer has checked the numbers)
  receive(kind, o, v, peerId, r = 0) {
    const owner = this.remotes.byPeer(peerId), at = V().fromArray(o);
    if (!owner) return;
    if (kind === STOP) this._stop(owner, at);
    if (kind === PICKUP && this.pickups.length < 6) this._pickup(owner, at);
    if (kind === CARD && this.cards.length < 40 && Number.isInteger(r) && r >= 0 && r < 4) this._card(owner, at, V().fromArray(v).normalize(), r);
  }

  _stop(owner, at) {
    this.stops = this.stops.filter((s) => s.owner !== owner); this.stops.push({ owner, at, start: performance.now() });
    this.stopView.start(at); standSound('stop', at);
    const v = this._viewOf(owner); if (v) { v.windT = 0; v.broke = 0; this._say(v, 'stop', 0, 3); }
  }

  // ---------- The rush ----------
  // The stand of anyone here who's rushing: { who, dir, from }. Nobody can keep it up longer than it lasts.
  _rushes(dt) {
    const me = this.remotes.locals[0]; this._now += dt * 1000; // (the game's own time: a slow moment doesn't end a rush)
    for (const who of [me, ...this.remotes.players.values()]) {
      const s = who.state, n = readStand((who.me ? this.player.stand : s.stand) || 0), v = this._view(who, n);
      if (!v) continue;
      const alive = !s.torn && !(s.orbFlags & 8192), dir = v.dir.copy(FWD).applyQuaternion(s.headQuat), owner = who.me ? 'me' : who;
      v.breath = Math.min(S.rush.time + 0.6, v.breath + (n.rush ? -dt : dt * (S.rush.time + 0.6) / S.rush.rest[n.which]));
      v.rushing = n.rush && alive && v.breath > 0 && !this._caught(who) && !this.powers.peace;
      this._windUp(v, n, s, dt, alive);
      if (v.rushing) {
        v.fought = this._now; if (!v.was) { standSound('cry', s.headPos, n.which); this._say(v, 'rush', 5); }
        if ((v.hitT -= dt) <= 0) { v.hitT = 0.085; this._punches(v, s, dir, n.which); }
        for (const t of this.remotes.targets(owner)) {
          const d = this._d.subVectors(t.state.torsoPos, s.headPos), z = d.dot(dir);
          if (z < -0.2 || z > S.rush.reach || Math.min(d.addScaledVector(dir, -z).length(), this._d.subVectors(t.state.headPos, s.headPos).addScaledVector(dir, -z).length()) > S.rush.wide) continue;
          this._struck(t, owner, who, dt, dir, n.which);
        }
      }
      if (v.was && !v.rushing) this._finish(owner, n.which); // the last punch
      v.was = v.rushing;
    }
    this._deaths();
    for (const w of this.loose.keys()) if (!this.remotes.locals.includes(w)) this.loose.delete(w);
    for (const [who, m] of this.touch) { if (!this.remotes.locals.includes(who) || who.state.torn) this.touch.delete(who); else for (const [o, t] of m) if (this._now - t.last > 1500) m.delete(o); }
  }

  _struck(who, owner, by, dt, dir, which) {
    if (!who.state.halted && this.loose.get(who) > this._now) return;
    const into = who.state.halted ? this.owed : this.touch; let m = into.get(who); if (!m) into.set(who, m = new Map());
    let t = m.get(owner); if (!t) m.set(owner, t = { owner, t: 0, wounds: 0, dir: dir.clone() });
    t.t += dt; t.dir.copy(dir); t.last = this._now;
    if (who.me && this._pulseT === 0.07) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.7, 50);
    if (into === this.owed) return; // (they'll feel it later)
    if (t.t >= S.rush.kill[which]) { this._blow(who, t, which); return; }
    if (t.t >= (t.wounds + 1) * S.rush.every[which]) { t.wounds++; this.api.hurt(who, { wounds: 1, dir, by: t, limb: 0.12 }); }
    // The punches keep them where the stand is.
    const s = who.state, to = this._d.copy(by.state.headPos).addScaledVector(dir, 1.55).sub(s.torsoPos).setY(0);
    if (!s.torn && !s.frozen) s.drag(to.multiplyScalar(4).clampLength(0, 5).setY(Math.max(-1, s.velocity.y * 0.5)));
  }

  // Holding A or X, as everyone sees and hears it. With Midnight Toll it's a warning: a clock that strikes when time stops.
  _windUp(v, n, s, dt, alive) {
    const on = n.wind && alive, was = v.windT, toll = n.which === TOLL;
    if (v.broke && (v.broke -= dt) <= 0) { v.broke = 0; standSound('broken', s.headPos); this._say(v, 'broken', 0, 2); } // it ended, and time didn't stop
    if (!on) { if (was > 0.3 && toll) v.broke = 0.35; v.windT = 0; return; }
    v.windT = was + dt; v.broke = 0; if (!was) { if (toll) this._say(v, 'wind', 0, 1); else standSound('wind', s.headPos, JEST); }
    if (!toll) return;
    // Faster and faster, for everyone on the map as loud as if it were near
    const beat = (t) => Math.floor(11 * Math.pow(Math.min(1, t / S.stop.hold), 1.5) + 1e-6), b = beat(v.windT);
    if (!was || b !== beat(was)) { const me = this.player.headPos, d = this._d.subVectors(s.headPos, me); standSound('warn', d.clampLength(0, 2.5).add(me), v.windT / S.stop.hold); if (n.which === TOLL && s !== this.player) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.15 + 0.35 * v.windT / S.stop.hold, 40); }
  }
  _warn(who, v, s, eye) {
    if (!v.windT || v.stand.which !== TOLL) { v.warn?.hide(); return; }
    (v.warn ??= new Warning(this.scene)).show(Math.min(1, v.windT / S.stop.hold), s, eye ?? this.player.headPos, this.player.headQuat, !!who.me);
  }

  // You got hurt: that breaks off a Time Stop you were still winding up.
  flinch() {
    if (!this.wind || this.which !== TOLL) return;
    this.wind = 0; this._cast = true; this.cooldown[TOLL] = S.stop.broken; for (let i = 0; i < 2; i++) this.api.pulse(i, 0.8, 250);
  }

  // Did someone just die to a stand? Its last words are for them.
  _deaths() {
    for (const who of [...this.remotes.locals, ...this.remotes.others()]) {
      const s = who.state, dead = !!(s.torn || s.orbFlags & 8192), was = this.lives.get(who); this.lives.set(who, dead);
      if (!dead || was !== false) continue;
      for (const [o, v] of this.views) if (o !== who && this._now - v.fought < 900 && o.state.torsoPos.distanceTo(s.torsoPos) < 7) { this._say(v, 'kill', 3, 2); break; }
    }
  }

  // Lets a stand speak. rest: seconds before it says this again; weight: heavier words cut off lighter ones
  _say(v, what, rest = 0, weight = 0) {
    const now = performance.now(); if (!v || now < (v.said[what] ?? 0) || (v.talk && now < v.talk.until && v.talk.weight >= weight)) return;
    v.talk?.stop(); v.said[what] = now + rest * 1000; v.words = what;
    v.talk = say(v.stand.which, what, v.at); if (v.talk) v.talk.weight = weight;
  }

  _finish(owner, which) { for (const [who, m] of this.touch) { const t = m.get(owner); if (t && this._now - t.last < 250 && t.t >= S.rush.finish && !who.state.torn) this._blow(who, t, which); else m.delete(owner); } }

  // The punch that ends it
  _blow(who, t, which) {
    const s = who.state, dead = t.t >= S.rush.kill[which];
    this.touch.get(who)?.delete(t.owner); this.loose.set(who, this._now + 900); this.remotes.attacker = t.owner;
    this._boom(s.torsoPos, t.dir, which, 1);
    this.api.hurt(who, { heavy: true, wounds: 1, torn: dead, dir: t.dir, by: t });
    if (!s.torn) s.knock(t.dir.clone().setY(0).normalize().multiplyScalar(S.rush.push * Math.min(1, 0.5 + t.t / S.rush.kill[which])).setY(S.rush.up));
    if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 500);
  }

  _boom(at, dir, which, k) {
    if (this.fx.length < 24) { this.fx.push(new Shock(this.scene, at.clone(), dir.clone().normalize(), 3 * k, 0.4, RIM[which]), new Shock(this.scene, at.clone(), null, 1.6 * k, 0.35, 0xffffff)); }
    this.puffs.blast(SPARK, 26, at, dir, { speed: 9, spread: 0.6, size: 0.02, life: 0.5, drag: 2 }); this.puffs.blast(AIR, 14, at, dir, { speed: 12, spread: 0.4, size: 0.5, life: 0.4 });
    standSound('blow', at, which);
  }

  // What the rush looks like, and what it does to blocks
  _punches(v, s, dir, which) {
    const n = which === JEST ? 4 : 3, right = this._p.set(1, 0, 0).applyQuaternion(s.headQuat).clone(), up = V().crossVectors(right, dir);
    for (let i = 0; i < n; i++) { const a = R() * 6.283, r = 0.1 + 0.42 * Math.sqrt(R()); v.fists.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.9 - 0.12, z: 1.0 + R() * 0.7, t: 0, turn: R() * 6.283 }); }
    const at = s.headPos.clone().addScaledVector(dir, 1.6).addScaledVector(right, (R() - 0.5) * 0.7).addScaledVector(up, (R() - 0.5) * 0.7 - 0.1);
    const hit = [...this.remotes.locals, ...this.remotes.others()].some((w) => w.state !== s && !w.state.torn && w.state.torsoPos.distanceTo(at) < 1.1);
    standSound(hit ? 'hit' : 'swish', at, which);
    if (hit) { this.puffs.blast(SPARK, 4, at, dir, { speed: 5, spread: 0.8, size: 0.012, life: 0.25 }); if (this.fx.length < 14 && !stopped()) this.fx.push(new Shock(this.scene, at, null, 0.35, 0.16, RIM[which])); }
    if ((v.drill = (v.drill + 1) % 5) || stopped()) return;
    for (const b of this.world.near(at)) if (b.breakable && b.distanceToPoint(at) < 0.35) { const q = b.clampPoint(at, V()); this.ruin.carver.drill(b, q, dir, 0.16); this.puffs.blast(DUST, 5, q, dir.clone().negate(), { speed: 2.5, spread: 0.6, size: 0.3, life: 0.7 }); break; }
  }

  // ---------- Cards ----------
  _card(owner, at, dir, suit) { this.cards.push({ owner, o: at, dir, suit, start: clock(), dist: 0, spin: R() * 6.283 }); standSound('throw', at); }

  _fly() {
    const now = clock(), C = S.card, at = V();
    this.cards = this.cards.filter((c) => {
      const t = (now - c.start) / 1000, to = Math.min(t, C.fly) * C.speed;
      while (c.dist < to) {
        c.dist = Math.min(to, c.dist + 0.12); at.copy(c.o).addScaledVector(c.dir, c.dist);
        const mine = this.remotes.targets(c.owner);
        for (const who of [...mine, ...this.remotes.others()]) {
          if (who === c.owner || who.state.torn || who.state.orbFlags & 8192 || who.state.vanished) continue;
          const on = touched(who.avatar, at, C.radius);
          if (on) { this._cardHit(c, who, on, at, mine); return false; }
        }
        if (this.world.signedDistance(at) < 0.03) {
          if (c.suit === 2) this._diamond(c, at); else { standSound('stick', at); this.stuck.push({ at: at.clone(), dir: c.dir.clone(), spin: c.spin, suit: c.suit, start: now }); if (this.stuck.length > 60) this.stuck.shift(); }
          return false;
        }
      }
      return t < C.fly;
    });
    this.stuck = this.stuck.filter((c) => now - c.start < C.stay * 1000);
  }

  _cardHit(c, who, on, at, mine) {
    const C = S.card, s = who.state, dir = c.dir, here = mine.includes(who), now = clock();
    standSound(['cut', 'heart', 'cut', 'club'][c.suit], at);
    this.puffs.blast(SPARK, 8, at, dir, { speed: 4, spread: 0.8, size: 0.014, life: 0.35 });
    if (c.suit === 1) { if (c.owner === 'me') for (let i = 0; i < C.heal; i++) this._heal(); this._say(this._viewOf(c.owner), 'heart', 8); }
    // One of every suit within a while, from the same player. (Everyone counts along, for what the stand says.)
    {
      const suits = who.suits ??= new Map(), all = (suits.get(c.owner) ?? []).filter((h) => now - h.t < C.four * 1000 && h.suit !== c.suit); all.push({ suit: c.suit, t: now }); suits.set(c.owner, all);
      const four = all.length === 4; if (four) { suits.delete(c.owner); standSound('four', at); this._say(this._viewOf(c.owner), 'four', 0, 3); }
      if (here) this.remotes.attacker = c.owner;
      if (!here) { if (c.suit === 2) this._diamond(c, at, who); return; }
      if (four) { this._boom(at, dir, JEST, 1.3); this.api.hurt(who, { heavy: true, torn: true, dir, by: c }); }
      else if (c.suit === 0) this.api.hurt(who, on.arm !== undefined ? { arm: on, limb: 0, dir, by: c } : { wounds: 2, dir, by: c });
      else this.api.hurt(who, { wounds: 1, limb: 0.1, dir, by: c });
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.9, 120);
      if (c.suit === 3 && !s.torn && !s.frozen) { s.knock(s.velocity.clone().addScaledVector(dir, 1.5).setY(2)); s.knockT = C.stun; }
    }
    if (c.suit === 2) this._diamond(c, at, who);
  }

  _heal() {
    const g = this.player.gore; if (!g || g.torn) return;
    if (g.holes.length) g.holes.pop(); else if (g.arms[0] + g.arms[1] > 0) g.arms = [0, 0]; else if (g.wounds) g.wounds--; else return;
    standSound('heal', this.player.torsoPos); for (let i = 0; i < 2; i++) this.api.pulse(i, 0.5, 200);
  }

  _diamond(c, at, already = null) {
    const C = S.card, k = C.blast; standSound('burst', at);
    if (this.fx.length < 24) this.fx.push(new Shock(this.scene, at.clone(), null, k, 0.35, RIM[JEST]));
    this.puffs.blast(SPARK, 24, at, UP, { speed: 7, spread: 1, size: 0.02, life: 0.5 }); this.puffs.blast(DUST, 8, at, UP, { speed: 3, spread: 1, size: 0.4, life: 0.8 });
    for (const b of [...this.world.near(at)]) if (b.breakable && b.distanceToPoint(at) < 0.1) this.ruin.carver.drill(b, at.clone(), c.dir, 0.3);
    for (const who of this.remotes.targets(c.owner)) {
      const s = who.state, d = this._d.subVectors(s.torsoPos, at), far = d.length();
      if (who !== already) { if (far > k) continue; this.api.hurt(who, { wounds: 1, dir: far > 0.05 ? d.clone().normalize() : c.dir, by: c }); }
      if (!s.torn) s.knock((far > 0.05 && who !== already ? d.clone() : c.dir.clone()).setY(0).normalize().multiplyScalar(C.push).setY(5));
    }
  }

  // ---------- 52 Pickup ----------
  _pickup(owner, at) { this.pickups.push({ owner, at, start: clock(), hit: [new Set(), new Set()], r: 0 }); standSound('pickup', at); this._say(this._viewOf(owner), 'pickup', 0, 2); }
  _spread(t) { const P = S.pickup, f = t < P.out ? 1 - (1 - t / P.out) ** 3 : t < P.out + P.wait ? 1 : 1 - Math.min(1, (t - P.out - P.wait) / P.back) ** 2; return 0.3 + (P.reach - 0.3) * f; }
  _pickups() {
    const P = S.pickup, now = clock();
    this.pickups = this.pickups.filter((q) => {
      const t = (now - q.start) / 1000, was = q.r, back = t > P.out + P.wait ? 1 : 0; q.r = this._spread(t);
      for (const who of this.remotes.targets(q.owner)) {
        const s = who.state, d = this._d.subVectors(s.torsoPos, q.at), h = d.y, far = Math.hypot(d.x, d.z);
        if (q.hit[back].has(who) || Math.abs(h) > 2 || far < Math.min(was, q.r) - 0.3 || far > Math.max(was, q.r) + 0.3) continue;
        q.hit[back].add(who); const dir = d.setY(0).lengthSq() > 0.01 ? d.clone().normalize() : new THREE.Vector3(0, 0, 1);
        standSound('cut', s.torsoPos); this.api.hurt(who, { wounds: back ? 2 : 1, heavy: !!back, dir, by: q.hit[back] });
        if (!s.torn) s.knock(dir.clone().multiplyScalar(back ? -P.push * 0.5 : P.push).setY(4));
        if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 200);
      }
      return t < P.out + P.wait + P.back;
    });
  }

  // ---------- What everyone sees ----------
  // Keeps one view for every stand there is. n: see readStand
  _view(who, n) {
    let v = this.views.get(who);
    if (v && n && v.stand.which !== n.which) { this._drop(who); v = null; }
    if (!v) { if (!n) return null; this.views.set(who, v = { stand: new StandView(this.scene, n.which, !!who.me), here: 0, rush: 0, cast: 0, fists: [], breath: S.rush.time, dir: V(), at: V(), yaw: 0, hitT: 0, drill: 0, fresh: true, windT: 0, broke: 0, fought: -1e9, said: {}, talk: null, warn: null }); }
    v.n = n; return n ? v : null;
  }
  _drop(who) { const v = this.views.get(who); v?.stand.dispose(); v?.warn?.dispose(); v?.talk?.stop(); this.views.delete(who); }
  _viewOf(owner) { return this.views.get(owner === 'me' ? this.remotes.locals[0] : owner); }

  _draw(dt, eye, fp) {
    this.deck.begin(); for (const f of this.flurry ?? []) f.begin();
    const me = this.remotes.locals[0], q = this._q, e = this._e;
    for (const [who, v] of this.views) {
      if (!who.me && !this.remotes.has(who)) { this._drop(who); continue; }
      const s = who.state, n = v.n, up = !!n && !s.torn && !(s.orbFlags & 8192), step = this._caught(who) ? 0 : dt, was = v.here;
      v.here = Math.max(0, Math.min(1, v.here + dt * (up ? 2.2 : -4)));
      if (up && !was) { v.fresh = true; standSound('summon', s.torsoPos, v.stand.which); this._say(v, 'summon', 20); }
      if (!v.here) { v.stand.show(0, 1); v.warn?.hide(); if (!n) this._drop(who); continue; }
      v.rush += ((v.rushing ? 1 : 0) - v.rush) * ease(step, v.rushing ? 16 : 7); v.cast += ((n?.wind || this.stops.some((t) => t.owner === (who.me ? 'me' : who) && performance.now() - t.start < 700) ? 1 : 0) - v.cast) * ease(step, 9);
      // It floats behind your shoulder and turns after you a little late; to fight, it's suddenly in front, to one side so you can see past it.
      e.setFromQuaternion(s.headQuat, 'YXZ'); const pitch = Math.max(-0.9, Math.min(0.9, e.x));
      let turn = ((e.y - v.yaw + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI; if (v.fresh) turn = v.yaw = e.y; else v.yaw += (v.rush > 0.05 ? turn : Math.sign(turn) * Math.max(0, Math.abs(turn) - 0.75)) * ease(step, 5 + 30 * v.rush); // (look aside and there it is)
      const to = this._p.set(0.95, 0.55 - 0.25 * v.rush, 0.3).applyAxisAngle(UP, v.yaw).add(s.torsoPos).lerp(this._d.set(0.5, -0.12, -0.72).applyQuaternion(s.headQuat).add(s.headPos), v.rush);
      to.y = Math.max(to.y, 0.75); // (its tail stays out of the ground)
      if (v.fresh || v.at.distanceTo(to) > 4) { v.at.copy(to); v.fresh = false; } else v.at.lerp(to, ease(step, 7 + 22 * v.rush));
      v.talk?.move(v.at); this._warn(who, v, s, eye);
      const g = v.stand.group; g.position.copy(v.at); g.quaternion.setFromEuler(e.set(pitch * 0.55 * v.rush, v.yaw, 0, 'YXZ')); g.updateMatrixWorld(true);
      // Where the punches go: straight ahead of its owner's eyes
      const aim = g.worldToLocal(this._d.copy(FWD).applyQuaternion(s.headQuat).multiplyScalar(1.55).add(s.headPos).add(new THREE.Vector3(0, -0.15, 0)));
      v.stand.animate(step, v.rush > v.cast ? 'rush' : v.cast > 0.01 ? 'cast' : 'idle', Math.max(v.rush, v.cast), pitch - pitch * 0.55 * v.rush, aim.clone());
      const own = who.me && fp;
      v.stand.show(v.here, own && (v.rushing || v.rush > 0.12 || n?.wind || v.cast > 0.12) ? 0 : 1, !who.me && eye && v.at.distanceTo(eye) > 5);
      g.updateMatrixWorld(true);
      // Fists that come too fast to see
      const F = this.flurry?.[v.stand.which];
      v.fists = v.fists.filter((f) => { f.t += step; const k = f.t / 0.17; if (k >= 1) return false; if (F) { q.copy(s.headQuat); const at = this._p.set(f.x, f.y, -(0.7 + (f.z - 0.4) * k)).applyQuaternion(q).add(s.headPos); F.put(at, q.multiply(TURN.setFromAxisAngle(FWD, f.turn)), 1.35, (own ? 0.2 : 0.75) * Math.sin(k * Math.PI), 1.6); } return true; });
      if (v.stand.which === JEST) this._hand(who, v, n, own);
    }
    // Flying, stuck, and all 52
    const now = clock(), lay = (dir, spin, flat) => { const m = this._m, z = this._d.copy(dir).cross(UP); if (z.lengthSq() < 1e-4) z.set(1, 0, 0); z.normalize(); m.makeBasis(z, V().copy(dir), V().crossVectors(z, dir)); q.setFromRotationMatrix(m); if (flat) q.premultiply(TURN.setFromAxisAngle(V().crossVectors(z, dir), spin)); return q; };
    for (const c of this.cards) this.deck.put(this._p.copy(c.o).addScaledVector(c.dir, c.dist), lay(c.dir, c.spin + (now - c.start) * 0.03, true), 1.7, c.suit);
    for (const c of this.stuck) { const k = Math.min(1, (S.card.stay - (now - c.start) / 1000) * 2); this.deck.put(c.at, lay(c.dir, 0, false), 1.7 * Math.max(0.01, k), c.suit); }
    for (const c of this.pickups) { const t = (now - c.start) / 1000; for (let i = 0; i < S.pickup.cards; i++) { const a = i * 2.399 + t * 4.2, y = (i % 13) / 12 * 1.9 - 0.75; this.deck.put(this._p.set(c.at.x + Math.sin(a) * c.r, Math.max(0.12, c.at.y + y + 0.1 * Math.sin(t * 9 + i)), c.at.z + Math.cos(a) * c.r), q.setFromEuler(e.set(t * 11 + i, a + 1.57, t * 7 + i * 2, 'YXZ')), 2.1, i % 4); } }
    this.deck.end(); for (const f of this.flurry ?? []) f.end();
  }

  // The four cards. Others see them fanned out over the jester; you see yours over your right hand, the next one raised.
  _hand(who, v, n, own) {
    const k = n?.cards ?? 0, q = this._q, t = performance.now() / 1000; if (!k || (this.powers.peace && own) || v.here < 1) return;
    const up = V(), at = V(), base = new THREE.Quaternion();
    if (own) { const h = this.player.hands[this.player.lost(1) ? 0 : 1]; if (!h.tracked || v.rushing || this.player.vanished) return; at.copy(h.view ?? h.pos); at.y += 0.13; base.copy(this.player.headQuat); } else { at.set(0, 0.62, 0.1).applyMatrix4(v.stand.group.matrixWorld); base.copy(v.stand.group.quaternion); }
    const size = own ? 0.42 : 1.1, wide = own ? 0.024 : 0.17;
    for (let i = 0; i < k; i++) {
      const a = (i - (k - 1) / 2), next = own && i === 0;
      up.set(own ? a * wide : a * wide * 1.6, (own ? 0 : 0.05 * Math.sin(t * 2 + i)) - Math.abs(a) * wide * 0.25 + (next ? 0.018 : 0), own ? i * -0.001 : 0).applyQuaternion(base).add(at);
      q.copy(base); if (!own) q.multiply(TURN.setFromAxisAngle(UP, Math.PI)); q.multiply(TURN.setFromAxisAngle(FWD, (own ? 1 : -1) * a * 0.16)); // (their faces towards whoever looks from in front)
      this.deck.put(up, q, size * (next ? 1.3 : 1), own ? this.deal[i] : i);
    }
  }
}
const TURN = new THREE.Quaternion();
