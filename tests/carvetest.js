// Cutting the map: slashes slice blocks in two and the smaller piece falls off, Hollow Purple bores
// tunnels and digs a trench, everyone sees the same, and it all grows back.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 240, height: 150 } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=carve');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann');
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben');
  for (const p of [A, B]) {
    await until(p, () => window.__game.remotes.count === 1);
    await p.evaluate(() => {
      const g = window.__game, V = g.player.headPos.constructor;
      window.V = (x, y, z) => new V(x, y, z);
      const all = g.world.boxes.filter((x) => x.breakable);
      window.pillar = all.find((x) => x.max.y > 5); window.wall = all.find((x) => x !== window.pillar && x.max.y > 2.5 && x.max.x < 0);
      window.at = (box, x, y, z) => g.world.distanceTo(window.V(x, y, z), box, null);
      window.cuts = () => all.map((x) => (x.cuts ?? []).map((k) => [k.x, k.y, k.z, k.o ? k.r : k.c].map((v) => v.toFixed(2) * 1).join()).join(';')).join('|');
    });
  }
  // Fired by Ben, over the network
  const shoot = async (kind, o, d, tilt) => {
    // He has to be there: the host blocks shots that start far from whoever fires them.
    // (resetHands: or his hands hold on to the old place and pull him back)
    await B.evaluate(([x, , z]) => { const g = window.__game, p = g.player; g.rig.position.set(x + 1, 0, z + 1.5); p.lastRigPos.copy(g.rig.position); p.velocity.set(0, 0, 0); p.resetHands(); }, o);
    await until(A, ([x, , z]) => [...window.__game.remotes.players.values()].some((r) => Math.hypot(r.state.headPos.x - x, r.state.headPos.z - z) < 4), o);
    await B.evaluate(([kind, o, d, tilt]) => {
    const g = window.__game;
    if (kind === 4) { g.king._slash(window.V(...o), window.V(...d).normalize(), tilt, 'me'); g.net.sendShot(4, o, window.V(...d).normalize().toArray(), tilt); }
    else { g.purple._launch(2, window.V(...o), window.V(...d).normalize(), 'me'); g.net.sendShot(2, o, window.V(...d).normalize().toArray(), 0); }
    }, [kind, o, d, tilt]);
  };
  const mid = await A.evaluate(() => window.pillar.getCenter(window.V(0, 0, 0)).toArray());
  const start = await A.evaluate(() => [window.pillar.max.y, window.wall.min.toArray(), window.wall.max.toArray()]);

  await shoot(4, [mid[0], 3.8, mid[2] + 3], [0, 0, -1], 0.5);
  check('a slash cuts a block in two', await until(A, () => window.pillar.cuts?.length === 1) && await until(B, () => window.pillar.cuts?.length === 1));
  const cut = await A.evaluate(([x, , z]) => ({ low: window.at(window.pillar, x, 1, z), high: window.at(window.pillar, x, window.pillar.max.y - 0.3, z), shown: window.pillar.mesh.visible }), mid);
  check('the smaller piece is gone, the bigger one stays solid', cut.low < 0 && cut.high > 0.3 && !cut.shown, JSON.stringify(cut));
  check('the piece really falls off, down to the ground', await until(A, () => { const c = window.__game.hero.ruin.carver.pieces; return c.length === 1 && c[0].still && c[0].pos.y < 1.6; }), await A.evaluate(() => { const c = window.__game.hero.ruin.carver.pieces[0]; return c ? c.pos.toArray().map((v) => v.toFixed(1)).join() + ' ' + c.still : 'none'; }));

  const [, lo, hi] = start, wx = (lo[0] + hi[0]) / 2, front = hi[2];
  await shoot(2, [wx, 1.6, front + 2.5], [0, 0, -1], 0);
  check('Hollow Purple bores a hole into a block', await until(A, () => window.wall.cuts?.length === 1) && await until(B, () => window.wall.cuts?.length === 1));
  const hole = await A.evaluate(([x, lo, hi]) => [0.1, 0.5, 0.9].map((t) => window.at(window.wall, x, 1.6, lo + (hi - lo) * t)).concat(window.at(window.wall, x, 2.6, (lo + hi) / 2)), [wx, lo[2], hi[2]]);
  check('right through, with the rest still solid', hole.slice(0, 3).every((d) => d > 0.3) && hole[3] < 0, hole.map((x) => x.toFixed(2)).join());
  const c = [await A.evaluate(() => window.cuts()), await B.evaluate(() => window.cuts())];
  check('everyone has the same cuts', c[0] === c[1], c[0]);

  await A.waitForTimeout(1000 * await A.evaluate(async () => (await import(new URL('js/config.js?t', location.href))).CONFIG.purple.purple.cooldown)); // as often as the game allows
  await shoot(2, [18, 0.6, 20], [0, 0, -1], 0);
  check('fired low, it digs a trench', await until(A, () => window.__game.world.pits.some((p) => p.len > 5)) && await A.evaluate(() => { const g = window.__game, p = g.world.pits.find((x) => x.len); return g.world.signedDistance(window.V(p.x + p.dx * 3, 0, p.z + p.dz * 3)) > 0.2; }));

  // The King's other attacks
  await B.evaluate(() => { const g = window.__game; g.king._barrage(window.V(5, 1, -8.5), window.V(0, 0, -1), 'me'); });
  check('the barrage cuts blocks inside it up', await until(B, () => window.__game.world.boxes.some((x) => x.breakable && x !== window.pillar && x.cuts?.filter((k) => !k.o).length >= 2)) , await B.evaluate(() => window.cuts()));

  await until(B, () => !window.__game.king.barrages.length);
  // Growing back, with someone inside the tunnel
  await A.evaluate(([x, z]) => { const g = window.__game; g.rig.position.set(x, 1.2, z); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [wx, (lo[2] + hi[2]) / 2]);
  for (const p of [A, B]) await p.evaluate(() => { const g = window.__game; for (const c of g.hero.ruin.carver.cut.values()) c.at -= 23000; for (const c of g.hero.ruin.carver.pieces) c.start -= 23000; for (const q of g.hero.ruin.pits) q.born -= 25000; for (const q of g.hero.ruin.broken) q.at -= 30000; });
  const whole = () => { const g = window.__game, c = g.hero.ruin.carver; return !c.cut.size && !c.pieces.length && !g.world.pits.length && g.world.boxes.includes(window.pillar) && window.pillar.mesh.visible && !window.pillar.cuts && !window.wall.cuts; };
  check('it all grows back', await until(A, whole) && await until(B, whole));
  check('and nobody gets stuck inside', await until(A, () => window.__game.world.signedDistance(window.__game.player.headPos) > 0 && window.__game.world.signedDistance(window.__game.player.torsoPos) > 0), await A.evaluate(() => window.__game.player.headPos.toArray().map((v) => v.toFixed(1)).join()));
  await A.evaluate(() => { const g = window.__game; for (let i = 0; i < 40; i++) for (const x of [...g.world.boxes]) if (x.breakable) g.hero.ruin.carver.slice(x, x.getCenter(window.V(0, 0, 0)).add(window.V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)), window.V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), window.V(1, 0, 0)); });
  check('endless cutting stays within limits', await A.evaluate(() => { const c = window.__game.hero.ruin.carver; return c.pieces.length <= 24 && [...c.cut.keys()].every((x) => x.cuts.length <= 12); }));
  await A.waitForTimeout(500);
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
