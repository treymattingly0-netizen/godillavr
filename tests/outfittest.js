// The detailed outfits (js/outfits.js): everyone sees them, they sit on the right parts, tear open with the chest, and Strongest Gorilla's collapse.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
  const open = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 240, height: 160 } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && /shader|program|GL_INVALID/i.test(m.text())) errs.push(name + ': ' + m.text().slice(0, 200)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=outfit');
    await p.waitForFunction(() => window.__game.gore.warm === 0 && window.__game.net.connected, null, { timeout: 60000 });
    await p.evaluate(() => { const g = window.__game; g.gore.luck = 0; window.other = () => [...g.remotes.players.values()][0]; window.gear = (w) => g.arsenal.looks.get(w)?.gear; });
    return p;
  };
  const until = (p, f, arg = null, ms = 25000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const put = (p, x, z, yaw = 0) => p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.set(x, -0.9, z); g.rig.updateMatrixWorld(); g.player.velocity.set(0, 0, 0); g.player.lastRigPos.copy(g.rig.position); g.player.resetHands(); g.desktop.yaw = yaw; g.desktop.pitch = 0; }, [x, z, yaw]);
  const A = await open('Ann'), B = await open('Ben');
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  await put(A, 20, 10, Math.PI); await put(B, 20, 16);
  await B.evaluate(() => window.__game.computer.api.setFighter('strongest'));
  check('no outfit while powers are off', await B.evaluate(() => !window.gear(window.__game.remotes.locals[0])));
  await B.evaluate(() => window.__game.computer.api.setPowers(true));
  check('Strongest Gorilla wears his outfit, for himself and for others', (await Promise.all([until(B, () => window.gear(window.__game.remotes.locals[0])?.id === 'strongest'), until(A, () => window.gear(window.other())?.id === 'strongest')])).every(Boolean));
  check('it sits on his body and stretches along with his arms', await until(A, () => { const w = window.other(), a = w.avatar, g = window.gear(w).on; return g.torso.position.distanceTo(a.torso.position) < 1e-4 && [0, 1].every((i) => g['LR'[i]].position.distanceTo(a.handMeshes[i].position) < 1e-4 && g['F' + 'LR'[i]].scale.distanceTo(a.arms[i].fore.scale) < 1e-4); }));
  check('it doesn\'t change his size', await A.evaluate(() => window.other().avatar.size === 1) && await B.evaluate(() => window.__game.player.size === 1));
  await B.evaluate(() => window.__game.desktop.keys.add('KeyZ'));
  check('charging spins up that hand\'s coil, for others too', await until(A, () => { const p = window.gear(window.other()).power; return p[0] > 0.6 && p[1] < 0.1; }));
  await B.evaluate(() => { window.__game.purple.cooldown[0] = 99; window.__game.desktop.keys.delete('KeyZ'); });
  // His Red into his own Blue. Ann is held by it; an NPC-free place.
  await B.evaluate(() => { const g = window.__game; g.purple.shots.length = 0; g.purple.cooldown = [0, 0, 0]; });
  const fire = (p, k) => p.evaluate((k) => { const g = window.__game, V = g.player.headPos.constructor; g.purple._launch(k, new V(20, 0.9, 15), new V(0, 0, -1), 'me'); g.net.sendShot(k, [20, 0.9, 15], [0, 0, -1]); }, k);
  await put(A, 21.2, 7.6, Math.PI); await A.waitForTimeout(400); await fire(B, 0);
  const hangs = () => window.__game.purple.shots.some((s) => s.kind === 0 && s.stopped);
  check('Blue hangs still', (await Promise.all([until(A, hangs), until(B, hangs)])).every(Boolean));
  await fire(B, 1);
  check('Red into it: both are gone, and who is near is badly hurt', await until(A, () => window.__game.player.gore.wounds === 3 && !window.__game.player.torn && !window.__game.purple.shots.length), JSON.stringify(await A.evaluate(() => [window.__game.player.gore, window.__game.purple.shots.length])));
  check('it costs more waiting, and not the shooter\'s skin', await until(B, () => !window.__game.purple.shots.length) && await B.evaluate(() => window.__game.purple.cooldown[0] > 5.5 && window.__game.purple.cooldown[1] > 5.5 && !window.__game.player.gore?.wounds), JSON.stringify(await B.evaluate(() => [window.__game.purple.cooldown, window.__game.player.gore])));
  await A.waitForTimeout(300);
  await B.evaluate(() => { const g = window.__game; g.arsenal.api.hurt(g.remotes.locals[0], { heavy: true, limb: 0, dir: g.player.headPos.clone().set(0, 0, 1), by: {} }); });
  check('a torn open chest can be seen under the coat', await until(B, () => window.gear(window.__game.remotes.locals[0]).meshes.filter((m) => m.userData.whole).every((m) => !m.visible)) && await until(A, () => window.gear(window.other()).meshes.filter((m) => m.userData.whole).every((m) => !m.visible)));
  await B.evaluate(() => window.__game.computer.api.setFighter('king'));
  check('another fighter: it comes off', await until(A, () => !window.gear(window.other())));
  check('no page or shader errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
