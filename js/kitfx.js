import * as THREE from 'three';
import { clock } from './clock.js?v=261225.1715.0641';
import { sharedFx } from './orbfx.js?v=261225.1715.0641';

// How the moves of the fighters in js/roster.js look: sweeping cuts, beams, balls of energy, whips and whirlwinds. They
// share one shader, so there's little to prepare. What they do is in js/arsenal.js.
export const ARC = 0, WAVE = 1, BEAM = 2, BALL = 3, STORM = 4, WHIP = 5, SHELL = 6;

const VS = `
uniform float kind, now, seed, u; varying vec2 vT; varying vec3 vN, vV; varying float vZ;
void main() {
  vec3 p = position; vT = uv; vZ = -position.z * length(modelMatrix[2].xyz);
  if (kind > 4.5 && kind < 5.5) { // a whip: it darts out, bends, and comes back
    float z = -p.z, out1 = sin(min(1.0, u * 1.15) * 3.14159);
    p.xy *= (1.0 - 0.85 * z) * (0.6 + 0.4 * out1); p.z *= out1;
    p.xy += vec2(sin(z * 7.0 + seed * 9.0 + now * 13.0), cos(z * 5.0 + seed * 5.0 + now * 11.0)) * 5.0 * sin(z * 3.14159) * (1.3 - out1);
  }
  if (kind > 3.5 && kind < 4.5) p.xz += vec2(sin(now * 3.0 + p.y * 5.0), cos(now * 2.3 + p.y * 4.0)) * 0.12 * p.y;
  vec4 w = modelMatrix * vec4(p, 1.0); vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = `
uniform sampler2D map; uniform float kind, now, seed, u, alpha; uniform vec3 color, edge;
varying vec2 vT; varying vec3 vN, vV; varying float vZ;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV))), n = texture2D(map, vT * vec2(1.7, 0.9) + vec2(seed, seed - now * 1.3)).r, a = 1.0; vec3 c = color;
  if (kind < 1.5) { // a crescent: bright along its edge, torn behind it
    float s = abs(vT.x * 2.0 - 1.0), taper = 1.0 - s * s, lead = smoothstep(1.0 - 0.75 * taper, 1.0, vT.y);
    float show = kind < 0.5 ? smoothstep(0.0, 0.12, u * 2.8 - vT.x) * (1.0 - u * u * u) : 1.0;
    a = lead * smoothstep(1.0, 0.85, s) * (0.55 + 0.9 * n) * show;
    c = mix(color, edge, smoothstep(0.72, 0.94, vT.y) * taper);
  } else if (kind < 2.5) {
    float k = f + (n - 0.5) * 0.6 + (texture2D(map, vec2(vT.x * 2.0 + now * 0.4, vZ * 0.13 - now * 3.6)).r - 0.5) * 0.6;
    c = mix(color, edge, smoothstep(0.35, 0.75, k)); a = smoothstep(0.05, 0.5, k) * smoothstep(0.0, 0.5, vZ);
  } else if (kind < 3.5) { float k = f + (n - 0.5) * 0.5; c = mix(color, edge, smoothstep(0.45, 0.85, k)); a = smoothstep(0.0, 0.35, k); }
  else if (kind < 4.5) {
    float m = texture2D(map, vec2(vT.x * 2.0 - now * 1.6 + vT.y, vT.y * 1.3 + now * 0.25)).r;
    a = smoothstep(0.42, 0.72, m) * smoothstep(0.0, 0.12, vT.y) * smoothstep(1.0, 0.7, vT.y) * 0.75; c = mix(color, edge, m);
  } else if (kind < 5.5) c = mix(color * 0.45, edge, f * f * 0.8);
  else { a = pow(1.0 - f, 2.5) * (0.5 + 0.7 * n); }
  a = min(1.0, a) * alpha; if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;
let GEO = null;
function shapes() {
  if (GEO) return GEO;
  const pos = [], uv = [], nor = [], index = [], N = 28; // the crescent lies flat: X along its edge, -Z ahead
  for (let i = 0; i <= N; i++) for (let k = 0; k < 2; k++) {
    const t = i / N, a = (t - 0.5) * 2.5, r = k ? 1 : 0.62;
    pos.push(Math.sin(a) * r, 0, -Math.cos(a) * r); uv.push(t, k); nor.push(0, 1, 0);
    if (i < N && !k) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const arc = new THREE.BufferGeometry(); arc.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); arc.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); arc.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); arc.setIndex(index);
  const tube = (seg) => new THREE.CylinderGeometry(1, 1, 1, 18, seg, seg < 2).rotateX(-Math.PI / 2).translate(0, 0, -0.5), ball = new THREE.SphereGeometry(1, 24, 16);
  const cone = new THREE.CylinderGeometry(1, 0.22, 1, 26, 10, true).translate(0, 0.5, 0);
  GEO = [arc, arc, tube(1), ball, cone, tube(16), ball];
  return GEO;
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), WHITE = 0xffffff;
export class Glow {
  constructor(scene, kind, color, edge = WHITE) {
    this.scene = scene;
    this.u = { map: { value: sharedFx().noise }, kind: { value: kind }, now: { value: 0 }, seed: { value: Math.random() }, u: { value: 0 }, alpha: { value: 1 }, color: { value: new THREE.Color(color) }, edge: { value: new THREE.Color(edge) } };
    this.mesh = new THREE.Mesh(shapes()[kind], new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: VS, fragmentShader: FS }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }

  // dir: which way its -Z goes; along: roughly which way its X goes
  aim(at, dir, along = null) {
    Z.copy(dir).negate().normalize(); X.copy(along ?? (Math.abs(Z.y) > 0.95 ? X.set(1, 0, 0) : X.set(0, 1, 0).cross(Z)));
    X.addScaledVector(Z, -X.dot(Z)).normalize(); Y.crossVectors(Z, X);
    this.mesh.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); this.mesh.position.copy(at);
    return this;
  }

  size(x, y = x, z = x) { this.mesh.scale.set(x, y, z); return this; }
  show(u, alpha = 1) { this.u.u.value = u; this.u.alpha.value = alpha; this.u.now.value = (clock() / 1000) % 500; }
  dispose() { this.scene.remove(this.mesh); this.mesh.material.dispose(); }
}

// Something that's there for `seconds`. step(k, glow) moves it; k goes from 0 to 1.
export class Brief {
  constructor(view, seconds, step = null) { Object.assign(this, { view, seconds, step, start: clock() }); this.update(); }
  update() {
    const k = (clock() - this.start) / 1000 / this.seconds;
    if (k >= 1) { this.view.dispose(); return false; }
    if (this.step) this.step(k, this.view); else this.view.show(k);
    return true;
  }
}

// Points shooting up out of the ground (or rocks)
let SPIKES = null;
export class Spikes {
  constructor(scene, at, reach, color, rock) {
    if (!SPIKES) {
      const parts = [];
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4, r = i ? 0.25 + 0.07 * i : 0, h = 1.5 - r * 0.9;
        parts.push(new THREE.ConeGeometry(0.17 - 0.006 * i, h, 5).translate(0, h / 2, 0).rotateX(r * 0.55).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * r, 0, Math.sin(a) * r).toNonIndexed());
      }
      SPIKES = new THREE.BufferGeometry(); SPIKES.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.attributes.position.array]), 3)); SPIKES.computeVertexNormals();
    }
    this.scene = scene; this.reach = reach; this.start = clock();
    this.mesh = new THREE.Mesh(SPIKES, new THREE.MeshStandardMaterial({ color, roughness: rock ? 1 : 0.25, metalness: 0, flatShading: true, emissive: rock ? 0 : color, emissiveIntensity: 0.35 }));
    this.mesh.castShadow = true; this.mesh.position.copy(at); this.mesh.rotation.y = at.x * 7 + at.z * 3; scene.add(this.mesh); this.update();
  }

  update() {
    const t = (clock() - this.start) / 1000, up = Math.min(1, t / 0.1) * Math.min(1, Math.max(0, (1.1 - t) / 0.3));
    this.mesh.scale.set(this.reach, Math.max(0.01, this.reach * 0.75 * up), this.reach);
    if (t < 1.1) return true;
    this.scene.remove(this.mesh); this.mesh.material.dispose(); return false;
  }
}
