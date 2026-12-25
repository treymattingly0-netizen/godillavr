const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&maxplayers=3';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, room) => {
    const ctx = await b.newContext({ viewport: { width: 240, height: 150 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto(BASE + '&room=' + room);
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const sees = (p) => p.evaluate(() => [...window.__game.remotes.players.values()].map((r) => r.avatar._name).sort());
  const status = (p) => p.evaluate(() => document.getElementById('netstatus').textContent);
  const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
  const A = await open('Ann', 'cap'); await A.waitForTimeout(1500);
  const B = await open('Ben', 'cap'); const C = await open('Cal', 'cap');
  check('3 of 3 fill the room', await waitFor(async () => (await sees(A)).length === 2 && (await sees(C)).length === 2));
  const D = await open('Dee', 'cap');
  check('4th is told room is full', await waitFor(async () => /full/.test(await status(D))), await status(D));
  await D.waitForTimeout(6000);
  check('4th stays out (no retry loop)', /full/.test(await status(D)) && (await sees(D)).length === 0, await status(D));
  check('others still see only 2', (await sees(A)).length === 2 && (await sees(B)).length === 2, JSON.stringify([await sees(A), await sees(B)]));
  check('status shows 3/3', /3\/3 players/.test(await status(A)), await status(A));
  await C.context().close();
  // (until the host has let go of them: it waits 6 seconds, longer than they stay visible)
  await waitFor(() => A.evaluate(() => window.__game.net.clients.size === 1), 30000);
  await D.evaluate(() => window.__game.net.join('cap'));
  check('4th gets in after someone leaves', await waitFor(async () => (await sees(D)).length === 2, 45000), JSON.stringify(await sees(D)));
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(`${pass}/${pass + fail} passed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
