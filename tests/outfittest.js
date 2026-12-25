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
  // The King of Capuchins, and his Cross Cut. Both start whole, face to face.
  for (const p of [A, B]) await p.evaluate(() => { const g = window.__game, o = g.player.gore; if (o) { o.wounds = 0; o.arms = [0, 0]; o.holes = []; } });
  await B.evaluate(() => window.__game.computer.api.setFighter('king'));
  check('the King wears his own', (await Promise.all([until(B, () => window.gear(window.__game.remotes.locals[0])?.id === 'king'), until(A, () => window.gear(window.other())?.id === 'king')])).every(Boolean));
  const slash = (tilt) => B.evaluate((tilt) => { const g = window.__game; g.king._look.set(0, 0, -1); g.king._castSlash(0, tilt); }, tilt);
  const wounds = (n) => until(A, (n) => window.__game.player.gore?.wounds === n, n), crowned = (p) => until(p, () => window.__game.king.crowns.size === 1);
  await put(A, 20, 10, Math.PI); await put(B, 20, 14); await A.waitForTimeout(1200);
  await slash(0.2); check('a slash makes one wound, and everyone sees the crown', await wounds(1) && (await Promise.all([crowned(A), crowned(B)])).every(Boolean));
  await until(A, () => window.__game.king.crowns.size === 0); await put(A, 20, 10, Math.PI); await B.waitForTimeout(400);
  await A.evaluate(() => { window.__game.player.gore.wounds = 0; });
  await slash(0.2); await wounds(1); await A.evaluate(() => { window.__game.player.gore.wounds = 0; }); await put(A, 20, 10, Math.PI); await B.waitForTimeout(1050);
  await slash(0.3); check('the same way again: just one more', await wounds(1));
  await A.evaluate(() => { window.__game.player.gore.wounds = 0; }); await put(A, 20, 10, Math.PI); await B.waitForTimeout(1050);
  await slash(1.6); check('across it: twice as deep, and the crown breaks', await wounds(2) && await A.evaluate(() => [...window.__game.king.crowns.values()].every((c) => c.broke > 0)));
  check('then the crown is gone', (await Promise.all([A, B].map((p) => until(p, () => window.__game.king.crowns.size === 0)))).every(Boolean));
  // One Hit Kill: his lamps count the stages, and a full fist shrugs off one hit
  await B.evaluate(() => { const g = window.__game, o = g.player.gore; if (o) { o.wounds = 0; o.arms = [0, 0]; o.holes = []; } g.computer.api.setFighter('onehit'); g.desktop.keys.add('KeyZ'); });
  check('One Hit Kill wears his own', await until(A, () => window.gear(window.other())?.id === 'onehit'));
  const lamps = (w) => window.gear(w).meshes.filter((m) => m.userData.lamp && m.visible).map((m) => m.userData.lamp.side * 10 + m.userData.lamp.stage).sort().join();
  for (const p of [A, B]) await p.evaluate((f) => { window.lamps = eval(f); }, `(${lamps})`);
  const wind = (t) => B.evaluate((t) => { const h = window.__game.hero; clearInterval(window.__pin); if (t) window.__pin = setInterval(() => { if (h.time[0] > 0 && h.time[0] < t) h.time[0] = t; }, 5); }, t);
  await wind(5.1); check('two lamps after five seconds, on that hand, for everyone', (await Promise.all([until(A, () => window.lamps(window.other()) === '1,2'), until(B, () => window.lamps(window.__game.remotes.locals[0]) === '1,2')])).every(Boolean));
  await wind(7.6); check('three when it is full', await until(A, () => window.lamps(window.other()) === '1,2,3'));
  await wind(0);
  const hurt = (more) => B.evaluate((more) => { const g = window.__game; return [g.arsenal.api.hurt(g.remotes.locals[0], { wounds: 1, limb: 0, dir: g.player.headPos.clone().set(0, 0, 1), by: {}, ...more }), g.player.gore?.wounds ?? 0, g.hero.stage[0]]; }, more);
  const h1 = await hurt({}); check('a full fist shrugs off one hit, and drops a stage', h1[0] === false && h1[1] === 0 && h1[2] === 2, h1.join());
  const h2 = await hurt({}); check('the next one hurts', h2[0] === true && h2[1] === 1, h2.join());
  await B.evaluate(() => { const g = window.__game; g.hero.time = [0, 0]; g.hero.stage = [0, 0]; g.desktop.keys.delete('KeyZ'); g.player.gore.wounds = 0; });
  // The others. The ninja and the two with a stand say something else in that place of the pose while they're busy
  const worn = [];
  for (const id of ['saiyan', 'simian', 'ninja', 'toll', 'jest']) {
    await B.evaluate((id) => window.__game.computer.api.setFighter(id), id); if (!(await until(A, (id) => window.gear(window.other())?.id === id, id))) worn.push(id);
    if (id === 'ninja') { await B.evaluate(() => window.__game.desktop.keys.add('KeyZ')); if (!(await until(A, () => window.other().state.ninja > 0 && window.gear(window.other())?.id === 'ninja'))) worn.push('ninja with an orb'); await B.evaluate(() => window.__game.desktop.keys.delete('KeyZ')); }
  }
  check('so do the rest of the first eight, whatever they are doing', !worn.length, worn.join());
  await B.evaluate(() => window.__game.computer.api.setPowers(false));
  check('powers off: it comes off', await until(A, () => !window.gear(window.other())));
  check('no page or shader errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
