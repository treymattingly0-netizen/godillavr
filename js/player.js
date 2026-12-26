import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0233.b5f9';

// Gorilla-style locomotion, ported from Gorilla Tag's open-source GorillaLocomotion
// (github.com/Another-Axiom/GorillaLocomotion, MIT), the same system most fan games use.
//
// How it works:
// - Each hand is a small sphere. Every frame it is swept from where it was last frame toward
//   the controller, plus a tiny downward nudge for gravity.
// - If that sweep hits something, the hand stays where it touched and the body moves instead:
//   moving your real hand moves you the opposite way. On the ground the gravity nudge keeps the
//   hand planted while you drag it; on a wall nothing holds it unless you push into the wall.
//   Lifting a hand away releases it instantly.
// - Hands barely slip (0.1% with one hand, 3% with two). Slippery surfaces set their own slip.
// - While a hand is touching, your velocity is set to your recent average velocity x1.1
//   (capped), so letting go flings you, and good strokes build speed.
//
// On top of that, the body has a torso sphere (hanging below and behind the head) that rests on
// the ground, and a head sphere; both collide with the world.

const UP = new THREE.Vector3(0, 1, 0);
// A controller grip's palm faces +X (left hand) or -X (right hand). These turn a grip
// so the palm faces down, for desktop mode where there are no controllers.
const FWD = new THREE.Vector3(0, 0, 1);
const PALM_DOWN = [new THREE.Quaternion().setFromAxisAngle(FWD, -Math.PI / 2), new THREE.Quaternion().setFromAxisAngle(FWD, Math.PI / 2)];

// Where the drawn hand's middle is, seen from the collision ball at its knuckles.
const KNUCKLES_TO_HAND = 0.042;

export class Player {
  constructor(world, rig) {
    this.C = CONFIG;           // (other sizes: see setSize)
    this.size = 1;
    this.boost = 1;            // how hard the hands throw you, next to normal (js/arsenal.js)
    this.slowT = 0;            // seconds left of being slowed down
    this.world = world;
    this.rig = rig;
    this.velocity = new THREE.Vector3();
    this.measuredVelocity = new THREE.Vector3(); // recent average body velocity (for the HUD)
    this.grounded = false;
    this.onIce = false;
    this.headPos = new THREE.Vector3();
    this.headQuat = new THREE.Quaternion();
    this.headYaw = 0;
    this.torsoPos = new THREE.Vector3();
    this.hands = [0, 1].map((i) => ({
      index: i,
      pos: new THREE.Vector3(),      // where the hand actually is (GT: lastHandPosition)
      target: new THREE.Vector3(),   // where the controller is (GT: CurrentHandPosition)
      quat: new THREE.Quaternion(),  // how the hand is drawn: which way it points ...
      view: new THREE.Vector3(),     // ... and where (never used for collisions; see _placeHands)
      aim: new THREE.Quaternion(),   // smoothed controller direction, in the play space
      aimed: false,
      slack: new THREE.Vector3(),    // how far a surface holds the hand away from the controller
      lay: 0,                        // 0-1: how much the hand lies flat on what it touches
      curl: [0, 0, 0],               // finger curl 0-1: index, middle, thumb
      normal: new THREE.Vector3(0, 1, 0),
      touching: false,               // GT: wasHandTouching
      tracked: false,
      needsInit: true,
      stuck: false,                  // holding on to a wall (see _clings)
      free: 0, lift: 0, was: new THREE.Vector3(),
      first: new THREE.Vector3(),    // this frame's body movement from this hand
    }));
    this.sticky = false;       // hands hold on to walls and ceilings (set by js/ninja.js)
    this.knockT = 0;           // time left in which hands can't hold on (see knock)
    this.frozen = false;       // see freeze
    this._afterFreeze = null;
    this.halted = false;       // frozen because time runs backwards (js/stands.js)
    this.torn = false;         // see tear
    this.fallen = () => this.respawn(); // off the edge of the world
    this.onHandContact = null; // (handIndex, impactSpeed, contactPoint) => void

    this.history = Array.from({ length: this.C.velocityHistorySize }, () => new THREE.Vector3());
    this.historyIndex = 0;
    this.averageVelocity = new THREE.Vector3(); // GT: denormalizedVelocityAverage
    this.lastRigPos = new THREE.Vector3();

    // Scratch objects reused every frame (no garbage = no GC hitches on Quest).
    this._head = new THREE.Vector3();
    this._move = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._first = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._end = new THREE.Vector3();
    this._slideStart = new THREE.Vector3();
    this._push = new THREE.Vector3();
    this._hitN = new THREE.Vector3();
    this._n2 = new THREE.Vector3();
    this._euler = new THREE.Euler();
    this._turnQ = new THREE.Quaternion();
    this._turnHead = new THREE.Vector3();
    this._yawQ = new THREE.Quaternion();
    this._layQ = new THREE.Quaternion(); this._noQ = new THREE.Quaternion();
    this._hitBox = null;
    this._normals = Array.from({ length: 32 }, () => new THREE.Vector3());
    this._normalBoxes = new Array(32);
    this._normalCount = 0;
  }

  // Forget hand state (after a teleport or snap turn).
  resetHands() {
    for (const h of this.hands) { h.touching = false; h.needsInit = true; h.stuck = false; }
    for (const v of this.history) v.set(0, 0, 0);
    this.averageVelocity.set(0, 0, 0);
    this.lastRigPos.copy(this.rig.position);
  }

  respawn() {
    if (this.frozen) return;
    this.rig.position.fromArray(this.C.spawn);
    // Spread players out a little so friends don't spawn inside each other.
    this.rig.position.x += (Math.random() - 0.5) * 3;
    this.rig.position.z += (Math.random() - 0.5) * 3;
    this.velocity.set(0, 0, 0);
    this.resetHands();
  }

  // Where hand i points: everything it shoots goes that way.
  pointing(i, out) { return out.set(0, 0, -1).applyQuaternion(this.hands[i].quat).normalize(); }

  // Has this arm come off? (js/gore.js) Then the hand can't touch, push or fight until it has grown back.
  lost(i) { return !!this.gore?.arms[i]; }

  // How much further out a giant's body reaches than anyone else's: everything that can hit you adds this
  get girth() { return Math.max(0, this.size - 1) * 0.24; }

  // Can't do anything right now
  get helpless() { return this.frozen || this.torn; }

  // Torn to pieces: no body until `mend`. In the headset you can still look around.
  tear() {
    this.frozen = false; this._afterFreeze = null;
    this.torn = true;
    this.velocity.set(0, 0, 0);
    this.resetHands();
    for (const h of this.hands) h.tracked = false;
  }

  mend() { this.torn = false; this.respawn(); }

  // Throw the player. Their hands lose their grip for a moment, or a hand resting on the ground
  // would cancel it right away.
  knock(velocity) {
    if (this.torn) return;
    if (this.frozen) { this._afterFreeze = velocity.clone(); return; } // it lands when they thaw
    this.resetHands();
    this.velocity.copy(velocity);
    this.knockT = 0.35;
  }

  // Stop dead, even in mid-air, until called with false. Everyone sees a statue; in the headset
  // you can still look around (a view that doesn't follow your head makes people sick).
  freeze(on) {
    if (on === this.frozen || this.torn) return;
    this.frozen = on;
    this.velocity.set(0, 0, 0);
    this.resetHands();
    if (!on && this._afterFreeze) { this.knock(this._afterFreeze); this._afterFreeze = null; }
  }

  // Drag the player along at this velocity for one frame (call it every frame).
  drag(velocity) {
    if (this.helpless) return;
    this.resetHands();
    this.velocity.copy(velocity);
    this.knockT = Math.max(this.knockT, 0.1);
  }

  // Bigger or smaller (js/arsenal.js): the play space is scaled, and with it your reach and your body. Your feet stay where they are.
  setSize(k) {
    if (k === this.size) return;
    const by = k / this.size, rig = this.rig, y = this.torsoPos.y - this.C.torsoRadius;
    rig.position.set(this.headPos.x + (rig.position.x - this.headPos.x) * by, y + (rig.position.y - y) * by, this.headPos.z + (rig.position.z - this.headPos.z) * by);
    rig.scale.setScalar(k); rig.updateMatrixWorld();
    for (const p of [this.headPos, this.torsoPos]) p.y = y + (p.y - y) * by;
    this.size = k; this.C = k === 1 ? CONFIG : { ...CONFIG };
    if (k !== 1) for (const n of ['handRadius', 'torsoRadius', 'headRadius', 'torsoOffset', 'torsoBack', 'maxArmLength', 'unStickDistance']) this.C[n] = CONFIG[n] * k;
    this.resetHands();
  }

  // Put the player somewhere else, `by` from here, without changing anything about how they move.
  shift(by) {
    this.rig.position.add(by); this.rig.updateMatrixWorld();
    this.lastRigPos.add(by); this.headPos.add(by); this.torsoPos.add(by);
    for (const h of this.hands) { h.pos.add(by); h.view.add(by); }
  }

  // Turn the player around their head (snap or smooth turning). Like GorillaLocomotion's Turn,
  // velocity and its history turn too, and hands keep their place relative to you.
  turn(radians) {
    if (this.helpless) return;
    const q = this._turnQ.setFromAxisAngle(UP, radians);
    const head = this._turnHead.copy(this.headPos);
    this.rig.quaternion.premultiply(q);
    this.rig.position.sub(head).applyQuaternion(q).add(head);
    this.rig.updateMatrixWorld();
    this.velocity.applyQuaternion(q);
    this.averageVelocity.applyQuaternion(q);
    for (const v of this.history) v.applyQuaternion(q);
    for (const h of this.hands) h.pos.sub(head).applyQuaternion(q).add(head);
    this.lastRigPos.copy(this.rig.position);
  }

  _toWorld(local, out) {
    return out.copy(local).applyMatrix4(this.rig.matrixWorld);
  }

  // Torso center for a given head position (below and behind it, facing the head's yaw).
  _torsoFrom(head, out) {
    return out.set(0, 0, this.C.torsoBack).applyAxisAngle(UP, this.headYaw).add(head).setY(head.y - this.C.torsoOffset);
  }

  // GT CurrentHandPosition: the controller position, kept within arm's reach of the head.
  _currentHand(hand, local, head) {
    const t = this._toWorld(local, hand.target);
    const d = this._tmp.subVectors(t, head);
    if (d.length() >= this.C.maxArmLength) t.copy(head).addScaledVector(d.normalize(), this.C.maxArmLength);
    return t;
  }

  // GT CollisionsSphereCast: sweep a sphere; on a hit, end exactly one radius off the surface.
  _cast(start, move, r, precision, out) {
    const to = this._tmp2.addVectors(start, move);
    if (!this.world.sweep(start, to, r * precision, out, this._hitN)) return false;
    const sd = this.world.signedDistance(out, this._n2);
    this._hitBox = this.world.nearest;
    this._hitN.copy(this._n2);
    if (sd < r) out.addScaledVector(this._n2, r - sd);
    return true;
  }

  // GT IterativeCollisionSphereCast: sweep, then slide a little along the surface.
  _iterativeCast(start, r, move, singleHand, out) {
    const P = this.C.precision;
    if (this._cast(start, move, r, P, this._first)) {
      const box = this._hitBox;
      const slip = box && box.slip != null ? box.slip : (singleHand ? 0.001 : this.C.slideFactor);
      const n = this._n2.copy(this._hitN);
      // Remaining movement past the contact, projected onto the surface, scaled by slip.
      this._proj.addVectors(start, move).sub(this._first);
      this._proj.addScaledVector(n, -this._proj.dot(n)).multiplyScalar(slip);
      const first = this._slideStart.copy(this._first);
      if (this._cast(first, this._proj, r, P * P, out)) return true;
      out.copy(first).add(this._proj);
      if (this.world.signedDistance(out) < r * P * P) out.copy(first);
      return true;
    }
    // Sanity check with a smaller sphere: catches a hand that was already resting on a surface.
    const len = move.length();
    const small = r * P * 0.66;
    const ext = this._proj.copy(move);
    if (len > 1e-9) ext.multiplyScalar((len + r * P * 0.34) / len);
    if (this.world.sweep(start, this._tmp2.addVectors(start, ext), small, this._end, this._n2)) {
      out.copy(start);
      return true;
    }
    return false;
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

  _bodyCollision(input, head) {
    this._toWorld(input.head, head);
    this._collideBody(this._torsoFrom(head, this._tmp2), this.C.torsoRadius, head);
    this._collideBody(this._tmp2.copy(head), this.C.headRadius, head);
    this.rig.updateMatrixWorld();
  }

  // input: { head: Vector3 (rig-local), headQuat: Quaternion (rig-local), hands: [Vector3|null, Vector3|null] }
  update(dt, input) {
    if (this.helpless) return;
    const C = this.C;
    const rig = this.rig, boost = this.boost * (this.slowT > 0 ? 0.45 : 1); this.slowT = Math.max(0, this.slowT - dt);
    const r = C.handRadius;
    this.headQuat.copy(input.headQuat).premultiply(rig.quaternion);
    this.headYaw = this._euler.setFromQuaternion(this.headQuat, 'YXZ').y;
    rig.updateMatrixWorld();
    // Hand orientation follows the controller grip. Without one (desktop), palms face down.
    this._yawQ.setFromAxisAngle(UP, this.headYaw);
    for (const hand of this.hands) {
      const q = input.handQuats?.[hand.index];
      if (q) {
        // Take out the tiny shake of holding still, but follow real movement without any delay.
        if (!hand.aimed) hand.aim.copy(q);
        else hand.aim.slerp(q, Math.min(1, (0.3 + 14 * hand.aim.angleTo(q)) * dt * 72));
        hand.aimed = true;
        hand.quat.copy(hand.aim).premultiply(rig.quaternion);
      }
      else hand.quat.copy(input.point ? this.headQuat : this._yawQ).multiply(PALM_DOWN[hand.index]);
      if (!q) hand.aimed = false;
      const c = input.handCurls?.[hand.index];
      for (let k = 0; k < 3; k++) hand.curl[k] = c ? c[k] : 0;
    }
    const head = this._head;
    const knocked = this.knockT > 0;
    if (knocked) this.knockT -= dt;
    if (!this._started) { this._started = true; this.resetHands(); }

    // 1. Body physics (GT's rigidbody): gravity + velocity, then torso/head collision.
    this.velocity.y = Math.max(this.velocity.y + C.gravity * dt, -C.maxFallSpeed);
    rig.position.addScaledVector(this.velocity, dt);
    rig.updateMatrixWorld();
    this._normalCount = 0;
    this._bodyCollision(input, head);

    // 2. First hand pass: does each hand hit something, and how should the body move?
    const handAt = (hand) => (this.lost(hand.index) ? null : input.hands[hand.index]);
    const gravityNudge = this._move.set(0, 2 * C.gravity * dt * dt, 0);
    const colliding = [false, false];
    for (const hand of this.hands) {
      hand.first.set(0, 0, 0);
      const local = handAt(hand);
      if (!local) { hand.tracked = false; hand.touching = false; hand.needsInit = true; hand.stuck = false; continue; }
      hand.tracked = true;
      const cur = this._currentHand(hand, local, head);
      if (knocked) { hand.touching = false; hand.needsInit = true; hand.stuck = false; continue; }
      if (hand.needsInit) {
        hand.needsInit = false;
        this.world.pushOut(cur, r, this._push);
        hand.pos.copy(cur).add(this._push);
        hand.touching = false;
      }
      if (this._clings(hand, local, cur, dt)) {
        hand.first.subVectors(hand.pos, cur);
        this.velocity.set(0, 0, 0);
        colliding[hand.index] = true;
        continue;
      }
      const dist = this._tmp.subVectors(cur, hand.pos).add(gravityNudge);
      const impact = dist.length() / Math.max(dt, 1e-4);
      if (this._iterativeCast(hand.pos, r, dist, true, this._end)) {
        // Touching: this hand's contact point is the anchor; the body moves to keep it there.
        if (hand.touching) hand.first.subVectors(hand.pos, cur);
        else hand.first.subVectors(this._end, cur);
        hand.normal.copy(this._hitN);
        this.velocity.set(0, 0, 0);
        colliding[hand.index] = true;
        if (!hand.touching && this.onHandContact) this.onHandContact(hand.index, impact, this._end);
      }
    }

    const [L, R] = this.hands;
    const both = (colliding[0] || L.touching) && (colliding[1] || R.touching);
    const movement = this._tmp2.copy(L.first).add(R.first);
    if (both) movement.multiplyScalar(0.5);

    if (boost < 1) movement.clampLength(0, C.maxJumpSpeed * boost * dt); // (heavy or slowed: you can't pull yourself along quickly either)
    // Don't let the head pass through anything.
    if (movement.lengthSq() > 0) {
      const to = this._push.addVectors(head, movement);
      if (this.world.sweep(head, to, C.headRadius * C.precision, this._end, this._n2)) movement.subVectors(this._end, head);
      rig.position.add(movement);
      rig.updateMatrixWorld();
      head.add(movement);
    }

    // 3. Final hand positions (with a little slide when both hands are down).
    for (const hand of this.hands) {
      const local = handAt(hand);
      if (!local) continue;
      const cur = this._currentHand(hand, local, head);
      if (knocked) { hand.pos.copy(cur); continue; }
      if (hand.stuck) { colliding[hand.index] = true; continue; }
      const dist = this._tmp.subVectors(cur, hand.pos);
      if (this._iterativeCast(hand.pos, r, dist, !both, this._end)) {
        hand.pos.copy(this._end);
        colliding[hand.index] = true;
      } else {
        hand.pos.copy(cur);
      }
    }

    // 4. Velocity: average over the last few frames; while touching, fling with it.
    const cur = this.history[this.historyIndex = (this.historyIndex + 1) % this.history.length];
    const oldest = this._tmp.copy(cur);
    cur.subVectors(rig.position, this.lastRigPos).divideScalar(Math.max(dt, 1e-4));
    this.averageVelocity.addScaledVector(oldest.subVectors(cur, oldest), 1 / this.history.length);
    this.lastRigPos.copy(rig.position);
    this.measuredVelocity.copy(this.averageVelocity);

    if (colliding[0] || colliding[1]) {
      const speed = this.averageVelocity.length();
      if (speed > C.velocityLimit) {
        if (speed * C.jumpMultiplier > C.maxJumpSpeed) this.velocity.copy(this.averageVelocity).setLength(C.maxJumpSpeed * boost);
        else this.velocity.copy(this.averageVelocity).multiplyScalar(C.jumpMultiplier * boost);
      }
    }

    // A hand left far behind (e.g. stuck behind a wall) lets go.
    for (const hand of this.hands) {
      const local = handAt(hand);
      if (!local || !colliding[hand.index]) continue;
      const c = this._currentHand(hand, local, head);
      if (c.distanceTo(hand.pos) > C.unStickDistance && !this.world.sweep(head, c, r * C.precision, this._end, this._n2)) {
        hand.pos.copy(c);
        colliding[hand.index] = false; hand.stuck = false;
      }
    }
    if (this.sticky) for (const hand of this.hands) if (colliding[hand.index] && !hand.stuck) this._hold(hand);
    L.touching = colliding[0];
    R.touching = colliding[1];

    // 5. Body collision again after the hands moved it, then ground friction.
    this._bodyCollision(input, head);
    this.grounded = false;
    this.onIce = false;
    for (let i = 0; i < this._normalCount; i++) {
      const n = this._normals[i];
      const into = this.velocity.dot(n);
      if (into < 0) this.velocity.addScaledVector(n, -into);
      if (n.y > 0.6) { this.grounded = true; if (this._normalBoxes[i]?.slip != null) this.onIce = true; }
    }
    if (this.grounded && !L.touching && !R.touching) {
      const k = Math.exp(-(this.onIce ? C.iceFriction : C.groundFriction) * dt);
      this.velocity.x *= k; this.velocity.z *= k;
    }

    // Results for rendering.
    this.headPos.copy(head);
    this._torsoFrom(head, this.torsoPos);
    this._placeHands(dt, input, head);
    if (rig.position.y < C.killY) this.fallen();
  }

  // ---------- Wall Cling (js/ninja.js; for everyone else none of this does anything) ----------
  // A hand on a wall or ceiling stays exactly there, and the body hangs from it, until you pull it off
  // quickly (or far), or push yourself away.
  _clings(hand, local, cur, dt) {
    if (!this.sticky) { hand.stuck = false; hand.free = 0; return false; }
    const K = this.C.ninja.cling, n = hand.normal;
    // How fast the real hand moves away from the wall, in the room you're standing in
    const v = this._tmp.subVectors(local, hand.was).divideScalar(Math.max(dt, 1e-3)).applyQuaternion(this.rig.quaternion).dot(n);
    hand.was.copy(local); hand.free = Math.max(0, hand.free - dt);
    if (!hand.stuck) { hand.lift = 0; return false; }
    hand.lift += (v - hand.lift) * 0.6;
    if (hand.lift > K.flick || this._tmp.subVectors(cur, hand.pos).dot(n) > K.pull || this.averageVelocity.dot(n) > K.push || this.world.signedDistance(hand.pos) > this.C.handRadius + 0.05) {
      hand.stuck = false; hand.free = K.again; hand.touching = false;
      return false;
    }
    return true;
  }

  _hold(hand) {
    if (hand.free > 0 || this.averageVelocity.dot(hand.normal) > this.C.ninja.cling.push || this.world.signedDistance(hand.pos, this._n2) > this.C.handRadius + 0.03) return;
    const b = this.world.nearest;
    if (this._n2.y > 0.6 || !(b?.breakable || b?.slip != null || b === this.world.ground)) return; // (not the floor, nor the computer's keys)
    hand.stuck = true; hand.lift = 0; hand.normal.copy(this._n2);
  }

  // Where the hands are drawn. Purely for looks: movement only uses hand.pos.
  _placeHands(dt, input, head) {
    for (const hand of this.hands) {
      const local = input.hands[hand.index];
      if (!local) {
        hand.slack.set(0, 0, 0); hand.lay = 0;
        if (this.lost(hand.index)) hand.view.set(hand.index ? 0.3 : -0.3, -0.4, -0.05).applyQuaternion(this._yawQ).add(head); // (the stump hangs down)
        continue;
      }
      // In the air, exactly at the controller (the body may have been nudged since hand.pos was
      // worked out). On a surface, where it's held; on letting go it glides back instead of jumping.
      const at = this._currentHand(hand, local, head);
      if (hand.touching) hand.slack.subVectors(hand.pos, at);
      else hand.slack.multiplyScalar(Math.exp(-30 * dt));
      hand.view.copy(at).add(hand.slack);
      // Touching: tip the hand so the fingers lie along the surface instead of poking into it.
      hand.lay += ((hand.touching ? 1 : 0) - hand.lay) * (1 - Math.exp(-18 * dt));
      if (hand.lay > 0.01) {
        const f = this._tmp.set(0, 0, -1).applyQuaternion(hand.quat), into = f.dot(hand.normal);
        if (into < 0 && into > -0.97) {
          const flat = this._tmp2.copy(f).addScaledVector(hand.normal, -into).normalize();
          this._layQ.setFromUnitVectors(f, flat);
          hand.quat.premultiply(this._noQ.identity().slerp(this._layQ, hand.lay));
        }
      }
      hand.view.add(this._tmp.set(0, 0, KNUCKLES_TO_HAND * this.size).applyQuaternion(hand.quat));
    }
  }
}
