import * as THREE from 'three';
import { clock } from './clock.js?v=261224.1824.d239';
import { CONFIG } from './config.js?v=261224.1824.d239';
import { SHRINE } from './king.js?v=261224.1824.d239';
import { ShrineView } from './shrine.js?v=261224.1824.d239';
import { orbSound, slashSound, clashSound } from './sfx.js?v=261224.1824.d239';
import { Clash, Shaking, packEffort, effortOf } from './clash.js?v=261224.1824.d239';
import { Shock } from './fistfx.js?v=261224.1824.d239';
import { VOID, sharedFx, dustPoints } from './orbfx.js?v=261224.1824.d239';

// Domain expansions. Two fighters, two domains:
//
// Malevolent Shrine (King of Capuchins): hold both grips, A and X for five seconds. A giant head
// rises behind you and everyone around but you is slashed without end until it's over. Its
// picture is in js/shrine.js.
//
// Infinite Void (Strongest Gorilla of Today). Hold A + grip on the right hand for five seconds and a black
// sphere swallows everything around you. Inside there is only space and a black hole, and
// everyone in it but you is frozen until it breaks.
//
// Two domains that overlap clash (js/clash.js). Someone caught in a domain can still open their own,
// faster than usual: that's the only way to fight back.
//
// Nobody gets out of someone else's domain (see contain): not by running, flying, being thrown or teleporting,
// and who dies in one comes back in it. Only the caster can leave. You can walk in, though.
//
// They're sent like a shot (kind 3 or 6: where, and which way the caster looks). Every player then runs
// the same sphere and freezes only themselves (and the host the NPCs). The void belongs to the first fighter's powers: same switch
// and same end date (none now) as js/purple.js.

const C = CONFIG.purple.domain, KD = CONFIG.king.domain, VERDICT = 12;
const npcNumber = (id) => +id.slice(3) + 1; // 'npc12' -> 13 (0 means: a player's)
const WALL = 0.35; // how far from the edge your body is stopped
const BREAK = 0.8; // seconds the sphere takes to fall apart

// Everything around you is drawn by direction only, as if it were endlessly far away.
const SKY_VS = `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SKY_FS = `
uniform sampler2D map; uniform float time, flash, gone, floorDisc; uniform vec4 cut;
uniform vec3 hole, side, over, centre;
varying vec3 vW;
void main() {
  if (dot(vW, cut.xyz) > cut.w) discard; // (the other side belongs to someone else, see clash.js)
  vec3 d = normalize(vW - cameraPosition);
  vec3 c0 = vW - centre;
  // Falling apart in patches at the end.
  float crack = 0.0;
  if (gone > 0.0) {
    float q = texture2D(map, (c0.xz + c0.y * 0.7) * 0.06).r;
    float left = q - gone * 1.1;
    if (left < 0.0) discard;
    crack = smoothstep(0.08, 0.0, left);
  }
  // Clouds of light
  vec2 p = d.xz / (1.0 + abs(d.y));
  float n1 = texture2D(map, p * 0.55 + time * 0.004).r, n2 = texture2D(map, p * 1.3 - time * 0.007 + n1 * 0.25).r;
  float cloud = smoothstep(0.45, 0.95, n1 * 0.55 + n2 * 0.6);
  vec3 c = vec3(0.004, 0.005, 0.02) + mix(vec3(0.03, 0.09, 0.42), vec3(0.32, 0.08, 0.5), n2) * cloud * 0.9;
  // Stars
  float s = texture2D(map, p * 17.0).r * texture2D(map, p * 23.0 + 0.37).r;
  c += vec3(0.8, 0.9, 1.0) * smoothstep(0.5, 0.62, s);
  // The black hole: a ring of light around nothing, with a glowing disc across it.
  float f = dot(d, hole);
  if (f > 0.0) {
    vec2 h = vec2(dot(d, side), dot(d, over)) / f;
    h = mat2(0.97, 0.24, -0.24, 0.97) * h;
    float r = length(h);
    float a = atan(h.y, h.x) / 6.2832;
    c *= smoothstep(0.3, 0.75, r);
    float swirl = texture2D(map, vec2(a * 2.0 - time * 0.03, r * 1.2 - time * 0.02)).r;
    c += vec3(0.45, 0.7, 1.0) * pow(smoothstep(0.62, 0.32, r), 2.0) * smoothstep(0.29, 0.34, r) * swirl;
    c += vec3(1.0) * smoothstep(0.022, 0.0, abs(r - 0.315)) * 1.3;
    vec2 e = vec2(h.x, h.y * 7.0);
    float rd = length(e);
    float streak = texture2D(map, vec2(atan(e.y, e.x) / 6.2832 * 2.0 + time * 0.06, rd * 1.5)).r;
    float disc = smoothstep(0.36, 0.46, rd) * smoothstep(1.35, 0.5, rd) * (h.y < 0.0 ? 1.0 : smoothstep(0.29, 0.33, r));
    c = mix(c, mix(vec3(0.35, 0.45, 1.0), vec3(1.0, 0.98, 0.95), streak * 1.2) * (0.5 + streak), disc);
  }
  if (floorDisc > 0.5) { // rings running outwards, so you can still tell where the ground is
    float r = length(c0.xz);
    float w = abs(fract(r * 0.5 - time * 0.25) - 0.5);
    c = c * 0.75 + vec3(0.25, 0.5, 1.0) * smoothstep(0.035, 0.0, w) * 0.45 * smoothstep(9.0, 1.0, r);
  } else if (gl_FrontFacing) { // from outside: a black ball with a glowing edge
    float edge = 1.0 - abs(dot(normalize(c0), d));
    c = c * 0.35 + vec3(0.35, 0.55, 1.0) * pow(edge, 4.0);
  }
  c = mix(c, vec3(0.95, 0.98, 1.0), clamp(flash + crack, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
// Lights drifting around you, at every depth.
const DRIFT_VS = `
attribute vec4 seed; uniform float time, viewH; uniform vec4 cut; varying float vA;
void main() {
  float r = pow(seed.x, 0.5) * 0.96, a = seed.y * 6.2832 + time * (0.02 + 0.03 * seed.w);
  float y = seed.z * sqrt(1.0 - r * r) * 0.95;
  vec4 mv = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
  vA = (0.5 + 0.5 * sin(time * (1.0 + seed.w * 2.0) + seed.y * 40.0)) * smoothstep(0.3, 1.0, -mv.z);
  gl_PointSize = clamp((0.02 + 0.05 * seed.w * seed.w) * viewH * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z), 1.5, 40.0);
  gl_Position = projectionMatrix * mv;
  if (dot((modelMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0)).xyz, cut.xyz) > cut.w) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const DRIFT_FS = `
varying float vA;
void main() {
  float g = smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0);
  gl_FragColor = vec4(mix(vec3(0.4, 0.65, 1.0), vec3(1.0), g * g), g * vA);
  #include <colorspace_fragment>
}`;

let shapes = null;
function getShapes() {
  if (shapes) return shapes;
  const drift = new THREE.BufferGeometry(), N = 420;
  drift.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  drift.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: N * 4 }, Math.random), 4));
  drift.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  return shapes = { ball: new THREE.SphereGeometry(1, 48, 32), disc: new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), drift };
}

// One sphere: the picture, not the effect on players.
class VoidSphere {
  constructor(scene, centre, dir) {
    const { ball, disc, drift } = getShapes(), fx = sharedFx();
    this.scene = scene; this.centre = centre;
    const hole = dir.clone().setY(0);
    if (hole.lengthSq() < 1e-4) hole.set(0, 0, -1);
    hole.normalize().setY(0.42).normalize();
    const side = new THREE.Vector3().crossVectors(hole, new THREE.Vector3(0, 1, 0)).normalize();
    this.cut = { value: new THREE.Vector4(0, 0, 0, 1) };
    const u = this.u = {
      cut: this.cut, map: { value: fx.noise }, time: fx.time, viewH: fx.viewH, flash: { value: 1 }, gone: { value: 0 }, centre: { value: centre },
      hole: { value: hole }, side: { value: side }, over: { value: new THREE.Vector3().crossVectors(side, hole) }, floorDisc: { value: 0 },
    };
    const sky = (o) => new THREE.ShaderMaterial({ uniforms: { ...u, ...o }, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.DoubleSide });
    this.ball = new THREE.Mesh(ball, sky({}));
    this.disc = new THREE.Mesh(disc, sky({ floorDisc: { value: 1 } }));
    this.drift = new THREE.Points(drift, new THREE.ShaderMaterial({ uniforms: u, vertexShader: DRIFT_VS, fragmentShader: DRIFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.ball.position.copy(centre); this.drift.position.copy(centre);
    this.disc.position.set(centre.x, 0.015, centre.z);
    this.parts = [this.ball, this.disc, this.drift];
    scene.add(...this.parts);
  }

  update(radius, age, gone) {
    this.ball.scale.setScalar(radius); this.drift.scale.setScalar(radius);
    this.disc.scale.setScalar(Math.sqrt(Math.max(1e-4, radius * radius - this.centre.y * this.centre.y)));
    // One soft flash of white as it closes, then darkness.
    this.u.flash.value = 0.85 * Math.max(0, 1 - Math.max(0, age - C.grow) / 0.9);
    this.u.gone.value = gone;
    this.drift.visible = gone === 0;
  }

  dispose() {
    this.scene.remove(...this.parts);
    for (const o of this.parts) o.material.dispose();
  }
}

export class Domain {
  // powers: the HollowPurple (for its switch, its end date, and to show the charge on the finger); king: the King
  // api: { hurt(who, hit), send(kind, origin, dir), pulse(hand, strength, ms) }
  constructor(scene, player, remotes, powers, king, api) {
    this.king = king;
    this.scene = scene; this.player = player; this.remotes = remotes; this.powers = powers; this.api = api;
    this.charge = 0;    // 0-1 while holding
    this.cooldown = 0;
    this.spheres = [];  // { kind, owner, view, centre, start, radius, ending, next }
    this.clashes = [];
    this.shaking = new Shaking();
    this.shocks = [];
    this.decides = () => true; // is this the device that says who won a clash? (main.js)
    this.puffs = null;
    this.marks = [];    // light streaming into the heads of frozen players
    this._pulseT = 0; this._wallT = 0; this._n = new THREE.Vector3(); this._by = new THREE.Vector3();
    this._look = new THREE.Vector3();
  }

  // Call before the player moves, so a frozen player doesn't.
  update(dt, holding, input = null, desktop = true) {
    const p = this.player, P = this.powers, K = this.king, king = K.on;
    this.cooldown = Math.max(0, this.cooldown - dt);
    // A finished purple orb sits on the right hand: that comes first.
    const can = holding && (king || P.on) && this.cooldown === 0 && !p.torn && P.merged === 0 && !p.lost(1) && !(king && p.lost(0));
    this.charge = can ? this.charge + dt / (this.trapped ? CONFIG.clash.trapped : (king ? KD : C).hold) : 0;
    if (this.charge > 0 && (this._pulseT -= dt) <= 0) {
      this._pulseT = 0.1;
      for (let i = king ? 0 : 1; i < 2; i++) this.api.pulse(i, 0.1 + 0.8 * this.charge * this.charge, 60);
    }
    if (this.charge >= 1) this._cast();
    P.voidCharge = king ? 0 : this.charge; K.domainCharge = king ? this.charge : 0; K.domainHeld = holding && king;
    P.domainHeld = holding && P.merged === 0; // (also just after opening it, or Red would start charging)
    if (input) this.shaking.update(dt, input, desktop);
    this._clash(dt);
    this._run();
  }

  // Are you inside someone else's?
  get trapped() { return this.spheres.some((s) => s.owner !== 'me' && !s.ending && !s.clash && this.player.torsoPos.distanceTo(s.centre) < s.radius); }

  _cast() {
    const p = this.player, kind = this.king.on ? SHRINE : VOID;
    this.charge = 0;
    this.cooldown = (kind === SHRINE ? KD : C).cooldown;
    const dir = this._look.set(0, 0, -1).applyQuaternion(p.headQuat).clone();
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 400);
    this._open(p.torsoPos.clone(), dir, 'me', kind);
    this.api.send(kind, p.torsoPos.toArray(), dir.toArray());
  }

  // An NPC (which this device moves) opens one: either kind, whatever anyone's fighter is.
  castFor(npc) {
    if (this.spheres.length >= 4) return false;
    const kind = Math.random() < 0.5 && this.powers.active ? VOID : SHRINE, p = npc.state, at = p.torsoPos.clone(), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(p.headQuat).setY(0).normalize();
    this._open(at, dir, npc, kind);
    this.api.send(kind, p.torsoPos.toArray(), dir.toArray(), npcNumber(npc.id));
    return true;
  }

  // Someone else's (the network layer has checked the numbers). npc: its number, if one of the host's NPCs did it.
  receive(kind, origin, dir, peerId, npc = 0) {
    if ((kind === VOID && !this.powers.active) || this.spheres.length >= 4) return;
    let owner = this.remotes.byPeer(peerId);
    if (npc) { owner = null; for (const [id, r] of this.remotes.npcs) if (npcNumber(id) === npc) owner = r; }
    this._open(new THREE.Vector3().fromArray(origin), new THREE.Vector3().fromArray(dir), owner, kind);
  }

  _open(centre, dir, owner, kind = VOID) {
    centre.y = Math.min(Math.max(centre.y, 0.3), C.radius * 0.7);
    const color = owner === 'me' ? this.remotes.locals[0].avatar.fur.color : owner?.avatar.fur.color ?? new THREE.Color(0x3b2f2a);
    const view = kind === SHRINE ? new ShrineView(this.scene, centre, dir, color) : new VoidSphere(this.scene, centre, dir);
    const now = clock();
    this.spheres.push({ kind, shrine: kind === SHRINE, owner, centre, dir, view, full: (kind === SHRINE ? KD : C).radius, clash: null, born: now, start: now, radius: 0, ending: false, next: 0, cuts: 0, fate: new Map() });
    if (kind === SHRINE) slashSound('shrine', centre); else orbSound('fire', VOID, centre);
  }

  // ---------- Clashes ----------
  _who(s) { return s.owner === 'me' ? this.remotes.locals[0] : s.owner; }
  _alive(s) { const w = this._who(s); return !!w && !w.state.torn && !(w.state.orbFlags & 8192) && (s.owner === 'me' || w.npc && this.remotes.locals.includes(w) || this.remotes.has(w)); }
  _meet(a, b) { return a !== b && !a.ending && !b.ending && a.owner !== b.owner && a.centre.distanceTo(b.centre) < (a.full + b.full) * 0.92; }

  _clash(dt) {
    const S = this.spheres, locals = this.remotes.locals;
    for (const a of S) for (const b of S) if (!a.clash && !b.clash && this._meet(a, b)) {
      const name = (s) => (s.owner === 'me' ? 'YOU' : this._who(s)?.avatar._name ?? '???');
      this.clashes.push(a.clash = b.clash = new Clash(this.scene, a, b, [name(a), name(b)], this.puffs));
      for (const s of [a, b]) if (s.owner?.npc) s.skill = 0.3 + Math.random() * 0.35;
      if (a.owner === 'me' || b.owner === 'me') { this.shaking.level = 0; for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 600); }
    }
    for (const w of locals) w.state.clashFlags = 0;
    for (const c of [...this.clashes]) {
      const pair = [c.a, c.b];
      for (const s of pair) { // those this device moves say how hard they push
        const w = this._who(s);
        if (!w || !locals.includes(w)) continue;
        const e = s.owner === 'me' ? this.shaking.level : s.skill + 0.2 * Math.sin(c.t * 2.1 + s.skill * 40);
        w.state.clashFlags = packEffort(e * (1 - CONFIG.clash.hurt * (w.state.gore?.wounds ?? 0)));
      }
      const mine = pair.some((s) => s.owner === 'me'), alive = pair.map((s) => this._alive(s));
      c.update(dt, pair.map((s, i) => (alive[i] ? effortOf(this._who(s).state) : 0)), mine);
      if (mine && c.t > CONFIG.clash.ready && (this._shakeT = (this._shakeT ?? 0) - dt) <= 0) { this._shakeT = 0.1; for (let i = 0; i < 2; i++) this.api.pulse(i, 0.15 + 0.7 * this.shaking.level, 70); }
      const v = !alive[0] && !alive[1] ? 'tie' : !alive[0] ? 'b' : !alive[1] ? 'a' : c.verdict;
      if (this.decides()) {
        if (!v) continue;
        const w = v === 'b' ? c.b : c.a;
        this.api.send(VERDICT, w.centre.toArray(), [0, 1, 0], v === 'tie' ? 0 : 1);
        this._settle(c, v === 'tie' ? null : w);
      } else if (c.t > CONFIG.clash.ready + CONFIG.clash.time + 2) this._settle(c, v === 'tie' ? null : v === 'b' ? c.b : c.a); // (never heard from the host)
    }
    this.shocks = this.shocks.filter((s) => s.update());
  }

  // The host says who won. o: the middle of the winner's domain
  verdict(o, won) {
    const at = new THREE.Vector3().fromArray(o);
    for (const c of this.clashes) for (const s of [c.a, c.b]) if (s.centre.distanceTo(at) < 0.5) { this._settle(c, won ? s : null); return; }
  }

  _settle(c, winner) {
    const now = clock(), at = c.at.clone();
    c.dispose(); this.clashes.splice(this.clashes.indexOf(c), 1);
    this.lastClash = { winner: winner?.owner ?? null };
    clashSound(winner ? 'win' : 'tie', at);
    for (const [reach, sec] of [[12, 0.9], [7, 0.5]]) this.shocks.push(new Shock(this.scene, at.clone(), null, reach, sec, winner && !winner.shrine ? 0xa8ccff : winner ? 0xff8a70 : 0xffffff));
    for (const s of [c.a, c.b]) {
      s.clash = null;
      if (s === winner) { s.start = now - (s.shrine ? KD : C).grow * 1000; continue; } // and now it lasts its full time
      s.start = now - ((s.shrine ? KD : C).grow + (s.shrine ? KD : C).time) * 1000;
      s.ending = true; // (at once, or they'd start all over again)
      const w = this._who(s);
      if (!winner || !w || !this.remotes.locals.includes(w) || w.state.torn) continue;
      const dir = w.state.torsoPos.clone().sub(winner.centre).setY(0);
      if (dir.lengthSq() < 0.01) dir.copy(winner.dir).setY(0);
      this.api.hurt(w, { heavy: true, dir: dir.normalize(), by: winner });
    }
    if (!winner) for (const w of this.remotes.locals) { // both worlds burst
      const d = w.state.torsoPos.clone().sub(at).setY(0), far = d.length();
      if (w.state.torn || far > 9) continue;
      if (far < 0.05) d.copy(c.n); else d.divideScalar(far);
      w.state.knock(d.multiplyScalar(11).setY(6));
    }
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 700);
  }

  // All of them gone at once: everybody goes somewhere else (see go in js/main.js).
  clear() {
    for (const c of this.clashes) c.dispose();
    for (const s of this.spheres) s.view.dispose();
    this.clashes = []; this.spheres = []; this.charge = 0;
    for (const w of this.remotes.locals) { w.cage = null; w.state.clashFlags = 0; w.state.freeze(false); }
  }

  _run() {
    const now = clock(), locals = this.remotes.locals, frozen = new Set();
    const immune = new Set(); // your own void protects you from someone else's
    for (let i = this.spheres.length - 1; i >= 0; i--) {
      const s = this.spheres[i], shrine = s.kind === SHRINE, Q = shrine ? KD : C, end = Q.grow + Q.time;
      if (s.clash) s.start = Math.max(s.start, now - Q.grow * 1000); // time stands still
      const t = (now - s.start) / 1000;
      if (t >= end + BREAK || (!shrine && !this.powers.active)) { if (s.clash) this._settle(s.clash, s.clash.a === s ? s.clash.b : s.clash.a); s.view.dispose(); this.spheres.splice(i, 1); continue; }
      if (t >= end && !s.ending) { s.ending = true; if (shrine) slashSound('end', s.centre); else orbSound('hit', VOID, s.centre); }
      const g = Math.min(1, t / Q.grow);
      s.radius = Math.max(0.01, Q.radius * g * g * (3 - 2 * g));
      s.view.update(s.radius, (now - s.born) / 1000, Math.max(0, (t - end) / BREAK));
      if (s.ending || s.clash || this.spheres.some((o) => this._meet(s, o))) continue;
      immune.add(s.owner);
      if (shrine) {
        if (t > KD.grow && t >= s.next) {
          s.next = t + KD.every;
          if (++s.cuts % 5 === 1) this.king.ruin.carver.shred(s.centre, this._look.set(KD.radius * 0.7, 6, KD.radius * 0.7), s.centre.x * 2.3 + s.centre.z * 4.1 + s.cuts);
          this.king.cutGround(s.centre, KD.radius * 0.6, KD.radius * 0.6);
          for (const who of this.remotes.targets(s.owner)) if (who.state.torsoPos.distanceTo(s.centre) < s.radius) {
            // One toss of a coin for everyone it catches: half get out alive, for the others one of the cuts is the last.
            if (!s.fate.has(who)) s.fate.set(who, this._fate(t, end));
            const a = Math.random() * 6.283, last = t >= s.fate.get(who);
            if (last) s.fate.set(who, Infinity); // (only once: they come back inside it)
            this.api.hurt(who, { dir: this._look.set(Math.cos(a), 0, Math.sin(a)), by: s, limb: 0.03, torn: last, cut: Math.random() < 0.5 ? 'head' : 'waist' }); // (so many cuts: or nobody would keep the arms to fight back)
            if (who.me) for (let k = 0; k < 2; k++) this.api.pulse(k, 0.8, 70);
          }
        }
        continue;
      }
      for (const who of locals) if (!(who.me && s.owner === 'me') && who !== s.owner && who.state.torsoPos.distanceTo(s.centre) < s.radius) frozen.add(who);
    }
    for (const who of locals) {
      const on = frozen.has(who) && !immune.has(who.me ? 'me' : who) || !!who.state.halted; // (or stopped time, js/stands.js)
      if (on && !who.state.frozen && who.npc && !who.state.halted) this.api.attacked(who, null);
      if (on && who.me && !who.state.frozen) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 500);
      who.state.freeze(on);
    }
    this._markFrozen();
  }

  // When the shrine kills someone it caught at second t (it closes at `end`), or never
  _fate(t, end) { return Math.random() < KD.kill ? t + 1 + Math.random() * Math.max(0, end - t - 2) : Infinity; }

  // The part of the map someone caught in `cage` can be in: that domain, and while it clashes the other one too.
  _rooms(cage) { const c = cage.clash; return c ? [c.a, c.b] : [cage]; }
  allows(spot) { const s = this.remotes.locals[0].cage; return !s || this._rooms(s).some((q) => spot.distanceTo(q.centre) < q.radius - WALL); }

  // Call after everyone moved. Who is in someone else's domain stays in it until it's over.
  contain() {
    for (const who of this.remotes.locals) {
      const p = who.state, me = who.me ? 'me' : who;
      if (who.cage && (who.cage.ending || !this.spheres.includes(who.cage))) who.cage = null;
      if (p.torn) continue; // (remembered: they come back inside)
      who.cage ??= this.spheres.find((s) => !s.ending && s.owner !== me && p.torsoPos.distanceTo(s.centre) < s.radius) ?? null;
      if (!who.cage || p.frozen) continue;
      let room = null, over = Infinity;
      for (const s of this._rooms(who.cage)) { const d = p.torsoPos.distanceTo(s.centre) - Math.max(0.2, s.radius - WALL); if (d < over) { over = d; room = s; } }
      if (over <= 0) continue;
      const r = Math.max(0.2, room.radius - WALL), n = this._n.subVectors(p.torsoPos, room.centre), by = this._by.copy(p.torsoPos);
      n.y = Math.max(-0.85 * r, Math.min(0.85 * r, n.y));
      const flat = Math.hypot(n.x, n.z), most = Math.sqrt(r * r - n.y * n.y);
      if (flat > most) { n.x *= most / flat; n.z *= most / flat; } // (sideways where that's enough, not into the ground)
      by.copy(room.centre).add(n).sub(p.torsoPos);
      p.shift(by);
      const out = p.velocity.dot(n.normalize());
      if (out > 0) p.velocity.addScaledVector(n, -1.3 * out);
      if (!who.me || clock() < this._wallT) continue;
      this._wallT = clock() + 450;
      this.shocks.push(new Shock(this.scene, p.torsoPos.clone().addScaledVector(n, WALL), null, 1.1, 0.35, room.shrine ? 0xff6a50 : 0x9ab8ff));
      clashSound('grind', p.torsoPos);
      for (let i = 0; i < 2; i++) this.api.pulse(i, 0.8, 90);
    }
  }

  _markFrozen() {
    let n = 0;
    if (this.spheres.length) for (const r of [...this.remotes.others(), ...this.remotes.locals]) {
      if (r.me || r.state.torn || r.state.orbFlags & 8192) continue;
      const voids = this.spheres.filter((s) => s.kind === VOID && !s.ending && !s.clash);
      if (voids.some((s) => s.owner === r)) continue;
      if (!voids.some((s) => r.state.torsoPos.distanceTo(s.centre) < s.radius)) continue;
      const m = this.marks[n] ??= dustPoints(VOID);
      if (!m.parent) this.scene.add(m);
      m.position.copy(r.state.headPos); m.scale.setScalar(0.5); m.visible = true;
      n++;
    }
    for (; n < this.marks.length; n++) this.marks[n].visible = false;
  }
}
