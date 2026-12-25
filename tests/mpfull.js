const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  — ' + detail : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, room, color = '#3b2f2a') => {
    const ctx = await b.newContext({ viewport: { width: 320, height: 200 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000); // (GitHub's computers can be very slow to open a page)
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto(BASE + '&room=' + room);
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    await p.evaluate((c) => { const i = document.getElementById('color'); i.value = c; i.dispatchEvent(new Event('input')); }, color);
    p._name = name;
    return p;
  };
  const sees = (p) => p.evaluate(() => [...window.__game.remotes.players.values()].map((r) => r.avatar._name).sort());
  const isHost = (p) => p.evaluate(() => window.__game.net.isHost);
  const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
  const sameSet = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort());

  // 1. Three players join one room
  const A = await open('Ann', 'alpha'); await A.waitForTimeout(1500);
  const B = await open('Ben', 'alpha');
  const C = await open('Cal', 'alpha');
  const all3 = await waitFor(async () => sameSet(await sees(A), ['Ben', 'Cal']) && sameSet(await sees(B), ['Ann', 'Cal']) && sameSet(await sees(C), ['Ann', 'Ben']));
  check('3 players in a room all see each other', all3, JSON.stringify([await sees(A), await sees(B), await sees(C)]));
  check('exactly one host', [await isHost(A), await isHost(B), await isHost(C)].filter(Boolean).length === 1);

  // 2. Room isolation
  const D = await open('Dee', 'beta');
  await D.waitForTimeout(3000);
  check('player in another room sees nobody', (await sees(D)).length === 0, JSON.stringify(await sees(D)));
  check('room alpha does not see beta player', !(await sees(A)).includes('Dee'));

  // 3. Movement sync + latency
  const posOf = (p, who) => p.evaluate((w) => { const r = [...window.__game.remotes.players.values()].find((x) => x.avatar._name === w); return r ? r.state.headPos.toArray() : null; }, who);
  await B.evaluate(() => { window.__game.rig.position.x += 5; });
  const t0 = Date.now();
  const moved = await waitFor(async () => { const pp = await posOf(A, 'Ben'); return pp && pp[0] > 3; }, 5000);
  check('movement reaches other players', moved, `~${Date.now() - t0} ms incl. polling`);
  const relayed = await waitFor(async () => { const pp = await posOf(C, 'Ben'); return pp && pp[0] > 3; }, 5000);
  check('client-to-client movement relayed through host', relayed);
  const handSync = await (async () => {
    await B.evaluate(() => { window.__game.desktop.keys.add('KeyE'); });
    const ok = await waitFor(() => A.evaluate(() => { const r = [...window.__game.remotes.players.values()].find((x) => x.avatar._name === 'Ben'); return r && r.state.hands[1].touching; }), 5000);
    await B.evaluate(() => { window.__game.desktop.keys.delete('KeyE'); });
    return ok;
  })();
  check('hand touching state syncs', handSync);

  // 4. Rename + recolor
  await C.fill('#name', 'Cal2', { timeout: 90000 }); await C.press('#name', 'Enter');
  await C.evaluate(() => { const i = document.getElementById('color'); i.value = '#ff0000'; i.dispatchEvent(new Event('input')); });
  const renamed = await waitFor(async () => (await sees(A)).includes('Cal2'));
  const colorOf = () => A.evaluate(() => { const r = [...window.__game.remotes.players.values()].find((x) => x.avatar._name === 'Cal2'); return r && r.avatar.fur.color.getHexString(); });
  await waitFor(async () => (await colorOf()) === 'ff0000', 3000);
  const recolor = await colorOf();
  check('name change propagates', renamed);
  check('color change propagates', recolor === 'ff0000', recolor);

  // 5. Client leaves cleanly
  const hostIs = async () => { for (const p of [A, B, C]) if (await isHost(p)) return p; };
  const host = await hostIs();
  const clients = [A, B, C].filter((p) => p !== host);
  const leaver = clients[0], stayer = clients[1];
  const leaverName = leaver === C ? 'Cal2' : leaver._name;
  await leaver.close({ runBeforeUnload: true });
  const t1 = Date.now();
  const gone = await waitFor(async () => !(await sees(host)).includes(leaverName) && !(await sees(stayer)).includes(leaverName), 10000);
  check('leaving player disappears for everyone', gone, `${Date.now() - t1} ms`);

  // 6. Late joiner + host leaves -> migration, no duplicates
  const E = await open('Eve', 'alpha');
  const hostName = host === C ? 'Cal2' : host._name;
  const stayerName = stayer === C ? 'Cal2' : stayer._name;
  check('late joiner sees existing players', await waitFor(async () => sameSet(await sees(E), [hostName, stayerName])), JSON.stringify(await sees(E)));
  await host.close({ runBeforeUnload: true });
  const t2 = Date.now();
  const migrated = await waitFor(async () => sameSet(await sees(stayer), ['Eve']) && sameSet(await sees(E), [stayerName]) && ((await isHost(stayer)) !== (await isHost(E))), 20000);
  check('host leaves: remaining players reconnect, one new host, no duplicates', migrated, `${Date.now() - t2} ms; ${JSON.stringify([await sees(stayer), await sees(E)])}`);
  await stayer.waitForTimeout(6000);
  check('still no duplicates/ghosts after timeouts', sameSet(await sees(stayer), ['Eve']) && sameSet(await sees(E), [stayerName]));

  // 7. Switching rooms with the Join button
  await D.fill('#room', 'alpha'); await D.click('#join');
  check('switching rooms with Join', await waitFor(async () => sameSet(await sees(D), ['Eve', stayerName])), JSON.stringify(await sees(D)));

  // 8. Two players opening a new room at the same moment
  const [F, G] = await Promise.all([open('Fay', 'gamma'), open('Gus', 'gamma')]);
  check('simultaneous joiners find each other', await waitFor(async () => sameSet(await sees(F), ['Gus']) && sameSet(await sees(G), ['Fay'])), JSON.stringify([await sees(F), await sees(G)]));

  // 9. Six players in one room
  const more = [];
  for (const p of [A, B, C, D, E].filter(x => !x.isClosed())) await p.close().catch(()=>{});
  for (const n of ['H1', 'H2', 'H3', 'H4']) more.push(await open(n, 'gamma'));
  const six = await waitFor(async () => { for (const p of [F, G, ...more]) if ((await sees(p)).length !== 5) return false; return true; }, 20000);
  check('6 players in one room all see each other', six, JSON.stringify(await Promise.all([F, G, ...more].map(sees))));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
