// The extra trick every fighter has (see "Tricks" in HANDOVER.md). One player, with NPC gorillas to hit.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [], p = await (await b.newContext({ viewport: { width: 220, height: 140 } })).newPage();
  p.on('pageerror', (e) => errs.push(e.message + e.stack.split('\n')[1]));
  await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=twist');
  await p.fill('#name', 'Ann'); await p.press('#name', 'Enter');
  const until = (f, arg = null, ms = 25000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  await until(() => window.__game?.net.isHost && window.__game.gore.warm === 0);
  await p.evaluate(async () => {
    const g = window.__game, v = document.querySelector('script[type=module]').src.split('?')[1];
    window.R = await import('/js/roster.js?' + v); g.gore.luck = 0; g.herd.chance = 0; g.computer.api.setPowers(true);
    // Me here, whole and rested, and one gorilla that stands still `gap` metres ahead (-z)
    window.stand = async (id, gap = 1.3, x = 18, z = 14) => {
      const q = g.player; g.computer.api.setFighter(id); if (q.torn) q.mend(); g.gore.clean(q); q.iced = q.slowT = 0; g.arsenal._drag = null; g.desktop.keys.clear();
      g.rig.position.set(x, 0, z); g.rig.updateMatrixWorld(); g.desktop.yaw = g.desktop.pitch = 0; q.velocity.set(0, 0, 0); q.lastRigPos.copy(g.rig.position); q.resetHands();
      // The gorilla: a statue that only remembers what hits it
      if (window.npc && !g.herd.list.includes(window.npc)) window.npc = null;
      if (!window.npc) { g.herd.add(); const n = window.npc = g.herd.list[0]; for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); n.state.update = () => {}; n.state.knock = (w) => { window.thrown.push(+w.length().toFixed(1)); window.way = w.clone(); }; n.state.drag = () => {}; }
      window.thrown = []; window.npc.state.gore && g.gore.clean(window.npc.state); window.npc.state.iced = window.npc.state.slowT = 0; window.put(x, z - gap);
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    };
    window.put = (x, z, who = window.npc) => { const s = who.state, d = s.torsoPos.clone().set(x - s.torsoPos.x, 0, z - s.torsoPos.z); for (const q of [s.torsoPos, s.headPos, ...s.hands.flatMap((h) => [h.pos, h.view])]) q?.add(d); };
    window.wounds = () => window.npc.state.gore?.wounds ?? 0;
    window.game = async (ms) => { const { clock } = await import('/js/clock.js?' + v), t = clock(); while (clock() - t < ms) await new Promise(requestAnimationFrame); };
  });
  const run = (f, arg) => p.evaluate(f, arg);

  // Super Saiyan Gorilla: arriving next to someone throws them back, but not all the time
  const day = await run(async () => {
    const g = window.__game; await window.stand('saiyan', 1.5); const at = window.npc.state.torsoPos.clone(), from = at.clone(); from.z += 9; from.x += 1.4;
    const d = at.clone().sub(from); d.x = 0; const l = d.length(); d.divideScalar(l); g.saiyan.dawns.clear();
    g.saiyan._flash(from, d, l, 'me'); const one = window.thrown.length, w = window.wounds(); g.saiyan._flash(from, d, l, 'me'); return [one, w, window.thrown.length, window.way.x < 0];
  });
  check('Daybreak: a teleport throws back who is near, without a wound, once in three seconds', day.join() === '1,0,1,true', day.join());

  // Slingshot Simian: off the ground, and at the one who's standing there
  const bounce = await run(async () => {
    const g = window.__game, k = g.simian; await window.stand('simian', 5); const V = g.player.headPos.constructor, o = g.player.headPos.clone(), way = new V(o.x + 0.8, 0, o.z - 2.6).sub(o).normalize();
    k._stretch(13, 'me', 1, o, way); await window.game(900); const near = [window.wounds(), window.thrown.length];
    await window.stand('simian', 11); k._stretch(13, 'me', 1, o, way); await window.game(900); return [...near, window.wounds()];
  });
  check('Ricochet: a Snap Punch bounces off a wall at whoever is close to there', bounce.join() === '1,1,0', bounce.join());

  // Shadow Ninja Gorilla: the orb fills faster while nobody sees you
  const fill = await run(async () => {
    const g = window.__game, k = g.ninja; await window.stand('ninja', 9); const V = g.player.headPos.constructor, was = g.player.hands, out = [];
    for (const left of [0, 3]) {
      g.player.hands = [0, 1].map(() => ({ tracked: true, curl: [0, 1, 0], pos: new V(0, 1, 0), view: new V(0, 1, 0), quat: null }));
      k.left = left; k.orb = { i: 1, age: 0, power: 0, last: null, v: new V(), spin: new V(), from: null, turned: 0 };
      for (let i = 0; i < 60; i++) { const a = i / 72 * 12; g.player.hands[0].view.set(Math.cos(a) * 0.25, 1 + Math.sin(a) * 0.25, 0); k._feed(1 / 72); }
      out.push(k.orb.power); k.orb = null; k.left = 0;
    }
    g.player.hands = was; return out;
  });
  check('Ambush: the orb fills twice as fast while unseen', fill[0] > 0.05 && Math.abs(fill[1] / fill[0] - 2) < 0.1, fill.map((x) => x.toFixed(2)).join());

  // Midnight Toll: the last punch of a rush comes back once
  const late = await run(async () => {
    const g = window.__game, k = g.stands; await window.stand('toll', 1.5); const V = g.player.headPos.constructor;
    k._blow(window.npc, { owner: 'me', t: 1, wounds: 0, dir: new V(0, 0, -1) }, 0); const one = [window.thrown.length, window.wounds()]; await window.game(700); one.push(window.thrown.length); for (let n = 0; n < 900 && g.stands.echoes.length; n++) await new Promise(requestAnimationFrame); return [...one, window.thrown.length, window.wounds(), k.echoes.length, one[1] === window.wounds()];
  });
  check('Late Bell: the last punch lands again a moment later, without a wound', late[0] === 1 && late[2] === 1 && late[3] === 2 && late[5] === 0 && late[6], late.join());

  // Four of a Kind: from far away a card cuts deeper
  const high = await run(async () => {
    const g = window.__game, k = g.stands, V = g.player.headPos.constructor, out = [];
    for (const gap of [4, 11]) { await window.stand('jest', gap); const o = window.npc.state.torsoPos.clone(); o.z += gap; k._card('me', o, new V(0, 0, -1), 3); await window.game(700); out.push(window.wounds()); }
    return out;
  });
  check('High Card: a card that comes from far away cuts deeper', high.join() === '1,2', high.join());

  // ---------- The twenty from js/roster.js ----------
  await run(() => {
    const g = window.__game, a = g.arsenal, send = a.api.send; window.sent = [];
    a.api.send = (...x) => { window.sent.push(x[3]); return send?.(...x); };
    window.frames = async (n) => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); };
    window.hurtMe = (w) => { const q = g.player; if (!q.gore) g.arsenal.api.hurt(g.remotes.locals[0], { wounds: 1, limb: 0, dir: q.headPos.clone().set(0, 0, 1), by: {} }); q.gore.wounds = w; q.gore.healT = 99; };
    // Use a move: did it have its trick, how often did it wound, how was it thrown (+ is away from me)
    window.use = async (slot, ms = 500) => {
      a.cool[a.i].fill(0); a.tired = 0; window.thrown.length = 0; const s = window.npc.state; if (s.gore) g.gore.clean(s); window.way = null; const bolts = a.bolts.length;
      window.put(window.spot[0], window.spot[1]); a._fire(a.i, slot, 1, 0.1); const more = a.bolts.length - bolts; await window.game(ms);
      return { trick: !!(window.sent.at(-1) & window.R.TRICK), wounds: window.wounds(), way: window.way ? +(-window.way.z).toFixed(1) : 0, bolts: more };
    };
    window.go = async (id, gap, x = 18, z = 14) => { await window.stand(id, gap, x, z); window.spot = [x, z - gap]; a.counts.fill(0); a.since.fill(99); a.stored = a.still = 0; a.felt.clear(); a.mode = a.armorT = 0; a.bolts.forEach((b) => b.view.dispose()); a.bolts = []; await window.frames(3); };
  });
  const both = async (name, fn, want) => { const [no, yes] = await run(fn); check(name, !no.trick && yes.trick && want(no, yes), JSON.stringify([no, yes])); };
  check('every trick has a name, a move and something it changes', await run(() => window.R.ROSTER.filter((f) => f.trick).every((f) => f.trick.name && window.R.SLOTS[f.trick.slot] && Object.keys(f.trick.add).length)));
  await both('Drop Cut: twice as deep at full speed', async () => { await window.go('scout', 1.2); const no = await window.use(0), q = window.__game.player, l = q.velocity.length; q.velocity.length = () => 8; const yes = await window.use(0); q.velocity.length = l; return [no, yes]; }, (a, b) => a.wounds === 1 && b.wounds === 2);
  await both('Swallowed Spell: three waves after eating an attack', async () => {
    await window.go('nullblade', 5); const a = window.__game.arsenal, no = await window.use(1), V = window.__game.player.headPos.constructor, o = window.__game.player.headPos.clone(); o.z -= 1;
    a._do(window.npc, 1 | window.R.indexOf('crimson') << 1, 1, o, new V(1, 0, 0)); a._cancel('me', o, 2.5); return [no, await window.use(1)]; }, (a, b) => a.bolts === 1 && b.bolts === 3);
  await both('Tailwind: five winds from the air', async () => { await window.go('gale', 5); const no = await window.use(1), w = window.__game.arsenal.world, d = w.signedDistance; w.signedDistance = function (p, ...x) { return p === window.__game.player.torsoPos ? 3 : d.call(this, p, ...x); }; const yes = await window.use(1, 60); w.signedDistance = d; return [no, yes]; }, (a, b) => a.bolts === 3 && b.bolts === 5);
  await both('Lesson Learned: the punch after dying hurts and throws', async () => { await window.go('retry', 1.1); const no = await window.use(0), g = window.__game; g.arsenal.stored = 0; const at = g.rig.position.clone(); g.arsenal.api.hurt(g.remotes.locals[0], { wounds: 3, torn: true, limb: 0, dir: at.clone().set(0, 0, 1), by: {} }); for (let k = 0; k < 600 && (k < 5 || g.player.torn); k++) await window.frames(1); g.rig.position.copy(at); g.rig.updateMatrixWorld(); g.player.velocity.set(0, 0, 0); g.player.lastRigPos.copy(at); g.player.resetHands(); await window.frames(3); return [no, await window.use(0)]; }, (a, b) => a.wounds === 0 && b.wounds === 1 && b.way > a.way + 5);
  await both('Kindled Blade: twice as deep after an Ember Step', async () => { await window.go('ember', 1.2); const no = await window.use(0); window.__game.arsenal.since[1] = 0.5; return [no, await window.use(0)]; }, (a, b) => a.wounds === 1 && b.wounds === 2);

  check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
