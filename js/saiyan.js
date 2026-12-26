import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0252.a811';
import { CONFIG } from './config.js?v=261226.0252.a811';
import { kiSound } from './sfx.js?v=261226.0252.a811';
import { Orb, Burst, KI, sharedFx } from './orbfx.js?v=261226.0252.a811';
import { Shock, AIR, DUST, SPARK } from './fistfx.js?v=261226.0252.a811';

// The fourth fighter, Super Saiyan Gorilla:
//   Kamehameha  squeeze both grips and both triggers with your hands close together: a ball of energy grows
//               between them. Once it's full, open your hands but keep them together: a beam bursts out to
//               where your hands point, until you move them apart or it runs out. It follows your hands and
//               burns a trail; aimed down it lifts you up.
//   Teleport    hold a hand to the side of your head: a mark shows the spot you look at. Grip, and you're there.
//               Daybreak: you arrive in a flash that throws back whoever stands within 2.6 metres.
//   Flight      tap A twice; again to stop. The left stick flies you where you look. (A first version.)
//
// Like the other fighters' moves each is one message (see SHOT_GAP in net.js), every device works
// out the same, and applies it only to the gorillas it moves itself.

export const KAME = 8, PORT = 9, SWEEP = 11; // message kinds (10 was a punch, removed at the owner's request)
const CHARGING = 1 << 19;                  // pose flag: the ball between the hands, or the beam
const G = CONFIG.saiyan, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1), R = Math.random;

const BEAM_VS = `
varying vec3 vN, vV; varying float vZ, vA;
uniform float len;
void main() {
  // Thin where it leaves the hands, so it doesn't block your own view.
  vec4 mv = modelViewMatrix * vec4(position.xy * mix(0.22, 1.0, smoothstep(0.0, 4.0, -position.z * len)), position.z, 1.0);
  // Seen as if from the side, or looking along your own beam it would fade away.
  vec3 along = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz), eye = -mv.xyz;
  vN = normalize((modelViewMatrix * vec4(position.xy, 0.0, 0.0)).xyz); vV = normalize(eye - along * dot(eye, along));
  vZ = -position.z * len; vA = atan(position.y, position.x) / 6.2832;
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FS = `
uniform sampler2D map; uniform float time, alpha, len, soft;
varying vec3 vN, vV; varying float vZ, vA;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  float n = texture2D(map, vec2(vA * 2.0 + time * 0.3, vZ * 0.09 - time * 2.6)).r, m = texture2D(map, vec2(vA * 3.0 - time * 0.5, vZ * 0.21 - time * 4.1)).r;
  float ends = smoothstep(0.0, 0.5, vZ) * smoothstep(0.0, 0.4, len - vZ);
  vec3 c; float a;
  if (soft > 1.5) { // two threads of light winding around it, and rings racing along
    float w = abs(fract(vA * 2.0 + vZ * 0.55 - time * 5.0) - 0.5), ring = smoothstep(0.07, 0.0, abs(fract(vZ * 0.22 - time * 4.0) - 0.5));
    a = (smoothstep(0.13, 0.03, w) + ring * 0.8) * ends; c = mix(vec3(0.1, 0.45, 1.0), vec3(0.85, 1.0, 1.0), smoothstep(0.09, 0.02, w) + ring);
  } else if (soft > 0.5) { a = f * f * (0.45 + 0.6 * n) * 0.75 * ends; c = mix(vec3(0.0, 0.16, 0.95), vec3(0.1, 0.55, 1.0), f); } // (dark enough to stand out against the sky)
  else {
    float k = f + (n - 0.5) * 0.7 + (m - 0.5) * 0.4;
    c = mix(vec3(0.03, 0.3, 1.0), vec3(0.3, 0.8, 1.0), smoothstep(0.2, 0.5, k)); c = mix(c, vec3(0.93, 1.0, 1.0), smoothstep(0.55, 0.85, k));
    a = smoothstep(0.02, 0.35, f + (m - 0.5) * 0.3);
  }
  gl_FragColor = vec4(c, a * alpha);
  #include <colorspace_fragment>
}`;
let TUBE = null;

// The look of a beam: a bright core, and a glow around it.
class Beam {
  constructor(scene) {
    this.scene = scene; this.group = new THREE.Group(); this.len = { value: 1 }; this.alpha = { value: 1 };
    TUBE ??= new THREE.CylinderGeometry(1, 1, 1, 28, 40, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    const { noise, time } = sharedFx();
    this.parts = [0, 1, 2].map((soft) => new THREE.Mesh(TUBE, new THREE.ShaderMaterial({
      uniforms: { map: { value: noise }, time, alpha: this.alpha, len: this.len, soft: { value: soft } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS,
      transparent: true, depthWrite: false, side: soft > 1 ? THREE.DoubleSide : THREE.FrontSide,
    })));
    this.parts.forEach((m, i) => { m.renderOrder = [5, 4, 6][i]; m.frustumCulled = false; });
    this.group.add(...this.parts); scene.add(this.group);
  }

  show(from, dir, len, radius, alpha) {
    this.group.position.copy(from); this.group.quaternion.setFromUnitVectors(AHEAD, dir);
    this.len.value = len; this.alpha.value = alpha;
    const w = radius * (1 + 0.06 * Math.sin(clock() / 23));
    this.parts[0].scale.set(w, w, len); this.parts[1].scale.set(w * 2.3, w * 2.3, len); this.parts[2].scale.set(w * 1.75, w * 1.75, len);
  }

  dispose() { this.scene.remove(this.group); for (const m of this.parts) m.material.dispose(); }
}

// Where you'll land: two rings on the ground and a pillar of light. Only you see it.
class Mark {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false;
    const mat = (opacity) => new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 40).rotateX(-Math.PI / 2), mat(1));
    this.inner = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.2, 4).rotateX(-Math.PI / 2), mat(0.9));
    this.pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 28, 1, true).translate(0, 0.8, 0), mat(0.16));
    this.group.add(this.ring, this.inner, this.pillar);
    scene.add(this.group);
  }

  show(at) {
    this.group.visible = !!at;
    if (!at) return;
    const t = clock() / 1000;
    this.group.position.copy(at); this.group.position.y += 0.03;
    this.inner.rotation.y = t * 2.5; this.ring.scale.setScalar(1 + 0.08 * Math.sin(t * 9));
  }
}

export class Saiyan {
  // powers: the HollowPurple, which knows if powers are on and which fighter is chosen; ruin: digs and drills
  // api: { hurt(who, hit), send(kind, origin, dir, r), pulse(hand, strength, ms) }
  constructor(scene, world, player, remotes, powers, ruin, puffs, api) {
    Object.assign(this, { scene, world, player, remotes, powers, ruin, puffs, api });
    this.charge = 0;          // 0-1: the ball between your hands
    this.cooldown = { kame: 0, port: 0 };
    this.beams = [];          // { owner, start, o, dir, len, view, ball, tip, inside, dust }
    this.shocks = []; this.bursts = [];
    this.balls = new Map();   // gorilla -> { orb, size } while charging
    this.flying = false;
    this.mark = new Mark(scene);
    this.spot = null;         // where a teleport would take you
    this.recent = [];         // { at, dir, t }: for wayAt
    this.dawns = new Map();   // whose teleport last threw people back, and when
    this._port = 0; this._ported = false; this._pulseT = 0;
    this._fly = V(); this._p = V(); this._q = V(); this._d = V(); this._n = V(); this._spot = V(); this._turn = new THREE.Quaternion();
  }

  get on() { return this.powers.enabled && this.powers.fighter === 'saiyan'; }

  // One of everything, for the graphics chip to prepare (see Gore.warmUp).
  samples() { const orb = new Orb(this.scene, KI), mark = new Mark(this.scene); orb.group.visible = mark.group.visible = true; return [mark.group, new Beam(this.scene).group, orb.group, new Burst(this.scene, KI, V(), 1, 1e6).group]; }

  // input: where the hands are in the play space. port: a key that stands for the hand at your head; kame: a key that stands for both grips and triggers
  // All that's in flight is gone (js/rewind.js)
  undo() { for (const b of this.beams) { b.view.dispose(); b.ball.dispose(); b.tip.dispose(); } this.beams = []; }

  update(dt, input, { desktop = false, port = false, kame = false } = {}) {
    for (const k in this.cooldown) this.cooldown[k] = Math.max(0, this.cooldown[k] - dt);
    if ((this._pulseT -= dt) <= 0) this._pulseT = 0.08;
    this._kame(dt, desktop, kame);
    this._teleport(dt, input, desktop, port);
    this._drawBalls(dt);
    this._moveBeams(dt);
    this.shocks = this.shocks.filter((s) => s.update());
    this.bursts = this.bursts.filter((b) => b.update());
  }

  // ---------- Kamehameha ----------
  // Squeeze both hands (grip and trigger) close together until it's full, then open them to let it go.
  _kame(dt, desktop, key) {
    const p = this.player, H = p.hands, can = this.on && !p.helpless && H[0].tracked && H[1].tracked, beam = this.beams.find((b) => b.owner === 'me');
    const apart = can ? H[0].view.distanceTo(H[1].view) : 9, together = can && (apart < (this.charge > 0 || beam ? G.kame.apart : G.kame.together) || (desktop && (this.charge > 0 || !!beam)));
    // (While it grows a finger may slip a little. On a computer a key stands for squeezing.)
    const firm = this.charge > 0 ? 0.4 : 0.7, squeezed = desktop ? key : H.every((h) => h.curl[0] > firm && h.curl[1] > firm), open = desktop ? !key : H.every((h) => h.curl[0] < 0.3 && h.curl[1] < 0.3);
    if (beam) this._hold(beam, together, dt);
    const full = this.charge === 1;
    if (!together || this.cooldown.kame > 0 || (!squeezed && !full)) this.charge = 0; // moved apart, or let go too early
    else if (squeezed) this.charge = Math.min(1, this.charge + dt / G.kame.charge);
    if (this.charge > 0 && this._pulseT === 0.08) for (let i = 0; i < 2; i++) this.api.pulse(i, full ? 1 : 0.1 + 0.5 * this.charge, 60); // (strong: ready)
    if (full && this.charge === 1 && open) {
      this.charge = 0; this.cooldown.kame = G.kame.cooldown;
      const o = this._between(p, V()), dir = this._aim(p, V());
      this._fire(o, dir, 'me');
      this.api.send(KAME, o.toArray(), dir.toArray(), 0);
      for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 900);
    }
    if (this.charge > 0 || this.beams.some((b) => b.owner === 'me' && !b.over)) p.orbFlags |= CHARGING;
  }

  // Your beam while it lasts
  _hold(b, on, dt) {
    const K = G.kame, p = this.player;
    if (b.over) return;
    if (!on) { b.over = true; b.time = Math.min(b.time, b.t + 0.2); return; }
    if ((b.next -= dt) <= 0) { // it burns a trail where you sweep it
      b.next = K.every;
      this._burn(b.o, b.dir, false); this.api.send(SWEEP, b.o.toArray(), b.dir.toArray(), 0);
    }
    if (this._pulseT === 0.08) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.55, 60);
    if (b.dir.y < -0.5) { // aimed down it lifts you
      const v = this.flying ? this._fly : p.velocity;
      v.addScaledVector(b.dir, -K.recoil * dt); v.y = Math.min(v.y, 8);
    }
  }

  _between(state, out) { const [a, b] = state.hands; return out.addVectors(a.view || a.pos, b.view || b.pos).multiplyScalar(0.5); }

  // Where both hands point together (when they point at each other: where you look)
  _aim(state, out) {
    out.set(0, 0, 0);
    for (const h of state.hands) if (h.quat) out.add(this._n.copy(AHEAD).applyQuaternion(h.quat));
    return out.lengthSq() > 0.3 ? out.normalize() : out.copy(AHEAD).applyQuaternion(state.headQuat).normalize();
  }

  // How far a beam gets before something stops it
  _reach(o, dir) {
    let d = 0.3;
    for (let i = 0; i < 160 && d < G.kame.reach; i++) { const s = this.world.signedDistance(this._p.copy(o).addScaledVector(dir, d)); if (s < 0.06) break; d += Math.max(0.1, s); }
    return Math.min(d, G.kame.reach);
  }

  _fire(o, dir, owner) {
    kiSound('beam', o);
    this.bursts.push(new Burst(this.scene, KI, o, 1.3, 0.4));
    this.shocks.push(new Shock(this.scene, o.clone(), dir, 6, 0.4, 0xa8e6ff));
    this._burn(o, dir, true);
    this.beams.push({ owner, start: clock(), t: 0, time: G.kame.time, next: G.kame.every, quiet: 0, over: false, o: o.clone(), dir: dir.clone(), len: 0, view: new Beam(this.scene), ball: new Orb(this.scene, KI), tip: new Orb(this.scene, KI), inside: new Map(), dust: 0 });
  }

  // It bores through every block on this line, and blows a hole where that meets the ground.
  // (The line comes in a message, so the damage is the same for everyone.)
  _burn(o, dir, first) {
    const at = this._d;
    for (const b of [...this.world.boxes]) if (b.breakable) for (let d = 0.2; d < G.kame.reach; d += 0.2) if (this.world.distanceTo(at.copy(o).addScaledVector(dir, d), b, null) < G.kame.radius * 0.5) { this.ruin.carver.drill(b, at, dir, 0.4); break; }
    const len = this._reach(o, dir), end = V().copy(o).addScaledVector(dir, len);
    if (len < G.kame.reach && end.y < 0.4) {
      this.ruin.dig([{ x: end.x, z: end.z, r: first ? 1.7 : 1.1, depth: first ? 0.65 : 0.42 }]);
      for (let i = 0; i < (first ? 20 : 5); i++) this.ruin.rock(at.set(end.x + (R() - 0.5) * 2, 0.2, end.z + (R() - 0.5) * 2), V().set((R() - 0.5) * 7 + dir.x * 3, 3 + R() * 6, (R() - 0.5) * 7 + dir.z * 3), 0.08 + R() * 0.28);
      if (first) { kiSound('hit', end); this.shocks.push(new Shock(this.scene, end, null, 4, 0.5, 0xa8e6ff)); }
    }
  }

  _moveBeams(dt) {
    const K = G.kame, now = clock();
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i], t = (now - b.start) / 1000, s = b.owner === 'me' ? this.player : b.owner?.state;
      b.t = t;
      const gone = s && (s.torn || s.orbFlags & 8192 || (b.owner !== 'me' && !this.remotes.has(b.owner)));
      // Someone else let go: their flag says so.
      if (s && b.owner !== 'me' && !b.over) { b.quiet = s.orbFlags & CHARGING ? 0 : b.quiet + dt; if (b.quiet > 0.2 && t > 0.5) { b.over = true; b.time = Math.min(b.time, t + 0.2); } }
      if (gone || t > b.time) { b.view.dispose(); b.ball.dispose(); b.tip.dispose(); this.beams.splice(i, 1); continue; }
      if (s) { // it stays at the hands, and swings heavily after where they point
        this._between(s, b.o);
        b.dir.lerp(this._aim(s, this._q), 1 - Math.exp(-5 * dt)).normalize();
      }
      b.len = Math.min(t * K.speed + 0.3, this._reach(b.o, b.dir));
      const swell = Math.min(1, t * 8) * Math.min(1, Math.max(0, b.time - t) * 6), end = this._d.copy(b.o).addScaledVector(b.dir, b.len);
      b.view.show(b.o, b.dir, b.len, K.radius * swell, swell);
      b.ball.show(b.o, (b.owner === 'me' ? 0.08 : 0.22) * swell); b.tip.show(end, 0.55 * swell); // (a small ball for you, or it would hide the beam)
      for (b.dust += dt * 22; b.dust >= 1; b.dust--) {
        if (b.len < K.reach - 1 && b.len >= this._reach(b.o, b.dir) - 0.01) this.puffs.add(DUST, end.x, end.y + 0.1, end.z, (R() - 0.5) * 6 - b.dir.x * 3, 1 + R() * 3, (R() - 0.5) * 6 - b.dir.z * 3, 0.7 + R() * 0.7, 0.8 + R() * 0.7, 2.5);
        this.puffs.add(AIR, b.o.x + (R() - 0.5) * 0.9, b.o.y + (R() - 0.5) * 0.9, b.o.z + (R() - 0.5) * 0.9, b.dir.x * 22, b.dir.y * 22, b.dir.z * 22, 0.5, 0.35, 1);
      }
      for (const who of this.remotes.targets(b.owner)) {
        const at = who.state.torsoPos, along = this._q.subVectors(at, b.o).dot(b.dir);
        if (along < 0 || along > b.len + 0.5 || this._q.addScaledVector(b.dir, -along).length() > K.radius + CONFIG.torsoRadius + who.state.girth) { const x = b.inside.get(who); if (x) x.in = false; continue; }
        // It burns deeper every second they're in it, and after three seconds in a row nothing is left of them. Out of it for more
        // than a moment, and it starts over. (Real time, so it's the same on slow devices.
        // One long frame with them inside before and after it isn't a moment outside.)
        let x = b.inside.get(who);
        if (!x) b.inside.set(who, x = { seen: -9, total: 0, next: 0, hit: false, in: false });
        const first = !x.in && t - x.seen > K.slip, was = first ? 0 : x.total;
        x.total = first ? 0 : was + t - x.seen; x.seen = t; x.in = true;
        const kill = x.total >= K.kill;
        if (first || kill || Math.floor(x.total) > Math.floor(was)) { this._note(at, b.dir); this.api.hurt(who, { heavy: kill, torn: kill, atoms: kill, wounds: 1, dir: b.dir, by: b }); }
        if (!x.hit) { x.hit = true; kiSound('hit', at); }
        if (t >= x.next) { x.next = t + 0.25; this._note(at, b.dir); if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 1, kill ? 500 : 260); }
        if (who.state.torn) continue;
        // Carried along inside it, up to where it ends. It only holds them gently: sweep it away too fast and they fall out.
        const off = this._q.subVectors(at, b.o); off.addScaledVector(b.dir, -off.dot(b.dir)).multiplyScalar(-K.hold);
        who.state.drag(off.addScaledVector(b.dir, along < b.len - 0.4 ? K.push : 0).setY(off.y - CONFIG.gravity * dt));
      }
    }
  }

  _stateOf(b) { return b.owner === 'me' ? this.player : b.owner?.state; }

  // The ball between everyone's hands
  _drawBalls(dt) {
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const on = !this.beams.some((b) => this._stateOf(b) === who.state) && !who.state.torn && !(who.state.orbFlags & 8192) && who.state.orbFlags & CHARGING;
      let b = this.balls.get(who);
      if (!b) { if (!on) continue; this.balls.set(who, b = { orb: new Orb(this.scene, KI), size: 0 }); kiSound('charge', this._between(who.state, this._p)); }
      b.size = on ? Math.min(1, b.size + dt / G.kame.charge) : 0;
      if (!on) { b.orb.dispose(); this.balls.delete(who); continue; }
      const at = this._between(who.state, this._p);
      b.orb.show(at, 0.03 + 0.1 * b.size);
      if (R() < dt * 14) { const a = R() * 6.28, t = who.state.torsoPos; this.puffs.add(DUST, t.x + Math.cos(a) * 0.9, t.y - 0.15, t.z + Math.sin(a) * 0.9, Math.cos(a) * 1.5, 0.8 + R(), Math.sin(a) * 1.5, 0.35, 0.8, 2); } // the ground trembles
      if (R() < dt * 30) { const a = R() * 6.28, u = R() * 2 - 1, q = Math.sqrt(1 - u * u) * 0.9, x = Math.cos(a) * q, z = Math.sin(a) * q; this.puffs.add(AIR, at.x + x, at.y + u * 0.9, at.z + z, -x * 3.2, -u * 2.9, -z * 3.2, 0.12, 0.28, 0); } // drawn in
    }
    for (const [who, b] of this.balls) if (!who.me && !this.remotes.has(who)) { b.orb.dispose(); this.balls.delete(who); }
  }

  // ---------- Teleport ----------
  _teleport(dt, input, desktop, key) {
    const p = this.player, can = this.on && !p.helpless && this.charge === 0 && this.cooldown.port === 0
      && (desktop || p.hands[0].view.distanceTo(p.hands[1].view) > G.kame.together); // (hands together is the Kamehameha)
    let aim = -1, grip = false;
    if (can && desktop) { if (key) { aim = 1; grip = true; } } else if (can) for (let i = 0; i < 2; i++) {
      const h = input.hands[i];
      if (!h || !p.hands[i].tracked) continue;
      const d = this._q.copy(h).sub(input.head).applyQuaternion(this._turn.copy(input.headQuat).invert()); // seen from the head
      const side = Math.abs(d.x);
      if (side < 0.07 || side > 0.26 || Math.abs(d.y) > 0.17 || d.z < -0.15 || d.z > 0.2) continue;
      if (aim < 0 || p.hands[i].curl[1] > 0.6) aim = i;
      grip ||= p.hands[i].curl[1] > 0.6;
    }
    if (desktop ? !key : p.hands.every((h) => h.curl[1] <= 0.6)) this._ported = false; // let go before the next one
    this.spot = aim >= 0 && !this._ported ? this._lookSpot() : null;
    if (this.spot && this.allowed && !this.allowed(this.spot)) this.spot = null; // (not out of a domain)
    this.mark.show(this.spot);
    if (!this.spot || !grip) { this._port = 0; return; }
    if (this._port === 0) this.api.pulse(aim, 0.4, 60);
    if ((this._port += dt) < G.port.wait) return;
    this._go(this.spot);
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 150);
  }

  // The spot you look at where there's room to stand, or null. (Looking at a wall: the ground before it.)
  _lookSpot() {
    const w = this.world, p = this.player, dir = this._d.copy(AHEAD).applyQuaternion(p.headQuat), at = this._p, n = this._n;
    let d = 0.2, s = 1;
    for (let i = 0; i < 200 && d < G.port.reach; i++) { s = w.signedDistance(at.copy(p.headPos).addScaledVector(dir, d)); if (s < 0.03) break; d += Math.max(0.03, s); }
    if (s >= 0.03) return null; // nothing there
    w.signedDistance(at, n);
    at.addScaledVector(n, 0.04);
    if (n.y < 0.6) {
      at.addScaledVector(n, 0.4);
      for (let i = 0; i < 200 && (s = w.signedDistance(at, n)) > 0.03; i++) { at.y -= Math.max(0.03, s); if (at.y < -8) return null; }
      if (n.y < 0.6) return null;
    }
    const out = this._spot.copy(at);
    for (const y of [0.3, 0.65]) if (w.signedDistance(at.copy(out).setY(out.y + y)) < 0.17) return null; // no room
    return out;
  }

  _go(spot) {
    const p = this.player, from = p.torsoPos.clone(), by = V().copy(spot).setY(spot.y + CONFIG.torsoRadius + 0.05).sub(from), d = by.length();
    this._port = 0; this._ported = true; this.cooldown.port = G.port.cooldown;
    if (d < 0.3) return;
    const dir = by.clone().divideScalar(d);
    this.api.send(PORT, from.toArray(), dir.toArray(), d); // (before going: it has to start where they are)
    p.rig.position.add(by); p.rig.updateMatrixWorld();
    p.velocity.set(0, 0, 0); this._fly.set(0, 0, 0);
    p.resetHands();
    this._flash(from, dir, d, 'me');
  }

  _flash(from, dir, d, owner) {
    const to = from.clone().addScaledVector(dir, d);
    for (const at of [from, to]) {
      this.shocks.push(new Shock(this.scene, at.clone(), null, 1.1, 0.25, 0xfff0b0));
      this.puffs.blast(AIR, 16, at, UP, { speed: 6, spread: 0.6, size: 0.4, life: 0.35, drag: 2, from: 0.2 });
      kiSound('port', at);
    }
    // Daybreak: it doesn't wound, it only makes room
    const D = G.port.burst, now = clock(); if (now - (this.dawns.get(owner) ?? -1e9) < D.again * 1000) return;
    this.dawns.set(owner, now); kiSound('dawn', to); this.bursts.push(new Burst(this.scene, KI, to, D.reach * 0.7, 0.35)); this.shocks.push(new Shock(this.scene, to.clone(), null, D.reach, 0.35, 0xffd23c));
    for (const who of this.remotes.targets(owner)) {
      const s = who.state, v = this._q.subVectors(s.torsoPos, to); if (s.torn || v.length() > D.reach + s.girth) continue;
      if (who.me) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 200);
      v.setY(0); if (v.lengthSq() < 0.01) v.copy(dir).setY(0); this.api.attacked(who, {});
      s.knock(V().copy(v).normalize().multiplyScalar(D.push).setY(D.up));
    }
  }

  _note(at, dir) { const now = clock(); this.recent = this.recent.filter((r) => now - r.t < 900); this.recent.push({ at: at.clone(), dir: dir.clone(), t: now }); }
  // The way something that just hit a gorilla here was going, or null (see Gore).
  wayAt(at) { const n = clock(); return this.recent.find((r) => n - r.t < 900 && r.at.distanceTo(at) < 4)?.dir ?? null; }

  // Someone else's move (the network layer has checked the numbers).
  receive(kind, o, v, peerId, r) {
    const owner = this.remotes.byPeer(peerId), from = V().fromArray(o), dir = V().fromArray(v).normalize();
    if (kind === KAME) { if (this.beams.length < 6) this._fire(from, dir, owner); } else if (kind === SWEEP) this._burn(from, dir, false); else if (r > 0 && r <= G.port.reach + 10) this._flash(from, dir, r, owner);
  }

  // ---------- Flight (a first version; the owner wants to work on how it feels later) ----------
  toggleFlight() {
    if (!this.on || this.player.helpless) return;
    this.flying = !this.flying;
    if (this.flying) this._fly.set(0, G.fly.lift, 0);
    kiSound(this.flying ? 'fly' : 'land', this.player.torsoPos);
    for (let i = 0; i < 2; i++) this.api.pulse(i, 0.7, this.flying ? 250 : 100);
  }

  // Call before the player moves. stick: [right, back], -1 to 1. It only sets how fast the body goes, and takes
  // away the gravity that js/player.js is about to add; hands and walls work as ever.
  fly(dt, stick) {
    const p = this.player;
    if (this.flying && (!this.on || p.torn)) this.flying = false;
    if (!this.flying || p.frozen) return;
    if (p.knockT > 0) { this._fly.copy(p.velocity); return; } // hit: they're thrown, then catch themselves
    const [x, z] = stick.map((a) => (Math.abs(a) > 0.15 ? a : 0));
    const goal = this._q.set(x, 0, z).applyQuaternion(p.headQuat).multiplyScalar(G.fly.speed);
    this._fly.lerp(goal, 1 - Math.exp(-3.5 * dt));
    p.velocity.copy(this._fly); p.velocity.y -= CONFIG.gravity * dt;
  }
}
