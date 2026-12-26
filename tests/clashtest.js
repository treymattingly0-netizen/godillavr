// Domain clashes: two domains that overlap cancel out until shaking your fists decides who wins.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=clash');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 40000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 400, 260);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  await B.addStyleTag({ content: '#panel,#vr{display:none}' });
  for (const p of [A, B]) await p.evaluate(() => { const g = window.__game; g.computer.api.setPowers(true); g.computer.api.setFighter('strongest'); g.gore.luck = 0; });
  const at = async (p, x, z, yaw) => p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); g.desktop.yaw = yaw; g.desktop.pitch = 0; }, [x, z, yaw]);
  await at(A, 25, 20, Math.PI); await at(B, 25, 26, 0); await A.waitForTimeout(1000);
  const key = (p, on) => p.evaluate((on) => window.__game.desktop.keys[on ? 'add' : 'delete']('KeyG'), on);
  // Ben's fist shaking is played by a timer that taps G.
  const shake = (p, on) => p.evaluate((on) => { clearInterval(window.__iv); if (on) window.__iv = setInterval(() => { window.__game.domain.shaking.level = 0.9; }, 10); else window.__game.domain.shaking.level = 0; }, on);
  // A slow computer gets longer to answer: the first domain stays open longer until we've seen that. (3 seconds of holding stays 3 seconds.)
  const stay = (k) => Promise.all([A, B].map((p) => p.evaluate((k) => { window.__game.CONFIG.purple.domain.time *= k; }, k)));
  await stay(4);
  await A.evaluate(() => { window.__game.domain._cast(); });
  check('a domain freezes whoever is inside', await until(B, () => window.__game.player.frozen));
  await key(B, true); const t = await B.evaluate(() => { const d = window.__game.domain, u = d.update.bind(d); window.__held = 0; d.update = (dt, h, i, x) => { if (h && d.charge > 0) window.__held += dt; u(dt, h, i, x); }; });
  const both = await until(B, () => window.__game.domain.clashes.length === 1) && await until(A, () => window.__game.domain.clashes.length === 1);
  await key(B, false);
  check('even frozen you can answer with your own, in 3 seconds', both, `${(await B.evaluate(() => window.__held)).toFixed(1)} s`);
  await B.waitForTimeout(300);
  check('while they clash nobody is frozen', await until(B, () => !window.__game.player.frozen) && await A.evaluate(() => !window.__game.player.frozen));
  await shake(B, true);
  const lead = (p, me) => until(p, (me) => { const c = window.__game.domain.clashes[0]; return c && (c.a.owner === 'me' === me ? c.balance : -c.balance) > 0.25; }, me);
  check('shaking pushes the border, for everyone', (await Promise.all([lead(B, true), lead(A, false)])).every(Boolean));
  await B.screenshot({ path: __dirname + '/out/clash.png' });
  const end = (p) => until(p, () => window.__game.domain.lastClash);
  await end(A); await end(B); await shake(B, false);
  const won = [await A.evaluate(() => window.__game.domain.lastClash.winner !== null && window.__game.domain.lastClash.winner !== 'me'), await B.evaluate(() => window.__game.domain.lastClash.winner === 'me')];
  check('who shakes harder wins, and everyone agrees', won.every(Boolean), won.join());
  check('the loser is hurt and caught in the winner\'s domain', await until(A, () => window.__game.player.frozen && window.__game.player.gore.wounds === 3));
  check('only the winner\'s is left, for its full time', await until(A, () => window.__game.domain.spheres.length === 1) && await B.evaluate(() => { const s = window.__game.domain.spheres.find((x) => !x.ending); return s?.owner === 'me' && !window.__game.player.frozen; }));
  // Cheating: a client can't declare itself the winner. And a tie, with an NPC on the host.
  const clear = (p) => p.evaluate(() => { const d = window.__game.domain; d.lastClash = null; d.spheres.forEach((s) => { s.start = -1e9; }); d.cooldown = 0; });
  await stay(0.25);
  await clear(A); await clear(B); await until(A, () => !window.__game.player.frozen && !window.__game.domain.spheres.length);
  await A.waitForTimeout(400);
  await A.evaluate(() => { const g = window.__game, d = g.domain, V = (x, y, z) => g.player.headPos.clone().set(x, y, z); g.herd.chance = 0; g.herd.add(); const n = window.n = g.herd.list[0]; n.brain._think = () => {}; n.brain.mode = 'idle'; n.brain.act = 'sit'; n.rig.position.set(25, -0.9, 14); });
  await A.waitForTimeout(900);
  await A.evaluate(() => { const g = window.__game, d = g.domain; d.castFor(window.n); d._cast(); d.spheres.forEach((s) => { if (s.owner?.npc) s.skill = 0; }); });
  check('an NPC\'s domain clashes too', await until(B, () => window.__game.domain.clashes.length === 1) && await A.evaluate(() => window.__game.domain.clashes.length === 1));
  await B.evaluate(() => { const g = window.__game; g.net.sendShot(12, g.domain.clashes[0].a.centre.toArray(), [0, 1, 0], 1); });
  await A.waitForTimeout(800);
  check('a client cannot decide it', await A.evaluate(() => window.__game.domain.clashes.length === 1));
  await A.evaluate(() => { const c = window.__game.domain.clashes[0]; c.start = performance.now() - 6.9e3; c.balance = 0; const w = window.n; w.state.gore = null; [c.a, c.b].forEach((s) => { if (s.owner?.npc) s.skill = -5; }); });
  check('a tie breaks both', await end(A) && await A.evaluate(() => window.__game.domain.lastClash.winner === null && window.__game.domain.spheres.every((s) => s.ending)) && await end(B) && await B.evaluate(() => window.__game.domain.lastClash.winner === null));
  check('and leaves nothing behind', await until(A, () => !window.__game.domain.spheres.length && !window.__game.player.frozen) && await until(B, () => !window.__game.domain.spheres.length && !window.__game.domain.clashes.length));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
