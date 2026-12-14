import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { makePearlMesh } from './pearl.js';

// Packing the local player into a small array for the network, and showing other players.
//
// d = [headX, headY, headZ, quatX, quatY, quatZ, quatW, torsoX, torsoY, torsoZ,
//      leftX, leftY, leftZ, rightX, rightY, rightZ, flags,
//      leftQuat(4), rightQuat(4), pearlState, pearlX, pearlY, pearlZ]
// flags: bit0 left tracked, bit1 right tracked, bit2 left touching, bit3 right touching
// pearlState: 0 none, 1 held, 2 flying. (Older 17-number packets are still accepted.)
const LEN = 29, OLD_LEN = 17;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function packPlayer(p, pearl = [0, 0, 0, 0]) {
  const h = p.hands;
  const flags = (h[0].tracked ? 1 : 0) | (h[1].tracked ? 2 : 0) | (h[0].touching ? 4 : 0) | (h[1].touching ? 8 : 0);
  return [
    p.headPos.x, p.headPos.y, p.headPos.z,
    p.headQuat.x, p.headQuat.y, p.headQuat.z, p.headQuat.w,
    p.torsoPos.x, p.torsoPos.y, p.torsoPos.z,
    h[0].pos.x, h[0].pos.y, h[0].pos.z,
    h[1].pos.x, h[1].pos.y, h[1].pos.z,
  ].map(r3).concat(flags,
    [...h[0].quat.toArray(), ...h[1].quat.toArray()].map(r3),
    pearl[0], r3(pearl[1]), r3(pearl[2]), r3(pearl[3]));
}

const validColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#3b2f2a');
const validName = (n) => (typeof n === 'string' && n.trim() ? n.trim().slice(0, 16) : 'Gorilla');

class RemotePlayer {
  constructor(scene, msg) {
    this.avatar = new Avatar(scene, { furColor: validColor(msg.c), name: validName(msg.n) });
    // The shape Avatar.update expects.
    this.state = {
      headPos: new THREE.Vector3(), headQuat: new THREE.Quaternion(), headYaw: 0, torsoPos: new THREE.Vector3(),
      hands: [0, 1].map(() => ({ pos: new THREE.Vector3(), quat: null, tracked: false, touching: false })),
    };
    this.target = {
      headPos: new THREE.Vector3(), headQuat: new THREE.Quaternion(), torsoPos: new THREE.Vector3(),
      hands: [new THREE.Vector3(), new THREE.Vector3()],
      handQuats: [new THREE.Quaternion(), new THREE.Quaternion()],
      pearl: new THREE.Vector3(), pearlState: 0,
    };
    // Their warp pearl, while they hold or throw one.
    this.pearl = makePearlMesh();
    this.pearl.visible = false;
    scene.add(this.pearl);
    this.scene = scene;
    this.lastSeen = performance.now();
    this.fresh = true;
    this._euler = new THREE.Euler();
  }

  receive(msg) {
    const d = msg.d;
    if (!Array.isArray(d) || (d.length !== LEN && d.length !== OLD_LEN) || !d.every(Number.isFinite)) return;
    this.lastSeen = performance.now();
    const t = this.target;
    t.headPos.fromArray(d, 0);
    t.headQuat.fromArray(d, 3).normalize();
    t.torsoPos.fromArray(d, 7);
    t.hands[0].fromArray(d, 10);
    t.hands[1].fromArray(d, 13);
    const f = d[16];
    for (let i = 0; i < 2; i++) {
      this.state.hands[i].tracked = !!(f & (1 << i));
      this.state.hands[i].touching = !!(f & (4 << i));
    }
    if (d.length === LEN) {
      for (let i = 0; i < 2; i++) {
        t.handQuats[i].fromArray(d, 17 + i * 4).normalize();
        if (!this.state.hands[i].quat) this.state.hands[i].quat = t.handQuats[i].clone();
      }
      const ps = d[25] === 1 || d[25] === 2 ? d[25] : 0;
      t.pearl.fromArray(d, 26);
      if (ps && !t.pearlState) this.pearl.position.copy(t.pearl); // just appeared: no easing in
      t.pearlState = ps;
    }
    this.avatar.setColor(validColor(msg.c));
    this.avatar.setName(validName(msg.n));
    if (this.fresh) { this.fresh = false; this._snap(); }
  }

  _snap() {
    const s = this.state, t = this.target;
    s.headPos.copy(t.headPos); s.headQuat.copy(t.headQuat); s.torsoPos.copy(t.torsoPos);
    for (let i = 0; i < 2; i++) {
      s.hands[i].pos.copy(t.hands[i]);
      s.hands[i].quat?.copy(t.handQuats[i]);
    }
  }

  update(dt) {
    if (this.fresh) return;
    // Updates arrive 20 times a second; ease toward the latest one so movement looks smooth.
    const k = 1 - Math.exp(-18 * dt);
    const s = this.state, t = this.target;
    if (s.headPos.distanceToSquared(t.headPos) > 25) this._snap(); // respawned / teleported
    s.headPos.lerp(t.headPos, k);
    s.headQuat.slerp(t.headQuat, k);
    s.torsoPos.lerp(t.torsoPos, k);
    for (let i = 0; i < 2; i++) {
      s.hands[i].pos.lerp(t.hands[i], k);
      s.hands[i].quat?.slerp(t.handQuats[i], k);
    }
    this.pearl.visible = t.pearlState !== 0;
    if (this.pearl.visible) {
      // A flying pearl moves fast: follow it more tightly than the body.
      this.pearl.position.lerp(t.pearl, t.pearlState === 2 ? 1 - Math.exp(-40 * dt) : k);
      this.pearl.rotation.y += dt * 3;
    }
    s.headYaw = this._euler.setFromQuaternion(s.headQuat, 'YXZ').y;
    this.avatar.update(s, { showHead: true });
  }
}

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.players = new Map();
  }

  // Players are keyed by their stable uid (peer ids change when someone reconnects).
  receive(peerId, msg) {
    const key = typeof msg.u === 'string' && /^[a-z0-9]{1,16}$/.test(msg.u) ? msg.u : peerId;
    let p = this.players.get(key);
    if (!p) { p = new RemotePlayer(this.scene, msg); this.players.set(key, p); }
    p.peerId = peerId;
    p.receive(msg);
  }

  // Called with a peer id when that connection leaves.
  remove(peerId) {
    for (const [key, p] of this.players) if (p.peerId === peerId || key === peerId) this._delete(key);
  }

  _delete(key) {
    const p = this.players.get(key);
    if (!p) return;
    p.avatar.dispose();
    p.scene.remove(p.pearl);
    this.players.delete(key);
  }

  clear() { for (const key of [...this.players.keys()]) this._delete(key); }

  update(dt) {
    const now = performance.now();
    for (const [id, p] of this.players) {
      if (now - p.lastSeen > 5000) { this._delete(id); continue; } // timed out
      p.update(dt);
    }
  }

  get count() { return this.players.size; }
}
