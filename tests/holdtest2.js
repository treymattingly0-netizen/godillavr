// Picking up all kinds of things (js/hold.js), and slapping someone with them. See also holdtest.js.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, x, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.stack.slice(0, 300)));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=hold2');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    await p.addStyleTag({ content: '#panel,#vr{display:none}' });
    await p.evaluate((x) => {
      const g = window.__game, up = g.desktop.update.bind(g.desktop);
      g.rig.position.set(x, 0, 20); g.player.lastRigPos?.copy(g.rig.position); g.player.resetHands();
      // Hands anywhere (world), and grips and triggers by hand: H[i] = { at, grip, trigger } or null
      window.H = [null, null];
      g.desktop.update = (dt) => { const r = up(dt); H.forEach((h, i) => { if (!h) return; r.hands[i].set(h.at[0] - g.rig.position.x, h.at[1] - g.rig.position.y, h.at[2] - g.rig.position.z); r.handCurls[i][1] = h.grip || 0; r.handCurls[i][0] = h.trigger || 0; }); return r; };
      window.my = (i) => g.hold.held.get(g.remotes.locals[0])?.[i]?.thing ?? null;
      window.their = (i) => { for (const [who, two] of g.hold.held) if (!who.me) return two[i]?.thing ?? null; return null; };
      window.V = (x, y, z) => g.player.headPos.clone().set(x, y, z);
      window.frames = (n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); });
    }, x);
    return p;
  };
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 20, 400, 260);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 21.2, 240, 150);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);

  // Other things
  const things = await A.evaluate(async () => {
    const g = __game, out = {}, spot = V(g.rig.position.x + 0.25, 1, g.rig.position.z - 0.4);
    await frames(4); g.gore.torn.clear();
    for (const k of g.gore.kinds) for (const o of k.lumps) o.alive = false;
    const make = { rock: () => g.hero.ruin.rock(spot, V(0, 3, 0), 0.25), log: () => g.ninja._smoke(spot, false), meat: () => g.gore.oneLump(1, spot, g.avatar.fur.color), bone: () => g.gore.oneLump(7, spot, g.avatar.fur.color), heart: () => g.gore.torn.single('heart', g.avatar, spot), head: () => g.gore.torn.single('head', g.avatar, spot) };
    for (const [name, f] of Object.entries(make)) {
      H[1] = { at: spot.toArray(), grip: 0 }; await new Promise((r) => setTimeout(r, 250));
      f(); await frames(1); H[1].grip = 1; await frames(4);
      const kind = my(1)?.kind ?? null; H[1].at[1] += 0.2; await new Promise((r) => setTimeout(r, 350));
      const t = my(1), up = t && t.at.y > spot.y; H[1].grip = 0; await frames(3);
      const y = t?.at.y, by = performance.now() + 7000; while (t && t.at.y > y - 0.3 && performance.now() < by) await frames(1); out[name] = [kind, up, !my(1) && t?.at.y < y - 0.3];
      g.gore.torn.clear(); for (const k of g.gore.kinds) for (const o of k.lumps) o.alive = false; g.ninja.logs.forEach((l) => { l.t = 9; }); g.hero.ruin.rocks.fill(null);
    }
    return out;
  });
  check('rocks, the log, meat, bones, hearts and heads can be held and dropped', Object.values(things).every((t) => t[0] && t[1] && t[2]), JSON.stringify(things));
  const block = await A.evaluate(async () => {
    const g = __game, box = g.world.boxes[1]; // the low step
    g.hero.ruin.carver.slice(box, V(1.2, 0.25, -6.8), V(1, 0, 1).normalize(), V(0, 0, 1)); await frames(3);
    const c = g.hero.ruin.carver.pieces.at(-1); if (!c) return 'no piece';
    g.rig.position.set(c.pos.x, 0, c.pos.z + 0.7); g.player.resetHands(); c.vel.set(0, 0, 0);
    H[1] = { at: [c.pos.x, c.pos.y + 0.2, c.pos.z], grip: 0 }; await frames(3); H[1].at = c.pos.toArray(); await frames(2); H[1].grip = 1; await frames(4);
    const r = [c.size.toFixed(2), my(1)?.kind]; H[1].grip = 0; await frames(3); return [...r, !my(1)];
  });
  check('so can a small piece cut off a block', block[1] === 'block' && block[2] === true, JSON.stringify(block));

  // Slapping someone with an arm: a mess, but no wound
  await B.evaluate(() => { H[0] = H[1] = null; __game.rig.position.set(30, 0, 30); __game.player.resetHands(); });
  await A.evaluate(() => { const g = __game; H[0] = H[1] = null; g.rig.position.set(30, 0, 31); g.player.resetHands(); });
  await A.waitForTimeout(900);
  const slap = await A.evaluate(async () => {
    const g = __game, foe = () => [...g.remotes.players.values()][0].state.headPos, spot = foe().clone().add(V(0.6, 0.1, 0.3)); H[1] = { at: spot.toArray(), grip: 0 }; await new Promise((r) => setTimeout(r, 300));
    g.gore.torn.single('foreWhole', g.avatar, spot); await frames(1); H[1].grip = 1; await new Promise((r) => setTimeout(r, 600));
    const off = my(1).tip.clone().sub(V(...H[1].at)); // from the hand to the far end
    let n = 0; const s = g.hold._slap.bind(g.hold); g.hold._slap = (...a) => { n++; s(...a); };
    for (let k = 0; k < 6 && !n; k++) {
      const at = foe().clone().sub(off); H[1].at = [at.x + 0.5, at.y, at.z]; await frames(4);
      for (let i = 0; i < 8 && !n; i++) { H[1].at[0] -= 0.13; await frames(1); }
    }
    return n;
  });
  check('you can slap someone with it, which does not wound', slap > 0 && await B.evaluate(() => !__game.player.gore?.wounds), slap + ' slaps');

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
