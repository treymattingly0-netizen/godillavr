// Hollow Purple: seen by everyone, throws whoever it hits, and only works until its end date.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=purple');
    await p.fill('#name', name); await p.press('#name', 'Enter');
    await p.evaluate(() => { window.__game.purple.until = Date.now() + 3.6e6; }); // (also works once the event is over)
    return p;
  };
  const until = (p, f, ms = 25000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 640, 400);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 240, 150), C = await open('Cal', 240, 150);
  for (const p of [A, B, C]) await until(p, () => window.__game.remotes.count === 2);
  const place = (p, x, z) => p.evaluate(([x, z]) => { const g = window.__game; g.rig.position.x = x; g.rig.position.z = z; g.desktop.yaw = 0; g.desktop.pitch = 0; }, [x, z]);
  const press = (p, on) => p.evaluate((on) => window.__game.desktop.keys[on ? 'add' : 'delete']('KeyF'), on);
  const spy = (p) => p.evaluate(() => { const g = window.__game; window.__knocks = 0; window.__top = -9; const k = g.player.knock.bind(g.player); g.player.knock = (v) => { window.__knocks++; k(v); }; const r = g.purple.receive.bind(g.purple); window.__seen = 0; g.purple.receive = (...a) => { window.__seen++; r(...a); }; setInterval(() => { window.__top = Math.max(window.__top, g.player.torsoPos.y); }, 10); });
  for (const p of [A, B, C]) await spy(p);
  // Ben fires at Ann (the host); Cal stands off to the side.
  await place(A, 20, 14); await place(B, 20, 20); await place(C, 30, 14);
  await A.evaluate(() => { window.__game.desktop.yaw = Math.PI; }); // Ann watches it come
  await A.addStyleTag({ content: '#panel,#vr{display:none}' });
  await A.waitForTimeout(1500);
  await B.evaluate(() => { window.__game.desktop.pitch = -0.5; }); // looking down, as you do when running
  await press(B, true);
  check('others see the orb charging', await until(A, () => [...window.__game.remotes.players.values()].some((r) => r.state.orbFlags & 64)));
  await until(B, () => window.__game.purple.merged === 1);
  await A.screenshot({ path: __dirname + '/out/purple_charge.png' });
  const z0 = await A.evaluate(() => window.__game.player.headPos.z);
  await press(B, false);
  check('it hits the player in front', await until(A, () => window.__knocks === 1));
  await A.waitForTimeout(2500);
  const [top, z1] = await A.evaluate(() => [window.__top, window.__game.player.headPos.z]);
  check('and sends them flying', top > 1 && z0 - z1 > 3, `up ${top.toFixed(1)} m, back ${(z0 - z1).toFixed(1)} m`);
  check('everyone sees the shot (relayed by the host)', await C.evaluate(() => window.__seen === 1) && await A.evaluate(() => window.__seen === 1));
  check('the shooter and bystanders are not hit', await B.evaluate(() => window.__knocks === 0 && window.__seen === 0) && await C.evaluate(() => window.__knocks === 0));
  await press(B, true); await B.waitForTimeout(800);
  check('there is a cooldown', await B.evaluate(() => window.__game.purple.cooldown > 0 && window.__game.purple.merged === 0));
  await B.evaluate(() => { for (let i = 0; i < 5; i++) window.__game.net.sendShot([20, 0.5, 20], [0, 0, -1]); }); // cheating
  await C.waitForTimeout(700);
  check('the host blocks rapid fire', await C.evaluate(() => window.__seen <= 2), String(await C.evaluate(() => window.__seen)));
  await press(B, false);
  // The event ends
  await C.evaluate(() => { const g = window.__game; g.purple.cooldown = 0; g.purple.until = Date.now() - 1; g.desktop.keys.add('KeyF'); });
  await C.waitForTimeout(2500);
  check('after the end date it no longer works', await C.evaluate(() => { const g = window.__game; return g.purple.charge.join() === '0,0' && !g.player.orbFlags && g.computer.api.getInfo().purpleDays === 0; }));
  require('fs').writeFileSync(__dirname + '/out/purple_computer.png', Buffer.from((await A.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
  // A look at it in flight
  await A.evaluate(() => { const g = window.__game; g.rig.position.set(10, 0, 20); g.desktop.yaw = 0; g.player.velocity.set(0, 0, 0); g.purple._launch(g.player.headPos.clone().add({ x: 0, y: 0, z: -2 }), g.player.velocity.clone().set(0, 0, -1), true); g.purple.shots.at(-1).start += 300; });
  await A.waitForTimeout(500);
  await A.screenshot({ path: __dirname + '/out/purple_shot.png' });
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
