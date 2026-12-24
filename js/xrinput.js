import * as THREE from 'three';
import { CONFIG } from './config.js?v=261224.0303.7d95';

// Reads the headset and controllers: head and hand poses, finger curls, turning and buttons.

// Hand collider sits slightly forward of the grip, roughly at the knuckles.
const HAND_OFFSET = new THREE.Vector3(0, -0.01, -0.05);

export class XRInput {
  // actions: { turn(radians), doubleA(), menu() }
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
    this.busy = false;            // in the menu: the sticks and buttons do nothing in the game
    this.triggers = [0, 0];       // how far they're pulled, also while busy
    this.hush = [false, false];   // a trigger that hasn't been let go since the menu closed
    this._pointers = [0, 1].map(() => ({ position: null, quaternion: null, trigger: 0 }));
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
    this.stick.fill(0); this.thumbs.fill(false);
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

  // For the menu: where the controllers point, in the player's space.
  get pointers() {
    return this._pointers.map((p, s) => {
      const aim = this._aims[s];
      if (!this._grips[s]?.visible || !aim?.visible) return null;
      p.position = aim.position; p.quaternion = aim.quaternion; p.trigger = this.triggers[s];
      return p;
    });
  }

  _buttons(s, dt) {
    const gp = this._sources[s]?.gamepad;
    if (!gp) return;
    if (s === 0) { this.stick[0] = gp.axes[2] ?? 0; this.stick[1] = gp.axes[3] ?? 0; }
    if (s === 1 && !this.busy) this._turn(gp.axes[2] ?? 0, dt);

    const b = gp.buttons, held = this._held[s];
    const pressed = (i) => b[i]?.pressed && !held[i];
    // The three lines on the left controller: the menu. Some headsets keep that button to themselves, so Y, just above it, does the same.
    if (s === 0 && (pressed(7) || pressed(5))) this.actions.menu();
    if (s === 0) this.healHeld = !!b[3]?.pressed; // the left stick clicked in: heals (js/regrow.js)
    this.thumbs[s] = !!b[4]?.pressed;
    if (s === 1 && pressed(4) && !this.thumbs[0] && !this.busy) { // A twice, quickly (not together with X)
      const now = performance.now();
      if (now - this._lastA < 450) { this._lastA = -1e9; this.actions.doubleA(); } else this._lastA = now;
    }
    this.domainHands[s] = !!b[4]?.pressed && (b[1]?.value ?? 0) > 0.7;
    for (let i = 0; i < b.length; i++) held[i] = b[i].pressed;

    // Fingers: trigger curls the index finger, grip the middle, a thumb on the buttons the thumb.
    const touched = (i) => !!(b[i]?.touched || b[i]?.pressed);
    const c = this.handCurls[s];
    const pull = this.triggers[s] = b[0]?.value ?? 0;
    if (pull < 0.3 && !this.busy) this.hush[s] = false;
    c[0] = this.hush[s] ? 0 : pull;
    c[1] = b[1]?.value ?? 0;
    c[2] = touched(3) || touched(4) || touched(5) ? 1 : 0;
    if (this.busy) { this.stick.fill(0); this.thumbs[s] = this.domainHands[s] = this.healHeld = false; }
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
