import * as THREE from 'three';
import { CONFIG } from './config.js?v=261226.0233.b5f9';
import { World } from './world.js?v=261226.0233.b5f9';
import { Player } from './player.js?v=261226.0233.b5f9';
import { Avatar } from './avatar.js?v=261226.0233.b5f9';
import { DesktopSim } from './desktop.js?v=261226.0233.b5f9';
import { Net, MAX_PLAYERS } from './net.js?v=261226.0233.b5f9';
import { RemotePlayers, packPlayer } from './remote.js?v=261226.0233.b5f9';
import { Voice } from './voice.js?v=261226.0233.b5f9';
import { Computer } from './computer.js?v=261226.0233.b5f9';
import { HollowPurple } from './purple.js?v=261226.0233.b5f9';
import { King } from './king.js?v=261226.0233.b5f9';
import { Saiyan } from './saiyan.js?v=261226.0233.b5f9';
import { Regrow } from './regrow.js?v=261226.0233.b5f9';
import { Simian } from './simian.js?v=261226.0233.b5f9';
import { Ninja } from './ninja.js?v=261226.0233.b5f9';
import { OneHit } from './hero.js?v=261226.0233.b5f9';
import { ShrineView } from './shrine.js?v=261226.0233.b5f9';
import { Domain } from './domain.js?v=261226.0233.b5f9';
import { Gore } from './gore.js?v=261226.0233.b5f9';
import { Herd, Spawner } from './npc.js?v=261226.0233.b5f9';
import { Stands } from './stands.js?v=261226.0233.b5f9';
import { Arsenal } from './arsenal.js?v=261226.0233.b5f9';
import { Hold } from './hold.js?v=261226.0233.b5f9';
import { Mirror } from './mirror.js?v=261226.0233.b5f9';
import { ROSTER, KIT } from './roster.js?v=261226.0233.b5f9';
import { stopped } from './clock.js?v=261226.0233.b5f9';
import { tickFx } from './orbfx.js?v=261226.0233.b5f9';
import { XRInput } from './xrinput.js?v=261226.0233.b5f9';
import { getAudio, unlockAudio, resumeAudio, keyClick, touchSound } from './sfx.js?v=261226.0233.b5f9';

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

const skyLight = new THREE.HemisphereLight(0xdff2ff, 0x5a6b4a, 1.2);
scene.add(skyLight);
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
world.addBox([0, -6, 0], [200, 12, 200], new THREE.MeshStandardMaterial({ map: plateTex, roughness: 1 }), { castShadow: false, surface: 'grass' });
world.ground = world.boxes[0];

// A few test blocks off to the side for climbing / wall practice. Delete freely.
// (breakable: One Hit Kill's strongest punch shatters them for a while)
const B = { breakable: true };
const blockMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
world.addBox([0, 0.25, -8], [3, 0.5, 3], blockMat(0xc9a27e), B);   // low step
world.addBox([5, 0.75, -9], [2.5, 1.5, 2.5], blockMat(0xb08968), B); // waist-high block
const ice = { slip: CONFIG.iceSlip, surface: 'ice', breakable: true };
world.addBox([-6, 2, -10], [6, 4, 1], blockMat(0x8d99ae), ice);  // slippery grey wall
world.addBox([-6, 0.05, -4], [5, 0.1, 5], blockMat(0x9aa5b8), ice); // slippery grey ice patch
world.addBox([9, 3, -3], [1.2, 6, 1.2], blockMat(0x9c6644), B);     // pillar

// ---------- Player ----------
const rig = new THREE.Group(); // play-space origin; moving this moves the player
scene.add(rig);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.03, 300);
rig.add(camera);
const tpCamera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 300);

const player = new Player(world, rig);
player.respawn();

const avatar = new Avatar(scene);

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

const remotes = new RemotePlayers(scene, world);
remotes.locals.push({ me: true, state: player, avatar });
let netText = 'Offline';
const net = new Net({
  getState: () => ({ name: ui.name.value.trim().slice(0, 16) || 'Gorilla', color: ui.color.value, d: packPlayer(player) }),
  onState: (id, msg) => remotes.receive(id, msg),
  onLeave: (id) => remotes.remove(id),
  onStatus: (text) => { netText = text; },
});
const herd = new Herd(scene, world, remotes, net); // NPC gorillas
// Voice chat (audio is created on the first click; see sfx.js).
const voice = new Voice({ getAudio, getPlayers: () => remotes.players });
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
async function toggleMic() {
  unlockAudio();
  if (voice.micTrack) voice.toggleMute();
  else await voice.enableMic();
  updateMicUi();
}
ui.mic.addEventListener('click', toggleMic);
voice.onMicChange = updateMicUi;
updateMicUi();

function joinRoom() {
  remotes.clear();
  herd.leave();
  net.join(ui.room.value);
  ui.room.value = net.room;
  store.set('room', net.room);
  // Came in through an invite link, then switched rooms: a reload should stay in the new room.
  const url = new URL(location.href);
  if (url.searchParams.has('room')) { url.searchParams.set('room', net.room); history.replaceState(null, '', url); }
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
addEventListener('pageshow', (e) => { if (e.persisted) joinRoom(); }); // "back" to a page we said goodbye from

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
    purpleDays: purple.daysLeft,
    powersOn: purple.enabled,
    fighter: purple.fighter,
  }),
  joinRoom: (code) => { ui.room.value = code; joinRoom(); },
  setName: (name) => { ui.name.value = name; store.set('name', name); },
  setColor: (hex) => { ui.color.value = hex; avatar.setColor(hex); store.set('color', hex); },
  setVoice: async (on) => { unlockAudio(); store.set('vc', on ? '1' : '0'); await voice.setEnabled(on); updateMicUi(); },
  toggleMic,
  setPowers: (on) => { purple.enabled = on; store.set('powers', on ? '1' : '0'); },
  setFighter: (id) => { purple.fighter = id; store.set('fighter', id); },
  setTurnMode: (mode) => { settings.turnMode = mode; store.set('turn', mode); },
  onKey: (hand) => {
    keyClick();
    xrInput.pulse(hand, 0.3, 15);
  },
});
// After dying: back at the start with a fresh body. (There's no button for it, the owner's wish.)
function respawn() {
  if (player.frozen) return;
  const at = arsenal.again !== null && player.rig.position.y > CONFIG.killY + 5 ? player.rig.position.clone() : null; // (someone who gets up where they fell)
  player.mend(); gore.clean(player);
  if (at) { player.rig.position.copy(at); player.resetHands(); }
}
const desktop = new DesktopSim(renderer.domElement);

// ---------- XR controllers ----------
const xrInput = new XRInput(renderer, rig, {
  turn: (radians) => player.turn(radians),
  doubleA: () => saiyan.toggleFlight(),
}, settings);

// ---------- Blue, Red and Hollow Purple ----------
const gore = new Gore(scene, renderer, world, remotes, { wayAt: (at) => purple.purpleWay(at) ?? king.wayAt(at) ?? hero.wayAt(at) ?? saiyan.wayAt(at) ?? simian.wayAt(at) ?? ninja.wayAt(at) ?? arsenal.wayAt(at) });
const powerApi = {
  // hit.by: the attack. Many cuts of the same barrage are one attack.
  hurt: (who, hit) => {
    if (who.state.torn) return false;
    if (who.me && !arsenal.guard(hit)) return false; // (it bounced off)
    if (who.me && hero.shrug(hit)) return false; // (he couldn't care less)
    if (who.me) stands.flinch();
    who.hitFrom = who.state.torsoPos.clone().sub(hit.dir); // (an NPC runs away from there)
    gore.hit(who, hit);
    if (hit.torn && CONFIG.gore.on) { who.state.tear(); if (who.me) backAt = performance.now() + (arsenal.again ?? CONFIG.gore.dead) * 1000; }
    if (who.npc) herd.attacked(who, hit.by);
    return true;
  },
  tally: (who, what) => gore.tally(who, what),
  attacked: (who, by) => { if (who.npc) herd.attacked(who, by); }, // without a wound
  send: (k, o, v, tilt) => net.sendShot(k, o, v, tilt),
  pulse: (hand, strength, ms) => xrInput.pulse(hand, strength, ms),
};
const apiOf = (src) => ({ ...powerApi, hurt: (who, hit) => powerApi.hurt(who, { src, ...hit }) }); // (src: whose move it was, for who gets used to it)
const purple = new HollowPurple(scene, world, player, avatar, remotes, apiOf('strongest'));
purple.enabled = store.get('powers', '0') === '1'; // off until you switch it on
{ const f = store.get('fighter', 'strongest'); if (['king', 'onehit', 'saiyan', 'simian', 'ninja', 'toll', 'jest', ...ROSTER.map((r) => r.id)].includes(f)) purple.fighter = f; }
const king = new King(scene, world, player, remotes, purple, apiOf('king'));
const hero = new OneHit(scene, world, player, avatar, remotes, purple, apiOf('onehit'), (gone) => { gore.gone(gone); king.marks.quads.forget(gone); });
king.ruin = purple.ruin = hero.ruin;
const saiyan = new Saiyan(scene, world, player, remotes, purple, hero.ruin, hero.puffs, apiOf('saiyan'));
const simian = new Simian(scene, world, player, remotes, purple, hero.ruin, hero.puffs, apiOf('simian'));
const ninja = new Ninja(scene, world, player, remotes, purple, hero.ruin, hero.puffs, apiOf('ninja'));
const stands = new Stands(scene, world, player, remotes, purple, gore, hero.ruin, hero.puffs, [[sun, 0.3], [skyLight, 0.75]], { ...apiOf('stand'), undo: () => { for (const x of [purple, king, saiyan, arsenal]) x.undo(); } });
const arsenal = new Arsenal(scene, world, player, remotes, purple, hero.ruin, hero.puffs, apiOf('kit'));
// What a blade can cut out of the air: Blue and Red, slashes, and thrown cards
arsenal.cancels.push((owner, at, reach) => { let any = false; for (let i = purple.shots.length - 1; i >= 0; i--) { const s = purple.shots[i]; if (s.owner !== owner && s.kind < 2 && s.origin.clone().addScaledVector(s.dir, s.dist).distanceTo(at) < reach) { purple._end(i); any = true; } } return any; },
  (owner, at, reach) => { const n = king.waves.length; king.waves = king.waves.filter((w) => { const gone = w.owner !== owner && w.origin.clone().addScaledVector(w.dir, w.dist).distanceTo(at) < reach; if (gone) w.view.dispose(); return !gone; }); return king.waves.length < n; });
const hold = new Hold(scene, world, player, remotes, { gore, ninja, ruin: hero.ruin }, powerApi); // picking things up
const regrow = new Regrow(player, remotes, purple, hero.puffs, powerApi);
let backAt = 0; // when you're back in one piece (real time: slow devices don't stay dead longer)
const spawner = new Spawner(scene, world, herd, (hand) => xrInput.pulse(hand, 0.8, 60));
// In the mirror you see all of yourself, also your head (and a hat), which you don't see from inside it.
const mirror = new Mirror(scene, world, (on) => {
  const all = [avatar.head, arsenal.looks.get(remotes.locals[0])?.gear?.on.head];
  if (on) mirror.seen = all.map((o) => o?.visible);
  all.forEach((o, i) => { if (o) o.visible = on || mirror.seen[i]; });
});
const domain = new Domain(scene, player, remotes, purple, king, apiOf('domain'));
saiyan.allowed = (spot) => domain.allows(spot);
domain.decides = () => herd.mine; domain.puffs = hero.puffs;
herd.onDomain = (npc) => domain.castFor(npc);
{ // Prepare how all of that looks now, so it doesn't stutter the first time (see Gore.warmUp).
  const shrine = new ShrineView(scene, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), avatar.fur.color);
  shrine.storm.show(new THREE.Vector3(), new THREE.Vector3(), 0);
  const all = [shrine.root, shrine.lake, shrine.dome, ...king.samples(), ...hero.samples(), ...saiyan.samples(), ...simian.samples(), ...ninja.samples(), ...stands.samples(), ...arsenal.samples()];
  for (const o of all) o.traverse((m) => { m.frustumCulled = false; });
  gore.warmGroup.add(...all);
  king.warm = hero.warm = hero.ruin.warm = 20;
}
net.onShot = (k, o, v, id, tilt) => {
  if (k >= KIT) arsenal.receive(k, o, v, id, tilt);
  else if (k > 16) stands.receive(k, o, v, id, tilt);
  else if (k === 12) domain.verdict(o, tilt === 1);
  else if (k === 3 || k === 6) domain.receive(k, o, v, id, tilt);
  else if (k === 7) hero.receive(o, v, id, tilt);
  else if (k === 16) ninja.receive(o, v, id, tilt);
  else if (k > 12) simian.receive(k, o, v, id, tilt);
  else if (k > 7) saiyan.receive(k, o, v, id, tilt);
  else if (k > 3) king.receive(k, o, v, id, tilt);
  else purple.receive(k, o, v, id);
};
document.getElementById('purple').hidden = !purple.active;

// ---------- Sound + haptics on hand contact ----------
player.onHandContact = (i, speed, at) => {
  const surface = player.hands[i].surface = world.surfaceAt(at);
  const s = Math.min(1, speed / 4);
  if (s < 0.05) return;
  touchSound(surface, s);
  xrInput.pulse(i, 0.2 + 0.6 * s, 25);
};

// ---------- VR button ----------
const vrButton = document.getElementById('vr');
let session = null;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    vrButton.textContent = ok ? 'Enter VR' : 'VR not available';
    vrButton.disabled = !ok;
  }).catch(() => { vrButton.textContent = 'VR not available'; });
} else {
  vrButton.textContent = 'WebXR not available (needs HTTPS)';
  vrButton.disabled = true;
}
let entering = false;
vrButton.addEventListener('click', async () => {
  unlockAudio();
  if (session) { session.end(); return; }
  if (entering) return;
  entering = true;
  try {
    session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    session.addEventListener('end', () => { session = null; vrButton.textContent = 'Enter VR'; player.resetHands(); });
    session.addEventListener('visibilitychange', (e) => {
      // Headset taken off: it's about to sleep. If we host the room, let someone else take over.
      if (e.session.visibilityState === 'hidden') net.stepDown();
      else resumeAudio();
    });
    await renderer.xr.setSession(session);
    vrButton.textContent = 'Exit VR';
    gore.warmUp(); king.warm = hero.warm = hero.ruin.warm = 20;
    player.resetHands();
  } catch (e) {
    console.warn('Could not enter VR:', e);
    session?.end().catch(() => {});
    vrButton.textContent = 'Couldn\'t start VR, tap to try again';
  } finally { entering = false; }
});
renderer.domElement.addEventListener('click', unlockAudio);
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeAudio(); });

// ---------- Options ----------
let thirdPerson = false;
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'KeyV') thirdPerson = !thirdPerson;
  if (e.code === 'KeyG' && !e.repeat) domain.shaking.tap();
  if (e.code === 'KeyH' && !e.repeat) saiyan.toggleFlight();
  if (e.code === 'KeyN' && !e.repeat) { if (e.shiftKey) herd.clear(); else herd.add(); }
});

// ---------- HUD ----------
const handState = (h) => (!h.touching ? '-' : h.normal.y > 0.6 ? 'ground' : 'wall');
const hud = document.getElementById('stats');
let hudTimer = 0;

// ---------- Main loop ----------
const SUN_OFFSET = new THREE.Vector3(8, 15, 6);
const clock = new THREE.Clock();
const ear = new THREE.Vector3(), earQuat = new THREE.Quaternion();

renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  let input;

  if (renderer.xr.isPresenting && frame) {
    input = xrInput.read(frame, dt);
  } else {
    desktop.fists = hero.on || simian.on;
    desktop.ninja = ninja.on; desktop.stand = stands.on || arsenal.on; desktop.orb = ninja.orb?.i ?? -1;
    desktop.raise = simian.on; desktop.club = simian.big?.i ?? -1;
    input = desktop.update(dt);
    camera.position.copy(input.head);
    camera.quaternion.copy(input.headQuat);
  }

  // Time that runs backwards (js/stands.js, js/rewind.js): nobody moves by themselves then, and nothing that's flying or falling does.
  stands.halt(dt);
  const flow = stopped() ? 0 : dt;

  // What your powers see: an arm that came off can't do anything (js/player.js looks at that itself).
  const able = player.lost(0) || player.lost(1) ? { ...input, hands: input.hands.map((h, i) => (player.lost(i) ? null : h)) } : input;
  const [dl, dr] = xrInput.domainHands; // A + grip, and for the King X + grip too
  domain.update(flow, renderer.xr.isPresenting ? dr && !hold.has(1) && (purple.chosen || dl && !hold.has(0)) : desktop.keys.has('KeyG'), able, !renderer.xr.isPresenting);
  if (player.torn && !player.halted && performance.now() >= backAt) respawn();
  const vr = renderer.xr.isPresenting;
  saiyan.fly(dt, vr ? xrInput.stick : desktop.stick);
  arsenal.grow(flow);
  player.update(dt, input);
  herd.update(dt);
  domain.contain(); // nobody walks out of a domain
  const firstPerson = renderer.xr.isPresenting || !thirdPerson;
  avatar.update(player, !firstPerson, dt);
  remotes.update(dt);
  hold.update(flow);
  hold.busy(); // (a hand that holds something has no powers until hold.free)
  tickFx(renderer);
  purple.update(flow, { desktop: !renderer.xr.isPresenting });
  king.update(flow, able, { desktop: !renderer.xr.isPresenting });
  const eye = ear.copy(input.head).applyMatrix4(rig.matrixWorld);
  regrow.update(dt, vr ? xrInput.healHeld : desktop.keys.has('KeyB'));
  gore.update(flow, firstPerson ? eye : null);
  hero.update(flow, able, { desktop: !vr });
  saiyan.update(flow, able, { desktop: !vr, port: desktop.keys.has('KeyT'), kame: !vr && desktop.keys.has('KeyF') });
  simian.update(flow, able, { desktop: !vr, thumbs: vr ? xrInput.thumbs : [false, desktop.keys.has('KeyT')], blow: !vr && desktop.keys.has('KeyF') });
  ninja.update(flow);
  stands.update(dt, { thumbs: vr ? xrInput.thumbs : [false, desktop.keys.has('KeyT')], eye, fp: firstPerson });
  arsenal.update(flow, able, { desktop: !vr, thumbs: vr ? xrInput.thumbs : [false, desktop.keys.has('KeyT')] });
  hold.free();
  spawner.update(dt, player);
  // You hear from where you really look, also while your body is frozen.
  voice.update(eye, earQuat.copy(input.headQuat).premultiply(rig.quaternion), player.torn);
  computer.update(dt, player);

  // Keep the shadow area centred on the player.
  sun.target.position.copy(player.torsoPos);
  sun.position.copy(player.torsoPos).add(SUN_OFFSET);

  hudTimer -= dt;
  if (hudTimer <= 0 && !renderer.xr.isPresenting) { // (nobody can see the page in VR)
    hudTimer = 0.1;
    ui.status.textContent = `${netText} · ${remotes.count + 1}/${MAX_PLAYERS} players`;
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
    mirror.draw(renderer, tpCamera, dt);
    renderer.render(scene, tpCamera);
  } else {
    mirror.draw(renderer, camera, dt);
    renderer.render(scene, camera);
  }
});

function fitWindow() {
  if (renderer.xr.isPresenting) return; // done when VR ends
  // In VR, three.js copies the headset's projection into `camera`; put ours back.
  camera.fov = 75;
  for (const c of [camera, tpCamera]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', fitWindow);
renderer.xr.addEventListener('sessionend', fitWindow);

// For automated testing.
window.__game = { CONFIG, player, desktop, world, rig, net, remotes, voice, computer, settings, purple, king, hero, saiyan, simian, ninja, stands, arsenal, mirror, regrow, domain, gore, hold, herd, spawner, avatar, xrInput, camera, renderer };
