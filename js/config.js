// All tuning values for movement and the player model live here.
// Distances are in meters, speeds in m/s.
export const CONFIG = {
  version: '261226.0233.b5f9', // set by tools/stamp.py, shown on the computer screen
  gravity: -9.8,

  // Body. The torso is the part that rests on the ground; it hangs below the head.
  headRadius: 0.11,
  torsoRadius: 0.20,
  torsoOffset: 0.36,        // torso center is this far below the head
  torsoBack: 0.14,          // and this far behind it, so you can see the ground below you
  shoulderWidth: 0.15,      // half distance between shoulders
  shoulderDrop: 0.07,       // shoulders sit this far below the top of the torso sphere

  // Hands and launch. Values follow Gorilla Tag's open-source GorillaLocomotion defaults.
  handRadius: 0.05,         // GT minimumRaycastDistance
  maxArmLength: 1.5,        // hand can never be farther than this from the head
  unStickDistance: 1.0,     // a stuck hand this far from your real hand lets go
  precision: 0.995,         // GT defaultPrecision: collision sphere shrink that makes contact reliable
  slideFactor: 0.03,        // how much hands slip when BOTH are on a surface (one hand: 0.001)
  velocityHistorySize: 8,   // frames of body motion averaged for the launch
  velocityLimit: 0.4,       // below this speed you don't launch when you let go
  jumpMultiplier: 1.1,      // launch boost
  maxJumpSpeed: 6.5,        // launch speed cap

  // Ground
  groundFriction: 12.0,     // how quickly you stop sliding when the torso is on the ground
  iceFriction: 0.3,         // same, on slippery (grey) surfaces
  iceSlip: 0.75,            // how much hands slide on slippery (grey) surfaces
  maxFallSpeed: 25,
  killY: -30,               // respawn below this height

  spawn: [0, 0.2, 0],
  snapTurnDegrees: 45,
  smoothTurnSpeed: 120,     // degrees per second at full stick

  // Blue, Red and Hollow Purple (js/purple.js).
  purple: {
    until: null,            // stay forever (or a date like '2027-01-31T08:00:00Z', to switch them off then)
    chargeTime: 0.7,        // seconds holding a grip to fill a blue / red orb
    mergeDistance: 0.28,    // bring your hands this close to merge them
    mergeTime: 0.8,         // seconds until the purple orb is ready
    // speed m/s, radius of the ball, cooldown and flight time in seconds
    blue: { speed: 9, radius: 0.3, cooldown: 5, fly: 1.0, hold: 2.2, reach: 7, pull: 7 },  // stops after `fly`, pulls for `hold`
    red: { speed: 22, radius: 0.035, touch: 0.07, hole: 0.09, cooldown: 5, fly: 1.6, reach: 5 },     // touch: how close counts as a hit, hole: how wide a hole it makes
    // (explodes on the first thing it meets)
    purple: { speed: 14, radius: 0.6, hole: 0.142, cooldown: 8, fly: 3, push: 8, up: 6.5 },              // goes through everything
    // Red fired into your own Blue while it hangs still: both collapse. near: how close Red has to pass (held: when it hits someone there), cooldown: until you have either again
    collapse: { near: 0.5, held: 1.3, reach: 2.6, cooldown: 9 },
    // Domain expansion (js/domain.js): seconds to hold, size in metres, seconds to open / to last / to recharge
    domain: { hold: 5, radius: 9, grow: 0.7, time: 8, cooldown: 40 },
  },

  // The second fighter, King of Capuchins (js/king.js). No end date.
  king: {
    // speeds in m/s. A swing has to be this `fast` and this long (`swing`, metres) to count, and drop below `slow` before the next.
    slash: { speed: 26, half: 0.95, fly: 0.9, cooldown: 1, fast: 2.4, slow: 1.3, swing: 0.24 }, // half: half its length
    // Cross Cut: a second slash within `time` seconds, across the first one (turned: cosine of the angle, at most), makes this many wounds
    cross: { time: 3, turned: 0.64, wounds: 2 },
    // together: how close your hands must be, hold: for how long; size: [width, height, depth] in front of you
    barrage: { together: 0.28, hold: 0.6, size: [3.4, 2.6, 5], time: 2.5, every: 0.13, atoms: 1, cooldown: 8 }, // atoms: seconds inside until nothing is left
    // Malevolent Shrine: seconds to hold, size in metres, seconds to open / to last / to recharge / between cuts; kill: chance that it kills someone who's in it
    domain: { hold: 5, radius: 10, behind: 5.4, grow: 1.4, time: 10, cooldown: 40, every: 0.3, kill: 0.5 },
  },

  // The third fighter, One Hit Kill (js/hero.js): one punch, stronger the longer the fist is closed. No end date.
  hero: {
    stages: [2.5, 5, 7.5], // seconds until the fist burns / glows red / has wind around it
    // A punch has to be this `fast` (m/s) and this long (`swing`, metres), and drop below `slow` before the next. between: seconds between two fists
    punch: { fast: 3.2, slow: 1.4, swing: 0.24, between: 0.3 },
    // fist: how far a punch reaches straight ahead, wide: how close to that line counts; wounds: steps of three; push / up: how hard it throws (m/s)
    fire: { fist: 1.5, wide: 0.45, wounds: 2, push: 10, up: 5 },
    red: { fist: 2, wide: 0.5, wounds: 3, push: 16, up: 7.5, reach: 10, cone: 0.88 },              // cone: cosine of half its angle
    wind: { fist: 2.8, wide: 0.7, wounds: 3, push: 22, up: 10, reach: 8, crater: 4.2, depth: 1.25, ahead: 3.4 }, // ahead: where the crater is
    ruin: { stay: 24, close: 5, most: 40 }, // seconds until the ground starts closing / takes to close; most holes at once
  },

  // Blood and gore when someone is hit by Red or Purple (js/gore.js).
  gore: {
    on: true,   // false removes all of it
    stay: 45,   // seconds until blood and lumps are gone
    heal: 12,   // seconds for a player to heal by one step (there are three)
    limb: 0.3, limbHeavy: 0.75, // chance that a hit / a big hit takes an arm off (it grows back as you heal)
    dead: 3.5,  // seconds until someone torn apart is back in one piece
  },

  // Picking things up (js/hold.js). Metres and m/s.
  // reach: how close your palm must be; tear: how far you pull a joint of a body before it comes off; throw: how much harder than you really threw; stay: seconds a thing you held stays at least
  // rock, block: the biggest rocks and pieces of blocks you can lift
  hold: { reach: 0.16, tear: 0.17, throw: 1.3, fastest: 15, stay: 20, rock: 0.5, block: 0.6 },

  // NPC gorillas and the machine that makes them (js/npc.js).
  // The fourth fighter, Super Saiyan Gorilla (js/saiyan.js). Speeds in m/s, sizes in metres, times in seconds.
  saiyan: {
    // together: how close your hands must be; kill: seconds in a row in the beam that kill someone; slip: how long they can be out of it without starting over; hold: how firmly it keeps them in; push: how fast it carries people off
    // time: longest it lasts (moving your hands apart ends it sooner); every: seconds between the holes it burns as you sweep it
    kame: { together: 0.3, apart: 0.42, charge: 1.2, time: 4, speed: 55, reach: 45, radius: 0.22, push: 5, hold: 2.5, kill: 3, slip: 0.3, cooldown: 7, every: 0.3, recoil: 24 },
    port: { reach: 40, wait: 0.2, cooldown: 0.8, burst: { reach: 2.6, push: 10, up: 4, again: 3 } }, // wait: how long you grip with your hand at your head; burst: arriving throws back who's near, at most every `again` seconds
    fly: { speed: 9, lift: 2.5 },
  },
  // The fifth fighter, Slingshot Simian (js/simian.js)
  simian: {
    // speed: of the hand flying out; back: seconds for the arm to spring back; wide: how close counts as a hit; kills: which hit kills (counted until they've healed)
    snap: { kills: 3, reach: 12, speed: 48, back: 0.22, wide: 0.35, push: 13, up: 5, cooldown: 0.35, ricochet: { reach: 6 } }, // ricochet: how far it looks for someone when it bounces off a wall
    // full: seconds of pulling for the whole way; fling: how fast you go
    sling: { reach: 26, speed: 60, back: 0.3, full: 0.8, fling: 19, cooldown: 0.6 },
    // charge: seconds of blowing; near / keep: how close to your mouth to start / go on; time: seconds you keep it; fast: how quickly it has to
    // move to count (m/s); every: seconds between hits; quake: how far hitting the ground throws people
    fist: { charge: 1.5, near: 0.24, keep: 0.34, time: 5, radius: 0.5, fast: 3, every: 0.35, quake: 3, push: 20, up: 8, cooldown: 4 },
  },
  // The sixth fighter, Shadow Ninja Gorilla (js/ninja.js)
  ninja: {
    // small / big: radius of the ball when it forms and when it's full; turns: circles of the other hand to fill it; near: how close that hand has to be;
    // fastest: of those circles (radians a second); fast: how quickly the ball has to move to hit; drills / kills: how strong it must be for that; wait: seconds of grip
    // ambush: how much faster it fills while nobody can see you
    orb: { small: 0.045, big: 0.115, turns: 7, near: 0.5, fastest: 24, fast: 1.3, drills: 0.3, kills: 0.8, ambush: 2, hole: 0.13, push: 22, up: 7, wait: 0.15, cooldown: 1.5 },
    // together: both grips within this many seconds; time: how long nobody sees you; cooldown: after you're back
    smoke: { together: 0.35, time: 5, cooldown: 5 },
    // flick: how quickly (m/s) you pull a hand away to let go; pull: or how far (m); push: pushing yourself off this fast (m/s) lets go too; again: seconds until it can hold again
    cling: { flick: 0.9, pull: 0.25, push: 1.2, again: 0.25 },
  },
  // The seventh and eighth fighters, Midnight Toll and Four of a Kind, who fight with a stand (js/stands.js)
  stand: {
    // The rush of punches. time: longest it lasts; rest: seconds to recover from all of that; reach / wide: how far ahead, and how far off that line;
    // every: seconds of being hit per wound; kill: seconds that kill (these and rest: Midnight Toll, Four of a Kind); finish: seconds after which the last punch sends them flying (push / up)
    // echo: with Midnight Toll the last punch lands a second time, this many seconds later: a throw, no wound
    rush: { time: 3, rest: [3.5, 2.2], reach: 2.7, wide: 0.8, every: [1, 0.65], kill: [2.8, 2], finish: 0.5, push: 17, up: 6, echo: 1.2 },
    // Rewind. hold: seconds on A or X, while everyone gets a warning; back: how many seconds time goes back; time: how long that takes to watch;
    // broken: cooldown when a wound breaks it off; area: everyone closer than this (all of the map); blinkers: how dark the edge of your view gets meanwhile (0-1), against dizziness
    stop: { hold: 2.5, back: 5, time: 1.8, cooldown: 35, broken: 10, area: 150, blinkers: 0.9 },
    // Cards: between: seconds between two; shuffle: until there are four new ones; radius: how close is a hit; four: seconds in which all four suits have to hit
    // someone to kill them; heal: steps a heart heals you; stun: how long a club keeps your hands from holding on; blast / push: of a diamond
    // far: a card that flew further than this cuts one wound deeper
    card: { speed: 24, fly: 1.3, between: 0.25, shuffle: 1.2, radius: 0.18, four: 20, heal: 2, stun: 1.8, blast: 2, push: 13, stay: 6, far: 8 },
    // 52 Pickup: hold: seconds on A or X; out / wait / back: seconds; reach: metres
    pickup: { hold: 0.7, cards: 52, reach: 6, out: 0.6, wait: 0.55, back: 0.6, cooldown: 10, push: 9 },
  },
  // Two domains that overlap (js/clash.js). fast: hand speed (m/s) that counts as full strength; hurt: strength lost per wound;
  // tie: closer than this and both shatter; trapped: seconds to hold your own domain when you're inside someone else's
  clash: { ready: 1.2, time: 6, pull: 0.55, fast: 2.6, hurt: 0.1, tie: 0.06, trapped: 3 },
  // Healing yourself (js/regrow.js), in seconds: arm: for each half of an arm; wound: for each wound; time: how long you can keep it up;
  // rest: until you can do all of that again
  regrow: { arm: 1.3, wound: 0.9, time: 8.5, rest: 15 },

  npc: {
    max: 6,             // most at once
    range: 11,          // they wander about this far from the middle
    gone: 5.5,            // seconds a torn one is remembered (its remains stay for gore.stay)
    machine: [3.4, -2.6], // x, z
    // When attacked, the chance that it opens a domain expansion (either kind); seconds until it can again; seconds it poses
    domain: { chance: 1 / 20, rest: 20, proud: 4 },
  },
};
