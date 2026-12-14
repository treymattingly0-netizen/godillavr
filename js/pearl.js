import * as THREE from 'three';
import { CONFIG } from './config.js';

// Warp pearls: grab one from the pedestal, throw it, and you teleport to wherever it lands.
//   VR:      reach into the pearl and squeeze grip (or trigger), swing, let go to throw.
//   Desktop: F near the pedestal picks one up, F again throws it where you look.

const R = 0.045;          // pearl radius
const RESPAWN = 2;        // seconds until the pedestal makes a new pearl
const MAX_FLIGHT = 6;     // seconds before an unlanded pearl fizzles out
const GRAB_REACH = 0.2;   // hand-to-pearl distance that counts as grabbing it

let assets = null;
function getAssets() {
  if (assets) return assets;
  // Swirly violet surface.
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#4b1580'; g.fillRect(0, 0, 128, 64);
  for (let i = -4; i < 12; i++) {
    g.strokeStyle = i % 2 ? '#a24ee8' : '#7a2fc4';
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(i * 16, 0); g.bezierCurveTo(i * 16 + 20, 20, i * 16 - 6, 44, i * 16 + 18, 64); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  assets = {
    geo: new THREE.IcosahedronGeometry(R, 2),
    mat: new THREE.MeshStandardMaterial({ map: tex, emissive: 0x6a1fb0, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.1 }),
    ringGeo: new THREE.TorusGeometry(R * 1.55, 0.0045, 6, 32),
    ringMat: new THREE.MeshBasicMaterial({ color: 0xe2b8ff }),
  };
  return assets;
}

// A pearl with a thin glowing ring around it (also used to show other players' pearls).
export function makePearlMesh() {
  const a = getAssets();
  const g = new THREE.Group();
  const ball = new THREE.Mesh(a.geo, a.mat);
  ball.castShadow = true;
  const ring = new THREE.Mesh(a.ringGeo, a.ringMat);
  ring.rotation.x = Math.PI / 2 - 0.4;
  g.add(ball, ring);
  return g;
}

// A burst of sparkles, for the throw-away and landing spots.
class Burst {
  constructor(scene, n = 40) {
    this.n = n;
    this.vel = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xc77dff, size: 0.06, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.life = 0;
    scene.add(this.points);
  }

  fire(at) {
    const p = this.points.geometry.attributes.position.array;
    for (let i = 0; i < this.n; i++) {
      p[i * 3] = at.x; p[i * 3 + 1] = at.y; p[i * 3 + 2] = at.z;
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.5, q = Math.sqrt(1 - u * u);
      this.vel[i * 3] = q * Math.cos(a) * s; this.vel[i * 3 + 1] = u * s + 1; this.vel[i * 3 + 2] = q * Math.sin(a) * s;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.life = 0.7;
    this.points.visible = true;
  }

  update(dt) {
    if (this.life <= 0) return;
    this.life -= dt;
    const p = this.points.geometry.attributes.position.array;
    for (let i = 0; i < this.n * 3; i++) {
      if (i % 3 === 1) this.vel[i] -= 4 * dt;
      p[i] += this.vel[i] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.material.opacity = Math.max(0, this.life / 0.7);
    if (this.life <= 0) this.points.visible = false;
  }
}

export class WarpPearls {
  constructor(scene, world, player, [x, z], { onGrab, onThrow, onTeleport } = {}) {
    this.world = world;
    this.player = player;
    this.onGrab = onGrab; this.onThrow = onThrow; this.onTeleport = onTeleport;

    // Pedestal (solid, so you can lean on it) with a glowing top.
    world.addBox([x, 0.35, z], [0.3, 0.7, 0.3], new THREE.MeshStandardMaterial({ color: 0x3d3550, roughness: 0.8 }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 24), new THREE.MeshBasicMaterial({ color: 0xb46cff }));
    top.position.set(x, 0.71, z);
    scene.add(top);

    this.spawnPos = new THREE.Vector3(x, 0.95, z);
    this.display = makePearlMesh();   // the one waiting on the pedestal
    this.display.position.copy(this.spawnPos);
    scene.add(this.display);
    this.pearl = makePearlMesh();     // the one in your hand / in the air
    this.pearl.visible = false;
    scene.add(this.pearl);

    this.ready = true;
    this.respawnT = 0;
    this.held = null;                  // hand index holding the pearl
    this.flying = false;
    this.vel = new THREE.Vector3();
    this.flightT = 0;
    this.bursts = [new Burst(scene), new Burst(scene)];
    this.t = 0;

    // Recent hand velocities, for throwing.
    this._prev = [new THREE.Vector3(), new THREE.Vector3()];
    this._hasPrev = [false, false];
    this._vel = [0, 1].map(() => Array.from({ length: 5 }, () => new THREE.Vector3()));
    this._velI = 0;
    this._tmp = new THREE.Vector3();
    this._to = new THREE.Vector3();
    this._hit = new THREE.Vector3();
    this._n = new THREE.Vector3();
    this._land = new THREE.Vector3();
  }

  // VR: grip/trigger pressed with this hand.
  tryGrab(i) {
    if (this.held !== null || !this.ready) return false;
    if (this.player.hands[i].pos.distanceTo(this.display.position) > GRAB_REACH) return false;
    this._grab(i);
    return true;
  }

  // VR: grip/trigger let go with this hand.
  releaseHand(i) {
    if (this.held !== i) return;
    const v = this._tmp.set(0, 0, 0);
    for (const s of this._vel[i]) v.add(s);
    v.multiplyScalar(1.2 / this._vel[i].length);   // a little boost, like most VR throws
    if (v.length() > 22) v.setLength(22);
    this._throw(v);
  }

  // Desktop: F picks up a pearl when you're near the pedestal, then throws it where you look.
  desktopToggle(lookDir) {
    if (this.held !== null) {
      this._throw(this._tmp.copy(lookDir).multiplyScalar(11).add(this._to.set(0, 2.5, 0)));
    } else if (this.ready && this.player.torsoPos.distanceTo(this.spawnPos) < 2.5) {
      this._grab(1);
    }
  }

  _grab(i) {
    this.held = i;
    this.ready = false;
    this.respawnT = RESPAWN;
    this.flying = false;
    this.display.visible = false;
    this.pearl.visible = true;
    this.onGrab?.(i);
  }

  _throw(v) {
    const i = this.held;
    this.held = null;
    this.flying = true;
    this.flightT = 0;
    this.vel.copy(v);
    this.onThrow?.(i);
  }

  // [state, x, y, z] for the network: 0 none, 1 held, 2 flying.
  netState() {
    const s = this.held !== null ? 1 : this.flying ? 2 : 0;
    const p = this.pearl.position;
    return [s, p.x, p.y, p.z];
  }

  update(dt) {
    this.t += dt;
    const player = this.player;

    // Hand velocity from where the controllers are (includes your body's motion).
    this._velI = (this._velI + 1) % 5;
    for (let i = 0; i < 2; i++) {
      const h = player.hands[i];
      if (!h.tracked) { this._hasPrev[i] = false; continue; }
      const v = this._vel[i][this._velI];
      if (this._hasPrev[i] && dt > 0) v.subVectors(h.target, this._prev[i]).divideScalar(dt);
      else v.set(0, 0, 0);
      this._prev[i].copy(h.target);
      this._hasPrev[i] = true;
    }

    // Pedestal pearl bobs and spins; a new one appears after a throw.
    if (!this.ready) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) { this.ready = true; this.display.visible = true; }
    }
    this.display.position.y = this.spawnPos.y + Math.sin(this.t * 2) * 0.03;
    this.display.rotation.y += dt * 1.5;

    if (this.held !== null) {
      const h = player.hands[this.held];
      // Sit in the palm: a grip's palm faces +X on the left hand, -X on the right.
      this._tmp.set(this.held === 0 ? 1 : -1, 0, 0).applyQuaternion(h.quat);
      this.pearl.position.copy(h.pos).addScaledVector(this._tmp, 0.045);
      if (!h.tracked) this.releaseHand(this.held);
    } else if (this.flying) {
      this._fly(dt);
    }
    this.pearl.rotation.y += dt * 6;
    for (const b of this.bursts) b.update(dt);
  }

  _fly(dt) {
    this.flightT += dt;
    const p = this.pearl.position;
    this.vel.y += CONFIG.gravity * dt;
    this._to.copy(p).addScaledVector(this.vel, dt);
    if (this.world.sweep(p, this._to, R, this._hit, this._n)) {
      this._land.copy(this._hit);
      const n = this._n;
      if (n.y > 0.5) {
        // Floor: sit on it.
      } else if (n.y < -0.5) {
        // Ceiling: hang below it.
        this._land.y -= CONFIG.torsoRadius * 2 + CONFIG.torsoOffset + CONFIG.headRadius + 0.05;
      } else {
        // Wall: appear just off it and drop.
        this._land.addScaledVector(n, CONFIG.torsoRadius + 0.12);
        this._land.y -= CONFIG.torsoRadius;
      }
      this.bursts[0].fire(this.player.torsoPos);
      this.player.teleport(this._land);
      this.bursts[1].fire(this._hit);
      this.onTeleport?.();
      this._end();
      return;
    }
    p.copy(this._to);
    if (this.flightT > MAX_FLIGHT || p.y < CONFIG.killY) this._end();
  }

  _end() {
    this.flying = false;
    this.pearl.visible = false;
  }
}
