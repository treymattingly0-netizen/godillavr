import * as THREE from 'three';
import { CONFIG } from './config.js';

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
const WHITE = new THREE.Color(0xffffff);

// Merge every mesh under `group` into one mesh per material (fewer draw calls:
// a Godilla is ~15 draw calls instead of ~45). Keeps the group's own transform.
function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  });
  for (const c of [...group.children]) group.remove(c);
  for (const [mat, geos] of buckets) {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const n = geos.reduce((a, g) => a + g.attributes[name].array.length, 0);
      const arr = new Float32Array(n);
      let off = 0;
      for (const g of geos) { arr.set(g.attributes[name].array, off); off += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, name === 'uv' ? 2 : 3));
    }
    geos.forEach((g) => g.dispose());
    const m = new THREE.Mesh(out, mat);
    m.castShadow = true;
    group.add(m);
  }
}

// The Godilla: a chunky low-poly gorilla with a grey chest and face and pale
// spikes running from the head down the spine. It is driven by the physics
// state: head, torso, two stretchy arms and two hands. Hands are drawn where
// the hand colliders are (not where the controllers are).
export class Avatar {
  constructor(scene, { furColor = 0x2f6fd6, name = null } = {}) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
    const fur = this.fur = flat(furColor, { map: FUR_TEX });
    const spike = this.spikeMat = flat(0xffffff);
    const belly = flat(0xc9c6c2, { map: BELLY_TEX });
    const face = flat(0xb9b4b0), muzzle = flat(0x8e8783);
    const dark = flat(0x141414, { roughness: 0.3 }), white = flat(0xf4f1ea, { roughness: 0.4 });
    this.handMats = [0, 1].map(() => flat(0x55504d, { emissive: 0x000000 }));
    this.setColor(furColor);

    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const up = V(0, 1, 0);
    const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
    const add = (parent, geo, mat, pos, scl = [1, 1, 1], rot = [0, 0, 0]) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos); m.scale.set(...scl); m.rotation.set(...rot);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const spikes = (parent, list, from) => {
      for (const [x, y, z, sz] of list) {
        const m = add(parent, new THREE.ConeGeometry(sz * 0.7, sz * 1.9, 4), spike, V(x, y, z));
        m.quaternion.setFromUnitVectors(up, V(x, y, z).sub(from).normalize());
      }
    };

    // Model parts are built facing +Z, then turned to face -Z (where the player looks).
    // Torso: the collider sphere sits at the centre.
    this.torso = new THREE.Group();
    const body = new THREE.Group();
    body.rotation.y = Math.PI;
    body.scale.setScalar(CONFIG.torsoRadius / 0.23);
    this.torso.add(body);
    add(body, ico(0.23), fur, V(0, 0, 0), [1.15, 1, 0.85]);
    add(body, ico(0.2), fur, V(0, 0.13, -0.05), [1.25, 0.75, 0.85]);   // shoulder hump
    add(body, ico(0.16), belly, V(0, 0, 0.16), [1, 1.15, 0.35]);   // chest
    spikes(body, [[0, 0.29, -0.14, 0.06], [0, 0.19, -0.21, 0.065], [0, 0.06, -0.24, 0.055], [0, -0.06, -0.22, 0.045]], V(0, 0.05, -0.02));
    for (const s of [-1, 1]) {
      add(this.torso, ico(0.058, 0), fur, V(s * CONFIG.shoulderWidth, CONFIG.torsoRadius - CONFIG.shoulderDrop, 0));
    }
    mergeByMaterial(this.torso);
    this.root.add(this.torso);

    // Head (hidden in first person so it doesn't block the view).
    this.head = new THREE.Group();
    const hd = new THREE.Group();
    hd.rotation.y = Math.PI;
    hd.scale.setScalar(CONFIG.headRadius / 0.135);
    this.head.add(hd);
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
    spikes(hd, [[0, 0.14, -0.01, 0.05], [0, 0.13, -0.08, 0.06], [0, 0.07, -0.15, 0.055]], V(0, 0, 0));
    mergeByMaterial(this.head);
    this.root.add(this.head);

    // Arms: a six-sided limb stretched from shoulder to hand.
    const armGeo = new THREE.CylinderGeometry(0.036, 0.048, 1, 6, 1);
    armGeo.translate(0, 0.5, 0);
    armGeo.rotateX(Math.PI / 2); // length along +Z so lookAt points it
    this.arms = [0, 1].map(() => {
      const m = new THREE.Mesh(armGeo, fur);
      m.castShadow = true;
      this.root.add(m);
      return m;
    });

    // Hands: an open palm with four fingers and a thumb, about the size of the hand collider.
    this.handMeshes = [0, 1].map((i) => {
      const side = i === 0 ? -1 : 1;
      const g = new THREE.Group();
      const h = new THREE.Group();
      h.rotation.y = Math.PI + side * 0.35;
      h.scale.setScalar(0.85);
      g.add(h);
      const palm = this.handMats[i];
      add(h, new THREE.BoxGeometry(0.1, 0.035, 0.09), palm, V(0, -0.035, 0.01));
      add(h, new THREE.BoxGeometry(0.105, 0.045, 0.06), fur, V(0, -0.023, -0.03));
      for (let k = 0; k < 4; k++) {
        add(h, new THREE.BoxGeometry(0.022, 0.024, 0.07), palm, V(-0.036 + k * 0.024, -0.039, 0.08), [1, 1, 1], [0.15, (k - 1.5) * 0.12, 0]);
      }
      add(h, new THREE.BoxGeometry(0.022, 0.024, 0.06), palm, V(-side * 0.062, -0.035, 0.035), [1, 1, 1], [0, -side * 0.9, 0]);
      mergeByMaterial(g);
      this.root.add(g);
      return g;
    });

    // Debug: wireframe of the actual collision spheres.
    const wire = new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true, transparent: true, opacity: 0.5 });
    this.debug = new THREE.Group();
    this.debugTorso = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.torsoRadius, 16, 10), wire);
    this.debugHead = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.headRadius, 12, 8), wire);
    this.debugHands = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(CONFIG.handRadius, 10, 6), wire));
    this.debug.add(this.debugTorso, this.debugHead, ...this.debugHands);
    this.debug.visible = false;
    scene.add(this.debug);

    // Name tag floating above the head (other players only).
    this.nameTag = null;
    if (name !== null) this.setName(name);

    this._yaw = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this._v = new THREE.Vector3();
    this._shoulder = new THREE.Vector3();
  }

  setColor(hex) {
    this.fur.color.set(hex);
    this.spikeMat.color.copy(this.fur.color).lerp(WHITE, 0.55);
  }

  setName(name) {
    if (name === this._name) return;
    this._name = name;
    this._drawTag();
  }

  // Name tag turns green while this player is talking.
  setSpeaking(on) {
    if (on === !!this._speaking || !this.nameTag) return;
    this._speaking = on;
    this._drawTag();
  }

  _drawTag() {
    const name = this._name;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = this._speaking ? 'rgba(30,160,70,0.9)' : 'rgba(0,0,0,0.55)';
    g.beginPath(); g.roundRect(0, 6, 256, 52, 26); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 32px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(name).slice(0, 16), 128, 33, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (!this.nameTag) {
      this.nameTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
      this.nameTag.scale.set(0.5, 0.125, 1);
      this.root.add(this.nameTag);
    } else {
      this.nameTag.material.map.dispose();
      this.nameTag.material.map = tex;
    }
  }

  dispose() {
    this.scene.remove(this.root, this.debug);
    this.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) {
        if (o.material.map && !o.material.map.userData.shared) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }

  update(player, { showHead }) {
    // Body faces where the head faces (yaw only).
    this._yaw.setFromAxisAngle(this._up, player.headYaw);

    this.head.position.copy(player.headPos);
    this.head.quaternion.copy(player.headQuat);
    this.head.visible = showHead;
    if (this.nameTag) this.nameTag.position.set(player.headPos.x, player.headPos.y + 0.28, player.headPos.z);

    this.torso.position.copy(player.torsoPos);
    this.torso.quaternion.copy(this._yaw);

    const sides = [-1, 1];
    for (let i = 0; i < 2; i++) {
      const hand = player.hands[i];
      const visible = hand.tracked;
      this.arms[i].visible = this.handMeshes[i].visible = visible;
      if (!visible) continue;

      this.handMeshes[i].position.copy(hand.pos);
      this.handMeshes[i].quaternion.copy(this._yaw);
      this.handMats[i].emissive.setHex(hand.touching ? 0x553311 : 0x000000);

      this._shoulder.set(sides[i] * CONFIG.shoulderWidth, CONFIG.torsoRadius - CONFIG.shoulderDrop, 0)
        .applyQuaternion(this._yaw).add(player.torsoPos);
      const arm = this.arms[i];
      arm.position.copy(this._shoulder);
      const len = Math.max(0.01, this._shoulder.distanceTo(hand.pos));
      arm.scale.set(1, 1, len);
      arm.lookAt(hand.pos);
    }

    this.debugTorso.position.copy(player.torsoPos);
    this.debugHead.position.copy(player.headPos);
    for (let i = 0; i < 2; i++) this.debugHands[i].position.copy(player.hands[i].pos);
  }
}
