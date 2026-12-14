import * as THREE from 'three';
import { CONFIG } from './config.js?v=261214.0254';

// Portal gun: grab it from the pedestal, shoot two linked portals onto any surface,
// then go into one and come out of the other, keeping your speed.
//   VR:      grip to hold the gun (let go and it returns to the pedestal),
//            trigger shoots the green portal, A / X shoots the purple one.
//   Desktop: F near the pedestal picks it up / puts it back,
//            left click or 1 shoots green, right click or 2 shoots purple.

export const PORTAL_COLORS = [0x2ee87a, 0xb04dff]; // green, purple
const HW = 0.5, HH = 0.72;   // half width / half height of a portal
const RANGE = 60;
const GRAB_REACH = 0.25;
const EXIT_SPEED = 2.5;      // minimum speed out of a portal, so you clear it
const UP = new THREE.Vector3(0, 1, 0);

function swirlTexture(hex) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const col = new THREE.Color(hex);
  const rgb = (k) => `rgb(${(col.r * 255 * k) | 0},${(col.g * 255 * k) | 0},${(col.b * 255 * k) | 0})`;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, rgb(1)); grad.addColorStop(1, rgb(0.35));
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 5;
  for (let a = 0; a < 4; a++) {
    g.beginPath();
    for (let t = 0; t < 1; t += 0.02) {
      const ang = a * Math.PI / 2 + t * 5, r = t * 62;
      g.lineTo(64 + Math.cos(ang) * r, 64 + Math.sin(ang) * r);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.center.set(0.5, 0.5);
  return t;
}

let shared = null;
function assets() {
  if (shared) return shared;
  shared = {
    disc: new THREE.CircleGeometry(1, 40),
    ring: new THREE.TorusGeometry(1, 0.07, 8, 48),
    tex: PORTAL_COLORS.map(swirlTexture),
  };
  return shared;
}

// See-through view: the scene drawn from behind the partner portal, projected onto this one.
const VIEW_VS = `
uniform mat4 textureMatrix;
varying vec4 vProj;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vProj = textureMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const VIEW_FS = `
uniform sampler2D tView;
uniform vec3 tint;
varying vec4 vProj;
varying vec2 vUv;
void main() {
  vec3 c = texture2DProj(tView, vProj).rgb;
  float edge = smoothstep(0.72, 1.0, length(vUv - 0.5) * 2.0);
  gl_FragColor = vec4(mix(c, tint, edge * 0.7), 1.0);
  #include <colorspace_fragment>
}`;
const ALL = new Set();          // every portal, so views can hide them while drawing
const TURN = new THREE.Matrix4().makeRotationY(Math.PI);
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const _fa = new THREE.Matrix4(), _fb = new THREE.Matrix4(), _M = new THREE.Matrix4();
const _plane = new THREE.Plane(), _q = new THREE.Vector4(), _cam = new THREE.Vector3();
const vcam = new THREE.PerspectiveCamera();
vcam.matrixAutoUpdate = false;
vcam.matrixWorldAutoUpdate = false;

// One portal: an oval ring and a swirling surface. Once its partner exists the surface
// becomes a window showing what's on the other side. Local +Z is the surface normal.
export class Portal {
  // Called around each view render (main.js shows your own head so you can see yourself).
  static hooks = { before: null, after: null };
  static rendering = false;

  constructor(scene, which) {
    this.which = which;
    this.placed = false;
    this.center = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 0, 1);
    this.up = new THREE.Vector3(0, 1, 0);
    this.right = new THREE.Vector3(1, 0, 0);
    const a = assets();
    this.mesh = new THREE.Group();
    this.surface = new THREE.Mesh(a.disc, new THREE.MeshBasicMaterial({ map: a.tex[which], transparent: true, opacity: 0.55, depthWrite: false }));
    this.surface.scale.set(HW, HH, 1);
    const ring = new THREE.Mesh(a.ring, new THREE.MeshBasicMaterial({ color: PORTAL_COLORS[which] }));
    ring.scale.set(HW, HH, 1);
    this.viewMat = new THREE.ShaderMaterial({
      uniforms: { tView: { value: null }, textureMatrix: { value: new THREE.Matrix4() }, tint: { value: new THREE.Color(PORTAL_COLORS[which]) } },
      vertexShader: VIEW_VS, fragmentShader: VIEW_FS,
    });
    this.view = new THREE.Mesh(a.disc, this.viewMat);
    this.view.scale.set(HW, HH, 1);
    this.view.visible = false;
    this.view.onBeforeRender = (renderer, scene, camera) => this._renderView(renderer, scene, camera);
    this.partner = null;
    this.rt = null;
    this.mesh.add(this.surface, this.view, ring);
    this.mesh.visible = false;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    ALL.add(this);
  }

  _frame(out) {
    return out.makeBasis(this.right, this.up, this.normal).setPosition(this.center);
  }

  // Draw the view through the partner portal, just before this portal is drawn
  // (once per eye in VR, so both eyes see the right picture).
  _renderView(renderer, scene, camera) {
    const b = this.partner;
    if (!b || Portal.rendering) return;
    _cam.setFromMatrixPosition(camera.matrixWorld);
    if (_cam.sub(this.center).dot(this.normal) < 0) return; // looking at its back
    const size = renderer.xr.isPresenting ? 512 : 1024;
    if (!this.rt || this.rt.width !== size) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(size, size);
      this.viewMat.uniforms.tView.value = this.rt.texture;
    }
    // Camera moved from in front of this portal to behind the partner, looking out of it.
    _M.copy(this._frame(_fb)).invert();
    _M.premultiply(TURN).premultiply(b._frame(_fa));
    vcam.matrixWorld.multiplyMatrices(_M, camera.matrixWorld);
    vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert();
    vcam.projectionMatrix.copy(camera.projectionMatrix);
    // Oblique near plane on the partner's surface, so the wall behind it isn't drawn.
    _plane.setFromNormalAndCoplanarPoint(b.normal, b.center).applyMatrix4(vcam.matrixWorldInverse);
    const e = vcam.projectionMatrix.elements;
    _q.set((Math.sign(_plane.normal.x) + e[8]) / e[0], (Math.sign(_plane.normal.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    const k = 2 / (_plane.normal.x * _q.x + _plane.normal.y * _q.y + _plane.normal.z * _q.z + _plane.constant * _q.w);
    e[2] = _plane.normal.x * k; e[6] = _plane.normal.y * k; e[10] = _plane.normal.z * k + 1; e[14] = _plane.constant * k;
    vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
    this.viewMat.uniforms.textureMatrix.value.copy(BIAS).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse).multiply(_M);

    // Render with every portal surface hidden (no texture can be drawn into itself).
    Portal.rendering = true;
    for (const p of ALL) { p._sv = p.surface.visible; p._vv = p.view.visible; p.surface.visible = p.view.visible = false; }
    Portal.hooks.before?.();
    const oldTarget = renderer.getRenderTarget(), oldXr = renderer.xr.enabled, oldShadow = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, vcam);
    renderer.xr.enabled = oldXr;
    renderer.shadowMap.autoUpdate = oldShadow;
    renderer.setRenderTarget(oldTarget);
    if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
    Portal.hooks.after?.();
    for (const p of ALL) { p.surface.visible = p._sv; p.view.visible = p._vv; }
    Portal.rendering = false;
  }

  set(center, normal, up) {
    this.center.copy(center);
    this.normal.copy(normal).normalize();
    this.up.copy(up).normalize();
    this.right.crossVectors(this.up, this.normal).normalize();
    this._m.makeBasis(this.right, this.up, this.normal);
    this.mesh.quaternion.setFromRotationMatrix(this._m);
    this.mesh.position.copy(this.center).addScaledVector(this.normal, 0.012);
    this.placed = this.mesh.visible = true;
  }

  clear() { this.placed = this.mesh.visible = false; }

  // [placed, cx, cy, cz, nx, ny, nz, ux, uy, uz] for the network.
  toArray() {
    return [this.placed ? 1 : 0, ...this.center.toArray(), ...this.normal.toArray(), ...this.up.toArray()];
  }

  fromArray(d, o) {
    if (d[o] !== 1) { if (this.placed) this.clear(); return; }
    const c = this._c || (this._c = new THREE.Vector3());
    const n = this._n || (this._n = new THREE.Vector3());
    const u = this._u || (this._u = new THREE.Vector3());
    c.fromArray(d, o + 1); n.fromArray(d, o + 4); u.fromArray(d, o + 7);
    if (n.lengthSq() < 0.5 || u.lengthSq() < 0.5) return;
    if (!this.placed || !c.equals(this.center) || !n.equals(this.normal) || !u.equals(this.up)) this.set(c, n, u);
  }

  // Is the sphere at p (radius r) within `reach` of the portal surface, inside its oval?
  touches(p, r, reach = 0.1) {
    const dx = p.x - this.center.x, dy = p.y - this.center.y, dz = p.z - this.center.z;
    const d = dx * this.normal.x + dy * this.normal.y + dz * this.normal.z;
    if (d > r + reach || d < -0.3) return false;
    const u = (dx * this.up.x + dy * this.up.y + dz * this.up.z) / HH;
    const w = (dx * this.right.x + dy * this.right.y + dz * this.right.z) / HW;
    return u * u + w * w < 1;
  }

  // partner: the other placed portal of the pair, or null.
  update(dt, partner) {
    this.partner = partner;
    this.view.visible = !!partner;
    this.surface.visible = !partner;
    this.surface.material.map.rotation += dt * 0.8;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.surface.material.dispose();
    this.mesh.children[2].material.dispose();
    this.viewMat.dispose();
    this.rt?.dispose();
    ALL.delete(this);
  }
}

// The gun, built in controller-grip space: barrel along -Z above the fist.
export function makeGunMesh() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.3, flatShading: true });
  const light = new THREE.MeshStandardMaterial({ color: 0xd9dde6, roughness: 0.4, flatShading: true });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.06, 0.065, 0.2), body, 0, 0.055, -0.07);                        // body
  add(new THREE.BoxGeometry(0.036, 0.1, 0.045), body, 0, 0.0, 0.0, 0.25);                     // handle
  add(new THREE.BoxGeometry(0.066, 0.02, 0.12), light, 0, 0.095, -0.06);                      // top plate
  const core = new THREE.MeshBasicMaterial({ color: PORTAL_COLORS[0] });
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.13, 10), core, 0, 0.055, -0.13, Math.PI / 2); // glowing core
  const coil = new THREE.TorusGeometry(0.034, 0.008, 6, 16);
  add(coil, light, 0, 0.055, -0.17); add(coil, light, 0, 0.055, -0.2);                         // muzzle coils
  g.userData.core = core;
  return g;
}
const MUZZLE = new THREE.Vector3(0, 0.055, -0.21);

export class PortalGun {
  constructor(scene, world, player, [x, z], { onGrab, onFire, onFizzle, onTeleport } = {}) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    Object.assign(this, { onGrab, onFire, onFizzle, onTeleport });
    this.remotePairs = () => [];   // other players' portals (set by main.js)

    world.addBox([x, 0.35, z], [0.3, 0.7, 0.3], new THREE.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.8 }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 24), new THREE.MeshBasicMaterial({ color: PORTAL_COLORS[0] }));
    top.position.set(x, 0.71, z);
    scene.add(top);

    this.home = new THREE.Vector3(x, 0.92, z);
    this.gun = makeGunMesh();
    this.gun.position.copy(this.home);
    scene.add(this.gun);
    this.held = null;           // hand index holding the gun
    this.aimFromHead = false;   // desktop: aim where you look
    this.aimQuat = null;        // VR: the controller's pointing direction (world), if known
    this.portals = [new Portal(scene, 0), new Portal(scene, 1)];
    // Aim dot: shows where a portal would land while you hold the gun.
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.dot.visible = false;
    scene.add(this.dot);
    this.cooldown = 0;
    this.t = 0;

    this._o = new THREE.Vector3(); this._d = new THREE.Vector3();
    this._hit = new THREE.Vector3(); this._n = new THREE.Vector3(); this._up = new THREE.Vector3();
    this._v = new THREE.Vector3(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion();
  }

  // VR: grip pressed with this hand.
  tryGrab(i) {
    if (this.held !== null) return false;
    if (this.player.hands[i].pos.distanceTo(this.gun.position) > GRAB_REACH) return false;
    this.held = i;
    this.onGrab?.(i);
    return true;
  }

  // VR: grip let go: the gun goes back to its pedestal.
  releaseHand(i) {
    if (this.held === i) this.held = null;
  }

  // Desktop: F picks the gun up near the pedestal, or puts it back.
  desktopToggle() {
    if (this.held !== null) { this.held = null; return; }
    if (this.player.torsoPos.distanceTo(this.home) < 2.5) { this.held = 1; this.onGrab?.(1); }
  }

  // Where the gun points from, and which way.
  aim(outOrigin, outDir) {
    const p = this.player;
    if (this.aimFromHead) {
      outDir.set(0, 0, -1).applyQuaternion(p.headQuat);
      outOrigin.copy(p.headPos);
    } else {
      outDir.set(0, 0, -1).applyQuaternion(this.gun.quaternion);
      outOrigin.copy(MUZZLE).applyQuaternion(this.gun.quaternion).add(this.gun.position);
    }
  }

  // Shoot portal 0 (green) or 1 (purple).
  fire(which) {
    if (this.held === null) return false;
    this.gun.userData.core.color.setHex(PORTAL_COLORS[which]);
    const o = this._o, d = this._d, hit = this._hit, n = this._n;
    this.aim(o, d);
    const box = this.world.raycast(o, d, RANGE, hit, n);
    if (!box) { this.onFizzle?.(which); return false; }
    // Up direction: world up on walls; on floors and ceilings, along the shot.
    const up = this._up;
    if (Math.abs(n.y) > 0.7) {
      up.set(d.x, 0, d.z);
      if (up.lengthSq() < 1e-4) up.set(0, 0, -1);
      up.normalize();
    } else up.copy(UP);
    const right = this._v.crossVectors(up, n);
    // Keep the portal on the face when the face is big enough.
    for (const a of ['x', 'y', 'z']) {
      if (Math.abs(n[a]) > 0.5) continue;
      const need = Math.abs(right[a]) * HW + Math.abs(up[a]) * HH;
      if (box.max[a] - box.min[a] >= need * 2) hit[a] = Math.min(Math.max(hit[a], box.min[a] + need), box.max[a] - need);
    }
    // Don't overlap the other portal.
    const other = this.portals[1 - which];
    if (other.placed && other.normal.dot(n) > 0.99 && other.center.distanceTo(hit) < HH * 1.6) {
      this.onFizzle?.(which);
      return false;
    }
    this.portals[which].set(hit, n, up);
    this.onFire?.(which);
    return true;
  }

  netGun() { return this.held === null ? -1 : this.held; }
  netPortals() { return [...this.portals[0].toArray(), ...this.portals[1].toArray()]; }

  update(dt) {
    this.t += dt;
    const p = this.player;
    if (this.held !== null) {
      const h = p.hands[this.held];
      this.gun.position.copy(h.pos);
      this.gun.quaternion.copy(this.aimFromHead ? p.headQuat : this.aimQuat || h.quat);
      if (!this.aimFromHead && !h.tracked) this.held = null;
      this.aim(this._o, this._d);
      this.dot.visible = !!this.world.raycast(this._o, this._d, RANGE, this.dot.position, this._n);
      if (this.dot.visible) this.dot.position.addScaledVector(this._n, 0.02);
    } else {
      this.dot.visible = false;
      this.gun.position.copy(this.home);
      this.gun.position.y += Math.sin(this.t * 2) * 0.03;
      this.gun.quaternion.setFromAxisAngle(UP, this.t * 0.8);
    }

    const [g, v] = this.portals, linked = g.placed && v.placed;
    g.update(dt, linked ? v : null);
    v.update(dt, linked ? g : null);

    // Going through: your own portals, and other players' too.
    this.cooldown -= dt;
    if (this.cooldown > 0) return;
    for (const pair of [this.portals, ...this.remotePairs()]) {
      if (!pair[0].placed || !pair[1].placed) continue;
      for (let k = 0; k < 2; k++) {
        if (this._entering(pair[k])) {
          this._go(pair[k], pair[1 - k]);
          return;
        }
      }
    }
  }

  // Going in: your body touches the portal; or you're moving toward it and your body is
  // close or a hand touches it (your hands reach a wall before your body does).
  _entering(portal) {
    const p = this.player, C = CONFIG;
    if (portal.touches(p.torsoPos, C.torsoRadius) || portal.touches(p.headPos, C.headRadius)) return true;
    const approach = -Math.min(p.velocity.dot(portal.normal), p.measuredVelocity.dot(portal.normal));
    if (approach < 0.3) return false;
    if (portal.touches(p.torsoPos, C.torsoRadius, 0.6) || portal.touches(p.headPos, C.headRadius, 0.6)) return true;
    for (const h of p.hands) if (h.tracked && h.touching && portal.touches(h.pos, C.handRadius, 0.04)) return true;
    return false;
  }

  // Map a direction through the portals: into `a` comes out of `b`.
  _map(v, a, b, out) {
    const r = v.dot(a.right), u = v.dot(a.up), n = v.dot(a.normal);
    return out.set(0, 0, 0).addScaledVector(b.right, -r).addScaledVector(b.up, u).addScaledVector(b.normal, -n);
  }

  _go(a, b) {
    const p = this.player, C = CONFIG;
    // Velocity comes out of b; at least EXIT_SPEED out of its surface.
    const vOut = this._map(p.velocity, a, b, this._v);
    const outward = vOut.dot(b.normal);
    if (outward < EXIT_SPEED) vOut.addScaledVector(b.normal, EXIT_SPEED - outward);
    // Same spot across the opening, just out in front of b.
    const off = this._p.subVectors(p.torsoPos, a.center);
    const r = THREE.MathUtils.clamp(off.dot(a.right), -HW * 0.6, HW * 0.6);
    const u = THREE.MathUtils.clamp(off.dot(a.up), -HH * 0.6, HH * 0.6);
    // Face the new way when both portals are on walls.
    if (Math.abs(a.normal.y) < 0.3 && Math.abs(b.normal.y) < 0.3) {
      const from = Math.atan2(-a.normal.x, -a.normal.z), to = Math.atan2(b.normal.x, b.normal.z);
      p.turn(to - from);
    }
    const exit = this._o.copy(b.center).addScaledVector(b.right, -r).addScaledVector(b.up, u)
      .addScaledVector(b.normal, C.torsoRadius + 0.3);
    if (b.normal.y < -0.5) exit.y -= C.torsoOffset + C.headRadius;
    p.placeTorso(exit);
    p.velocity.copy(vOut);
    this.cooldown = 0.5;
    this.onTeleport?.();
  }
}
