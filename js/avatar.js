import * as THREE from 'three';
import { CONFIG } from './config.js';

// A simple gorilla body driven by the physics state: head, torso, two arms, two hands.
// Hands are drawn where the hand colliders are (not where the controllers are),
// so you can see them stick to surfaces.
export class Avatar {
  constructor(scene, { furColor = 0x3b2f2a, skinColor = 0x8c7466, name = null } = {}) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    const fur = this.fur = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.95 });
    const skin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
    this.handMats = [0, 1].map(() => new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.8, emissive: 0x000000 }));

    // Torso: the collider sphere, slightly squashed front-to-back for looks.
    this.torso = new THREE.Group();
    const torsoMesh = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.torsoRadius, 32, 24), fur);
    torsoMesh.scale.set(1.05, 1.0, 0.85);
    torsoMesh.castShadow = true;
    this.torso.add(torsoMesh);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.torsoRadius * 0.7, 24, 16), skin);
    chest.scale.set(1.0, 1.05, 0.5);
    chest.position.set(0, 0.02, -CONFIG.torsoRadius * 0.55);
    this.torso.add(chest);
    this.root.add(this.torso);

    // Head (hidden in first person so it doesn't block the view).
    this.head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.headRadius, 32, 24), fur);
    skull.castShadow = true;
    this.head.add(skull);
    const face = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.headRadius * 0.8, 24, 16), skin);
    face.scale.set(1.0, 0.85, 0.6);
    face.position.set(0, -0.01, -CONFIG.headRadius * 0.55);
    this.head.add(face);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(CONFIG.headRadius * 1.5, 0.024, 0.04), fur);
    brow.position.set(0, 0.032, -CONFIG.headRadius * 0.9);
    this.head.add(brow);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), dark);
      eye.position.set(s * 0.035, 0.012, -CONFIG.headRadius * 0.95);
      this.head.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.027, 12, 8), skin);
    nose.scale.set(1.3, 0.8, 0.8);
    nose.position.set(0, -0.027, -CONFIG.headRadius * 1.0);
    this.head.add(nose);
    this.root.add(this.head);

    // Arms: a cylinder stretched from shoulder to hand.
    const armGeo = new THREE.CylinderGeometry(0.032, 0.04, 1, 10, 1);
    armGeo.translate(0, 0.5, 0);
    armGeo.rotateX(Math.PI / 2); // length along +Z so lookAt points it
    this.arms = [0, 1].map(() => {
      const m = new THREE.Mesh(armGeo, fur);
      m.castShadow = true;
      this.root.add(m);
      return m;
    });

    // Hands: same size as the hand colliders.
    this.handMeshes = [0, 1].map((i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.handRadius, 20, 14), this.handMats[i]);
      m.scale.set(1.0, 0.8, 1.15);
      m.castShadow = true;
      this.root.add(m);
      return m;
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

  setColor(hex) { this.fur.color.set(hex); }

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
      if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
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
