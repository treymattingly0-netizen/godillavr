// The menu (js/menu.js): opened with the three-lines button or Y, used by pointing and pulling the trigger.
const { chromium } = require('playwright');
const fs = require('fs');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const IWER = fs.readFileSync(require.resolve('iwer/build/iwer.js'), 'utf8');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 500 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/peerjs|WebSocket|ERR_|net::/.test(t)) errs.push(t); });
  await p.addInitScript(IWER + ';window.__xr = new IWER.XRDevice(IWER.metaQuest3); window.__xr.installRuntime({ forceInstall: true }); window.__xr.position.set(0, 1.2, 0);');
  await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=menu');
  await p.addStyleTag({ content: '#panel{display:none}' });
  const until = (f, a) => p.waitForFunction(f, a, { timeout: 20000 }).then(() => true, () => false);
  await until(() => window.__game?.net.isHost);
  await p.click('#vr');
  await until(() => window.__game.xrInput.pointers.every(Boolean));
  // The emulated controllers don't have the menu button: add it where the real ones have it (button 7).
  await p.evaluate(() => {
    const g = __game, x = g.xrInput, real = x._buttons.bind(x);
    window.lines = false;
    x._buttons = (s, dt) => { const src = x._sources[s]; if (s === 0 && src) x._sources[0] = { gamepad: { axes: src.gamepad.axes, buttons: [...[0, 1, 2, 3, 4, 5, 6].map((i) => src.gamepad.buttons[i]), { pressed: window.lines, touched: window.lines, value: +window.lines }] } }; real(s, dt); if (s === 0) x._sources[0] = src; };
    const w = window.frames_ = { n: 0 }, up = g.computer.update.bind(g.computer); g.computer.update = (...a) => { w.n++; up(...a); };
  });
  const frames = (n = 3) => p.evaluate(async (n) => { const f = window.frames_, to = f.n + n; while (f.n < to) await new Promise((r) => setTimeout(r, 5)); }, n);
  const set = async (side, button, v) => { await p.evaluate(([s, b, v]) => __xr.controllers[s].updateButtonValue(b, v), [side, button, v]); await frames(); };
  const lines = async () => { for (const v of [true, false]) { await p.evaluate((v) => { window.lines = v; }, v); await frames(); } };
  const on = () => p.evaluate(() => __game.menu.on);

  // Walk off to the side and turn, with the powers on and a hand ready
  await p.evaluate(() => { const g = __game; g.gore.luck = 0; g.computer.api.setPowers(true); g.computer.api.setFighter('strongest'); g.rig.position.set(9, 0, 6); g.player.lastRigPos.copy(g.rig.position); g.player.turn(1); });
  await until(() => __game.player.grounded);
  check('closed at first', !await on());
  await lines();
  check('the three-lines button opens the menu', await on());
  await p.screenshot({ path: __dirname + '/out/menu_open.png' });
  const seen = await p.evaluate(() => { const m = __game.menu; let inGame = false; m.scene.traverse((o) => { if (o === __game.rig) inGame = true; }); return [m.scene.background.getHex(), inGame]; });
  check('everything else is black', seen[0] === 0 && !seen[1]);

  // Point at a button on the panel, like someone would: turn the controller until its line goes through it.
  const point = async (name, side = 'right', at = 0.5) => {
    const ok = await p.evaluate(([name, side, at]) => {
      const g = __game, m = g.menu, V = g.player.headPos.constructor, i = side === 'right' ? 1 : 0;
      const key = g.computer.typing && m.keys, onKeys = name.startsWith('key ');
      const panel = onKeys ? key : m.screen; if (!panel) return 'no keyboard';
      const spots = onKeys ? window.keySpots : g.computer.spots, s = spots.find((s) => (s.id ?? s.label) === (onKeys ? name.slice(4) : name));
      if (!s) return 'no such button';
      const to = panel.mesh.localToWorld(new V(((s.x + s.w * at) / panel.px - 0.5) * panel.w, (0.5 - (s.y + s.h / 2) / panel.py) * panel.h, 0));
      const c = __xr.controllers[side], local = g.rig.worldToLocal(to), from = g.xrInput._aims[i].position;
      const q = g.rig.quaternion.clone().setFromUnitVectors(new V(0, 0, -1), local.sub(from).normalize());
      c.quaternion.set(q.x, q.y, q.z, q.w); return '';
    }, [name, side, at]);
    await frames();
    return ok;
  };
  await p.evaluate(async () => { const u = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => n.includes('/js/menu.js')); window.keySpots = (await import(u)).keySpots; });
  const click = async (name, side = 'right', at = 0.5) => { const bad = await point(name, side, at) || await point(name, side, at); await set(side, 'trigger', 1); await set(side, 'trigger', 0); return bad; };
  const info = () => p.evaluate(() => __game.computer.api.getInfo());

  await point('page SETTINGS');
  check('the button you point at lights up', await p.evaluate(() => __game.menu.hands[1].spot === 'page SETTINGS' && __game.menu.hands[1].glow.visible && __game.menu.hands[1].dot.visible));
  check('pointing alone does nothing', await p.evaluate(() => __game.computer.page === 0));
  const bad = [];
  const go = async (...a) => { const r = await click(...a); if (r) bad.push(a[0] + ': ' + r); };
  await go('page SETTINGS');
  check('the trigger clicks it', await p.evaluate(() => __game.computer.page === 3));
  const turn = (await info()).turnMode;
  await go('opt 2');
  check('settings can be clicked', (await info()).turnMode !== turn);
  await p.screenshot({ path: __dirname + '/out/menu_settings.png' });
  await go('page FIGHTER', 'left');
  await go('fighter king');
  check('the left controller works too, and fighters can be picked', (await info()).fighter === 'king', bad.join());
  await p.screenshot({ path: __dirname + '/out/menu_fighter.png' });
  await go('page COLOR'); await go('bar 0', 'right', (15 + 300) / 330); await go('bar 1', 'right', 15 / 330); await go('bar 2', 'right', (15 + 100) / 330);
  check('a color is picked by clicking on the bars', (await info()).color === '#ff0055', (await info()).color);
  await p.screenshot({ path: __dirname + '/out/menu_color.png' });
  await go('page NAME');
  for (let i = 0; i < 16 && await p.evaluate(() => __game.computer.nameBuf); i++) await go('key DEL');
  for (const k of ['A', 'P', 'E', '1', '0', 'M', 'DEL', 'P']) await go('key ' + k, k === 'P' ? 'left' : 'right');
  await p.screenshot({ path: __dirname + '/out/menu_name.png' });
  await go('key ENTER');
  check('a name can be typed on the keyboard', (await info()).name === 'APE10P', (await info()).name);
  await set('right', 'trigger', 1); await frames(12);
  check('holding the trigger clicks only once', await p.evaluate(() => __game.computer.page === 2)); await set('right', 'trigger', 0);
  check('the keyboard is only there when there is something to type', await p.evaluate(() => __game.menu.keys.mesh.visible) && !await click('page SETTINGS') && await p.evaluate(() => !__game.menu.keys.mesh.visible));

  // The gorilla meanwhile
  const where = () => p.evaluate(() => { const g = __game, y = g.rig.quaternion; return [...g.player.torsoPos.toArray(), y.y]; });
  const w0 = await where();
  await p.evaluate(() => { const c = __xr.controllers; __game.purple.fighter = 'strongest'; c.right.updateButtonValue('squeeze', 1); c.right.updateAxes('thumbstick', 1, 0); });
  for (let i = 0; i < 6; i++) { await p.evaluate((i) => { const c = __xr.controllers; for (const s of ['left', 'right']) c[s].position.set(s === 'left' ? -0.25 : 0.25, i % 2 ? 0.0 : 1.1, i % 2 ? 0.2 : -0.5); }, i); await frames(4); }
  const w1 = await where();
  check('your gorilla stands still, whatever your hands do', Math.hypot(w0[0] - w1[0], w0[1] - w1[1], w0[2] - w1[2]) < 0.03 && Math.abs(w0[3] - w1[3]) < 1e-3, w0.concat(w1).map((v) => v.toFixed(2)).join(' '));
  check('and uses no powers', await p.evaluate(() => __game.player.hands.every((h) => h.curl.every((c) => c === 0)) && !__game.purple.charge?.some?.((c) => c > 0)));
  await p.evaluate(() => { const c = __xr.controllers; c.right.updateButtonValue('squeeze', 0); c.right.updateAxes('thumbstick', 0, 0); for (const s of ['left', 'right']) c[s].position.set(s === 'left' ? -0.25 : 0.25, 0.95, -0.35); });
  await frames();

  // Back
  await point('exit'); await set('right', 'trigger', 1);
  check('BACK TO GAME closes it', !await on() && !await p.evaluate(() => __game.computer.menu));
  check('that click does not go off in the game', await p.evaluate(() => __game.player.hands[1].curl[0] === 0));
  await set('right', 'trigger', 0); await set('right', 'trigger', 1);
  check('the next one does', await p.evaluate(() => __game.player.hands[1].curl[0] === 1)); await set('right', 'trigger', 0);
  await set('left', 'y-button', 1); const y1 = await on(); await set('left', 'y-button', 0);
  check('Y opens it too', y1 && await on());
  await lines();
  check('the button that opened it closes it', !await on());

  // It stays in front of you when your body moves, and joining a room from it works
  await lines();
  // (as it is drawn: every frame, also while falling and turning)
  const off = await p.evaluate(async () => {
    const g = __game, r = g.renderer, m = g.menu, V = g.player.headPos.constructor, real = r.render, start = m.stand.position.clone(); let worst = 0, n = 0;
    r.render = function (s, c) { real.call(r, s, c); if (s === m.scene) { n++; worst = Math.max(worst, new V().setFromMatrixPosition(m.stand.matrixWorld).applyMatrix4(g.rig.matrixWorld.clone().invert()).distanceTo(start)); } };
    g.rig.position.x -= 5; g.rig.position.y += 4; g.player.turn(1);
    const t = performance.now(); while (n < 12 || performance.now() - t < 2000) await new Promise((q) => setTimeout(q, 20));
    r.render = real; return worst;
  });
  check('it stays in front of you when your gorilla is moved', off < 1e-4, off.toFixed(5) + ' m');
  await go('page ROOM'); for (const k of ['Q', 'Z', '7', 'ENTER']) await go('key ' + k);
  check('a room can be joined from it', await until(() => __game.net.room === 'qz7'), bad.join());
  await p.evaluate(() => { document.querySelector('#vr').click(); });
  check('leaving VR closes it', await until(() => !__game.menu.on && !__game.xrInput.busy));
  check('no errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
