import * as THREE from 'three';

// A real mirror: what's in front of it is drawn once more from behind the glass, into a picture (three.js's Reflector
// works the same way). Drawing everything again is a lot for a headset, so: only when someone's close and looking at it, and
// in VR the eyes take turns. A picture that's a frame old is still put exactly where it belongs, as it remembers from where it
// was made.

const M = { at: [6.4, -2.6], wide: 2.4, high: 2.7, low: 0.05, far: 5.5, pixels: 1024 };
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
    this.drawn = 0; // how many pictures were made (for tests)
    const [x, z] = M.at, y = M.low + M.high / 2, wood = new THREE.MeshStandardMaterial({ color: 0x5b3b22, roughness: 0.7 });
    world.addBox([x, (M.high + 0.1) / 2, z - 0.06], [M.wide + 0.16, M.high + 0.1, 0.1], wood);
    this.u = { map: { value: null }, view: { value: new THREE.Matrix4() }, on: { value: 0 } };
    this.glass = new THREE.Mesh(new THREE.PlaneGeometry(M.wide, M.high), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS }));
    this.glass.position.set(x, y, z - 0.005); this.glass.updateMatrixWorld();
    this.glass.onBeforeRender = (renderer, s, camera) => this._look(renderer, camera);
    scene.add(this.glass);
    this._eye = V(); this._n = new THREE.Vector3(0, 0, 1); this._r = new THREE.Matrix4(); this._target = V(); this._up = V();
    this._plane = new THREE.Plane(); this._clip = new THREE.Vector4(); this._q = new THREE.Vector4();
  }

  // Once per frame
  update() {
    this.frame++;
    for (const [c, v] of this.views) if (this.frame - v.used > 300) { v.target.dispose(); this.views.delete(c); } // (nobody has looked for a while: that's a lot of memory)
  }

  // Is some of the glass ahead of this camera? (three.js only knows that you're close to it.)
  _ahead(camera) {
    for (let i = 0; i < 4; i++) if (this._up.set((i % 2 - 0.5) * M.wide, ((i >> 1) - 0.5) * M.high, 0).add(this.glass.position).applyMatrix4(camera.matrixWorldInverse).z < -0.02) return true;
    return false;
  }

  _look(renderer, camera) {
    const at = this.glass.position, eye = this._eye.setFromMatrixPosition(camera.matrixWorld);
    this.glass.material.uniformsNeedUpdate = true; // (each eye has its own picture)
    if (this.busy) return;
    if (eye.z < at.z + 0.01 || eye.distanceTo(at) > M.far || !this._ahead(camera)) { this.u.on.value = 0; return; }
    let v = this.views.get(camera);
    if (!v) {
      const target = new THREE.WebGLRenderTarget(M.pixels, M.pixels, { samples: 4 });
      // Drawn just like the screen or the headset is, so every material can be used as it is.
      target.isXRRenderTarget = true; target.texture.colorSpace = THREE.SRGBColorSpace; target.texture.internalFormat = 'RGBA8';
      this.views.set(camera, v = { target, camera: new THREE.PerspectiveCamera(), matrix: new THREE.Matrix4(), frame: -9, eye: this.views.size });
    }
    v.used = this.frame;
    if (this.frame - v.frame > 2 || !camera.viewport || (this.frame + v.eye) % 2 === 0) this._draw(renderer, camera, v);
    this.u.map.value = v.target.texture; this.u.view.value.copy(v.matrix); this.u.on.value = Math.min(1, (M.far - eye.distanceTo(at)) / 1.5);
  }

  _draw(renderer, camera, v) {
    const c = v.camera, at = this.glass.position, eye = this._eye, n = this._n;
    // Your eye, on the other side of the glass
    c.position.set(eye.x, eye.y, 2 * at.z - eye.z);
    this._r.extractRotation(camera.matrixWorld);
    this._target.set(0, 0, -1).applyMatrix4(this._r); this._target.z *= -1; this._target.add(c.position);
    c.up.set(0, 1, 0).applyMatrix4(this._r); c.up.z *= -1;
    c.lookAt(this._target); c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix);
    v.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(this.glass.matrixWorld);
    // Nothing from behind the glass: the near end of the view is the glass itself
    const p = this._plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(c.matrixWorldInverse), clip = this._clip.set(p.normal.x, p.normal.y, p.normal.z, p.constant), e = c.projectionMatrix.elements, q = this._q;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w;
    const was = renderer.getRenderTarget(), xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate;
    this.busy = true; this.glass.visible = false; this.dress(true);
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try { renderer.setRenderTarget(v.target); renderer.state.buffers.depth.setMask(true); renderer.render(this.scene, c); this.drawn++; }
    finally {
      renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(was);
      if (camera.viewport) renderer.state.viewport(camera.viewport);
      this.dress(false); this.glass.visible = true; this.busy = false; v.frame = this.frame;
    }
  }
}
