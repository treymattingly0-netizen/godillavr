import * as THREE from 'three';
import { CONFIG } from './config.js?v=261224.1824.d239';
import { MAX_PLAYERS } from './net.js?v=261224.1824.d239';
import { MAPS } from './maps.js?v=261224.1824.d239';
import { MODES, modeOf, mapOf, clockText } from './rounds.js?v=261224.1824.d239';

// An in-world computer: a big screen on a stand and a physical keyboard on a desk.
// Press keys by tapping them with your hands. ▲/▼ move between the pages
// (Room, Color, Name, Settings, Fighter); each page says which keys do what.

const PAGES = ['ROOM', 'COLOR', 'NAME', 'SETTINGS', 'FIGHTER', 'MAP', 'MODE'];
export const MAP_PAGE = PAGES.indexOf('MAP');
// The fighters: [id, name, color, how to use it]
const FIGHTERS = [
  ['strongest', 'STRONGEST GORILLA OF TODAY', '#c77dff', ['Hold grip to charge, trigger to fire. Left BLUE, right RED', 'HOLLOW PURPLE: charge both, touch hands, right trigger', 'INFINITE VOID: hold right grip + A for 5 seconds']],
  ['king', 'KING OF CAPUCHINS', '#ff6b5e', ['SLASH: hold a grip and swing that hand', 'BARRAGE: hold both grips with your hands together', 'MALEVOLENT SHRINE: hold both grips + X + A for 5 seconds']],
  ['onehit', 'ONE HIT KILL', '#ffa12e', ['Hold a FIST (grip + trigger), then punch. Longer = stronger', '2.5 s FIRE: big hit.   5 s RED: splits the ground in a cone', '7.5 s WIND: destroys the ground and whatever you punch']],
  ['saiyan', 'SUPER SAIYAN GORILLA', '#ffd23c', ['KAMEHAMEHA: hands together, squeeze, open. 3 s on target kills', 'TELEPORT: hand to side of head, look at a spot, then grip', 'FLY: tap A twice, steer with the left stick']],
  ['simian', 'SLINGSHOT SIMIAN', '#4fe3c1', ['SNAP PUNCH: fist + swing, long arm. The third hit kills', 'SLINGSHOT: point at a spot, hold A or X, let go to fly there', 'WRECKING FIST: hold a fist to your mouth, then smash for 5 s']],
  ['ninja', 'SHADOW NINJA GORILLA', '#ff9f43', ['SPIRAL ORB: hold one grip, circle your other hand around it, hit!', 'SMOKE BOMB: squeeze both grips at once, unseen for 5 seconds', 'WALL CLING: hands stick to walls, pull one off quickly to let go']],
  ['toll', 'MIDNIGHT TOLL', '#b79bff', ['STAND RUSH: hold a grip, your stand pummels what you look at', 'TIME STOP: hold A or X until the clock is full, 4 seconds only you move', 'Everyone sees the clock coming, and a wound breaks it off']],
  ['jest', 'FOUR OF A KIND', '#ff7d93', ['CARDS: trigger. Spade cuts, heart heals, diamond blasts, club stuns', 'Hit one gorilla with all four: dead.   STAND RUSH: hold a grip', '52 PICKUP: hold A or X, the whole deck flies out and back']],
];
const MAX_TEXT = 12;
const TURN_MODES = ['snap', 'smooth', 'off'];

const KEY = 0.085;   // key size
const PITCH = 0.1;   // key spacing
const DESK_TOP = 0.32;

// [label, x, z] relative to the keyboard center (+z is toward the player).
function keyLayout() {
  const keys = [];
  const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  const offsets = [0, 0.25, 0.5, 1.0];
  rows.forEach((row, r) => {
    [...row].forEach((ch, i) => keys.push({ label: ch, x: -0.62 + (i + offsets[r]) * PITCH, z: -0.15 + r * PITCH }));
  });
  const fx = 0.5, fx2 = 0.62;
  keys.push({ label: '▲', x: fx, z: -0.15 }, { label: '▼', x: fx, z: -0.05 },
    { label: 'ENTER', x: fx, z: 0.05 }, { label: 'DEL', x: fx, z: 0.15 },
    { label: 'OPT 1', x: fx2, z: -0.15 }, { label: 'OPT 2', x: fx2, z: -0.05 }, { label: 'OPT 3', x: fx2, z: 0.05 },
    { label: 'OPT 4', x: fx2, z: 0.15 });
  return keys;
}

// The whole keyboard is one mesh (one draw call instead of six per key), with every key's label
// in one texture. Each key has two tiles there: normal, and lit up while pressed.
const TILE = 64, COLS = 16, ROWS = 8;
class KeyboardMesh {
  constructor(keys, ox, oz) {
    const c = document.createElement('canvas');
    c.width = COLS * TILE; c.height = ROWS * TILE;
    const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    keys.forEach((k, i) => {
      const accent = k.label.length > 1;
      for (let lit = 0; lit < 2; lit++) {
        const n = i * 2 + lit, x = (n % COLS) * TILE, y = Math.floor(n / COLS) * TILE;
        g.fillStyle = accent ? '#3a6ea5' : '#2a2a2e';
        g.fillRect(x, y, TILE, TILE);
        g.fillStyle = '#fff';
        g.font = `bold ${k.label.length > 2 ? 17 : 34}px system-ui, sans-serif`;
        g.fillText(k.label, x + 32, y + 34, 60);
        if (lit) { g.fillStyle = 'rgba(130,220,130,0.4)'; g.fillRect(x, y, TILE, TILE); }
      }
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const box = this.box = new THREE.BoxGeometry(KEY, 0.02, KEY);
    const V = this.V = box.attributes.position.count, N = keys.length;
    const pos = new Float32Array(N * V * 3), nor = new Float32Array(N * V * 3), index = [];
    keys.forEach((k, i) => {
      for (let v = 0; v < V; v++) {
        const o = (i * V + v) * 3;
        pos[o] = box.attributes.position.getX(v) + ox + k.x;
        pos[o + 2] = box.attributes.position.getZ(v) + oz + k.z;
      }
      nor.set(box.attributes.normal.array, i * V * 3);
      for (const j of box.index.array) index.push(i * V + j);
    });
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * V * 2), 2));
    this.geo.setIndex(index);
    for (let i = 0; i < N; i++) this.setDown(i, false);
    this.geo.computeBoundingSphere();
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
  }

  setDown(i, down) {
    const { position, uv } = this.geo.attributes, V = this.V, src = this.box.attributes;
    const n = i * 2 + (down ? 1 : 0), col = n % COLS, row = Math.floor(n / COLS);
    const y = DESK_TOP + (down ? -0.005 : 0.01);
    for (let v = 0; v < V; v++) {
      // Vertices 8-11 are the top face: the label. The sides are a plain corner of the tile.
      const top = v >= 8 && v < 12;
      const u = top ? src.uv.getX(v) : 0.06, w = top ? src.uv.getY(v) : 0.94;
      uv.setXY(i * V + v, (col + u) / COLS, 1 - (row + 1 - w) / ROWS);
      position.setY(i * V + v, src.position.getY(v) + y);
    }
    position.needsUpdate = uv.needsUpdate = true;
  }
}

export class Computer {
  // origin: [x, z] of the keyboard center on the ground.
  // api: { getInfo() -> {room, status, names, mic, name, color, voiceOn, turnMode, purpleDays, powersOn, fighter},
  //        joinRoom(code), setName(name), setColor(hex), setVoice(on), toggleMic(), setPowers(on), setFighter(id), setTurnMode(mode), onKey(handIndex) }
  constructor(scene, world, origin, api) {
    this.api = api;
    this.page = 0;
    this.roomBuf = '';
    this.nameBuf = '';
    this.channel = 0;
    this.rgb = [4, 3, 3];
    this.message = '';
    this.dirty = true;
    this._statusKey = '';
    this._handKey = [null, null]; // key currently under each hand
    this._handDown = [false, false];
    const [ox, oz] = origin;
    this.ox = ox; this.oz = oz;

    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.6 });

    // Desk. Like Gorilla Tag, the keyboard itself isn't solid: your hand dips into a key to press
    // it, so typing doesn't push you around. The solid desk starts a little below the keys.
    const solidTop = DESK_TOP - 0.1;
    world.addBox([ox, solidTop / 2, oz], [1.5, solidTop, 0.5], wood);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.1, 0.46), new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.7 }));
    housing.position.set(ox, DESK_TOP - 0.05, oz);
    housing.receiveShadow = true;
    scene.add(housing);

    // Screen on a stand behind the desk (solid too).
    const sw = 2.4, sh = 1.35, sy = 1.02, sz = oz - 0.75;
    world.addBox([ox, sy, sz - 0.05], [sw + 0.12, sh + 0.12, 0.08], dark, { surface: 'metal' });
    world.addBox([ox - 0.9, (sy - sh / 2) / 2, sz - 0.05], [0.08, sy - sh / 2, 0.08], dark, { surface: 'metal' });
    world.addBox([ox + 0.9, (sy - sh / 2) / 2, sz - 0.05], [0.08, sy - sh / 2, 0.08], dark, { surface: 'metal' });
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 576;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: this.tex }));
    screen.position.set(ox, sy, sz - 0.005);
    scene.add(screen);

    // Keys: visual only; a hand pressing down on one triggers it.
    this.keys = keyLayout().map((k) => ({ ...k, wx: ox + k.x, wz: oz + k.z, pressedT: -1, down: false }));
    this.keyboard = new KeyboardMesh(this.keys, ox, oz);
    scene.add(this.keyboard.mesh);
    this._infoT = 0;
    this._messageT = 0;
  }

  // Which key a hand at `p` is over (by footprint), or null.
  _keyUnder(p) {
    const half = KEY / 2 + CONFIG.handRadius * 0.3;
    let best = null, bestD = Infinity;
    for (const k of this.keys) {
      const dx = Math.abs(p.x - k.wx), dz = Math.abs(p.z - k.wz);
      // Between two keys, the closer one wins.
      if (dx < half && dz < half && dx * dx + dz * dz < bestD) { best = k; bestD = dx * dx + dz * dz; }
    }
    return best;
  }

  update(dt, player) {
    const now = performance.now() / 1000;
    for (let i = 0; i < 2; i++) {
      const h = player.hands[i];
      const p = h.pos;
      const k = h.tracked ? this._keyUnder(p) : null;
      // A key fires when the bottom of the hand dips ~2 cm into it. The hand then has to lift
      // (about 6 cm) or move off the keyboard before it can press again.
      const bottom = p.y - CONFIG.handRadius;
      if (this._handDown[i]) {
        if (!k || bottom > DESK_TOP + 0.04) this._handDown[i] = false;
      } else if (k && bottom < DESK_TOP - 0.02 && bottom > DESK_TOP - 0.15) {
        this._handDown[i] = true;
        if (now - k.pressedT > 0.12) {
          k.pressedT = now;
          this.press(k.label);
          this.api.onKey?.(i);
        }
      }
    }
    for (let i = 0; i < this.keys.length; i++) {
      const k = this.keys[i], down = now - k.pressedT < 0.15;
      if (down !== k.down) { k.down = down; this.keyboard.setDown(i, down); }
    }

    // Look for changes 10 times a second (that's plenty, and it isn't free), or after a key press.
    this._infoT -= dt;
    if (this._infoT > 0 && !this.dirty) return;
    this._infoT = this.slow ? 1 : 0.1;
    if (this.message && this.message !== this._shown) { this._shown = this.message; this._messageT = now; }
    if (this.message && now - this._messageT > 4) { this.message = this._shown = ''; this.dirty = true; }
    const info = this.api.getInfo();
    if (this.slow && info.round) info.round.left = null; // (nobody is at this one: no need to count the seconds)
    const key = JSON.stringify(info);
    if (key !== this._statusKey) { this._statusKey = key; this.dirty = true; }
    if (this.dirty) { this.dirty = false; this._draw(info); }
  }

  _openPage(i) {
    this.page = (i + PAGES.length) % PAGES.length;
    this.message = '';
    const info = this.api.getInfo();
    if (PAGES[this.page] === 'ROOM') this.roomBuf = '';
    if (PAGES[this.page] === 'NAME') this.nameBuf = info.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_TEXT);
    if (PAGES[this.page] === 'COLOR') {
      // From the hex digits: THREE.Color would give linear light values, not what was picked.
      this.rgb = [1, 3, 5].map((i) => Math.round((parseInt(info.color.slice(i, i + 2), 16) / 255) * 9) || 0);
    }
  }

  // Handle one key press (also usable from tests).
  press(label) {
    this.dirty = true;
    if (label === '▲') return this._openPage(this.page - 1);
    if (label === '▼') return this._openPage(this.page + 1);
    const page = PAGES[this.page];
    const isChar = label.length === 1;
    if (page === 'ROOM' || page === 'NAME') {
      const buf = page === 'ROOM' ? 'roomBuf' : 'nameBuf';
      if (isChar && this[buf].length < MAX_TEXT) this[buf] += label;
      else if (label === 'DEL') this[buf] = this[buf].slice(0, -1);
      else if (label === 'ENTER' && this[buf]) {
        if (page === 'ROOM') { this.api.joinRoom(this.roomBuf.toLowerCase()); this.message = `Joining ${this.roomBuf}…`; this.roomBuf = ''; }
        else { this.api.setName(this.nameBuf); this.message = 'Name saved!'; }
      }
    } else if (page === 'COLOR') {
      if (label.startsWith('OPT')) this.channel = Number(label.slice(-1)) - 1;
      else if (/^[0-9]$/.test(label)) {
        this.rgb[this.channel] = Number(label);
        const hex = '#' + this.rgb.map((v) => Math.round((v / 9) * 255).toString(16).padStart(2, '0')).join('');
        this.api.setColor(hex);
      }
    } else if (page === 'SETTINGS') {
      const info = this.api.getInfo();
      if (label === 'OPT 1') this.api.setVoice(!info.voiceOn);
      else if (label === 'OPT 4') {
        this.api.setPowers(!info.powersOn);
      } else if (label === 'OPT 3') {
        if (info.voiceOn) this.api.toggleMic(); else this.message = 'Turn voice chat on first (OPT 1)';
      } else if (label === 'OPT 2') this.api.setTurnMode(TURN_MODES[(TURN_MODES.indexOf(info.turnMode) + 1) % TURN_MODES.length]);
    } else if (page === 'FIGHTER') {
      const f = /^(OPT )?[1-9]$/.test(label) && FIGHTERS[Number(label.slice(-1)) - 1]; // (there are only four OPT keys; the others use the number keys)
      if (f) this.api.setFighter(f[0]);
    } else { // MAP and MODE
      const r = this.api.getInfo().round, pick = /^(OPT )?[1-9]$/.test(label) && (page === 'MAP' ? MAPS : MODES)[Number(label.slice(-1)) - 1];
      if (!r) return;
      if (label === 'ENTER') this.api.toggleReady();
      else if (pick && r.playing) this.message = 'You can vote in the lobby, after this round';
      else if (pick) this.api.vote(page === 'MAP' ? 'map' : 'mode', pick.id);
    }
  }

  _draw(info) {
    const g = this.canvas.getContext('2d');
    const W = 1024, H = 576;
    g.fillStyle = '#10161f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1c2a3b'; g.fillRect(0, 0, W, 64);
    g.fillStyle = '#ffd166'; g.font = 'bold 34px system-ui, sans-serif'; g.textBaseline = 'middle';
    g.fillText('GODILLA COMPUTER', 28, 33);
    g.fillStyle = '#9fb3c8'; g.font = '22px system-ui, sans-serif'; g.textAlign = 'right';
    const R = info.round;
    g.fillText(`${R && R.left !== null ? `${R.playing ? 'Round ends' : 'Next round'} in ${clockText(R.left)}      ` : ''}▲ ▼  choose a page`, W - 28, 33);
    g.textAlign = 'left';

    // Menu
    PAGES.forEach((p, i) => {
      const y = 78 + i * 57;
      const sel = i === this.page;
      g.fillStyle = sel ? '#ffd166' : '#1c2a3b';
      g.beginPath(); g.roundRect(24, y, 250, 50, 12); g.fill();
      g.fillStyle = sel ? '#10161f' : '#dbe6f3';
      g.font = 'bold 28px system-ui, sans-serif';
      g.fillText((sel ? '▶ ' : '   ') + p, 40, y + 26);
    });

    // Page
    const x = 310;
    const line = (text, y, size = 30, color = '#ffffff', bold = false) => {
      g.fillStyle = color; g.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
      g.fillText(text, x, y, W - x - 30);
    };
    const field = (text, y) => {
      g.fillStyle = '#000'; g.beginPath(); g.roundRect(x, y - 30, 420, 60, 10); g.fill();
      g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.stroke();
      line(text + '_', y, 36, '#ffffff', true);
    };
    const page = PAGES[this.page];
    if (page === 'ROOM') {
      line('JOIN A ROOM', 115, 34, '#ffd166', true);
      line(`Current room: ${info.room.toUpperCase()}`, 165);
      line('Type a code:', 225, 26, '#9fb3c8');
      field(this.roomBuf, 280);
      line('ENTER  join    DEL  erase', 350, 26, '#9fb3c8');
    } else if (page === 'NAME') {
      line('YOUR NAME', 115, 34, '#ffd166', true);
      line(`Current name: ${info.name}`, 165);
      line('New name:', 225, 26, '#9fb3c8');
      field(this.nameBuf, 280);
      line('ENTER  save    DEL  erase', 350, 26, '#9fb3c8');
    } else if (page === 'COLOR') {
      line('YOUR COLOR', 115, 34, '#ffd166', true);
      line('OPT 1 / 2 / 3 picks Red / Green / Blue, then press 0-9', 160, 24, '#9fb3c8');
      const names = ['RED', 'GREEN', 'BLUE'], cols = ['#ff5a5a', '#5aff7a', '#5aa0ff'];
      for (let c = 0; c < 3; c++) {
        const y = 215 + c * 62, sel = c === this.channel;
        g.fillStyle = sel ? '#ffd166' : '#9fb3c8';
        g.font = `bold 26px system-ui, sans-serif`;
        g.fillText(`${sel ? '▶' : ' '} OPT ${c + 1}  ${names[c]}`, x, y);
        g.fillStyle = '#26303d'; g.fillRect(x + 250, y - 14, 300, 28);
        g.fillStyle = cols[c]; g.fillRect(x + 250, y - 14, (300 * this.rgb[c]) / 9, 28);
        g.fillStyle = '#fff'; g.fillText(String(this.rgb[c]), x + 570, y);
      }
      g.fillStyle = info.color; g.beginPath(); g.roundRect(x + 610, 190, 90, 150, 14); g.fill();
    } else if (page === 'SETTINGS') {
      line('SETTINGS', 115, 34, '#ffd166', true);
      const opt = (n, text, y) => line(`OPT ${n}   ${text}`, y, 29, '#ffffff', true);
      opt(1, `Voice chat: ${info.voiceOn ? 'ON' : 'OFF'}`, 160);
      line(info.voiceOn ? 'Hear others, and be heard' : 'You won\'t hear others or be heard', 193, 22, '#9fb3c8');
      opt(2, `Turning: ${info.turnMode.toUpperCase()}`, 235);
      line('Snap / smooth use the right stick', 268, 22, '#9fb3c8');
      opt(3, `Microphone: ${(info.voiceOn ? info.mic : 'off').toUpperCase()}`, 310);
      line(info.mic === 'blocked' ? 'Allow the microphone in the browser settings' : 'Press OPT 3 to mute or unmute yourself', 343, 22, '#9fb3c8');
      opt(4, `Powers: ${info.powersOn ? 'ON' : 'OFF'}`, 385);
      if (!this.message) line(R ? 'For FREE PLAY. In the other modes they are always on' : 'Pick your fighter and see the moves on the FIGHTER page', 418, 22, '#9fb3c8');
    } else if (page === 'FIGHTER') {
      line('PRESS A NUMBER TO CHOOSE YOUR FIGHTER', 94, 34, '#ffd166', true);
      FIGHTERS.forEach(([id, name, color], i) => {
        const y = 110 + i * 26, sel = info.fighter === id;
        g.fillStyle = sel ? color : '#1c2a3b';
        g.beginPath(); g.roundRect(x, y, W - x - 30, 24, 8); g.fill();
        g.fillStyle = sel ? '#10161f' : '#dbe6f3'; g.font = 'bold 21px system-ui, sans-serif';
        g.fillText(`${sel ? '▶' : ' '} ${i + 1}   ${name}`, x + 18, y + 13, W - x - 66);
      });
      const [id, , color, moves] = FIGHTERS.find((f) => f[0] === info.fighter), over = id === 'strongest' && !info.purpleDays;
      moves.forEach((m, i) => line(m, 336 + i * 29, 23, color));
      if (over) line('This event is over: these powers no longer work', 422, 26, '#ff8a7a', true);
      else if (R && !R.playing) line('Powers work once the round starts.  HEAL: hold the left stick in', 422, 25, '#7dff9a', true);
      else line(info.powersNow ? 'Powers are ON.  HEAL: click the left stick in and hold it' : 'Powers are OFF: switch them on in SETTINGS with OPT 4', 422, 26, info.powersNow ? '#7dff9a' : '#ffd166', true);
    }
    else if (!R) line('There are no rounds here', 115, 34, '#ffd166', true);
    else {
      const map = page === 'MAP', all = map ? MAPS : MODES, votes = map ? R.maps : R.modes, mine = map ? R.myMap : R.myMode, now = map ? R.map : R.mode;
      line(R.playing ? `NOW: ${mapOf(R.map).name}, ${modeOf(R.mode).name}` : map ? 'PRESS A NUMBER TO VOTE FOR A MAP' : 'PRESS A NUMBER TO VOTE FOR A MODE', 100, 34, '#ffd166', true);
      all.forEach((m, i) => {
        const y = 128 + i * 76, sel = (R.playing ? now : mine) === m.id;
        g.fillStyle = sel ? '#ffd166' : '#1c2a3b'; g.beginPath(); g.roundRect(x, y, W - x - 30, 68, 12); g.fill();
        g.fillStyle = sel ? '#10161f' : '#dbe6f3'; g.font = 'bold 28px system-ui, sans-serif';
        g.fillText(`${sel ? '▶' : ' '} ${i + 1}   ${m.name}`, x + 18, y + (m.about ? 24 : 35), 500);
        if (m.about) { g.font = '20px system-ui, sans-serif'; g.fillText(m.about, x + 84, y + 51, 440); }
        if (!R.playing && votes[i]) { g.textAlign = 'right'; g.font = 'bold 26px system-ui, sans-serif'; g.fillText(`${votes[i]} ${votes[i] === 1 ? 'vote' : 'votes'}`, W - 50, y + 35); g.textAlign = 'left'; }
      });
      if (map && MAPS.length === 1) line('More maps will show up here', 232, 24, '#9fb3c8');
      line(R.playing ? `ENTER   ${R.ready ? 'keep playing' : 'end this round'}   (${R.readyCount} of ${R.count} want to stop)` : `ENTER   ${R.ready ? "I'm not ready yet" : "I'm ready"}   (${R.readyCount} of ${R.count} ready)`, 400, 28, R.ready ? '#7dff9a' : '#ffffff', true);
    }
    if (this.message) line(this.message, 452, 28, '#7dff9a', true);

    // Status bar
    g.fillStyle = '#1c2a3b'; g.fillRect(0, H - 92, W, 92);
    g.fillStyle = '#ffd166'; g.font = 'bold 24px system-ui, sans-serif';
    g.fillText(`ROOM ${info.room.toUpperCase()}`, 24, H - 66, 220);
    g.fillStyle = '#dbe6f3'; g.font = '22px system-ui, sans-serif';
    g.fillText(info.status, 260, H - 66, W - 290);
    g.fillText(`Players (${info.names.length}/${MAX_PLAYERS}): ${info.names.join(', ')}`, 24, H - 28, W - 160);
    g.fillStyle = '#6f86a0'; g.font = '18px system-ui, sans-serif'; g.textAlign = 'right';
    g.fillText(`v${CONFIG.version}`, W - 16, H - 28);
    g.textAlign = 'left';
    this.tex.needsUpdate = true;
  }
}
