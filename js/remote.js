import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0138.2b2f';
import { Avatar } from './avatar.js?v=261226.0138.2b2f';
import { readKit } from './roster.js?v=261226.0138.2b2f';
import { packBody, readBody } from './bite.js?v=261226.0138.2b2f';
import { MAX_PLAYERS, validPose } from './net.js?v=261226.0138.2b2f';

// Packing the local player into a small array for the network, and showing other players.
//
// d = [headX, headY, headZ, quatX, quatY, quatZ, quatW, torsoX, torsoY, torsoZ,
//      leftX, leftY, leftZ, rightX, rightY, rightZ, flags,                       // 0-16
//      leftQuat(4), rightQuat(4),                                                // 17-24
//      leftCurl(3), rightCurl(3),                                                // 25-30
//      and only when hurt: how much is left of each arm (2), 8 numbers for every round hole (see packBody in bite.js),
//      and at the very end, only while there's something to tell, one more number: the ninja's ball and smoke (see packNinja in ninja.js), or from 512 on a stand (see packStand in stands.js), or from 1024 on one of the fighters in roster.js (packKit); plus 2048 times what the hands hold (js/hold.js)]
// flags: bit0 left tracked, bit1 right tracked, bit2 left touching, bit3 right touching,
// bits 4-7 orbs (see purple.js), bit 14 slashes around the hands (see king.js), bits 15-18 charged fists (see hero.js), bits 8-13 hits, wounds and torn apart (see gore.js),
// bit 19 Kamehameha (saiyan.js), bits 20-24 missing arms and how a body was cut (gore.js), bits 25-27 strength in a clash (clash.js),
// bits 28-30 Slingshot Simian (simian.js), bit 31 healing (regrow.js)
// (Older 17-number packets are still accepted.)
const LEN = 31;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

export function packPlayer(p) {
  const h = p.hands;
  const flags = (h[0].tracked ? 1 : 0) | (h[1].tracked ? 2 : 0) | (h[0].touching ? 4 : 0) | (h[1].touching ? 8 : 0) | (p.orbFlags || 0) | (p.goreFlags || 0) | (p.clashFlags || 0) | (p.mending ? 1 << 31 : 0);
  const last = (p.ninja || p.stand || p.kit || 0) + (p.holds || 0) * 2048; // (nobody has two of those)
  return [
    p.headPos.x, p.headPos.y, p.headPos.z,
    p.headQuat.x, p.headQuat.y, p.headQuat.z, p.headQuat.w,
    p.torsoPos.x, p.torsoPos.y, p.torsoPos.z,
    h[0].view.x, h[0].view.y, h[0].view.z,
    h[1].view.x, h[1].view.y, h[1].view.z,
  ].map(r3).concat(flags,
    [...h[0].quat.toArray(), ...h[1].quat.toArray()].map(r3),
    [...h[0].curl, ...h[1].curl].map(r2), packBody(p.gore), last || []);
}

const validColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#3b2f2a');
const validName = (n) => (typeof n === 'string' && n.trim() ? n.trim().slice(0, 16) : 'Gorilla');

class RemotePlayer {
  constructor(scene, msg) {
    this.color = validColor(msg.c);
    this.avatar = new Avatar(scene, { furColor: this.color, name: validName(msg.n) });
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
    this.lastSeen = performance.now();
    this.fresh = true;
    this.seq = -Infinity;
    this._euler = new THREE.Euler();
  }

  receive(msg) {
    const d = msg.d;
    if (!validPose(d)) return;
    // The channel is unordered: ignore an update that arrives after a newer one.
    if (Number.isFinite(msg.q)) { if (msg.q <= this.seq) return; this.seq = msg.q; }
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
    this.state.orbFlags = f;
    const more = d.length % 2 === 0; // (everything else comes in twos)
    const all = more ? d[d.length - 1] : 0, last = all & 2047;
    this.state.holds = all >> 11;
    this.state.ninja = last < 512 ? last : 0; this.state.stand = last < 512 || last >= 1024 ? 0 : last; this.state.kit = last >= 1024 ? last : 0; this.state.vanished = !!(this.state.ninja & 4);
    this.state.body = readBody(d.slice(LEN, more ? -1 : undefined));
    if (d.length >= LEN) {
      for (let i = 0; i < 2; i++) {
        t.handQuats[i].fromArray(d, 17 + i * 4).normalize();
        if (!this.state.hands[i].quat) this.state.hands[i].quat = t.handQuats[i].clone();
      }
      for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) this.state.hands[i].curl[k] = Math.min(1, Math.max(0, d[25 + i * 3 + k]));
    }
    this.avatar.setColor(validColor(msg.c));
    this.avatar.setName(validName(msg.n));
    if (this.fresh) { this.fresh = false; this.snap(); }
  }

  // Go straight to the latest pose, without easing.
  snap() {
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
    if (s.headPos.distanceToSquared(t.headPos) > 25) this.snap(); // respawned / teleported
    s.headPos.lerp(t.headPos, k);
    s.headQuat.slerp(t.headQuat, k);
    s.torsoPos.lerp(t.torsoPos, k);
    for (let i = 0; i < 2; i++) {
      s.hands[i].pos.lerp(t.hands[i], k);
      s.hands[i].quat?.slerp(t.handQuats[i], k);
    }
    s.headYaw = this._euler.setFromQuaternion(s.headQuat, 'YXZ').y;
    // How big they are shows in how far their head is above their body (js/arsenal.js)
    const size = readKit(s.kit || 0) && !s.torn ? Math.max(1, Math.min(3, (s.headPos.y - s.torsoPos.y) / CONFIG.torsoOffset)) : 1;
    this.avatar.size = size < 1.03 ? 1 : size;
    this.avatar.update(s, true, dt);
  }
}

export class RemotePlayers {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.players = new Map();
    this.npcs = new Map();  // NPC gorillas that the host's device moves (see npc.js)
    // Every gorilla this device moves, and so decides about when it's hit: you, and on the host
    // the NPCs. Each is { state (a Player), avatar, me?, npc? }.
    this.locals = [];
  }

  // Every gorilla some other device moves: players and NPCs.
  *others() { yield* this.players.values(); yield* this.npcs.values(); }

  // Everyone on this device that `owner`'s attack can hurt: not the attacker, nor who is in pieces.
  targets(owner) { return this.locals.filter((w) => !(w.me && owner === 'me') && w !== owner && !w.state.torn); }

  // The player behind a connection, or null.
  byPeer(peerId) { for (const r of this.players.values()) if (r.peerId === peerId) return r; return null; }

  // The host's list of all NPCs (the network layer has checked it).
  receiveNpcs(list) {
    const here = new Set();
    for (const m of list) {
      here.add(m.i);
      let p = this.npcs.get(m.i);
      if (!p) { p = new RemotePlayer(this.scene, m); p.npc = true; this.npcs.set(m.i, p); }
      p.receive(m);
    }
    for (const id of [...this.npcs.keys()]) if (!here.has(id)) this.removeNpc(id);
  }

  removeNpc(id) { this.npcs.get(id)?.avatar.dispose(); this.npcs.delete(id); }

  // Players are keyed by their stable uid (peer ids change when someone reconnects).
  receive(peerId, msg) {
    const key = typeof msg.u === 'string' && /^[a-z0-9]{1,16}$/.test(msg.u) ? msg.u : peerId;
    let p = this.players.get(key);
    if (!p && (this.players.size >= MAX_PLAYERS * 2 || !validPose(msg.d))) return;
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
    this.players.delete(key);
  }

  clear() {
    for (const key of [...this.players.keys()]) this._delete(key);
    for (const id of [...this.npcs.keys()]) this.removeNpc(id);
  }

  update(dt) {
    const now = performance.now();
    for (const [id, p] of this.players) {
      if (now - p.lastSeen > 5000) { this._delete(id); continue; } // timed out
    }
    for (const p of this.others()) {
      p.update(dt);
      for (const h of p.state.hands) if (h.touching && h.tracked) h.surface = this.world.surfaceAt(h.pos);
    }
  }

  has(player) { for (const p of this.others()) if (p === player) return true; return false; }

  // Real players only
  get count() { return this.players.size; }
}
