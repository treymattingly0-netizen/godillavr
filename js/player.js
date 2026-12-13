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
      touching: false,   // hand is against a surface
      prevLocal: new THREE.Vector3(), // controller position last frame (rig space)
      tracked: false,
      needsInit: true,
    }));
    this.onHandContact = null; // (handIndex, impactSpeed) => void


    // Scratch objects reused every frame (no garbage = no GC hitches on Quest).
    this._rel = new THREE.Vector3();
    this._hv = new THREE.Vector3();
    this._n = new THREE.Vector3();
    this._head = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._prevHand = new THREE.Vector3();
    this._push = new THREE.Vector3();
    this._euler = new THREE.Euler();
    this._normals = Array.from({ length: 32 }, () => new THREE.Vector3());
    this._normalCount = 0;
  }

  // Forget hand state (after a teleport or snap turn).
  resetHands() {
    for (const h of this.hands) { h.touching = false; h.needsInit = true; }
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
    this.headQuat.copy(input.headQuat).premultiply(rig.quaternion);
    this.headYaw = this._euler.setFromQuaternion(this.headQuat, 'YXZ').y;
    rig.updateMatrixWorld();

    // 1. Gravity + momentum, always.
    this.velocity.y = Math.max(this.velocity.y + C.gravity * dt, -C.maxFallSpeed);
    rig.position.addScaledVector(this.velocity, dt);
    rig.updateMatrixWorld();

    // 2. Hands: plain collision + friction. A hand never holds on to anything; it slides
    //    along surfaces. While it is in contact:
    //    - pushing into the surface pushes the body away from it (slam down = jump), and
    //    - friction drags the body along with the hand's sliding: sweep a hand back across the
    //      ground and you move forward; hold it still against the ground and it brakes you.
    const head = this._toWorld(input.head, this._head);
    const push = this._offset.set(0, 0, 0);
    const tmp = this._tmp, rel = this._rel, hv = this._hv;
    const n = this._n;
    const k = 1 - Math.exp(-C.handFriction * dt); // share of the slide removed this frame
    let contacts = 0;

    for (const hand of this.hands) {
      const local = input.hands[hand.index];
      if (!local) { hand.tracked = false; hand.touching = false; hand.needsInit = true; continue; }
      hand.tracked = true;

      // How fast the real hand moved relative to the body this frame (world directions).
      if (hand.needsInit) hand.prevLocal.copy(local);
      rel.subVectors(local, hand.prevLocal).applyQuaternion(rig.quaternion).divideScalar(Math.max(dt, 1e-4));
      hand.prevLocal.copy(local);

      const target = this._toWorld(local, hand.target);
      tmp.subVectors(target, head);
      if (tmp.length() > C.maxArmLength) target.copy(head).addScaledVector(tmp.normalize(), C.maxArmLength);

      if (hand.needsInit) {
        hand.needsInit = false;
        hand.pos.copy(target);
      }

      const gap = this.world.signedDistance(target, n) - C.handRadius;
      const wasTouching = hand.touching;
      hand.touching = gap < (wasTouching ? C.releaseSkin : 0);
      if (!hand.touching) { hand.pos.copy(target); continue; }

      hand.normal.copy(n);
      contacts++;
      // Keep the hand out of the surface; the body takes the correction.
      if (gap < 0) push.addScaledVector(n, -gap);
      this.world.pushOut(target, C.handRadius, this._push);
      hand.pos.copy(target).add(this._push);

      // Velocity of the hand over the surface = body velocity + real hand motion.
      hv.addVectors(this.velocity, rel);
      const into = hv.dot(n);
      if (into < 0) {
        this.velocity.addScaledVector(n, -into); // stop going into the surface
        const handInto = -rel.dot(n);            // extra kick only from your own push
        if (handInto > 0) this.velocity.addScaledVector(n, handInto * (C.pushStrength - 1));
        const away = this.velocity.dot(n);         // cap a single push-off
        if (away > C.maxPushSpeed) this.velocity.addScaledVector(n, C.maxPushSpeed - away);
      }
      // Friction: reduce the hand's sliding by moving the body against it.
      hv.addVectors(this.velocity, rel);
      hv.addScaledVector(n, -hv.dot(n));
      this.velocity.addScaledVector(hv, -k);

      if (!wasTouching && this.onHandContact) this.onHandContact(hand.index, Math.max(0, -into));
    }

    if (contacts > 0) {
      rig.position.addScaledVector(push, 1 / contacts);
      rig.updateMatrixWorld();
    }
    if (this.velocity.length() > C.maxSpeed) this.velocity.setLength(C.maxSpeed);

    // 3. Body collision: torso (rests on the ground) and head.
    this._normalCount = 0;
    this._toWorld(input.head, head);
    this._collideBody(this._torsoFrom(head, this._tmp2), C.torsoRadius, head);
    this._collideBody(this._tmp2.copy(head), C.headRadius, head);
    rig.updateMatrixWorld();
    this.grounded = false;
    for (let i = 0; i < this._normalCount; i++) if (this._normals[i].y > 0.6) this.grounded = true;

    const anyTouching = this.hands[0].touching || this.hands[1].touching;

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

}
