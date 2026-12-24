import * as THREE from 'three';

// What things are made of: how they sound (see TOUCH in sfx.js) and how your fingers glow on them.
export const SURFACES = { grass: 0x5dff6a, wood: 0xffa63d, ice: 0x59c8ff, metal: 0xd9b3ff };

// Everything beyond this z is the lobby (js/lobby.js). Its boxes are kept apart: moving there costs nothing on the map and
// the other way around, and whatever breaks blocks only knows those on the map.
export const HALL = 200;

// Static world made of axis-aligned boxes. Every visible box is also a collider.
export class World {
  constructor(scene) {
    this.scene = scene;
    this.boxes = []; // THREE.Box3
    this.hall = [];  // the lobby's
    this._tmp = new THREE.Vector3();
    this._pos = new THREE.Vector3(); this._n = new THREE.Vector3(); this._push = new THREE.Vector3();
    this._prev = new THREE.Vector3(); this._cur = new THREE.Vector3(); this._mid = new THREE.Vector3();
    this._res = { count: 0, normals: Array.from({ length: 16 }, () => new THREE.Vector3()), boxes: new Array(16) };
    this.nearest = null;
    this.ground = null; // the box you run on ...
    this.pits = [];     // ... and holes in it: { x, z, h, R }, each a ball (or trench) cut out of it (see ruin.js)
  }

  // slip: how much a hand slides on this surface (0-1, like Gorilla Tag's Surface.slipPercentage).
  // Leave it null for normal surfaces; set it to make ice.
  addBox(center, size, material, { receiveShadow = true, castShadow = true, slip = null, surface = 'wood', breakable = false } = {}) {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(center[0], center[1], center[2]);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    this.scene.add(mesh);
    const box = new THREE.Box3(
      new THREE.Vector3(center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2),
      new THREE.Vector3(center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2),
    );
    box.slip = slip;
    box.surface = surface; box.mesh = mesh; box.breakable = breakable;
    (center[2] > HALL ? this.hall : this.boxes).push(box);
    return mesh;
  }

  // Signed distance from point p to one box (negative inside). Optionally writes the outward normal.
  static boxDistance(p, box, outNormal) {
    const min = box.min, max = box.max;
    const cx = Math.min(Math.max(p.x, min.x), max.x);
    const cy = Math.min(Math.max(p.y, min.y), max.y);
    const cz = Math.min(Math.max(p.z, min.z), max.z);
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2);
      if (outNormal) outNormal.set(dx / d, dy / d, dz / d);
      return d;
    }
    // Inside: distance to the nearest face
    let best = p.x - min.x, nx = -1, ny = 0, nz = 0, f;
    if ((f = max.x - p.x) < best) { best = f; nx = 1; ny = 0; nz = 0; }
    if ((f = p.y - min.y) < best) { best = f; nx = 0; ny = -1; nz = 0; }
    if ((f = max.y - p.y) < best) { best = f; nx = 0; ny = 1; nz = 0; }
    if ((f = p.z - min.z) < best) { best = f; nx = 0; ny = 0; nz = -1; }
    if ((f = max.z - p.z) < best) { best = f; nx = 0; ny = 0; nz = 1; }
    if (outNormal) outNormal.set(nx, ny, nz);
    return -best;
  }

  // The same, but for the ground with its holes and blocks with cuts (see ruin.js and carve.js).
  distanceTo(p, box, outNormal) {
    let d = World.boxDistance(p, box, outNormal);
    if (box !== this.ground) return box.cuts ? this._cut(p, box.cuts, d, outNormal) : d;
    for (const c of this.pits) {
      // (a trench is a ball that was pulled along a line)
      const k = c.len ? Math.max(0, Math.min(c.len, (p.x - c.x) * c.dx + (p.z - c.z) * c.dz)) : 0;
      const dx = c.x + (c.dx ?? 0) * k - p.x, dy = c.h - p.y, dz = c.z + (c.dz ?? 0) * k - p.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz), e = c.R - l;
      if (e > d) { d = e; if (outNormal) outNormal.set(dx, dy, dz).divideScalar(l || 1); }
    }
    return d;
  }

  _cut(p, cuts, d, outNormal) {
    for (const c of cuts) {
      if (!c.o) { const e = p.x * c.x + p.y * c.y + p.z * c.z - c.c; if (e > d) { d = e; if (outNormal) outNormal.set(c.x, c.y, c.z); } continue; }
      let x = c.o.x - p.x, y = c.o.y - p.y, z = c.o.z - p.z; // to the middle of the tunnel
      const t = x * c.x + y * c.y + z * c.z; x -= c.x * t; y -= c.y * t; z -= c.z * t;
      const l = Math.sqrt(x * x + y * y + z * z), e = c.r - l;
      if (e > d) { d = e; if (outNormal && l > 1e-6) outNormal.set(x / l, y / l, z / l); }
    }
    return d;
  }

  near(p) { return p.z > HALL ? this.hall : this.boxes; }

  // Signed distance to the nearest surface in the world.
  // Also remembers the nearest box in this.nearest.
  signedDistance(p, outNormal) {
    let best = Infinity;
    const n = this._tmp;
    for (const box of this.near(p)) {
      const d = this.distanceTo(p, box, n);
      if (d < best) {
        best = d;
        this.nearest = box;
        if (outNormal) outNormal.copy(n);
      }
    }
    return best;
  }

  // What the nearest thing to p is made of.
  surfaceAt(p) { this.signedDistance(p); return this.nearest.surface; }

  // Push a sphere out of all boxes. Writes the push into outPush and returns
  // { count, normals }: the contact normals (reused vectors, valid until the next call).
  pushOut(p, r, outPush) {
    const pos = this._pos.copy(p);
    const n = this._n;
    const res = this._res;
    res.count = 0;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const box of this.near(p)) {
        const d = this.distanceTo(pos, box, n);
        if (d < r) {
          pos.addScaledVector(n, r - d + 1e-5);
          if (res.count < res.normals.length) { res.boxes[res.count] = box; res.normals[res.count++].copy(n); }
          moved = true;
        }
      }
      if (!moved) break;
    }
    outPush.subVectors(pos, p);
    return res;
  }

  // Move a sphere from `from` to `to`; report the first contact along the way.
  // Writes into outPoint / outNormal and returns true on a hit.
  sweep(from, to, r, outPoint, outNormal) {
    if (this.signedDistance(from) < r - 1e-4) {
      // Already overlapping: push out and count it as a hit.
      const res = this.pushOut(from, r, this._push);
      outPoint.copy(from).add(this._push);
      if (res.count) outNormal.copy(res.normals[res.count - 1]);
      return true;
    }
    const len = from.distanceTo(to);
    const steps = Math.max(1, Math.ceil(len / (r * 0.5)));
    const prev = this._prev.copy(from);
    const cur = this._cur;
    for (let i = 1; i <= steps; i++) {
      cur.lerpVectors(from, to, i / steps);
      if (this.signedDistance(cur) < r) {
        // Binary search between the last free point and this one for the contact point.
        const lo = prev, hi = cur, mid = this._mid;
        for (let k = 0; k < 10; k++) {
          mid.lerpVectors(lo, hi, 0.5);
          if (this.signedDistance(mid) < r) hi.copy(mid); else lo.copy(mid);
        }
        this.signedDistance(lo, outNormal);
        outPoint.copy(lo);
        return true;
      }
      prev.copy(cur);
    }
    outPoint.copy(to);
    return false;
  }
}
