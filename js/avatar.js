import * as THREE from 'three';
import { fleshMat, longBone } from './flesh.js?v=261226.0138.2b2f';
import { Wounds, wrapUvs, openMaterial, stumps } from './wounds.js?v=261226.0138.2b2f';
import { bitten, sliced, setHoles, holeWall, takesArm, sizeOf, armLeft } from './bite.js?v=261226.0138.2b2f';
import { SURFACES } from './world.js?v=261226.0138.2b2f';
import { CONFIG } from './config.js?v=261226.0138.2b2f';

// Mottled fur texture (greyscale, tinted by the material colour so player colours work).
// Shared by every avatar, so dispose() leaves it alone.
function noiseTex(lo, hi, cell) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let y = 0; y < 256; y += cell) for (let x = 0; x < 256; x += cell) {
    const v = Math.round(255 * (lo + Math.random() * (hi - lo)));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, cell, cell);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.userData.shared = true;
  return t;
}
const FUR_TEX = noiseTex(0.78, 1, 8);
const BELLY_TEX = noiseTex(0.7, 1, 6);

// The face and chest are painted on patches that lie on the front of the head and body.
// Outside the painted shape they're cut away, so the fur shows.
function paintTex(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  // Filled polygon from fractions of the canvas.
  paint((color, pts) => {
    g.fillStyle = color; g.beginPath();
    for (const [x, y] of pts) g.lineTo(x * w, y * h);
    g.fill();
  }, g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const mirror = (pts) => pts.map(([x, y]) => [1 - x, y]);
const FACE_TEX = paintTex(256, 416, (poly) => {
  poly('#b9b4b0', [[0.2, 0.2], [0.5, 0.25], [0.8, 0.2], [0.97, 0.38], [0.94, 0.72], [0.74, 0.92], [0.26, 0.92], [0.06, 0.72], [0.03, 0.38]]);
  poly('#8e8783', [[0.3, 0.56], [0.7, 0.56], [0.86, 0.68], [0.76, 0.86], [0.24, 0.86], [0.14, 0.68]]); // muzzle
  poly('#141414', [[0.27, 0.77], [0.73, 0.77], [0.7, 0.795], [0.3, 0.795]]);                            // mouth
  for (const f of [(p) => p, mirror]) {
    poly('#f4f1ea', f([[0.14, 0.4], [0.24, 0.345], [0.38, 0.36], [0.42, 0.43], [0.34, 0.49], [0.2, 0.485]])); // eye
    poly('#141414', f([[0.27, 0.375], [0.36, 0.375], [0.38, 0.43], [0.33, 0.475], [0.26, 0.46], [0.24, 0.415]])); // pupil
    poly('#ffffff', f([[0.29, 0.39], [0.32, 0.39], [0.32, 0.41], [0.29, 0.41]]));
    poly('#5c5653', f([[0.08, 0.35], [0.22, 0.285], [0.45, 0.335], [0.45, 0.375], [0.23, 0.335], [0.1, 0.385]])); // brow
    poly('#141414', f([[0.38, 0.62], [0.46, 0.63], [0.45, 0.67], [0.38, 0.66]]));                               // nostril
  }
});
const CHEST_TEX = paintTex(256, 320, (poly, g) => {
  poly('#fff', [[0.22, 0.12], [0.78, 0.12], [0.95, 0.34], [0.92, 0.7], [0.72, 0.92], [0.28, 0.92], [0.08, 0.7], [0.05, 0.34]]);
  g.globalCompositeOperation = 'source-atop'; // the same mottled belly as before, inside that shape
  g.imageSmoothingEnabled = false;
  g.drawImage(BELLY_TEX.image, 0, 0, 160, 200, 0, 0, 256, 320);
});

// A faceted barrel: rings [y, half width, half depth] joined by flat panels. `profile` is the
// outline seen from above, facing -Z. UVs are in metres, so the fur has the same grain everywhere.
const BODY = [[0, -1], [0.66, -0.9], [1, -0.34], [1, 0.34], [0.66, 0.9], [0, 1], [-0.66, 0.9], [-1, 0.34], [-1, -0.34], [-0.66, -0.9]];
const BLOCK = [[0.68, -1], [1, -0.6], [1, 0.6], [0.68, 1], [-0.68, 1], [-1, 0.6], [-1, -0.6], [-0.68, -1]];
const FUR_REPEAT = 0.4;
function barrel(rings, profile = BODY) {
  const pos = [], uv = [], n = profile.length;
  const at = ([y, hx, hz], k) => [profile[k % n][0] * hx, y, profile[k % n][1] * hz];
  const mid = (rings[0][0] + rings.at(-1)[0]) / 2;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  const tri = (a, b, c, ua, ub, uc) => {
    N.crossVectors(B.fromArray(b).sub(A.fromArray(a)), C.fromArray(c).sub(A));
    const out = N.x * (a[0] + b[0] + c[0]) + N.y * (a[1] + b[1] + c[1] - 3 * mid) + N.z * (a[2] + b[2] + c[2]) > 0;
    pos.push(...a, ...(out ? b : c), ...(out ? c : b)); uv.push(...ua, ...(out ? ub : uc), ...(out ? uc : ub));
  };
  const widest = Math.max(...rings.map((r) => r[1]));
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < n; k++) {
    const p = [at(rings[r], k), at(rings[r], k + 1), at(rings[r + 1], k + 1), at(rings[r + 1], k)];
    const u = (i) => (i * widest * 0.66) / FUR_REPEAT, v = (y) => y / FUR_REPEAT;
    const t = [[u(k), v(p[0][1])], [u(k + 1), v(p[1][1])], [u(k + 1), v(p[2][1])], [u(k), v(p[3][1])]];
    tri(p[0], p[1], p[2], t[0], t[1], t[2]); tri(p[0], p[2], p[3], t[0], t[2], t[3]);
  }
  for (const ring of [rings[0], rings.at(-1)]) for (let k = 0; k < n; k++) {
    const a = at(ring, k), b = at(ring, k + 1), c = [0, ring[0], 0], t = (p) => [p[0] / FUR_REPEAT, p[2] / FUR_REPEAT];
    tri(a, b, c, t(a), t(b), t(c));
  }
  return finish(pos, uv);
}

// The two front panels of a barrel, a hair in front of it, for a painted patch.
function frontPatch(rings) {
  const pos = [], uv = [], lift = 0.0025;
  const w = 0.66 * Math.max(...rings.map((r) => r[1])), y0 = Math.min(...rings.map((r) => r[0])), y1 = Math.max(...rings.map((r) => r[0]));
  const at = ([y, hx, hz], side) => side ? [side * 0.66 * hx, y, -0.9 * hz - lift] : [0, y, -hz - lift];
  for (let r = 0; r + 1 < rings.length; r++) for (const [l, m] of [[-1, 0], [0, 1]]) {
    const p = [at(rings[r], l), at(rings[r], m), at(rings[r + 1], m), at(rings[r + 1], l)];
    if (rings[r + 1][0] > rings[r][0]) p.reverse();
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); uv.push(0.5 - p[i][0] / (2 * w), (p[i][1] - y0) / (y1 - y0)); }
  }
  return finish(pos, uv);
}

function finish(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); // (no shared vertices, so every panel is flat)
  return g;
}

// Merge every mesh under `group` into one geometry per material (fewer draw calls:
// a Godilla is ~15 draw calls instead of ~45). Returns [[material, geometry], ...].
function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    g.applyMatrix4(o.matrixWorld);
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    o.geometry.dispose();
  });
  return [...buckets].map(([mat, geos]) => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const n = geos.reduce((a, g) => a + g.attributes[name].array.length, 0);
      const arr = new Float32Array(n);
      let off = 0;
      for (const g of geos) { arr.set(g.attributes[name].array, off); off += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, name === 'uv' ? 2 : 3));
    }
    geos.forEach((g) => g.dispose());
    return [mat, out];
  });
}

// Every avatar has the same shape, so each piece is modelled once and its geometry shared:
// a player joining doesn't cause a hitch. `build(group)` models the piece with material *names*
// ('fur', 'face', ...); `mats` maps those to this avatar's own materials.
const shared = (geo) => { geo.userData.shared = true; return geo; };
const PREFABS = new Map();
function prefab(name, mats, build) {
  if (!PREFABS.has(name)) {
    const g = new THREE.Group();
    build(g);
    PREFABS.set(name, mergeByMaterial(g).map(([mat, geo]) => [mat, shared(geo)]));
  }
  const group = new THREE.Group();
  for (const [mat, geo] of PREFABS.get(name)) {
    const m = new THREE.Mesh(geo, mats[mat]);
    m.castShadow = true;
    group.add(m);
  }
  return group;
}
// Which parts of the hand light up when it touches something: not the palm, mostly the fingertips.
const BLOOD = new THREE.Color(0x5e0508);
const FINGER_GLOW = new THREE.DataTexture(new Uint8Array([0, 110, 255, 255].flatMap((v) => [v, v, v, 255])), 4, 1);
FINGER_GLOW.needsUpdate = true;
const HAND_GEO = [null, null]; // left, right

// A rigidly skinned hand: one draw call, with a bone per finger joint.
// Modelled palm-down: palm faces -Y, fingers point -Z, `inner` is the thumb side.
const UPPER_ARM = 0.3, FOREARM = 0.3; // metres; the arm stretches past this, like GT arms
const INDEX_TIP = 0.043;
const FINGERS = (inner) => [
  // [x, z, width, height, [segment lengths], yaw, [max curl base, max curl tip]]
  // The two fingers are a matching pair, 3 mm apart (the owner's wish)
  [inner * 0.022, -0.042, 0.04, 0.03, [0.053, INDEX_TIP], 0, [1.35, 1.55]],       // index
  [-inner * 0.021, -0.042, 0.04, 0.03, [0.053, INDEX_TIP], 0, [1.35, 1.55]],      // middle
  [inner * 0.046, 0.006, 0.032, 0.03, [0.042, 0.036], -inner * 0.75, [0.32, 0.1]], // thumb
];
// A chunky block with cut corners, narrower at both ends, from z = 0 to z = -len.
const block = (w, h, len) => barrel([[0, w * 0.42, h * 0.42], [len * 0.2, w / 2, h / 2], [len * 0.75, w / 2, h / 2], [len, w * 0.38, h * 0.38]], BLOCK).rotateX(-Math.PI / 2);
function buildHand(side, material) {
  const inner = -side;
  const root = new THREE.Bone();
  const bones = [root];
  const parts = [
    [barrel([[-0.05, 0.03, 0.017], [-0.022, 0.044, 0.02], [0.025, 0.046, 0.019], [0.046, 0.04, 0.016]], BLOCK).rotateX(-Math.PI / 2).translate(0, -0.026, 0), root],
  ];
  const joints = [];
  for (const [x, z, w, h, [la, lb], yaw, [ma, mb]] of FINGERS(inner)) {
    const base = new THREE.Bone();
    base.position.set(x, -0.028, z);
    base.rotation.y = yaw;
    const tip = new THREE.Bone();
    tip.position.set(0, 0, -la);
    root.add(base); base.add(tip);
    bones.push(base, tip);
    parts.push([block(w, h, la + 0.004), base], [block(w * 0.94, h * 0.94, lb), tip]);
    joints.push([base, tip, ma, mb, yaw]);
  }
  root.updateMatrixWorld(true);
  // Bake each part into hand space and tie all its vertices to its bone (once per side).
  const slot = side < 0 ? 0 : 1;
  const geo = HAND_GEO[slot] ??= shared(bakeHand(parts, bones));
  for (const [g] of parts) g.dispose();
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  // Big enough for any finger pose, so hands that are out of view can be skipped.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.03), 0.2);
  return { mesh, joints };
}

function bakeHand(parts, bones) {
  const pos = [], nor = [], uv = [], si = [], sw = [];
  for (const [geo, bone] of parts) {
    const gg = geo.clone().applyMatrix4(bone.matrixWorld);
    const bi = bones.indexOf(bone);
    pos.push(...gg.attributes.position.array); nor.push(...gg.attributes.normal.array);
    const glow = bi === 0 ? 0 : bone.children.length ? 1 : 2; // palm, first finger joint, fingertip (see FINGER_GLOW)
    for (let v = 0; v < gg.attributes.position.count; v++) { uv.push((glow + 0.5) / 4, 0.5); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0); }
    gg.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return geo;
}

// The same hand as a balloon (js/simian.js): every block of it can swell up into a round bag. `puff` in the uniforms
// goes from 0 (just the hand) to 1; the palm swells first, then the fingers pop out one by one, the thumb last.
const PUFF_GEO = [null, null];
export function balloonHand(side) {
  const uniforms = { puff: { value: 0 }, ripple: { value: 0 }, time: { value: 0 } };
  const material = new THREE.MeshStandardMaterial({ color: 0x55504d, roughness: 0.75 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'attribute vec3 bag; attribute vec3 bagN; attribute float turn; uniform float puff, ripple, time; varying float vPuff;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'vPuff = smoothstep(turn * 0.6, turn * 0.6 + 0.4, puff); vec3 objectNormal = normalize(mix(normal, bagN, vPuff));')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, bag, vPuff) + bagN * ripple * 0.005 * sin(length(position.xz) * 90.0 - time * 34.0);');
    s.fragmentShader = 'varying float vPuff;\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + 0.9 * vPuff;\n{ float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); diffuseColor.rgb *= 1.0 - 0.55 * vPuff * smoothstep(0.55, 1.0, rim); }') // skin stretched thin: lighter, with dark seams between the bulges ...
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness - 0.36 * vPuff;'); // ... and shiny
  };
  material.customProgramCacheKey = () => 'balloon';
  const { mesh, joints } = buildHand(side, material);
  const slot = side < 0 ? 0 : 1, bones = mesh.skeleton.bones;
  if (!PUFF_GEO[slot]) {
    const old = mesh.geometry.attributes, pos = [], nor = [], bag = [], bagN = [], turn = [], si = [], sw = [], index = [], v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3(), h = new THREE.Vector3();
    bones.forEach((bone, b) => {
      // The block this bone moves, seen from the bone, as a box with many points
      const toBone = mesh.skeleton.boneInverses[b], back = toBone.clone().invert(), box = new THREE.Box3();
      for (let i = 0; i < old.position.count; i++) if (old.skinIndex.getX(i) === b) box.expandByPoint(v.fromBufferAttribute(old.position, i).applyMatrix4(toBone));
      box.getCenter(c); box.getSize(h).multiplyScalar(0.5);
      const palm = b === 0, first = pos.length / 3, g = new THREE.BoxGeometry(2, 2, 2, 9, 9, 9), p = g.attributes.position, big = palm ? [0.062, 0.044, 0.054] : [h.x * 1.75, h.y * 1.95, h.z * 1.4];
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); n.copy(v).normalize();
        const k = Math.max(0.9, 1 - 0.12 * Math.max(0, v.length() - 1.2)), at = (x, y, z) => new THREE.Vector3(c.x + x, c.y + y, c.z + z).applyMatrix4(back).toArray(); // (corners cut off a little)
        pos.push(...at(v.x * h.x * k, v.y * h.y * k, v.z * h.z * k)); bag.push(...at(n.x * big[0], n.y * big[1], n.z * big[2]));
        bagN.push(...new THREE.Vector3(n.x / big[0], n.y / big[1], n.z / big[2]).transformDirection(back).toArray());
        nor.push(...n.fromBufferAttribute(g.attributes.normal, i).transformDirection(back).toArray());
        turn.push(palm ? 0 : (Math.floor((b - 1) / 2) + 1) / 3); si.push(b, 0, 0, 0); sw.push(1, 0, 0, 0);
      }
      for (const i of g.index.array) index.push(first + i);
      g.dispose();
    });
    const geo = PUFF_GEO[slot] = shared(new THREE.BufferGeometry());
    for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['bag', bag, 3], ['bagN', bagN, 3], ['turn', turn, 1], ['skinWeight', sw, 4]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setIndex(index);
  }
  mesh.geometry = PUFF_GEO[slot];
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.03), 0.35);
  const group = new THREE.Group(), roll = new THREE.Group();
  roll.rotation.z = -side * Math.PI / 2; roll.add(mesh); group.add(roll);
  return { group, mesh, joints, material, uniforms };
}

// Arms: two barrels, unit length along +Z, scaled to fit.
const arm = (r0, r1, r2) => shared(barrel([[0, r0, r0], [0.1, (r0 + r1) / 2 + 0.004, (r0 + r1) / 2 + 0.004], [0.14, r1, r1], [0.17, r1, r1], [0.3, r2, r2]])
  .rotateX(Math.PI / 2).scale(1, 1, 1 / 0.3));
const UPPER_GEO = arm(0.056, 0.074, 0.056), FORE_GEO = arm(0.056, 0.074, 0.05);

// For arms that grow back: a bare bone along +Z (unit length), and raw muscle
let BONE = null;
const boneGeo = () => (BONE ??= shared(longBone(0.3, 0.0165, false).rotateX(Math.PI / 2).scale(1, 1, 1 / 0.3)));
const RAW = new THREE.MeshStandardMaterial({ color: 0xa3201c, roughness: 0.3, map: noiseTex(0.55, 1, 6) });
RAW.userData.shared = true;

const TORSO = [[-0.21, 0.108, 0.1], [-0.19, 0.122, 0.112], [-0.03, 0.172, 0.158], [0.03, 0.172, 0.158], [0.16, 0.138, 0.128], [0.195, 0.115, 0.105]];
const HEAD = [[-0.125, 0.074, 0.076], [-0.115, 0.082, 0.085], [-0.03, 0.11, 0.112], [0.045, 0.11, 0.112], [0.112, 0.086, 0.09], [0.125, 0.07, 0.074]];

// For what's under the fur (wounds.js, ragdoll.js)
export const SHAPES = { barrel, frontPatch, TORSO, HEAD, UPPER_GEO, FORE_GEO, BODY, FUR_TEX, FACE_TEX, CHEST_TEX };

// The Godilla: a blocky low-poly gorilla (the owner's own model design): barrel body, floating
// head, thick two-part arms and chunky jointed hands. It is driven by the physics
// state: head, torso, two stretchy arms and two hands. Hands are drawn where
// the hand colliders are (not where the controllers are).
export class Avatar {
  constructor(scene, { furColor = 0x2f6fd6, name = null } = {}) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
    this.fur = flat(furColor, { map: FUR_TEX });
    const mats = {
      fur: this.fur,
      chest: flat(0xc9c6c2, { map: CHEST_TEX, alphaTest: 0.5 }),
      face: flat(0xffffff, { map: FACE_TEX, alphaTest: 0.5 }),
    };
    this.handMats = [0, 1].map(() => new THREE.MeshStandardMaterial({ color: 0x55504d, roughness: 0.75, emissive: 0x000000, emissiveMap: FINGER_GLOW, flatShading: true }));
    this._glow = [0, 0];
    this.setColor(furColor);

    // Torso: the collider sphere sits at the centre.
    this.torso = prefab('torso', mats, (g) => g.add(new THREE.Mesh(barrel(TORSO), 'fur'), new THREE.Mesh(frontPatch(TORSO), 'chest')));
    this.root.add(this.torso);

    // Head (hidden in first person so it doesn't block the view).
    this.head = prefab('head', mats, (g) => g.add(new THREE.Mesh(barrel(HEAD), 'fur'), new THREE.Mesh(frontPatch(HEAD), 'face')));
    this.root.add(this.head);

    // Arms: upper arm and forearm meeting at an elbow.
    const part = (geo) => { const m = new THREE.Mesh(geo, this.fur); m.castShadow = true; this.root.add(m); return m; };
    this.arms = [0, 1].map(() => ({ upper: part(UPPER_GEO), fore: part(FORE_GEO) }));

    // Hands: a palm with three jointed fingers (index, middle, thumb) that
    // curl with the controller's trigger, grip and thumb rest. Built in controller-grip
    // space: fingers along -Z, palm facing +X on the left hand and -X on the right.
    this.handMeshes = [0, 1].map((i) => {
      const side = i === 0 ? -1 : 1;
      const g = new THREE.Group();
      const h = new THREE.Group();     // modelled palm-down, then rolled onto its side
      h.rotation.z = -side * Math.PI / 2;
      g.add(h);
      const { mesh, joints } = buildHand(side, this.handMats[i]);
      h.add(mesh);
      g.userData.joints = joints;
      this.root.add(g);
      return g;
    });
    this._curl = [[0, 0, 0], [0, 0, 0]];
    this.wounds = null; // made when first hurt
    this._hurt = 0;
    this._bloody = [0, 0];
    this.gone = [0, 0]; // arms: 0 whole, 1 off at the elbow, 2 off at the shoulder
    this.stumps = null;
    this.holes = [];    // round holes through the chest (js/bite.js)
    this._holes = ''; this._walls = [];
    this.cut = [0, 0];  // where a missing arm was cut off (see armLeft in js/bite.js)
    this._slices = [null, null];
    this.grow = [0, 0]; // 0-1: how far the missing half of an arm has grown back
    this._new = [null, null];

    // Name tag floating above the head (other players only).
    this.nameTag = null;
    this._tagTex = [null, null]; // quiet, talking
    if (name !== null) this.setName(name);

    this._yaw = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this._v = new THREE.Vector3(); this._aim = new THREE.Matrix4();
    this._shoulder = new THREE.Vector3();
    this._wrist = new THREE.Vector3();
    this._elbow = new THREE.Vector3();
    this._tip = new THREE.Vector3();
    this._from = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._pole = new THREE.Vector3();
  }

  setColor(hex) {
    this.fur.color.set(hex);
    for (const s of this._open ?? []) if (s.whole === this.fur) { s.open.color.set(hex); s.bite?.color.set(hex); }
    for (const s of this._slices ?? []) s?.color.set(hex);
  }

  // 0 fine - 3 torn open (see gore.js)
  setWounds(level) {
    if (level === this._hurt) return;
    this._hurt = level;
    this._opened();
    this.wounds.set(level);
    this._dress();
  }

  // k: 0 clean - 1 drenched in blood
  setGory(k) {
    if (k === (this._gory ?? 0)) return;
    this._gory = k;
    this._opened();
    this.wounds.splash(k);
  }

  _opened() {
    if (!this.wounds) {
      const pieces = [[this.torso, 'torso', TORSO], [this.head, 'head', HEAD]].map(([group, which, rings]) => [[...group.children], which, rings]);
      this.wounds = new Wounds(SHAPES, this);
      // The fur, chest and face, once whole and once with a hole in them.
      this._open = pieces.flatMap(([meshes, which, rings]) => meshes.map((mesh) => {
        if (!mesh.geometry.attributes.uv1) mesh.geometry.setAttribute('uv1', wrapUvs(mesh.geometry, rings[0][0], rings.at(-1)[0]));
        return { mesh, whole: mesh.material, open: openMaterial(mesh.material, which), bite: which === 'torso' ? bitten(mesh.material, this.wounds.holes) : null };
      }));
    }
  }

  _dress() { for (const s of this._open) s.mesh.material = this.holes.length && s.bite ? s.bite : this._hurt > 2 ? s.open : s.whole; }

  // Round holes through the chest (js/bite.js)
  setHoles(holes) {
    const key = holes.map((h) => [...h.o.toArray(), sizeOf(h)].map((v) => v.toFixed(3)).join()).join('|');
    if (key === this._holes) return;
    this._holes = key; this.holes = [...holes];
    this._opened();
    setHoles(this.wounds.holes, holes);
    holes.forEach((h, i) => {
      let w = this._walls[i];
      if (!w) { w = this._walls[i] = new THREE.Mesh(undefined, bitten(fleshMat().flesh, this.wounds.holes, true)); w.receiveShadow = true; this.torso.add(w); }
      w.geometry.dispose(); w.geometry = holeWall(h);
    });
    this._walls.forEach((w, i) => { w.visible = i < holes.length; });
    this.wounds.set(Math.max(0, this._hurt), holes.length > 0);
    this._dress();
  }

  // Everything that has to look like the fur (js/regrow.js makes it glow)
  *furs() { yield this.fur; for (const s of this._slices) if (s) yield s; for (const s of this._open ?? []) if (s.whole === this.fur) { yield s.open; if (s.bite) yield s.bite; } }

  // gone: 0 whole, 1 the lower half (or part of it), 2 all of it (or down to a bit of the upper half); cut: see armLeft in js/bite.js
  setArm(i, gone, cut = 0) {
    const left = armLeft(gone, cut);
    if (gone === this.gone[i] && left === armLeft(this.gone[i], this.cut[i])) return;
    this.gone[i] = gone; this.cut[i] = left;
    this._opened();
    // The half that's cut through ends there.
    const half = left % 1 ? Math.floor(left) : -1, arm = this.arms[i];
    this.wounds.cuts[i].value = left % 1;
    if (half >= 0 && !this._slices[i]) this._slices[i] = sliced(this.fur, this.wounds.cuts[i]);
    [arm.upper, arm.fore].forEach((m, k) => { m.material = k === half ? this._slices[i] : this.fur; });
    this.wounds.setCut(i, half);
    if (!this.stumps) {
      const S = stumps(), add = (on, geo) => { const m = new THREE.Mesh(geo, fleshMat().flesh); m.castShadow = m.receiveShadow = true; m.visible = false; on.add(m); return m; };
      this.stumps = [0, 1].map((k) => [add(this.root, S.elbow), add(this.torso, S.shoulder[k])]);
    }
  }

  // Where arm i came off, and which way that points
  stump(i, at, way) {
    const g = this.gone[i], m = this.stumps[i][0];
    if (armLeft(g, this.cut[i]) > 0) { way.set(0, 0, 1).applyQuaternion(m.quaternion); at.copy(m.position); } else { way.set(i ? 1 : -1, 0.15, 0).applyQuaternion(this.torso.quaternion); at.set(i ? 0.18 : -0.18, 0.08, 0).applyQuaternion(this.torso.quaternion).add(this.torso.position); }
    return at.addScaledVector(way, 0.05).multiplyScalar(this.size ?? 1);
  }

  // k: 0 clean - 1 red and wet
  setBloodyHand(i, k) {
    if (k === this._bloody[i]) return;
    this._bloody[i] = k;
    this.handMats[i].color.setHex(0x55504d).lerp(BLOOD, k);
    this.handMats[i].roughness = 0.75 - 0.45 * Math.min(1, k * 2);
  }

  // In pieces: ragdoll.js shows those, so there's nothing here.
  setTorn(on) { this.root.visible = !on && !this.hidden; } // (hidden: vanished in smoke, js/ninja.js)

  setName(name) {
    if (name === this._name) return;
    this._name = name;
    this._freeTags();
    this._drawTag();
  }

  // Name tag turns green while this player is talking.
  setSpeaking(on) {
    if (on === !!this._speaking || !this.nameTag) return;
    this._speaking = on;
    this._drawTag();
  }

  _freeTags() {
    for (const t of this._tagTex) t?.dispose();
    this._tagTex = [null, null];
  }

  // Both looks are kept, so the tag can flick between them as someone talks.
  _drawTag() {
    const tex = this._tagTex[this._speaking ? 1 : 0] ??= this._tagTexture(this._name, this._speaking);
    if (!this.nameTag) {
      this.nameTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
      this.nameTag.scale.set(0.5, 0.125, 1);
      this.root.add(this.nameTag);
    } else this.nameTag.material.map = tex;
  }

  _tagTexture(name, speaking) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = speaking ? 'rgba(30,160,70,0.9)' : 'rgba(0,0,0,0.55)';
    g.beginPath(); g.roundRect(0, 6, 256, 52, 26); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 32px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(name).slice(0, 16), 128, 33, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  dispose() {
    this.wounds?.dispose();
    for (const w of this._walls) { w.geometry.dispose(); w.material.dispose(); }
    for (const s of this._slices) s?.dispose();
    for (const s of this._open ?? []) s.bite?.dispose();
    for (const s of this._open ?? []) { s.open.dispose(); s.whole.dispose(); }
    this.scene.remove(this.root);
    this._freeTags();
    this.root.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.isSkinnedMesh) o.skeleton.dispose();
      if (!o.material?.userData.shared) o.material?.dispose(); // (the fur textures are shared, and stay)
    });
  }

  // Two-bone arm: where the elbow goes between shoulder and wrist. It bends outward and
  // back like a gorilla's; past full reach the arm straightens and stretches (as in GT).
  _elbowAt(shoulder, wrist, side) {
    const d = shoulder.distanceTo(wrist);
    const dir = this._dir.subVectors(wrist, shoulder).divideScalar(Math.max(d, 1e-5));
    if (d >= UPPER_ARM + FOREARM - 1e-4) return this._elbow.copy(shoulder).addScaledVector(dir, d * UPPER_ARM / (UPPER_ARM + FOREARM));
    const a = (d * d + UPPER_ARM * UPPER_ARM - FOREARM * FOREARM) / (2 * d);
    const h = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - a * a));
    const pole = this._pole.set(side * 0.8, -0.35, 0.5).applyQuaternion(this._yaw); // out, down, back
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-6) pole.set(side, 0, 0).applyQuaternion(this._yaw);
    pole.normalize();
    return this._elbow.copy(shoulder).addScaledVector(dir, a).addScaledVector(pole, h);
  }

  _place(mesh, from, to) {
    mesh.position.copy(from);
    mesh.scale.set(1, 1, Math.max(0.01, from.distanceTo(to)));
    mesh.quaternion.setFromRotationMatrix(this._aim.lookAt(to, from, this._up)); // (not mesh.lookAt: that takes places in the world, and a giant's are scaled)
  }

  // A charged fist (see hero.js). heat: on fire, red: glowing red (0-1 each)
  setFist(i, heat, red) {
    if (!heat && !red && !this._fist?.[i]) return;
    (this._fist ??= [false, false])[i] = heat + red > 0;
    const c = this.handMats[i].color.setHex(0x55504d).lerp(BLOOD, this._bloody[i]);
    c.r += 0.9 * heat + 2.6 * red; c.g = c.g * (1 - red) + 0.22 * heat + 0.03 * red; c.b *= 1 - red;
  }

  // The half of an arm that's growing back: a bone shoots out, muscle creeps along it, then fur; at the end a small hand.
  _regrow(i, arm, elbow, wrist) {
    const k = this.gone[i] ? this.grow[i] : 0;
    let n = this._new[i];
    if (!k) { if (n) n.bone.visible = n.meat.visible = n.fur.visible = false; return; }
    if (!n) {
      const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; this.root.add(m); return m; };
      n = this._new[i] = { bone: add(boneGeo(), fleshMat().flesh), meat: add(FORE_GEO, RAW), fur: add(FORE_GEO, this.fur) };
    }
    const upper = this.gone[i] === 2, to = upper ? elbow : wrist, from = this._from.copy(upper ? this._shoulder : elbow).lerp(to, armLeft(this.gone[i], this.cut[i]) % 1), part = (a, b) => { const x = Math.max(0, Math.min(1, (k - a) / (b - a))); return x * x * (3 - 2 * x); };
    const grow = (m, len, w) => { m.visible = len > 0.01; if (!m.visible) return; this._place(m, from, this._tip.lerpVectors(from, to, len)); m.scale.x = m.scale.y = w; };
    n.meat.geometry = n.fur.geometry = upper ? UPPER_GEO : FORE_GEO;
    const throb = 1 + 0.04 * Math.sin(performance.now() / 60);
    grow(n.bone, part(0, 0.4), 1); grow(n.meat, part(0.2, 0.72), 0.8 * throb); grow(n.fur, part(0.6, 1), 0.98);
    const hand = this.handMeshes[i], size = upper ? 0 : part(0.7, 1);
    if (size > 0.02) { hand.visible = true; hand.scale.setScalar(size * (1 + 0.12 * Math.sin(size * 3.14))); }
  }

  // The end of the index finger, or a point `beyond` metres past it.
  fingertip(i, beyond, out) {
    const tip = this.handMeshes[i].userData.joints[0][1];
    tip.updateWorldMatrix(true, false);
    return out.set(0, 0, -INDEX_TIP - beyond).applyMatrix4(tip.matrixWorld);
  }

  // For whoever takes the body apart (js/gore.js): a big one's parts as a normal one's, right where it is, while `f` runs
  plain(f) {
    const k = this.size ?? 1; if (k === 1) return f();
    const by = this.torso.position.clone().multiplyScalar(k - 1), move = (s) => { for (const o of this.root.children) o.position.addScaledVector(by, s); };
    move(1); this.root.scale.setScalar(1); this.size = 1; this.root.updateMatrixWorld(true);
    try { return f(); } finally { move(-1); this.root.scale.setScalar(k); this.size = k; }
  }

  update(player, showHead, dt) {
    const size = this.size ?? 1; // (giants, js/arsenal.js: all of it is worked out small and drawn big)
    if (this.root.scale.x !== size) this.root.scale.setScalar(size);
    if (size !== 1) {
      const s = (p) => p && p.clone().divideScalar(size);
      player = Object.assign(Object.create(player), { headPos: s(player.headPos), torsoPos: s(player.torsoPos), hands: player.hands.map((h) => Object.assign(Object.create(h), { pos: s(h.pos), view: s(h.view) })) });
    }
    // Body faces where the head faces (yaw only).
    this._yaw.setFromAxisAngle(this._up, player.headYaw);

    this.head.position.copy(player.headPos);
    this.head.quaternion.copy(player.headQuat);
    this.head.visible = showHead;
    if (this.nameTag) this.nameTag.position.set(player.headPos.x, player.headPos.y + 0.28, player.headPos.z);

    this.torso.position.copy(player.torsoPos);
    this.torso.quaternion.copy(this._yaw);

    for (let i = 0; i < 2; i++) {
      const hand = player.hands[i];
      const side = i === 0 ? -1 : 1;
      const visible = hand.tracked || this.gone[i] > 0; // (a lost hand isn't tracked, but its stump shows)
      const arm = this.arms[i];
      const left = armLeft(this.gone[i], this.cut[i]);
      arm.upper.visible = visible && left > 0;
      arm.fore.visible = visible && left > 1;
      this.handMeshes[i].visible = hand.tracked && !this.gone[i] && this.swell?.i !== i; // (swell: it's drawn as a balloon now, js/simian.js)
      if (this.stumps) { this.stumps[i][0].visible = left > 0 && left < 2 && this.grow[i] < 0.15; this.stumps[i][1].visible = !left && this.grow[i] < 0.15 && !this.holes.some((h) => takesArm(h, i)); }
      if (!visible) continue;

      const far = this.stretch?.[i], at = far?.at ?? (hand.view || hand.pos); // far: a rubber arm (js/simian.js); (other players send only where to draw it)
      this.handMeshes[i].position.copy(at);
      this.handMeshes[i].quaternion.copy(hand.quat || this._yaw);
      // Fingers light up in the color of what they touch, and fade when they let go.
      this._glow[i] = hand.touching ? 1 : this._glow[i] * Math.exp(-9 * dt);
      this.handMats[i].emissive.setHex(SURFACES[hand.surface] ?? SURFACES.wood);
      this.handMats[i].emissiveIntensity = this._glow[i] * 1.3;
      // Fingers ease toward the controller's curl.
      const joints = this.handMeshes[i].userData.joints, cur = this._curl[i];
      const k = 1 - Math.exp(-25 * dt);
      // With an orb on its tip (see ORB_* in purple.js) the index finger keeps pointing.
      const pointing = (player.orbFlags || 0) & (i ? 32 | 64 | 128 : 16);
      const cup = (player.ninja & 3) === i + 1; // the hand lies open around a Spiral Orb, more so as it grows (js/ninja.js)
      for (let f = 0; f < 3; f++) {
        const want = (hand.curl?.[f] ?? 0) * (cup ? 0.38 - 0.3 * Math.min(1, (player.ninja >> 3) / 60) : f === 0 && pointing ? 0.25 : 1);
        cur[f] += (want - cur[f]) * k;
        const [base, tip, maxA, maxB, yaw] = joints[f];
        base.rotation.x = -cur[f] * maxA;
        tip.rotation.x = -cur[f] * maxB;
        if (f === 2) { // the thumb also swings in, to lie against the index finger
          base.rotation.y = yaw - Math.sign(yaw) * cur[f] * 0.8;
          tip.rotation.y = -Math.sign(yaw) * cur[f] * 0.3;
        }
      }

      this._shoulder.set(side * CONFIG.shoulderWidth, CONFIG.torsoRadius - CONFIG.shoulderDrop, 0)
        .applyQuaternion(this._yaw).add(player.torsoPos);
      // The arm ends at the wrist (behind the hand along the grip), so the whole hand shows.
      const wrist = this._wrist.set(0, 0, 0.045).applyQuaternion(hand.quat || this._yaw).add(at);
      const elbow = this._elbowAt(this._shoulder, wrist, side);
      if (far?.shake) elbow.y += Math.sin(performance.now() / 17) * far.shake * Math.min(3, this._shoulder.distanceTo(wrist));
      this._place(arm.upper, this._shoulder, elbow);
      this._place(arm.fore, elbow, wrist);
      if (!far && this.handMeshes[i].scale.x !== 1) this.handMeshes[i].scale.setScalar(1);
      if (far) { const d = this._shoulder.distanceTo(wrist), w = Math.max(0.3, 1 - 0.14 * d); this.handMeshes[i].scale.setScalar(1 + Math.min(1.6, 0.25 * d)); arm.upper.scale.x = arm.upper.scale.y = arm.fore.scale.x = arm.fore.scale.y = w; } // stretched thin
      if (this.swell?.i === i) { arm.upper.scale.x = arm.upper.scale.y = 1 + this.swell.upper; arm.fore.scale.x = arm.fore.scale.y = 1 + this.swell.fore; }
      this._regrow(i, arm, elbow, wrist);
      if (left > 0 && left < 2) {
        const s = this.stumps[i][0], w = left % 1 ? 1.25 : 1;
        if (left > 1) s.position.lerpVectors(elbow, wrist, left - 1); else s.position.lerpVectors(this._shoulder, elbow, left);
        s.quaternion.copy(left > 1 ? arm.fore.quaternion : arm.upper.quaternion); s.scale.set(w, w, 1);
      }
    }
  }
}
