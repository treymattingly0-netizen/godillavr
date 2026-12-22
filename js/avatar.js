import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.0501.a8fc';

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
const HAND_GEO = [null, null]; // left, right

// A rigidly skinned hand: one draw call, with a bone per finger joint.
// Modelled palm-down: palm faces -Y, fingers point -Z, `inner` is the thumb side.
const UPPER_ARM = 0.3, FOREARM = 0.3; // metres; the arm stretches past this, like GT arms
const FINGERS = (inner) => [
  // [x, z, width, [segment lengths], yaw, [max curl base, max curl tip]]
  [inner * 0.026, -0.04, 0.024, [0.042, 0.034], 0, [1.3, 1.5]],             // index
  [-inner * 0.017, -0.04, 0.046, [0.044, 0.036], 0, [1.4, 1.6]],            // middle (wide)
  [inner * 0.048, -0.01, 0.026, [0.034, 0.03], -inner * 0.35, [0.9, 1.1]],  // thumb
];
function buildHand(side, material) {
  const inner = -side;
  const root = new THREE.Bone();
  const bones = [root];
  // Rounded palm pad with a knuckle ridge.
  const parts = [
    [new THREE.SphereGeometry(1, 16, 10).scale(0.047, 0.019, 0.046).translate(0, -0.026, 0.002), root],
    [new THREE.CapsuleGeometry(0.014, 0.06, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.9, 1).translate(-side * 0.004, -0.028, -0.036), root],
  ];
  const joints = [];
  for (const [x, z, w, [la, lb], yaw, [ma, mb]] of FINGERS(inner)) {
    const base = new THREE.Bone();
    base.position.set(x, -0.03, z);
    base.rotation.y = yaw;
    const tip = new THREE.Bone();
    tip.position.set(0, 0, -la);
    root.add(base); base.add(tip);
    bones.push(base, tip);
    // Round, tapering segments: a knuckle ball, then a finger that ends in a rounded point.
    const r = 0.012, sx = w / (2 * r);
    parts.push([new THREE.SphereGeometry(r, 10, 8).scale(sx, 1, 1), base]);
    parts.push([new THREE.CylinderGeometry(r * 0.9, r, la, 10).rotateX(-Math.PI / 2).translate(0, 0, -la / 2).scale(sx, 1, 1), base]);
    parts.push([new THREE.SphereGeometry(r * 0.9, 10, 8).scale(sx, 1, 1), tip]);
    parts.push([new THREE.CylinderGeometry(r * 0.25, r * 0.9, lb, 10).rotateX(-Math.PI / 2).translate(0, 0, -lb / 2).scale(sx * 0.95, 1, 1), tip]);
    parts.push([new THREE.SphereGeometry(r * 0.27, 8, 6).translate(0, 0, -lb).scale(sx * 0.95, 1, 1), tip]);
    joints.push([base, tip, ma, mb]);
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
    const gg = geo.toNonIndexed().applyMatrix4(bone.matrixWorld);
    const bi = bones.indexOf(bone);
    pos.push(...gg.attributes.position.array); nor.push(...gg.attributes.normal.array); uv.push(...gg.attributes.uv.array);
    for (let v = 0; v < gg.attributes.position.count; v++) { si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0); }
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

// Arms: unit length along +Z, scaled to fit.
const limb = (r0, r1) => shared(new THREE.CylinderGeometry(r1, r0, 1, 8, 1).translate(0, 0.5, 0).rotateX(Math.PI / 2));
const UPPER_GEO = limb(0.05, 0.042), FORE_GEO = limb(0.044, 0.034);
const ELBOW_GEO = shared(new THREE.IcosahedronGeometry(0.044, 1));

// The Godilla: a chunky low-poly gorilla with a grey chest, face and hands.
// It is driven by the physics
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
      fur: this.fur, belly: flat(0xc9c6c2, { map: BELLY_TEX }),
      face: flat(0xb9b4b0), muzzle: flat(0x8e8783),
      dark: flat(0x141414, { roughness: 0.3 }), white: flat(0xf4f1ea, { roughness: 0.4 }),
    };
    const fur = 'fur', belly = 'belly', face = 'face', muzzle = 'muzzle', dark = 'dark', white = 'white';
    this.handMats = [0, 1].map(() => new THREE.MeshStandardMaterial({ color: 0x55504d, roughness: 0.75, emissive: 0x000000 }));
    this.setColor(furColor);

    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
    const add = (parent, geo, mat, pos, scl = [1, 1, 1], rot = [0, 0, 0]) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos); m.scale.set(...scl); m.rotation.set(...rot);
      parent.add(m);
    };

    // Model parts are built facing +Z, then turned to face -Z (where the player looks).
    // Torso: the collider sphere sits at the centre.
    this.torso = prefab('torso', mats, (torso) => {
      const body = new THREE.Group();
      body.rotation.y = Math.PI;
      body.scale.setScalar(CONFIG.torsoRadius / 0.23);
      torso.add(body);
      add(body, ico(0.23), fur, V(0, 0, 0), [1.15, 1, 0.85]);
      add(body, ico(0.2), fur, V(0, 0.13, -0.05), [1.25, 0.75, 0.85]);   // shoulder hump
      add(body, ico(0.16), belly, V(0, 0, 0.16), [1, 1.15, 0.35]);   // chest
      for (const s of [-1, 1]) {
        add(torso, ico(0.058, 0), fur, V(s * CONFIG.shoulderWidth, CONFIG.torsoRadius - CONFIG.shoulderDrop, 0));
      }
    });
    this.root.add(this.torso);

    // Head (hidden in first person so it doesn't block the view).
    this.head = prefab('head', mats, (head) => {
      const hd = new THREE.Group();
      hd.rotation.y = Math.PI;
      hd.scale.setScalar(CONFIG.headRadius / 0.135);
      head.add(hd);
      add(hd, ico(0.135), fur, V(0, 0, 0), [1, 1.08, 1]);
      add(hd, ico(0.1), face, V(0, -0.005, 0.08), [1.12, 1.02, 0.7]);
      add(hd, ico(0.062), muzzle, V(0, -0.05, 0.115), [1.3, 0.78, 0.85]);
      for (const s of [-1, 1]) {
        add(hd, ico(0.012, 0), dark, V(s * 0.016, -0.04, 0.165));                 // nostril
        add(hd, ico(0.03), white, V(s * 0.043, 0.025, 0.118), [1, 1.05, 0.7]);    // eye
        add(hd, ico(0.017), dark, V(s * 0.043, 0.024, 0.137), [1, 1, 0.6]);       // pupil
        add(hd, new THREE.BoxGeometry(0.075, 0.024, 0.045), fur, V(s * 0.04, 0.066, 0.125), [1, 1, 1], [0.25, 0, -s * 0.22]); // brow
        add(hd, ico(0.032, 0), face, V(s * 0.135, 0, 0), [0.5, 1, 0.9]);          // ear
      }
      add(hd, new THREE.BoxGeometry(0.06, 0.008, 0.01), dark, V(0, -0.085, 0.13), [1, 1, 1], [0.2, 0, 0]); // mouth
    });
    this.root.add(this.head);

    // Arms: upper arm and forearm meeting at an elbow.
    const part = (geo) => { const m = new THREE.Mesh(geo, this.fur); m.castShadow = true; this.root.add(m); return m; };
    this.arms = [0, 1].map(() => ({ upper: part(UPPER_GEO), fore: part(FORE_GEO), elbow: part(ELBOW_GEO) }));

    // Hands: a palm with three jointed fingers (index, a wide middle finger, thumb) that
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
      h.add(prefab('cuff', mats, (cuff) => {  // furry back of the hand / wrist
        add(cuff, new THREE.SphereGeometry(1, 12, 8), fur, V(0, -0.014, 0.045), [0.045, 0.024, 0.032]);
      }));
      g.userData.joints = joints;
      this.root.add(g);
      return g;
    });
    this._curl = [[0, 0, 0], [0, 0, 0]];

    // Debug: wireframe of the actual collision spheres (your own avatar only).
    this.debug = null;
    if (name === null) {
      const wire = new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true, transparent: true, opacity: 0.5 });
      this.debug = new THREE.Group();
      this.debugTorso = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.torsoRadius, 16, 10), wire);
      this.debugHead = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.headRadius, 12, 8), wire);
      this.debugHands = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(CONFIG.handRadius, 10, 6), wire));
      this.debug.add(this.debugTorso, this.debugHead, ...this.debugHands);
      this.debug.visible = false;
      scene.add(this.debug);
    }

    // Name tag floating above the head (other players only).
    this.nameTag = null;
    this._tagTex = [null, null]; // quiet, talking
    if (name !== null) this.setName(name);

    this._yaw = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this._v = new THREE.Vector3();
    this._shoulder = new THREE.Vector3();
    this._wrist = new THREE.Vector3();
    this._elbow = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._pole = new THREE.Vector3();
  }

  setColor(hex) {
    this.fur.color.set(hex);
  }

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
    this.scene.remove(this.root);
    if (this.debug) this.scene.remove(this.debug);
    this._freeTags();
    this.root.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.isSkinnedMesh) o.skeleton.dispose();
      o.material?.dispose(); // (the fur textures are shared, and stay)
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
    mesh.lookAt(to);
  }

  update(player, showHead, dt) {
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
      const visible = hand.tracked;
      const arm = this.arms[i];
      arm.upper.visible = arm.fore.visible = arm.elbow.visible = this.handMeshes[i].visible = visible;
      if (!visible) continue;

      this.handMeshes[i].position.copy(hand.pos);
      this.handMeshes[i].quaternion.copy(hand.quat || this._yaw);
      this.handMats[i].emissive.setHex(hand.touching ? 0x553311 : 0x000000);
      // Fingers ease toward the controller's curl.
      const joints = this.handMeshes[i].userData.joints, cur = this._curl[i];
      const k = 1 - Math.exp(-25 * dt);
      for (let f = 0; f < 3; f++) {
        cur[f] += ((hand.curl?.[f] ?? 0) - cur[f]) * k;
        const [base, tip, maxA, maxB] = joints[f];
        base.rotation.x = -cur[f] * maxA;
        tip.rotation.x = -cur[f] * maxB;
      }

      this._shoulder.set(side * CONFIG.shoulderWidth, CONFIG.torsoRadius - CONFIG.shoulderDrop, 0)
        .applyQuaternion(this._yaw).add(player.torsoPos);
      // The arm ends at the wrist (behind the hand along the grip), so the whole hand shows.
      const wrist = this._wrist.set(0, 0, 0.045).applyQuaternion(hand.quat || this._yaw).add(hand.pos);
      const elbow = this._elbowAt(this._shoulder, wrist, side);
      this._place(arm.upper, this._shoulder, elbow);
      this._place(arm.fore, elbow, wrist);
      arm.elbow.position.copy(elbow);
    }

    if (!this.debug?.visible) return;
    this.debugTorso.position.copy(player.torsoPos);
    this.debugHead.position.copy(player.headPos);
    for (let i = 0; i < 2; i++) this.debugHands[i].position.copy(player.hands[i].pos);
  }
}
