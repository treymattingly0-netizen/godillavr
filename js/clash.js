import * as THREE from 'three';
import { clock } from './clock.js?v=261225.1810.79c8';
import { CONFIG } from './config.js?v=261225.1810.79c8';
import { sharedFx } from './orbfx.js?v=261225.1810.79c8';
import { Shock, SPARK } from './fistfx.js?v=261225.1810.79c8';
import { clashSound } from './sfx.js?v=261225.1810.79c8';

// Two domains that overlap fight for the place. While they do, neither has any effect. Both casters
// shake their fists as hard and fast as they can (being hurt makes you weaker), and the border between
// the two worlds moves towards whoever is losing. The winner's domain takes everything; if it's too close
// to call, both shatter.
//
// How hard someone shakes travels in their pose flags (bits 25-27), so every device can show the
// fight. The host decides who won and tells the others (see Domain in domain.js).

const Q = CONFIG.clash, V = () => new THREE.Vector3(), R = Math.random;
const packEffort = (e) => Math.round(Math.min(1, Math.max(0, e)) * 7) << 25;
const effortOf = (state) => (((state.clashFlags ?? state.orbFlags ?? 0) >> 25) & 7) / 7;

const VS = `
varying vec2 vQ; varying vec3 vW;
void main() { vQ = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `
uniform sampler2D map; uniform float time, on; uniform vec3 ca, cb;
varying vec2 vQ; varying vec3 vW;
void main() {
  float r = length(vQ);
  if (vW.y < 0.01 || r > 1.0) discard;
  float n = texture2D(map, vQ * 0.9 + vec2(time * 0.13, -time * 0.21)).r, m = texture2D(map, vQ * 1.7 - vec2(time * 0.29, time * 0.17)).r;
  float bolt = smoothstep(0.045, 0.0, abs(n - m)) + 0.5 * smoothstep(0.02, 0.0, abs(n - 0.5));
  vec3 c = mix(ca, cb, smoothstep(0.35, 0.65, n));
  float a = (0.1 + 0.22 * m + bolt) * smoothstep(1.0, 0.8, r) + smoothstep(0.35, 0.0, vW.y) * 0.8 * smoothstep(1.0, 0.9, r);
  gl_FragColor = vec4(mix(c, vec3(1.0), clamp(bolt, 0.0, 1.0) * 0.8), min(1.0, a) * on);
  #include <colorspace_fragment>
}`;

export class Clash {
  // a, b: the two spheres (see domain.js). names: what to call their casters
  constructor(scene, a, b, names, puffs) {
    Object.assign(this, { scene, a, b, names, puffs });
    this.start = clock(); this.t = 0;
    this.balance = 0;           // 1: a has won, -1: b has
    this.effort = [0, 0];       // smoothed, as shown
    this.n = V().subVectors(b.centre, a.centre).setY(0);
    if (this.n.lengthSq() < 0.1) this.n.copy(a.dir).setY(0);
    if (this.n.lengthSq() < 1e-4) this.n.set(0, 0, -1);
    this.n.normalize();
    this.mid = V().addVectors(a.centre, b.centre).multiplyScalar(0.5);
    this.at = this.mid.clone();
    this.size = Math.min(a.full, b.full);
    this.colors = [a, b].map((s) => new THREE.Color(s.shrine ? 0xff2a1c : 0x4a90ff));
    if (a.shrine === b.shrine) this.colors[1].set(0xffc53a);
    const fx = sharedFx();
    this.u = { map: { value: fx.noise }, time: fx.time, on: { value: 0 }, ca: { value: this.colors[0] }, cb: { value: this.colors[1] } };
    this.wall = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.wall.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.n);
    this.wall.renderOrder = 6; this.wall.frustumCulled = false;
    this.canvas = document.createElement('canvas'); this.canvas.width = 1024; this.canvas.height = 320;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, depthTest: false, depthWrite: false, fog: false }));
    this.sign.scale.set(2.9, 0.906, 1); this.sign.renderOrder = 20;
    this.sign.position.copy(this.mid).setY(2.5);
    scene.add(this.wall, this.sign);
    this.shocks = []; this._drawT = 0; this._soundT = 1; this._sparkT = 0;
    clashSound('start', this.mid);
    this._shock(this.mid, 7, 0.7);
  }

  _shock(at, reach, seconds) { this.shocks.push(new Shock(this.scene, at.clone(), null, reach, seconds, 0xffffff)); }

  // strength: how hard a and b push (0-1). mine: is a caster on this device a player who must shake?
  update(dt, strength, mine) {
    this.t = (clock() - this.start) / 1000;
    for (let i = 0; i < 2; i++) this.effort[i] += (strength[i] - this.effort[i]) * Math.min(1, dt * 8);
    if (this.t > Q.ready) this.balance = Math.max(-1, Math.min(1, this.balance + (strength[0] - strength[1]) * Q.pull * dt));
    const shake = 0.12 * (this.effort[0] + this.effort[1]);
    this.at.copy(this.mid).addScaledVector(this.n, this.balance * this.size * 0.8 + (R() - 0.5) * shake);
    this.wall.position.copy(this.at); this.wall.scale.setScalar(this.size * 1.02);
    this.u.on.value = Math.min(1, this.t * 2);
    // Each world is only drawn on its own side.
    const w = this.at.dot(this.n);
    this.a.view.cut.value.set(this.n.x, this.n.y, this.n.z, w);
    this.b.view.cut.value.set(-this.n.x, -this.n.y, -this.n.z, -w);
    this.shocks = this.shocks.filter((s) => s.update());
    if ((this._soundT -= dt) <= 0) { this._soundT = 0.42; clashSound('grind', this.at); }
    if ((this._sparkT -= dt) <= 0) {
      this._sparkT = 0.07;
      const side = V().set(-this.n.z, 0, this.n.x), p = this.at.clone().addScaledVector(side, (R() - 0.5) * this.size * 1.2).setY(R() * 2.4);
      this.puffs?.blast(SPARK, 5, p, this.n.clone().multiplyScalar(R() < 0.5 ? 1 : -1), { speed: 5, spread: 0.9, size: 0.02, life: 0.5, drag: 1 });
    }
    if ((this._drawT -= dt) <= 0) { this._drawT = 0.08; this._draw(mine); }
  }

  _draw(mine) {
    const g = this.canvas.getContext('2d'), W = 1024, css = this.colors.map((c) => `#${c.getHexString()}`);
    const text = (s, x, y, px, c, align = 'center') => { g.font = `900 ${px}px system-ui, sans-serif`; g.textAlign = align; g.lineWidth = px / 6; g.strokeStyle = '#000'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    g.clearRect(0, 0, W, 320); g.textBaseline = 'middle'; g.lineJoin = 'round';
    text('DOMAIN CLASH', W / 2, 52, 82, '#fff');
    const x = 40, w = W - 80, y = 116, h = 58, split = x + w * (0.5 + this.balance * 0.5);
    g.fillStyle = '#000'; g.fillRect(x - 7, y - 7, w + 14, h + 14);
    g.fillStyle = css[0]; g.fillRect(x, y, split - x, h);
    g.fillStyle = css[1]; g.fillRect(split, y, x + w - split, h);
    g.fillStyle = '#fff'; g.fillRect(split - 5, y - 12, 10, h + 24);
    text(this.names[0], x, 212, 44, '#fff', 'left'); text(this.names[1], x + w, 212, 44, '#fff', 'right');
    if (mine) text(this.t < Q.ready ? 'GET READY...' : 'SHAKE BOTH FISTS!', W / 2, 278, 66, Math.floor(this.t * 6) % 2 ? '#ffe14a' : '#fff');
    this.tex.needsUpdate = true;
  }

  // 'a', 'b', 'tie', or null while it isn't settled
  get verdict() {
    if (Math.abs(this.balance) >= 1 || this.t > Q.ready + Q.time) return Math.abs(this.balance) < Q.tie ? 'tie' : this.balance > 0 ? 'a' : 'b';
    return null;
  }

  dispose() {
    for (const s of [this.a, this.b]) s.view.cut.value.set(0, 0, 0, 1);
    this.scene.remove(this.wall, this.sign);
    this.wall.geometry.dispose(); this.wall.material.dispose(); this.sign.material.dispose(); this.tex.dispose();
    for (const s of this.shocks) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
  }
}

// How hard you're shaking your fists, 0-1. On a computer: how fast you tap G.
export class Shaking {
  constructor() { this.level = 0; this.last = [V(), V()]; this.known = [false, false]; }
  tap() { this.level = Math.min(1, this.level + 0.22); }

  update(dt, input, desktop) {
    if (desktop) { this.level *= Math.exp(-1.3 * dt); return this.level; }
    let v = 0;
    input.hands.forEach((h, i) => {
      if (!h) { this.known[i] = false; return; }
      if (this.known[i]) v += Math.min(6, h.distanceTo(this.last[i]) / Math.max(dt, 1e-3)) / 2;
      this.last[i].copy(h); this.known[i] = true;
    });
    this.level += (Math.min(1, Math.max(0, (v - 0.4) / Q.fast)) - this.level) * (1 - Math.exp(-3 * dt));
    return this.level;
  }
}
export { packEffort, effortOf };
