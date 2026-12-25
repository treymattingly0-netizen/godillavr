import * as THREE from 'three';
import { CONFIG } from './config.js?v=261225.0101.b26f';

// Desktop test mode (no headset). Mouse looks around; keys drive scripted arm swings
// that feed the SAME hand physics as VR, so you can test movement on a computer.
//   W/A/S/D  run with alternating hand strokes
//   Space    slam both hands down to jump
//   Z / X / F  hold to charge Blue / Red / Hollow Purple, let go to fire (while available); as King of Capuchins Z / X slash, F is the barrage; as One Hit Kill Z / X are your fists
//   As Super Saiyan Gorilla hold F, then let go, for the Kamehameha, T teleports, H flies (W/A/S/D steer)
//   As Slingshot Simian Z / X punch when let go, hold T for the slingshot, hold F to blow up a fist; then hold X to lift it and let go to smash
//   As Shadow Ninja Gorilla hold Z or X for the Spiral Orb and F to circle the other hand around it; Z + X together is the Smoke Bomb
//   With a stand hold Z or X for the rush and T for Time Stop or 52 Pickup; F throws a card (Four of a Kind)
//   B        hold to heal (js/regrow.js)
//   G        hold for the domain expansion
//   Q / E    press left / right hand into the ground and hold
export class DesktopSim {
  constructor(dom) {
    this.dom = dom;
    this.yaw = 0;
    this.pitch = -0.35;
    this.keys = new Set();
    this.phase = 0;
    this.slamT = -1;
    this.headLocal = new THREE.Vector3(0, 1.5, 0);
    this.headQuat = new THREE.Quaternion();
    this.hands = [new THREE.Vector3(), new THREE.Vector3()];
    this._goal = new THREE.Vector3();
    this._started = false;
    this.fists = false; // close the whole hand (One Hit Kill)
    this.raise = false; // F holds the right fist to your mouth instead (Slingshot Simian)
    this.ninja = false; // F circles the other hand around the ball (Shadow Ninja Gorilla)
    this.stand = false; // F is the right trigger (js/stands.js)
    this.orb = -1;      // the hand holding the ball
    this.round = 0;
    this.club = -1;     // the hand that's blown up: Z / X lift it
    this.curls = [[0, 0, 0], [0, 0, 0]];

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { if (this.slamT < 0) this.slamT = 0; e.preventDefault(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Switching windows while holding a key: we'd never see it released, and would keep running.
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('click', () => {
      // (Refused, harmlessly, when clicking right after pressing Esc.)
      try { dom.requestPointerLock?.()?.catch?.(() => {}); } catch {}
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * 0.0025;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch - e.movementY * 0.0025));
    });
  }

  // Which way the arrow of W/A/S/D points, like a thumbstick: right, back
  get stick() { const k = this.keys, on = (c) => (k.has(c) ? 1 : 0); return [on('KeyD') - on('KeyA'), on('KeyS') - on('KeyW')]; }

  update(dt) {
    const k = this.keys;
    const dir = new THREE.Vector2(
      (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0),
    );
    const moving = dir.lengthSq() > 0;
    if (moving) { dir.normalize(); this.phase = (this.phase + dt * 2.2) % 1; }

    this.headQuat.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);

    let slamY = null;
    if (this.slamT >= 0) {
      this.slamT += dt;
      const t = this.slamT;
      const g = -(CONFIG.torsoOffset + CONFIG.torsoRadius) + CONFIG.handRadius;
      if (t < 0.12) slamY = g + 0.15 - (t / 0.12) * 0.6;  // fast push down through the ground
      else if (t < 0.25) slamY = g + 0.25;                // whip up and let go
      else { slamY = null; this.slamT = -1; }
    }

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      // Hand height (relative to the head) at which it just touches the ground when the torso rests on it.
      const g = -(CONFIG.torsoOffset + CONFIG.torsoRadius) + CONFIG.handRadius;
      let x = side * 0.2, y = g + 0.2, z = -0.25;  // resting: hands in front, raised

      if (moving) {
        // Stroke: plant forward, drag back along the ground, lift, swing forward in the air.
        const p = (this.phase + i * 0.5) % 1;
        let s;
        if (p < 0.5) { const t = p / 0.5; s = 0.4 - 0.65 * t; y = g - 0.03; }
        else { const t = (p - 0.5) / 0.5; s = -0.25 + 0.65 * t; y = g - 0.03 + 0.3 * Math.sin(Math.PI * t); }
        x += dir.x * s;
        z += dir.y * s;
      }
      if ((i === 0 && k.has('KeyQ')) || (i === 1 && k.has('KeyE'))) y = g - 0.15;
      if (slamY !== null) y = slamY;
      this.curls[i][1] = k.has('KeyF') && !this.ninja && !this.stand || k.has(i ? 'KeyX' : 'KeyZ') ? 1 : 0;
      this.curls[i][0] = this.fists ? this.curls[i][1] : this.stand && i && k.has('KeyF') ? 1 : 0;
      this.curls[i][2] = i === 1 && k.has('KeyG') ? 1 : 0;
      if (this.orb >= 0) {
        const s = this.orb ? 1 : -1;
        if (i === this.orb) { x = s * 0.2; y = -0.2; z = -0.5; }
        else if (k.has('KeyF')) { this.round += dt * 12; x = s * 0.2 + 0.2 * Math.cos(this.round); y = -0.3 + 0.2 * Math.sin(this.round); z = -0.5; }
      } else if (i === this.club) { if (k.has(i ? 'KeyX' : 'KeyZ')) { x = side * 0.25; y = 0.35; z = -0.15; } else { x = side * 0.15; y = -0.3; z = -0.5; } } else if (k.has('KeyF') && this.raise) { if (i) { x = 0.03; y = -0.09; z = -0.2; } } else if (k.has('KeyF') && !this.ninja && !this.stand) { x = side * 0.09; y = -0.2; z = -0.45; }

      // Real hands move smoothly; ease toward the scripted pose so they never teleport.
      this._goal.set(x, y, z).applyQuaternion(yawQ).add(this.headLocal);
      if (!this._started) this.hands[i].copy(this._goal);
      else this.hands[i].lerp(this._goal, 1 - Math.exp(-30 * dt));
    }

    this._started = true;
    return { head: this.headLocal, headQuat: this.headQuat, hands: this.hands, handCurls: this.curls, point: true }; // (point: the hands point where you look)
  }
}
