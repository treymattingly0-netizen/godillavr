import * as THREE from 'three';
import { CONFIG } from './config.js?v=261214.0254';
import { World } from './world.js?v=261214.0254';
import { Player } from './player.js?v=261214.0254';
import { Avatar } from './avatar.js?v=261214.0254';
import { DesktopSim } from './desktop.js?v=261214.0254';
import { Net } from './net.js?v=261214.0254';
import { RemotePlayers, packPlayer } from './remote.js?v=261214.0254';
import { PortalGun, Portal } from './portal.js?v=261214.0254';
import { Voice } from './voice.js?v=261214.0254';
import { Computer } from './computer.js?v=261214.0254';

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
const ice = { slip: CONFIG.iceSlip };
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

// Portal gun pedestal, to the right of the computer.
const portalGun = new PortalGun(scene, world, player, [1.7, -2.6], {
  onGrab: (i) => { blip(880, 1.8, 0.12); buzz(i, 0.5, 40); },
  onFire: (w) => { blip(w ? 700 : 1100, 0.45, 0.18); buzz(portalGun.held ?? 1, 0.4, 30); },
  onFizzle: () => { blip(220, 0.7, 0.15); },
  onTeleport: () => { warpSound(); buzz(0, 0.7, 60); buzz(1, 0.7, 60); },
});
const avatar = new Avatar(scene);
// Portal views show your whole body (your head is hidden in first person).
let headWasVisible = false;
Portal.hooks.before = () => { headWasVisible = avatar.head.visible; avatar.head.visible = true; };
Portal.hooks.after = () => { avatar.head.visible = headWasVisible; };

// ---------- Multiplayer ----------
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const FUR = ['#3b2f2a', '#5a3d2b', '#2f3b4a', '#4a2f45', '#2f4a33', '#6b4a2a', '#555555'];
const ui = {
  name: document.getElementById('name'), color: document.getElementById('color'),
  room: document.getElementById('room'), join: document.getElementById('join'),
  invite: document.getElementById('invite'), status: document.getElementById('netstatus'),
  mic: document.getElementById('mic'), micStatus: document.getElementById('micstatus'),
};
ui.name.value = store.get('name', 'Gorilla' + Math.floor(100 + Math.random() * 900));
ui.color.value = store.get('color', FUR[Math.floor(Math.random() * FUR.length)]);
ui.room.value = new URLSearchParams(location.search).get('room') || store.get('room', 'main');
avatar.setColor(ui.color.value);
ui.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.name.blur(); });
ui.name.addEventListener('change', () => store.set('name', ui.name.value.trim().slice(0, 16) || 'Gorilla'));
ui.color.addEventListener('input', () => { avatar.setColor(ui.color.value); store.set('color', ui.color.value); });

const remotes = new RemotePlayers(scene);
portalGun.remotePairs = () => remotes.portalPairs(); // friends' portals work for you too
let netText = 'Offline';
const net = new Net({
  getState: () => ({ name: ui.name.value.trim().slice(0, 16) || 'Gorilla', color: ui.color.value, d: packPlayer(player, portalGun.netGun(), portalGun.netPortals()) }),
  onState: (id, msg) => remotes.receive(id, msg),
  onLeave: (id) => remotes.remove(id),
  onStatus: (text) => { netText = text; },
});
// Voice chat (audio is created on the first click; see initAudio below).
const voice = new Voice({ getAudio: () => audio, getPlayers: () => remotes.players });
net.onPeer = (peer) => voice.attachPeer(peer);
setInterval(() => voice.sync(), 1000);
const MIC_TEXT = {
  off: ['Turn on mic', 'Voice chat: mic off (you can still hear others)'],
  on: ['Mute', 'Voice chat: mic on'],
  muted: ['Unmute', 'Voice chat: muted'],
  blocked: ['Turn on mic', 'Mic permission was blocked: allow it in the browser settings'],
  unavailable: ['Turn on mic', 'No microphone found'],
};
function updateMicUi() {
  const [btn, text] = MIC_TEXT[voice.micState];
  ui.mic.textContent = btn;
  ui.micStatus.textContent = text;
}
ui.mic.addEventListener('click', async () => {
  initAudio();
  if (voice.micTrack) voice.toggleMute();
  else await voice.enableMic();
  updateMicUi();
});
updateMicUi();

function joinRoom() {
  remotes.clear();
  net.join(ui.room.value);
  ui.room.value = net.room;
  store.set('room', net.room);
}
ui.join.addEventListener('click', joinRoom);
ui.room.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
ui.invite.addEventListener('click', async () => {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('room', net.room || ui.room.value);
  try { await navigator.clipboard.writeText(url.href); ui.invite.textContent = 'Copied!'; }
  catch { ui.invite.textContent = url.href; }
  setTimeout(() => (ui.invite.textContent = 'Copy invite link'), 2500);
});
joinRoom();
addEventListener('pagehide', () => net.goodbye());

// ---------- In-world computer (screen + keyboard) ----------
const settings = {
  turnMode: ['snap', 'smooth', 'off'].includes(store.get('turn', 'snap')) ? store.get('turn', 'snap') : 'snap',
};
voice.enabled = store.get('vc', '1') === '1';
const computer = new Computer(scene, world, [0, -3], {
  getInfo: () => ({
    room: net.room || ui.room.value,
    status: netText,
    names: [ui.name.value || 'You', ...[...remotes.players.values()].map((p) => p.avatar._name)],
    mic: voice.micState,
    name: ui.name.value,
    color: ui.color.value,
    voiceOn: voice.enabled,
    turnMode: settings.turnMode,
  }),
  joinRoom: (code) => { ui.room.value = code; joinRoom(); },
  setName: (name) => { ui.name.value = name; store.set('name', name); },
  setColor: (hex) => { ui.color.value = hex; avatar.setColor(hex); store.set('color', hex); },
  setVoice: async (on) => { initAudio(); store.set('vc', on ? '1' : '0'); await voice.setEnabled(on); updateMicUi(); },
  setTurnMode: (mode) => { settings.turnMode = mode; store.set('turn', mode); },
  onKey: (hand) => {
    keyClick();
    const act = sources[hand]?.gamepad?.hapticActuators?.[0];
    if (act?.pulse) act.pulse(0.3, 15);
  },
});
const desktop = new DesktopSim(renderer.domElement);

// ---------- XR controllers ----------
// grips[0] = left hand, grips[1] = right hand (mapped by handedness, not by index).
const grips = [null, null];
const sources = [null, null];
// rays[s]: the controller's pointing ray (target ray), used to aim the portal gun.
const rays = [null, null];
for (let i = 0; i < 2; i++) {
  const grip = renderer.xr.getControllerGrip(i);
  const ray = renderer.xr.getController(i);
  rig.add(grip, ray);
  grip.addEventListener('connected', (e) => {
    const side = e.data.handedness === 'left' ? 0 : e.data.handedness === 'right' ? 1 : null;
    if (side === null) return;
    grips[side] = grip; rays[side] = ray; sources[side] = e.data;
  });
  grip.addEventListener('disconnected', () => {
    for (let s = 0; s < 2; s++) if (grips[s] === grip) { grips[s] = null; rays[s] = null; sources[s] = null; }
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
function keyClick() {
  if (!audio) return;
  const t = audio.currentTime;
  const o = audio.createOscillator(); o.type = 'square'; o.frequency.value = 1400;
  const g = audio.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.06);
}
function blip(freq, sweep, len) {
  if (!audio) return;
  const t = audio.currentTime;
  const o = audio.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * sweep, t + len);
  const g = audio.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len + 0.02);
}
// Teleport whoosh: noise swept from high to low.
function warpSound() {
  if (!audio) return;
  const t = audio.currentTime, len = 0.45;
  const buf = audio.createBuffer(1, Math.floor(audio.sampleRate * len), audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = audio.createBufferSource(); src.buffer = buf;
  const f = audio.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
  f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + len);
  const g = audio.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(f).connect(g).connect(audio.destination); src.start(t);
}
function buzz(i, strength, ms) {
  const gp = sources[i]?.gamepad;
  const act = gp?.hapticActuators?.[0];
  if (act?.pulse) act.pulse(strength, ms);
  else if (gp?.vibrationActuator?.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength });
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
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'KeyV') thirdPerson = !thirdPerson;
  if (e.code === 'KeyC') avatar.debug.visible = !avatar.debug.visible;
  if (e.code === 'KeyR') player.respawn();
  if (!renderer.xr.isPresenting) {
    if (e.code === 'KeyF') portalGun.desktopToggle();
    if (e.code === 'Digit1') portalGun.fire(0);
    if (e.code === 'Digit2') portalGun.fire(1);
  }
});
// Desktop: left click shoots green, right click purple (once the mouse is captured).
renderer.domElement.addEventListener('mousedown', (e) => {
  if (renderer.xr.isPresenting || document.pointerLockElement !== renderer.domElement) return;
  if (e.button === 0) portalGun.fire(0);
  if (e.button === 2) portalGun.fire(1);
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

// Turning with the right stick: snap, smooth or off (set on the computer).
let turnReady = true;
const prevButtons = [[], []];
const grabbing = [false, false];
function pollGamepads(dt) {
  for (let s = 0; s < 2; s++) {
    const gp = sources[s]?.gamepad;
    if (!gp) continue;
    if (s === 1) {
      const x = gp.axes[2] ?? 0;
      if (settings.turnMode === 'snap') {
        if (Math.abs(x) > 0.7 && turnReady) { player.turn(-Math.sign(x) * THREE.MathUtils.degToRad(CONFIG.snapTurnDegrees)); turnReady = false; }
        if (Math.abs(x) < 0.3) turnReady = true;
      } else if (settings.turnMode === 'smooth' && Math.abs(x) > 0.15) {
        const k = (Math.abs(x) - 0.15) / 0.85;
        player.turn(-Math.sign(x) * k * THREE.MathUtils.degToRad(CONFIG.smoothTurnSpeed) * dt);
      }
    }
    // Lower face button (A / X) toggles collider debug, upper (B / Y) respawns.
    const pressed = (b) => gp.buttons[b]?.pressed && !prevButtons[s][b];
    const hasGun = portalGun.held === s;
    if (pressed(4) && !hasGun) avatar.debug.visible = !avatar.debug.visible;
    if (pressed(3)) { voice.toggleMute(); updateMicUi(); } // thumbstick click: mute / unmute
    if (pressed(5)) player.respawn();
    // Grip holds the portal gun; trigger shoots green, A / X shoots purple.
    const holding = !!gp.buttons[1]?.pressed;
    if (holding && !grabbing[s]) portalGun.tryGrab(s);
    if (!holding && grabbing[s]) portalGun.releaseHand(s);
    grabbing[s] = holding;
    if (hasGun && pressed(0)) portalGun.fire(0);
    if (hasGun && pressed(4)) portalGun.fire(1);
    // Fingers: trigger curls the index finger, grip the middle, a thumb on the buttons the thumb.
    const touched = (b) => !!(gp.buttons[b]?.touched || gp.buttons[b]?.pressed);
    const c = xrInput.handCurls[s];
    c[0] = gp.buttons[0]?.value ?? 0;
    c[1] = gp.buttons[1]?.value ?? 0;
    c[2] = touched(3) || touched(4) || touched(5) ? 1 : 0;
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
const xrInput = { head: new THREE.Vector3(), headQuat: new THREE.Quaternion(), hands: [null, null], handQuats: [null, null], handCurls: [[0, 0, 0], [0, 0, 0]] };
const desktopCurls = [[0, 0, 0], [0, 0, 0]];
const aimQuat = new THREE.Quaternion();
const handLocal = [new THREE.Vector3(), new THREE.Vector3()];

renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  let input;

  if (renderer.xr.isPresenting && frame) {
    pollGamepads(dt);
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
        xrInput.handQuats[s] = g.quaternion;
      } else xrInput.hands[s] = xrInput.handQuats[s] = null;
    }
    input = xrInput;
  } else {
    input = desktop.update(dt);
    // Desktop: the gun hand makes a fist around it.
    desktopCurls[1][0] = desktopCurls[1][1] = desktopCurls[1][2] = portalGun.held === 1 ? 1 : 0;
    desktopCurls[1][0] *= 0.35;
    input.handCurls ??= desktopCurls;
    camera.position.copy(input.head);
    camera.quaternion.copy(input.headQuat);
  }

  player.update(dt, input);
  portalGun.aimFromHead = !renderer.xr.isPresenting;
  // In VR the gun points where the controller points (its target ray, not its grip).
  const gunRay = portalGun.held !== null ? rays[portalGun.held] : null;
  portalGun.aimQuat = gunRay && gunRay.visible ? gunRay.getWorldQuaternion(aimQuat) : null;
  portalGun.update(dt);
  const firstPerson = renderer.xr.isPresenting || !thirdPerson;
  avatar.update(player, { showHead: !firstPerson, dt });
  remotes.update(dt);
  voice.update(player.headPos, player.headQuat);
  computer.update(dt, player);

  // Keep the shadow area centred on the player.
  sun.target.position.copy(player.torsoPos);
  sun.position.copy(player.torsoPos).add(SUN_OFFSET);

  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.1;
    ui.status.textContent = `${netText} · ${remotes.count + 1} player${remotes.count ? 's' : ''}`;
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
window.__game = { portalGun, player, desktop, world, rig, net, remotes, voice, computer, settings };
