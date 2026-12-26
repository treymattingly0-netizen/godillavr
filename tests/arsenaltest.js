// The twenty fighters of js/roster.js: every move of every one hits someone on another device, and what's special about some.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
const PART = Number(process.env.PART || 1); // three parts that run at the same time: fighters 1-10, 11-20, and what's special
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 220, height: 140 } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message + e.stack.split('\n')[1]));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=kits' + PART);
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 25000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann'); await until(A, () => window.__game.net.isHost);
  const B = await open('Ben');
  for (const p of [A, B]) {
    await until(p, () => window.__game.remotes.count === 1 && window.__game.gore.warm === 0);
    await p.evaluate(async () => {
      const g = window.__game, v = document.querySelector('script[type=module]').src.split('?')[1];
      window.R = await import('/js/roster.js?' + v); g.gore.luck = 0; g.computer.api.setPowers(true);
      // Stand here, whole and rested
      window.stand = (x, z, w = 0) => { const p = g.player; if (p.torn) { p.mend(); g.gore.clean(p); } p.iced = p.slowT = 0; g.arsenal._drag = null; g.rig.position.set(x, 0, z); g.rig.updateMatrixWorld(); g.desktop.yaw = 0; g.desktop.pitch = 0; p.velocity.set(0, 0, 0); p.knockT = 0; p.resetHands(); p.lastRigPos.copy(g.rig.position); if (p.gore) { p.gore.wounds = w; p.gore.healT = 60; } };
      window.other = () => [...g.remotes.players.values()][0];
      window.use = (slot) => { const a = g.arsenal; a.cool[a.i][slot] = 0; a.tired = 0; a._fire(a.i, slot, 1); };
    });
  }
  const seen = (p, x, z) => until(p, ([x, z]) => { const h = window.other()?.state; return h && !h.torn && !(h.orbFlags & 8192) && Math.hypot(h.headPos.x - x, h.headPos.z - z) < 0.5 && Math.hypot(window.other().target.headPos.x - x, window.other().target.headPos.z - z) < 0.4; }, [x, z]);
  let turn = 0;
  const ready = async (gap = 1.3, w = 0) => { const x = 16 + (turn++ % 3) * 2; await Promise.all([A.evaluate(([x, z, w]) => window.stand(x, z, w), [x, 12 - gap, w]), B.evaluate(([x]) => window.stand(x, 12), [x])]); await Promise.all([seen(B, x, 12 - gap), seen(A, x, 12)]); await Promise.all([A, B].map((p) => until(p, () => window.__game.player.grounded || window.__game.player.hands.some((h) => h.touching)))); };
  const pick = async (p, id) => { await p.evaluate((id) => window.__game.computer.api.setFighter(id), id); await until(p === A ? B : A, (id) => { const k = window.R.readKit(window.other().state.kit || 0); return k && window.R.ROSTER[k.i].id === id; }, id); };
  const wounds = () => A.evaluate(() => window.__game.player.gore?.wounds ?? 0);

  await A.evaluate(() => window.__game.computer.api.setFighter('strongest'));
  const all = await A.evaluate(() => window.R.ROSTER.map((f) => ({ id: f.id, moves: [0, 1, 2].map((s) => window.R.moveOf(window.R.indexOf(f.id), s, false)), mode: [0, 1].map((s) => (f.special[window.R.SLOTS[s]] ? window.R.moveOf(window.R.indexOf(f.id), s, true) : null)) })));
  check('there are twenty', all.length === 20);
  const HITS = ['cut', 'punch', 'cone', 'whip', 'bolt', 'nova', 'spikes', 'dash', 'storm', 'beam'];
  for (const f of PART < 3 ? all.slice(PART * 10 - 10, PART * 10) : []) {
    const bad = [];
    await pick(B, f.id);
    const one = async (slot, m, mode) => {
      if (!HITS.includes(m.do)) return;
      await ready(m.seek ? 9 : m.do === 'bolt' ? 3 : m.do === 'spikes' ? 2 : m.third ? 1.1 : 1.3);
      // (spikes come out where the hand points: look down at them)
      await B.evaluate(([down, mode, t, far]) => { const g = window.__game; if (mode) g.arsenal.mode = t; if (down) g.desktop.pitch = -0.32; else if (far) g.desktop.yaw = 0.07; }, [m.do === 'spikes', mode, 5, m.do === 'bolt' && !m.seek]); // (the right hand is a bit to the right)
      if (m.do === 'spikes' || m.do === 'bolt') await B.evaluate(async () => { for (let k = 0; k < 5; k++) await new Promise(requestAnimationFrame); });
      const n = m.third ? 3 : 1; await A.evaluate(() => { window.moved = 0; window.at = window.__game.player.torsoPos.clone(); });
      for (let k = 0; k < n; k++) { await B.evaluate((s) => window.use(s), slot); if (n > 1) { await B.waitForTimeout(800); if (k < 2) await A.evaluate(async () => { window.stand(window.at.x, window.at.z, window.__game.player.gore?.wounds ?? 0); for (let k = 0; k < 4; k++) await new Promise(requestAnimationFrame); }); } }
      const ok = await until(A, ([w, push]) => { const p = window.__game.player; return (p.gore?.wounds ?? 0) >= w && (!push || p.torsoPos.distanceTo(window.at) > 0.25); }, [m.wounds ?? 0, (m.push || 0) + (m.up || 0) > 2], 6000);
      if (!ok || (await wounds()) !== (m.wounds ?? 0) && m.do !== 'storm') bad.push(`${mode ? 'mode ' : ''}${slot} ${m.do}: ${await wounds()} for ${m.wounds}`);
      if (mode) await B.evaluate(() => { window.__game.arsenal.mode = 0; });
    };
    for (let s = 0; s < 3; s++) await one(s, f.moves[s], false);
    for (let s = 0; s < 2; s++) if (f.mode[s]) await one(s, f.mode[s], true);
    check(f.id + ': every move does what it should', !bad.length, bad.join('; '));
  }

  if (PART < 3) { check('no page or shader errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0); }

  // With the keys: a swing, a shot and a special, as a guest (so the host's checks let them through)
  await pick(B, 'gale'); await ready();
  await B.evaluate(() => { window.__game.arsenal.cool.forEach((c) => c.fill(0)); window.__game.desktop.keys.add('KeyX'); }); await B.waitForTimeout(400); await B.evaluate(() => window.__game.desktop.keys.delete('KeyX'));
  check('swinging works with the hands', await until(A, () => window.__game.player.gore.wounds === 1));
  await ready(); await B.evaluate(() => { window.__game.desktop.keys.add('KeyF'); }); 
  check('so does the trigger', await until(A, () => window.__game.player.gore.wounds === 1)); await B.evaluate(() => window.__game.desktop.keys.delete('KeyF'));
  await ready(); await B.evaluate(() => { window.__game.desktop.keys.add('KeyT'); });
  check('everyone sees the special coming', await until(A, () => window.R.readKit(window.other().state.kit)?.doing === 1));
  check('and it comes', await until(A, () => window.__game.arsenal.storms.length === 1)); await B.evaluate(() => window.__game.desktop.keys.delete('KeyT'));
  check('then it has to load again', await B.evaluate(() => window.__game.arsenal.cool[window.__game.arsenal.i][2] > 15));
  await until(A, () => !window.__game.arsenal.storms.length);
  await ready(); await B.evaluate(() => { for (let k = 0; k < 12; k++) window.use(0); }); await A.waitForTimeout(700);
  check('the host stops anyone going too fast', (await wounds()) <= 1, String(await wounds()));

  // Fourth hit kills
  await pick(B, 'wanderer'); await ready(1.3, 0); await A.evaluate(() => { window.__game.player.gore.wounds = 3; window.__game.player.gore.healT = 60; });
  await B.waitForTimeout(900); await B.evaluate(() => window.use(0));
  check('three wounds, and the next one kills', await until(A, () => window.__game.player.torn));

  // Titan
  await pick(B, 'scout'); await ready(3); await B.evaluate(() => { window.__game.arsenal.cool.forEach((c) => c.fill(0)); window.__game.desktop.keys.add('KeyT'); });
  check('the scout turns into a giant', await until(B, () => window.__game.player.size === 2.5 && window.__game.player.headPos.y > 1.2), String(await B.evaluate(() => window.__game.player.headPos.y))); await B.evaluate(() => window.__game.desktop.keys.delete('KeyT'));
  check('everyone sees it', await until(A, () => window.other().avatar.root.scale.x > 2.45 && window.other().state.headPos.y > 1.2));
  check('and it stands on the ground', await B.evaluate(() => { const p = window.__game.player; return Math.abs(p.torsoPos.y - 0.5) < 0.12; }), String(await B.evaluate(() => window.__game.player.torsoPos.y)));
  // (the fastest they get)
  const speed = (p, enough = 99) => p.evaluate(async (enough) => { const g = window.__game, u = g.player.update; let most = 0, n = 0, dts = 0, lost = 0; g.player.update = function (dt, i) { u.call(this, dt, i); n++; dts += dt; lost += this.hands.some((h) => !h.tracked); window.gait = { frames: n, dt: +(dts / n).toFixed(3), lost }; most = Math.max(most, Math.hypot(this.velocity.x, this.velocity.z)); }; g.desktop.keys.add('KeyW'); for (let i = 0; i < 25 || (enough < 99 && most < enough && i < 80); i++) await new Promise((r) => setTimeout(r, 100)); g.desktop.keys.delete('KeyW'); delete g.player.update; return most; }, enough);
  const slow = await speed(B); await B.evaluate(() => { const g = window.__game, p = g.player; g.arsenal.mode = 9; p.gore ??= null; g.arsenal.api.hurt({ me: true, state: p, avatar: g.avatar }, { torn: true, dir: p.velocity.clone().set(0, 0, 1), by: {}, src: 'x' }); });
  check('a beaten giant drops out of it alive', await until(B, () => window.__game.player.size === 1 && !window.__game.player.torn) && await B.evaluate(() => window.__game.player.gore.wounds > 0));
  await B.evaluate(() => { window.stand(16, 14); window.__game.arsenal.tired = 0; }); const fast = await speed(B, slow * 1.5);
  check('and is quicker on foot', fast > slow * 1.3, `${slow.toFixed(1)} as a giant, ${fast.toFixed(1)} m/s ` + await B.evaluate(() => { const g = window.__game, p = g.player; return JSON.stringify({ size: p.size, boost: p.boost, slowT: p.slowT, arms: p.gore?.arms, wounds: p.gore?.wounds, at: p.torsoPos.toArray().map((v) => +v.toFixed(1)), yaw: g.desktop.yaw, torn: !!p.torn, frozen: !!p.frozen, gait: window.gait, mode: g.arsenal.mode, tired: g.arsenal.tired }); }));

  // Try-again Gorilla
  const hurt = (o = {}) => B.evaluate((o) => { const g = window.__game; return g.arsenal.api.hurt({ me: true, state: g.player, avatar: g.avatar }, { dir: g.player.velocity.clone().set(0, 0, 1), by: {}, src: 'x', ...o }); }, o);
  await pick(B, 'retry'); await ready(4); const t = Date.now(); await B.evaluate(() => { window.died = window.__game.player.headPos.clone(); }); await hurt({ torn: true });
  check('Try-again Gorilla dies', await B.evaluate(() => window.__game.player.torn));
  check('and is straight back, right there', await until(B, () => !window.__game.player.torn && window.__game.player.headPos.distanceTo(window.died) < 1.5) && Date.now() - t < 2500, `${Date.now() - t} ms`);
  // Armor, getting used to things, the counter
  await pick(B, 'brute'); await ready(4); const steel = [await hurt(), await hurt()]; check('plating stops one hit, not the next', !steel[0] && steel[1], steel.join());
  await pick(B, 'wheel'); await ready(4); const used = [await hurt(), await hurt(), await hurt(), await hurt({ src: 'y' })]; check('the wheel gets used to a fighter, not to another', used.join() === 'true,true,false,true', used.join());
  await B.evaluate(() => { window.__game.player.gore.wounds = 2; window.use(2); }); check('and a turn of it closes a wound', await B.evaluate(() => window.__game.player.gore.wounds === 1));
  await pick(B, 'conman'); await ready(1.5); await B.evaluate(() => { window.__game.player.gore && (window.__game.player.gore.wounds = 0); window.use(2); }); const back = await hurt();
  check('the counter turns an attack back', !back && await until(A, () => window.__game.player.gore.wounds === 2));
  // A blade that cuts attacks away
  await pick(B, 'nullblade'); await pick(A, 'frost'); await ready(9);
  await A.evaluate(() => { window.__game.desktop.yaw = Math.PI; }); await A.waitForTimeout(200); await B.evaluate(() => { const a = window.__game.arsenal; window.cut = 0; const f = a.update.bind(a); a.update = (...x) => { f(...x); if (a.bolts.some((b) => b.at.distanceTo(window.__game.player.headPos) < 3)) { const n = a.bolts.length; window.use(0); if (a.bolts.length < n) window.cut++; } }; });
  await A.evaluate(() => { const m = window.R.ROSTER.find((f) => f.id === 'frost').shot; m.speed = 8; }); await B.evaluate(() => { window.R.ROSTER.find((f) => f.id === 'frost').shot.speed = 8; }); await A.evaluate(() => window.use(1));
  check('Null Blade cuts a shot out of the air', await until(B, () => window.cut > 0)); await B.evaluate(() => { delete window.__game.arsenal.update; });
  // Overdrive is paid for
  await pick(B, 'runner'); await ready(4); await B.evaluate(() => { window.stand(16, 14); window.use(2); }); check('Overdrive makes you faster', await until(B, () => window.__game.player.boost > 2));
  await B.evaluate(() => { window.__game.arsenal.mode = 0.05; }); check('and costs a wound', await until(B, () => window.__game.player.gore?.wounds === 1 && window.__game.player.boost < 1.2));
  // Freezing
  await A.evaluate(() => window.__game.computer.api.setFighter('strongest')); await pick(B, 'frost'); await ready(2.5); await B.evaluate(() => window.use(2)); check('Deep Freeze freezes', await until(A, () => window.__game.player.frozen)); check('and lets go', await until(A, () => !window.__game.player.frozen));
  // Someone else's fighter leaves nothing behind
  await B.evaluate(() => window.__game.computer.api.setFighter('jest')); check('changing takes the gear off', await until(A, () => window.__game.arsenal.looks.get(window.other())?.gear?.id === 'jest') && await until(B, () => window.__game.player.boost === 1 && window.__game.player.size === 1));
  await B.close(); check('leaving is fine', await until(A, () => window.__game.arsenal.looks.size <= 1 && window.__game.remotes.count === 0));
  check('no page or shader errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
