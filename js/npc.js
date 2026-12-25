import * as THREE from 'three';
import { CONFIG } from './config.js?v=261225.0004.2148';
import { Player } from './player.js?v=261225.0004.2148';
import { Avatar } from './avatar.js?v=261225.0004.2148';
import { packPlayer } from './remote.js?v=261225.0004.2148';
import { apeSound, keyClick, touchSound } from './sfx.js?v=261225.0004.2148';

// NPC gorillas, and the machine that makes them.
//
// An NPC is a real Player (same body, same hand physics) with a made-up pair of arms: its brain
// only swings the hands, and pushing off the ground is what moves it, exactly as it is for you.
// The host's device runs them and tells everyone else where they are (Net.sendNpcs); if the host
// leaves, the next host carries on from where they were.

const N = CONFIG.npc, R = Math.random, UP = new THREE.Vector3(0, 1, 0);
const NAMES = ['Bongo', 'Kibo', 'Mango', 'Tuku', 'Zuri', 'Moss', 'Biscuit', 'Pepper', 'Gus', 'Nana', 'Rocky', 'Tofu', 'Waffle', 'Banjo'];
const COLORS = ['#6b4a2a', '#3a3f4a', '#8a5a34', '#4b3a5e', '#2f5b46', '#a0562c', '#7a7a80', '#40506b', '#7b3038'];
const pick = (a) => a[Math.floor(R() * a.length)];
// Hand height, seen from the head, that just touches the ground when the body rests on it
const GROUND = -(CONFIG.torsoOffset + CONFIG.torsoRadius) + CONFIG.handRadius;

class Brain {
  constructor(player, world, herd) {
    this.p = player; this.world = world; this.herd = herd;
    this.head = new THREE.Vector3(0, 1.5, 0); this.headQuat = new THREE.Quaternion();
    this.hands = [new THREE.Vector3(), new THREE.Vector3()]; this.curls = [[0, 0, 0], [0, 0, 0]];
    this.input = { head: this.head, headQuat: this.headQuat, hands: this.hands, handCurls: this.curls };
    this.yaw = R() * 6.28; this.look = 0; this.lookGoal = 0; this.pitch = -0.1; this.roll = 0;
    this.phase = R(); this.leapT = -1; this.leapWait = 2 + R() * 4;
    this.mode = 'idle'; this.modeT = 1 + R(); this.goal = new THREE.Vector3(); this.target = null;
    this.pace = 0.9 + R() * 0.3; this.swing = 0.85 + R() * 0.3; this.bias = R() < 0.5 ? 1 : -1; // everyone runs a little differently
    this.stuckT = 0; this.last = new THREE.Vector3(); this.started = false;
    this._g = new THREE.Vector3(); this._d = new THREE.Vector3(); this._t = new THREE.Vector3(); this._e = new THREE.Euler();
  }

  _think() {
    const p = this.p.torsoPos, near = this.herd.someoneNear(this.p, 12), r = R();
    this.target = null;
    if (this.mode !== 'idle' && r < 0.3) { this.mode = 'idle'; this.modeT = 1.5 + R() * 3; this.act = R() < 0.25 ? 'chest' : R() < 0.3 ? 'wave' : 'sit'; return; }
    if (near && r < 0.65) { this.mode = 'follow'; this.target = near; this.modeT = 4 + R() * 5; return; }
    this.mode = 'wander'; this.modeT = 5 + R() * 5;
    // Somewhere else, but never far from the middle of the map
    const a = R() * 6.28, d = 4 + R() * 9;
    this.goal.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
    if (this.goal.length() > N.range) this.goal.setLength(N.range * R());
  }

  scare(from) {
    const p = this.p.torsoPos, d = this._d.subVectors(p, from).setY(0);
    if (d.lengthSq() < 0.01) d.set(R() - 0.5, 0, R() - 0.5);
    this.goal.copy(p).addScaledVector(d.normalize(), 14).setY(0);
    this.mode = 'flee'; this.modeT = 6; this.target = null; this.leapWait = 0.3;
  }

  // Is there something to run into this way? (The floor doesn't count.)
  _blocked(yaw, dist) {
    const q = this._t.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(dist).add(this.p.torsoPos);
    q.y = Math.max(q.y, 0.3);
    for (const b of this.world.boxes) if (b.max.y > 0.15 && b.distanceToPoint(q) < 0.34) return true;
    return false;
  }

  update(dt, wounds) {
    const pos = this.p.torsoPos;
    if ((this.modeT -= dt) <= 0) this._think();
    let want = this.yaw, run = 0;
    if (this.mode !== 'idle') {
      if (this.target) this.goal.copy(this.target.torsoPos);
      const dx = this.goal.x - pos.x, dz = this.goal.z - pos.z, d = Math.hypot(dx, dz);
      want = Math.atan2(-dx, -dz);
      if (d < (this.target ? 1.6 : 0.8)) { if (this.target) this.lookGoal = 0; else this.modeT = 0; } else run = this.mode === 'flee' ? 1.25 : Math.min(1, 0.45 + d * 0.12);
      // Go around things
      if (run) for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { const y = want + o * this.bias; if (!this._blocked(y, 0.9) && !this._blocked(y, 0.45)) { want = y; break; } }
      // Not getting anywhere: try something else
      if ((this.stuckT += dt) > 1.6) { if (run && this.last.distanceTo(pos) < 0.35) { this.bias = -this.bias; this.leapWait = 0; if (!this.target || R() < 0.5) this.modeT = 0; } this.last.copy(pos); this.stuckT = 0; }
    } else if (this.act !== 'chest') {
      const near = this.herd.someoneNear(this.p, 7);
      if (near) want = Math.atan2(pos.x - near.headPos.x, pos.z - near.headPos.z); // look at whoever is there
    }
    let turn = ((want - this.yaw + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI;
    this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * (0.6 + Math.abs(turn) * 4.5));
    if (Math.abs(turn) > 1.2) run *= 0.35;
    if (wounds > 1) run *= 0.62; // hurt: slower, with a limp

    // Arms. Each stroke: plant the hand in front, pull it back along the ground, swing it forward.
    const speed = run * this.pace, bound = this.mode === 'flee' || (this.target && run > 0.9) ? 0.14 : 0.5; // galloping: both hands nearly together
    if (run) this.phase = (this.phase + dt * 2.15 * (0.65 + 0.35 * speed)) % 1;
    this.leapWait -= dt * (run > 0.5 ? 1 : 0);
    if (this.leapT < 0 && this.leapWait <= 0 && run > 0.5 && Math.abs(turn) < 0.5 && this.p.hands.some((h) => h.touching)) { this.leapT = 0; this.leapWait = 2.5 + R() * 5; }
    if (this.leapT >= 0 && (this.leapT += dt) > 0.62) this.leapT = -1;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      let x = side * 0.24, y = GROUND - 0.012, z = -0.2, curl = 0.15;
      if (this.leapT >= 0) { // both hands down and back, hard, then arms out in the air
        const t = this.leapT;
        if (t < 0.13) { y = GROUND + 0.1; z = -0.42; } else if (t < 0.27) { const k = (t - 0.13) / 0.14; y = GROUND + 0.1 - k * 0.72; z = -0.42 + k * 0.66; } else { x = side * 0.42; y = GROUND + 0.34; z = -0.3; }
      } else if (run) {
        const q = (this.phase + i * bound) % 1, reach = 0.68 * this.swing * (0.55 + 0.45 * speed) * (wounds > 1 && i === 0 ? 0.55 : 1);
        if (q < 0.48) { y = GROUND - 0.03; z = -0.12 - reach * (0.56 - q / 0.48); } else { const t = (q - 0.48) / 0.52; z = -0.12 + reach * (0.44 - t); y = GROUND - 0.03 + 0.26 * Math.sin(Math.PI * t); x += side * 0.07 * Math.sin(Math.PI * t); curl = 0.45 * Math.sin(Math.PI * t); }
      } else if (this.mode === 'idle' && this.act === 'chest') { const b = Math.sin(this.modeT * 26 + i * Math.PI); x = side * 0.1; y = -0.3; z = -0.12 - 0.13 * Math.max(0, b); curl = 0.9; } else if (this.mode === 'idle' && this.act === 'wave' && i) { x = 0.34 + 0.1 * Math.sin(this.modeT * 11); y = 0.16; z = -0.2; curl = 0; }
      this._g.set(x, y, z).applyAxisAngle(UP, this.yaw).add(this.head);
      if (this.started) this.hands[i].lerp(this._g, 1 - Math.exp(-30 * dt)); else this.hands[i].copy(this._g);
      for (let f = 0; f < 3; f++) this.curls[i][f] = curl;
    }
    this.started = true;

    // The head glances about, dips with every stroke and leans into turns.
    if (R() < dt * 0.7) this.lookGoal = run ? (R() - 0.5) * 0.7 : (R() - 0.5) * 1.7;
    this.look += (this.lookGoal - this.look) * Math.min(1, dt * 5);
    const dip = run ? 0.05 * Math.sin(this.phase * 12.566) : 0.02 * Math.sin(this.modeT * 2);
    this.roll += (Math.max(-0.16, Math.min(0.16, turn * 0.2)) + (run ? 0.05 * Math.sin(this.phase * 6.2832) : 0) - this.roll) * Math.min(1, dt * 8);
    this.headQuat.setFromEuler(this._e.set((run ? -0.12 : -0.02) + dip - (this.leapT > 0.27 ? -0.2 : 0), this.yaw + this.look, this.roll, 'YXZ'));
    return this.input;
  }
}

class Npc {
  constructor(herd, id, name, color, at) {
    this.id = id; this.name = name; this.color = color; this.npc = true; this.peerId = null;
    this.rig = new THREE.Group(); this.rig.position.copy(at);
    herd.scene.add(this.rig);
    this.state = this.player = new Player(herd.world, this.rig);
    this.player.fallen = () => { this.rig.position.set((R() - 0.5) * 6, 1, (R() - 0.5) * 6); };
    this.player.onHandContact = (i, speed, at) => { this.player.hands[i].surface = herd.world.surfaceAt(at); };
    this.brain = new Brain(this.player, herd.world, herd);
    this.avatar = new Avatar(herd.scene, { furColor: color, name });
    this.goneT = N.gone; this.q = 0; this.wounds = 0;
    this.hitBy = new WeakSet(); this.rest = 0; this.proud = 0; // see Herd.attacked
  }
}

export class Herd {
  constructor(scene, world, remotes, net) {
    this.scene = scene; this.world = world; this.remotes = remotes; this.net = net;
    this.list = []; // the ones this device moves
    this._sendT = 0; this._nextId = Math.floor(R() * 1e6);
    this._was = false;
    this.chance = N.domain.chance;
    this.onDomain = null; // (npc) => opens a domain expansion around it (see domain.js); true if it did
    net.onNpc = (add) => (add ? this._spawn() : this._clear());
    net.onNpcs = (list) => { if (!this.mine) this.remotes.receiveNpcs(list); };
  }

  // Do we move them? The host does; so does anyone who isn't connected (yet).
  get mine() { return this.net.isHost || !this.net.connected; }
  get count() { return this.list.filter((n) => !n.player.torn).length + this.remotes.npcs.size; }

  // One we move was attacked: now and then it answers with a domain expansion. Every attack
  // counts once (by: which one), however often it cuts.
  attacked(n, by) {
    if (n.player.torn || n.player.frozen) return; // (it can't any more)
    if (by) { if (n.hitBy.has(by)) return; n.hitBy.add(by); }
    if (n.rest > 0 || R() >= this.chance) return;
    if (this.onDomain?.(n)) { n.rest = N.domain.rest; n.proud = N.domain.proud; }
  }

  // The buttons
  add() { if (this.mine) this._spawn(); else this.net.sendNpc(1); }
  clear() { if (this.mine) this._clear(); else this.net.sendNpc(0); }

  _spawn() {
    if (this.list.filter((n) => !n.player.torn).length >= N.max) return;
    const used = this.list.map((n) => n.name), free = NAMES.filter((n) => !used.includes(n)), [x, z] = N.machine;
    this._make(`npc${this._nextId++}`, pick(free), pick(COLORS), new THREE.Vector3(x + (R() - 0.5) * 2.4, 0.5, z + 1.6 + R() * 1.6));
  }

  _make(id, name, color, at) { const n = new Npc(this, id, name, color, at); this.list.push(n); this.remotes.locals.push(n); return n; }

  _drop(n) {
    n.avatar.dispose(); this.scene.remove(n.rig);
    this.list.splice(this.list.indexOf(n), 1);
    this.remotes.locals.splice(this.remotes.locals.indexOf(n), 1);
  }

  leave() { this._clear(); this._was = false; } // off to another room
  _clear() { for (const n of [...this.list]) this._drop(n); }

  // Someone (player or NPC) close to this one
  someoneNear(p, max) {
    let best = null;
    const see = (q) => { if (q === p || q.torn || q.vanished || q.goreFlags & 8192 || (q.orbFlags & 8192)) return; const d = q.torsoPos.distanceTo(p.torsoPos); if (d < max) { max = d; best = q; } };
    for (const w of this.remotes.locals) see(w.state);
    for (const w of this.remotes.others()) see(w.state);
    return best;
  }

  // Everyone hears their hands, and a hoot or a scream.
  _sounds(who, wounds) {
    const s = who.heard ??= { on: [true, true], wounds: -1 };
    if (s.wounds < 0) apeSound('hoot', who.state.headPos); else if (wounds > s.wounds) apeSound('scream', who.state.headPos);
    s.wounds = wounds;
    who.state.hands.forEach((h, i) => {
      if (h.touching && !s.on[i] && this.remotes.locals[0].state.headPos.distanceTo(h.pos) < 9) touchSound(h.surface ?? 'wood', 0.35, h.pos);
      s.on[i] = h.touching;
    });
  }

  update(dt) {
    const mine = this.mine;
    if (mine && !this._was) { // the host left: take over where they are
      for (const [id, r] of [...this.remotes.npcs]) {
        const s = r.state, torn = s.orbFlags & 8192, wounds = (s.orbFlags >> 11) & 3;
        if (!torn && this.list.length < N.max) { const n = this._make(id, r.avatar._name, r.color, new THREE.Vector3(s.headPos.x, s.headPos.y - 1.5, s.headPos.z)); n.brain.yaw = s.headYaw; if (wounds) n.state.gore = { hits: (s.orbFlags >> 8) & 3, heavy: false, wounds, torn: false, healT: CONFIG.gore.heal, arms: [(s.orbFlags >> 20) & 3, (s.orbFlags >> 22) & 3], cut: s.body?.cut ?? [0, 0], holes: s.body?.holes ?? [], waist: false }; }
        this.remotes.removeNpc(id);
      }
    }
    if (!mine && this._was) this._clear(); // someone else moves them now
    this._was = mine;
    for (const n of [...this.list]) {
      const p = n.player, wounds = p.gore?.wounds ?? 0;
      if (p.torn) { if ((n.goneT -= dt) <= 0) this._drop(n); continue; }
      if (wounds > n.wounds) n.brain.scare(n.hitFrom ?? p.torsoPos);
      n.wounds = wounds; n.rest -= dt;
      if ((n.proud -= dt) > 0) { n.brain.mode = 'idle'; n.brain.act = 'chest'; n.brain.modeT = 0.3; } // it stands there drumming on its chest
      if (!p.frozen) p.update(dt, n.brain.update(dt, wounds));
      n.avatar.update(p, true, dt);
      this._sounds(n, wounds);
    }
    for (const r of this.remotes.npcs.values()) if (!(r.state.orbFlags & 8192)) this._sounds(r, (r.state.orbFlags >> 11) & 3);
    if (this.net.isHost && (this._sendT -= dt) <= 0) {
      this._sendT = 1 / 14;
      if (this.list.length || this._sent) this.net.sendNpcs(this.list.map((n) => ({ i: n.id, n: n.name, c: n.color, q: ++n.q, d: packPlayer(n.player) })));
      this._sent = this.list.length > 0 || (this._empty = (this._empty ?? 0) + 1) % 20 !== 0; // say "none left" a few times
    }
  }
}

// The machine: slap the green button for a gorilla, the red one to send them all away.
export class Spawner {
  constructor(scene, world, herd, onPress) {
    this.herd = herd; this.onPress = onPress;
    const [x, z] = N.machine, mat = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }), H = 0.24;
    world.addBox([x, H / 2, z], [0.72, H, 0.4], mat(0x2b2f38), { surface: 'metal' });
    world.addBox([x, 0.55, z - 0.24], [0.8, 1.1, 0.06], mat(0x1d1d22), { surface: 'metal' });
    this.top = H;
    this.buttons = [[x - 0.17, 0x25c552, 0.105, () => herd.add()], [x + 0.2, 0xd8322a, 0.07, () => herd.clear()]].map(([bx, color, r, act]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, 0.05, 28), mat(color, { emissive: color, emissiveIntensity: 0.35, roughness: 0.35 }));
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.02, 28), mat(0x9aa0aa, { metalness: 0.4 }));
      ring.position.set(bx, H + 0.01, z); m.position.set(bx, H + 0.035, z); m.castShadow = true;
      scene.add(ring, m);
      return { mesh: m, x: bx, z, r, act, wait: 0, inside: [true, true] };
    });
    this.canvas = document.createElement('canvas'); this.canvas.width = 512; this.canvas.height = 420;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.623), new THREE.MeshBasicMaterial({ map: this.tex }));
    sign.position.set(x, 0.75, z - 0.208);
    scene.add(sign);
  }

  update(dt, player) {
    for (const b of this.buttons) {
      b.wait = Math.max(0, b.wait - dt);
      player.hands.forEach((h, i) => {
        const at = h.pos, on = h.tracked && !player.helpless && Math.hypot(at.x - b.x, at.z - b.z) < b.r + 0.025 && at.y < this.top + CONFIG.handRadius + 0.045 && at.y > 0;
        if (on && !b.inside[i] && b.wait === 0) { b.wait = 0.5; b.act(); keyClick(); this.onPress(i); }
        b.inside[i] = on;
      });
      b.mesh.position.y += (this.top + (b.wait > 0.32 ? 0.012 : 0.035) - b.mesh.position.y) * Math.min(1, dt * 25);
    }
    const n = this.herd.count;
    if (n === this._shown) return;
    this._shown = n;
    const g = this.canvas.getContext('2d'), text = (s, x, y, px, c) => { g.font = `bold ${px}px system-ui, sans-serif`; g.fillStyle = c; g.fillText(s, x, y); };
    g.fillStyle = '#10141c'; g.fillRect(0, 0, 512, 420); g.textAlign = 'center'; g.textBaseline = 'middle';
    text('GORILLA SPAWNER', 256, 58, 48, '#ffd166');
    text(`${n} / ${N.max}`, 256, 180, 120, n >= N.max ? '#ff8a7a' : '#fff');
    text(n >= N.max ? 'full' : 'in the room', 256, 262, 32, '#9fb3c8');
    text('GREEN: add one', 138, 370, 30, '#5dff8a'); text('RED: clear', 400, 370, 30, '#ff8a7a');
    this.tex.needsUpdate = true;
  }
}
