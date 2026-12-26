import * as THREE from 'three';
import { bitten, noHoles, sliced } from './bite.js?v=261226.0057.852a';
import { fleshMat, noise2, dataTexture, mix, step, fbm, make, merge, holeAt, holeRim, ribcage, skull, heart, lung, liver, guts, tornEnd, longBone, lerp3, musclePaint, DARK } from './flesh.js?v=261226.0057.852a';

// How hurt a living gorilla looks: blood on the fur (1), deep gashes (2), and at 3 the chest and the
// side of the head are really open: there's a hole in the model with ribs, a beating heart, lungs
// and a skull behind it.

// UVs that wrap once around, front in the middle, y from y0 to y1.
export function wrapUvs(geo, y0, y1) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const mid = Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), -(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)));
    for (let k = i; k < i + 3; k++) {
      let a = Math.hypot(p.getX(k), p.getZ(k)) < 1e-5 ? mid : Math.atan2(p.getX(k), -p.getZ(k));
      if (a - mid > Math.PI) a -= 2 * Math.PI; else if (mid - a > Math.PI) a += 2 * Math.PI;
      uv[k * 2] = 0.5 + a / (2 * Math.PI); uv[k * 2 + 1] = (p.getY(k) - y0) / (y1 - y0);
    }
  }
  return new THREE.BufferAttribute(uv, 2);
}

let T = null;
function textures() {
  if (T) return T;
  const W = 512, H = 256, wb = noise2(W, H, 8, 5, 5), fine = noise2(W, H, 44, 24, 3), fib = noise2(W, H, 12, 40, 3), run = noise2(W, 8, 46, 2, 2);
  const bake = (hole) => {
    const col = new Uint8Array(W * H * 4), bump = new Uint8Array(W * H * 4), mask = hole && new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, u = x / W, v = y / H, h = hole ? hole(u, v) : -9;
      const long = step(0.42, 0.72, run[x]) * 0.6;
      let sev = Math.max(step(0.42, 0.8, wb[i]) * 0.96, step(0.7, 0.82, fine[i]) * 0.8, v < 0.66 && v > 0.66 - long ? 0.6 + 0.2 * step(0.5, 0.7, run[x]) : 0);
      const d = step(0.3, 0.7, wb[i]);
      let c = [mix(38, 92, d), mix(1, 4, d), mix(2, 6, d)], z = 0.55 + wb[i] * 0.2;
      if (hole) {
        sev = Math.max(sev, step(-0.6, -0.1, h) * 0.68);
        // Gashes: three claw-like cuts that open at two wounds
        const g = Math.abs(((u - 0.5) * 9 + (v - 0.5) * 1.6 + 50 + (fine[i] - 0.5) * 0.25) % 0.7 - 0.35) , inside = Math.hypot((u - 0.5) * 6, (v - 0.55) * 2.4) + (wb[i] - 0.5) * 0.7;
        if (inside < 0.95 && g < 0.12 && h < 0.02) { const k = g / 0.12; c = k > 0.72 ? [196, 140, 84] : [mix(44, 142, fib[i]), 12 + 16 * fib[i], 16 + 14 * fib[i]]; z = 0.1 + k * 0.6; sev = 0.66; }
        if (h > -0.1 && h <= 0.02) { const l = step(0.35, 0.65, fine[i]); c = h > -0.03 ? [130, 24, 24] : [mix(160, 226, l), mix(88, 178, l), mix(56, 112, l)]; z = 0.8; sev = 0.4; }
        if (h > 0.02) sev = 0;
        mask.fill(h > -0.07 ? 0 : 255, i * 4, i * 4 + 4);
      }
      col.set([...c, 255 * sev].map((q) => Math.max(0, Math.min(255, q))), i * 4); bump.fill(Math.max(0, Math.min(255, z * 255)), i * 4, i * 4 + 4);
    }
    return { map: dataTexture(W, H, col, true), bumpMap: dataTexture(W, H, bump, false), mask: mask && dataTexture(W, H, mask, false) };
  };
  return T = { stain: bake(null), torso: bake(holeAt.torso), head: bake(holeAt.head) };
}

// Everything shared between bodies. shapes: { barrel, TORSO, HEAD, UPPER_GEO, FORE_GEO, profile } from avatar.js.
let S = null;
export function woundShapes(shapes) {
  if (S) return S;
  const { barrel, TORSO, HEAD, UPPER_GEO, FORE_GEO, BODY } = shapes;
  const size = (rings) => (y) => { let i = 0; while (i < rings.length - 2 && y > rings[i + 1][0]) i++; const [a, b] = [rings[i], rings[i + 1]], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); return [mix(a[1], b[1], t), mix(a[2], b[2], t)]; };
  // A point on the body's surface from wrap-around coordinates
  const surface = (rings) => { const sz = size(rings), y0 = rings[0][0], y1 = rings.at(-1)[0]; return (x, v) => {
    const y = mix(y0, y1, v), [w, d] = sz(y), a = (x - 0.5) * 6.2832, dx = Math.sin(a), dz = -Math.cos(a);
    for (let k = 0; k < BODY.length; k++) { // where that direction crosses the outline
      const p = BODY[k], q = BODY[(k + 1) % BODY.length], ax = p[0] * w, az = p[1] * d, bx = q[0] * w - ax, bz = q[1] * d - az, den = dx * bz - dz * bx;
      if (Math.abs(den) < 1e-9) continue;
      const r = (ax * bz - az * bx) / den, t = (ax * dz - az * dx) / den;
      if (r > 0 && t >= -1e-6 && t <= 1 + 1e-6) return new THREE.Vector3(dx * r, y, dz * r);
    }
    return new THREE.Vector3(dx * w, y, dz * d);
  }; };
  const shell = (rings) => { const g = barrel(rings); g.setAttribute('uv', wrapUvs(g, rings[0][0], rings.at(-1)[0])); return g; };
  const limb = (geo) => { const g = geo.clone().rotateX(-Math.PI / 2); g.setAttribute('uv', wrapUvs(g, 0, 1)); return g.rotateX(Math.PI / 2); };
  // The walls inside: raw muscle, seen through the hole
  // (not in front, where you look in).
  const open = (g) => { const p = g.attributes.position, keep = []; for (let i = 0; i < p.count; i += 3) if (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2) > -0.03) for (let k = i; k < i + 3; k++) keep.push(p.getX(k), p.getY(k), p.getZ(k)); const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); o.computeVertexNormals(); return o; };
  const wall = (rings, k) => make(open(barrel(rings.map(([y, a, b]) => [y * 0.97, a * k, b * k]))), (p) => lerp3(musclePaint(p), DARK, 0.55), null, 12);
  const ts = size(TORSO), inner = (y) => ts(y).map((v) => v * 0.86);
  S = {
    size, surface, inner,
    torso: shell(TORSO), head: shell(HEAD), upper: limb(UPPER_GEO), fore: limb(FORE_GEO),
    chest: merge([wall(TORSO, 0.93), ribcage(inner, { broken: true }), holeRim(holeAt.torso, surface(TORSO), 0.49, 0.52), lung(-1).translate(-0.066, 0.05, 0.01), lung(1).translate(0.066, 0.05, 0.01), liver().translate(0.02, -0.06, -0.02), guts(0.1, 0.09, 0.09).translate(0, -0.135, -0.01)]),
    heart: heart(),
    skull: merge([wall(HEAD, 0.93), skull(), holeRim(holeAt.head, surface(HEAD), 0.6, 0.6)]),
  };
  for (const g of Object.values(S)) if (g.isBufferGeometry) g.userData.shared = true;
  return S;
}

// What's left where an arm came off. elbow: along +Z from the end of the upper arm; shoulder: [left, right], on the body
let STUMPS = null;
export function stumps() {
  if (STUMPS) return STUMPS;
  const turn = (g, d) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  STUMPS = {
    elbow: merge([turn(tornEnd(0.056, 0.056, { strips: 14, length: 0.075 }), at(0, 0, 1)).translate(0, 0, 0.006), turn(longBone(0.15, 0.0135, true), at(0.06, 0.05, 1)).translate(0, 0, -0.035)]),
    shoulder: [-1, 1].map((s) => merge([turn(tornEnd(0.064, 0.064, { strips: 14, length: 0.08 }), at(s, 0.15, 0)).translate(s * 0.158, 0.075, 0), turn(longBone(0.12, 0.015, true), at(s, -0.12, -0.25)).translate(s * 0.13, 0.08, 0), turn(longBone(0.075, 0.008, true), at(s, 0.4, 0.3)).translate(s * 0.14, 0.095, 0.02)])),
  };
  for (const g of [STUMPS.elbow, ...STUMPS.shoulder]) g.userData.shared = true;
  return STUMPS;
}

// Give a fur / chest / face material a hole (the geometry's second UV set says where).
export function openMaterial(m, which) {
  const o = m.clone();
  o.alphaMap = textures()[which].mask; o.alphaMap.channel = 1; o.alphaTest = 0.5; o.side = THREE.DoubleSide;
  return o;
}

// The wounds of one gorilla. body: { torso, head, arms }: groups to hang things on.
export class Wounds {
  constructor(shapes, { torso, head, arms }) {
    const g = woundShapes(shapes), t = textures(), F = fleshMat();
    this.level = 0; this.gory = 0;
    const mat = (k) => new THREE.MeshStandardMaterial({ map: t[k].map, bumpMap: t[k].bumpMap, bumpScale: 3, roughness: 0.34, envMap: F.envMap, envMapIntensity: 0.18, alphaTest: 0.9 });
    this.mats = { stain: mat('stain'), torso: mat('torso'), head: mat('head') };
    this.holes = noHoles(); // see bite.js
    this.mats.bitten = bitten(this.mats.stain, this.holes);
    this.cuts = [{ value: 1 }, { value: 1 }]; // where the arms end
    this.mats.cut0 = sliced(this.mats.stain, this.cuts[0]); this.mats.cut1 = sliced(this.mats.stain, this.cuts[1]);
    this.bite = false;
    const add = (on, geo, m, s = [1, 1, 1]) => { const x = new THREE.Mesh(geo, m); x.scale.set(...s); x.receiveShadow = true; on.add(x); return x; };
    this.shells = [add(torso, g.torso, this.mats.torso, [1.025, 1.01, 1.035]), add(head, g.head, this.mats.head, [1.02, 1.01, 1.035]),
      ...arms.flatMap((a) => [add(a.upper, g.upper, this.mats.stain, [1.03, 1.03, 1]), add(a.fore, g.fore, this.mats.stain, [1.03, 1.03, 1])])];
    this.heart = add(torso, g.heart, F.flesh);
    this.heart.position.set(-0.012, 0.035, -0.072);
    this.inside = [add(torso, g.chest, F.flesh), add(head, g.skull, F.flesh), this.heart];
    this.set(0);
  }

  set(level, bite = this.bite) {
    this.level = level; this.bite = bite;
    // (unhurt: only what splashed on them)
    this.shells[0].material = bite ? this.mats.bitten : level ? this.mats.torso : this.mats.stain; this.shells[1].material = level ? this.mats.head : this.mats.stain;
    for (const s of this.shells) s.visible = level > 0 || this.gory > 0;
    this.inside.forEach((s, i) => { s.visible = level > 2 && !(bite && i !== 1); }); // (a round hole instead of the open chest)
    // The more wounds, the more of the picture shows.
    const own = [0.99, 0.72, 0.5, 0.3][level];
    for (const [k, m] of Object.entries(this.mats)) m.alphaTest = k === 'torso' || k === 'head' ? own : Math.min(own, 0.93 - 0.72 * this.gory);
  }

  // How much blood is on them, 0-1
  splash(k) { this.gory = k; this.set(this.level); }

  // half: the half of arm i that's cut through (0 upper, 1 lower), or -1
  setCut(i, half) { for (let k = 0; k < 2; k++) this.shells[2 + i * 2 + k].material = k === half ? this.mats['cut' + i] : this.mats.stain; }

  // Lub-dub, fast. Returns true at the moment it squeezes, when open wounds spurt.
  beat(time) {
    const t = (time * 1.9) % 1, k = Math.exp(-(((t - 0.1) * 14) ** 2)) + 0.6 * Math.exp(-(((t - 0.32) * 14) ** 2)), was = this._t ?? t;
    this.heart.scale.setScalar(1 - 0.17 * k);
    this._t = t;
    return was > t;
  }

  dispose() { for (const m of Object.values(this.mats)) m.dispose(); }
}
