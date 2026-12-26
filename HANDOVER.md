# Godilla VR: handover

This file is for the next AI chat that picks up the project. Read it fully before changing anything.

## Working on this project

1. Get set up and run the tests (see "How to test"). They should all pass before you change anything.
2. After each change, run `tools/stamp.py` and the tests, then commit and push. The live site updates from `main` within about a minute.
3. Keep these working: the movement, the in-world computer, voice chat, and multiplayer.
4. Don't redesign the gorilla look or the movement feel unless you're asked. The owner signed off on both (see "Decisions").

## Where everything is

| What | Where |
|---|---|
| GitHub repository (source of truth) | `treymattingly0-netizen/godillavr`, branch `main` |
| Live game (GitHub Pages, deploys from `main` root) | https://treymattingly0-netizen.github.io/godillavr/ |
| Project folder in the old cloud session | `/home/user/gorilla-vr`. A new session clones the repo fresh, usually into `/home/user/godillavr`. |
| Game code | `js/` |
| Libraries (vendored, no build step) | `lib/three.module.js` (three.js r170), `lib/peerjs.min.js` (PeerJS 1.5.4) |
| Tests | `tests/` (run `bash tests/run-all.sh`) |
| Version stamping script | `tools/stamp.py` |

There's no build step and no bundler. `index.html` loads `js/main.js` as an ES module through an importmap.

## What the game is

- It's a WebXR VR game for the **Meta Quest Browser** with Gorilla Tag-style arm locomotion. You have no legs and move by pushing the ground and walls with your hands. A round torso is the part that rests on the ground.
- The game also runs in a desktop browser for testing. `js/desktop.js` provides mouse and keyboard controls for the hands.
- **The world:** a green grid baseplate with grippy brown blocks and slippery grey "ice" blocks. Only the grey surfaces are slippery.
- **The avatar:** the owner's blocky low-poly gorilla model with fur, face and belly textures. It has a skinned hand per side, each with three jointed fingers (index, middle, thumb; index and middle are exactly the same size, 3 mm apart, the owner's wish), and two-bone IK arms with elbows.
- **Finger controls:**
  - Index follows the trigger.
  - Middle follows the grip.
  - Fingers light up in the color of the surface they touch, and each surface has its own sound (`SURFACES` in `world.js`, `TOUCH` in `sfx.js`; pass `surface` to `addBox`).
  - The thumb swings in against the index finger. It follows touching the A, B, X or Y buttons or the thumbstick.
- **Multiplayer:** rooms by code, joined with `?room=` links or the in-world computer. Up to **10 players per room**. Name tags, color, and voice chat.
- **The in-world computer:** a big screen with a keyboard you press with your hands. It has these pages:
  - Room: type a code and press Enter.
  - Color: OPT 1, 2 and 3 pick the R, G or B channel.
  - Name.
  - Settings: OPT 1 voice on/off, OPT 2 turn mode (snap, smooth or off), OPT 3 mic on/mute, OPT 4 powers on/off.
  - Fighter: OPT 1 Strongest Gorilla of Today, OPT 2 King of Capuchins, OPT 3 One Hit Kill, OPT 4 Super Saiyan Gorilla, 5 Slingshot Simian (the number keys 1-5 all work here; there are only four OPT keys), with how to use each.
  - It's the only menu (the owner's wish). A black-screen menu on the three-lines button and Y was built and removed again: don't bring it back.
  - The status bar shows the room, connection status, players (n/10) and the build version.
- **Controller buttons** (handled in `js/xrinput.js`):
  - Thumbstick turns, following the chosen turn mode.
  - Button 3 (thumbstick click), left hand: heals while it's held in (`js/regrow.js`). Clicking a stick doesn't mute any more (the owner's wish); OPT 3 on the computer does.
  - A twice (button 4, right hand): Super Saiyan Gorilla flies. A and X are also part of the domains. (The button that showed the hitboxes was removed at the owner's request.)
  - Button 5 (B / Y) does nothing. Holding it used to respawn; the owner had that removed, with R on a computer. You only come back by dying or falling off the world.

## Files

| File | Role |
|---|---|
| `js/config.js` | All movement and body tuning constants. `version` is written by `stamp.py`. |
| `js/player.js` | Port of the open-source GorillaLocomotion (hand collision, sticking, launch velocity, torso ground contact, ice). The owner called this movement "perfect", so be careful with it. |
| `js/world.js` | Baseplate and blocks, plus the collision geometry. |
| `js/avatar.js` | The gorilla body, the skinned hands with finger bones, and the IK arms. Meshes are merged per material to keep draw calls low, and all avatars share one set of geometry (`prefab`). |
| `js/remote.js` | `packPlayer()` packs your pose into a 31-number array. `RemotePlayer` and `RemotePlayers` interpolate the other players, keyed by a stable uid, and time out after 5s. |
| `js/net.js` | PeerJS networking, including the host, host migration, heartbeats and the room cap. See below. |
| `js/voice.js` | Voice chat: a full mesh of PeerJS media calls with positional audio. |
| `js/computer.js` | The in-world computer: a canvas texture screen and a physical keyboard. The keyboard is one mesh with one label texture (`KeyboardMesh`); separate keys cost 500+ draw calls. |
| `js/xrinput.js` | Headset and controllers: poses, finger curls, turning, buttons, haptics. |
| `js/purple.js` | Blue, Red and Hollow Purple: charging, merging, firing and what they do. Settings are in `CONFIG.purple`. Every player simulates the same flight and applies only its effect on themselves; the host checks shots and limits their rate. |
| `js/king.js` | The second fighter, King of Capuchins: recognising a swing, the slash (shot kind 4) and the barrage (kind 5). Settings in `CONFIG.king`. |
| `js/slashfx.js` | How cuts look: the flying slash, the storm of slashes (one draw call), marks in the ground and walls. |
| `js/shrine.js` | How Malevolent Shrine looks: the giant toothed head, bones, blood lake and red sky. |
| `js/atoms.js` | Someone cut to atoms: their body as thousands of drifting grains. |
| `js/hero.js` | The third fighter, One Hit Kill: charging fists, recognising a punch, what each stage does (shot kind 7, `r` = stage). Settings in `CONFIG.hero`. |
| `js/saiyan.js` | The fourth fighter, Super Saiyan Gorilla: Kamehameha, teleport, flight (shot kinds 8, 9, 11; kind 10 is unused). Settings in `CONFIG.saiyan`. |
| `js/simian.js` | The fifth fighter, Slingshot Simian: Snap Punch, Slingshot, Wrecking Fist (shot kinds 13, 14, 15, `r` = hand; pose flag bits 28-30). Sets `avatar.stretch`, where a stretched arm is drawn to. Settings in `CONFIG.simian`. |
| `js/ninja.js` | The sixth fighter, Shadow Ninja Gorilla: Spiral Orb (shot kind 16, `r` = strength 0-100), Smoke Bomb, Wall Cling. His ball and smoke travel in one extra number at the end of the pose (`packNinja`). `avatar.hidden` makes a gorilla vanish. Settings in `CONFIG.ninja`. |
| `js/log.js` | The log a vanishing ninja leaves behind. |
| `js/rewind.js` | Midnight Toll's Rewind: writes down the last 5 seconds of the gorillas this device moves, and plays them backwards. |
| `js/stands.js` | The seventh and eighth fighters, Midnight Toll and Four of a Kind: Stand Rush (both), Rewind (shot kind 17), cards (18, `r` = suit 0-3), 52 Pickup (19). Which stand, if it's rushing and how many cards are left travel in the extra number at the end of the pose, from 512 up (`packStand`). Settings in `CONFIG.stand`. |
| `js/roster.js` | Fighters nine to twenty-eight, all as data: name, colour, three moves (`swing`, `shot`, `special`), speed, size, armor and so on. **To change the balance, or add a fighter, edit this** (and add its outfit to `js/wardrobe.js`). |
| `js/arsenal.js` | Does what the roster says: gestures, cuts, bolts, beams, dashes, spikes, whirlwinds, changing form, armor, adapting. Shot kinds 20-22 (`r`: hand, fighter, changed form, tilt). What someone is doing travels in the extra number at the end of the pose, from 1024 up (`packKit`). The host checks how often with `gapOf`. |
| `js/kitfx.js`, `js/gear.js` | How those moves look (one shader), and what puts the outfits on the gorillas. |
| `js/outfits.js` | The detailed outfits and weapons, one function per fighter, for the first eight fighters. `gear.js` puts them on. Others see it through the extra number at the end of the pose (`packWear`, `readWear` in `roster.js`). |
| `js/wardrobe.js` | The same for the twenty fighters in `roster.js`. |
| `js/tailor.js` | What the outfits are sewn with: cloth that fits the body, straps, plates, scales, sleeves, gloves, blades. How a part is described is explained at the top. |
| `js/mirror.js` | The mirror, to the right of the gorilla machine: draws the scene again from behind the glass. Only when someone is within 5.5 m and looks at it; both eyes get a new picture every frame, made before the frame begins (`draw`), of just what fits in the glass, with fewer dots when frames come late. |
| `js/standmodel.js` | How the stands look: geometry in code, one skinned mesh and one picture each (`kit`), a simpler version for far away, the see-through ghost for their owner, all cards, after-image fists. |
| `js/timestop.js` | How time running backwards looks: the bubble, the dusk, the clock on the ground. |
| `js/clock.js` | `clock()`: the time attacks and effects go by. It stands still while time is stopped. New attacks must use it instead of `performance.now()`, and the `flow` instead of `dt` in `main.js`. |
| `js/bite.js` | Round holes and arm cuts anywhere: what a shot touches (`touched`), the hole along its flight (`holeAt`), the shaders that leave out the fur, the flesh wall that lines a hole, and packing it all for others (`packBody`). |
| `js/regrow.js` | Regrow, the healing every fighter has: energy, glow, steam. Arms growing back are timed in `gore.js` and drawn in `avatar.js` (`_regrow`). Flag bit 31. Settings in `CONFIG.regrow`. |
| `js/clash.js` | Two domains fighting: the border, the sign, how hard you shake. Settings in `CONFIG.clash`. |
| `js/swing.js` | Notices a punch (used by both fighters who punch). |
| `js/fistfx.js` | How it looks: fire, dust, sparks and wind (one draw call), the wind around a fist, shock waves. |
| `js/carve.js` | Cutting blocks: slicing off the smaller piece (which tumbles down), Purple's tunnels, and growing back. Shapes are cut on the graphics chip, and `World.distanceTo` matches them. |
| `js/ruin.js` | Destruction: real holes in the ground (`world.pits`), shattering blocks, flying rocks, slabs, and everything growing back. |
| `js/domain.js` | Both domains: the hold, who is frozen (Infinite Void, shot kind 3) or cut (Malevolent Shrine, kind 6), and the sky inside the void. |
| `js/gore.js` | Decides what to show when Red or Purple hits a gorilla (you, others, NPCs). Hits, wounds and "torn apart" travel in pose flag bits 8-13. `CONFIG.gore.on = false` removes it all (Purple then throws people instead). |
| `js/flesh.js` | What's inside a gorilla, all built in code: bones, skull, ribs, organs, muscle, torn edges, loose chunks, and the shared wet material. |
| `js/wounds.js` | Hurt but alive: blood on the fur, then gashes, then a real hole in the chest and head with ribs, skull and a beating heart behind it. |
| `js/hold.js` | Picking things up: parts of bodies, meat, bones, rocks, small cut-off pieces of blocks, the ninja's log. Close a grip next to one. Finds what's near, puts it in the hand, throws it, wrings it out, slaps people with it. Sent as one number per hand at the end of the pose (`packPlayer`). `CONFIG.hold`. |
| `js/ragdoll.js` | Torn apart: eight pieces that tumble, and the gut and sinew that stretch and snap between them. At most two bodies at once. |
| `js/blood.js` | Drops, threads, mist, splats, runs and pools. Two draw calls; the graphics chip works out the flights. |
| `js/npc.js` | NPC gorillas and the machine that spawns them. Each NPC is a real `Player` whose brain only swings its hands. The host runs them and sends them out (`t:'g'`); the next host takes them over. |
| `js/orbfx.js` | How the orbs, trails and explosions look (shaders). |
| `js/sfx.js` | The shared AudioContext and the game sounds. |
| `js/desktop.js` | Desktop (non-VR) controls. |
| `js/main.js` | Wires everything together: renderer, XR session, UI panel and the game loop. Exposes `window.__game` for tests and debugging. |
| `index.html` | Page, instructions panel, importmap. |

### How networking works (`js/net.js`)

- There's no game server. The free public PeerJS cloud (`0.peerjs.com`) is used only so players can find each other. Gameplay data flows over WebRTC.
- The room's peer id is `godillavr-v1-<room>`. The first player to claim it becomes the **host**. Everyone else connects to the host, and the host relays all state (a star topology).
- **Host migration:** if the host leaves, the clients race to reclaim the id, retrying with random delays.
  - Leaving frees the room id at once (`goodbye`), so the next host takes over in about 2s.
  - A host whose headset is taken off hands the room over (`stepDown`), because a sleeping host would freeze it.
- **The matchmaking server only matters for finding each other.** Once connected, errors from it (or from a failed voice call, which PeerJS reports the same way) must never tear down the room. `_keepSignalling` reconnects to it in the background.
- **Heartbeats:**
  - A client retries after 4s of silence from the host, or 8s while still connecting.
  - The host drops a client after 6s of silence.
  - A `bye` message is sent on `pagehide`.
- **State packets:** each client sends its state to the host 20 times a second as JSON `{t:'s', u, n, c, d, q, p:2}`. The host sends each client everyone else's in one `{t:'w'}` message per tick, with names and colors only when they change and once a second. The format is described at the top of `net.js`.
  - `d` has 31 numbers (33 when an arm is cut or there are holes, plus 8 for each hole, at most 3; see `packBody`; an even length means one more number at the end, the ninja's, see `packNinja`, or from 512 up a stand's, see `packStand`): 0–16 are head position and rotation, torso, hand positions and flags; 17–24 are hand rotations; 25–30 are finger curls.
  - `q` counts up. The channel is unordered, so older updates that arrive late are dropped.
  - `validPose()` rejects impossible poses, on the host and on receivers.
  - Players still on the previous version (no `p`) get the old one-message-per-player format.
  - Updates are skipped for a connection whose send queue is backed up.
- **Room cap:** `MAX_PLAYERS = 10` (the `?maxplayers=N` URL parameter overrides it, for testing). When the room is full, the host sends `{t:'full'}` and hangs up, and that client stops retrying, unless it was in the room moments ago (its old connection is still being counted).
- **Rough host upload:** calculated at about 3.3 Mbps with 10 players (it was about 5). Voice adds N−1 Opus streams per player.
- **Testing URL parameters:** `?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=X` points the game at the local PeerJS server.

## How to test

You need Node and Python 3. Playwright with Chromium must be installed. Claude cloud containers already have it, so don't reinstall it there.

```bash
bash tests/run-all.sh
```

This checks the version stamp, and runs `npm install` in `tests/` the first time. It takes about 25 minutes and exits with an error if anything fails. To run only some tests: `bash tests/run-all.sh comptest nettest`. GitHub also runs it on every push (`.github/workflows/test.yml`). It starts a static server on 127.0.0.1:8123 and a local PeerJS server on 127.0.0.1:9000, then runs:

| Test | Checks | Result |
|---|---|---|
| `mpfull.js` | Multiplayer: 3 players, room isolation, movement sync, host migration, 6 players in one room | 17/17 |
| `nettest.js` | Bad networks: matchmaking server lost, failed voice calls, late audio, dropping out of a full room, host asleep, junk data, older versions | 12/12 |
| `domaintest.js` | Infinite Void: hold time, freezing, cooldown, end date; surfaces light the fingers; both fingers the same size | 17/17 |
| `kingtest.js` | King of Capuchins: swings, slash, barrage to atoms, Malevolent Shrine and no way out of it, the 50/50 chance to die in it, cooldowns, remembered choice | 32/32 |
| `herotest.js` | One Hit Kill: three stages, punches, wounds and knockback, cone split, crater, blocks, ground closing, host limits | 18/18 |
| `carvetest.js` | Cutting blocks: the smaller piece falls off, Purple's tunnels and trench, the same for everyone, solid in the new shape, growing back | 12/12 |
| `voicetest.js` | Measures voices with fake microphones: nobody goes quiet by dying, both ways; who mutes themselves stays muted | 8/8 |
| `goretest.js` | Arms coming off and growing back, bodies cut in two, a lost arm does nothing, Regrow, others see the same | 17/17 |
| `clashtest.js` | Domain clashes: no effect meanwhile, shaking decides, everyone agrees, breaking out, ties | 12/12 |
| `saiyantest.js` | Super Saiyan Gorilla: beam, carving, atoms, teleport, no punch, flight, what others see | 18/18 |
| `simiantest.js` | Slingshot Simian: stretching arm, being flung, the blown-up fist, what others see | 21/21 |
| `ninjatest.js` | Shadow Ninja Gorilla: the ball, circling, what it does at each strength, vanishing, the log, holding on to walls | 25/25 |
| `standtest.js` | Midnight Toll: the stand, seeing through it while it fights, the rush, the warning, rewinding places, wounds, deaths, attacks and holes | 21/21 |
| `cardtest.js` | Four of a Kind (the second half of `standtest.js`): every suit, all four, 52 Pickup | 13/13 |
| `arsenaltest.js` | The first ten fighters of `js/roster.js`: every move hits someone on another device, with the right number of wounds | 12/12 |
| `arsenaltest2.js` | The other ten | 12/12 |
| `arsenaltest3.js` | What's special: hands and buttons, host limits, the giant, getting straight back up, armor, adapting, the counter, cutting shots away, freezing | 27/27 |
| `mirrortest.js` | The mirror (yourself in it, only drawn when needed, both eyes in VR), and that a giant's arms, hands and head stay together while growing | 12/12 |
| `outfittest.js` | Outfits: everyone sees them, they follow body and arms, open up with a torn chest, come off again; Strongest Gorilla's collapse, the King's Cross Cut, One Hit Kill's lamps and shrug | 22/22 |
| `twisttest.js` | The extra trick every fighter has, one check each, with an NPC standing still as the target | all |
| `holdtest.js` | Holding, others seeing it, no powers in that hand, squeezing, taking it from someone, throwing, dragging a body and pulling an arm off, dying | 15/15 |
| `holdtest2.js` | Rocks, the log, meat, bones, hearts, heads and pieces of blocks in the hand; slapping someone | 4/4 |
| `goretest2.js` | Meat and organs flying, blood on fur, squeezing an eye or a liver to bits, a drenched body, pulling guts out until they snap, knocking a head away | 8/8 |
| `purpletest.js` | The powers: Blue pulls, Red (without knockback) punches a hole where it hits or cuts an arm there, Purple kills with a hole, everything flies where the hand points, cooldown, end date; gore, healing, coming back | 28/28 |
| `npctest.js` | NPC gorillas: the machine, the limit, how they move, syncing, the powers, their own domains, host leaving | 24/24 |
| `comptest.js` | The in-world computer, driven by pressing keys with the hands | 20/20 |
| `vrsmoke.js` | Enters VR using **IWER** (Meta's WebXR emulator), checks hand tracking, finger curls, turning, B and stick clicks doing nothing, healing on the left stick, leaving VR, failed VR start, the powers of all fighters with controllers | 33/33 |
| `captest.js` | Room cap: a 4th player is turned away with `maxplayers=3`, then gets in after someone leaves | 7/7 |

Screenshots go to `tests/out/`, which is git-ignored.

Test notes:
- IWER needs `installRuntime({ forceInstall: true })` because headless Chromium already has `navigator.xr`.
- Launch Chromium with `--use-gl=swiftshader --enable-unsafe-swiftshader`. Frame rate is low, so tests wait for state instead of fixed frame counts.

## Workflow rules

1. **Before every commit, run `python3 tools/stamp.py`.** It writes the same `?v=<yymmdd.HHMM>` onto every relative import and into `CONFIG.version`. The version ends in a fingerprint of the code, so the tests fail if you forget. Without it, the Quest browser keeps serving old cached modules, and the computer screen shows a stale version number. The version on the screen is how the owner checks they have the latest build.
2. Run `bash tests/run-all.sh` and see everything pass before you push.
3. Commit straight to `main` and push. This is what the owner has wanted so far. GitHub Pages redeploys automatically.
4. The owner tests on a Meta Quest headset with friends. They aren't a programmer. Explain things in plain words and tell them the live link when a change is up.

## Decisions the owner made (don't undo without asking)

- **Movement:** keep the GorillaLocomotion port as it is ("the movement is perfect"). Hands have basic collision and don't stick or grab walls (one exception the owner asked for: Wall Cling, below). Only the grey surfaces are slippery.
- **Hand alignment:** hands are drawn along the controller's *pointing* pose (`getController`), not its grip pose, which Quest tilts 45° up. `player._placeHands` works out how hands are drawn (`hand.view`, `hand.quat`); collisions use only `hand.pos`, which still comes from the grip pose so the movement feel is unchanged.
- **Body:** the player model is small and sits pushed back, so you can see the ground below you.
- **Avatar:** the owner's own block model (they sent a picture): faceted barrel body, floating head, thick two-part arms, blocky jointed hands, with the fur, face and chest textures painted on. It's built in code from `barrel()` in `avatar.js`. No spikes. Don't copy Gorilla Tag's actual art or assets.
- **Removed features:** the ender pearl and the portal gun were added and later removed at the owner's request. Don't bring them back.
- **No lobby, rounds or game modes:** a lobby with votes for a map and a mode, ten-minute rounds, a hall with all the powers and a wait between power changes were built and then removed again at the owner's request: only the field you start on. Don't bring them back unasked (they're in git, up to commit `ba9e08c`).
- **Room cap:** 10 players.
- **Blue, Red and Hollow Purple stay forever.** They began as limited-time powers; the owner then chose to keep them (`CONFIG.purple.until` is `null`; a date there would switch them off). Left hand: Blue pulls everyone in. Right hand: Red explodes. Merged: Purple kills whoever it touches. None of them affect the shooter. Grip charges, trigger fires, the right trigger alone fires Purple. Orbs sit on the tip of the index finger; Purple sticks to the right one while the right grip is held. Using them is switched on per player (OPT 4 on the SETTINGS page) and is off by default; players with it off can still be hit.
- **Gore:** the owner asked for very realistic gore, then for ten times more of it. Wounds heal over time (`CONFIG.gore`), and coming back after dying cleans you up. The owner sent a picture for how Red and Purple should wound: a clean round hole (dead with a hole = torn with 0 wounds). Then they asked for it to be **exactly where the ball hits, never in fixed spots**: a hole along the ball's path through the chest, or only the arm if it touches only an arm, cut at that point (`arm` and `bite` in `gore.js`). A hole over the shoulder takes that arm too. Purple kills with it: the body stands for 0.9 s, then drops. Red leaves you alive, unless it goes through the head or you already had three wounds. Red is small (7 cm across) and stays small in flight, also at the owner's request. It has no knockback at all (owner's wish): whoever it hits or catches nearby only goes limp for 0.35 s.
- **Aiming:** everything shot from a hand flies where that hand points (`Player.pointing`, the owner's wish): Blue, Red, Purple, Snap Punch, Slingshot; Kamehameha takes the middle of both hands. Not King's slash: the owner had that put back to flying where you look. On a computer the hands point where you look. The dead come back whole at the start after 3.5 seconds.
- **NPC gorillas:** the owner asked for a spawner for NPCs that move like regular gorillas, so they use the players' own hand physics, not an animation. At most 6 (`CONFIG.npc.max`). They're never counted, listed or called as players. `remotes.locals` is every gorilla this device moves and so decides hits for; `remotes.others()` is everyone else's.
- **Fighters:** picked on the FIGHTER page (saved per player, default Strongest Gorilla of Today = Blue/Red/Purple/Infinite Void). The OPT 4 powers switch covers both and is off by default. No fighter has an end date.
- **King of Capuchins:** grip + swing = slash (one wound; a fourth takes them apart), one second of rest for both hands after each (the owner's wish). Both grips, hands together 0.6 s = a box of slashes for 2.5 s; one second inside turns you to atoms. Both grips + X + A for 5 s = Malevolent Shrine: 10 s, 10 m, everyone but the caster is cut every 0.3 s. Each person it catches has a 50/50 chance (`CONFIG.king.domain.kill`, the owner's wish) that one of the cuts kills them; at most once per shrine, and they come back inside. Nobody can get out.
- **One Hit Kill:** the owner's idea: one punch in three stages, by how long the fist (grip + trigger) is held. 2.5 s fire: two wounds and a knock. 5 s glowing red: splits the ground in a cone. 7.5 s wind: kills whoever it hits, a 4 m crater, blocks shatter. No end date. Holes are real for hands and bodies: `World.distanceTo` cuts them out of the ground box, and `js/player.js` is unchanged. They close after about 30 s, and are never dug under the computer or the gorilla machine. Someone who joins while there's a hole doesn't see it. (The owner had the times halved from 5 / 10 / 15.)
- **Domain clash (`js/clash.js`):** the owner left it to us what decides. Two overlapping domains cancel each other's effect; both casters shake their fists, wounds make you weaker, and the border moves. Strength travels in pose flag bits 25-27; the host decides and sends shot kind 12 (clients can't). The winner's domain lasts its full time and wounds the loser; a near tie breaks both and throws everyone. Someone inside a domain can open their own in 3 s instead of 5, even while frozen. **Nobody gets out of someone else's domain** (the owner's wish, `Domain.contain`): thrown, flying, teleporting or dying, they stay in it; holding respawn doesn't work there. Only the caster can leave. The only answer is a clash.
- **Regrow:** the owner asked for step-by-step healing on the held left stick, in the style of a well-known anime technique; name and looks are our own. Holes first (1.3 s each), then arms (bone, muscle, fur, 1.3 s for each half), then wounds. 8.5 s of energy (enough for the round hole, the arm and three wounds), 15 s to refill. Needs powers on; not while frozen or dead.
- **More gore:** the owner asked for it "10x" better more than once. Loose parts are in `chunks()` in `flesh.js` (organs, eye, jaw, finger, brain, gut, tooth at the end); how many fly when is `mess(...)` in `gore.js`. Blood that lands on someone's fur is `Avatar.setGory` (0-1, wears off over `CONFIG.gore.stay`, each device decides for itself); on dead bodies it's `drench` in `ragdoll.js`. Hands that swing knock bodies and lumps about (`TornBodies.shove`); that never moves the player.
- **Holding things:** the owner asked for body parts and other things to be holdable. Movement is untouched by it, and walls can't be held (their rule). A hand holding something has no powers (`Hold.busy` / `Hold.free` in `main.js`), so the grip still charges powers whenever nothing loose is within `CONFIG.hold.reach`. Being hit with a held or thrown thing makes a mess but doesn't wound. Pulling a joint of a body further than `CONFIG.hold.tear` takes that part off. Loose things are made separately on every device, so others see the nearest one of the same kind in your hand. New kinds go at the end of `KINDS`.
- **Losing body parts:** hits can take an arm off at the elbow or shoulder (`CONFIG.gore.limb`), it grows back as you heal. A lost arm doesn't work (the owner's wish): no pushing off, no powers, no keys (`Player.lost`); with both gone you can't move until they're back. The fourth King slash cuts the head off or the body in two. All of it is in the pose flags (bits 20-24).
- **Super Saiyan Gorilla:** the owner asked for a DBZ fighter. Both grips and both triggers held with hands together 1.2 s charge the Kamehameha, opening the palms while they stay together fires it (the owner's latest choice; it was A + X before): a thin beam that follows your hands for up to 4 s, ends as soon as your hands come apart, burns a trail (shot kind 11), lifts you when aimed down, and carries people off. **Three seconds in a row in it kill** (`CONFIG.saiyan.kame.kill`, the owner's latest wish: it has to hit continuously; before that three beams, and before that one touch): one wound at the first touch and one more each second, then atoms. Out of it for 0.3 s starts over. It carries people along inside it (5 m/s, `hold` keeps them near its middle) and pins them where it ends. Hand at the side of the head marks the spot you look at; gripping teleports you there. His punch was removed at the owner's request: don't bring it back. **Flight is a first version** (A twice, left stick flies where you look): the owner said they will work on the mechanic later. It only sets the body's velocity before `js/player.js` runs, which is unchanged.
- **Slingshot Simian:** the owner asked for rubber powers in the style of a well-known pirate anime, with three moves of our choice. He's deliberately our own character: own name, colors and move names; keep it that way. Fist + punch = the arm shoots out 12 m; the third hit kills (the owner's wish, `gore.tally` counts per victim, and forgets once they've healed or died). A or X held = that hand grabs the spot it points at (up to 26 m), letting go flings you there. A fist held at the mouth 1.5 s blows up in three breaths: it's the gorilla's own grey hand that swells (`balloonHand` in `avatar.js`, the owner's wish), with springs for the wobble and `avatar.swell` for the bulges in the arm; you keep it for 5 s (the owner asked for this instead of a bouncing ball) and swing it: sideways throws people, from above crushes them (dead), on the ground it makes a crater. The attacker decides when it hits and sends a slam; the host only takes those while the pose flags say the fist is blown up. The hand's collider never moves, only where the arm is drawn, so climbing and running are untouched.
- **Shadow Ninja Gorilla:** the owner asked for a moveset in the style of a well-known ninja anime; our own name, looks and move names. One grip = a ball resting in that palm (the owner's wish; palms face inwards in controller space, not down), only one at a time; circling the other hand around it (7 turns, real circles only) fills it. It bursts when driven into someone: one wound, two wounds from 40%, a hole through the chest and dead from 80%. From 30% it drills blocks, from 80% it shatters them. Both grips within 0.35 s = smoke, a log drops where they were (`js/log.js`, only for looks, 7 s; the owner's wish), unseen for 5 s (body, name tag; NPCs don't see you either), then smoke again; 5 s cooldown. The ball itself stays visible, and so does your voice.
- **Wall Cling:** the owner's wish, for this fighter only (`Player.sticky`); for everyone else hands still never stick, and `ninjatest` checks that. A hand on a wall, ceiling or block stays put until it's pulled off faster than 0.9 m/s or 25 cm away, or you push yourself off. Not on the floor or the computer.
- **Stands (Midnight Toll, Four of a Kind):** the owner asked for fighters "with a stand" in the style of a well-known manga, and chose these two out of four drafts; designs, names and moves are our own. The other two drafts (a singing iron one and a loudspeaker one) weren't chosen: don't build them unasked. The owner wanted 10x the detail of the drafts, and to see easily through the stand while it attacks: so its owner, and only they, see a faint outline then (`StandView.show`), and it stands to the right of the view. `standtest` measures that. Everyone else always sees it solid.
- **Rewind (was: Time Stop):** the owner first had a time stop, then asked for it to "actually just rewind 5 seconds of time". Don't bring the stop back. Kept from before, because they asked for it: 2.5 seconds of holding A or X, during which everyone sees a filling clock (`Warning` in `js/timestop.js`, also through walls and at the edge of the view) and hears it tick faster; any wound breaks it off (`flinch`, 10 seconds to recover); 35 seconds to recover. The host ignores a rewind without that wind-up in the pose. Then everybody, the one who did it too, goes back along their own path in 1.8 seconds (`js/rewind.js`): places, wounds, arms, deaths. Our choices: it never makes anyone worse off (healed wounds stay healed), nobody leaves a domain by it (the owner wants those inescapable), attacks in flight are gone, holes and blood of those seconds too, and the edge of your view goes dark against dizziness (`CONFIG.stand.stop.blinkers`). Freezing goes through `state.halted`, because domains set `freeze` every frame.
- **Four of a Kind was buffed** in the same go: faster and wider cards, quicker reshuffle, 20 seconds for all four, hearts heal 2 steps, a rush that kills after 2 seconds (Midnight Toll: 2.8).
- **No voice lines:** the stands had spoken lines for a day; the owner had them taken out. Don't bring them back unasked.
- **Outfits, one fighter at a time:** the owner wants every fighter's outfit, weapon and special attack more detailed, starting with Strongest Gorilla. All of them are our own designs built around the fighter's powers, not copies of a character. Torso parts marked `whole` disappear when the chest is torn open or has a hole, so the gore stays visible. The Ninja and the stands use the extra pose number for something else while they're busy; `readWear` knows from that who they are.
- **Unbothered:** a fist of One Hit Kill at 7.5 seconds shrugs off one hit and falls back to 5 seconds. Not attacks that kill at once. The owner sent a picture of a well-known costume for him; his outfit (hoodie, towel, gym bag, taped fists) is our own on purpose.
- **Cross Cut:** whoever the King slashes gets a small crown over their head for 3 seconds; a second slash across the first one (50 degrees or more) makes two wounds instead of one. Slashes themselves look as before: the owner had them put back once.
- **Collapse:** Red into your own hanging Blue. Everyone within 2.6 m is hurt as by a Red, no knockback, and both take 9 seconds to come back.
- **Tricks:** every fighter has one thing that rewards good timing. The first eight: Collapse, Cross Cut, Unbothered, Daybreak (a teleport throws back who's near), Ricochet (a Snap Punch bounces off a wall at someone close), Ambush (the orb fills twice as fast while unseen), Late Bell (a rush's last punch lands twice) and High Card (a card from over 8 m cuts deeper). The twenty have a `trick` in `roster.js`: one move gets better when something is true. The attacker's device decides (`Arsenal._trick`) and says so with one bit (2048) in the shot's number, so everybody plays the same move.
- **The twenty fighters in `js/roster.js`:** the owner gave a list of characters from anime and games and asked for them "but make them balanced". Names, looks and moves are our own. All share one set of controls, so nobody has to learn twenty. Balance: one wound a hit; whoever has three dies from the next; strong moves are slow, close by or cost something. Try-again Gorilla is a joke on purpose (weak punches, back up at once), and so is Totally Real Psychic. A giant (`Player.setSize`, 2.5x) is slow and easier to hit (`Player.girth`), and falls out of it instead of dying.
- **Sizes:** a big gorilla's avatar is worked out small and scaled at its root, so anything inside `avatar.root` is in its own measure, not the world's. Use `Avatar.plain` (taking it apart), `touched`/`holeAt` (hits), and never `mesh.lookAt` in there: that made giants' arms float off.
- **The mirror** is the owner's wish. It stands far enough from the start on purpose: drawing the world twice for everyone who has just joined was too slow. If it ever feels slow on the headset, lower `far` or `pixels` in `js/mirror.js` first. Don't let the eyes take turns, and don't draw it from `onBeforeRender`: the owner found that "very laggy when I move".
- **Cutting the map:** the owner asked for slashes to cut the smaller piece off whatever block they hit, and for Hollow Purple to carve holes. Only blocks marked `breakable` in `main.js`, and the ground. The loose piece is only for looks (you can't stand on it); what stays is solid in its new shape and grows back.
- **No limited-time notice on the computer** (owner's wish).
- **Nobody is muted when they die** (owner's wish). Dead players come back at the start, where distance made them all but silent. While someone is dead and for 12 s after, they and the others hear each other well at any distance (`DEAD` in `js/voice.js`). 
- **NPC domains** (owner's wish): each attack on an NPC gives a 1 in 20 chance (`CONFIG.npc.domain`) that it opens Infinite Void or the Malevolent Shrine. The host rolls, and sends it as a shot with `r` = the NPC's number + 1.
- **Infinite Void (domain expansion):** hold A + right grip for 5 seconds. Everyone within 9 m except the caster is frozen for 8 seconds. Same switch as the other powers. Frozen players can always still look around: never lock the headset view. A knock they take while frozen lands when they thaw.

## Known weaknesses and ideas

1. **Never profiled on a real Quest.** All testing uses software rendering. Standing at the computer went from 555 draw calls to 40, and each other player costs about 11 plus shadows. If it's still slow with many players, look at shadows first.
2. **Not verified on a real headset:** that taking it off reports the XR session as `hidden` (which triggers `stepDown`), echo cancellation, and the mic permission prompt inside VR.
3. **Strict networks and mobile data.** PeerJS 1.5.4 already falls back to its own free TURN servers (`eu-0`/`us-0.turn.peerjs.com`), but there's no guarantee they're up. If friends can't connect ("Couldn't connect to the host"), set up a TURN account and pass it as `config.iceServers` in `peerOptions()`.
4. **The public PeerJS server** is still needed to join a room. There's no fallback if it's down.
5. **Bandwidth.** Binary packing of `d` would roughly halve the host's upload again.
6. **Trust.** A modified client could still copy another player's uid and stand in for them.
7. **Voice.** There's no per-player volume or mute, and no push-to-talk.
8. **Game content.** It's still only a baseplate. A tag game mode is the obvious next feature, but ask the owner first.

## Hard rules

- Keep the owner's personal details (email and so on) out of commits, code and any request to outside services.
- Don't recreate Gorilla Tag's actual art, maps or branding. Similar mechanics are fine.
