import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0252.a811';
import { CONFIG } from './config.js?v=261226.0252.a811';

// Midnight Toll's Rewind (js/stands.js decides when): the last five seconds run backwards.
//   Gorillas  Everyone goes back along the way they came, with the moves they made. Their wounds, lost arms and even their death are undone.
//             It never makes anyone worse off: a wound that has healed since stays healed. Whoever is trapped in a domain stays where they are.
//   Remains   Bodies, lumps and blood of those seconds fly back to where they came from, and are gone.
//   The rest  Whatever was flying or burning is gone (main.js), and holes and cuts of those seconds close.
//
// Every device writes down what the gorillas it moves did, and takes back only those; the others see that in their poses.

const S = CONFIG.stand.stop, EVERY = 45, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), D = V(), ease = (k) => k * k * (3 - 2 * k);

const blank = () => ({ t: 0, torso: V(), head: V(), headQuat: Q(), yaw: 0, hands: [0, 1].map(() => ({ pos: V(), view: V(), quat: Q() })), r: 0, size: 1, torn: false, wounds: 0, arms: [0, 0], cut: [0, 0], holes: [], healT: 0 });

export class Rewind {
  // remotes: whose `locals` this device moves; gore, ruin: what else goes back
  constructor(remotes, gore, ruin) {
    Object.assign(this, { remotes, gore, ruin });
    this.past = new Map(); // gorilla -> what it was like, oldest first
    this.tracks = null; this.junk = []; this._last = 0; this._spare = [];
  }

  _write(s, p, now) {
    const g = p.gore;
    s.t = now; s.torso.copy(p.torsoPos); s.head.copy(p.headPos); s.headQuat.copy(p.headQuat); s.yaw = p.headYaw; s.r = p.C.torsoRadius; s.size = p.size; s.torn = !!p.torn;
    p.hands.forEach((h, i) => { const o = s.hands[i]; o.pos.copy(h.pos); o.view.copy(h.view); o.quat.copy(h.quat); });
    s.wounds = g?.wounds ?? 0; s.healT = g?.healT ?? 0; for (let i = 0; i < 2; i++) { s.arms[i] = g?.arms[i] ?? 0; s.cut[i] = g?.cut[i] ?? 0; } s.holes = g?.holes.length ? [...g.holes] : [];
    return s;
  }

  // Every frame that time runs forwards
  record() {
    const now = performance.now();
    if (this.tracks || now - this._last < EVERY) return;
    this._last = now;
    for (const who of this.remotes.locals) {
      let list = this.past.get(who); if (!list) this.past.set(who, list = []);
      list.push(this._write(this._spare.pop() ?? blank(), who.state, now));
      while (list.length > 2 && list[1].t < now - S.back * 1000) this._spare.push(list.shift()); // (one that's older stays, to know the exact moment)
    }
    for (const [who, list] of this.past) if (!this.remotes.locals.includes(who)) { this._spare.push(...list); this.past.delete(who); }
  }

  begin() {
    const now = this.now = performance.now(), blood = this.gore.blood, from = blood.now;
    this.tracks = []; this.junk = []; this._spill = 0;
    for (const who of this.remotes.locals) {
      const list = this.past.get(who);
      if (!list?.length || who.cage) continue; // (nobody gets out of a domain)
      list.push(this._write(blank(), who.state, now));
      let i = list.findIndex((s) => s.t >= now - S.back * 1000); if (i > 0) i--; // the moment lies between this one and the next
      while (i < list.length && list[i].torn) i++; // they were dead then: as far back as they've been alive since
      if (i >= list.length) continue;
      this.tracks.push({ who, list, until: Math.max(list[i].t, now - S.back * 1000), i: list.length - 1 });
    }
    // Remains of these seconds, and where they came from
    for (const b of this.gore.torn.bodies) if (from - b.born < S.back) for (const p of b.pieces) this.junk.push({ age: Math.max(0.05, from - b.born), body: b, piece: p, home: p.home });
    for (const b of this.gore.torn.bodies) if (from - b.born < S.back) for (const r of b.ropes) r.mesh.visible = false;
    for (const K of this.gore.kinds) K.lumps.forEach((o, i) => { if (o.alive && o.home && from - o.born < S.back) this.junk.push({ age: Math.max(0.05, from - o.born), K, i, o, made: o.made, home: { pos: o.home, quat: o.rot } }); });
    for (const c of this.gore.atoms.clouds) { const age = (clock() - c.userData.start) / 1000; if (age < S.back) this.junk.push({ age, dust: c }); }
    this.from = from;
  }

  // back: seconds back from where it began
  to(back) {
    if (!this.tracks) return;
    for (const t of this.tracks) this._place(t, Math.max(t.until, this.now - back * 1000));
    for (const j of this.junk) {
      const k = Math.min(1, back / j.age);
      if (j.dust) { j.dust.userData.start = clock() - j.age * (1 - k) * 1000; j.dust.visible = k < 1; continue; }
      const held = j.piece ? j.piece.pin : j.o.held, pos = j.piece ? j.piece.obj.position : j.o.pos, quat = j.piece ? j.piece.obj.quaternion : j.o.rot;
      if (held || j.o && j.o.made !== j.made) continue; // (its hand is about to let go)
      if (!j.pos) { j.pos = pos.clone(); j.quat = quat.clone(); j.k = k; }
      const f = j.k < 1 ? ease(Math.max(0, (k - j.k) / (1 - j.k))) : 1;
      pos.lerpVectors(j.pos, j.home.pos, f); quat.slerpQuaternions(j.quat, j.home.quat, f);
      if (j.piece) j.piece.obj.visible = f < 1; else this.gore.placeLump(j.K, j.i, f < 1 ? 1 - 0.7 * f : 1e-4);
    }
    if ((this._spill = (this._spill + 1) % 3) === 1) this.gore.blood.unspill(this.from - back);
  }

  _place(t, time) {
    const { who, list } = t, p = who.state, now = list.at(-1).size;
    while (t.i > 0 && list[t.i - 1].t > time) t.i--;
    const b = list[t.i], a = list[Math.max(0, t.i - 1)], far = a.torso.distanceTo(b.torso) > 2.5, u = b.t > a.t ? (far ? (time - a.t < (b.t - a.t) / 2 ? 0 : 1) : Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t)))) : 1, s = u < 0.5 ? a : b; // (a jump stays a jump)
    if (s.torn && p.torn) return; // not alive again yet
    if (p.torn) this._revive(who, p);
    p.shift(D.lerpVectors(a.torso, b.torso, u).setY(D.y + p.C.torsoRadius - s.r).sub(p.torsoPos));
    if (a.size === p.size && b.size === p.size && now === p.size) {
      p.headPos.lerpVectors(a.head, b.head, u); p.headQuat.slerpQuaternions(a.headQuat, b.headQuat, u); p.headYaw = s.yaw;
      p.hands.forEach((h, i) => { const x = a.hands[i], y = b.hands[i]; h.pos.lerpVectors(x.pos, y.pos, u); h.view.lerpVectors(x.view, y.view, u); h.quat.slerpQuaternions(x.quat, y.quat, u); });
    }
    const g = p.gore; if (!g || s.torn) return;
    if (s.wounds <= g.wounds) { g.wounds = s.wounds; g.healT = Math.max(s.healT, 0.5); g.tally = null; }
    for (let i = 0; i < 2; i++) if (s.arms[i] < g.arms[i]) { g.arms[i] = s.arms[i]; g.cut[i] = s.cut[i]; }
    if (s.holes.length < g.holes.length) g.holes = [...s.holes];
  }

  _revive(who, p) {
    p.torn = false; p.frozen = true; this.gore.clean(p); Object.assign(p.gore, { heavy: false, waist: false, wounds: 3 }); // (wounds: see _place)
    for (const h of p.hands) h.tracked = true;
    if (who.npc) who.goneT = CONFIG.npc.gone;
  }

  finish() {
    if (!this.tracks) return;
    this.to(S.back);
    for (const { who } of this.tracks) { const p = who.state; p.velocity.set(0, 0, 0); p._afterFreeze = null; p.resetHands(); }
    const T = this.gore.torn, gone = new Set(this.junk.map((j) => j.body));
    for (const b of [...T.bodies]) if (gone.has(b)) { T._remove(b); T.bodies.splice(T.bodies.indexOf(b), 1); }
    for (const j of this.junk) if (j.o && j.o.made === j.made && !j.o.held) { j.o.alive = false; this.gore.placeLump(j.K, j.i, 1e-4); }
    for (const c of this.junk) if (c.dust) { const i = this.gore.atoms.clouds.indexOf(c.dust); if (i >= 0) this.gore.atoms._remove(i); }
    this.gore.blood.unspill(this.from - S.back); this.ruin.undo(S.back);
    this.tracks = null; this.junk = []; this.past.clear(); // (from here on it's a new past)
  }
}
