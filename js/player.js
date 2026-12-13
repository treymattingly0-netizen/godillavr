import * as THREE from 'three';
import { CONFIG } from './config.js';

// Gorilla-style locomotion.
//
// The player never walks. The headset and controllers are tracked inside `rig`
// (the play-space origin). Each hand is a small sphere that cannot pass through
// the world. When a hand touches a surface it sticks there; moving the real
// controller while it is stuck moves the whole rig the opposite way, so pushing
// against the ground pushes the body. Letting go keeps the body's recent velocity,
// which is what lets you run and fling yourself.
//
// The torso is a sphere hanging below the head. It is the part that rests on the
// ground and collides with the world, not the feet.
export class Player {
  constructor(world, rig) {
    this.world = world;
    this.rig = rig;
    this.velocity = new THREE.Vector3();
    this.grounded = false;
    this.history = []; // {v: Vector3, dt}
    this.headPos = new THREE.Vector3();
    this.headQuat = new THREE.Quaternion();
    this.torsoPos = new THREE.Vector3();
    this.hands = [0, 1].map((i) => ({
      index: i,
      pos: new THREE.Vector3(),     // where the hand collider actually is (world)
      target: new THREE.Vector3(),  // where the controller is (world)
      normal: new THREE.Vector3(0, 1, 0),
      touching: false,
      tracked: false,
      needsInit: true,
    }));
    this.onHandContact = null; // (handIndex, impactSpeed) => void
  }

  // Forget hand state (after a teleport or snap turn).
  resetHands() {
    for (const h of this.hands) { h.touching = false; h.needsInit = true; }
    this.history.length = 0;
  }

  respawn() {
    this.rig.position.fromArray(CONFIG.spawn);
    this.velocity.set(0, 0, 0);
    this.resetHands();
  }

  _toWorld(local, out) {
    return out.copy(local).applyMatrix4(this.rig.matrixWorld);
  }

  // input: { head: Vector3 (rig-local), headQuat: Quaternion (rig-local), hands: [Vector3|null, Vector3|null] }
  update(dt, input) {
    const C = CONFIG;
    const rig = this.rig;
    const prevRig = rig.position.clone();
    const wasTouching = this.hands.some((h) => h.touching);

    rig.updateMatrixWorld();

    // 1. Free flight: gravity + momentum, only when no hand is holding the body.
    if (!wasTouching) {
      this.velocity.y = Math.max(this.velocity.y + C.gravity * dt, -C.maxFallSpeed);
      rig.position.addScaledVector(this.velocity, dt);
      rig.updateMatrixWorld();
    }

    // 2. Hands.
    const head = this._toWorld(input.head, new THREE.Vector3());
    const offset = new THREE.Vector3();
    let holding = 0;
    const tmp = new THREE.Vector3();

    for (const hand of this.hands) {
      const local = input.hands[hand.index];
      if (!local) { hand.tracked = false; hand.touching = false; hand.needsInit = true; continue; }
      hand.tracked = true;

      const target = this._toWorld(local, hand.target);
      // Arms have a maximum length.
      tmp.subVectors(target, head);
      if (tmp.length() > C.maxArmLength) target.copy(head).addScaledVector(tmp.normalize(), C.maxArmLength);

      if (hand.needsInit) {
        hand.needsInit = false;
        hand.pos.copy(target);
        const { push } = this.world.pushOut(hand.pos, C.handRadius);
        hand.pos.add(push);
      }

      if (hand.touching) {
        const gap = this.world.signedDistance(target) - C.handRadius;
        const reach = hand.pos.distanceTo(head);
        if (gap > C.releaseSkin || reach > C.maxArmLength * 1.05) {
          hand.touching = false; // pulled away from the surface: let go
        } else {
          offset.add(tmp.subVectors(hand.pos, target)); // stuck: body moves instead of hand
          holding++;
          continue;
        }
      }

      const prevPos = hand.pos.clone();
      const hit = this.world.sweep(hand.pos, target, C.handRadius);
      hand.pos.copy(hit.point);
      if (hit.hit) {
        hand.touching = true;
        hand.normal.copy(hit.normal);
        offset.add(tmp.subVectors(hand.pos, target));
        holding++;
        if (this.onHandContact) this.onHandContact(hand.index, prevPos.distanceTo(target) / Math.max(dt, 1e-4));
      }
    }

    if (holding > 0) {
      rig.position.addScaledVector(offset, 1 / holding);
      rig.updateMatrixWorld();
    }

    // 3. Body collision: torso (rests on the ground) and head.
    this.grounded = false;
    const contactNormals = [];
    this._toWorld(input.head, head);
    const torso = head.clone(); torso.y -= C.torsoOffset;
    let r = this.world.pushOut(torso, C.torsoRadius);
    if (r.push.lengthSq() > 0) { rig.position.add(r.push); head.add(r.push); contactNormals.push(...r.normals); }
    r = this.world.pushOut(head, C.headRadius);
    if (r.push.lengthSq() > 0) { rig.position.add(r.push); head.add(r.push); contactNormals.push(...r.normals); }
    rig.updateMatrixWorld();
    for (const n of contactNormals) if (n.y > 0.6) this.grounded = true;

    // 4. Velocity.
    const anyTouching = this.hands.some((h) => h.touching);
    if (anyTouching) {
      if (!wasTouching) this.history.length = 0;
      const v = rig.position.clone().sub(prevRig).divideScalar(Math.max(dt, 1e-4));
      this.history.push({ v, dt });
      let t = 0;
      for (let i = this.history.length - 1; i >= 0; i--) {
        t += this.history[i].dt;
        if (t > C.velocityWindow) { this.history.splice(0, i); break; }
      }
      this.velocity.copy(this._averageHistory());
    } else if (wasTouching) {
      // Just let go: launch with the recent body velocity.
      const v = this._averageHistory();
      const speed = v.length();
      if (speed > C.minBoostSpeed) v.multiplyScalar(C.jumpMultiplier);
      if (v.length() > C.maxJumpSpeed) v.setLength(C.maxJumpSpeed);
      this.velocity.copy(v);
      this.history.length = 0;
    }

    // Collisions remove velocity going into surfaces.
    for (const n of contactNormals) {
      const into = this.velocity.dot(n);
      if (into < 0) this.velocity.addScaledVector(n, -into);
    }
    if (this.grounded && !anyTouching) {
      const k = Math.exp(-C.groundFriction * dt);
      this.velocity.x *= k; this.velocity.z *= k;
    }

    // Results for rendering.
    this.headPos.copy(head);
    this.headQuat.copy(input.headQuat).premultiply(rig.quaternion);
    this.torsoPos.copy(head); this.torsoPos.y -= C.torsoOffset;
    for (const hand of this.hands) {
      // Free hands follow the controller after the body moved this frame.
      if (hand.tracked && !hand.touching) {
        const t = this._toWorld(input.hands[hand.index], tmp);
        if (this.world.signedDistance(t) >= C.handRadius && t.distanceTo(head) <= C.maxArmLength) hand.pos.copy(t);
      }
    }

    if (rig.position.y < C.killY) this.respawn();
  }

  _averageHistory() {
    const out = new THREE.Vector3();
    let total = 0;
    for (const h of this.history) { out.addScaledVector(h.v, h.dt); total += h.dt; }
    return total > 0 ? out.divideScalar(total) : out;
  }
}
