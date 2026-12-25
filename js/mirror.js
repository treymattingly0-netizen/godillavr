import * as THREE from 'three';

// A real mirror: what's in front of it is drawn once more from behind the glass, into a picture (three.js's Reflector
// works the same way). Drawing everything again is a lot for a headset, so:
// - only when someone's close and has the glass in view;
// - the picture is just what fits in the glass, not the whole view: less to draw, and sharp with fewer dots;
// - the pictures are made before the frame begins (`draw`). A headset is very slow at stopping halfway through one;
// - when frames still come too late in VR, the picture gets fewer dots.
// Every eye gets a new picture every frame. They took turns once, and the reflection juddered whenever you moved.

const M = { at: [6.4, -2.6], wide: 2.4, high: 2.7, low: 0.05, far: 5.5, pixels: [1024, 768, 512, 384] }; // pixels: on a screen, then in VR, and what it can go down to;
const V = () => new THREE.Vector3();

const VS = `
uniform mat4 view; varying vec4 vS; varying vec2 vT;
void main() { vS = view * vec4(position, 1.0); vT = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// (The picture has the screen's colors already.)
const FS = `
uniform sampler2D map; uniform float on; varying vec4 vS; varying vec2 vT;
void main() {
  vec2 e = min(vT, 1.0 - vT) * vec2(${M.wide.toFixed(1)}, ${M.high.toFixed(1)}); float edge = smoothstep(0.035, 0.03, min(e.x, e.y));
  vec3 plain = mix(vec3(0.62, 0.74, 0.82), vec3(0.8, 0.89, 0.94), smoothstep(0.03, 0.0, abs(fract((vT.x + vT.y) * 0.8) - 0.5) - 0.12));
  vec3 c = mix(plain, texture2DProj(map, vS).rgb * vec3(0.95, 0.98, 0.98), on);
  gl_FragColor = vec4(mix(c, c * 0.75 + 0.2, edge), 1.0);
}`;

export class Mirror {
  // dress(on): put on / take off what you don't see of yourself (your head)
  constructor(scene, world, dress) {
    this.scene = scene; this.dress = dress; this.frame = 0; this.views = new Map(); // camera -> { target, camera, matrix, frame, eye }
    this.level = 1; this.slow = 0; // which of M.pixels in VR, and for how long frames have been late
    this.drawn = 0; // how many pictures were made (for tests)
    const [x, z] = M.at, y = M.low + M.high / 2, wood = new THREE.MeshStandardMaterial({ color: 0x5b3b22, roughness: 0.7 });
    world.addBox([x, (M.high + 0.1) / 2, z - 0.06], [M.wide + 0.16, M.high + 0.1, 0.1], wood);
    this.u = { map: { value: null }, view: { value: new THREE.Matrix4() }, on: { value: 0 } };
    this.glass = new THREE.Mesh(new THREE.PlaneGeometry(M.wide, M.high), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS }));
    this.glass.position.set(x, y, z - 0.005); this.glass.updateMatrixWorld();
    this.glass.onBeforeRender = (renderer, s, camera) => this._look(camera);
    scene.add(this.glass);
    this._eye = V(); this._n = new THREE.Vector3(0, 0, 1); this._r = new THREE.Matrix4(); this._target = V(); this._up = V();
    this._plane = new THREE.Plane(); this._frustum = new THREE.Frustum(); this._clip = new THREE.Vector4(); this._q = new THREE.Vector4();
  }

  // Once per frame, just before it's drawn. camera: whose view that will be
  draw(renderer, camera, dt) {
    const xr = renderer.xr, vr = xr.isPresenting;
    this.frame++;
    for (const [c, v] of this.views) if (this.frame - v.frame > 300) { v.target.dispose(); this.views.delete(c); } // (nobody has looked for a while: that's a lot of memory)
    if (this._eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.glass.position) > M.far + 3) return;
    this.scene.updateMatrixWorld(); camera.updateWorldMatrix(true, false);
    if (vr) xr.updateCamera(camera); // where both eyes are in this very frame
    let any = false;
    this.scene.matrixWorldAutoUpdate = false;
    for (const c of vr ? xr.getCamera().cameras : [camera]) if (this._seen(c)) { any = true; this._draw(renderer, c, this._view(c, M.pixels[vr ? this.level : 0])); }
    this.scene.matrixWorldAutoUpdate = true;
    // Under 60 frames a second for a second: fewer dots from now on
    this.slow = vr && any && dt > 1 / 58 ? this.slow + dt : Math.max(0, this.slow - dt);
    if (this.slow > 1 && this.level < M.pixels.length - 1) { this.level++; this.slow = -1; }
  }

  _view(camera, pixels) {
    let v = this.views.get(camera);
    if (!v) {
      const target = new THREE.WebGLRenderTarget(pixels, pixels, { samples: 4 });
      // Drawn just like the screen or the headset is, so every material can be used as it is.
      target.isXRRenderTarget = true; target.texture.colorSpace = THREE.SRGBColorSpace; target.texture.internalFormat = 'RGBA8';
      this.views.set(camera, v = { target, camera: new THREE.PerspectiveCamera(), matrix: new THREE.Matrix4(), frame: -9 });
    }
    if (v.target.width !== pixels) v.target.setSize(pixels, pixels);
    return v;
  }

  // Does this camera see the front of it, from close enough?
  _seen(camera) {
    const at = this.glass.position, eye = this._eye.setFromMatrixPosition(camera.matrixWorld);
    if (eye.z < at.z + 0.01 || eye.distanceTo(at) > M.far || !this._ahead(camera)) return false;
    return this._frustum.setFromProjectionMatrix(this._r.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsObject(this.glass);
  }

  // Is some of the glass ahead of this camera? (three.js only knows that you're close to it.)
  _ahead(camera) {
    for (let i = 0; i < 4; i++) if (this._up.set((i % 2 - 0.5) * M.wide, ((i >> 1) - 0.5) * M.high, 0).add(this.glass.position).applyMatrix4(camera.matrixWorldInverse).z < -0.02) return true;
    return false;
  }

  // The glass is being drawn for this camera
  _look(camera) {
    const v = this.views.get(camera), far = this._eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.glass.position);
    this.glass.material.uniformsNeedUpdate = true; // (each eye has its own picture)
    if (!v || v.frame !== this.frame) { this.u.on.value = 0; return; }
    this.u.map.value = v.target.texture; this.u.view.value.copy(v.matrix); this.u.on.value = Math.min(1, (M.far - far) / 1.5);
  }

  // Narrow the view down to the part of the glass that you see
  _crop(c) {
    const lo = [1, 1], hi = [-1, -1], p = this._up;
    for (let i = 0; i < 4; i++) {
      p.set((i % 2 - 0.5) * M.wide, ((i >> 1) - 0.5) * M.high, 0).add(this.glass.position).applyMatrix4(c.matrixWorldInverse);
      if (p.z > -0.03) { lo.fill(-1); hi.fill(1); break; } // (a corner beside or behind you)
      p.applyMatrix4(c.projectionMatrix); [p.x, p.y].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
    }
    const e = c.projectionMatrix.elements;
    for (let k = 0; k < 2; k++) {
      const a = Math.max(-1, lo[k] - 0.01), b = Math.min(1, hi[k] + 0.01), half = Math.max(0.01, (b - a) / 2);
      e[k * 5] /= half; e[8 + k] = (e[8 + k] + (a + b) / 2) / half;
    }
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  _draw(renderer, camera, v) {
    const c = v.camera, at = this.glass.position, eye = this._eye.setFromMatrixPosition(camera.matrixWorld), n = this._n;
    // Your eye, on the other side of the glass
    c.position.set(eye.x, eye.y, 2 * at.z - eye.z);
    this._r.extractRotation(camera.matrixWorld);
    this._target.set(0, 0, -1).applyMatrix4(this._r); this._target.z *= -1; this._target.add(c.position);
    c.up.set(0, 1, 0).applyMatrix4(this._r); c.up.z *= -1;
    c.lookAt(this._target); c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); this._crop(c);
    v.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(this.glass.matrixWorld);
    // Nothing from behind the glass: the near end of the view is the glass itself
    const p = this._plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(c.matrixWorldInverse), clip = this._clip.set(p.normal.x, p.normal.y, p.normal.z, p.constant), e = c.projectionMatrix.elements, q = this._q;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w;
    const was = renderer.getRenderTarget(), xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate;
    this.glass.visible = false; this.dress(true);
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try { renderer.setRenderTarget(v.target); renderer.state.buffers.depth.setMask(true); renderer.render(this.scene, c); this.drawn++; }
    finally {
      renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(was);
      this.dress(false); this.glass.visible = true; v.frame = this.frame;
    }
  }
}
