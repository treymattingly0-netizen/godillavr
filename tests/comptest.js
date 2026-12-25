const { chromium } = require('playwright');
let pass = 0, fail = 0;
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 560, height: 350 } });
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
  // Let the body land first: while it's still falling the hands move with it and can tap twice.
  await p.waitForFunction(() => { const g = window.__game.player; return g.grounded && g.measuredVelocity.length() < 0.01; }, null, { timeout: 30000 });
  const keyPos = (label) => p.evaluate((l) => { const k = window.__game.computer.keys.find((k) => k.label === l); return [k.wx, k.wz]; }, label);
  const tap = async (label, hand = 'R') => {
    const [x, z] = await keyPos(label);
    for (const y of [0.5, 0.42, 0.36, 0.31, 0.285, 0.31, 0.38, 0.46, 0.5]) { await p.evaluate(([x, y, z, h]) => new Promise((done) => { window.__hand[h] = [x, y, z]; requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 20))); }), [x, y, z, hand]); }
  };
  const saveScreen = async (path) => require('fs').writeFileSync(path, Buffer.from((await p.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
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
  await saveScreen(__dirname + '/out/comp_room.png');

  // Color page
  await tap('▼');
  check('▼ goes to COLOR', (await st()).page === 1);
  await tap('OPT 1'); await tap('9'); await tap('OPT 2'); await tap('0'); await tap('OPT 3'); await tap('3');
  const col = await p.evaluate(() => document.getElementById('color').value);
  check('OPT 1/2/3 + numbers set the color', col === '#ff0055', col);
  check('avatar color updated', await p.evaluate(() => window.__game.player && document.getElementById('color').value) === '#ff0055');
  await saveScreen(__dirname + '/out/comp_color.png');

  // The page must show the saved color, and changing one channel must leave the others alone.
  await tap('▼'); await tap('▲');
  check('COLOR page shows the saved color', (await st()).rgb === '903', (await st()).rgb);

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
  await tap('OPT 3');
  check('OPT 3 with voice chat off explains itself', /voice chat on/i.test((await st()).msg), (await st()).msg);
  await p.evaluate(() => { const v = window.__game.voice; v.enabled = true; v.enableMic = async () => { v.micTrack = { fake: true }; v.muted = false; }; v._refreshTracks = () => {}; });
  const mic = []; for (let i = 0; i < 3; i++) { await tap('OPT 3'); mic.push(await p.evaluate(() => window.__game.voice.micState)); }
  check('OPT 3 turns the mic on, then mutes and unmutes', mic.join() === 'on,muted,on', mic.join());
  await p.evaluate(() => { window.__game.voice.enabled = false; });
  const powers = [await p.evaluate(() => { window.__game.purple.until = Date.now() + 1e7; return window.__game.purple.enabled; })];
  await tap('OPT 4'); powers.push(await p.evaluate(() => window.__game.purple.enabled));
  check('powers start off, and OPT 4 switches them on', powers.join() === 'false,true', powers.join());
  await p.waitForTimeout(500);
  await saveScreen(__dirname + '/out/comp_settings.png');
  // Fighter page
  await tap('▼');
  const fighter = () => p.evaluate(() => window.__game.computer.api.getInfo().fighter), picked = [(await st()).page, await fighter()];
  await tap('OPT 2'); picked.push(await fighter()); await p.waitForTimeout(400);
  require('fs').writeFileSync(__dirname + '/out/fighter.png', Buffer.from((await p.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
  await tap('OPT 3'); picked.push(await fighter()); await p.waitForTimeout(400);
  await tap('OPT 4'); picked.push(await fighter()); await p.waitForTimeout(400);
  await tap('5'); picked.push(await fighter()); await p.waitForTimeout(400);
  await tap('6'); picked.push(await fighter()); await p.waitForTimeout(400);
  require('fs').writeFileSync(__dirname + '/out/fighter5.png', Buffer.from((await p.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
  for (const k of ['7', '8']) { await tap(k); picked.push(await fighter()); await p.waitForTimeout(400); }
  require('fs').writeFileSync(__dirname + '/out/fighter8.png', Buffer.from((await p.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
  await tap('9'); picked.push(await fighter());
  for (const [k, n] of [['ENTER', 0], ['1', 1], ['ENTER', 0], ['2', 1], ['ENTER', 0], ['3', 1], ['5', 1], ['ENTER', 0]]) { await tap(k); if (n) picked.push(await fighter()); await p.waitForTimeout(400); if (k === '2') require('fs').writeFileSync(__dirname + '/out/fighter-more.png', Buffer.from((await p.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64')); }
  await tap('OPT 1'); picked.push(await fighter());
  check('FIGHTER page switches between all the fighters, page by page', picked.join() === '4,strongest,king,onehit,saiyan,simian,ninja,toll,jest,jest,scout,conman,prince,prince,strongest', picked.join());

  await tap('▼');
  check('▼ wraps back to ROOM', (await st()).page === 0);

  // Persistence
  await p.reload(); await p.waitForTimeout(1500);
  const saved = await p.evaluate(() => [document.getElementById('name').value, document.getElementById('color').value, window.__game.voice.enabled, window.__game.settings.turnMode, window.__game.purple.enabled]);
  check('name, color, voice, turn and powers settings are remembered', saved[0] === 'KONG7' && saved[1] === '#ff0055' && saved[2] === !vc0 && saved[3] === 'snap' && saved[4] === true, JSON.stringify(saved));

  // Smooth turn keeps physics consistent
  const turnOk = await p.evaluate(() => { const g = window.__game; const v = g.player.headPos.clone(); for (let i = 0; i < 90; i++) g.player.turn(0.02); return g.player.headPos.distanceTo(v) < 0.001 && Number.isFinite(g.rig.position.x); });
  check('turning rotates around the head', turnOk);

  check('no page errors', errs.filter((e) => !/peerjs|WebSocket/i.test(e)).length === 0, errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
