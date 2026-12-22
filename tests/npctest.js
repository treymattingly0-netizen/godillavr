// NPC gorillas: the machine, how they get about, who sees them, what the powers do to them, and
// that they carry on when the host leaves.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=npcs');
    await p.fill('#name', name); await p.press('#name', 'Enter');
    await p.evaluate(() => { window.__game.purple.until = Date.now() + 3.6e6; });
    return p;
  };
  const until = (p, f, arg = null, ms = 60000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 480, 300);
  await until(A, () => window.__game.net.isHost);

  // Pressing the button with a hand: held above it, then pushed down.
  const press = (p, k) => p.evaluate((k) => new Promise((done) => {
    const g = window.__game, b = g.spawner.buttons[k], h = { tracked: true, pos: g.player.headPos.clone().set(b.x, 0.6, b.z) };
    const fake = { hands: [h], helpless: false };
    g.spawner.update(0.6, fake); h.pos.y = 0.3; g.spawner.update(0.01, fake); g.spawner.update(0.01, fake);
    h.pos.y = 0.6; g.spawner.update(0.01, fake); done();
  }), k);
  await press(A, 0);
  check('one slap on the green button makes one gorilla', await A.evaluate(() => window.__game.herd.list.length === 1));
  await A.evaluate(() => { for (let i = 0; i < 12; i++) window.__game.herd.add(); });
  check('there is a limit', await A.evaluate(() => window.__game.herd.list.length === 6 && window.__game.herd.count === 6));

  // A minute of their lives, without drawing it. (Speed is taken over a quarter of a second.)
  const life = await A.evaluate(() => {
    const g = window.__game, dt = 1 / 72, st = g.herd.list.map(() => ({ d: 0, max: 0, from: null, strokes: [0, 0], was: [false, false], far: 0, top: 0, low: 9 }));
    for (let k = 0; k < 72 * 60; k++) {
      const was = g.herd.list.map((n) => n.player.torsoPos.clone());
      g.herd.update(dt);
      if (k > 100) g.herd.list.forEach((n, i) => {
        const s = st[i], p = n.player.torsoPos, d = p.distanceTo(was[i]);
        s.d += d; if (k % 18 === 0) { if (s.from) s.max = Math.max(s.max, p.distanceTo(s.from) * 4); s.from = p.clone(); } s.far = Math.max(s.far, Math.hypot(p.x, p.z)); s.top = Math.max(s.top, p.y); s.low = Math.min(s.low, p.y);
        n.player.hands.forEach((h, j) => { if (h.touching && !s.was[j]) s.strokes[j]++; s.was[j] = h.touching; });
      });
    }
    return st;
  });
  const all = (f) => life.every(f), show = (f) => life.map(f).join(' ');
  check('they get about', all((s) => s.d > 15), show((s) => s.d.toFixed(0) + 'm'));
  check('by pushing off with both hands', all((s) => s.strokes[0] > 12 && s.strokes[1] > 12), show((s) => s.strokes.join('/')));
  check('at the speed of a player, with a leap now and then', all((s) => s.max < 9) && life.some((s) => s.top > 0.8), show((s) => `${s.max.toFixed(1)}m/s ${s.top.toFixed(1)}m`));
  check('without leaving, or sinking into the ground', all((s) => s.far < 18 && s.low > 0.04), show((s) => s.far.toFixed(0)));

  // Others
  const B = await open('Ben', 240, 150), C = await open('Cal', 240, 150);
  for (const p of [B, C]) check('a newcomer sees them all', await until(p, () => window.__game.remotes.npcs.size === 6 && window.__game.herd.list.length === 0));
  await until(B, () => window.__game.remotes.count === 2);
  const same = async () => { const [a, c] = await Promise.all([A, B].map((p) => p.evaluate(() => { const g = window.__game, l = g.net.isHost ? g.herd.list.map((n) => [n.id, n.player.torsoPos]) : [...g.remotes.npcs].map(([id, r]) => [id, r.state.torsoPos]); return Object.fromEntries(l.map(([id, p]) => [id, p.toArray()])); }))); return Object.keys(a).every((id) => c[id] && Math.hypot(a[id][0] - c[id][0], a[id][2] - c[id][2]) < 1.5); };
  let ok = false; for (let i = 0; i < 10 && !ok; i++) { ok = await same(); await A.waitForTimeout(150); }
  check('in the same places', ok);
  check('they are not counted, listed or called as players', await B.evaluate(() => { const g = window.__game; return g.remotes.count === 2 && g.computer.api.getInfo().names.length === 3 && g.remotes.players.size === 2; }));
  await A.evaluate(() => { const g = window.__game; g.rig.position.set(0, 0, 3); });
  await A.addStyleTag({ content: '#panel,#vr{display:none}' }); await A.waitForTimeout(600);
  await A.screenshot({ path: __dirname + '/out/npcs.png' });
  await press(B, 1);
  check('anyone can clear them', await until(A, () => window.__game.herd.list.length === 0) && await until(C, () => window.__game.remotes.npcs.size === 0));
  await B.waitForTimeout(600); await press(B, 0);
  check('and make new ones', await until(A, () => window.__game.herd.list.length === 1) && await until(C, () => window.__game.remotes.npcs.size === 1));

  // Powers. The gorilla is kept still at (20, 14) by having nothing to do.
  const still = () => A.evaluate(() => { const g = window.__game, n = g.herd.list[0]; n.brain._think = () => {}; n.brain.mode = 'idle'; n.brain.act = 'sit'; n.rig.position.set(20, -0.9, 14); n.player.resetHands(); n.player.velocity.set(0, 0, 0); });
  const shoot = (p, kind) => p.evaluate((kind) => { const g = window.__game, V = g.player.headPos.clone(); g.rig.position.set(20, 0, 19); g.purple._launch(kind, V.clone().set(20, 0.5, 18), V.clone().set(0, 0, -1), 'me'); g.net.sendShot(kind, [20, 0.5, 18], [0, 0, -1]); }, kind);
  await B.evaluate(() => { const g = window.__game; g.rig.position.set(20, 0, 19); }); await still(); await A.waitForTimeout(900);
  await shoot(B, 1);
  check('Red wounds one, and it runs', await until(A, () => { const n = window.__game.herd.list[0]; return n.player.gore?.wounds > 0 && n.brain.mode === 'flee'; }) && await until(C, () => [...window.__game.remotes.npcs.values()][0].avatar._hurt > 0));
  await A.waitForTimeout(1200); await still(); await A.waitForTimeout(300);
  await A.evaluate(() => { const g = window.__game, n = g.herd.list[0]; g.domain._open(n.player.torsoPos.clone(), n.player.velocity.clone().set(0, 0, -1), null); });
  check('Infinite Void freezes one', await until(A, () => window.__game.herd.list[0].player.frozen));
  await A.evaluate(() => { for (const s of window.__game.domain.spheres) s.start -= 60000; });
  await until(A, () => !window.__game.herd.list[0].player.frozen);
  await still(); await A.waitForTimeout(500);
  await shoot(B, 2);
  check('Purple tears one apart, for everyone', await until(A, () => window.__game.herd.list[0]?.player.torn && window.__game.gore.torn.bodies.length === 1) && await until(C, () => window.__game.gore.torn.bodies.length === 1));
  check('and then it is gone', await until(A, () => window.__game.herd.list.length === 0 && window.__game.herd.count === 0) && await until(C, () => window.__game.remotes.npcs.size === 0));

  // The host leaves: someone else carries on with the same gorillas.
  await A.evaluate(() => { for (let i = 0; i < 3; i++) window.__game.herd.add(); });
  await until(B, () => window.__game.remotes.npcs.size === 3); await until(C, () => window.__game.remotes.npcs.size === 3);
  const ids = await B.evaluate(() => [...window.__game.remotes.npcs.keys()].sort().join());
  await A.goto('about:blank');
  const settled = () => { const g = window.__game; return g.remotes.count === 1 && (g.net.isHost ? g.herd.list.length === 3 && !g.remotes.npcs.size : g.net.connected && g.remotes.npcs.size === 3 && !g.herd.list.length); };
  const both = await until(B, settled) && await until(C, settled);
  const now = await Promise.all([B, C].map((p) => p.evaluate(() => { const g = window.__game; return (g.net.isHost ? g.herd.list.map((n) => n.id) : [...g.remotes.npcs.keys()]).sort().join(); })));
  check('when the host leaves they carry on', both && now.every((s) => s === ids), now.join(' | '));
  await C.evaluate(() => { const g = window.__game; document.getElementById('room').value = 'elsewhere'; document.getElementById('join').click(); });
  check('they stay behind when you change rooms', await until(C, () => window.__game.net.isHost && window.__game.net.room === 'elsewhere' && window.__game.herd.count === 0));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
