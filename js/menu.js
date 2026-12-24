import * as THREE from 'three';

// The menu: everything goes black, with only the computer's screen in front of you. You point at its
// buttons with a controller and pull the trigger. The game goes on meanwhile; your gorilla just stands there.
// Everything here is in the player's own space (like the controllers), so it stays put when your body is moved.

const W = 1.6, H = 0.9;                 // the screen, in meters
const KW = 1.3, KPX = 1000, KPY = 400;  // the keyboard: meters, and its picture's size
const ROWS = [[...'1234567890'], [...'QWERTYUIOP'], [...'ASDFGHJKL', 'DEL'], [...'ZXCVBNM', 'ENTER']];

export const keySpots = [];
ROWS.forEach((row, r) => row.forEach((label, i) => {
  const wide = label === 'ENTER';
  keySpots.push({ label, x: i * 100 + 6, y: r * 100 + 6, w: wide ? 288 : 88, h: 88 });
}));

function keyboardPicture() {
  const c = document.createElement('canvas');
  c.width = KPX; c.height = KPY;
  const g = c.getContext('2d');
  g.fillStyle = '#10161f'; g.fillRect(0, 0, KPX, KPY);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of keySpots) {
    g.fillStyle = k.label.length > 1 ? '#3a6ea5' : '#2a2f3a';
    g.beginPath(); g.roundRect(k.x, k.y, k.w, k.h, 14); g.fill();
    g.fillStyle = '#fff'; g.font = `bold ${k.label.length > 1 ? 32 : 46}px system-ui, sans-serif`;
    g.fillText(k.label, k.x + k.w / 2, k.y + k.h / 2 + 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

export class Menu {
  // api: { pulse(hand, strength, ms), click(), changed(on) }
  constructor(rig, computer, api) {
    this.rig = rig; this.computer = computer; this.api = api;
    this.on = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; // = the player's space
    this.scene.add(this.root, new THREE.HemisphereLight(0xffffff, 0x445566, 3));
    this.stand = new THREE.Group(); this.root.add(this.stand);

    const panel = (w, h, tex, px, py) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      this.stand.add(mesh);
      return { mesh, w, h, px, py };
    };
    this.screen = panel(W, H, computer.tex, computer.canvas.width, computer.canvas.height);
    this.keys = panel(KW, KW * KPY / KPX, keyboardPicture(), KPX, KPY);
    this.screen.mesh.position.set(0, 0.12, -1.5);
    this.keys.mesh.position.set(0, -0.6, -1.3); this.keys.mesh.rotation.x = -0.6;
    computer.onExit = () => this.close();

    this.hands = [0, 1].map(() => {
      const body = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.07, 4, 12), new THREE.MeshLambertMaterial({ color: 0xcfd6de }));
      grip.rotation.x = 1.0; grip.position.set(0, -0.025, 0.045);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.024, 0.022, 20), grip.material);
      face.rotation.x = 0.35;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.75 }));
      body.add(grip, face, beam); this.root.add(body);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.009, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
      dot.renderOrder = 3; this.root.add(dot);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
      glow.renderOrder = 2; this.stand.add(glow);
      return { body, beam, dot, glow, down: true, spot: null };
    });
    this._rest = [new THREE.Vector3(), new THREE.Vector3()];
    this._still = { head: null, headQuat: null, hands: this._rest, handQuats: [null, null], handCurls: [[0, 0, 0], [0, 0, 0]] };
    this._m = new THREE.Matrix4(); this._o = new THREE.Vector3(); this._d = new THREE.Vector3();
    this._e = new THREE.Euler();
  }

  toggle(input) { if (this.on) this.close(); else this.open(input); }

  // It appears where you're looking, upright.
  open(input) {
    if (this.on) return;
    this.on = true;
    this._yaw = this._e.setFromQuaternion(input.headQuat, 'YXZ').y;
    this.stand.position.copy(input.head);
    this.stand.rotation.y = this._yaw;
    for (const h of this.hands) { h.down = true; h.spot = null; } // (a trigger that's still held doesn't click)
    this.computer.setMenu(true);
    this.api.changed(true);
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this.computer.setMenu(false);
    this.api.changed(false);
  }

  // What your gorilla does meanwhile: it looks where you look, with its hands still and open in front of it.
  still(input) {
    const s = this._still;
    s.head = input.head; s.headQuat = input.headQuat;
    for (let i = 0; i < 2; i++) this._rest[i].set(i ? 0.28 : -0.28, -0.2, -0.2).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this._yaw).add(input.head);
    return s;
  }

  // Once a frame while it's open. pointers: per hand null, or { position, quaternion, trigger: 0-1 }
  update(pointers) {
    this.rig.updateMatrixWorld(); // (moved since? then the picture would shake)
    this.root.matrix.copy(this.rig.matrixWorld);
    this.keys.mesh.visible = this.computer.typing;
    this.root.updateMatrixWorld(true);
    for (let i = 0; i < 2 && this.on; i++) {
      const h = this.hands[i], p = pointers[i];
      h.body.visible = !!p; h.dot.visible = h.glow.visible = false;
      if (!p) { h.spot = null; h.down = true; continue; }
      h.body.position.copy(p.position); h.body.quaternion.copy(p.quaternion);
      const hit = this._aim(p);
      h.beam.scale.z = hit ? hit.far : 3;
      if (hit) { h.dot.visible = true; h.dot.position.copy(p.position).addScaledVector(this._d.set(0, 0, -1).applyQuaternion(p.quaternion), hit.far - 0.004); h.dot.quaternion.copy(this.stand.quaternion).multiply(hit.panel.mesh.quaternion); }
      const spot = hit?.spot ?? null, name = spot && (spot.id ?? spot.label);
      if (spot) {
        const { mesh, w, h: high, px, py } = hit.panel;
        h.glow.visible = true;
        h.glow.scale.set(spot.w / px * w, spot.h / py * high, 1);
        h.glow.quaternion.copy(mesh.quaternion);
        h.glow.position.set(((spot.x + spot.w / 2) / px - 0.5) * w, (0.5 - (spot.y + spot.h / 2) / py) * high, 0.004).applyQuaternion(mesh.quaternion).add(mesh.position);
        if (name !== h.spot) this.api.pulse(i, 0.12, 10);
      }
      h.spot = name;
      const was = h.down;
      h.down = p.trigger > (was ? 0.35 : 0.6);
      h.beam.material.opacity = h.down ? 1 : 0.6;
      if (h.down && !was && spot) {
        this.api.pulse(i, 0.5, 25); this.api.click();
        if (spot.run) { spot.run(hit.x); this.computer.dirty = true; } else this.computer.press(spot.label);
      }
    }
  }

  // The nearest panel a controller points at, and the button there.
  _aim(p) {
    let best = null;
    for (const panel of [this.screen, this.keys]) {
      if (!panel.mesh.visible) continue;
      this._m.copy(this.root.matrix).invert().multiply(panel.mesh.matrixWorld).invert();
      const o = this._o.copy(p.position).applyMatrix4(this._m), d = this._d.set(0, 0, -1).applyQuaternion(p.quaternion).transformDirection(this._m);
      if (o.z <= 0 || d.z >= -1e-3) continue;
      const far = -o.z / d.z, x = ((o.x + d.x * far) / panel.w + 0.5) * panel.px, y = (0.5 - (o.y + d.y * far) / panel.h) * panel.py;
      if (x < 0 || y < 0 || x > panel.px || y > panel.py || (best && best.far < far)) continue;
      const spots = panel === this.screen ? this.computer.spots : keySpots;
      best = { panel, far, x, spot: spots.find((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) };
    }
    return best;
  }
}
