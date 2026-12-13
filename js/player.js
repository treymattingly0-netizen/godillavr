import * as THREE from 'three';
import { CONFIG } from './config.js';

// Gorilla-style locomotion.
//
// The player never walks. The headset and controllers are tracked inside `rig`
// (the play-space origin). Each hand is a small sphere that cannot pass through
// the world. Hands never grab or hold on to anything: pushing a hand into a
// surface pushes the body away from it, and a hand pressed on the ground grips
// while you drag it, so pulling it back moves you forward. Lifting the hand keeps
// the body's recent velocity, which is what lets you run and fling yourself.
//
// The torso is a sphere hanging below and slightly behind the head. It is the part
// that rests on the ground and collides with the world, not the feet.

const UP = new THREE.Vector3(0, 1, 0);
const HISTORY_SIZE = 32;

export class Player {
  constructor(world, rig) {
    this.world = world;
    this.rig = rig;
    this.velocity = new THREE.Vector3();
    this.grounded = false;
    this.headPos = new THREE.Vector3();
    this.headQuat = new THREE.Quaternion();
    this.headYaw = 0;
    this.torsoPos = new THREE.Vector3();
    this.hands = [0, 1].map((i) => ({
      index: i,
      pos: new THREE.Vector3(),     // where the hand collider actually is (world)
      target: new THREE.Vector3(),  // where the controller is (world)
      normal: new THREE.Vector3(0, 1, 0),
      touching: false,   // hand is against any surface
      planted: false,    // hand is on a surface and driving the body
      tracked: false,
      needsInit: true,
    }));
    this.onHandContact = null; // (handIndex, impactSpeed) => void

    // Ring buffer of recent body velocities while holding on.
    this.history = Array.from({ length: HISTORY_SIZE }, () => ({ v: new THREE.Vector3(), dt: 0 }));
    this.historyCount = 0;
    this.historyHead = 0;

    // Scratch objects reused every frame (no garbage = no GC hitches on Quest).
    this._prevRig = new THREE.Vector3();
    this._head = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._prevHand = new THREE.Vector3();
    this._push = new THREE.Vector3();
    this._avg = new THREE.Vector3();
    this._euler = new THREE.Euler();
    this._normals = Array.from({ length: 32 }, () => new THREE.Vector3());
    this._normalCount = 0;
  }

  // Forget hand state (after a teleport or snap turn).
  resetHands() {
    for (const h of this.hands) { h.touching = h.planted = false; h.needsInit = true; }
    this.historyCount = 0;
  }

  respawn() {
    this.rig.position.fromArray(CONFIG.spawn);
    this.velocity.set(0, 0, 0);
    this.resetHands();
  }

  _toWorld(local, out) {
    return out.copy(local).applyMatrix4(this.rig.matrixWorld);
  }

  // Torso center for a given head position (below and behind it, facing the head's yaw).
  _torsoFrom(head, out) {
    return out.set(0, 0, CONFIG.torsoBack).applyAxisAngle(UP, this.headYaw).add(head).setY(head.y - CONFIG.torsoOffset);
  }

  // Push one body sphere out of the world, moving the rig with it.
  _collideBody(center, radius, head) {
    const res = this.world.pushOut(center, radius, this._push);
    if (this._push.lengthSq() === 0) return;
    this.rig.position.add(this._push);
    head.add(this._push);
    for (let i = 0; i < res.count && this._normalCount < this._normals.length; i++) {
      this._normals[this._normalCount++].copy(res.normals[i]);
    }
  }

  // input: { head: Vector3 (rig-local), headQuat: Quaternion (rig-local), hands: [Vector3|null, Vector3|null] }
  update(dt, input) {
    const C = CONFIG;
    const rig = this.rig;
    const prevRig = this._prevRig.copy(rig.position);
    const wasPlanted = this.hands[0].planted || this.hands[1].planted;

    this.headQuat.copy(input.headQuat).premultiply(rig.quaternion);
    this.headYaw = this._euler.setFromQuaternion(this.headQuat, 'YXZ').y;
    rig.updateMatrixWorld();

    // 1. Gravity + momentum. Skipped while a hand is on a surface,
    //    because then the hands are what move the body.
    if (!wasPlanted) {
      this.velocity.y = Math.max(this.velocity.y + C.gravity * dt, -C.maxFallSpeed);
      rig.position.addScaledVector(this.velocity, dt);
      rig.updateMatrixWorld();
    }

    // 2. Hands. A hand that touches a surface stays where it touched (it doesn't slide when
    //    you move it), so moving your real hand moves your body instead: drag back to go
    //    forward, pull down on a wall to climb. Nothing holds on: the hand lets go the moment
    //    you pull it away from the surface, and on walls it slowly slips down unless you keep pulling.
    const head = this._toWorld(input.head, this._head);
    const offset = this._offset.set(0, 0, 0);
    const tmp = this._tmp;
    let planted = 0;

    for (const hand of this.hands) {
      const local = input.hands[hand.index];
      if (!local) { hand.tracked = false; hand.touching = hand.planted = false; hand.needsInit = true; continue; }
      hand.tracked = true;

      const target = this._toWorld(local, hand.target);
      // Arms have a maximum length.
      tmp.subVectors(target, head);
      if (tmp.length() > C.maxArmLength) target.copy(head).addScaledVector(tmp.normalize(), C.maxArmLength);

      if (hand.needsInit) {
        hand.needsInit = false;
        this.world.pushOut(target, C.handRadius, this._push);
        hand.pos.copy(target).add(this._push);
      }

      if (hand.planted) {
        const gap = this.world.signedDistance(target) - C.handRadius;
        if (gap > C.releaseSkin || hand.pos.distanceTo(head) > C.maxArmLength * 1.05) {
          hand.planted = hand.touching = false; // pulled away: let go immediately
        } else {
          if (hand.normal.y <= C.groundNormalY && C.wallSlideSpeed > 0) {
            // Walls: the hand slips slowly down the surface.
            tmp.set(0, -C.wallSlideSpeed * dt, 0);
            tmp.addScaledVector(hand.normal, -tmp.dot(hand.normal));
            hand.pos.add(tmp);
            this.world.pushOut(hand.pos, C.handRadius, this._push);
            hand.pos.add(this._push);
          }
          offset.add(tmp.subVectors(hand.pos, target)); // hand stays put, body moves
          planted++;
          continue;
        }
      }

      this._prevHand.copy(hand.pos);
      if (this.world.sweep(this._prevHand, target, C.handRadius, hand.pos, hand.normal)) {
        hand.planted = hand.touching = true;
        offset.add(tmp.subVectors(hand.pos, target));
        planted++;
        if (this.onHandContact) this.onHandContact(hand.index, this._prevHand.distanceTo(target) / Math.max(dt, 1e-4));
      }
    }

    if (planted > 0) rig.position.addScaledVector(offset, 1 / planted);
    rig.updateMatrixWorld();

    // 3. Body collision: torso (rests on the ground) and head.
    this._normalCount = 0;
    this._toWorld(input.head, head);
    this._collideBody(this._torsoFrom(head, this._tmp2), C.torsoRadius, head);
    this._collideBody(this._tmp2.copy(head), C.headRadius, head);
    rig.updateMatrixWorld();
    this.grounded = false;
    for (let i = 0; i < this._normalCount; i++) if (this._normals[i].y > 0.6) this.grounded = true;

    // 4. Velocity.
    const anyPlanted = this.hands[0].planted || this.hands[1].planted;
    const anyTouching = this.hands[0].touching || this.hands[1].touching;
    if (anyPlanted) {
      if (!wasPlanted) this.historyCount = 0;
      const slot = this.history[this.historyHead];
      slot.v.subVectors(rig.position, prevRig).divideScalar(Math.max(dt, 1e-4));
      slot.dt = dt;
      this.historyHead = (this.historyHead + 1) % HISTORY_SIZE;
      this.historyCount = Math.min(this.historyCount + 1, HISTORY_SIZE);
      this.velocity.copy(this._averageHistory());
    } else if (wasPlanted) {
      // Just lifted off the ground: launch with the recent body velocity.
      const v = this._averageHistory();
      if (v.length() > C.minBoostSpeed) v.multiplyScalar(C.jumpMultiplier);
      if (v.length() > C.maxJumpSpeed) v.setLength(C.maxJumpSpeed);
      this.velocity.copy(v);
      this.historyCount = 0;
    }

    // Collisions remove velocity going into surfaces.
    for (let i = 0; i < this._normalCount; i++) {
      const n = this._normals[i];
      const into = this.velocity.dot(n);
      if (into < 0) this.velocity.addScaledVector(n, -into);
    }
    if (this.grounded && !anyTouching) {
      const k = Math.exp(-C.groundFriction * dt);
      this.velocity.x *= k; this.velocity.z *= k;
    }

    // Results for rendering.
    this.headPos.copy(head);
    this._torsoFrom(head, this.torsoPos);
    for (const hand of this.hands) {
      // Free hands follow the controller after the body moved this frame.
      if (hand.tracked && !hand.touching) {
        const t = this._toWorld(input.hands[hand.index], tmp);
        if (this.world.signedDistance(t) >= C.handRadius && t.distanceTo(head) <= C.maxArmLength) hand.pos.copy(t);
      }
    }

    if (rig.position.y < C.killY) this.respawn();
  }

  // Average body velocity over the last `velocityWindow` seconds.
  _averageHistory() {
    const out = this._avg.set(0, 0, 0);
    let total = 0;
    for (let i = 0; i < this.historyCount && total < CONFIG.velocityWindow; i++) {
      const h = this.history[(this.historyHead - 1 - i + HISTORY_SIZE) % HISTORY_SIZE];
      out.addScaledVector(h.v, h.dt);
      total += h.dt;
    }
    return total > 0 ? out.divideScalar(total) : out;
  }
}
