import * as THREE from 'three';
import { RIM, TOLL } from './standmodel.js?v=261224.1018.16d5';

// How stopped time looks: a bubble that turns every color inside out rushes past, the daylight goes out of the world,
// and a huge clock face lies on the ground around whoever did it. Its hand goes round once: then time moves on.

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
    scene.add(this.dial);
  }

  start(at) { this.wave = { at: at.clone(), t: 0, back: false }; this.dial.position.set(at.x, 0.03, at.z); }
  end(at) { this.wave = { at: at.clone(), t: 0, back: true }; }

  // left: 0-1 of the stopped time, or null when time moves
  update(dt, left, eye) {
    const on = left !== null; this.k = Math.max(0, Math.min(1, this.k + dt * (on ? 2.2 : -2.5)));
    if (this.k !== this._k) { // (nothing to do all the rest of the time)
      this._k = this.k; this.scene.background.copy(this.day).lerp(this.dusk, this.k); this.scene.fog.color.copy(this.scene.background);
      for (const o of this.lights) { o.l.intensity = o.full * (1 - this.k * (1 - o.stay)); o.l.color.copy(o.color).lerp(this.pale, this.k * 0.85); }
    }
    this.dial.visible = this.k > 0; this.u.on.value = this.k; if (on) this.u.left.value = left;
    const w = this.wave; for (const m of this.balls) m.visible = false;
    if (!w) return;
    w.t += dt; const f = w.t / (w.back ? 0.35 : 0.7);
    if (f >= 1) { this.wave = null; return; }
    // Out and in again, once around everyone near
    const r = 0.05 + 45 * (w.back ? (1 - f) ** 2 * 0.4 : Math.sin(f * Math.PI) ** 2), m = this.balls[eye.distanceTo(w.at) < r ? 1 : 0];
    m.visible = true; m.position.copy(w.at); m.scale.setScalar(r);
  }
}
