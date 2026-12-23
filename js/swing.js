import * as THREE from 'three';
import { CONFIG } from './config.js?v=261223.0818.4ce6';

// Notices punches: a fist that goes quickly away from you, starting from a hand that was held still.
// Hands are looked at in the play space, so running doesn't count as punching.
const P = CONFIG.hero.punch, V = () => new THREE.Vector3();

export class PunchSwing {
  constructor(player) {
    this.player = player;
    this.hands = [0, 1].map(() => ({ last: V(), v: V(), path: V(), peak: 0, ready: false, known: false, still: 0 }));
    this._q = V();
  }

  // Did hand i just punch? Call every frame. armed: is it a fist that may punch? Leaves the direction in `way`.
  update(i, dt, input, armed, way) {
    const s = this.hands[i], local = input.hands[i], h = this.player.hands[i];
    if (!local) { s.known = false; return false; }
    if (s.known) s.v.subVectors(local, s.last).divideScalar(Math.max(dt, 1e-3));
    s.last.copy(local);
    if (!s.known) { s.known = true; return false; }
    const speed = s.v.length(), begun = s.ready && s.path.length() > P.swing * 0.6 && s.peak > P.fast;
    s.still = speed < P.slow ? s.still + dt : 0; // (one slow frame can be a late tracking update)
    if (s.still > 0 && s.still < 0.03 && !h.touching) return false;
    if (s.still || (h.touching && !begun)) { s.ready = !h.touching && speed < P.slow; s.path.set(0, 0, 0); s.peak = 0; if (!begun || !h.touching) return false; }
    else { s.path.addScaledVector(s.v, dt); s.peak = Math.max(s.peak, speed); }
    if (!armed || !s.ready) return false;
    // (a fist that meets the ground counts a little early)
    if (s.peak < P.fast || s.path.length() < P.swing * (h.touching ? 0.6 : 1)) return false;
    way.copy(s.path).normalize();
    // Away from you: pulling your arm back isn't a punch.
    const out = this._q.copy(local).sub(input.head); out.y += 0.25;
    if (way.dot(out.normalize()) < 0.25) return false;
    s.ready = false;
    way.addScaledVector(this._q.set(0, 0, -1).applyQuaternion(input.headQuat), 0.45).normalize().applyQuaternion(this.player.rig.quaternion);
    return true;
  }
}
