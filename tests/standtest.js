// Midnight Toll and Four of a Kind: the stand, its rush, stopped time, the cards and 52 Pickup; that whoever's stand it is
// can see through it while it fights, and that everyone sees and feels the same. (cardtest.js runs the second half.)
const CARDS = process.argv[2] === 'cards';
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&lobby=0&room=stand' + (CARDS ? '2' : ''));
    await p.fill('#name', name); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 360, 240);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1 && window.__game.gore.warm === 0);
  for (const p of [A, B]) await p.evaluate(() => {
    const g = window.__game; g.gore.luck = 0; g.herd.chance = 0; g.computer.api.setPowers(true); g.computer.api.setFighter('king');
    window.other = () => [...g.remotes.players.values()][0]; window.hits = [];
    const h = g.gore.hit.bind(g.gore); g.gore.hit = (who, hit) => { window.hits.push({ me: !!who.me, torn: !!hit.torn, wounds: hit.wounds, arm: !!hit.arm, halted: !!who.state.halted }); h(who, hit); };
  });
  const place = async (p, x, z) => {
    await p.evaluate(([x, z]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.desktop.yaw = 0; g.desktop.pitch = 0; g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [x, z]);
    await until(p === A ? B : A, ([x, z]) => { const s = window.other().state.headPos; return Math.hypot(s.x - x, s.z - z) < 1; }, [x, z]);
  };
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);
  const fresh = async () => { await until(A, () => !window.__game.player.torn); await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); g.remotes.locals[0].suits?.clear(); g.player.velocity.set(0, 0, 0); }); await place(A, 20, 5); await place(B, 20, 6.8); await A.waitForTimeout(500); await A.evaluate(() => { window.hits.length = 0; }); };
  const rested = () => until(B, () => { const s = window.__game.stands; return !(s.tired > 0) && !s.rush && !s._spent && [...s.views.values()][0]?.breath > 3; });

  if (!CARDS) {
  // ---------- Midnight Toll ----------
  await B.evaluate(() => window.__game.computer.api.setFighter('toll'));
  check('choosing it brings out the stand, solid, for you and for others', await until(B, () => { const g = window.__game, v = g.stands.views.get(g.remotes.locals[0]); return v?.here === 1 && v.stand.which === 0 && v.stand.solid.visible; }) && await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v?.here === 1 && v.stand.which === 0 && v.stand.solid.visible; }));
  await fresh();
  await key(B, 'KeyX', true);
  const ghost = await until(B, () => { const g = window.__game, v = g.stands.views.get(g.remotes.locals[0]); return v.rushing && v.rush > 0.95 && !v.stand.solid.visible && v.stand.ghosts.every((m) => m.visible); });
  const solid = await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v.rushing && v.stand.solid.visible && !v.stand.ghosts.length; });
  check('while it fights, you see a ghost of it and others the real thing', ghost && solid, `${ghost} ${solid}`);
  // The same picture with and without it, around whoever is being hit, and with it as solid as others see it
  const through = () => B.evaluate(() => {
    const g = window.__game, r = g.renderer, v = g.stands.views.get(g.remotes.locals[0]).stand, f = g.stands.flurry.map((x) => x.mesh), gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const shoot = () => { r.render(g.rig.parent, g.camera); const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const see = (gh, so) => { v.ghosts.forEach((m) => { m.visible = gh; }); v.solid.visible = so; f.forEach((m, i) => { m.visible = gh && was[i]; }); return shoot(); };
    const was = f.map((m) => m.visible), none = see(false, false), ghost = see(true, false), real = see(false, true); see(true, false);
    const p = window.other().state.torsoPos.clone().project(g.camera), cx = (p.x + 1) / 2 * w, cy = (p.y + 1) / 2 * h;
    const diff = (a, near) => { let s = 0, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (near && Math.hypot(x - cx, y - cy) > h * 0.22) continue; const o = (y * w + x) * 4; s += Math.abs(a[o] - none[o]) + Math.abs(a[o + 1] - none[o + 1]) + Math.abs(a[o + 2] - none[o + 2]); n += 765; } return s / n; };
    return { target: diff(ghost, true), all: diff(ghost), solid: diff(real) };
  });
  const seen = await through();
  check('you can see whoever it hits, and the rest, right through it', seen.target < 0.08 && seen.all < 0.08 && seen.all < seen.solid * 0.5 && seen.solid > 0.02, JSON.stringify(seen));
  check('the rush wounds them bit by bit, and enough of it kills', await until(A, () => window.hits.some((h) => h.torn)) && await A.evaluate(() => window.hits[0].wounds === 1 && !window.hits[0].torn && window.hits.length >= 3), JSON.stringify(await A.evaluate(() => window.hits)));
  check('holding on doesn\'t make it last forever', await until(B, () => window.__game.stands.rush === 0 && window.__game.stands._spent));
  await key(B, 'KeyX', false);
  await fresh(); await rested();
  await key(B, 'KeyX', true); await until(A, () => window.hits.length === 1); await key(B, 'KeyX', false);
  check('a shorter one ends with a punch that sends them flying', await until(A, () => window.__game.player.torsoPos.z < 0 && !window.__game.player.torn));

  await fresh(); await rested();
  const z = await A.evaluate(() => { const g = window.__game; g.herd.add(); const n = g.herd.list.at(-1); n.rig.position.set(24, -0.9, 4); n.brain._think = () => {}; return g.player.torsoPos.z; });
  // A wound breaks it off
  await key(B, 'KeyT', true);
  const seenIt = await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v.windT > 1 && v.warn.clock.visible && v.warn.dial.visible && v.words === 'wind' && !window.__game.player.halted; });
  const far = await A.evaluate(() => { const g = window.__game, c = window.__game.stands.views.get(window.other()).warn.clock, eye = g.player.headPos; g.desktop.yaw = 0; const d = c.position.clone().sub(eye).normalize(); return d.angleTo(d.clone().set(0, 0, -1).applyQuaternion(g.player.headQuat)); });
  check('everyone gets a warning first, also when they look the other way', seenIt && far < 0.65, `${seenIt} ${far}`);
  await B.evaluate(() => { const g = window.__game; g.stands.api.hurt(g.remotes.locals[0], { wounds: 1, limb: 0, dir: g.player.headPos.clone().set(0, 0, 1) }); });
  await until(A, () => window.__game.stands.views.get(window.other()).words === 'broken');
  check('a wound breaks it off', await A.evaluate(() => window.__game.stands.views.get(window.other()).words === 'broken' && !window.__game.player.halted && !window.__game.stands.stops.length) && await B.evaluate(() => { const s = window.__game.stands; return !s.stops.length && s.cooldown[0] > 3 && s.cooldown[0] <= 10; }));
  await key(B, 'KeyT', false);
  await B.evaluate(() => { const g = window.__game; g.gore.clean(g.player); g.stands.cooldown[0] = 0; }); await A.waitForTimeout(1600);
  await B.evaluate(() => { const g = window.__game; g.net.sendShot(17, g.player.torsoPos.toArray(), [0, 1, 0]); }); await A.waitForTimeout(600);
  check('nobody can stop time without the warning', await A.evaluate(() => !window.__game.stands.stops.length && !window.__game.player.halted));
  const t0 = Date.now(); await key(B, 'KeyT', true);
  const caught = await until(A, () => window.__game.player.halted && window.__game.player.frozen);
  const wait = Date.now() - t0; await key(B, 'KeyT', false);
  const free = await B.evaluate(() => { const g = window.__game; return !g.player.halted && !g.player.frozen && g.stands.stops.length === 1; });
  check('time stops for everyone but you, also for NPCs', wait > 2300 && caught && free && await A.evaluate(() => window.__game.herd.list.at(-1).player.halted));
  const c0 = await A.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /js\/clock\.js/.test(n))); const a = m.clock(); await new Promise((r) => setTimeout(r, 300)); return m.clock() - a; });
  check('attacks and effects stand still too', c0 === 0, String(c0));
  await key(B, 'KeyX', true);
  const owed = await until(A, () => [...window.__game.stands.owed.values()].some((m) => [...m.values()].some((o) => o.t > 0.3)), null, 5000), quiet = await A.evaluate(() => window.hits.length === 0 && window.__game.player.halted);
  await key(B, 'KeyX', false); await rested(); await until(A, () => window.__game.stands._left < 0.2 || !window.__game.player.halted, null, 6000); await key(B, 'KeyX', true); // (and it's still punching when time moves on)
  const landed = await until(A, () => window.hits.some((h) => h.me) && !window.__game.player.halted), felt = await A.evaluate(() => ({ hits: window.hits, stops: window.__game.stands.stops.length }));
  check('what it hits meanwhile is felt all at once afterwards', owed && quiet && landed && !felt.hits.some((h) => h.halted) && felt.stops === 0, JSON.stringify([owed, quiet, landed, felt]));
  check('then it moves on for everyone, and they fly', await until(A, (z) => !window.__game.player.frozen && (window.__game.player.torn || window.__game.player.torsoPos.z < z - 1.5), z, 15000) && await until(B, () => !window.__game.stands.stops.length) && await A.evaluate(() => !window.__game.herd.list.at(-1)?.player.halted), JSON.stringify([z, await A.evaluate(() => { const p = window.__game.player; return [p.torsoPos.toArray(), p.velocity.toArray(), p.torn, p.frozen]; })]));
  await key(B, 'KeyX', false);
  check('it takes a while before it can be done again', await B.evaluate(() => { const c = window.__game.stands.cooldown[0]; return c > 15 && c < 35; }));
  // Someone with the same stand isn't caught
  await A.evaluate(() => { const g = window.__game; g.herd.clear(); g.computer.api.setFighter('toll'); }); await fresh(); await B.waitForTimeout(500);
  await A.evaluate(() => { window.got = 0; const s = window.__game.stands, r = s.receive.bind(s); s.receive = (...a) => { window.got++; r(...a); }; window.__game.stands._stop(window.other(), window.other().state.torsoPos.clone()); }); await A.waitForTimeout(400);
  check('another Midnight Toll can move in it', await A.evaluate(() => window.__game.stands.stops.length === 1 && !window.__game.player.halted));
  await A.evaluate(() => { const g = window.__game; g.stands.clear(); g.computer.api.setFighter('king'); });
  } else {
  // ---------- Four of a Kind ----------
  await A.evaluate(() => { window.got = 0; const s = window.__game.stands, r = s.receive.bind(s); s.receive = (...a) => { window.got++; r(...a); }; });
  await B.evaluate(() => { const g = window.__game; g.stands.clear(); g.computer.api.setFighter('jest'); });
  check('the other stand has four arms', await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v?.here === 1 && v.stand.which === 1 && v.stand.arms === 4; }));
  const before = await A.evaluate(() => window.got);
  await B.evaluate(() => { const g = window.__game, p = g.player.torsoPos.toArray(); g.net.sendShot(17, p, [0, 1, 0]); g.net.sendShot(18, p, [0, 0, -1], 7); }); await A.waitForTimeout(700);
  check('stopping time without that stand is ignored, and so is a card that does not exist', await A.evaluate((n) => window.got === n && !window.__game.stands.stops.length, before));
  // One card of a suit from here; aimed at the chest
  const card = async (suit) => {
    await until(B, () => window.__game.stands.wait === 0 && window.__game.player.hands[1].curl[0] < 0.3);
    await A.evaluate(() => { window.hits.length = 0; window.stun = 0; window.vz = 0; const g = window.__game; clearInterval(window.look); window.look = setInterval(() => { window.stun = Math.max(window.stun, g.player.knockT ?? 0); window.vz = Math.min(window.vz, g.player.velocity.z); }, 5); });
    await B.evaluate((suit) => { const g = window.__game; g.stands.deal = [suit]; const p = g.player; p.pointing = (i, out) => out.copy(window.other().state.torsoPos).sub(p.hands[i].view ?? p.hands[i].pos).normalize(); }, suit);
    await key(B, 'KeyF', true); const hit = await until(A, () => window.hits.length > 0, null, 9000); await key(B, 'KeyF', false); await A.waitForTimeout(250);
    return { hit, ...await A.evaluate(() => ({ hits: window.hits.slice(), stun: window.stun, vz: window.vz, torn: window.__game.player.torn })) };
  };
  await fresh(); const spade = await card(0);
  check('a spade cuts deep', spade.hit && !spade.torn && (spade.hits[0].wounds === 2 || spade.hits[0].arm), JSON.stringify(spade));
  await fresh(); await B.evaluate(() => { window.__game.player.gore.wounds = 2; }); const heart = await card(1);
  check('a heart cuts, and heals whoever threw it', heart.hit && heart.hits[0].wounds === 1 && await B.evaluate(() => window.__game.player.gore.wounds < 2), JSON.stringify([heart, await B.evaluate(() => window.__game.player.gore.wounds)]));
  await fresh(); const diamond = await card(2);
  check('a diamond explodes and throws them back', diamond.hit && !diamond.torn && diamond.vz < -4, JSON.stringify(diamond));
  await fresh(); const club = await card(3);
  check('a club makes them lose their grip for a while', club.hit && club.stun > 0.9 && !club.torn, JSON.stringify(club));
  await fresh(); const four = [];
  for (const s of [3, 1, 0, 2]) { await place(A, 20, 5); four.push(await card(s)); }
  check('all four suits on one gorilla: dead', four.slice(0, 3).every((c) => c.hit && !c.torn) && four[3].torn, JSON.stringify(four.map((c) => c.torn)));
  check('an empty hand gets four new ones', await until(B, () => window.__game.stands.deal.length === 4 && new Set(window.__game.stands.deal).size === 4) && await until(A, () => window.__game.stands.views.get(window.other()).n.cards === 4));
  await B.evaluate(() => { delete window.__game.player.pointing; });
  await fresh(); await key(B, 'KeyT', true);
  check('52 Pickup: the whole deck flies out around you', await until(B, () => window.__game.stands.pickups.length === 1 && window.__game.stands.deck.mesh.count >= 52)); await key(B, 'KeyT', false);
  check('it cuts whoever it passes', await until(A, () => window.hits.length > 0 && !window.__game.stands.pickups.length), JSON.stringify(await A.evaluate(() => window.hits)));

  check('it says so when all four hit', await B.evaluate(() => window.__game.stands.views.get(window.__game.remotes.locals[0]).said.four > 0) && await A.evaluate(() => window.__game.stands.views.get(window.other()).said.four > 0));
  }
  // Every line there is loads and plays
  const spoken = await B.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /js\/sfx\.js/.test(n))); m.unlockAudio(); await m.loadVoices(); const at = window.__game.player.headPos, all = [['summon', 'rush', 'wind', 'stop', 'go', 'kill', 'broken'], ['summon', 'rush', 'heart', 'pickup', 'four', 'kill']]; return all.flatMap((l, w) => l.map((n) => [n, m.say(w, n, at)]).filter(([, h]) => !h || !(h.until > performance.now() + 500)).map(([n]) => n)); });
  check('the stands\' voice lines are all there', spoken.length === 0, spoken.join());
  // Nothing of it is left behind
  await B.evaluate(() => window.__game.computer.api.setFighter('king'));
  check('another fighter: the stand is gone', await until(B, () => !window.__game.stands.views.size) && await until(A, () => !window.__game.stands.views.size));
  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('toll'); g.computer.api.setPowers(false); }); await B.waitForTimeout(500);
  check('powers off: no stand', await B.evaluate(() => !window.__game.stands.views.size && !window.__game.stands.on));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
