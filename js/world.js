import * as THREE from 'three';

// Static world made of axis-aligned boxes. Every visible box is also a collider.
export class World {
  constructor(scene) {
    this.scene = scene;
    this.boxes = []; // THREE.Box3
    this._tmp = new THREE.Vector3();
  }

  addBox(center, size, material, { receiveShadow = true, castShadow = true } = {}) {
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
    this.boxes.push(box);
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
    const faces = [
      [p.x - min.x, -1, 0, 0], [max.x - p.x, 1, 0, 0],
      [p.y - min.y, 0, -1, 0], [max.y - p.y, 0, 1, 0],
      [p.z - min.z, 0, 0, -1], [max.z - p.z, 0, 0, 1],
    ];
    let best = faces[0];
    for (const f of faces) if (f[0] < best[0]) best = f;
    if (outNormal) outNormal.set(best[1], best[2], best[3]);
    return -best[0];
  }

  // Signed distance to the nearest surface in the world.
  signedDistance(p, outNormal) {
    let best = Infinity;
    const n = this._tmp;
    for (const box of this.boxes) {
      const d = World.boxDistance(p, box, n);
      if (d < best) {
        best = d;
        if (outNormal) outNormal.copy(n);
      }
    }
    return best;
  }

  // Push a sphere out of all boxes. Returns the total push and the contact normals.
  pushOut(p, r) {
    const pos = p.clone();
    const normals = [];
    const n = new THREE.Vector3();
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const box of this.boxes) {
        const d = World.boxDistance(pos, box, n);
        if (d < r) {
          pos.addScaledVector(n, r - d + 1e-5);
          normals.push(n.clone());
          moved = true;
        }
      }
      if (!moved) break;
    }
    return { push: pos.sub(p), normals };
  }

  // Move a sphere from `from` to `to`; report the first contact along the way.
  sweep(from, to, r) {
    const normal = new THREE.Vector3();
    // Already overlapping: push out and count it as a hit.
    if (this.signedDistance(from) < r - 1e-4) {
      const { push, normals } = this.pushOut(from, r);
      const point = from.clone().add(push);
      if (normals.length) normal.copy(normals[normals.length - 1]);
      return { hit: true, point, normal };
    }
    const len = from.distanceTo(to);
    const steps = Math.max(1, Math.ceil(len / (r * 0.5)));
    const prev = from.clone();
    const cur = new THREE.Vector3();
    for (let i = 1; i <= steps; i++) {
      cur.lerpVectors(from, to, i / steps);
      if (this.signedDistance(cur) < r) {
        // Binary search between the last free point and this one for the contact point.
        const lo = prev.clone(), hi = cur.clone(), mid = new THREE.Vector3();
        for (let k = 0; k < 10; k++) {
          mid.lerpVectors(lo, hi, 0.5);
          if (this.signedDistance(mid) < r) hi.copy(mid); else lo.copy(mid);
        }
        this.signedDistance(lo, normal);
        return { hit: true, point: lo, normal };
      }
      prev.copy(cur);
    }
    return { hit: false, point: to.clone(), normal };
  }
}
