import * as THREE from 'three';
import { CONFIG } from './config.js?v=261222.0501.a8fc';
import { hum, boom } from './sfx.js?v=261222.0501.a8fc';

// Hollow Purple: a limited-time power (it switches itself off at CONFIG.purple.until).
//
// Hold a trigger to charge an orb on that hand (left blue, right red). Bring both together and they
// merge into a purple orb; push it forward to fire. It flies through everything and sends whoever
// it touches flying. It never changes how the player who uses it moves.
//
// Everyone sees the orbs on your hands (three bits in the pose flags, see ORB_*) and the shot
// (one message, see Net.sendShot). Each player checks only whether they were hit themselves.

export const ORB_LEFT = 16, ORB_RIGHT = 32, ORB_MERGED = 64;
const COLORS = [0x2f7bff, 0xff2a3c, 0x8a12f0]; // blue, red, purple
const SIZES = [0.16, 0.16, 0.42];

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff'); r.addColorStop(0.22, '#fff'); r.addColorStop(0.42, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Jagged lightning reaching out from the middle.
function boltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowColor = '#fff'; g.shadowBlur = 8;
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2;
    g.beginPath();
    for (let i = 0; i <= 7; i++) {
      const d = 25 + i * 13, w = a + (Math.random() - 0.5) * 0.5;
      g.lineTo(128 + Math.cos(w) * d, 128 + Math.sin(w) * d);
    }
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

let glowTex, boltTex;
// A glowing ball: two sprites (three for the purple one).
class Orb {
  constructor(scene, kind) {
    glowTex ??= glowTexture(); boltTex ??= boltTexture();
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    const sprite = (map, color, scale, blending) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending, depthWrite: false, transparent: true }));
      s.scale.setScalar(scale);
      this.group.add(s);
      return s;
    };
    sprite(glowTex, COLORS[kind], 1.6, THREE.NormalBlending); // solid color, so it shows against the bright sky
    sprite(glowTex, kind === 2 ? 0xe9c8ff : 0xffffff, 0.6, THREE.AdditiveBlending);
    if (kind === 2) this.bolts = sprite(boltTex, 0xe3b0ff, 2.1, THREE.AdditiveBlending);
    scene.add(this.group);
  }

  show(pos, size) {
    this.group.visible = size > 0.001;
    if (!this.group.visible) return;
    this.group.position.copy(pos);
    this.group.scale.setScalar(size * (0.94 + Math.random() * 0.12));
    if (this.bolts && Math.random() < 0.4) this.bolts.material.rotation = Math.random() * Math.PI * 2;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const s of this.group.children) s.material.dispose();
  }
}

export class HollowPurple {
  // api: { send(origin, dir), pulse(hand, strength, ms) }
  constructor(scene, player, remotes, api) {
    this.scene = scene; this.player = player; this.remotes = remotes; this.api = api;
    this.until = Date.parse(CONFIG.purple.until);
    this.charge = [0, 0];
    this.merged = 0;       // 0 = not merged, up to 1 = ready to fire
    this.cooldown = 0;
    this.shots = [];       // { orb, origin, dir, start, last, mine, hit }
    this.orbs = new Map(); // player (or 'me') -> [blue, red, purple]
    this._mid = new THREE.Vector3(); this._rel = new THREE.Vector3(); this._lastRel = new THREE.Vector3();
    this._look = new THREE.Vector3(); this._pos = new THREE.Vector3(); this._v = new THREE.Vector3();
    this._push = 0; this._pulseT = 0;
  }

  get active() { return Date.now() < this.until; }

  // Whole days left, for the computer screen (0 = over).
  get daysLeft() { return Math.max(0, Math.ceil((this.until - Date.now()) / 86400000)); }

  update(dt, { desktop = false } = {}) {
    this._chargeUp(dt, desktop);
    this._drawOrbs();
    this._moveShots();
  }

  _chargeUp(dt, desktop) {
    const p = this.player, C = CONFIG.purple, [L, R] = p.hands;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const ready = this.active && this.cooldown === 0;
    for (let i = 0; i < 2; i++) {
      const held = ready && p.hands[i].tracked && p.hands[i].curl[0] > 0.8;
      this.charge[i] = held ? Math.min(1, this.charge[i] + dt / C.chargeTime) : 0;
    }
    const both = this.charge[0] === 1 && this.charge[1] === 1;
    const apart = L.pos.distanceTo(R.pos);
    const wasReady = this.merged === 1;
    if (this.merged > 0 ? both && apart < 0.6 : both && apart < C.mergeDistance) {
      if (this.merged === 0) this._push = 0;
      this.merged = Math.min(1, this.merged + dt / C.mergeTime);
    } else {
      // On a computer there's no pushing: letting go of the key fires.
      if (desktop && wasReady && this.active) this._fire();
      this.merged = 0;
    }

    // Pushing: both hands moving away from the head, the way you're looking. Not while a hand is
    // on the ground, or running on your hands would fire it.
    this._look.set(0, 0, -1).applyQuaternion(p.headQuat);
    this._mid.addVectors(L.pos, R.pos).multiplyScalar(0.5);
    this._rel.subVectors(this._mid, p.headPos);
    if (this.merged === 1 && wasReady) {
      const speed = this._v.subVectors(this._rel, this._lastRel).dot(this._look) / Math.max(dt, 1e-3);
      this._push += (speed - this._push) * 0.5;
      if (this._push > C.pushSpeed && !L.touching && !R.touching) this._fire();
    }
    this._lastRel.copy(this._rel);

    hum(this.merged);
    if (this.merged > 0 && (this._pulseT -= dt) <= 0) {
      this._pulseT = 0.08;
      for (let i = 0; i < 2; i++) this.api.pulse(i, 0.15 + 0.5 * this.merged, 60);
    }
    p.orbFlags = this.merged > 0 ? ORB_MERGED : (this.charge[0] > 0.2 ? ORB_LEFT : 0) | (this.charge[1] > 0.2 ? ORB_RIGHT : 0);
  }

  _fire() {
    const origin = this._mid.clone(), dir = this._look.clone();
    dir.y = Math.max(dir.y, -0.3); // looking down at the ground still sends it forward
    dir.normalize();
    this.merged = 0; this.charge = [0, 0]; this._push = 0;
    this.cooldown = CONFIG.purple.cooldown;
    this._launch(origin, dir, true);
    this.api.send(origin.toArray(), dir.toArray());
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 250);
  }

  // Someone else fired (the network layer has checked the numbers).
  receive(origin, dir) {
    if (!this.active || this.shots.length >= 12) return;
    this._launch(new THREE.Vector3().fromArray(origin), new THREE.Vector3().fromArray(dir).normalize(), false);
  }

  _launch(origin, dir, mine) {
    this.shots.push({ orb: new Orb(this.scene, 2), origin, dir, start: performance.now(), last: 0, mine, hit: false });
    boom(1 / (1 + origin.distanceTo(this.player.headPos) / 8));
  }

  // Where a shot is after `dist` metres. It skims along the ground instead of sinking into it.
  _shotAt(s, dist) {
    this._pos.copy(s.origin).addScaledVector(s.dir, dist);
    this._pos.y = Math.max(this._pos.y, CONFIG.purple.radius * 0.8);
    return this._pos;
  }

  _moveShots() {
    const C = CONFIG.purple, now = performance.now();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], t = (now - s.start) / 1000, dist = t * C.speed;
      if (t > C.flyTime || !this.active) { s.orb.dispose(); this.shots.splice(i, 1); continue; }
      if (!s.mine && !s.hit) {
        // Closest point to our body on the stretch it covered since last frame.
        const along = this._v.subVectors(this.player.torsoPos, s.origin).dot(s.dir);
        if (this._shotAt(s, Math.min(dist, Math.max(s.last, along))).distanceTo(this.player.torsoPos) < C.radius + CONFIG.torsoRadius) { s.hit = true; this._knock(s.dir); }
      }
      s.last = dist;
      const grow = 0.4 + 0.6 * Math.min(1, t * 4), fade = Math.min(1, (C.flyTime - t) * 4);
      s.orb.show(this._shotAt(s, dist), C.radius * 2 * grow * fade);
    }
  }

  _knock(dir) {
    const C = CONFIG.purple;
    this._v.set(dir.x, 0, dir.z);
    if (this._v.lengthSq() > 1e-4) this._v.normalize();
    this.player.knock(this._v.multiplyScalar(C.knockSpeed).setY(C.knockUp));
    boom(1);
    for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300);
  }

  _drawOrbs() {
    this._drawFor('me', this.player.hands, this.charge[0], this.charge[1], this.merged);
    for (const r of this.remotes.players.values()) {
      const f = this.active ? r.state.orbFlags || 0 : 0, m = f & ORB_MERGED;
      this._drawFor(r, r.state.hands, f & ORB_LEFT ? 1 : 0, f & ORB_RIGHT ? 1 : 0, m ? 1 : 0);
    }
    for (const [who, orbs] of this.orbs) {
      if (who === 'me' || this.remotes.has(who)) continue;
      for (const o of orbs) o.dispose();
      this.orbs.delete(who);
    }
  }

  _drawFor(who, hands, left, right, merged) {
    let orbs = this.orbs.get(who);
    if (!orbs) {
      if (!left && !right && !merged) return;
      this.orbs.set(who, orbs = [0, 1, 2].map((k) => new Orb(this.scene, k)));
    }
    // As the purple orb grows, the blue and red ones shrink into it.
    orbs[0].show(this._over(hands[0].pos), SIZES[0] * left * (1 - merged));
    orbs[1].show(this._over(hands[1].pos), SIZES[1] * right * (1 - merged));
    orbs[2].show(this._pos.addVectors(hands[0].pos, hands[1].pos).multiplyScalar(0.5), SIZES[2] * merged);
  }

  _over(p) { this._pos.copy(p); this._pos.y += 0.1; return this._pos; }
}
