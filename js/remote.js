import * as THREE from 'three';
import { Avatar } from './avatar.js?v=261214.0254';
import { Portal, makeGunMesh } from './portal.js?v=261214.0254';

// Packing the local player into a small array for the network, and showing other players.
//
// d = [headX, headY, headZ, quatX, quatY, quatZ, quatW, torsoX, torsoY, torsoZ,
//      leftX, leftY, leftZ, rightX, rightY, rightZ, flags,                       // 0-16
//      leftQuat(4), rightQuat(4),                                                // 17-24
//      leftCurl(3), rightCurl(3),                                                // 25-30
//      gunHand,                                                                  // 31
//      portal0(10), portal1(10)]                                                 // 32-51
// flags: bit0 left tracked, bit1 right tracked, bit2 left touching, bit3 right touching
// gunHand: -1 no gun, 0 left, 1 right. Portal: [placed, centre(3), normal(3), up(3)].
// (Older 17-number packets are still accepted.)
const LEN = 52, OLD_LEN = 17;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

export function packPlayer(p, gunHand = -1, portals = new Array(20).fill(0)) {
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
    [...h[0].curl, ...h[1].curl].map(r2),
    gunHand,
    portals.map(r3));
}

const validColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#3b2f2a');
const validName = (n) => (typeof n === 'string' && n.trim() ? n.trim().slice(0, 16) : 'Gorilla');

class RemotePlayer {
  constructor(scene, msg) {
    this.avatar = new Avatar(scene, { furColor: validColor(msg.c), name: validName(msg.n) });
    // The shape Avatar.update expects.
    this.state = {
      headPos: new THREE.Vector3(), headQuat: new THREE.Quaternion(), headYaw: 0, torsoPos: new THREE.Vector3(),
      hands: [0, 1].map(() => ({ pos: new THREE.Vector3(), quat: null, curl: [0, 0, 0], tracked: false, touching: false })),
    };
    this.target = {
      headPos: new THREE.Vector3(), headQuat: new THREE.Quaternion(), torsoPos: new THREE.Vector3(),
      hands: [new THREE.Vector3(), new THREE.Vector3()],
      handQuats: [new THREE.Quaternion(), new THREE.Quaternion()],
    };
    // Their portal gun (while they hold it) and their portals, which work for everyone.
    this.gunHand = -1;
    this.gun = makeGunMesh();
    this.gun.visible = false;
    scene.add(this.gun);
    this.portals = [new Portal(scene, 0), new Portal(scene, 1)];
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
      for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) this.state.hands[i].curl[k] = Math.min(1, Math.max(0, d[25 + i * 3 + k]));
      this.gunHand = d[31] === 0 || d[31] === 1 ? d[31] : -1;
      this.portals[0].fromArray(d, 32);
      this.portals[1].fromArray(d, 42);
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
    const [g, v] = this.portals, linked = g.placed && v.placed;
    g.update(dt, linked ? v : null);
    v.update(dt, linked ? g : null);
    s.headYaw = this._euler.setFromQuaternion(s.headQuat, 'YXZ').y;
    this.avatar.update(s, { showHead: true, dt });
    this.gun.visible = this.gunHand >= 0 && s.hands[this.gunHand].tracked;
    if (this.gun.visible) {
      const h = s.hands[this.gunHand];
      this.gun.position.copy(h.pos);
      if (h.quat) this.gun.quaternion.copy(h.quat);
    }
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
    p.scene.remove(p.gun);
    for (const q of p.portals) q.dispose(p.scene);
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

  // Everyone else's portal pairs (you can use their portals too).
  portalPairs() { return [...this.players.values()].map((p) => p.portals); }
}
