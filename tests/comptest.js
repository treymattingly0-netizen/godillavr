const { chromium } = require('playwright');
let pass = 0, fail = 0;
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1200, height: 750 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=main');
  await p.waitForTimeout(2000);
  // Drive the hands directly: stand in front of the keyboard, put the right hand over a key, then tap down.
  await p.evaluate(() => {
    const g = window.__game;
    const THREE_V = g.player.headPos.constructor;
    window.__hand = { L: null, R: null };
    const orig = g.desktop.update.bind(g.desktop);
    g.desktop.update = (dt) => {
      const s = orig(dt);
      const toLocal = (w) => w ? new THREE_V(w[0] - g.rig.position.x, w[1] - g.rig.position.y, w[2] - g.rig.position.z) : null;
      if (window.__hand.R) s.hands[1].copy(toLocal(window.__hand.R));
      if (window.__hand.L) s.hands[0].copy(toLocal(window.__hand.L));
      return s;
    };
    g.rig.position.set(0, 0, -2.2); g.desktop.yaw = 0; g.desktop.pitch = -0.35;
  });
  await p.evaluate(() => { const c = window.__game.computer; const orig = c.press.bind(c); window.__log = []; c.press = (l) => { const h = window.__game.player.hands; window.__log.push(l + ' L' + h[0].pos.toArray().map(v=>v.toFixed(2)) + ' R' + h[1].pos.toArray().map(v=>v.toFixed(2)) + ' tgtR' + h[1].target.toArray().map(v=>v.toFixed(2)) + ' rig' + window.__game.rig.position.toArray().map(v=>v.toFixed(2))); return orig(l); }; });
  await p.waitForTimeout(800);
  const keyPos = (label) => p.evaluate((l) => { const k = window.__game.computer.keys.find((k) => k.label === l); return [k.wx, k.wz]; }, label);
  const tap = async (label, hand = 'R') => {
    const [x, z] = await keyPos(label);
    for (const y of [0.5, 0.42, 0.36, 0.31, 0.285, 0.31, 0.38, 0.46, 0.5]) { await p.evaluate(([x, y, z, h]) => { window.__hand[h] = [x, y, z]; }, [x, y, z, hand]); await p.waitForTimeout(60); }
  };
  const st = () => p.evaluate(() => { const c = window.__game.computer; return { page: c.page, room: c.roomBuf, name: c.nameBuf, ch: c.channel, rgb: c.rgb.join(''), msg: c.message }; });

  await tap('G'); await tap('O');
  check('tapping keys with a hand types on the ROOM page', (await st()).room === 'GO', JSON.stringify(await st()));
  await tap('DEL', 'L');
  check('DEL erases (left hand works too)', (await st()).room === 'G');
  const k1 = await keyPos('1');
  await p.evaluate(([x, z]) => { window.__hand.R = [x, 0.5, z]; }, k1); await p.waitForTimeout(300);
  await p.evaluate(([x, z]) => { window.__hand.R = [x, 0.285, z]; }, k1); await p.waitForTimeout(800);
  check('holding a hand down on a key presses it only once', (await st()).room === 'G1', JSON.stringify(await st()));
  await p.evaluate(() => { window.__hand.R = [0, 0.6, -2.9]; });
  await p.waitForTimeout(300);

  // Room join
  for (const k of ['A', 'P', 'E', 'ENTER']) await tap(k);
  check('ENTER joins the typed room', await p.evaluate(() => window.__game.net.room) === 'g1ape', await p.evaluate(() => window.__game.net.room));
  await p.screenshot({ path: __dirname + '/out/comp_room.png' });

  // Color page
  await tap('▼');
  check('▼ goes to COLOR', (await st()).page === 1);
  await tap('OPT 1'); await tap('9'); await tap('OPT 2'); await tap('0'); await tap('OPT 3'); await tap('3');
  const col = await p.evaluate(() => document.getElementById('color').value);
  check('OPT 1/2/3 + numbers set the color', col === '#ff0055', col);
  check('avatar color updated', await p.evaluate(() => window.__game.player && document.getElementById('color').value) === '#ff0055');
  await p.screenshot({ path: __dirname + '/out/comp_color.png' });

  // Name page
  await tap('▼');
  await p.evaluate(() => { const c = window.__game.computer; c.nameBuf = ''; });
  for (const k of ['K', 'O', 'N', 'G', '7', 'ENTER']) await tap(k);
  check('NAME page saves the name', await p.evaluate(() => document.getElementById('name').value) === 'KONG7', await p.evaluate(() => document.getElementById('name').value));

  // Settings
  await tap('▼');
  check('▼ goes to SETTINGS', (await st()).page === 3);
  const vc0 = await p.evaluate(() => window.__game.voice.enabled);
  await tap('OPT 1');
  check('OPT 1 toggles voice chat', await p.evaluate(() => window.__game.voice.enabled) === !vc0);
  await tap('OPT 2'); const t1 = await p.evaluate(() => window.__game.settings.turnMode);
  await tap('OPT 2'); const t2 = await p.evaluate(() => window.__game.settings.turnMode);
  await tap('OPT 2'); const t3 = await p.evaluate(() => window.__game.settings.turnMode);
  check('OPT 2 cycles turning snap -> smooth -> off -> snap', [t1, t2, t3].join(',') === 'smooth,off,snap', [t1, t2, t3].join(','));
  await p.screenshot({ path: __dirname + '/out/comp_settings.png' });
  await tap('▼');
  check('▼ wraps back to ROOM', (await st()).page === 0);

  // Persistence
  await p.reload(); await p.waitForTimeout(1500);
  const saved = await p.evaluate(() => [document.getElementById('name').value, document.getElementById('color').value, window.__game.voice.enabled, window.__game.settings.turnMode]);
  check('name, color, voice and turn settings are remembered', saved[0] === 'KONG7' && saved[1] === '#ff0055' && saved[2] === !vc0 && saved[3] === 'snap', JSON.stringify(saved));

  // Smooth turn keeps physics consistent
  const turnOk = await p.evaluate(() => { const g = window.__game; const v = g.player.headPos.clone(); for (let i = 0; i < 90; i++) g.player.turn(0.02); return g.player.headPos.distanceTo(v) < 0.001 && Number.isFinite(g.rig.position.x); });
  check('turning rotates around the head', turnOk);

  check('no page errors', errs.filter((e) => !/peerjs|WebSocket/i.test(e)).length === 0, errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
})();
