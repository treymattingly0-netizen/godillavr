import * as THREE from 'three';
import { clock } from './clock.js?v=261226.0233.b5f9';

// How the three orbs, their trails and their explosions look. All movement is worked out on the
// graphics chip from a time value, so an orb costs a handful of draw calls and almost no CPU.

export const BLUE = 0, RED = 1, PURPLE = 2, VOID = 3, KI = 4;
const LOOK = [
  // core: brightest, body: the ball, rim: glowing edge, flow: particles in (-1) or out (+1)
  { core: 0xe8fbff, body: 0x0b3dff, rim: 0x59d4ff, flow: -1, spin: 2.6 },
  { core: 0xfff0d8, body: 0xe00618, rim: 0xff7a3c, flow: 1, spin: -3.4 },
  { core: 0xffeaff, body: 0x5a08c8, rim: 0xd86bff, flow: -1, spin: 4.2 },
  { core: 0x000000, body: 0x101a5c, rim: 0xc4e6ff, flow: -1, spin: 6 }, // a little black hole
  { core: 0xffffff, body: 0x1a86ff, rim: 0x9fe8ff, flow: -1, spin: 5 }, // the Kamehameha
];
const time = { value: 0 };
const viewH = { value: 1000 }; // picture height in pixels, to size the particles

// Once per frame.
export function tickFx(renderer) {
  time.value = (clock() / 1000) % 1000;
  const layer = renderer.xr.isPresenting ? renderer.xr.getBaseLayer() : null;
  viewH.value = layer ? layer.framebufferHeight || layer.textureHeight || 1700 : renderer.domElement.height;
}

function canvasTex(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  return new THREE.CanvasTexture(c);
}

// Cloudy noise that repeats without a seam.
function noiseTexture() {
  const N = 128, d = new Float32Array(N * N);
  for (let cells = 4, amp = 0.5; cells <= 32; cells *= 2, amp /= 2) {
    const g = Array.from({ length: cells * cells }, Math.random);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const s = (t) => t * t * (3 - 2 * t), u = s(fx - x0), v = s(fy - y0);
      const at = (i, j) => g[(j % cells) * cells + (i % cells)];
      d[y * N + x] += amp * ((at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v);
    }
  }
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) px.fill(Math.min(255, d[i] * 270), i * 4, i * 4 + 4);
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The ball: energy swirling over the surface, a white-hot middle and a bright rim.
const BALL_VS = `
varying vec3 vN, vV, vP;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
  gl_Position = projectionMatrix * mv;
}`;
const BALL_FS = `
uniform sampler2D map; uniform float time, spin, alpha, hollow;
uniform vec3 core, body, rim;
varying vec3 vN, vV, vP;
void main() {
  float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  vec3 p = normalize(vP);
  float a = atan(p.z, p.x) / 6.2832, h = p.y * 0.5;
  // Twisted towards the poles, like water going down a drain.
  vec2 uv = vec2(a + h * h * 2.0 * sign(spin), h);
  float n = texture2D(map, uv + vec2(time * spin * 0.05, time * 0.11)).r;
  float m = texture2D(map, uv * vec2(2.0, 2.0) - vec2(time * spin * 0.08, time * 0.17)).r;
  float veins = smoothstep(0.09, 0.0, abs(n - m) * 0.8);
  vec3 c = mix(body * (0.25 + n * 1.5), rim, pow(1.0 - f, 2.2));
  c += rim * veins * 0.9;
  c = mix(c, core, smoothstep(0.72, 1.15, f + (n - 0.5) * 0.9) * 0.9 * (1.0 - hollow));
  float o = alpha * mix(1.0, pow(1.0 - f, 1.5) + veins * 0.5, hollow);
  gl_FragColor = vec4(c, min(o, 1.0));
  #include <colorspace_fragment>
}`;

// Sparks streaming into or out of the orb in spirals.
const DUST_VS = `
attribute vec4 seed;
uniform float time, flow, spin, viewH, reach, burst;
varying float vA;
void main() {
  float t = burst >= 0.0 ? burst : fract(seed.w + time * (0.5 + seed.w * 0.5));
  float k = flow < 0.0 ? 1.0 - t : t;
  float r = burst >= 0.0 ? reach * (1.0 - pow(1.0 - k, 3.0)) * (0.5 + 0.5 * seed.w) : mix(0.45, reach, k);
  float a = seed.x * 6.2832 + spin * (1.0 - k) * 1.3;
  float y = seed.y * 2.0 - 1.0, q = sqrt(1.0 - y * y);
  vec4 mv = modelViewMatrix * vec4(vec3(cos(a) * q, y, sin(a) * q) * r, 1.0);
  float s = length(modelViewMatrix[0].xyz);
  vA = burst >= 0.0 ? 1.0 - t : smoothstep(0.0, 0.25, t) * smoothstep(1.0, 0.75, t);
  gl_PointSize = clamp((0.05 + 0.09 * seed.z) * s * viewH * projectionMatrix[1][1] * 0.5 / max(0.05, -mv.z), 1.0, 64.0);
  gl_Position = projectionMatrix * mv;
}`;
const DUST_FS = `
uniform vec3 rim; uniform float alpha; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float g = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(mix(rim, vec3(1.0), g * g), g * vA * alpha);
  #include <colorspace_fragment>
}`;

let A = null; // shared shapes and textures, made on first use
function assets() {
  if (A) return A;
  const dust = new THREE.BufferGeometry();
  const N = 56;
  dust.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  dust.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: N * 4 }, Math.random), 4));
  dust.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  // Two thin hoops crossing each other, in one shape.
  const hoops = new THREE.TorusGeometry(0.82, 0.012, 4, 40).toNonIndexed();
  const h2 = hoops.clone().rotateX(Math.PI / 2).rotateZ(0.5).scale(1.12, 1.12, 1.12), hp = new THREE.BufferGeometry();
  const p1 = hoops.attributes.position.array, p2 = h2.attributes.position.array, all = new Float32Array(p1.length + p2.length);
  all.set(p1); all.set(p2, p1.length);
  hp.setAttribute('position', new THREE.BufferAttribute(all, 3));
  // Drawn into Blue: broken rings that shrink into the middle. Around Red: needles pushing out.
  const join = (list) => { const g = new THREE.BufferGeometry(), all = list.map((x) => (x.index ? x.toNonIndexed() : x).attributes.position.array), out = new Float32Array(all.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of all) { out.set(a, o); o += a.length; } return g.setAttribute('position', new THREE.BufferAttribute(out, 3)); };
  const inward = join(Array.from({ length: 9 }, (_, i) => new THREE.TorusGeometry(1 - (i % 3) * 0.13, 0.006 - (i % 3) * 0.001, 4, 14, 1.35).rotateX(Math.PI / 2).rotateY(i * 2.0944 + (i % 3) * 0.5)));
  const needles = join(Array.from({ length: 22 }, (_, i) => { const y = 1 - (i + 0.5) / 11, a = i * 2.4, q = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), h = 0.35 + (i % 4) * 0.16; return new THREE.ConeGeometry(0.035, h, 4).translate(0, 0.46 + h / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); }));
  A = {
    inward, needles,
    ball: new THREE.SphereGeometry(0.5, 40, 28), dust, hoops: hp,
    ring: new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2),
    noise: noiseTexture(),
    glow: canvasTex(128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,0.6)'); r.addColorStop(0.6, 'rgba(255,255,255,0.16)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    }),
    // Forked lightning reaching out from the ball.
    bolts: [0, 1].map(() => canvasTex(256, (g) => {
      g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.lineCap = 'round';
      const bolt = (x, y, a, len, w) => {
        g.lineWidth = w; g.shadowBlur = w * 3; g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < len; i++) {
          const b = a + (Math.random() - 0.5) * 1.3;
          x += Math.cos(b) * 13; y += Math.sin(b) * 13; g.lineTo(x, y);
          if (w > 1.5 && Math.random() < 0.3) { g.stroke(); bolt(x, y, a + (Math.random() < 0.5 ? 0.8 : -0.8), 3, w * 0.5); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); }
        }
        g.stroke();
      };
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + Math.random() * 0.4; bolt(128 + Math.cos(a) * 44, 128 + Math.sin(a) * 44, a, 5, 2.6); }
    })),
  };
  return A;
}

const uniforms = (k) => ({
  map: { value: assets().noise }, time, viewH, spin: { value: LOOK[k].spin }, flow: { value: LOOK[k].flow },
  core: { value: new THREE.Color(LOOK[k].core) }, body: { value: new THREE.Color(LOOK[k].body) }, rim: { value: new THREE.Color(LOOK[k].rim) },
  alpha: { value: 1 }, hollow: { value: 0 }, burst: { value: -1 }, reach: { value: 1.25 },
});
const glowMat = (k, opacity) => new THREE.SpriteMaterial({ map: assets().glow, color: LOOK[k].body, opacity, depthWrite: false, transparent: true });
const dustMat = (u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

// For js/domain.js
export const sharedFx = () => ({ noise: assets().noise, time, viewH });
export const dustPoints = (kind) => new THREE.Points(assets().dust, dustMat(uniforms(kind)));

export class Orb {
  constructor(scene, kind, trail = false) {
    const a = assets(), u = uniforms(kind);
    this.scene = scene; this.kind = kind;
    const g = this.group = new THREE.Group();
    g.visible = false;
    const halo = new THREE.Sprite(glowMat(kind, 0.75));
    halo.scale.setScalar(2.5);
    const ball = new THREE.Mesh(a.ball, new THREE.ShaderMaterial({ uniforms: u, vertexShader: BALL_VS, fragmentShader: BALL_FS }));
    this.hoops = new THREE.Mesh(a.hoops, new THREE.MeshBasicMaterial({ color: LOOK[kind].rim, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    halo.renderOrder = 1;
    g.add(halo, ball, this.hoops, new THREE.Points(a.dust, dustMat(u)));
    if (kind === PURPLE) {
      this.bolts = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.bolts[0], color: 0xf0c8ff, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
      this.bolts.scale.setScalar(2.3);
      g.add(this.bolts);
    }
    const line = (geo, color, opacity) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); m.renderOrder = 2; g.add(m); return m; };
    if (kind === BLUE) this.inward = [0, 1, 2].map(() => line(a.inward, LOOK[BLUE].rim, 0));
    if (kind === RED) this.needles = line(a.needles, LOOK[RED].rim, 0.8);
    // Purple still shows what it's made of: a blue and a red star circle it
    if (kind === PURPLE) this.stars = [BLUE, RED].flatMap((k) => [0, 1, 2].map((n) => { const s = new THREE.Sprite(glowMat(k, 0.95 - n * 0.28)); s.material.color.set(LOOK[k].rim); s.scale.setScalar(0.42 - n * 0.1); s.renderOrder = 3; g.add(s); return s; }));
    scene.add(g);
    this.trail = trail ? Array.from({ length: 6 }, (_, i) => {
      const s = new THREE.Sprite(glowMat(kind, 0.5 * (1 - i / 6)));
      scene.add(s);
      return s;
    }) : [];
  }

  // pull: 1 while a Blue hangs still and drags everyone in
  show(pos, size, pull = 0) {
    const g = this.group;
    g.visible = size > 0.002;
    if (!g.visible) return;
    const t = time.value;
    g.position.copy(pos);
    g.scale.setScalar(size * (1 + 0.05 * Math.sin(t * 19) + 0.03 * Math.sin(t * 31)));
    this.hoops.rotation.set(t * 1.7, t * LOOK[this.kind].spin, t * 0.9);
    if (this.inward) this.inward.forEach((m, i) => { const p = (t * (0.7 + pull * 0.6) + i / 3) % 1; m.scale.setScalar(0.55 + (pull ? 1.5 : 0.6) * (1 - p)); m.rotation.set(0.35 * Math.sin(i * 2 + 1), t * 3 + i * 2 + p * 4, 0.35 * Math.cos(i * 2)); m.material.opacity = Math.min(1, p * 3) * (1 - p) * 1.3; });
    if (this.needles) { this.needles.rotation.set(t * 2.3, t * 5, t * 1.1); this.needles.scale.setScalar(0.9 + 0.22 * Math.sin(t * 43)); }
    if (this.stars) this.stars.forEach((s, i) => { const a = t * 7 + (i > 2 ? Math.PI : 0) - (i % 3) * 0.28; s.position.set(Math.cos(a) * 0.78, Math.sin(a * 1.0 + (i > 2 ? 0.6 : -0.6)) * 0.34, Math.sin(a) * 0.78); });
    if (this.bolts && Math.random() < 0.35) {
      this.bolts.material.rotation = Math.random() * 6.283;
      this.bolts.material.map = A.bolts[Math.random() < 0.5 ? 0 : 1];
    }
  }

  // Ghosts behind a flying orb. at(i) gives the place for the i-th one.
  showTrail(at, size) {
    this.trail.forEach((s, i) => { s.position.copy(at(i + 1)); s.scale.setScalar(size * 2 * (1 - i / 8)); });
  }

  dispose() {
    this.scene.remove(this.group, ...this.trail);
    for (const o of [...this.group.children, ...this.trail]) o.material.dispose();
  }
}

// A one-off explosion: a shell of energy, a ring along the ground and flying sparks.
// Blue ones collapse inwards instead.
export class Burst {
  constructor(scene, kind, pos, radius, seconds) {
    const a = assets(), u = this.u = uniforms(kind);
    this.scene = scene; this.radius = radius; this.seconds = seconds; this.start = clock();
    this.inward = kind === BLUE;
    u.hollow.value = 1; u.reach.value = 1.1;
    const g = this.group = new THREE.Group();
    g.position.copy(pos);
    this.shell = new THREE.Mesh(a.ball, new THREE.ShaderMaterial({ uniforms: u, vertexShader: BALL_VS, fragmentShader: BALL_FS, transparent: true, depthWrite: false }));
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: LOOK[kind].core, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    this.ring = new THREE.Mesh(a.ring, new THREE.MeshBasicMaterial({ color: LOOK[kind].rim, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.dust = new THREE.Points(a.dust, dustMat(u));
    this.dust.scale.setScalar(radius);
    g.add(this.shell, this.flash, this.ring, this.dust);
    scene.add(g);
    this.update();
  }

  // false once it's over
  update() {
    const t = (clock() - this.start) / 1000 / this.seconds;
    if (t >= 1) { this.dispose(); return false; }
    const out = 1 - Math.pow(1 - t, 3), k = this.inward ? 1 - out : out, fade = 1 - t;
    this.shell.scale.setScalar(Math.max(0.01, this.radius * 2 * k));
    this.ring.scale.setScalar(Math.max(0.01, this.radius * 1.25 * k));
    this.flash.scale.setScalar(Math.max(0.01, this.radius * 2.4 * Math.max(0, 1 - t * 2.5)));
    this.ring.material.opacity = fade * 0.8;
    this.u.alpha.value = fade;
    this.u.burst.value = t;
    return true;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const o of this.group.children) o.material.dispose();
  }
}
