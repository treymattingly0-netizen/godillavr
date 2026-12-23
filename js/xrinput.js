import * as THREE from 'three';
import { CONFIG } from './config.js?v=261223.0509.4489';

// Reads the headset and controllers: head and hand poses, finger curls, turning and buttons.

// Hand collider sits slightly forward of the grip, roughly at the knuckles.
const HAND_OFFSET = new THREE.Vector3(0, -0.01, -0.05);

export class XRInput {
  // actions: { turn(radians), toggleMute(), doubleA() }
  // settings: { turnMode: 'snap' | 'smooth' | 'off' }
  constructor(renderer, rig, actions, settings) {
    this.renderer = renderer;
    this.actions = actions;
    this.settings = settings;
    // What Player.update reads.
    this.head = new THREE.Vector3();
    this.headQuat = new THREE.Quaternion();
    this.hands = [null, null];
    this.handQuats = [null, null]; // which way each hand points (only for drawing)
    this.domainHands = [false, false]; // X / A + grip on that hand
    this.healHeld = false;        // left stick clicked in, and held
    this.stick = [0, 0];          // left thumbstick: right, back
    this.thumbs = [false, false]; // X, A down
    this.respawnHeld = false;     // B or Y down
    this._lastA = -1e9;
    this.handCurls = [[0, 0, 0], [0, 0, 0]]; // index, middle, thumb

    // [0] = left hand, [1] = right hand (mapped by handedness, not by index).
    this._grips = [null, null];
    this._aims = [null, null];
    this._sources = [null, null];
    this._handLocal = [new THREE.Vector3(), new THREE.Vector3()];
    this._held = [[], []]; // buttons that were down last frame
    this._turnReady = true;
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      rig.add(grip);
      const aim = renderer.xr.getController(i);
      grip.addEventListener('connected', (e) => {
        const side = e.data.handedness === 'left' ? 0 : e.data.handedness === 'right' ? 1 : null;
        if (side === null) return;
        this._grips[side] = grip; this._aims[side] = aim; this._sources[side] = e.data;
      });
      grip.addEventListener('disconnected', () => {
        for (let s = 0; s < 2; s++) if (this._grips[s] === grip) { this._grips[s] = null; this._sources[s] = null; }
      });
    }
  }

  // Call once per XR frame.
  read(frame, dt) {
    this.respawnHeld = false; this.stick.fill(0); this.thumbs.fill(false);
    for (let s = 0; s < 2; s++) this._buttons(s, dt);
    const pose = frame.getViewerPose(this.renderer.xr.getReferenceSpace());
    if (pose) {
      const p = pose.transform.position, o = pose.transform.orientation;
      this.head.set(p.x, p.y, p.z);
      this.headQuat.set(o.x, o.y, o.z, o.w);
    }
    for (let s = 0; s < 2; s++) {
      const g = this._grips[s];
      if (g && g.visible) {
        this.hands[s] = this._handLocal[s].copy(HAND_OFFSET).applyQuaternion(g.quaternion).add(g.position);
        // Quest's grip pose is tilted 45 degrees up from where you point. Hands are drawn along the
        // pointing direction, which is how your index finger really lies on the trigger.
        this.handQuats[s] = this._aims[s].visible ? this._aims[s].quaternion : g.quaternion;
      } else this.hands[s] = this.handQuats[s] = null;
    }
    return this;
  }

  _buttons(s, dt) {
    const gp = this._sources[s]?.gamepad;
    if (!gp) return;
    if (s === 0) { this.stick[0] = gp.axes[2] ?? 0; this.stick[1] = gp.axes[3] ?? 0; }
    if (s === 1) this._turn(gp.axes[2] ?? 0, dt);

    const b = gp.buttons, held = this._held[s];
    const pressed = (i) => b[i]?.pressed && !held[i];
    // Thumbstick click: mutes. The left one heals while it's held (js/regrow.js), so there only a short click mutes.
    if (s === 0) {
      const now = performance.now();
      if (b[3]?.pressed) { if (!held[3]) this._stickAt = now; this.healHeld = now - this._stickAt > 350; } else { if (held[3] && !this.healHeld) this.actions.toggleMute(); this.healHeld = false; }
    } else if (pressed(3)) this.actions.toggleMute();
    this.thumbs[s] = !!b[4]?.pressed;
    if (s === 1 && pressed(4) && !this.thumbs[0]) { // A twice, quickly (with X it's the Kamehameha)
      const now = performance.now();
      if (now - this._lastA < 450) { this._lastA = -1e9; this.actions.doubleA(); } else this._lastA = now;
    }
    this.domainHands[s] = !!b[4]?.pressed && (b[1]?.value ?? 0) > 0.7;
    this.respawnHeld ||= !!b[5]?.pressed;       // B / Y (see js/main.js: it has to be held)
    for (let i = 0; i < b.length; i++) held[i] = b[i].pressed;

    // Fingers: trigger curls the index finger, grip the middle, a thumb on the buttons the thumb.
    const touched = (i) => !!(b[i]?.touched || b[i]?.pressed);
    const c = this.handCurls[s];
    c[0] = b[0]?.value ?? 0;
    c[1] = b[1]?.value ?? 0;
    c[2] = touched(3) || touched(4) || touched(5) ? 1 : 0;
  }

  _turn(x, dt) {
    const mode = this.settings.turnMode, a = Math.abs(x);
    if (mode === 'snap') {
      if (a > 0.7 && this._turnReady) { this.actions.turn(-Math.sign(x) * THREE.MathUtils.degToRad(CONFIG.snapTurnDegrees)); this._turnReady = false; }
      if (a < 0.3) this._turnReady = true;
    } else if (mode === 'smooth' && a > 0.15) {
      this.actions.turn(-Math.sign(x) * ((a - 0.15) / 0.85) * THREE.MathUtils.degToRad(CONFIG.smoothTurnSpeed) * dt);
    }
  }

  // Buzz a controller. strength 0-1.
  pulse(hand, strength, ms) {
    const gp = this._sources[hand]?.gamepad;
    const act = gp?.hapticActuators?.[0];
    if (act?.pulse) act.pulse(strength, ms);
    else if (gp?.vibrationActuator?.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength });
  }
}
