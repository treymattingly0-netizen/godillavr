import * as THREE from 'three';

// The log that's left where a ninja vanished (js/ninja.js): it drops out of the smoke, tumbles, lies
// there for a while and goes up in a puff. Only for looks: nobody can stand on it.

const V = () => new THREE.Vector3(), R = Math.random, LONG = 0.78, THICK = 0.13, STAY = 7, STEP = 1 / 120;

function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}
let LOG = null;
function parts() {
  if (LOG) return LOG;
  const bark = paint(256, 256, (g, w, h) => {
    g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { // long furrows
      const x = R() * w, y = R() * h, l = 20 + R() * 90;
      g.strokeStyle = ['#3a2413', '#4b301b', '#8a633d', '#2c1a0d'][i % 4]; g.globalAlpha = 0.35 + R() * 0.5; g.lineWidth = 1 + R() * 4;
      for (const o of [-w, 0, w]) { g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + o + (R() - 0.5) * 16, y + l / 2, x + o + (R() - 0.5) * 8, y + l); g.stroke(); }
    }
  });
  const rings = paint(256, 256, (g, w) => { // the sawn ends
    g.fillStyle = '#3f2815'; g.fillRect(0, 0, w, w);
    for (let r = 114, i = 0; r > 3; r -= 5 + R() * 5, i++) { g.fillStyle = i % 2 ? '#c4935a' : '#e2bb82'; g.beginPath(); for (let a = 0; a < 6.3; a += 0.2) g.lineTo(w / 2 + Math.cos(a) * (r + 2 * Math.sin(a * 3 + i)), w / 2 + Math.sin(a) * (r + 2 * Math.cos(a * 2 + i))); g.fill(); }
    g.strokeStyle = '#7a5229'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + R(); g.beginPath(); g.moveTo(w / 2, w / 2); g.lineTo(w / 2 + Math.cos(a) * 95, w / 2 + Math.sin(a) * 95); g.stroke(); }
  });
  const side = new THREE.MeshStandardMaterial({ map: bark, roughness: 1, flatShading: true }), end = new THREE.MeshStandardMaterial({ map: rings, roughness: 0.9 });
  const trunk = new THREE.CylinderGeometry(THICK, THICK * 1.06, LONG, 14, 5), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.05 * Math.sin(a * 3 + p.getY(i) * 6) + 0.03 * Math.sin(a * 5 - p.getY(i) * 11); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  trunk.computeVertexNormals();
  const stub = new THREE.CylinderGeometry(0.032, 0.046, 0.12, 8).translate(0, 0.06, 0).rotateZ(-1).translate(THICK * 0.8, 0.12, 0); // where a branch was sawn off
  return LOG = { trunk, stub, mats: [side, end, end] };
}

export function logMesh() {
  const { trunk, stub, mats } = parts(), g = new THREE.Group();
  for (const geo of [trunk, stub]) { const m = new THREE.Mesh(geo, mats); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

export class Log {
  // onEvent('hit' | 'gone', at)
  constructor(scene, world, at, onEvent) {
    Object.assign(this, { scene, world, onEvent });
    const a = R() * 6.283, lean = 0.35, half = LONG / 2 - THICK;
    this.up = V().set(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(); // it stands nearly upright, as the gorilla did, then topples
    this.ends = [1, -1].map((s) => { const p = V().copy(at).addScaledVector(this.up, s * half); p.y += 0.12; const push = V().set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(s * 0.7 * STEP); return { p, was: p.clone().sub(push) }; });
    this.half = half; this.t = 0; this.rest = 0; this.hits = 0; this.spin = R() * 6.283;
    this.mesh = logMesh(); scene.add(this.mesh);
    this._n = V(); this._d = V(); this._q = new THREE.Quaternion();
    this._place(1);
  }

  _step() {
    const [a, b] = this.ends, n = this._n, d = this._d;
    for (const e of this.ends) {
      d.subVectors(e.p, e.was).multiplyScalar(0.999); e.was.copy(e.p); e.p.add(d); e.p.y -= 9.8 * STEP * STEP;
    }
    for (let k = 0; k < 3; k++) {
      d.subVectors(a.p, b.p); const l = d.length() || 1; d.multiplyScalar((l - this.half * 2) / l / 2); a.p.sub(d); b.p.add(d); // a stiff stick
      for (const e of this.ends) {
        const s = this.world.signedDistance(e.p, n);
        if (s >= THICK) continue;
        const v = d.subVectors(e.p, e.was), into = v.dot(n);
        e.p.addScaledVector(n, THICK - s);
        if (into < 0) { // bounces a little, and drags along the ground
          if (into < -0.9 * STEP && this.hits < 4) { this.hits++; this.onEvent('hit', e.p); }
          v.addScaledVector(n, -into).multiplyScalar(0.9).addScaledVector(n, into < -0.5 * STEP ? -into * 0.28 : 0);
        } else v.multiplyScalar(0.97);
        e.was.copy(e.p).sub(v);
      }
    }
  }

  _place(size) {
    const [a, b] = this.ends;
    this.mesh.position.addVectors(a.p, b.p).multiplyScalar(0.5);
    this.mesh.quaternion.setFromUnitVectors(UP, this._d.subVectors(a.p, b.p).normalize()).multiply(this._q.setFromAxisAngle(UP, this.spin));
    this.mesh.scale.setScalar(size);
  }

  // In someone's hand (js/hold.js)
  carry(pos, quat) {
    this.mesh.position.copy(pos); this.mesh.quaternion.copy(quat); this.mesh.scale.setScalar(1);
    this._d.copy(UP).applyQuaternion(quat);
    this.ends.forEach((e, i) => { e.p.copy(pos).addScaledVector(this._d, (i ? -1 : 1) * this.half); e.was.copy(e.p); });
    const q = this._q.setFromUnitVectors(UP, this._d).invert().multiply(quat); this.spin = 2 * Math.atan2(q.y, q.w);
  }
  toss(v, w) {
    this.held = false; this.t = Math.min(this.t, 1); this.rest = 0; this.hits = Math.min(this.hits, 2);
    for (const e of this.ends) e.was.copy(e.p).addScaledVector(this._d.copy(w).cross(this._n.subVectors(e.p, this.mesh.position)).add(v), -STEP);
  }

  // false when it's gone
  update(dt) {
    if (this.held) return true;
    const from = this.t; this.t += dt;
    if (this.rest < 0.6) { // (it stops working once it lies still)
      this.left = Math.min(0.1, (this.left ?? 0) + dt);
      const was = this._was ??= V(); was.copy(this.ends[0].p);
      for (; this.left >= STEP; this.left -= STEP) this._step();
      this.rest = from > 1 && was.distanceTo(this.ends[0].p) < 0.1 * dt ? this.rest + dt : 0;
    }
    if (from < STAY && this.t >= STAY) this.onEvent('gone', this.mesh.position);
    const k = (this.t - STAY) / 0.25;
    if (k >= 1 || this.ends[0].p.y < -40) { this.dispose(); return false; }
    this._place(k > 0 ? 1 - k : 1);
    return true;
  }

  dispose() { this.scene.remove(this.mesh); }
}
const UP = new THREE.Vector3(0, 1, 0);
