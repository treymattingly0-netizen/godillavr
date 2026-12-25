import * as THREE from 'three';
import { CONFIG } from './config.js?v=261225.0101.b26f';
import { World, HALL } from './world.js?v=261225.0101.b26f';
import { Player } from './player.js?v=261225.0101.b26f';
import { Avatar } from './avatar.js?v=261225.0101.b26f';
import { DesktopSim } from './desktop.js?v=261225.0101.b26f';
import { Net, MAX_PLAYERS } from './net.js?v=261225.0101.b26f';
import { RemotePlayers, packPlayer } from './remote.js?v=261225.0101.b26f';
import { Voice } from './voice.js?v=261225.0101.b26f';
import { Computer } from './computer.js?v=261225.0101.b26f';
import { HollowPurple } from './purple.js?v=261225.0101.b26f';
import { King } from './king.js?v=261225.0101.b26f';
import { Saiyan } from './saiyan.js?v=261225.0101.b26f';
import { Regrow } from './regrow.js?v=261225.0101.b26f';
import { Simian } from './simian.js?v=261225.0101.b26f';
import { Ninja } from './ninja.js?v=261225.0101.b26f';
import { OneHit } from './hero.js?v=261225.0101.b26f';
import { ShrineView } from './shrine.js?v=261225.0101.b26f';
import { Domain } from './domain.js?v=261225.0101.b26f';
import { Gore } from './gore.js?v=261225.0101.b26f';
import { Herd, Spawner } from './npc.js?v=261225.0101.b26f';
import { Stands } from './stands.js?v=261225.0101.b26f';
import { stopped } from './clock.js?v=261225.0101.b26f';
import { tickFx } from './orbfx.js?v=261225.0101.b26f';
import { Rounds, mapOf } from './rounds.js?v=261225.0101.b26f';
import { MAPS } from './maps.js?v=261225.0101.b26f';
import { Lobby, Board, Banner, PICK } from './lobby.js?v=261225.0101.b26f';
import { XRInput } from './xrinput.js?v=261225.0101.b26f';
import { getAudio, unlockAudio, resumeAudio, keyClick, touchSound, roundSound } from './sfx.js?v=261225.0101.b26f';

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

let rounds = null; // (?lobby=0 leaves out the lobby and the rounds: you're just on the map, for testing)
function joinRoom() {
  remotes.clear();
  herd.leave();
  rounds?.reset();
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
if (new URLSearchParams(location.search).get('lobby') !== '0') {
  rounds = new Rounds(net, remotes.players, () => ui.name.value.trim().slice(0, 16), { phase: phaseChanged, stage: () => { if (place === 'lobby') { banner.say(mapOf(rounds.map).name, 'Now pick a PvP mode', 2.5); roundSound('tick'); } }, out: () => { banner.say("YOU'RE OUT!", 'Watch the board in the lobby', 4, '#ff8a7a'); roundSound('out'); } });
  net.onRound = (msg) => rounds.receive(msg);
  net.onVote = (peerId, msg) => rounds.receiveVote(peerId, msg);
}
joinRoom();
addEventListener('pagehide', () => net.goodbye());
addEventListener('pageshow', (e) => { if (e.persisted) joinRoom(); }); // "back" to a page we said goodbye from

// ---------- In-world computer (screen + keyboard) ----------
const settings = {
  turnMode: ['snap', 'smooth', 'off'].includes(store.get('turn', 'snap')) ? store.get('turn', 'snap') : 'snap',
};
voice.enabled = store.get('vc', '1') === '1';
// During a round there's a wait after each change of power (the owner's wish). In the lobby you can change as often as you like.
let swapAt = 0;
const swapWait = () => (rounds?.phase === 'play' ? Math.max(0, Math.ceil((swapAt - performance.now()) / 1000)) : 0);
const computerApi = {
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
    powersOn: purple.wanted,
    powersNow: purple.enabled,
    round: rounds && {
      playing: rounds.phase === 'play', stage: rounds.stage, left: Math.ceil(rounds.left), map: rounds.map, mode: rounds.mode, ready: rounds.mine.ready, readyCount: rounds.readyCount, count: rounds.who.size,
    },
    fighter: purple.fighter,
    wait: swapWait(),
  }),
  joinRoom: (code) => { ui.room.value = code; joinRoom(); },
  setName: (name) => { ui.name.value = name; store.set('name', name); },
  setColor: (hex) => { ui.color.value = hex; avatar.setColor(hex); store.set('color', hex); },
  setVoice: async (on) => { unlockAudio(); store.set('vc', on ? '1' : '0'); await voice.setEnabled(on); updateMicUi(); },
  toggleMic,
  setPowers: (on) => { purple.enabled = on; store.set('powers', on ? '1' : '0'); },
  // false: not yet
  setFighter: (id) => {
    if (id === purple.fighter) return true;
    if (swapWait()) return false;
    if (rounds?.phase === 'play') swapAt = performance.now() + CONFIG.rounds.swap * 1000;
    purple.fighter = id; store.set('fighter', id);
    return true;
  },
  swapWait,
  getFighter: () => purple.fighter,
  setTurnMode: (mode) => { settings.turnMode = mode; store.set('turn', mode); },
  onKey: (hand) => {
    keyClick();
    xrInput.pulse(hand, 0.3, 15);
  },
  onPad: (hand) => { keyClick(); xrInput.pulse(hand, 0.8, 60); },
  // A button in the Hall of Powers. Picking one there also switches powers on, for Free Play.
  pickPower: (f, hand) => {
    computerApi.onPad(hand);
    if (!computerApi.setFighter(f.id)) { banner.say(`WAIT ${swapWait()} SECONDS`, 'then you can change power again', 2, '#ff8a7a'); return; }
    computerApi.setPowers(true); roundSound('go'); banner.say(f.name, 'is your power now', 1.8, f.color);
  },
  toggleReady: () => rounds.toggleReady(),
};
const computer = new Computer(scene, world, [0, -3], computerApi);

// ---------- The lobby and the rounds ----------
const banner = new Banner(rig), board = rounds && new Board(rounds), lobby = rounds && new Lobby(scene, world, computerApi, board);
if (rounds) { // the board on the map, above the computer
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), board.material), back = new THREE.Mesh(new THREE.BoxGeometry(3.32, 1.72, 0.08), new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.6 }));
  m.position.set(0, 2.72, -3.75); back.position.set(0, 2.72, -3.8); back.castShadow = true;
  scene.add(m, back);
}
let place = null, lastTick = 0; // place: 'lobby' or 'map', where you are
function phaseChanged(phase, joined = false) {
  if (phase === 'play' && !joined) swapAt = 0;
  if (phase === 'play') { banner.say(rounds.rules.name, rounds.rules.about); roundSound('go'); }
  else {
    const l = joined ? null : rounds.last; // (old news for who just came in)
    if (l) roundSound('end');
    if (l?.w.length) banner.say(l.w.length > 1 ? "IT'S A TIE!" : `${l.w[0]} WINS!`, l.w.length > 1 ? l.w.join(', ') : 'Now vote for the next round', 5); else if (l) banner.say('ROUND OVER', 'Now vote for the next round', 4);
    if (herd.mine) herd.clear();
  }
  place = null; // everyone starts afresh, also who is there already
}
// Where you come back: on the rug in the lobby, or on the map, in a fight as far from the others as possible.
player.home = rounds && ((out) => {
  if (!rounds.playing) return lobby.spot(out);
  if (!rounds.rules.spread) return out.set((Math.random() - 0.5) * 3, CONFIG.spawn[1], (Math.random() - 0.5) * 3);
  const all = MAPS.find((m) => m.id === rounds.map).spawns, others = [...remotes.players.values()].map((p) => p.state.torsoPos).filter((p) => p.z < HALL);
  // At the start of a round everyone picks at the same moment, before they see where the others went: then it goes by
  // everyone's place in the same sorted list, so no two get the same spot.
  const ids = [net.id, ...[...remotes.players.values()].map((p) => p.peerId)].map(String).sort(), spot = (id) => all[(ids.indexOf(String(id)) + rounds.n) % all.length];
  if (!others.length) { const s = spot(net.id); return out.set(s[0] + Math.random() - 0.5, CONFIG.spawn[1], s[1] + Math.random() - 0.5); }
  for (const p of remotes.players.values()) if (p.state.torsoPos.z >= HALL) { const s = spot(p.peerId); others.push({ x: s[0], z: s[1] }); }
  let best = null, most = -1;
  for (const s of all) { const d = Math.min(40, ...others.map((p) => Math.hypot(p.x - s[0], p.z - s[1]))) + Math.random() * 4; if (d > most) { most = d; best = s; } }
  return out.set(best[0] + (Math.random() - 0.5), CONFIG.spawn[1], best[1] + (Math.random() - 0.5));
});
// Off to the lobby or the map, in one piece.
function go(where) {
  place = where;
  const fight = where === 'map';
  purple.peace = !fight; purple.forced = fight && !!rounds.rules.powers;
  lobby.show(!fight);
  domain.clear(); stands.clear();
  player.freeze(false); player.torn = true; respawn(); // (as if you'd died: nothing is left of what you were doing)
  player.turn(-player.headYaw);
  if (!fight && rounds.phase === 'lobby' && performance.now() > banner._until) banner.say(PICK[rounds.stage], 'Slap a button on the ground to vote', 4);
}
function runRounds(dt, input) {
  rounds.update();
  const where = rounds.playing ? 'map' : 'lobby';
  // (someone who just lost their last life first lies there for a moment)
  if (place === 'lobby' && lobby.lost(player.torsoPos)) player.respawn();
  if (where !== place && !(player.torn && place === 'map' && rounds.phase === 'play')) go(where);
  const s = Math.ceil(rounds.left);
  if (s !== lastTick) { lastTick = s; if (rounds.phase === 'lobby' && rounds.stage === 'mode' && place === 'lobby' && s > 0 && s <= 3) { banner.say(String(s), 'Get ready!', 1.2); roundSound('tick'); } else if (rounds.playing && s === 10 && rounds.rules.spread) banner.say('10 SECONDS LEFT', '', 2); }
  board.update(dt);
  banner.update(dt, input);
}
// After dying: back at the start with a fresh body. (There's no button for it, the owner's wish.)
function respawn() { if (!player.frozen) { player.mend(); gore.clean(player); } }
const desktop = new DesktopSim(renderer.domElement);

// ---------- XR controllers ----------
const xrInput = new XRInput(renderer, rig, {
  turn: (radians) => player.turn(radians),
  doubleA: () => saiyan.toggleFlight(),
}, settings);

// ---------- Blue, Red and Hollow Purple ----------
const gore = new Gore(scene, renderer, world, remotes, { wayAt: (at) => purple.purpleWay(at) ?? king.wayAt(at) ?? hero.wayAt(at) ?? saiyan.wayAt(at) ?? simian.wayAt(at) ?? ninja.wayAt(at) });
const powerApi = {
  // hit.by: the attack. Many cuts of the same barrage are one attack.
  hurt: (who, hit) => {
    if (who.state.torn || (who.me && place === 'lobby')) return;
    const killer = remotes.attacker;
    if (who.me) stands.flinch();
    who.hitFrom = who.state.torsoPos.clone().sub(hit.dir); // (an NPC runs away from there)
    gore.hit(who, hit);
    if (hit.torn && CONFIG.gore.on) { who.state.tear(); if (who.me) { backAt = performance.now() + CONFIG.gore.dead * 1000; rounds?.died(killer); } }
    if (who.npc) herd.attacked(who, hit.by);
  },
  tally: (who, what) => gore.tally(who, what),
  attacked: (who, by) => { if (who.npc) herd.attacked(who, by); }, // without a wound
  send: (k, o, v, tilt) => net.sendShot(k, o, v, tilt),
  pulse: (hand, strength, ms) => xrInput.pulse(hand, strength, ms),
};
const purple = new HollowPurple(scene, world, player, avatar, remotes, powerApi);
purple.enabled = store.get('powers', '0') === '1'; // off until you switch it on
{ const f = store.get('fighter', 'strongest'); if (['king', 'onehit', 'saiyan', 'simian', 'ninja', 'toll', 'jest'].includes(f)) purple.fighter = f; }
const king = new King(scene, world, player, remotes, purple, powerApi);
const hero = new OneHit(scene, world, player, avatar, remotes, purple, powerApi, (gone) => { gore.gone(gone); king.marks.quads.forget(gone); });
king.ruin = purple.ruin = hero.ruin;
const saiyan = new Saiyan(scene, world, player, remotes, purple, hero.ruin, hero.puffs, powerApi);
const simian = new Simian(scene, world, player, remotes, purple, hero.ruin, hero.puffs, powerApi);
const ninja = new Ninja(scene, world, player, remotes, purple, hero.ruin, hero.puffs, powerApi);
const stands = new Stands(scene, world, player, remotes, purple, hero.ruin, hero.puffs, [[sun, 0.3], [skyLight, 0.75]], powerApi);
if (lobby) lobby.hall.puffs = hero.puffs;
const regrow = new Regrow(player, remotes, purple, hero.puffs, powerApi);
let backAt = 0; // when you're back in one piece (real time: slow devices don't stay dead longer)
const spawner = new Spawner(scene, world, herd, (hand) => xrInput.pulse(hand, 0.8, 60));
const domain = new Domain(scene, player, remotes, purple, king, powerApi);
saiyan.allowed = (spot) => domain.allows(spot);
domain.decides = () => herd.mine; domain.puffs = hero.puffs;
herd.onDomain = (npc) => domain.castFor(npc);
if (lobby) { computer.update(1, player); spawner.update(0, player); board.update(1); lobby.photograph(renderer, scene); }
{ // Prepare how all of that looks now, so it doesn't stutter the first time (see Gore.warmUp).
  const shrine = new ShrineView(scene, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), avatar.fur.color);
  shrine.storm.show(new THREE.Vector3(), new THREE.Vector3(), 0);
  const all = [shrine.root, shrine.lake, shrine.dome, ...king.samples(), ...hero.samples(), ...saiyan.samples(), ...simian.samples(), ...ninja.samples(), ...stands.samples()];
  for (const o of all) o.traverse((m) => { m.frustumCulled = false; });
  gore.warmGroup.add(...all);
  king.warm = hero.warm = hero.ruin.warm = 20;
}
net.onShot = (k, o, v, id, tilt) => {
  if (k > 16) stands.receive(k, o, v, id, tilt);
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
    session.addEventListener('end', () => { session = null; if (rounds) rounds.awake = false; vrButton.textContent = 'Enter VR'; player.resetHands(); });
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
renderer.domElement.addEventListener('click', () => { unlockAudio(); if (rounds) rounds.awake = true; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeAudio(); });

// ---------- Options ----------
let thirdPerson = false;
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (rounds) rounds.awake = true;
  if (e.code === 'KeyV') thirdPerson = !thirdPerson;
  if (e.code === 'KeyG' && !e.repeat) domain.shaking.tap();
  if (e.code === 'KeyH' && !e.repeat) saiyan.toggleFlight();
  if (e.code === 'KeyN' && !e.repeat && place !== 'lobby') { if (e.shiftKey) herd.clear(); else herd.add(); }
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
    desktop.ninja = ninja.on; desktop.stand = stands.on; desktop.orb = ninja.orb?.i ?? -1;
    desktop.raise = simian.on; desktop.club = simian.big?.i ?? -1;
    input = desktop.update(dt);
    camera.position.copy(input.head);
    camera.quaternion.copy(input.headQuat);
  }

  // Stopped time (js/stands.js): whoever is caught in it can't move, and nothing that's flying or falling does.
  stands.halt(dt);
  const flow = stopped() ? 0 : dt;

  // What your powers see: an arm that came off can't do anything (js/player.js looks at that itself).
  const able = player.lost(0) || player.lost(1) ? { ...input, hands: input.hands.map((h, i) => (player.lost(i) ? null : h)) } : input;
  const [dl, dr] = xrInput.domainHands; // A + grip, and for the King X + grip too
  domain.update(flow, renderer.xr.isPresenting ? dr && (purple.chosen || dl) : desktop.keys.has('KeyG'), able, !renderer.xr.isPresenting);
  if (player.torn && performance.now() >= backAt) respawn();
  if (rounds) { if (renderer.xr.isPresenting) rounds.awake = true; runRounds(dt, input); }
  const vr = renderer.xr.isPresenting;
  saiyan.fly(dt, vr ? xrInput.stick : desktop.stick);
  player.update(dt, input);
  herd.update(dt);
  domain.contain(); // nobody walks out of a domain
  const firstPerson = renderer.xr.isPresenting || !thirdPerson;
  avatar.update(player, !firstPerson, dt);
  remotes.update(dt);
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
  spawner.update(dt, player);
  // You hear from where you really look, also while your body is frozen.
  voice.update(eye, earQuat.copy(input.headQuat).premultiply(rig.quaternion), player.torn);
  if (place === 'lobby') lobby.update(dt, player); else computer.update(dt, player);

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
    renderer.render(scene, tpCamera);
  } else {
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
window.__game = { CONFIG, player, desktop, world, rig, net, remotes, voice, computer, settings, purple, king, hero, saiyan, simian, ninja, stands, regrow, domain, gore, herd, spawner, rounds, lobby, board, banner, get place() { return place; }, avatar, xrInput, camera, renderer };
