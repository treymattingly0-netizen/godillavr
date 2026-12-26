import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0057.852a';
import { CONFIG } from './config.js?v=261226.0057.852a';
import { KI, Burst, sharedFx, dustPoints } from './orbfx.js?v=261226.0057.852a';
import { AIR, DUST, SMOKE, Shock } from './fistfx.js?v=261226.0057.852a';
import { CHEST, holeAt, touched } from './bite.js?v=261226.0057.852a';
import { Log, logMesh } from './log.js?v=261226.0057.852a';
import { OrbHum, ninjaSound } from './sfx.js?v=261226.0057.852a';

// Shadow Ninja Gorilla, the sixth fighter.
//   Spiral Orb: hold one grip and a ball of spinning energy forms on that palm (one at a time). Circle
//     the other hand around it to feed it, then drive it into someone. Full, it goes right through them.
//   Smoke Bomb: squeeze both grips at the same moment: a cloud of smoke, a log drops where you
//     were (js/log.js), and nobody can see you for five seconds.
//     Ambush: while you're unseen the orb fills twice as fast.
//   Wall Cling: always on. Hands stay on any wall or ceiling until you pull them off quickly (js/player.js).
// What others need to know travels in one number at the end of the pose (packNinja); smoke is
// drawn by everyone when that number says someone went away or came back.

export const SPIRAL = 16; // message kind; r = how strong, 0-100
const G = CONFIG.ninja, R = Math.random, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), LEVELS = 60;

export const packNinja = (orb, gone) => (orb ? 1 + orb.i : 0) | (gone ? 4 : 0) | (orb ? Math.round(orb.power * LEVELS) << 3 : 0);
export const readNinja = (n) => ({ hand: (n & 3) - 1, gone: !!(n & 4), power: Math.min(1, (n >> 3) / LEVELS) });
const sizeOf = (power) => G.orb.small + (G.orb.big - G.orb.small) * power;
// Resting in the palm of hand i: a left palm faces +X, a right one -X (see handMeshes in js/avatar.js), and its skin is SKIN from the middle of the hand
const SKIN = 0.046;
const palm = (h, i, r, out) => out.set((i ? -1 : 1) * (SKIN + r * 0.95), 0, -0.015 - r * 0.15).applyQuaternion(h.quat ?? NOTURN).add(h.view || h.pos);
const NOTURN = new THREE.Quaternion();

// ---------- How the ball looks ----------
const BALL_VS = 'varying vec3 vN, vV, vP; void main() { vP = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -p.xyz; gl_Position = projectionMatrix * p; }';
const BALL_FS = `
uniform sampler2D map; uniform float time, power;
varying vec3 vN, vV, vP;
// Threads racing around one axis, twisted like yarn on a ball
float threads(vec3 p, float speed, float s) {
  float a = atan(p.z, p.x) / 6.2832, n = texture2D(map, vec2(a + p.y * 0.6 - time * speed, p.y * 1.7 + s)).r;
  return smoothstep(0.52, 0.8, n + 0.12 * sin((p.y * 9.0 + a * 6.2832 + s * 7.0))) * smoothstep(1.0, 0.75, abs(p.y));
}
void main() {
  float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), go = 1.2 + power * 1.8;
  vec3 p = normalize(vP);
  float t = threads(p, go, 0.1) + threads(p.yzx, -go * 0.8, 0.4) + threads(normalize(p.zxy + p.yxz * 0.6), go * 1.2, 0.7);
  float core = smoothstep(0.55, 1.0, f + (t - 0.8) * 0.12);
  vec3 c = mix(vec3(0.02, 0.2, 0.85), vec3(0.1, 0.55, 1.0), f);
  c = mix(c, vec3(0.75, 0.95, 1.0), min(1.0, t * 0.75));
  c = mix(c, vec3(1.0), core * (0.55 + 0.4 * power));
  c += vec3(0.35, 0.8, 1.0) * pow(1.0 - f, 2.5) * 0.9;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
// Wisps of wind around it: position = (how far along, side, which one). The last three lie flat, as a spinning blade when it's full.
const WISPS = 10, BLADES = 3, STEPS = 18;
const WISP_VS = `
uniform float time, power; varying float vS, vA;
void main() {
  float k = position.z, f = position.x, blade = step(${(WISPS - BLADES).toFixed(1)}, k), a = f * mix(3.4, 1.7, blade) + k * 2.399;
  a += time * (mod(k, 2.0) < 0.5 ? 1.0 : mix(-1.0, 1.0, blade)) * mix(9.0 + k, 16.0, blade);
  float full = smoothstep(0.8, 1.0, power);
  vec3 n = normalize(vec3(sin(k * 1.7), cos(k * 2.3), sin(k * 3.1 + 1.0))), x = normalize(cross(n, vec3(0.3, 0.2, 0.93))), y = cross(n, x);
  if (blade > 0.5) { x = vec3(1.0, 0.0, 0.0); y = vec3(0.0, 0.0, 1.0); a = f * 1.7 + (k - ${(WISPS - BLADES).toFixed(1)}) * 2.0944 - time * 16.0; }
  float r = mix(1.08 + 0.05 * mod(k, 4.0) + 0.12 * f, 1.1 + 1.25 * (1.0 - f), blade);
  float w = position.y * sin(f * 3.1416) * mix(0.05, 0.22, blade);
  vec3 p = (x * cos(a) + y * sin(a)) * (r + w);
  vS = position.y; vA = sin(f * 3.1416) * mix(0.35 + 0.65 * power, full, blade);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const WISP_FS = 'varying float vS, vA; void main() { float a = vA * (1.0 - vS * vS); if (a < 0.01) discard; gl_FragColor = vec4(0.72, 0.93, 1.0, a); }';
let GEO = null;
const geo = () => {
  if (GEO) return GEO;
  const pos = [], index = [];
  for (let k = 0; k < WISPS; k++) for (let i = 0; i <= STEPS; i++) {
    const o = pos.length / 3;
    pos.push(i / STEPS, -1, k, i / STEPS, 1, k);
    if (i < STEPS) index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const wisps = new THREE.BufferGeometry();
  wisps.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wisps.setIndex(index);
  return GEO = { ball: new THREE.SphereGeometry(1, 28, 20), wisps };
};

export class SpiralView {
  constructor(scene) {
    this.scene = scene; this.group = new THREE.Group();
    const g = geo(), u = this.u = { map: { value: sharedFx().noise }, time: sharedFx().time, power: { value: 0 } };
    this.ball = new THREE.Mesh(g.ball, new THREE.ShaderMaterial({ uniforms: u, vertexShader: BALL_VS, fragmentShader: BALL_FS }));
    this.wisps = new THREE.Mesh(g.wisps, new THREE.ShaderMaterial({ uniforms: u, vertexShader: WISP_VS, fragmentShader: WISP_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.wisps.frustumCulled = false; this.wisps.renderOrder = 3;
    this.dust = dustPoints(KI); this.dust.scale.setScalar(2);
    this.group.add(this.ball, this.wisps, this.dust);
    scene.add(this.group);
  }

  show(at, size, power, quat) {
    this.group.position.copy(at); if (quat) this.group.quaternion.copy(quat);
    this.group.scale.setScalar(Math.max(0.001, size * (1 + 0.03 * Math.sin(clock() / 21))));
    this.u.power.value = power;
  }

  dispose() { this.scene.remove(this.group); for (const o of this.group.children) o.material.dispose(); }
}

// ---------- The fighter ----------
export class Ninja {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; ruin: drills and shatters
  // api: { hurt(who, hit), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.orb = null;          // yours: { i, age, power, last, v, spin, from, turned }
    this.left = 0;            // seconds you stay unseen
    this.cooldown = { orb: 0, smoke: 0 };
    this.views = new Map();   // gorilla -> { view, hum, size, i, power }
    this.gone = new Map();    // gorilla -> can't be seen
    this.recent = [];         // { at, dir, t }: for wayAt
    this.fx = [];
    this.logs = [];           // left behind by whoever vanished
    this.ghosts = null;       // your own hands while nobody sees you
    this._since = [0, 0]; this._spent = false; this._stuck = [false, false]; this._pulseT = 0;
    this._p = V(); this._q = V(); this._d = V();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'ninja'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() { return [logMesh(), new SpiralView(this.scene).group, ...this._makeGhosts().map((m) => { m.visible = true; return m; })]; }

  update(dt, { desktop = false } = {}) {
    const p = this.player, can = this.on && !p.helpless, c = this.cooldown;
    c.orb = Math.max(0, c.orb - dt); c.smoke = Math.max(0, c.smoke - dt);
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.08;
    p.sticky = can;
    this._grips(dt, can);
    if (this.left > 0) {
      const was = this.left;
      this.left = this.on && !p.torn ? Math.max(0, this.left - dt) : 0;
      if (this.left < 1 && Math.floor(was * 4) !== Math.floor(this.left * 4)) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.4, 50); // nearly over
    }
    if (this.orb) this._feed(dt);
    p.vanished = this.left > 0;
    p.ninja = packNinja(this.orb, p.vanished);
    if (this.orb) this._strike(dt);
    this._cling();
    this._draw(dt);
    this.fx = this.fx.filter((f) => f.update());
    this.logs = this.logs.filter((l) => l.update(dt));
  }

  // Which grips are down: one = the ball, both at the same moment = smoke
  _grips(dt, can) {
    const p = this.player, S = this._since, held = [0, 1].map((i) => can && p.hands[i].tracked && !p.lost(i) && p.hands[i].curl[1] > 0.6);
    for (let i = 0; i < 2; i++) S[i] = held[i] ? S[i] + dt : 0;
    if (!held[0] && !held[1]) this._spent = false;
    if (held[0] && held[1] && !this._spent && Math.max(S[0], S[1]) < G.smoke.together && this.left === 0) {
      this._spent = true; this.orb = null; // (let go of both before anything else)
      if (this.cooldown.smoke > 0) { for (let i = 0; i < 2; i++) this.api.pulse(i, 0.2, 40); return; }
      this.left = G.smoke.time; this.cooldown.smoke = G.smoke.time + G.smoke.cooldown;
      for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 200);
      return;
    }
    if (this.orb && !held[this.orb.i]) { this.orb = null; this.cooldown.orb = Math.max(this.cooldown.orb, 0.2); }
    if (this.orb || this._spent || this.cooldown.orb > 0) return;
    for (let i = 0; i < 2; i++) if (S[i] > G.orb.wait && S[i] < 1.5 && S[i] >= S[1 - i]) {
      this.orb = { i, age: 0, power: 0, last: null, v: V(), spin: V(), from: null, turned: 0 };
      ninjaSound('form', p.hands[i].view); this.api.pulse(i, 0.6, 120);
      break;
    }
  }

  // The other hand going around the ball makes it stronger. Only real circles count: back and forth cancels out.
  _feed(dt) {
    const o = this.orb, p = this.player, other = p.hands[1 - o.i];
    o.age += dt;
    const to = this._d.copy(other.view).sub(palm(p.hands[o.i], o.i, sizeOf(o.power), this._p)), far = to.length();
    const axis = this._q.set(0, 0, 0);
    if (other.tracked && far > 0.05 && far < G.orb.near) {
      to.divideScalar(far);
      if (o.from) { axis.crossVectors(o.from, to); const s = axis.length(); if (s > 1e-5) axis.multiplyScalar(Math.atan2(s, o.from.dot(to)) / s / Math.max(dt, 1e-3)); o.from.copy(to); } else o.from = to.clone();
    } else o.from = null;
    o.spin.lerp(axis, 1 - Math.exp(-dt / 0.25));
    const speed = Math.min(G.orb.fastest, o.spin.length());
    if (speed > 2 && o.power < 1) {
      const turns = speed * dt / (Math.PI * 2) * (this.left > 0 ? G.orb.ambush : 1), was = o.turned; o.turned += turns;
      o.power = Math.min(1, o.power + turns / G.orb.turns);
      if (Math.floor(o.turned * 2) !== Math.floor(was * 2)) ninjaSound('whirl', p.hands[o.i].view, o.power);
      if (o.power === 1) { ninjaSound('full', p.hands[o.i].view); for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300); this._shock(this._p, null, 0.7, 0.3); }
    }
    if (this._pulseT === 0.08) { this.api.pulse(o.i, 0.06 + 0.35 * o.power, 60); if (speed > 2) this.api.pulse(1 - o.i, 0.12 + 0.2 * o.power, 50); }
  }

  // Does your ball run into someone, or into a block?
  _strike(dt) {
    const o = this.orb, p = this.player, r = sizeOf(o.power), at = palm(p.hands[o.i], o.i, r, V());
    if (!o.last) { o.last = at.clone(); return; }
    o.v.lerp(this._d.subVectors(at, o.last).divideScalar(Math.max(dt, 1e-3)), 0.6);
    const from = o.last.clone(), speed = o.v.length(), n = Math.min(12, Math.ceil(from.distanceTo(at) / 0.08) || 1);
    o.last.copy(at);
    if (o.age < 0.3 || speed < G.orb.fast) return;
    const dir = o.v.clone().divideScalar(speed), q = V();
    for (let k = 1; k <= n; k++) { // (the whole way since the last frame)
      q.lerpVectors(from, at, k / n);
      let hit = false;
      for (const who of [...this.remotes.targets('me'), ...this.remotes.others()]) if (!who.state.torn && !(who.state.orbFlags & 8192) && touched(who.avatar, q, r + 0.07)) { hit = true; break; }
      if (!hit && o.power >= G.orb.drills && speed > G.orb.fast * 1.4) hit = this.world.boxes.some((b) => b.breakable && b.distanceToPoint(q) < r && this.world.distanceTo(q, b, null) < r);
      if (!hit) continue;
      const power = Math.round(o.power * 100);
      this._burst('me', q, dir, power / 100);
      this.api.send(SPIRAL, q.toArray(), dir.toArray(), power);
      this.api.pulse(o.i, 1, 400);
      this.orb = null; p.ninja = packNinja(null, p.vanished); this.cooldown.orb = G.orb.cooldown; this._spent = true;
      return;
    }
  }

  // owner's ball bursts here. Every device works out what that does to the gorillas it moves.
  _burst(owner, o, dir, power) {
    const O = G.orb, now = clock(), full = power >= O.kills, reach = 0.5 + 0.45 * power;
    ninjaSound(full ? 'blast' : 'hit', o, power);
    this.fx.push(new Burst(this.scene, KI, o, 0.7 + 1.5 * power, 0.45 + 0.25 * power));
    this._shock(o, dir, 1.6 + 3 * power, 0.35); if (full) this._shock(o, null, 3, 0.45);
    // Wind that corkscrews away from it
    const x = V().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(), y = V().crossVectors(dir, x), n = Math.round(14 + 34 * power);
    for (let k = 0; k < n; k++) {
      const a = k * 0.55, c = Math.cos(a), s = Math.sin(a), out = 1.5 + 3.5 * power, f = (3 + 13 * k / n) * (0.4 + power);
      this.puffs.add(AIR, o.x + (x.x * c + y.x * s) * 0.2, o.y + (x.y * c + y.y * s) * 0.2, o.z + (x.z * c + y.z * s) * 0.2, dir.x * f + (y.x * c - x.x * s) * out, dir.y * f + (y.y * c - x.y * s) * out, dir.z * f + (y.z * c - x.z * s) * out, 0.35 + 0.3 * power, 0.45 + 0.25 * R(), 1.5);
    }
    if (power >= O.drills) for (const b of [...this.world.boxes]) if (b.breakable && b.distanceToPoint(o) < sizeOf(power) + 0.12) { if (full) this.ruin.shatter(b, dir); else this.ruin.carver.drill(b, o, dir, 0.12 + 0.4 * power); }
    for (const who of this.remotes.targets(owner)) {
      const s = who.state;
      if (Math.min(o.distanceTo(s.torsoPos), o.distanceTo(s.headPos)) > reach + s.girth) continue;
      this.recent = this.recent.filter((r) => now - r.t < 900); this.recent.push({ at: s.torsoPos.clone(), dir: dir.clone(), t: now });
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 350);
      const by = { spiral: now };
      if (full) this.api.hurt(who, { heavy: true, torn: true, bite: holeAt(who.avatar, CHEST, o, dir, O.hole, 0.1), dir, by });
      else this.api.hurt(who, { heavy: power > 0.4, wounds: power > 0.4 ? 2 : 1, dir, by });
      if (s.torn) continue;
      const v = V().set(dir.x, 0, dir.z);
      if (v.lengthSq() > 0.01) v.normalize();
      s.knock(v.multiplyScalar(O.push * (0.4 + 0.6 * power)).setY(O.up * (0.5 + 0.5 * power)));
    }
  }

  _shock(at, dir, reach, seconds) { if (this.fx.length < 20) this.fx.push(new Shock(this.scene, at.clone(), dir, reach, seconds, 0x9fdcff)); }

  // The way something that just hit a gorilla here was going, or null (see Gore).
  wayAt(at) { const n = clock(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 4)?.dir ?? null; }

  // A hand that just took hold of a wall
  _cling() {
    for (const h of this.player.hands) {
      if (h.stuck && !this._stuck[h.index]) { ninjaSound('cling', h.pos); this.api.pulse(h.index, 0.5, 60); this._shock(h.pos, null, 0.28, 0.25); }
      this._stuck[h.index] = !!h.stuck;
    }
  }

  _smoke(at, back) {
    ninjaSound(back ? 'back' : 'smoke', at);
    const add = (n, speed, size, life) => { for (let i = 0; i < n; i++) { const a = R() * 6.283, u = R() * 1.5 - 0.5, q = Math.sqrt(Math.max(0, 1 - u * u)), k = speed * (0.4 + 0.6 * R()); this.puffs.add(SMOKE, at.x + (R() - 0.5) * 0.4, Math.max(0.1, at.y - 0.2 + (R() - 0.5) * 0.7), at.z + (R() - 0.5) * 0.4, Math.cos(a) * q * k, u * k * 0.8, Math.sin(a) * q * k, size * (0.7 + 0.6 * R()), life * (0.7 + 0.6 * R()), 3.2); } };
    add(20, 1.4, 0.6, 1.6); add(12, 4.2, 0.45, 1);
    if (back) return;
    // Only a log is left where they were
    if (this.logs.length > 9) this.logs.shift().dispose();
    this.logs.push(new Log(this.scene, this.world, at, (what, p) => {
      ninjaSound(what === 'hit' ? 'log' : 'puff', p);
      for (let i = 0; i < (what === 'hit' ? 3 : 7); i++) this.puffs.add(what === 'hit' ? DUST : SMOKE, p.x + (R() - 0.5) * 0.4, Math.max(0.08, p.y - 0.05), p.z + (R() - 0.5) * 0.4, (R() - 0.5) * 1.6, 0.3 + R() * 0.6, (R() - 0.5) * 1.6, 0.3, 0.7, 3);
    }));
  }

  _makeGhosts() {
    const mat = this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.3, depthWrite: false });
    return this.remotes.locals[0].avatar.handMeshes.map((g) => {
      const hand = g.getObjectByProperty('isSkinnedMesh', true), m = new THREE.SkinnedMesh(hand.geometry, mat);
      m.bind(hand.skeleton, hand.bindMatrix); m.userData.hand = hand; m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false;
      this.scene.add(m);
      return m;
    });
  }

  _draw(dt) {
    const me = this.remotes.locals[0], all = [me, ...this.remotes.players.values()];
    for (const who of all) {
      const s = who.state, dead = s.torn || !!(s.orbFlags & 8192), n = readNinja(s.ninja || 0), gone = n.gone && !dead, was = this.gone.get(who);
      // Away and back again, each in a cloud of smoke
      if (gone !== !!was && (was !== undefined || !gone)) if (was !== undefined) this._smoke(s.torsoPos, !gone);
      this.gone.set(who, gone);
      if (gone || was) { who.avatar.hidden = gone; who.avatar.setTorn(dead); }

      const orb = n.hand >= 0 && n.hand < 2 && !dead && !who.avatar.gone[n.hand];
      let v = this.views.get(who);
      if (!v) { if (!orb) continue; this.views.set(who, v = { view: new SpiralView(this.scene), hum: new OrbHum(4), size: 0, power: 0, at: V() }); }
      if (orb) { v.i = n.hand; v.power += (n.power - v.power) * (1 - Math.exp(-14 * dt)); }
      v.size = orb ? Math.min(1, v.size + dt / 0.35) : v.size - dt / 0.12;
      if (v.size <= 0) { this._drop(who, v); continue; }
      const r = sizeOf(v.power), h = s.hands[v.i];
      if (orb) palm(h, v.i, r, v.at);
      v.view.show(v.at, r * v.size * (2 - v.size), v.power, h.quat);
      v.hum.level(v.size * (0.35 + 0.65 * v.power), v.at);
    }
    for (const [who, v] of this.views) if (!all.includes(who)) this._drop(who, v);
    for (const who of this.gone.keys()) if (!all.includes(who)) this.gone.delete(who);
    // Your own hands stay faintly visible, just for you.
    this.ghosts ??= this._makeGhosts();
    const see = this.gone.get(me);
    for (let i = 0; i < 2; i++) {
      const m = this.ghosts[i];
      m.visible = !!see && this.player.hands[i].tracked && !me.avatar.gone[i];
      if (!m.visible) continue;
      const hand = m.userData.hand; hand.updateWorldMatrix(true, true); m.matrix.copy(hand.matrixWorld);
    }
    if (see) this.ghostMat.opacity = this.left < 1 ? 0.3 + 0.2 * Math.sin(this.left * 25) : 0.3;
  }

  _drop(who, v) { v.hum.level(0); v.view.dispose(); this.views.delete(who); }

  // Someone else's ball burst (the network layer has checked the numbers).
  receive(o, v, peerId, r) {
    const owner = this.remotes.byPeer(peerId);
    if (owner && r >= 0 && r <= 100) this._burst(owner, V().fromArray(o), V().fromArray(v).normalize(), r / 100);
  }
}
