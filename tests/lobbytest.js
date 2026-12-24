// The lobby, voting and rounds (js/rounds.js, js/lobby.js), as players see them.
const { chromium } = require('playwright');
const fs = require('fs');
fs.mkdirSync(__dirname + '/out', { recursive: true });
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 640, height: 400 } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=lobby');
    await p.waitForFunction(() => window.__game, null, { timeout: 20000 }).catch(() => {});
    await p.addStyleTag({ content: '#panel,#vr{display:none}' });
    await p.evaluate((n) => { const g = window.__game; g.CONFIG.rounds.late = 200; g.gore.luck = 0; document.getElementById('name').value = n; }, name);
    return p;
  };
  const until = (p, f, a, t = 25000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
  const A = await open('Ann');
  check('you start in the lobby', await until(A, () => window.__game.place === 'lobby' && window.__game.net.isHost && window.__game.player.grounded && window.__game.player.torsoPos.z > 290));
  const B = await open('Bob');
  check('others see the same lobby', await until(B, () => window.__game.net.connected && !window.__game.net.isHost && window.__game.rounds.who.size === 2) && await until(A, () => window.__game.rounds.who.size === 2));
  // (time stands still in it while this test does its work)
  const hold = (p, s) => p.evaluate((s) => { window.__game.rounds.left = s; }, s);
  await hold(A, 900);
  await until(A, () => window.__game.gore.warm === 0); await A.waitForTimeout(500);
  await A.screenshot({ path: __dirname + '/out/lobby.png' });

  // Pressing keys on the lobby's computer with a hand
  const tap = async (p, label) => {
    await p.evaluate((label) => {
      const g = window.__game, c = g.lobby.computers[0], k = c.keys.find((k) => k.label === label), V = g.player.headPos.constructor;
      if (!window.hooked) { window.hooked = true; const orig = g.desktop.update.bind(g.desktop); g.desktop.update = (dt) => { const s = orig(dt); if (window.hand) s.hands[1].copy(g.rig.worldToLocal(new V(...window.hand))); return s; }; }
      const face = c.oz + 0.75;
      if (Math.abs(g.rig.position.z - face) > 0.05 || Math.abs(g.rig.position.x - c.ox) > 0.05) { g.rig.position.set(c.ox, 0, face); g.player.resetHands(); g.player.velocity.set(0, 0, 0); }
      window.key = [k.wx, k.wz];
    }, label);
    for (const y of [0.5, 0.42, 0.36, 0.31, 0.285, 0.31, 0.38, 0.46, 0.5]) await p.evaluate((y) => new Promise((done) => { window.hand = [window.key[0], y, window.key[1]]; requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 15))); }), y);
  };
  const page = (p) => p.evaluate(() => window.__game.lobby.computers[0].page);
  check('the computers there open on the MAP page', await page(A) === 5);
  await tap(A, '1');
  check('a number votes for a map, and everyone sees it', await A.evaluate(() => window.__game.rounds.mine.map === 'field') && await until(B, () => window.__game.rounds.who.get([...window.__game.rounds.who.keys()].find((k) => k !== window.__game.net.uid)).map === 'field'));
  await tap(A, '▼'); await tap(A, '1');
  await A.waitForTimeout(500);
  fs.writeFileSync(__dirname + '/out/lobby_mode.png', Buffer.from((await A.evaluate(() => window.__game.lobby.computers[0].canvas.toDataURL())).split(',')[1], 'base64'));
  check('and for a mode', await A.evaluate(() => window.__game.rounds.mine.mode === 'ffa'));
  await tap(B, '▲'); await tap(B, '6');
  check('the power is picked there too', await B.evaluate(() => window.__game.purple.fighter === 'ninja'));
  check('nobody has powers in the lobby, and nobody gets hurt', await A.evaluate(async () => {
    const g = window.__game, me = g.remotes.locals[0]; g.purple.enabled = true;
    const on = g.purple.on || g.king.on; g.king.api.hurt(me, { heavy: true, torn: true, dir: g.player.headPos.clone().set(0, 0, 1) });
    const ok = !on && !g.player.torn && !g.player.gore?.wounds; g.purple.enabled = false; return ok;
  }));
  // The walls hold, however hard you're thrown against them
  await B.evaluate(() => { window.hand = null; });
  const away = [];
  for (const v of [[60, 30, 0], [0, 5, -80], [-40, 60, 40]]) { await B.evaluate((v) => { const p = window.__game.player; p.knock(p.velocity.clone().set(...v)); }, v); await B.waitForTimeout(900); away.push(await B.evaluate(() => { const t = window.__game.player.torsoPos; return Math.abs(t.x) < 7 && Math.abs(t.z - 300) < 6 && t.y > 0 && t.y < 8 ? 'in' : t.toArray().map((v) => v.toFixed(1)).join(' '); })); }
  check('there is no way out of the room', away.every((x) => x === 'in'), away.join());

  // Ready
  await tap(A, 'ENTER');
  check('one of two being ready does not start it', await until(B, () => window.__game.rounds.readyCount === 1) && await A.evaluate(() => window.__game.rounds.left > 100));
  await A.waitForTimeout(400); await A.evaluate(() => { window.hand = null; });
  fs.writeFileSync(__dirname + '/out/lobby_board.png', Buffer.from((await A.evaluate(() => window.__game.board.canvas.toDataURL())).split(',')[1], 'base64'));
  await tap(B, '▼'); await tap(B, 'ENTER'); await B.evaluate(() => { window.hand = null; });
  check('once everyone is, it starts in five seconds', await until(A, () => window.__game.rounds.left <= 5 || window.__game.rounds.phase === 'play'));
  const both = async (f, a) => await until(A, f, a) && await until(B, f, a);
  check('the last seconds are counted down', await until(B, () => /^[123]$/.test(window.__game.banner.text)));
  check('everyone goes to the map, for the mode with the most votes', await both(() => { const g = window.__game; return g.place === 'map' && g.rounds.mode === 'ffa' && g.player.torsoPos.z < 100; }));
  check('powers are on for everyone, also who had them off', await A.evaluate(() => window.__game.purple.enabled && !window.__game.purple.wanted) && await B.evaluate(() => window.__game.ninja.on));
  const apart = await until(A, () => { const g = window.__game, o = [...g.remotes.players.values()][0]; return o.state.torsoPos.z < 100 && o.state.torsoPos.distanceTo(g.player.torsoPos) > 6; });
  check('they start away from each other', apart);

  // A real knockout: Bob's ninja ball at full power, right through Ann
  const kill = (by, victim) => by.evaluate(() => {
    const g = window.__game, o = [...g.remotes.players.values()][0].state, V = g.player.headPos.constructor, d = new V(0, 0, -1), at = o.torsoPos.clone();
    g.rig.position.set(at.x, 0, at.z + 1); g.player.lastRigPos.copy(g.rig.position); g.player.resetHands();
    return [at.toArray(), d.toArray()];
  }).then(async ([o, d]) => { await by.waitForTimeout(500); await victim.evaluate(([o, d]) => { const g = window.__game, p = [...g.remotes.players.values()][0]; g.player.velocity.set(0, 0, 0); g.ninja.receive(g.player.torsoPos.toArray(), d, p.peerId, 100); }, [o, d]); });
  const scores = (p) => p.evaluate(() => Object.fromEntries([...window.__game.rounds.who.values()].map((e) => [e.name, `${e.kills}/${e.deaths}`])));
  await kill(B, A);
  check('a knockout counts for who did it', await A.evaluate(() => window.__game.player.torn) && await both(() => { const w = [...window.__game.rounds.who.values()]; return w.find((e) => e.name === 'Bob')?.kills === 1 && w.find((e) => e.name === 'Ann')?.deaths === 1; }), JSON.stringify(await scores(B)));
  check('you come back on the map, away from the other', await until(A, () => { const g = window.__game, o = [...g.remotes.players.values()][0]; return !g.player.torn && g.place === 'map' && g.player.torsoPos.distanceTo(o.state.torsoPos) > 6; }));
  // By your own hand, or an NPC's: nobody gets a point
  await A.evaluate(() => { const g = window.__game; g.remotes.targets({ npc: true }); g.king.api.hurt(g.remotes.locals[0], { heavy: true, torn: true, dir: g.player.headPos.clone().set(0, 0, 1) }); });
  check('an NPC gets no points', await until(B, () => [...window.__game.rounds.who.values()].find((e) => e.name === 'Ann')?.deaths === 2) && (await scores(B)).Bob === '1/0', JSON.stringify(await scores(B)));
  await A.waitForTimeout(400); await A.screenshot({ path: __dirname + '/out/round.png' });
  fs.writeFileSync(__dirname + '/out/round_board.png', Buffer.from((await A.evaluate(() => window.__game.board.canvas.toDataURL())).split(',')[1], 'base64'));

  // Time's up while Ann lies in pieces and a domain is open
  await until(A, () => !window.__game.player.torn);
  await B.evaluate(() => { const g = window.__game; g.domain._open(g.player.torsoPos.clone(), g.player.headPos.clone().set(0, 0, -1), 'me', 3); });
  await hold(A, 0.5);
  check('the round ends in the lobby, in one piece', await both(() => { const g = window.__game; return g.place === 'lobby' && g.player.torsoPos.z > 290 && !g.player.torn && !g.player.frozen && !g.player.gore?.wounds && !g.domain.spheres.length; }));
  check('and everyone sees who won', await both(() => window.__game.rounds.last?.w.join() === 'Bob' && window.__game.banner.text === 'Bob WINS!'), await A.evaluate(() => window.__game.banner.text));

  // Last gorilla standing, and the host leaves in the middle of it
  await hold(A, 900);
  for (const p of [A, B]) await p.evaluate(() => { window.__game.rounds.vote('mode', 'last'); });
  await until(A, () => window.__game.rounds.votes('mode', [{ id: 'last' }])[0] === 2);
  await hold(A, 0.2);
  check('last gorilla standing: three lives each', await both(() => window.__game.place === 'map' && window.__game.rounds.rules.lives === 3));
  const die = (p) => p.evaluate(() => { const g = window.__game; g.remotes.targets([...g.remotes.players.values()][0]); g.king.api.hurt(g.remotes.locals[0], { heavy: true, torn: true, dir: g.player.headPos.clone().set(0, 0, 1) }); });
  await die(B); await until(A, () => [...window.__game.rounds.who.values()].find((e) => e.name === 'Bob').deaths === 1);
  const C = await open('Cat');
  await until(C, () => window.__game.rounds.who.size === 3);
  check('who comes in at the start can still join in', await until(C, () => window.__game.place === 'map'));
  await A.evaluate(() => { window.__game.rounds.left -= 30; });
  await until(B, () => window.__game.rounds.who.size === 3 && window.__game.rounds.left < 335);
  await A.close();
  const boss = async () => { for (let i = 0; i < 100; i++) { for (const p of [B, C]) if (await p.evaluate(() => window.__game.net.isHost)) return p; await B.waitForTimeout(200); } return null; };
  const H = await boss(), O = H === B ? C : B;
  check('when the host leaves, the round goes on where it was', !!H && await until(O, () => window.__game.net.connected && window.__game.remotes.players.size) && await H.evaluate(() => { const r = window.__game.rounds; return r.phase === 'play' && r.mode === 'last' && r.left < 335 && r.left > 200 && [...r.who.values()].find((e) => e.name === 'Bob').deaths === 1; }) && await O.evaluate(() => window.__game.place === 'map'));
  await until(B, () => !window.__game.player.torn); await die(B);
  await until(B, () => window.__game.player.torn === false); await die(B);
  check('out of lives: into the lobby, while the others play on', await until(B, () => window.__game.place === 'lobby' || window.__game.rounds.phase === 'lobby') && await until(B, () => window.__game.banner.text === "YOU'RE OUT!" || window.__game.rounds.phase === 'lobby'));
  // Ann has left (her score stays for a while), so Cat is the last one
  check('the last one left wins', await until(C, () => window.__game.rounds.phase === 'lobby' && window.__game.rounds.last?.w.join() === 'Cat', null, 40000), JSON.stringify(await C.evaluate(() => window.__game.rounds.last)));
  await C.waitForTimeout(500);
  fs.writeFileSync(__dirname + '/out/lobby_result.png', Buffer.from((await C.evaluate(() => window.__game.board.canvas.toDataURL())).split(',')[1], 'base64'));

  // Free play, ended by the players themselves
  for (const p of [B, C]) await p.evaluate(() => { const g = window.__game; g.purple.enabled = false; g.rounds.vote('mode', 'free'); g.rounds.toggleReady(); });
  const all = async (f) => await until(B, f) && await until(C, f);
  check('free play: powers are up to you', await all(() => window.__game.place === 'map' && window.__game.rounds.mode === 'free' && !window.__game.purple.enabled));
  await C.evaluate(() => window.__game.rounds.toggleReady()); await C.waitForTimeout(1500);
  const still = await C.evaluate(() => window.__game.rounds.phase === 'play');
  await B.evaluate(() => window.__game.rounds.toggleReady());
  check('a round ends early when most want that', still && await all(() => window.__game.place === 'lobby'));

  // Nonsense from others
  const bad = await B.evaluate(async () => {
    const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/js/rounds.js')), { validRound, validVote } = await import(u), g = window.__game;
    const ok = JSON.parse(JSON.stringify(g.rounds._pack())), v = { t: 'v', n: 1, m: '', g: '', r: true, d: 1, b: ['x'] };
    return [validRound(ok), validRound({ ...ok, l: 1e9 }), validRound({ ...ok, s: 'x' }), validRound({ ...ok, w: { g: 'ffa' } }), validVote(v), validVote({ ...v, d: -1 }), validVote({ ...v, b: [{}] })].join();
  });
  check('nonsense from others is ignored', bad === 'true,false,false,false,true,false,false', bad);
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
