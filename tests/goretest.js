// Gore: arms that come off and grow back, bodies cut in two, and that others see the same.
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
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=gore');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 40000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 400, 260);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  await B.addStyleTag({ content: '#panel,#vr{display:none}' });
  await A.evaluate(() => { const g = window.__game; g.gore.luck = 0; g.rig.position.set(20, 0, 20); g.player.lastRigPos.copy(g.rig.position); g.player.resetHands(); });
  await B.evaluate(() => { const g = window.__game; g.rig.position.set(20, 0, 23); g.player.lastRigPos.copy(g.rig.position); g.player.resetHands(); });
  await A.waitForTimeout(900);
  const ann = '[...window.__game.remotes.players.values()][0]';
  const hit = (o) => A.evaluate((o) => { const g = window.__game, V = g.player.headPos.clone(); g.domain.api.hurt(g.remotes.locals[0], { ...o, dir: V.set(-1, 0, 0) }); }, o);
  await hit({ limb: 1 });
  check('without luck no arm comes off', await A.evaluate(() => window.__game.player.gore.arms.join() === '0,0'));
  await A.evaluate(() => { window.__game.gore.luck = 1; }); await hit({ limb: 1 });
  check('a hit can take an arm off', await A.evaluate(() => { const a = window.__game.player.gore.arms; return a[0] + a[1] > 0; }));
  check('you see your stump, and the arm flying', await until(A, () => { const v = window.__game.avatar; return v.gone.some((g) => g) && v.stumps.flat().some((m) => m.visible) && window.__game.gore.torn.bodies.some((b) => b.part); }));
  check('others see the same', await until(B, `(() => { const r = ${ann}; return r.avatar.gone.some((g) => g) && window.__game.gore.torn.bodies.some((b) => b.part); })()`));
  await B.screenshot({ path: __dirname + '/out/limb.png' });
  for (let i = 0; i < 5; i++) { await hit({ limb: 1 }); await A.waitForTimeout(150); }
  check('both can go, to the shoulder', await A.evaluate(() => window.__game.player.gore.arms.join() === '2,2') && await until(B, `${ann}.avatar.gone.join() === '2,2'`));
const walk = () => A.evaluate(async () => { const g = window.__game, z = g.player.torsoPos.z; g.desktop.keys.add('KeyW'); for (let i = 0; i < 40 && Math.abs(g.player.torsoPos.z - z) < 0.5; i++) await new Promise((r) => setTimeout(r, 100)); g.desktop.keys.clear(); return Math.abs(g.player.torsoPos.z - z); });
  await A.waitForTimeout(800);
  const none = await walk();
  check('without arms you cannot move or use your hands', none < 0.15 && await A.evaluate(() => window.__game.player.hands.every((h) => !h.tracked && !h.touching)), none.toFixed(2) + ' m');
  await A.evaluate(() => { const g = window.__game; g.computer.api.setPowers(true); g.computer.api.setFighter('onehit'); g.player.gore.arms = [0, 1]; g.player.gore.healT = 60; g.desktop.keys.add('KeyX'); g.desktop.keys.add('KeyZ'); });
  check('with one arm only that one fights', await until(A, () => window.__game.hero.time[0] > 0.5) && await A.evaluate(() => window.__game.hero.time[1] === 0));
  check('and its stump shows, also for others', await A.evaluate(() => window.__game.avatar.stumps[1][0].visible) && await until(B, `${ann}.avatar.stumps?.[1][0].visible && !${ann}.avatar.handMeshes[1].visible`));
  await A.evaluate(() => { const g = window.__game; g.desktop.keys.clear(); g.computer.api.setPowers(false); });
  const one = await walk();
  check('and you can still drag yourself along', one >= 0.5, one.toFixed(2) + ' m');
  await A.evaluate(() => { const g = window.__game.player.gore; g.wounds = 2; g.healT = 0.1; });
  check('they grow back as you heal, and work again', await until(A, () => window.__game.avatar.gone.join() === '0,0' && window.__game.player.hands.every((h) => h.tracked)) && await until(B, `${ann}.avatar.gone.join() === '0,0'`));
  // Regrow
  await A.evaluate(() => { const g = window.__game, o = g.player.gore; o.wounds = 2; o.healT = 60; o.arms = [2, 1]; g.desktop.keys.add('KeyB'); });
  await A.waitForTimeout(500);
  check('with powers off you cannot heal yourself', await A.evaluate(() => window.__game.player.gore.arms.join() === '2,1' && !window.__game.player.mending));
  await until(B, `${ann}.avatar.gone.join() === '2,1'`);
  await A.evaluate(() => { const g = window.__game; g.computer.api.setPowers(true); window.steps = []; const u = g.gore.update.bind(g.gore); g.gore.update = (...a) => { u(...a); const o = g.player.gore, k = o.arms.join() + ':' + o.wounds; if (window.steps.at(-1) !== k) window.steps.push(k); }; });
  check('others see the arm grow: bone, then muscle', await until(B, `(() => { const a = ${ann}.avatar; return a._new[0]?.bone.visible && a._new[0].meat.visible; })()`));
  await B.screenshot({ path: __dirname + '/out/regrow.png' });
  check('arms grow back in steps, then the wounds close', await until(A, () => window.__game.player.gore.wounds === 0) && await A.evaluate(() => { const s = window.steps; return s[0] === '2,1:2' && s.includes('1,0:2') && s.includes('0,0:2') && s.includes('0,0:1') && s.at(-1) === '0,0:0'; }), await A.evaluate(() => window.steps.join(' ')));
  check('it took energy, and the hands work again', await A.evaluate(() => window.__game.regrow.energy < 0.6 && window.__game.player.hands.every((h) => h.tracked)) && await until(B, `${ann}.avatar.gone.join() === '0,0' && !${ann}.avatar._new[0].bone.visible && ${ann}.avatar.handMeshes[0].scale.x === 1`));
  await A.evaluate(() => { const g = window.__game; g.desktop.keys.clear(); g.computer.api.setPowers(false); });
  const cut = [];
  for (const how of ['head', 'waist']) {
    await until(A, () => !window.__game.player.torn); await until(B, `${ann}.avatar.root.visible`);
    await hit({ torn: true, cut: how });
    const names = (p) => p.evaluate(() => window.__game.gore.torn.bodies.filter((b) => !b.part).at(-1)?.pieces.map((x) => x.name).join());
    await until(B, `!${ann}.avatar.root.visible`); await A.waitForTimeout(300);
    cut.push([await names(A), await names(B)]);
    await until(B, () => window.__game.gore.torn.bodies.flatMap((b) => b.pieces).every((p) => [p.a, p.b].every((v) => Number.isFinite(v.x + v.y + v.z))));
  }
  check('a body can lose its head, or be cut at the waist, the same for everyone', cut.every(([a, b]) => a === b) && /^trunk,head,/.test(cut[0][0]) && /^chest,belly,headWhole/.test(cut[1][0]), JSON.stringify(cut));
  check('and comes back whole', await until(A, () => !window.__game.player.torn && window.__game.player.gore.wounds === 0) && await until(B, `${ann}.avatar.root.visible`), await A.evaluate(() => JSON.stringify([window.__game.player.torn, window.__game.player.gore.wounds])));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
