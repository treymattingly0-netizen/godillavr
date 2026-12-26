import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0233.b5f9';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { ROSTER, KIT, SLOTS, CHARGING, MODE, TIRED, GUARD, TRICK, indexOf, packKit, readKit, packWear, readWear, sizeOf, moveOf } from './roster.js?v=261226.0233.b5f9';
import { Glow, Brief, Spikes, ARC, WAVE, BEAM, BALL, STORM, WHIP, SHELL } from './kitfx.js?v=261226.0233.b5f9';
import { Gear, gearSamples } from './gear.js?v=261226.0233.b5f9';
import { Shock, FIRE, DUST, SMOKE, SPARK, AIR } from './fistfx.js?v=261226.0233.b5f9';
import { readNinja } from './ninja.js?v=261226.0233.b5f9';
import { readStand } from './stands.js?v=261226.0233.b5f9';
import { kitSound } from './sfx.js?v=261226.0233.b5f9';

// Does what js/roster.js says. Like the other fighters' moves each is one message (KIT + which of the three), every device
// works out the same, and applies it only to the gorillas it moves itself. Who's which fighter, and whether they're
// filling up, changed or worn out, is in one extra number of the pose (packKit), so everybody sees it coming.

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1), R = Math.random, SWING = CONFIG.king.slash;
const SHAPES = {};
const shape = (look) => SHAPES[look] ??= { rock: () => new THREE.IcosahedronGeometry(1, 0), shard: () => new THREE.OctahedronGeometry(1).scale(0.5, 0.5, 2.4), rocket: () => new THREE.CylinderGeometry(0.2, 0.9, 3, 8).rotateX(-Math.PI / 2), salt: () => new THREE.BoxGeometry(0.5, 0.5, 0.5) }[look]();

export class Arsenal {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; ruin: digs and shatters
  // api: { hurt(who, hit) -> false if it bounced off, attacked(who, by), tally(who, what), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.cool = ROSTER.map(() => [0, 0, 0]); // (of every fighter: changing back and forth doesn't help)
    this.charge = 0; this.mode = 0; this.tired = 0; this.guardT = 0; this.armorT = 0;
    this.was = -1;           // the fighter you were last frame
    this.felt = new Map();   // fighter who hit you -> { n, until } (for who gets used to it)
    this.bolts = []; this.beams = []; this.storms = []; this.runs = []; this.fx = [];
    this.looks = new Map();  // gorilla -> { gear, doing, shell }
    this.recent = [];        // for wayAt
    this.thirds = new WeakMap(); // gorilla here -> weak punches it has taken
    this.cancels = [];       // (at, reach): other flying things a blade can cut away (set by main.js)
    this.counts = [0, 0, 0]; this.since = [99, 99, 99]; this.still = 0; this.stored = 0; this.ready = false; // (for the tricks in js/roster.js)
    this._s = [0, 1].map(() => ({ last: V(), v: V(), path: V(), peak: 0, ready: false, known: false, still: 0 }));
    this._held = [false, false]; this._trigger = [true, true]; this._spent = false; this._pulseT = 0; this._drag = null;
    this._p = V(); this._q = V(); this._d = V(); this._n = V();
  }

  get i() { return this.powers.enabled ? indexOf(this.powers.fighter) : -1; }
  get on() { return this.i >= 0; }
  get doing() { return this.mode > 0 ? MODE : this.guardT > 0 ? GUARD : this.charge > 0 ? CHARGING : this.tired > 0 ? TIRED : 0; }
  // Seconds until this fighter gets up again after dying, or null for the usual
  get again() { return ROSTER[this.i]?.again ?? null; }

  samples() {
    const all = [ARC, WAVE, BEAM, BALL, STORM, WHIP, SHELL].map((k) => new Glow(this.scene, k, 0xffffff).mesh), s = new Spikes(this.scene, V(), 1, 0xffffff, false);
    return [...all, s.mesh, ...gearSamples(), new THREE.Mesh(shape('rock'), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.5 }))];
  }

  // input: what the hands do in the play space. thumbs: A / X held
  // All that's in flight is gone (js/rewind.js)
  undo() { for (const b of [...this.bolts, ...this.beams, ...this.storms]) { b.view.dispose(); b.glow?.dispose(); } this.bolts = []; this.beams = []; this.storms = []; this.runs = []; }

  update(dt, input, { desktop = false, thumbs = [false, false] } = {}) {
    const i = this.i, p = this.player, f = ROSTER[i], g = p.gore;
    if (i !== this.was) { this.was = i; this.mode = this.tired = this.charge = this.guardT = 0; this._drag = null; this.felt.clear(); this.counts.fill(0); this.since.fill(99); this.stored = this.still = 0; this.ready = false; }
    if (p.torn) { this.mode = this.charge = this.guardT = 0; this._drag = null; if (f?.id === 'retry') this.store(); } // (he remembers what happened)
    if (dt > 0) { this._time(dt, f, g); this._tricks(dt, f); }
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.08;
    if (dt > 0) this._gestures(dt, input, desktop, thumbs, i, f);
    p.boost = !f ? 1 : this.mode > 0 ? f.special.boost ?? f.boost : this.tired > 0 ? 0.5 : f.boost;
    p.kit = p.torn || !this.powers.enabled ? 0 : f ? packKit(i, this.doing) : packWear(this.powers.fighter);
    if (this._drag && dt > 0) {
      const d = this._drag; d.t -= dt;
      if (p.helpless || d.t <= 0 || (d.to && d.to.distanceTo(p.headPos) < 1.3)) { this._drag = null; if (!p.helpless) p.knock(d.v.clone().multiplyScalar(d.to ? 0.45 : 0.3)); } else p.drag(d.v);
    }
    this._fly(dt); this._shine(dt);
    this.fx = this.fx.filter((x) => x.update());
    this._dress(dt);
  }

  // Growing and shrinking. Before you're moved and drawn, so your body, hands and eyes always fit together.
  grow(dt) {
    const p = this.player, i = this.i, want = i >= 0 ? sizeOf({ i, doing: this.doing }) : 1, step = dt * 3.2;
    if (p.size !== want && !p.helpless) p.setSize(Math.abs(want - p.size) <= step ? want : p.size + Math.sign(want - p.size) * step);
    this.remotes.locals[0].avatar.size = p.size;
  }

  _time(dt, f, g) {
    this.cool.forEach((c, k) => { for (let s = 0; s < 3; s++) { const was = c[s]; c[s] = Math.max(0, was - dt * (s === 2 && ROSTER[k].rage && g?.wounds > 0 ? ROSTER[k].rage : 1)); if (was > 0 && !c[s] && s && k === this.i) for (let h = 0; h < 2; h++) this.api.pulse(h, s === 2 ? 0.5 : 0.2, s === 2 ? 180 : 40); } });
    this.tired = Math.max(0, this.tired - dt); this.armorT = Math.max(0, this.armorT - dt); this.guardT = Math.max(0, this.guardT - dt);
    if (this.mode > 0 && (this.mode -= dt) <= 0) this._endMode(f);
    if (f?.heal && g && !g.torn && g.wounds > 0) g.healT -= dt * (f.heal - 1);
  }

  // ---------- Tricks: what makes one of your moves better for a moment ----------
  store() { this.stored = ROSTER[this.i]?.trick?.need ?? 0; }
  // Would this move get it now?
  _trick(f, slot) {
    const t = f?.trick, g = this.player.gore, w = g?.wounds ?? 0; if (!t || t.slot !== slot) return false;
    switch (t.when) {
      case 'fast': return this.mode === 0 && this.player.velocity.length() >= t.need;
      case 'air': return this.world.signedDistance(this.player.torsoPos) > t.need;
      case 'still': return this.still >= t.need;
      case 'third': return this.counts[slot] % t.need === t.need - 1;
      case 'hurt': return w >= t.need;
      case 'whole': return !w;
      case 'after': return this.since[1] < t.need;
      case 'stored': return this.stored > 0;
      case 'adapted': { const now = clock(); for (const a of this.felt.values()) if (a.n >= f.adapt && a.until > now) return true; return false; }
    }
    return false;
  }
  _tricks(dt, f) {
    const p = this.player, was = this.ready;
    for (let s = 0; s < 3; s++) { this.since[s] += dt; if (this.since[s] > 6) this.counts[s] = 0; }
    this.stored = Math.max(0, this.stored - (p.torn ? 0 : dt));
    this.still = p.velocity.length() < 0.6 ? this.still + dt : 0;
    this.ready = !p.torn && this._trick(f, f?.trick?.slot);
    if (!this.ready) return;
    if (!was) for (let k = 0; k < 2; k++) this.api.pulse(k, 0.35, 70); // (you feel it)
    if (R() < dt * 9) { const h = p.hands[R() < 0.5 ? 0 : 1]; if (h.tracked) { const at = h.view ?? h.pos; this.puffs.add(SPARK, at.x + (R() - 0.5) * 0.12, at.y, at.z + (R() - 0.5) * 0.12, (R() - 0.5) * 0.8, 1 + R(), (R() - 0.5) * 0.8, 0.007, 0.4, 0.5); } }
  }

  _endMode(f) {
    this.mode = 0; const s = f?.special, g = this.player.gore; if (!s) return;
    kitSound('down', this.player.torsoPos);
    if (s.cost && g && !g.torn) { g.wounds = Math.min(3, g.wounds + s.cost); g.healT = CONFIG.gore.heal; }
    if (s.size) this.tired = 3;
  }

  // ---------- What you do ----------
  _gestures(dt, input, desktop, thumbs, i, f) {
    const p = this.player, can = !!f && !p.helpless && !(p.iced > clock()), cool = this.cool[i], held = p.hands.map((h, k) => can && h.tracked && !p.lost(k) && h.curl[1] > 0.65);
    // Swing
    for (let k = 0; k < 2; k++) {
      const s = this._s[k], local = input.hands[k];
      if (desktop) { if (this._held[k] && !held[k] && can && !cool[0]) this._fire(i, 0, k, (R() - 0.5) * 1.6); continue; } // (on a computer: letting go of the key)
      if (!local) { s.known = false; continue; }
      if (s.known) s.v.subVectors(local, s.last).divideScalar(Math.max(dt, 1e-3));
      s.last.copy(local); s.known = true;
      const speed = s.v.length();
      s.still = speed < SWING.slow ? s.still + dt : 0;
      if (s.still > 0 && s.still < 0.03) continue;
      if (s.still) { s.ready = true; s.path.set(0, 0, 0); s.peak = 0; continue; }
      s.path.addScaledVector(s.v, dt); s.peak = Math.max(s.peak, speed);
      if (!s.ready || !held[k] || p.hands[k].touching || cool[0] || s.peak < SWING.fast || s.path.length() < SWING.swing) continue;
      const way = this._d.copy(s.path).normalize(), right = this._p.set(1, 0, 0).applyQuaternion(input.headQuat), look = this._q.set(0, 0, -1).applyQuaternion(input.headQuat);
      if (way.dot(look) < -0.6) continue; // (pulling your arm back)
      s.ready = false; this._fire(i, 0, k, Math.atan2(way.dot(right.clone().cross(look)), way.dot(right)));
    }
    this._held = held;
    // Shot
    for (let k = 0; k < 2; k++) {
      const t = p.hands[k].curl[0], ready = this._trigger[k];
      if (t < 0.35) this._trigger[k] = true; else if (t > 0.65) this._trigger[k] = false;
      if (can && ready && t > 0.65 && !held[k] && p.hands[k].tracked && !p.lost(k) && !cool[1]) this._fire(i, 1, k);
    }
    // Special
    const k = [1, 0].find((h) => can && thumbs[h] && p.hands[h].tracked && !p.lost(h)) ?? -1;
    if (k < 0) this._spent = false;
    if (k < 0 || this._spent || cool[2] || this.mode > 0 || this.tired > 0 || this.guardT > 0) { this.charge = 0; return; }
    this.charge = Math.min(1, this.charge + dt / f.special.hold);
    if (this._pulseT === 0.08) for (let h = 0; h < 2; h++) this.api.pulse(h, 0.1 + 0.7 * this.charge, 60);
    if (this.charge === 1) { this.charge = 0; this._spent = true; for (let h = 0; h < 2; h++) this.api.pulse(h, 1, 350); this._fire(i, 2, k); }
  }

  _fire(i, slot, hand, tilt = 0) {
    const p = this.player, on = this.mode > 0, f = ROSTER[i], trick = this._trick(f, slot), m = moveOf(i, slot, on, trick), look = V().set(0, 0, -1).applyQuaternion(p.headQuat), body = ['nova', 'cheer', 'counter', 'mode', 'mend'].includes(m.do);
    this.cool[i][slot] = m.cd / (on && f.special.haste || 1);
    this.counts[slot]++; this.since[slot] = 0; if (trick) { this.stored = 0; if (f.trick.when === 'after') this.since[1] = 99; }
    if (m.do === 'counter') { this.guardT = m.time; kitSound('guard', p.torsoPos); return; } // (only once something hits you)
    if (m.do === 'mode') { this.mode = m.time; return; } // (everyone sees it in the pose)
    if (m.do === 'mend') { this._mend(i); return; }
    // A swing goes where you look (your hand is all over the place), everything else where the hand points
    const o = slot === 0 ? p.headPos.clone().addScaledVector(look, 0.15 * p.size) : body ? p.torsoPos.clone() : (p.hands[hand].view ?? p.hands[hand].pos).clone();
    const dir = slot === 0 || body || m.do === 'punch' ? look : p.pointing(hand, V());
    if (m.do === 'punch' && slot) o.copy(p.headPos);
    if (slot === 0) o.y -= 0.12 * p.size;
    const r = hand | i << 1 | (on ? 64 : 0) | (Math.round((tilt / Math.PI + 1) * 7.5) & 15) << 7 | (trick ? TRICK : 0);
    this.api.pulse(hand, 1, slot === 2 ? 400 : 120);
    if (m.tired) this.tired = m.tired;
    if (m.recoil) { p.velocity.addScaledVector(dir, -m.recoil); p.velocity.clampLength(0, 10); }
    if (f.special.feed && on && slot === 0) this._feed(o, dir, m);
    this._do('me', r, slot, o, dir);
    this.api.send(KIT + slot, o.toArray(), dir.toArray(), r);
  }

  // The turn of the wheel: one wound less, and used to whoever hit you last at once
  _mend(i) {
    const g = this.player.gore; if (g && g.wounds > 0) g.wounds--;
    const last = [...this.felt.values()].at(-1); if (last) { last.n = 9; last.until = clock() + 15000; }
    const v = this.looks.get(this.remotes.locals[0]); if (v?.gear) v.gear.goal += Math.PI / 4;
    kitSound('wheel', this.player.headPos); this._ringOf(this.player.torsoPos, 1.6, ROSTER[i].special.color);
  }
  _feed(o, dir, m) { const g = this.player.gore; if (!g?.wounds) return; for (const who of this.remotes.others()) if (!who.state.torn && !(who.state.orbFlags & 8192) && this._ahead(who, o, dir, m.reach, m.wide)) { g.wounds--; kitSound('heal', this.player.torsoPos); return; } }

  // Someone or something hit you: does it get through? (It may change the hit.)
  guard(hit) {
    const f = ROSTER[this.i], p = this.player; if (!f) return true;
    if (this.guardT > 0) { // turned back on everyone around
      this.guardT = 0; const r = 1 | this.i << 1 | 64, o = p.torsoPos.clone(), d = AHEAD.clone().applyQuaternion(p.headQuat);
      this._do('me', r, 2, o, d); this.api.send(KIT + 2, o.toArray(), d.toArray(), r); return false;
    }
    if (f.adapt) {
      const now = clock(), key = hit.src ?? 'other'; let a = this.felt.get(key);
      if (!a || now > a.until) { this.felt.delete(key); this.felt.set(key, a = { n: 0, until: 0 }); }
      if (a.n >= f.adapt && a.by !== hit.by) { kitSound('clank', p.torsoPos); this._ringOf(p.torsoPos, 0.7, 0xffe090); return false; }
      const same = a.by === hit.by; a.by = hit.by; a.until = now + 15000; // (many cuts of one attack count once)
      if (same) return true;
      a.n++;
      const v = this.looks.get(this.remotes.locals[0]); if (v?.gear) v.gear.goal += Math.PI / 4;
      kitSound('wheel', p.headPos);
    }
    if (f.armor && this.armorT <= 0 && !hit.atoms) { this.armorT = f.armor; kitSound('clank', p.torsoPos); if (f.trick?.when === 'stored') this.store(); this.puffs.blast(SPARK, 16, p.torsoPos, UP, { speed: 5, spread: 0.9, size: 0.015, life: 0.4 }); for (let k = 0; k < 2; k++) this.api.pulse(k, 0.7, 120); return false; }
    if (this.mode > 0 && f.special.size && hit.torn) { // a beaten giant drops out of it
      hit.torn = hit.atoms = false; hit.cut = hit.bite = null; hit.heavy = true; this.tired = 3; this.mode = 0; kitSound('down', p.torsoPos);
      this.puffs.blast(SMOKE, 30, p.torsoPos, UP, { speed: 5, spread: 0.9, size: 1.1, life: 1.6, from: 0.8 });
    }
    return true;
  }

  // Someone else's move (the network layer has checked the numbers)
  receive(kind, o, v, peerId, r) {
    const owner = this.remotes.byPeer(peerId), slot = kind - KIT;
    if (!owner || !Number.isInteger(r) || !ROSTER[(r >> 1) & 31] || this.bolts.length > 160) return;
    this._do(owner, r, slot, V().fromArray(o), V().fromArray(v).normalize());
  }

  // ---------- What happens, on every device ----------
  _stateOf(owner) { return owner === 'me' ? this.player : owner.state; }
  _big(who) { return who.me ? this.player.size : who.npc ? 1 : sizeOf(readKit(who.state.kit || 0)); }
  _ringOf(at, reach, color) { if (this.fx.length < 60) this.fx.push(new Shock(this.scene, at.clone(), null, reach, 0.4, color)); }
  _brief(view, seconds, step) { if (this.fx.length < 70) this.fx.push(new Brief(view, seconds, step)); else view.dispose(); }

  _do(owner, r, slot, o, dir) {
    const f = ROSTER[(r >> 1) & 31], on = !!(r & 64), m = moveOf((r >> 1) & 31, slot, on, !!(r & TRICK)), s = this._stateOf(owner), hand = r & 1, me = owner === 'me', color = m.color, edge = m.edge ?? 0xffffff, tilt = (((r >> 7) & 15) / 7.5 - 1) * Math.PI;
    const right = V().crossVectors(dir, UP); if (right.lengthSq() < 1e-4) right.set(1, 0, 0); right.normalize();
    const along = right.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(V().crossVectors(right, dir), Math.sin(tilt));
    const front = o.clone().addScaledVector(dir, (m.reach ?? 1) * 0.6), who = { m, f, owner, by: {} }; // (by: this one attack)
    if (r & TRICK) { kitSound('trick', o); this._ringOf(o, 0.9, color); this.puffs.blast(SPARK, 14, o, dir, { speed: 7, spread: 0.5, size: 0.014, life: 0.45 }); }
    kitSound(m.sound ?? { cut: 'cut', punch: 'punch', whip: 'whip', bolt: 'shot', beam: 'beam', nova: 'boom', cone: 'boom', spikes: 'spikes', dash: 'dash', hook: 'hook', storm: 'wind', counter: 'boom', cheer: 'cheer' }[m.do], o);
    if (m.do === 'cut') {
      this._brief(new Glow(this.scene, ARC, color, edge).aim(o, dir, along).size(m.reach), 0.32);
      for (let k = 1; k < (m.arcs ?? 1); k++) { const a = k * Math.PI / m.arcs, turned = along.clone().multiplyScalar(Math.cos(a)).addScaledVector(V().crossVectors(along, dir), Math.sin(a)); this._brief(new Glow(this.scene, ARC, color, edge).aim(o, dir, turned).size(m.reach), 0.32 + 0.07 * k); }
      if (m.cancel) this._cancel(owner, o, m.cancel);
      if (f.id === 'ember') this.puffs.blast(AIR, 16, front, along, { speed: 6, spread: 0.5, size: 0.12, life: 0.4 });
      this._everyone(who, o, dir, m.reach, m.wide);
    }
    if (m.do === 'punch' || m.do === 'cone') {
      this.fx.push(new Shock(this.scene, o.clone(), dir.clone(), m.reach * 1.1, 0.35, color));
      this.puffs.blast(m.fire ? FIRE : AIR, m.do === 'cone' ? 26 : 10, o.clone().addScaledVector(dir, 0.3), dir, { speed: m.reach * 3, spread: m.do === 'cone' ? 0.3 : 0.2, size: m.fire ? 0.5 : 0.4, life: 0.45 });
      this._everyone(who, o, dir, m.reach, m.wide);
    }
    if (m.do === 'whip') {
      for (let k = 0; k < m.n; k++) { const at = s.torsoPos.clone().addScaledVector(right, (k / (m.n - 1) - 0.5) * 0.5).addScaledVector(UP, 0.1 * (k % 2)), to = o.clone().addScaledVector(dir, m.reach).addScaledVector(right, (k / (m.n - 1) - 0.5) * 0.7).sub(at), len = to.length(); this._brief(new Glow(this.scene, WHIP, color, edge === 0xffffff ? 0xff90a0 : edge).aim(at, to.divideScalar(len)).size(0.05, 0.05, len), 0.36 + 0.04 * k); }
      this._everyone(who, o, dir, m.reach, m.wide);
    }
    if (m.do === 'nova' || m.do === 'counter') this._blast(who, o, m.reach, { ring: m.ring });
    if (m.do === 'bolt') this._volley(who, o, dir, right, hand, r);
    if (m.do === 'beam') {
      const len = this._reach(o, dir, m.reach), b = { ...who, o, dir, len, start: clock(), hit: new Set(), view: new Glow(this.scene, BEAM, color, 0xffffff).aim(o, dir), glow: new Glow(this.scene, SHELL, color).aim(o, dir) };
      this.beams.push(b);
      for (const x of [...this.world.boxes]) if (x.breakable) this.ruin.carver.drill(x, o, dir, m.size);
      this._crack(o.clone().addScaledVector(dir, len), dir, { crack: true, quake: 1.4 });
    }
    if (m.do === 'spikes') { // the ground where the hand points
      const at = o.clone().addScaledVector(dir, this._reach(o, dir, m.range));
      at.y -= Math.max(0, Math.min(6, this._reach(at.clone().addScaledVector(dir, -0.1), V().set(0, -1, 0), 6))); at.y = Math.max(0, at.y);
      this.fx.push(new Spikes(this.scene, at, m.reach, color, m.rock)); this.puffs.blast(DUST, 14, at, UP, { speed: 5, spread: 0.7, size: 0.5, life: 0.8 });
      this._blast(who, at, m.reach, { quiet: true });
    }
    if (m.do === 'storm') this.storms.push({ ...who, at: o.clone().addScaledVector(dir, 1).setY(0), dir: dir.clone().setY(0).normalize(), start: clock(), hit: new Map(), view: new Glow(this.scene, STORM, color) });
    if (m.do === 'dash') {
      const v = dir.clone(); if (m.lift) v.setY(v.y + m.lift).normalize();
      this.runs.push({ ...who, dir: v, start: clock(), last: s.torsoPos.clone(), hit: new Set() });
      this.fx.push(new Shock(this.scene, o.clone(), v.clone().negate(), 2, 0.3, color));
      if (me) this._drag = { v: v.multiplyScalar(m.speed), t: m.time };
    }
    if (m.do === 'hook') {
      const len = this._reach(o, dir, m.range), to = o.clone().addScaledVector(dir, len), met = len < m.range - 0.01;
      this._brief(new Glow(this.scene, BEAM, color, 0xffffff).aim(o, dir), Math.max(0.3, len / m.speed), (k, g) => { const from = (s.hands[hand].view ?? s.hands[hand].pos), d = this._q.copy(to).sub(from), l = d.length() * Math.min(1, k * 6) * (met ? 1 : 1 - k); g.aim(from, d.normalize()).size(0.012, 0.012, Math.max(0.01, l)); g.show(k); });
      if (met) this.puffs.blast(SPARK, 6, to, dir.clone().negate(), { speed: 3, spread: 0.6, size: 0.012, life: 0.4 });
      if (me && met) this._drag = { v: to.clone().sub(this.player.headPos).normalize().multiplyScalar(m.speed), t: len / m.speed + 0.1, to };
    }
    if (m.do === 'cheer') for (let k = 0; k < 26; k++) this.puffs.add(SPARK, o.x, o.y + 0.5, o.z, (R() - 0.5) * 4, 3 + R() * 3, (R() - 0.5) * 4, 0.02, 1.4, 0.8);
    if (m.crack || m.quake) this._crack(front, dir, m);
  }

  // How far something gets before it meets a wall
  _reach(o, dir, most) {
    let d = 0.05;
    for (let i = 0; i < 160 && d < most; i++) { const s = this.world.signedDistance(this._p.copy(o).addScaledVector(dir, d)); if (s < 0.04) return d; d += Math.max(0.04, s); }
    return most;
  }

  // Blocks break and the ground bursts
  _crack(at, dir, m) {
    for (const b of [...this.world.boxes]) if (b.breakable && b.distanceToPoint(at) < 0.5 + (m.quake ?? 0) * 0.5) this.ruin.shatter(b, dir);
    if (!m.quake || at.y > m.quake * 1.2 + 0.6) return;
    this.ruin.dig([{ x: at.x, z: at.z, r: m.quake, depth: m.quake * 0.3 }]);
    this.puffs.blast(DUST, 20, this._p.set(at.x, 0.1, at.z), UP, { speed: 7, spread: 0.85, size: 0.8, life: 1.1, drag: 3 });
    for (let i = 0; i < 12; i++) this.ruin.rock(this._p.set(at.x + (R() - 0.5) * m.quake, 0.2, at.z + (R() - 0.5) * m.quake), V().set((R() - 0.5) * 7, 3 + R() * 5, (R() - 0.5) * 7), 0.08 + R() * 0.2);
  }

  _ahead(who, o, dir, reach, wide) {
    const big = who.npc !== undefined || who.me || who.state ? this._big(who) : 1;
    for (const q of [who.state.torsoPos, who.state.headPos]) { const d = this._d.subVectors(q, o), l = d.length(); if (l < 0.5 * big || (l < reach + 0.2 * big && d.dot(dir) / l > wide)) return true; }
    return false;
  }
  _everyone(a, o, dir, reach, wide) { for (const who of this.remotes.targets(a.owner)) {
    if (this._ahead(who, o, dir, reach, wide)) this._hit(who, a, dir); else if (a.m.chain) this._chain(who, a, o, dir, reach, wide);
  } }
  // Lightning that jumps from someone who was hit to whoever stands next to them. Everyone here only looks after their own.
  _chain(who, a, o, dir, reach, wide) {
    for (const x of [...this.remotes.locals, ...this.remotes.others()]) {
      if (x === who || x === a.owner || (x.me && a.owner === 'me') || x.state.torn || x.state.orbFlags & 8192 || !this._ahead(x, o, dir, reach, wide)) continue;
      const from = x.state.torsoPos, d = V().subVectors(who.state.torsoPos, from), l = d.length(); if (l > a.m.chain) continue;
      d.divideScalar(Math.max(l, 0.01)); this._brief(new Glow(this.scene, BEAM, a.m.color, 0xffffff).aim(from, d).size(0.03, 0.03, l), 0.25); this.puffs.blast(SPARK, 12, who.state.torsoPos, d, { speed: 5, spread: 0.8, size: 0.014, life: 0.35 }); kitSound('spark', who.state.torsoPos);
      this._hit(who, a, d); return;
    }
  }

  _blast(a, at, reach, { ring = false, quiet = false, hit = null } = {}) {
    const m = a.m;
    if (!quiet) {
      this._ringOf(at, reach, m.color);
      this.puffs.blast(m.fire ? FIRE : AIR, 26, at, UP, { speed: reach * 2.4, spread: 1, size: m.fire ? 0.7 : 0.45, life: 0.6 });
      if (ring) for (let k = 0; k < 3; k++) { const w = V().set(Math.cos(k * 2.1), 0.15, Math.sin(k * 2.1)); this._brief(new Glow(this.scene, ARC, m.color).aim(at, w, V().crossVectors(w, UP)).size(reach), 0.55, (x, g) => { g.aim(at, w.set(Math.cos(k * 2.1 + x * 6), 0.15, Math.sin(k * 2.1 + x * 6)), this._q.set(-w.z, 0, w.x)); g.show(x); }); }
    }
    for (const who of this.remotes.targets(a.owner)) if (Math.min(who.state.torsoPos.distanceTo(at), who.state.headPos.distanceTo(at)) < reach + 0.2 * this._big(who)) { this._hit(who, a, V().subVectors(who.state.torsoPos, at).normalize(), hit?.has(who)); hit?.add(who); } // (hit: whom the rest of this volley already hurt)
  }

  // One of ours is hit. again: only pushed (the rest of a volley)
  _hit(who, { m, f, by }, dir, again = false) {
    const s = who.state, w = s.gore?.wounds ?? 0;
    let n = again ? 0 : m.wounds ?? 0;
    if (n && m.shatter && ((s.iced ?? 0) > clock() || s.slowT > 0)) { n += m.shatter; kitSound('glass', s.torsoPos); this.puffs.blast(SPARK, 24, s.torsoPos, dir, { speed: 6, spread: 0.9, size: 0.02, life: 0.6 }); }
    if (n && m.third) { const c = this.thirds.get(who) ?? 0; this.thirds.set(who, c + 1); if (c % 3 < 2) n = 0; } // (gore.js forgets its count once someone is well)
    const now = clock(); this.recent = this.recent.filter((r) => now - r.t < 900); this.recent.push({ at: s.torsoPos.clone(), dir: dir.clone(), t: now });
    if (n) {
      const torn = w >= 3;
      if (this.api.hurt(who, { wounds: n, torn, cut: torn && m.do === 'cut' ? (R() < 0.5 ? 'head' : 'waist') : null, dir, by, src: f.id }) === false) return;
      kitSound('hit', s.torsoPos);
    } else if (!again) { if (who.me && this.guardT > 0) { this.guard({ src: f.id }); return; } this.api.attacked(who, by); }
    if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 1, 200);
    if (s.torn) return;
    if (m.push || m.up) { const v = V().set(dir.x, 0, dir.z); if (v.lengthSq() > 0.01) v.normalize(); v.multiplyScalar(m.push).setY(m.up).divideScalar(this._big(who)); if (m.ice) s._afterFreeze = v; else s.knock(v); } // (stunned first, and thrown when it wears off)
    if (m.slow) s.slowT = Math.max(s.slowT, m.slow);
    if (m.ice) { s.iced = Math.max(s.iced ?? 0, now + m.ice * 1000); this.puffs.blast(SMOKE, 8, s.torsoPos, UP, { speed: 1, spread: 1, size: 0.4, life: 0.9 }); }
  }

  wayAt(at) { const n = clock(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 4)?.dir ?? null; }

  // A blade that cuts flying attacks away
  _cancel(owner, at, reach) {
    let any = false;
    this.bolts = this.bolts.filter((b) => { if (b.owner === owner || b.at.distanceTo(at) > reach) return true; b.view.dispose(); this.puffs.blast(SPARK, 6, b.at, UP, { speed: 4, spread: 1, size: 0.015, life: 0.3 }); any = true; return false; });
    for (const f of this.cancels) any = f(owner, at, reach) || any;
    if (any) kitSound('clank', at);
    if (any && owner === 'me') this.store();
  }

  // ---------- What flies ----------
  _volley(a, o, dir, right, hand, seed) {
    const m = a.m, up = V().crossVectors(right, dir), hit = new Set(), n = m.n;
    for (let k = 0; k < n; k++) {
      // Next to each other, or for a big one all over (worked out from its number, so it's the same for everybody)
      const x = n < 8 ? (k - (n - 1) / 2) * m.fan : Math.cos(k * 2.4) * m.fan * Math.sqrt(k / n), y = n < 8 ? (m.seek ? 0.35 : 0) : Math.sin(k * 2.4) * m.fan * Math.sqrt(k / n), d = dir.clone();
      if (x) d.addScaledVector(right, x); if (y) d.addScaledVector(up, y); d.normalize();
      this.bolts.push({ ...a, o: o.clone(), at: o.clone(), dir: d, dist: 0, hit, view: this._boltView(m, d, right), puff: 0, cut: new Set() });
    }
  }

  _boltView(m, dir, right) {
    const look = m.look ?? 'ball';
    if (look === 'wave' || look === 'ball' || look === 'flame' || look === 'bullet') { const g = new Glow(this.scene, look === 'wave' ? WAVE : BALL, m.color, m.edge ?? 0xffffff); g.along = right.clone().addScaledVector(UP, look === 'wave' ? 0.35 : 0); g.long = look === 'bullet' ? 5 : 1; g.wave = look === 'wave'; return g; }
    const mesh = new THREE.Mesh(shape(look), new THREE.MeshStandardMaterial({ color: look === 'rock' ? 0x8a8078 : look === 'rocket' ? 0x9aa0a8 : m.color, flatShading: true, roughness: 0.5, emissive: look === 'shard' ? m.color : 0, emissiveIntensity: 0.6 }));
    mesh.castShadow = true; mesh.scale.setScalar(m.size); this.scene.add(mesh);
    return { mesh, dispose: () => { this.scene.remove(mesh); mesh.material.dispose(); } };
  }

  _fly(dt) {
    this.bolts = this.bolts.filter((b) => {
      const m = b.m, wave = m.look === 'wave'; let over = false, left = Math.min(m.speed * dt, 6);
      if (m.seek) { // they turn towards whoever's closest
        let best = null, most = 14; const t = this._q;
        for (const who of [...this.remotes.locals, ...this.remotes.others()]) if (who !== b.owner && !(who.me && b.owner === 'me') && !who.state.torn && !(who.state.orbFlags & 8192)) { const d = who.state.torsoPos.distanceTo(b.at); if (d < most) { most = d; best = who; } }
        if (best && b.dist > 1.5) b.dir.lerp(t.subVectors(best.state.torsoPos, b.at).normalize(), Math.min(1, m.seek * dt)).normalize();
      }
      while (left > 0 && !over) {
        const d = Math.min(0.2, left); left -= d; b.dist += d; b.at.addScaledVector(b.dir, d);
        if (b.dist > m.range) { over = true; break; }
        for (const who of this.remotes.targets(b.owner)) {
          const r = m.size * (wave ? 0.9 : 1) + 0.2 * this._big(who);
          if (Math.min(b.at.distanceTo(who.state.torsoPos), b.at.distanceTo(who.state.headPos) + 0.06) > r || (wave && b.cut.has(who))) continue;
          b.cut.add(who); over = !wave;
          if (!m.blast) { this._hit(who, b, b.dir, b.hit.has(who)); b.hit.add(who); }
        }
        if (!wave && !over) for (const who of this.remotes.others()) if (who !== b.owner && !(who.state.orbFlags & 8192) && who.state.torsoPos.distanceTo(b.at) < m.size + 0.2 * this._big(who)) over = true;
        if (over) break;
        if (m.bounce && !b.bounced && this.world.signedDistance(b.at, this._n) < Math.min(0.12, m.size)) { // off the wall, once
          b.bounced = true; b.dir.addScaledVector(this._n, -2 * b.dir.dot(this._n)).normalize(); b.at.addScaledVector(this._n, 0.12); kitSound('glass', b.at); continue;
        }
        if (this.world.signedDistance(b.at) < Math.min(0.12, m.size)) {
          const x = this.world.nearest;
          if (wave && m.carve && x?.breakable) { if (!b.cut.has(x)) { b.cut.add(x); this.ruin.carver.slice(x, b.at.clone(), V().crossVectors(b.dir, b.view.along).normalize(), b.dir); } } else over = true;
        }
      }
      if (over) {
        b.view.dispose();
        if (m.blast && b.dist <= m.range) { this._blast(b, b.at, m.blast, { hit: b.hit }); kitSound(m.ice ? 'ice' : 'boom', b.at); } else if (b.dist <= m.range) this.puffs.blast(SPARK, 5, b.at, b.dir.clone().negate(), { speed: 4, spread: 0.7, size: 0.014, life: 0.35 });
        return false;
      }
      const v = b.view;
      if (v.aim) { v.aim(b.at, b.dir, v.along); if (v.wave) v.size(m.size * 1.6); else v.size(m.size, m.size, m.size * v.long); v.show(0.5, Math.min(1, (m.range - b.dist) / 3)); }
      else { v.mesh.position.copy(b.at); if (m.look === 'rock' || m.look === 'salt') { v.mesh.rotation.x += dt * 7; v.mesh.rotation.y += dt * 5; } else v.mesh.quaternion.setFromUnitVectors(AHEAD, b.dir); }
      if ((m.fire || m.look === 'rocket') && (b.puff -= dt) <= 0) { b.puff = 0.03; this.puffs.blast(m.fire ? FIRE : SMOKE, 2, b.at, b.dir.clone().negate(), { speed: 1.5, spread: 0.4, size: m.size * 1.8, life: 0.5 }); }
      return true;
    });
    this.beams = this.beams.filter((b) => {
      const m = b.m, k = (clock() - b.start) / 1000 / m.time;
      if (k >= 1) { b.view.dispose(); b.glow.dispose(); return false; }
      const len = b.len * Math.min(1, k * 7), w = m.size * Math.min(1, k * 9, (1 - k) * 5) * (1 + 0.07 * Math.sin(clock() / 21));
      b.view.size(w, w, len).show(k); b.glow.aim(b.o, b.dir).size(w * 1.9, w * 1.9, w * 1.9).show(k);
      for (const who of this.remotes.targets(b.owner)) {
        if (b.hit.has(who)) continue;
        const d = this._d.subVectors(who.state.torsoPos, b.o), z = Math.max(0, Math.min(len, d.dot(b.dir)));
        if (d.addScaledVector(b.dir, -z).length() < m.size + 0.2 * this._big(who)) { b.hit.add(who); this._hit(who, b, b.dir); }
      }
      return true;
    });
    this.storms = this.storms.filter((b) => {
      const m = b.m, t = (clock() - b.start) / 1000; if (t > m.time) { b.view.dispose(); return false; }
      if (this.world.signedDistance(this._p.copy(b.at).setY(0.9)) > 0.5) b.at.addScaledVector(b.dir, m.speed * dt);
      b.view.mesh.position.copy(b.at); b.view.size(m.reach * 0.75, 5.5, m.reach * 0.75).show(t / m.time, Math.min(1, t * 3, (m.time - t) * 2));
      if (dt > 0 && R() < dt * 40) { const a = R() * 6.28; this.puffs.add(R() < 0.4 ? DUST : AIR, b.at.x + Math.cos(a), 0.2 + R() * 3, b.at.z + Math.sin(a), -Math.sin(a) * 7, 2, Math.cos(a) * 7, 0.35, 0.6, 1); }
      for (const who of this.remotes.targets(b.owner)) {
        const s = who.state, d = this._d.subVectors(s.torsoPos, b.at), h = d.y; d.y = 0; const l = d.length();
        if (l > m.reach || h > 5.5) continue;
        const n = d.divideScalar(Math.max(l, 0.1)); if (!s.helpless && dt > 0) s.drag(V().set(-n.z * 5 - n.x * l * 2, h < 2.6 ? 3 : 0, n.x * 5 - n.z * l * 2).add(this._q.copy(b.dir).multiplyScalar(m.speed)));
        const had = b.hit.get(who) ?? -1e9; if (t - had > m.every) { b.hit.set(who, t); this._hit(who, { ...b, m: { ...m, push: 0, up: 0 } }, b.dir); }
      }
      return true;
    });
    this.runs = this.runs.filter((b) => { // someone dashing: whoever they pass
      const m = b.m, s = this._stateOf(b.owner), t = (clock() - b.start) / 1000;
      if (t > m.time + 0.12 || s.torn || (b.owner !== 'me' && !this.remotes.has(b.owner))) return false;
      const at = s.torsoPos, path = this._q.subVectors(at, b.last), l2 = path.lengthSq();
      if (dt > 0) this.puffs.blast(m.fire ? FIRE : m.spark ? SPARK : AIR, m.fire ? 4 : 5, at, b.dir.clone().negate(), { speed: 2, spread: 0.6, size: m.fire ? 0.5 : m.spark ? 0.02 : 0.3, life: 0.45 });
      for (const who of this.remotes.targets(b.owner)) {
        if (b.hit.has(who)) continue;
        const k = l2 ? Math.max(0, Math.min(1, this._p.subVectors(who.state.torsoPos, b.last).dot(path) / l2)) : 1;
        if (this._p.copy(b.last).addScaledVector(path, k).distanceTo(who.state.torsoPos) < m.reach + 0.2 * this._big(who)) { b.hit.add(who); this._hit(who, b, b.dir); }
      }
      if (m.carve) for (const x of [...this.world.boxes]) if (x.breakable && !b.hit.has(x) && x.distanceToPoint(at) < 0.6) { b.hit.add(x); this.ruin.carver.slice(x, at.clone(), V().crossVectors(b.dir, UP).normalize(), b.dir); }
      b.last.copy(at); return true;
    });
  }

  // ---------- How everyone looks ----------
  _shine(dt) { if (dt > 0 && this.mode > 0 && this._pulseT === 0.08) for (let h = 0; h < 2; h++) this.api.pulse(h, 0.08, 30); }

  _dress(dt) {
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const s = who.state, k = readWear((who.me ? this.player.kit : s.kit || s.stand || s.ninja) || 0), gone = s.torn || !!(s.orbFlags & 8192);
      let v = this.looks.get(who);
      if (!v) { if (!k) continue; this.looks.set(who, v = { gear: null, doing: 0, shell: null }); }
      if (v.gear && v.gear.id !== k?.id && !(gone && !k)) { v.gear.dispose(); v.gear = null; }
      if (k && !v.gear) v.gear = new Gear(who.avatar, k.id);
      const doing = gone ? 0 : k?.doing ?? 0, m = k && ROSTER[k.i]?.special;
      if (m && doing !== v.doing) {
        if (doing === CHARGING) kitSound('charge', s.torsoPos);
        if (doing === MODE) { kitSound(m.sound ?? 'power', s.torsoPos); this._ringOf(s.torsoPos, m.size ? 5 : 2.2, m.color); this.puffs.blast(m.size ? SMOKE : AIR, 26, s.torsoPos, UP, { speed: 6, spread: 0.9, size: m.size ? 1.2 : 0.4, life: 1.2 }); }
      }
      v.doing = doing;
      { const c = (who.me ? this.player.orbFlags : s.orbFlags) || 0; const fl = (c >> 15) & 3, fr = (c >> 17) & 3, arm = (c >> 28) & 7, orb = readNinja(s.ninja || 0).hand, both = c & 0x80000 || (readStand(s.stand || 0) ?? {}).wind; v.gear?.update(dt, doing, [both || c & 0x40d0 || fl || arm % 2 || orb === 0, both || c & 0x40e0 || fr || (arm && arm % 2 === 0) || orb === 1], [fl, fr]); } // (js/purple.js: ORB_*, js/king.js: ORB_CUTS, js/hero.js: FIST_BIT, js/saiyan.js: CHARGING, js/simian.js: DOING)
      // A shell of light while something is going on
      const giant = doing === MODE && m.size, lit = !giant && (doing === CHARGING || doing === MODE || doing === GUARD);
      if (lit && !v.shell) v.shell = new Glow(this.scene, SHELL, m.color); else if (!lit && v.shell) { v.shell.dispose(); v.shell = null; }
      if (giant && dt > 0 && R() < dt * 9) { const a = R() * 6.28, z = who.avatar.size; this.puffs.add(SMOKE, s.torsoPos.x + Math.cos(a) * 0.3 * z, s.torsoPos.y - 0.1 * z, s.torsoPos.z + Math.sin(a) * 0.3 * z, Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5, 0.16 * z, 0.8, 0.8); } // (a bit of steam, low, so nobody's face disappears)
      if (!lit) continue;
      v.shell.u.color.value.set(m.color); const mid = this._p.copy(s.torsoPos).lerp(s.headPos, 0.4), z = who.avatar.size;
      v.shell.mesh.position.copy(mid); v.shell.size((doing === CHARGING ? 0.62 + 0.08 * Math.sin(clock() / 70) : 0.5) * z).show(0.5, (who.me ? 0.35 : 1) * (doing === MODE ? 0.6 : 1));
      if (dt > 0 && R() < dt * 26) { const a = R() * 6.28, q = 0.5 * z; if (doing === CHARGING) this.puffs.add(SPARK, mid.x + Math.cos(a) * q, mid.y - 0.3, mid.z + Math.sin(a) * q, -Math.cos(a), 3, -Math.sin(a), 0.014, 0.5, 0.5); else this.puffs.add(AIR, mid.x + Math.cos(a) * q * 0.6, mid.y, mid.z + Math.sin(a) * q * 0.6, 0, 1.6, 0, 0.3 * z, 0.7, 0.5); }
    }
    for (const [who, v] of this.looks) if (!who.me && !this.remotes.has(who)) { v.shell?.dispose(); this.looks.delete(who); }
  }
}
