import * as THREE from 'three';
import { CONFIG } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Avatar } from './avatar.js';
import { DesktopSim } from './desktop.js';

// ---------- Renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3f5);
scene.fog = new THREE.Fog(0x9fd3f5, 40, 120);

scene.add(new THREE.HemisphereLight(0xdff2ff, 0x5a6b4a, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(8, 15, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 40 });
scene.add(sun, sun.target);

// ---------- World: the baseplate ----------
function gridTexture(base, line) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = line; g.lineWidth = 6; g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const plateTex = gridTexture('#6aa84f', '#5b9443');
plateTex.repeat.set(100, 100); // 2 m squares
const world = new World(scene);
world.addBox([0, -1, 0], [200, 2, 200], new THREE.MeshStandardMaterial({ map: plateTex, roughness: 1 }), { castShadow: false });

// A few test blocks off to the side for climbing / wall practice. Delete freely.
const blockMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
world.addBox([0, 0.25, -8], [3, 0.5, 3], blockMat(0xc9a27e));   // low step
world.addBox([5, 0.75, -9], [2.5, 1.5, 2.5], blockMat(0xb08968)); // waist-high block
const ice = { slippery: true };
world.addBox([-6, 2, -10], [6, 4, 1], blockMat(0x8d99ae), ice);  // slippery grey wall
world.addBox([-6, 0.05, -4], [5, 0.1, 5], blockMat(0x9aa5b8), ice); // slippery grey ice patch
world.addBox([9, 3, -3], [1.2, 6, 1.2], blockMat(0x9c6644));     // pillar

// ---------- Player ----------
const rig = new THREE.Group(); // play-space origin; moving this moves the player
scene.add(rig);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.03, 300);
rig.add(camera);
const tpCamera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 300);

const player = new Player(world, rig);
player.respawn();
const avatar = new Avatar(scene);
const desktop = new DesktopSim(renderer.domElement);

// ---------- XR controllers ----------
// grips[0] = left hand, grips[1] = right hand (mapped by handedness, not by index).
const grips = [null, null];
const sources = [null, null];
for (let i = 0; i < 2; i++) {
  const grip = renderer.xr.getControllerGrip(i);
  rig.add(grip);
  grip.addEventListener('connected', (e) => {
    const side = e.data.handedness === 'left' ? 0 : e.data.handedness === 'right' ? 1 : null;
    if (side === null) return;
    grips[side] = grip; sources[side] = e.data;
  });
  grip.addEventListener('disconnected', () => {
    for (let s = 0; s < 2; s++) if (grips[s] === grip) { grips[s] = null; sources[s] = null; }
  });
}
// Hand collider sits slightly forward of the grip, roughly at the knuckles.
const HAND_OFFSET = new THREE.Vector3(0, -0.01, -0.05);

// ---------- Audio + haptics on hand contact ----------
let audio = null;
function initAudio() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
}
function thump(strength) {
  if (!audio) return;
  const t = audio.currentTime;
  const len = 0.12;
  const buf = audio.createBuffer(1, Math.floor(audio.sampleRate * len), audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  const src = audio.createBufferSource(); src.buffer = buf;
  const f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + 900 * strength;
  const g = audio.createGain(); g.gain.value = 0.15 + 0.6 * strength;
  src.connect(f).connect(g).connect(audio.destination);
  src.start(t);
}
player.onHandContact = (i, speed) => {
  const s = Math.min(1, speed / 4);
  if (s < 0.05) return;
  thump(s);
  const gp = sources[i]?.gamepad;
  const act = gp?.hapticActuators?.[0];
  if (act?.pulse) act.pulse(0.2 + 0.6 * s, 25);
  else if (gp?.vibrationActuator?.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: 25, strongMagnitude: 0.2 + 0.6 * s });
};

// ---------- VR button ----------
const vrButton = document.getElementById('vr');
let session = null;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    vrButton.textContent = ok ? 'Enter VR' : 'VR not available';
    vrButton.disabled = !ok;
  });
} else {
  vrButton.textContent = 'WebXR not available (needs HTTPS)';
  vrButton.disabled = true;
}
vrButton.addEventListener('click', async () => {
  initAudio();
  if (session) { session.end(); return; }
  session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
  session.addEventListener('end', () => { session = null; vrButton.textContent = 'Enter VR'; player.resetHands(); });
  await renderer.xr.setSession(session);
  vrButton.textContent = 'Exit VR';
  player.resetHands();
});
renderer.domElement.addEventListener('click', initAudio);

// ---------- Options ----------
let thirdPerson = false;
addEventListener('keydown', (e) => {
  if (e.code === 'KeyV') thirdPerson = !thirdPerson;
  if (e.code === 'KeyC') avatar.debug.visible = !avatar.debug.visible;
  if (e.code === 'KeyR') player.respawn();
});

// Snap turn: rotate the rig around the head.
function snapTurn(dir) {
  const head = player.headPos.clone();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -dir * THREE.MathUtils.degToRad(CONFIG.snapTurnDegrees));
  rig.quaternion.premultiply(q);
  rig.position.sub(head).applyQuaternion(q).add(head);
  rig.updateMatrixWorld();
  player.velocity.applyQuaternion(q);
  player.resetHands();
}
let turnReady = true;
const prevButtons = [[], []];
function pollGamepads() {
  for (let s = 0; s < 2; s++) {
    const gp = sources[s]?.gamepad;
    if (!gp) continue;
    if (s === 1) { // right stick X = snap turn
      const x = gp.axes[2] ?? 0;
      if (Math.abs(x) > 0.7 && turnReady) { snapTurn(Math.sign(x)); turnReady = false; }
      if (Math.abs(x) < 0.3) turnReady = true;
    }
    // Lower face button (A / X) toggles collider debug, upper (B / Y) respawns.
    const pressed = (b) => gp.buttons[b]?.pressed && !prevButtons[s][b];
    if (pressed(4)) avatar.debug.visible = !avatar.debug.visible;
    if (pressed(5)) player.respawn();
    prevButtons[s] = gp.buttons.map((b) => b.pressed);
  }
}

// ---------- HUD ----------
const handState = (h) => (!h.touching ? '-' : h.normal.y > 0.6 ? 'ground' : 'wall');
const hud = document.getElementById('stats');
let hudTimer = 0;

// ---------- Main loop ----------
const SUN_OFFSET = new THREE.Vector3(8, 15, 6);
const clock = new THREE.Clock();
const xrInput = { head: new THREE.Vector3(), headQuat: new THREE.Quaternion(), hands: [null, null] };
const handLocal = [new THREE.Vector3(), new THREE.Vector3()];

renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  let input;

  if (renderer.xr.isPresenting && frame) {
    pollGamepads();
    const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
    if (pose) {
      const p = pose.transform.position, o = pose.transform.orientation;
      xrInput.head.set(p.x, p.y, p.z);
      xrInput.headQuat.set(o.x, o.y, o.z, o.w);
    }
    for (let s = 0; s < 2; s++) {
      const g = grips[s];
      if (g && g.visible) {
        handLocal[s].copy(HAND_OFFSET).applyQuaternion(g.quaternion).add(g.position);
        xrInput.hands[s] = handLocal[s];
      } else xrInput.hands[s] = null;
    }
    input = xrInput;
  } else {
    input = desktop.update(dt);
    camera.position.copy(input.head);
    camera.quaternion.copy(input.headQuat);
  }

  player.update(dt, input);
  const firstPerson = renderer.xr.isPresenting || !thirdPerson;
  avatar.update(player, { showHead: !firstPerson });

  // Keep the shadow area centred on the player.
  sun.target.position.copy(player.torsoPos);
  sun.position.copy(player.torsoPos).add(SUN_OFFSET);

  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.1;
    const v = player.measuredVelocity;
    hud.textContent =
      `speed ${Math.hypot(v.x, v.z).toFixed(2)} m/s   vert ${v.y.toFixed(2)}\n` +
      `torso on ground: ${player.grounded ? 'yes' : 'no'}\n` +
      `left hand: ${handState(player.hands[0])}   right hand: ${handState(player.hands[1])}\n` +
      `height ${player.torsoPos.y.toFixed(2)}`;
  }

  if (!renderer.xr.isPresenting && thirdPerson) {
    const e = new THREE.Euler().setFromQuaternion(player.headQuat, 'YXZ');
    const back = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), e.y);
    tpCamera.position.copy(player.headPos).addScaledVector(back, 2.4).add(new THREE.Vector3(0, 0.7, 0));
    tpCamera.lookAt(player.torsoPos);
    renderer.render(scene, tpCamera);
  } else {
    renderer.render(scene, camera);
  }
});

addEventListener('resize', () => {
  for (const c of [camera, tpCamera]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
  renderer.setSize(innerWidth, innerHeight);
});

// For automated testing.
window.__game = { player, desktop, world, rig };
