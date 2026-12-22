import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.0819.6377';
import { orbSound } from './sfx.js?v=261222.0819.6377';
import { VOID, sharedFx, dustPoints } from './orbfx.js?v=261222.0819.6377';

// Domain expansion: Infinite Void. Hold A + grip on the right hand for five seconds and a black
// sphere swallows everything around you. Inside there is only space and a black hole, and
// everyone in it but you is frozen until it breaks.
//
// It's sent like a shot (kind 3: where, and which way the caster looks). Every player then runs
// the same sphere and freezes only themselves (and the host the NPCs). It belongs to the limited-time powers: same switch
// and same end date as js/purple.js.

const C = CONFIG.purple.domain;
const BREAK = 0.8; // seconds the sphere takes to fall apart

// Everything around you is drawn by direction only, as if it were endlessly far away.
const SKY_VS = `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SKY_FS = `
uniform sampler2D map; uniform float time, flash, gone, floorDisc;
uniform vec3 hole, side, over, centre;
varying vec3 vW;
void main() {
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
attribute vec4 seed; uniform float time, viewH; varying float vA;
void main() {
  float r = pow(seed.x, 0.5) * 0.96, a = seed.y * 6.2832 + time * (0.02 + 0.03 * seed.w);
  float y = seed.z * sqrt(1.0 - r * r) * 0.95;
  vec4 mv = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
  vA = (0.5 + 0.5 * sin(time * (1.0 + seed.w * 2.0) + seed.y * 40.0)) * smoothstep(0.3, 1.0, -mv.z);
  gl_PointSize = clamp((0.02 + 0.05 * seed.w * seed.w) * viewH * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z), 1.5, 40.0);
  gl_Position = projectionMatrix * mv;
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
    const u = this.u = {
      map: { value: fx.noise }, time: fx.time, viewH: fx.viewH, flash: { value: 1 }, gone: { value: 0 }, centre: { value: centre },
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
  // powers: the HollowPurple (for its switch, its end date, and to show the charge on the finger)
  constructor(scene, player, remotes, powers, api) {
    this.scene = scene; this.player = player; this.remotes = remotes; this.powers = powers; this.api = api;
    this.charge = 0;    // 0-1 while holding
    this.cooldown = 0;
    this.spheres = [];  // { owner, view, centre, start, radius, ending }
    this.marks = [];    // light streaming into the heads of frozen players
    this._pulseT = 0;
    this._look = new THREE.Vector3();
  }

  // Call before the player moves, so a frozen player doesn't.
  update(dt, holding) {
    const p = this.player, P = this.powers;
    this.cooldown = Math.max(0, this.cooldown - dt);
    // A finished purple orb sits on the right hand: that comes first.
    const can = holding && P.enabled && P.active && this.cooldown === 0 && !p.helpless && P.merged === 0;
    this.charge = can ? this.charge + dt / C.hold : 0;
    if (this.charge > 0 && (this._pulseT -= dt) <= 0) {
      this._pulseT = 0.1;
      this.api.pulse(1, 0.1 + 0.8 * this.charge * this.charge, 60);
    }
    if (this.charge >= 1) this._cast();
    P.voidCharge = this.charge;
    P.domainHeld = holding && P.merged === 0; // (also just after opening it, or Red would start charging)
    this._run();
  }

  _cast() {
    const p = this.player;
    this.charge = 0;
    this.cooldown = C.cooldown;
    const dir = this._look.set(0, 0, -1).applyQuaternion(p.headQuat).clone();
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 400);
    this._open(p.torsoPos.clone(), dir, 'me');
    this.api.send(VOID, p.torsoPos.toArray(), dir.toArray());
  }

  // Someone else's (the network layer has checked the numbers).
  receive(origin, dir, peerId) {
    if (!this.powers.active || this.spheres.length >= 4) return;
    let owner = null;
    for (const r of this.remotes.players.values()) if (r.peerId === peerId) owner = r;
    this._open(new THREE.Vector3().fromArray(origin), new THREE.Vector3().fromArray(dir), owner);
  }

  _open(centre, dir, owner) {
    centre.y = Math.min(Math.max(centre.y, 0.3), C.radius * 0.7);
    this.spheres.push({ owner, centre, view: new VoidSphere(this.scene, centre, dir), start: performance.now(), radius: 0, ending: false });
    orbSound('fire', VOID, centre);
  }

  _run() {
    const now = performance.now(), locals = this.remotes.locals, frozen = new Set();
    let immune = false;
    for (let i = this.spheres.length - 1; i >= 0; i--) {
      const s = this.spheres[i], t = (now - s.start) / 1000, end = C.grow + C.time;
      if (t >= end + BREAK || !this.powers.active) { s.view.dispose(); this.spheres.splice(i, 1); continue; }
      if (t >= end && !s.ending) { s.ending = true; orbSound('hit', VOID, s.centre); }
      const g = Math.min(1, t / C.grow);
      s.radius = Math.max(0.01, C.radius * g * g * (3 - 2 * g));
      s.view.update(s.radius, t, Math.max(0, (t - end) / BREAK));
      if (s.ending) continue;
      if (s.owner === 'me') immune = true; // your own void protects you from someone else's
      for (const who of locals) if (!(who.me && s.owner === 'me') && who.state.torsoPos.distanceTo(s.centre) < s.radius) frozen.add(who);
    }
    for (const who of locals) {
      const on = frozen.has(who) && !(who.me && immune);
      if (on && who.me && !who.state.frozen) for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 500);
      who.state.freeze(on);
    }
    this._markFrozen();
  }

  _markFrozen() {
    let n = 0;
    if (this.spheres.length) for (const r of [...this.remotes.others(), ...this.remotes.locals]) {
      if (r.me || r.state.torn || r.state.orbFlags & 8192) continue;
      if (this.spheres.some((s) => s.owner === r && !s.ending)) continue;
      if (!this.spheres.some((s) => !s.ending && r.state.torsoPos.distanceTo(s.centre) < s.radius)) continue;
      const m = this.marks[n] ??= dustPoints(VOID);
      if (!m.parent) this.scene.add(m);
      m.position.copy(r.state.headPos); m.scale.setScalar(0.5); m.visible = true;
      n++;
    }
    for (; n < this.marks.length; n++) this.marks[n].visible = false;
  }
}
