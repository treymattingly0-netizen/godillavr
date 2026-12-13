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
    this.measuredVelocity = new THREE.Vector3(); // how fast the body is actually moving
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
      slippery: false,   // ...and that surface is slippery
      tracked: false,
      needsInit: true,
    }));
    this.onHandContact = null; // (handIndex, impactSpeed) => void


    // Scratch objects reused every frame (no garbage = no GC hitches on Quest).
    this._avgVel = new THREE.Vector3();
    this._prevRig = new THREE.Vector3();
    this._head = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._prevHand = new THREE.Vector3();
    this._push = new THREE.Vector3();
    this._euler = new THREE.Euler();
    this._normals = Array.from({ length: 32 }, () => new THREE.Vector3());
    this._normalCount = 0;
    this._normalBoxes = new Array(32);
  }

  // Forget hand state (after a teleport or snap turn).
  resetHands() {
    for (const h of this.hands) { h.touching = false; h.needsInit = true; }
  }

  respawn() {
    this.rig.position.fromArray(CONFIG.spawn);
    // Spread players out a little so friends don't spawn inside each other.
    this.rig.position.x += (Math.random() - 0.5) * 3;
    this.rig.position.z += (Math.random() - 0.5) * 3;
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
      this._normalBoxes[this._normalCount] = res.boxes[i];
      this._normals[this._normalCount++].copy(res.normals[i]);
    }
  }

  // input: { head: Vector3 (rig-local), headQuat: Quaternion (rig-local), hands: [Vector3|null, Vector3|null] }
  update(dt, input) {
    const C = CONFIG;
    const rig = this.rig;
    const wasTouching = this.hands[0].touching || this.hands[1].touching;
    this._prevRig.copy(rig.position);
    this.headQuat.copy(input.headQuat).premultiply(rig.quaternion);
    this.headYaw = this._euler.setFromQuaternion(this.headQuat, 'YXZ').y;
    rig.updateMatrixWorld();

    // 1. Gravity + momentum, always.
    this.velocity.y = Math.max(this.velocity.y + C.gravity * dt, -C.maxFallSpeed);
    rig.position.addScaledVector(this.velocity, dt);
    rig.updateMatrixWorld();

    // 2. Hands (Gorilla Tag style). A hand that is pressed into a surface stays exactly
    //    where it touched, so moving your real hand moves your body instead: drag back to
    //    go forward, push down to rise, press into a wall and pull down to climb.
    //    Nothing holds you: as soon as the hand isn't pressing into the surface it is free.
    //    On the ground your weight keeps it pressed; on a wall you have to push in yourself.
    const head = this._toWorld(input.head, this._head);
    const offset = this._offset.set(0, 0, 0);
    const tmp = this._tmp;
    let pressed = 0;

    for (const hand of this.hands) {
      const local = input.hands[hand.index];
      if (!local) { hand.tracked = false; hand.touching = false; hand.needsInit = true; continue; }
      hand.tracked = true;

      const target = this._toWorld(local, hand.target);
      tmp.subVectors(target, head);
      if (tmp.length() > C.maxArmLength) target.copy(head).addScaledVector(tmp.normalize(), C.maxArmLength);

      if (hand.needsInit) {
        hand.needsInit = false;
        this.world.pushOut(target, C.handRadius, this._push);
        hand.pos.copy(target).add(this._push);
      }

      if (hand.touching && hand.pos.distanceTo(head) <= C.maxArmLength * 1.05) {
        const gap = this.world.signedDistance(target) - C.handRadius;
        if (hand.slippery) {
          // Slippery (grey) surface: the hand slides; only pushing into it moves you.
          if (gap < 0) {
            // A little grip: part of the sliding still moves the body.
            tmp.subVectors(hand.pos, target);
            tmp.addScaledVector(hand.normal, -tmp.dot(hand.normal)).multiplyScalar(C.iceGrip);
            this.world.pushOut(target, C.handRadius, this._push);
            hand.pos.copy(target).add(this._push).add(tmp);
            offset.add(this._push).add(tmp);
            pressed++;
            continue;
          }
        } else if (hand.normal.y > C.groundNormalY) {
          // Ground: no slip. The hand stays planted until you lift it off.
          if (tmp.subVectors(target, hand.pos).dot(hand.normal) < C.liftOffDistance) {
            offset.add(tmp.subVectors(hand.pos, target));
            pressed++;
            continue;
          }
        } else if (gap < 0) {
          // Walls: no slip while you press into them, but no grip when you don't.
          offset.add(tmp.subVectors(hand.pos, target));
          pressed++;
          continue;
        }
      }
      hand.touching = false;

      this._prevHand.copy(hand.pos);
      if (this.world.sweep(this._prevHand, target, C.handRadius, hand.pos, hand.normal)) {
        hand.touching = true;
        this.world.signedDistance(hand.pos);
        hand.slippery = !!this.world.nearest?.slippery;
        offset.add(tmp.subVectors(hand.pos, target));
        pressed++;
        if (this.onHandContact) this.onHandContact(hand.index, this._prevHand.distanceTo(target) / Math.max(dt, 1e-4));
      }
    }

    if (pressed > 0) {
      rig.position.addScaledVector(offset, 1 / pressed);
      rig.updateMatrixWorld();
    }

    // 3. Body collision: torso (rests on the ground) and head.
    this._normalCount = 0;
    this._toWorld(input.head, head);
    this._collideBody(this._torsoFrom(head, this._tmp2), C.torsoRadius, head);
    this._collideBody(this._tmp2.copy(head), C.headRadius, head);
    rig.updateMatrixWorld();
    this.grounded = false;
    this.onIce = false;
    for (let i = 0; i < this._normalCount; i++) {
      if (this._normals[i].y > 0.6) { this.grounded = true; if (this._normalBoxes[i]?.slippery) this.onIce = true; }
    }

    const anyTouching = this.hands[0].touching || this.hands[1].touching;

    if (anyTouching) {
      // The hands are moving the body. Measure how it moved (for the HUD and the launch),
      // but don't carry momentum into the next frame: only your hands move you while touching.
      this.measuredVelocity.subVectors(rig.position, this._prevRig).divideScalar(Math.max(dt, 1e-4));
      if (!wasTouching) this._avgVel.copy(this.measuredVelocity);
      else this._avgVel.lerp(this.measuredVelocity, 1 - Math.exp(-dt / C.velocityWindow));
      this.velocity.set(0, 0, 0);
    } else {
      if (wasTouching) {
        // Let go: launch with the recent body velocity, boosted (Gorilla Tag's fling).
        this.velocity.copy(this._avgVel);
        if (this.velocity.length() > C.minBoostSpeed) this.velocity.multiplyScalar(C.jumpMultiplier);
        if (this.velocity.length() > C.maxJumpSpeed) this.velocity.setLength(C.maxJumpSpeed);
      }
      this.measuredVelocity.copy(this.velocity);
    }
    // Torso/head collisions remove velocity going into surfaces.
    for (let i = 0; i < this._normalCount; i++) {
      const n = this._normals[i];
      const into = this.velocity.dot(n);
      if (into < 0) this.velocity.addScaledVector(n, -into);
    }
    if (this.velocity.length() > C.maxSpeed) this.velocity.setLength(C.maxSpeed);
    if (this.grounded && !anyTouching) {
      const k = Math.exp(-(this.onIce ? C.iceFriction : C.groundFriction) * dt);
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
