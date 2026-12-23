import * as THREE from 'three';
import { CONFIG } from './config.js?v=261223.2251.3592';
import { SHAPES } from './avatar.js?v=261223.2251.3592';
import { fleshMat, make, merge, fbm, lerp3, step, mix, rib, musclePaint, MUSCLE, DARK } from './flesh.js?v=261223.2251.3592';
import { SlashStorm } from './slashfx.js?v=261223.2251.3592';
import { sharedFx } from './orbfx.js?v=261223.2251.3592';

// The Malevolent Shrine: a giant head of the caster rising behind them, its mouth torn open and
// full of teeth, over a lake of blood, with slashes everywhere. This is only the picture; who gets
// cut is worked out in js/domain.js.

const D = CONFIG.king.domain, SCALE = 21; // how many times bigger than a real head
const LIP = -0.0675; // where the mouth is painted on the face: the head is cut in two there
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const R = Math.random;

let S = null;
function shapes() {
  if (S) return S;
  const { barrel, frontPatch, HEAD, BODY } = SHAPES;
  const y0 = HEAD[0][0], y1 = HEAD.at(-1)[0];
  const size = (y) => { let i = 0; while (i < HEAD.length - 2 && y > HEAD[i + 1][0]) i++; const [a, b] = [HEAD[i], HEAD[i + 1]], t = (y - a[0]) / (b[0] - a[0]); return [mix(a[1], b[1], t), mix(a[2], b[2], t)]; };
  const lip = [LIP, ...size(LIP)];
  const top = [lip, ...HEAD.filter((r) => r[0] > LIP)], low = [...HEAD.filter((r) => r[0] < LIP), lip];
  const face = (rings) => { const g = frontPatch(rings), p = g.attributes.position, uv = g.attributes.uv, w = 0.66 * 0.11; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getX(i) / (2 * w), (p.getY(i) - y0) / (y1 - y0)); return g; };
  // The outline of the mouth. a: 0 = front, + = right; k: how far out
  const edge = (a, k) => {
    const dx = Math.sin(a), dz = -Math.cos(a);
    for (let i = 0; i < BODY.length; i++) {
      const p = BODY[i], q = BODY[(i + 1) % BODY.length], ax = p[0] * lip[1], az = p[1] * lip[2], bx = q[0] * lip[1] - ax, bz = q[1] * lip[2] - az, den = dx * bz - dz * bx;
      const r = (ax * bz - az * bx) / den, t = (ax * dz - az * dx) / den;
      if (r > 0 && t >= -1e-6 && t <= 1 + 1e-6) return V(dx * r * k, 0, dz * r * k);
    }
    return V(dx * lip[1] * k, 0, dz * lip[2] * k);
  };
  // Three rows of teeth. up: -1 hanging from above, 1 standing in the jaw
  const teeth = (up) => {
    const out = [];
    for (const [k, n, reach, len] of [[0.94, 17, 1.9, 0.05], [0.75, 13, 1.65, 0.037], [0.54, 9, 1.3, 0.027]]) for (let i = 0; i < n; i++) {
      const a = mix(-reach, reach, (i + (up > 0 ? 0.5 : 0)) / (n - 1)), at = edge(a, k), big = i % 4 === (up > 0 ? 1 : 2) ? 1.55 : 0.75 + R() * 0.45, h = len * big, r = 0.0058 + h * 0.07;
      const t = new THREE.ConeGeometry(r, h, 9, 5), p = t.attributes.position;
      for (let v = 0; v < p.count; v++) { const q = (p.getY(v) + h / 2) / h; p.setZ(v, p.getZ(v) + q * q * h * 0.24); } // curved backwards, to hold on
      t.translate(0, h / 2 - 0.004, 0);
      if (up < 0) t.scale(1, -1, 1);
      if (up < 0) { const ix = t.index.array; for (let v = 0; v < ix.length; v += 3) [ix[v], ix[v + 1]] = [ix[v + 1], ix[v]]; }
      t.computeVertexNormals();
      t.rotateZ((R() - 0.5) * 0.22); t.rotateY(-a * 0.8); t.translate(at.x, 0, at.z);
      out.push(make(t, (q) => { const y = Math.abs(q.y) / h, b = fbm(q.x * 160, q.y * 90, q.z * 160); return lerp3(lerp3([0.62, 0.45, 0.2], [0.95, 0.9, 0.76], step(0, 0.55, y)), [0.25, 0.006, 0.008], Math.max(step(0.3, 0.04, y), step(0.62, 0.74, b) * 0.8)); }, null, 14));
    }
    return out;
  };
  // Gums and the roof / floor of the mouth, just inside the lip
  const gum = (up) => {
    const g = barrel([[-0.004, lip[1] * 1.005, lip[2] * 1.005], [0.005, lip[1] * 0.97, lip[2] * 0.97]]);
    return make(g, (p) => lerp3(musclePaint(p), DARK, step(0.05, 0.02, Math.hypot(p.x, p.z)) * 0.8), null, 5).scale(1, up, 1);
  };
  const tongueLine = new THREE.CatmullRomCurve3([V(0, 0.004, 0.05), V(0.004, 0.022, 0), V(-0.003, 0.02, -0.06), V(0.002, 0.004, -0.11), V(0.006, -0.03, -0.128)]);
  const tongue = make(new THREE.TubeGeometry(tongueLine, 30, 0.026, 12), (p) => lerp3([0.5, 0.05, 0.07], [0.22, 0.01, 0.02], fbm(p.x * 60, p.y * 60, p.z * 60)), null, 4);
  { const p = tongue.attributes.position, c = V(0, 0, 0); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 13) / 30; tongueLine.getPointAt(Math.min(1, t), c); const w = 1.15 - t * t * 0.95; p.setXYZ(i, c.x + (p.getX(i) - c.x) * w, c.y + (p.getY(i) - c.y) * 0.42 * w, c.z + (p.getZ(i) - c.z) * w); } tongue.computeVertexNormals(); }
  // The torn corners of the mouth: strings of flesh between the jaws, drawn between two frames of the jaw
  const almond = (w, h, tilt) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.quadraticCurveTo(-w * 0.2, h * 1.1, w, h * 0.25); s.quadraticCurveTo(w * 0.1, -h * 0.9, -w, 0); return new THREE.ShapeGeometry(s, 10).rotateZ(tilt); };
  // Eyes: two pairs, slanted. On the front of the face, each lying on its panel.
  const onFace = (g, x, y, lift) => { const [w, d] = size(y), slope = Math.atan2(0.1 * d, 0.66 * w); g.rotateY(Math.PI); g.rotateY(-Math.sign(x) * slope); return g.translate(x, y, -(d - 0.1 * d * Math.abs(x) / (0.66 * w)) - lift); };
  const eyes = [], dark = [];
  for (const s of [-1, 1]) for (const [x, y, k] of [[0.036, 0.024, 1], [0.047, -0.008, 0.62]]) {
    const flip = (g) => { if (s > 0) { g.scale(-1, 1, 1); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; } return g; };
    dark.push(onFace(flip(almond(0.03 * k, 0.021 * k, 0.32)), s * x, y, 0.005));
    eyes.push(onFace(flip(almond(0.0245 * k, 0.0145 * k, 0.32)), s * x, y, 0.0065));
    dark.push(onFace(new THREE.CircleGeometry(0.0048 * k, 12).scale(0.5, 1.6, 1), s * x, y + 0.001, 0.008));
  }
  // Black markings
  const bar = (x, y, w, h, r) => onFace(new THREE.PlaneGeometry(w, h).rotateZ(r), x, y, 0.0045);
  for (const s of [-1, 1]) dark.push(bar(s * 0.03, 0.058, 0.036, 0.0065, -s * 0.5), bar(s * 0.03, 0.072, 0.026, 0.005, -s * 0.5), bar(s * 0.056, -0.03, 0.02, 0.005, s * 0.4), bar(s * 0.054, -0.042, 0.022, 0.005, s * 0.4));
  dark.push(bar(0.0001, 0.082, 0.008, 0.03, 0));
  const join = (list) => merge(list, ['position', 'normal', 'uv']);
  // Bones rising out of the lake around it
  const bones = [];
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) {
    const g = rib(1, 0, 0.16, 0.13, { from: 0.12, to: 0.72, r: 0.0085 }), z = -0.36 + i * 0.075, out = 0.24 + 0.02 * Math.sin(i * 2.1), k = 1 + 0.35 * Math.sin(i * 1.7);
    g.rotateX(-Math.PI / 2).rotateY(Math.PI / 2).scale(k, k, k);
    g.computeBoundingBox();
    const bb = g.boundingBox; g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y - 0.02, -(bb.min.z + bb.max.z) / 2);
    g.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2); g.rotateZ(s * 0.12);
    bones.push(g.translate(s * out, 0, z));
  }
  // The throat is a hollow, open at the front, getting darker inwards.
  const throat = make(new THREE.SphereGeometry(1, 24, 14, Math.PI, Math.PI).rotateY(Math.PI), (p) => lerp3(MUSCLE, [0.006, 0, 0], step(0, 0.55, Math.abs(p.z))), null, 0.6).scale(0.085, 0.085, 0.062);
  S = {
    top: barrel(top), low: barrel(low).translate(0, -LIP, 0), faceTop: face(top), faceLow: face(low).translate(0, -LIP, 0),
    mouthTop: gum(-1).translate(0, LIP, 0), mouthLow: merge([gum(1), tongue]), teethTop: merge(teeth(-1)).translate(0, LIP, 0), teethLow: merge(teeth(1)),
    eyes: join(eyes), dark: join(dark), bones: merge(bones), throat,
    cord: new THREE.CylinderGeometry(0.0035, 0.0045, 1, 7, 6).translate(0, 0.5, 0), lake: new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), dome: new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
  };
  make(S.cord, musclePaint, (p) => { const k = 0.55 + 1.8 * (p.y - 0.5) ** 2 * 2; p.x *= k; p.z *= k; }, 12);
  return S;
}

const AREA_VS = `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LAKE_FS = `
uniform sampler2D map; uniform float time, radius, fade; uniform vec3 at; uniform vec4 cut;
varying vec3 vW;
void main() {
  if (dot(vW, cut.xyz) > cut.w) discard;
  vec2 q = vW.xz - at.xz;
  float r = length(q), n = texture2D(map, q * 0.21).r;
  float o = smoothstep(radius, radius - 0.9, r + n * 1.6) * fade;
  if (o < 0.02) discard;
  float a = texture2D(map, vW.xz * 0.33 + time * 0.02).r, b = texture2D(map, vW.xz * 0.47 - time * 0.027).r;
  float a2 = texture2D(map, (vW.xz + 0.09) * 0.33 + time * 0.02).r, b2 = texture2D(map, (vW.xz + 0.09) * 0.47 - time * 0.027).r;
  vec3 v = normalize(cameraPosition - vW), nr = normalize(vec3((a2 - a) * 0.9, 1.0, (b2 - b) * 0.9));
  vec3 c = mix(vec3(0.07, 0.001, 0.002), vec3(0.16, 0.003, 0.004), a * b * 1.6);
  float f = 0.04 + 0.6 * pow(1.0 - max(dot(nr, v), 0.0), 4.0);
  vec3 l = reflect(-v, nr);
  c += vec3(0.42, 0.02, 0.02) * f + vec3(1.0, 0.45, 0.35) * pow(max(dot(l, normalize(vec3(0.444, 0.832, 0.333))), 0.0), 90.0) * 0.8;
  gl_FragColor = vec4(c, o * 0.96);
  #include <colorspace_fragment>
}`;
// The air turns red and dark inside; from outside it's a faint red haze.
const DOME_FS = `
uniform sampler2D map; uniform float time, radius, fade; uniform vec3 at; uniform vec4 cut;
varying vec3 vW;
void main() {
  if (dot(vW, cut.xyz) > cut.w) discard;
  vec3 d = (vW - at) / radius;
  float n = texture2D(map, vec2(atan(d.z, d.x) * 0.955, d.y * 0.8 - time * 0.03)).r, h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(vec3(0.3, 0.012, 0.01), vec3(0.015, 0.0, 0.003), smoothstep(0.0, 0.75, h + (n - 0.5) * 0.5));
  gl_FragColor = vec4(c, fade * (gl_FrontFacing ? 0.1 + 0.12 * n : 0.74 + 0.2 * h));
  #include <colorspace_fragment>
}`;

export class ShrineView {
  // dir: which way the caster looks. color: their fur.
  constructor(scene, centre, dir, color) {
    const s = shapes(), fx = sharedFx(), F = fleshMat();
    this.scene = scene; this.centre = centre;
    const root = this.root = new THREE.Group(), flat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, ...o });
    const f = dir.clone().setY(0);
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    this.yaw = Math.atan2(-f.x, -f.z);
    this.mats = {
      fur: flat({ map: SHAPES.FUR_TEX, color: color.clone().multiplyScalar(0.9), emissive: 0x120303 }), face: flat({ map: SHAPES.FACE_TEX, color: 0xb59a96, emissive: 0x1c0605, alphaTest: 0.5 }),
      bone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, envMap: F.envMap, envMapIntensity: 0.35, emissive: 0x2a0604 }),
      eyes: new THREE.MeshBasicMaterial({ color: 0xff1208, fog: false }), dark: new THREE.MeshBasicMaterial({ color: 0x080203 }),
    };
    const add = (on, geo, m) => { const x = new THREE.Mesh(geo, m); x.castShadow = m === this.mats.fur; on.add(x); return x; };
    this.head = new THREE.Group(); this.jaw = new THREE.Group();
    add(this.head, s.top, this.mats.fur); add(this.head, s.faceTop, this.mats.face); add(this.head, s.mouthTop, F.flesh); add(this.head, s.teethTop, this.mats.bone); add(this.head, s.eyes, this.mats.eyes); add(this.head, s.dark, this.mats.dark);
    const hinge = this.hinge = V(0, LIP, 0.075), low = new THREE.Group();
    this.jaw.position.copy(hinge); low.position.set(0, 0, -hinge.z); this.jaw.add(low);
    add(low, s.low, this.mats.fur); add(low, s.faceLow, this.mats.face); add(low, s.mouthLow, F.flesh); add(low, s.teethLow, this.mats.bone);
    this.throat = add(this.head, s.throat, F.flesh);
    this.throat.position.set(0, LIP - 0.045, 0.03);
    // Strings of flesh at the corners of the mouth: [x, z above, z below]
    this.cords = [-1, 1].flatMap((k) => [[k * 0.09, -0.02, -0.035], [k * 0.092, 0.006, -0.008], [k * 0.09, 0.032, 0.02], [k * 0.08, -0.05, -0.068]]).map(([x, za, zb]) => { const m = add(this.head, s.cord, F.flesh); m.userData = { a: V(x, LIP, za), b: V(x * 0.96, 0, zb - hinge.z) }; return m; });
    this.bones = add(root, s.bones, this.mats.bone);
    root.add(this.head); this.head.add(this.jaw);
    root.scale.setScalar(SCALE); root.rotation.y = this.yaw;
    root.position.copy(centre).addScaledVector(f, -D.behind).setY(0);
    this.cut = { value: new THREE.Vector4(0, 0, 0, 1) }; // see clash.js
    const u = this.u = { cut: this.cut, map: { value: fx.noise }, time: fx.time, radius: { value: 1 }, fade: { value: 0 }, at: { value: V(centre.x, 0, centre.z) } };
    const area = (fragmentShader) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: AREA_VS, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.lake = new THREE.Mesh(s.lake, area(LAKE_FS)); this.lake.position.set(centre.x, 0.012, centre.z); this.lake.renderOrder = -2;
    this.dome = new THREE.Mesh(s.dome, area(DOME_FS)); this.dome.position.set(centre.x, 0, centre.z); this.dome.renderOrder = -3;
    this.storm = new SlashStorm(scene, 190, { rate: 3.2, len: 2.4, dome: true });
    scene.add(root, this.lake, this.dome);
    this.update(0.01, 0, 0);
  }

  // radius: of the area right now; age: seconds since it opened; gone: 0-1 while it ends
  update(radius, age, gone) {
    const up = Math.min(1, age / D.grow), rise = 1 - (1 - up) ** 3, open = step(0.45, 1, age / (D.grow * 1.5)) * (1 - gone);
    const t = age * 9;
    this.jaw.rotation.x = -(0.98 * open + 0.035 * open * Math.sin(t) * Math.sin(t * 0.37)); // it trembles as it roars
    this.head.rotation.x = 0.26 * open;
    this.head.position.y = -0.3 + 0.585 * rise - 0.5 * gone * gone;
    this.bones.position.y = -0.4 * (1 - rise) - 0.4 * gone * gone;
    this.mats.eyes.color.setRGB(1.6 + 0.8 * Math.sin(age * 5), 0.03, 0.015);
    const stretch = V(0, 0, 0), q = this.jaw.quaternion;
    for (const c of this.cords) {
      stretch.copy(c.userData.b).applyQuaternion(q).add(this.hinge).sub(c.userData.a);
      const l = Math.max(0.001, stretch.length());
      c.position.copy(c.userData.a); c.scale.set(1, l, 1); c.quaternion.setFromUnitVectors(V(0, 1, 0), stretch.divideScalar(l));
    }
    this.throat.scale.set(1, 0.25 + 0.75 * open, 1);
    this.u.radius.value = radius; this.u.fade.value = Math.min(1, up * 1.5) * (1 - gone);
    this.lake.scale.setScalar(radius); this.dome.scale.setScalar(radius);
    this.storm.show(this.u.at.value, V(radius * 0.95, radius * 0.42, radius * 0.95), up >= 1 ? 1 - gone : 0);
  }

  dispose() {
    this.scene.remove(this.root, this.lake, this.dome); this.storm.dispose();
    for (const m of [...Object.values(this.mats), this.lake.material, this.dome.material]) m.dispose();
  }
}
