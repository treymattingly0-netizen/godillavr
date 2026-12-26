import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { RIM, TOLL } from './standmodel.js?v=261226.0233.b5f9';

// How time running backwards looks: a bubble that turns every color inside out rushes past, the daylight goes out of the world,
// and a huge clock face lies on the ground around whoever did it. Its hand goes round once, the wrong way: then time moves on.
// Your view goes dark around the edge while it takes you along (what moves there makes people dizzy).

// The warning before it: a clock over their head that you see through walls (at the edge of your view if they're somewhere
// else), filling up and turning red, and the clock face on the ground growing around them. When it's full, time turns back.
const WARN_FS = `
uniform float k, beat; varying vec2 vP;
float line(float d, float w) { return smoothstep(w, w * 0.4, abs(d)); }
void main() {
  float r = length(vP), a = atan(vP.x, vP.y) / 6.28318; a = a < 0.0 ? a + 1.0 : a;
  vec3 c = mix(vec3(0.27, 0.12, 1.0), vec3(1.0, 0.01, 0.03), smoothstep(0.25, 0.85, k));
  float h = abs(fract(a * 12.0 + 0.5) - 0.5) * r * 0.52, d = min(abs(a - k), 1.0 - abs(a - k)) * r * 6.28318;
  float mark = smoothstep(0.03, 0.018, h) * step(0.62, r) * step(r, 0.8);
  float ink = max(max(line(r - 0.9, 0.09), mark), max(smoothstep(0.05, 0.03, d) * step(r, 0.72), smoothstep(0.11, 0.09, r)));
  float pie = step(a, k) * step(r, 0.86);
  vec3 col = mix(mix(vec3(0.012, 0.006, 0.04), c, pie * 0.9), mix(c, vec3(1.0), 0.6 + 0.4 * beat), ink);
  float o = max(ink, 0.88) * smoothstep(1.0, 0.97, r); if (o < 0.01) discard;
  gl_FragColor = vec4(col, o);
  #include <colorspace_fragment>
}`;
const RED = new THREE.Color(1, 0.1, 0.18), D = new THREE.Vector3(), L = new THREE.Vector3(), AXIS = new THREE.Vector3();
let warned = null;
export class Warning {
  constructor(scene) {
    this.scene = scene;
    const vs = 'varying vec2 vP; void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', flat = 'varying vec2 vP; void main() { vP = position.xz * vec2(1.0, -1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    warned ??= { quad: new THREE.PlaneGeometry(1, 1), ring: new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2) };
    this.u = { k: { value: 0 }, beat: { value: 0 } }; this.du = { left: { value: 1 }, on: { value: 0 }, rim: { value: new THREE.Color() } };
    this.clock = new THREE.Mesh(warned.quad, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: vs, fragmentShader: WARN_FS }));
    this.dial = new THREE.Mesh(warned.ring, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.du, vertexShader: flat, fragmentShader: DIAL_FS }));
    this.clock.renderOrder = 45; this.dial.renderOrder = 1; this.clock.frustumCulled = false; scene.add(this.clock, this.dial);
  }
  hide() { this.clock.visible = this.dial.visible = false; return this; }
  // k: 0-1, how far along; s: whoever does it; mine: you do
  show(k, s, eye, look, mine) {
    this.clock.visible = this.dial.visible = true; this.u.k.value = k; const p = (11 * k ** 1.5) % 1; this.u.beat.value = (1 - p) ** 3;
    this.dial.position.set(s.torsoPos.x, 0.035, s.torsoPos.z); this.dial.scale.setScalar(1 + 6 * k); this.du.left.value = 1 - k; this.du.on.value = 0.5 + 0.5 * k; this.du.rim.value.copy(RIM[TOLL]).lerp(RED, k);
    const c = this.clock.position; L.set(0, 0, -1).applyQuaternion(look); let size;
    if (mine) { c.copy(eye).add(D.set(0, -0.62, -1.6).applyQuaternion(look)); size = 0.36; } else {
      D.copy(s.headPos); D.y += 1.7; D.sub(eye); const far = D.length(), a = L.angleTo(D.divideScalar(far || 1));
      if (a > 0.55) { AXIS.crossVectors(L, D); if (AXIS.lengthSq() < 1e-6) AXIS.set(0, 1, 0); D.copy(L).applyAxisAngle(AXIS.normalize(), 0.55); c.copy(eye).addScaledVector(D, 2.2); size = 0.42; } else { c.copy(eye).addScaledVector(D, far); size = Math.max(0.8, far * 0.13); }
    }
    this.clock.scale.setScalar(size * (1 + 0.18 * this.u.beat.value)); this.clock.quaternion.copy(look);
  }
  dispose() { this.scene.remove(this.clock, this.dial); this.clock.material.dispose(); this.dial.material.dispose(); }
}

const DIAL_FS = `
uniform float left, on; uniform vec3 rim; varying vec2 vP;
float line(float d, float w) { return smoothstep(w, w * 0.35, abs(d)); }
void main() {
  float r = length(vP), a = atan(vP.x, vP.y) / 6.28318; a = a < 0.0 ? a + 1.0 : a;
  float m = abs(fract(a * 60.0 + 0.5) - 0.5) * r * 0.105, h = abs(fract(a * 12.0 + 0.5) - 0.5) * r * 0.52;
  float k = line(r - 0.985, 0.008) + line(r - 0.86, 0.005) + 0.6 * line(r - 0.45, 0.004) + line(r - 0.12, 0.006);
  k += smoothstep(0.004, 0.001, m) * step(0.9, r) * step(r, 0.97) + smoothstep(0.012, 0.006, h) * step(0.76, r) * step(r, 0.94);
  float d = min(abs(a - (1.0 - left)), 1.0 - abs(a - (1.0 - left))) * r * 6.28318;
  k += 1.5 * smoothstep(0.016 * (1.1 - r), 0.0, d) * step(r, 0.84) + 0.16 * step(a, 1.0 - left) * step(0.45, r) * step(r, 0.86);
  float o = min(1.0, k) * on * smoothstep(1.0, 0.98, r); if (o < 0.01) discard;
  gl_FragColor = vec4(mix(rim, vec3(1.0), 0.45), o * 0.8);
  #include <colorspace_fragment>
}`;

export class StopView {
  // lights: [light, how much of it stays]
  constructor(scene, lights) {
    this.scene = scene; this.k = 0; this.wave = null;
    this.lights = lights.map(([l, stay]) => ({ l, full: l.intensity, stay, color: l.color.clone() }));
    this.day = scene.background.clone(); this.dusk = new THREE.Color(0x2b2550); this.pale = new THREE.Color(0xb9a8ff);
    const flat = new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2);
    this.u = { left: { value: 1 }, on: { value: 0 }, rim: { value: RIM[TOLL] } };
    this.dial = new THREE.Mesh(flat, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: 'varying vec2 vP; void main() { vP = position.xz * vec2(1.0, -1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: DIAL_FS }));
    this.dial.scale.setScalar(7);
    // White that takes away what's behind it: every color inside out
    const ball = new THREE.SphereGeometry(1, 40, 24);
    this.balls = [THREE.FrontSide, THREE.BackSide].map((side) => { // from outside: what's behind it; from inside: what's nearer than it
      const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, transparent: true, depthWrite: false, side, depthFunc: side === THREE.BackSide ? THREE.GreaterDepth : THREE.LessEqualDepth, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
      m.renderOrder = 40; m.visible = m.frustumCulled = false; scene.add(m); return m;
    });
    this.dial.visible = false; this.dial.renderOrder = 1;
    this.edge = { value: 0 };
    this.blinkers = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 16), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, uniforms: { k: this.edge },
      vertexShader: 'varying vec3 vP; void main() { vP = mat3(modelViewMatrix) * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float k; varying vec3 vP; void main() { float a = acos(clamp(-normalize(vP).z, -1.0, 1.0)); gl_FragColor = vec4(0.02, 0.01, 0.06, k * smoothstep(0.3, 0.62, a)); }' }));
    this.blinkers.frustumCulled = this.blinkers.visible = false; this.blinkers.renderOrder = 60; scene.add(this.blinkers);
    scene.add(this.dial);
  }

  start(at) { this.wave = { at: at.clone(), t: 0, back: false }; this.dial.position.set(at.x, 0.03, at.z); }
  end(at) { this.wave = { at: at.clone(), t: 0, back: true }; }

  // left: 0-1, how far back it is, or null when time runs forwards; look: your head's rotation, or null when you don't look through your own eyes; fast: 0-1, how fast it goes
  update(dt, left, eye, look = null, fast = 0) {
    const on = left !== null; this.k = Math.max(0, Math.min(1, this.k + dt * (on ? 4 : -2.5)));
    if (this.k !== this._k) { // (nothing to do all the rest of the time)
      this._k = this.k; this.scene.background.copy(this.day).lerp(this.dusk, this.k); this.scene.fog.color.copy(this.scene.background);
      for (const o of this.lights) { o.l.intensity = o.full * (1 - this.k * (1 - o.stay)); o.l.color.copy(o.color).lerp(this.pale, this.k * 0.85); }
    }
    this.dial.visible = this.k > 0; this.u.on.value = this.k; if (on) this.u.left.value = left;
    this.edge.value += ((on && look ? CONFIG.stand.stop.blinkers * Math.min(1, fast * 2.5) : 0) - this.edge.value) * Math.min(1, dt * 14); this.blinkers.visible = this.edge.value > 0.01; this.blinkers.position.copy(eye);
    const w = this.wave; for (const m of this.balls) m.visible = false;
    if (!w) return;
    w.t += dt; const f = w.t / (w.back ? 0.35 : 0.7);
    if (f >= 1) { this.wave = null; return; }
    // Out and in again, once around everyone near
    const r = 0.05 + 45 * (w.back ? (1 - f) ** 2 * 0.4 : Math.sin(f * Math.PI) ** 2), m = this.balls[eye.distanceTo(w.at) < r ? 1 : 0];
    m.visible = true; m.position.copy(w.at); m.scale.setScalar(r);
  }
}
