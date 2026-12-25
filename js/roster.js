// The fighters from number nine on. They all work the same way, so a new one is an entry here (and its looks in
// js/gear.js). js/arsenal.js does what it says. They're the owner's ideas after well-known anime and games; names, looks and
// move names are our own.
//
// Everybody has three moves:   swing: hold a grip and swing that hand    shot: the trigger    special: hold A or X until it's full
// Balance: one wound per hit, and whoever has three wounds dies from the next. Quick or safe moves are weak, strong ones are
// slow, close by, or cost something. Being fast or tough is paid for with less damage, being strong with being big or slow.
//
// A move: { do, cd (seconds), ... }. The special also has `hold`: seconds to fill it.
//   cut / punch / whip  everyone in front: reach (m), wide (cosine of the angle), wounds, push, up, color
//   bolt    flies: speed, range, size, n (how many), fan (how far apart), blast (m), slow / ice (seconds), look, seek
//   beam    reach, size, time      nova  everyone around you: reach      spikes  out of the ground where you point: range, reach
//   dash    you shoot ahead: speed, time, reach (who you hit)            hook    pulls you to where you point: range, speed
//   storm   a whirlwind that wanders off: speed, time, reach             counter turns the next attack back: time, reach
//   mode    time, boost, size, and other swing / shot moves meanwhile; tired: seconds of being slow after it; cost: wounds
// Some moves have an extra: shatter (deeper if they're slowed or frozen), bounce (once off a wall), chain (m: jumps on to who's next to them),
// recoil (m/s: pushes you the other way), arcs (how many a cut draws).
// A trick: { name, slot (0-2: which move gets better), when, need, add (what changes) }. when:
//   fast (moving at least `need` m/s)    air (`need` m off the ground)    still (for `need` seconds)    third (every need'th one)
//   hurt (at least `need` wounds)        whole (no wounds)                after (within `need` seconds of your trigger move)
//   stored (something you did or that happened to you fills it, for `need` seconds: see Arsenal.store)    adapted (js/arsenal.js: felt)
// A fighter: boost (how fast your hands throw you), size, armor (seconds between hits that bounce off), heal (x faster), ...

const cut = (o) => ({ do: 'cut', cd: 1, reach: 1.9, wide: 0.45, wounds: 1, push: 2.5, up: 1.5, ...o });
const punch = (o) => ({ do: 'punch', cd: 1, reach: 1.7, wide: 0.6, wounds: 1, push: 9, up: 3.5, ...o });
const bolt = (o) => ({ do: 'bolt', cd: 2.2, speed: 26, range: 34, size: 0.16, wounds: 1, push: 4, up: 2, n: 1, ...o });

export const ROSTER = [
  { id: 'scout', name: 'TITAN SCOUT', color: '#b8d8a0', boost: 1.35,
    swing: cut({ cd: 0.9, color: 0xe8f4ff }), shot: { do: 'hook', cd: 1.6, range: 32, speed: 21, color: 0xc8d0d8 },
    special: { do: 'mode', cd: 38, hold: 1.5, time: 14, boost: 0.32, size: 2.5, color: 0xffb35c, sound: 'titan',
      swing: punch({ cd: 1.5, reach: 3.4, wide: 0.1, wounds: 2, push: 15, up: 7, quake: 1.6, color: 0xffd0a0 }), shot: { do: 'nova', cd: 6, reach: 6.5, wounds: 1, push: 13, up: 7, color: 0xffc080, sound: 'roar' } },
    trick: { name: 'Drop Cut', slot: 0, when: 'fast', need: 6.5, add: { wounds: 2, push: 6, color: 0xffe9a0, edge: 0xffffff } },
    moves: ['TWIN BLADES: grip and swing. At full speed they cut twice as deep', 'WIRE HOOK: trigger, pulls you there. Swing on the way past!', 'TITAN: hold A or X. 14 s of giant fists, trigger roars. Slow, easy to hit'] },
  { id: 'nullblade', name: 'NULL BLADE', color: '#c9c9d6', boost: 1.05,
    swing: cut({ cd: 1.2, reach: 2.4, wide: 0.2, push: 5, cancel: 2.8, color: 0x30303c, edge: 0xff3344 }), shot: bolt({ cd: 3, look: 'wave', size: 0.5, speed: 20, range: 16, color: 0x30303c, edge: 0xff3344, sound: 'cut' }),
    special: { do: 'mode', cd: 32, hold: 1.2, time: 8, boost: 1.5, color: 0xff2a3c, sound: 'dark', swing: cut({ cd: 0.8, reach: 2.6, wide: 0.1, push: 7, cancel: 3.2, color: 0x20202a, edge: 0xff2a3c }) },
    trick: { name: 'Swallowed Spell', slot: 1, when: 'stored', need: 8, add: { n: 3, fan: 0.22, edge: 0xffd060 } },
    moves: ['NO MAGIC: grip and swing. It cuts flying attacks away and eats them', 'DARK CUT: trigger. After eating an attack: three waves at once', 'INNER DEVIL: hold A or X. 8 seconds of wings, speed and faster cuts'] },
  { id: 'gale', name: 'GALE PRINCE', color: '#9ff5d0', boost: 1.2,
    swing: cut({ cd: 1.3, reach: 2.2, push: 10, up: 5, color: 0xa8ffdc }), shot: bolt({ cd: 2.6, look: 'wave', size: 0.3, n: 3, fan: 0.16, speed: 30, range: 26, color: 0x9ff5d0, sound: 'wind' }),
    special: { do: 'storm', cd: 22, hold: 1, speed: 4.5, time: 4, reach: 2.6, wounds: 1, every: 1.1, color: 0x9ff5d0 },
    trick: { name: 'Tailwind', slot: 1, when: 'air', need: 1.1, add: { n: 5, fan: 0.13, speed: 38 } },
    moves: ['GUST BLADE: grip and swing, throws them far', 'THREE WINDS: trigger, three crescents. Five, and faster, from the air', 'WHIRLWIND: hold A or X. It wanders off and lifts whoever it meets'] },
  { id: 'retry', name: 'TRY-AGAIN GORILLA', color: '#ffb46b', boost: 1, again: 0.6,
    swing: punch({ cd: 0.6, reach: 1.3, wounds: 1, third: true, push: 3, up: 1.5, color: 0xffffff, sound: 'slap' }), shot: { do: 'cheer', cd: 3, color: 0xffb46b },
    special: { do: 'nova', cd: 12, hold: 0.8, reach: 3.2, wounds: 0, push: 12, up: 5, color: 0x5a3a8a, sound: 'dark' },
    trick: { name: 'Lesson Learned', slot: 0, when: 'stored', need: 6, add: { third: false, wounds: 1, push: 13, up: 6, color: 0xffb46b, sound: 'boom' } },
    moves: ['WEAK PUNCH: grip and swing. Only every third one even hurts', 'TRY AGAIN: die, and you get straight back up. That next punch hurts!', 'UNSEEN HAND: hold A or X, shoves everyone away.   Trigger: show off'] },
  { id: 'ember', name: 'EMBER TIDE', color: '#7fc8ff', boost: 1.1,
    swing: cut({ cd: 1, reach: 2.1, wide: 0.3, color: 0x58b8ff, edge: 0xd8f4ff, sound: 'water' }), shot: { do: 'dash', cd: 5, speed: 17, time: 0.35, reach: 1.1, wounds: 1, push: 4, up: 3, color: 0xff7a2a, fire: true },
    special: { do: 'nova', cd: 20, hold: 1.1, reach: 3.8, wounds: 2, push: 7, up: 5, color: 0xff6a1a, fire: true, ring: true, sound: 'fire' },
    trick: { name: 'Kindled Blade', slot: 0, when: 'after', need: 2.5, add: { wounds: 2, reach: 2.5, color: 0xff7a2a, edge: 0xffe0a0, sound: 'fire' } },
    moves: ['TIDE CUT: grip and swing the blade, water follows it', 'EMBER STEP: trigger, a burning dash. Your next cut burns twice as deep', 'SUN WHEEL: hold A or X, a ring of fire all around you'] },
  { id: 'tyrant', name: 'MIDNIGHT TYRANT', color: '#ff6a8a', boost: 0.85, heal: 3,
    swing: { do: 'whip', cd: 1.4, reach: 5, wide: 0.86, wounds: 1, push: 4, up: 2, n: 3, color: 0xb02040, sound: 'whip' }, shot: { do: 'spikes', cd: 5.5, range: 16, reach: 1.7, wounds: 1, push: 1, up: 6, color: 0x9a1030 },
    special: { do: 'nova', cd: 26, hold: 1.6, reach: 5.5, wounds: 1, push: 9, up: 4, ice: 0.8, color: 0xff2a50, sound: 'dark' },
    trick: { name: 'Cornered', slot: 0, when: 'hurt', need: 2, add: { n: 5, reach: 7, wide: 0.8, color: 0xff2a50 } },
    moves: ['THORN WHIPS: grip and swing, 5 metres. Badly hurt: 7 metres, and wider', 'BLOOD SPIKES: trigger, out of the ground where you point', 'NIGHT BURST: hold A or X, stuns.  Wounds heal 3x faster, but he is slow'] },
  { id: 'kaiju', name: 'NUMBER NINE KAIJU', color: '#7fe0e8', boost: 0.95, armor: 14,
    swing: punch({ cd: 1.3, push: 13, up: 5, reach: 1.8, crack: true, color: 0x8ff0ff }), shot: { do: 'cone', cd: 6, reach: 6, wide: 0.7, wounds: 0, push: 12, up: 4, color: 0xa0f0ff, sound: 'roar' },
    special: punch({ cd: 24, hold: 2.2, reach: 3.6, wide: 0.5, wounds: 2, push: 22, up: 9, crack: true, quake: 2, color: 0x40e0ff, sound: 'boom' }),
    trick: { name: 'Payback', slot: 0, when: 'stored', need: 6, add: { wounds: 2, reach: 2.4, push: 18, quake: 1.3, color: 0x40e0ff, sound: 'boom' } },
    moves: ['MONSTER PUNCH: grip and punch, breaks blocks.   ROAR: trigger', 'ARMOR stops one hit every 14 s. The punch after that hits twice as hard', 'FULL POWER: hold A or X, one enormous punch'] },
  { id: 'frost', name: 'FROST CADET', color: '#bfe8ff', boost: 1.1,
    swing: punch({ cd: 1.2, push: 7, shatter: 1, color: 0xd0f0ff }), shot: bolt({ cd: 1.9, look: 'shard', speed: 46, range: 50, size: 0.1, slow: 2.5, push: 1, up: 0.5, color: 0xa0e4ff, sound: 'ice' }),
    special: bolt({ cd: 22, hold: 1.4, look: 'ball', speed: 20, size: 0.24, blast: 3, ice: 1.6, wounds: 1, push: 0, up: 0, color: 0x90dcff, sound: 'ice' }),
    moves: ['ICE ROUND: trigger. Hurts, and slows them for 2.5 seconds', 'RIFLE BUTT: grip and swing. Anyone slowed or frozen shatters: +1 wound', 'DEEP FREEZE: hold A or X, a shell that freezes everyone where it lands'] },
  { id: 'psychic', name: 'QUIET STORM', color: '#a8b8ff', boost: 1, rage: 3,
    swing: { do: 'cone', cd: 1.6, reach: 4, wide: 0.75, wounds: 1, push: 9, up: 4, color: 0x90a8ff, sound: 'psy' }, shot: bolt({ cd: 3, look: 'rock', speed: 22, size: 0.28, push: 9, up: 4, blast: 1.2, color: 0x90a8ff, sound: 'psy' }),
    special: { do: 'nova', cd: 34, hold: 1.8, reach: 7, wounds: 2, push: 15, up: 9, ring: true, quake: 2, color: 0xc0a0ff, sound: 'boom' },
    trick: { name: 'Losing His Temper', slot: 1, when: 'hurt', need: 1, add: { n: 3, fan: 0.16 } },
    moves: ['PUSH: grip and swing.   BOULDER: trigger. Three of them when he is hurt', 'ONE HUNDRED PERCENT: hold A or X, blows everything around you up', 'It takes long to come back, but three times faster while you are hurt'] },
  { id: 'conman', name: 'TOTALLY REAL PSYCHIC', color: '#ffe58a', boost: 1.05,
    swing: punch({ cd: 1.5, reach: 1.5, push: 11, up: 5, color: 0xffffff, sound: 'slap' }), shot: bolt({ cd: 1.4, look: 'salt', n: 7, fan: 0.12, speed: 13, range: 7, size: 0.05, wounds: 0, slow: 1.2, push: 3, up: 1.5, color: 0xffffff, sound: 'salt' }),
    special: { do: 'counter', cd: 14, hold: 0.25, time: 1.4, reach: 4.5, wounds: 2, push: 14, up: 6, color: 0xffe58a },
    trick: { name: 'It Actually Worked', slot: 1, when: 'third', need: 4, add: { wounds: 1, push: 10, up: 5, range: 10, color: 0xffe58a, sound: 'psy' } },
    moves: ['SALT SPLASH: trigger. Only table salt, but every fourth one truly works', 'SELF-DEFENSE RUSH: grip and swing, mostly legal', 'SPECIAL TECHNIQUE: tap and hold A or X; whoever hits you now regrets it'] },
  { id: 'hungry', name: 'HUNGRY ONE', color: '#ff5a5a', boost: 1.15,
    swing: { do: 'whip', cd: 1.2, reach: 3.8, wide: 0.84, wounds: 1, push: 2, up: 1.5, n: 4, color: 0xd01828, edge: 0xff8060, sound: 'whip' }, shot: { do: 'dash', cd: 4.5, speed: 19, time: 0.28, reach: 1, wounds: 1, push: 3, up: 3, color: 0xe02030 },
    special: { do: 'mode', cd: 30, hold: 1.2, time: 7, boost: 1.35, color: 0xff2030, feed: true, sound: 'dark' },
    trick: { name: 'Reel In', slot: 0, when: 'third', need: 3, add: { push: -8, up: 2.5, reach: 5, n: 6, edge: 0xffffff } },
    moves: ['FOUR TAILS: grip and swing. Every third strike drags them to you', 'LUNGE: trigger', 'FEAST: hold A or X. For 7 seconds every tail that hits heals you'] },
  { id: 'crimson', name: 'CRIMSON WING', color: '#ff7ad0', boost: 1.25,
    swing: cut({ cd: 1.2, reach: 1.8, color: 0xff50b0, edge: 0x60a0ff }), shot: bolt({ cd: 2, look: 'shard', n: 4, fan: 0.07, bounce: true, speed: 36, range: 24, size: 0.07, push: 1, up: 1, color: 0xff60a0, sound: 'glass' }),
    special: bolt({ cd: 19, hold: 1, look: 'shard', n: 18, fan: 0.3, speed: 32, range: 16, size: 0.08, wounds: 2, push: 5, up: 3, color: 0xff70c0, sound: 'glass', tired: 3 }),
    moves: ['SHARDS: trigger, four crystals. They bounce once off walls', 'WING CUT: grip and swing', 'SHARD STORM: hold A or X, a whole cloud. Then you are tired for 3 seconds'] },
  { id: 'runner', name: 'CHROME RUNNER', color: '#ffe23c', boost: 1.15,
    swing: punch({ cd: 0.9, push: 6, color: 0xffe23c }), shot: bolt({ cd: 2.4, look: 'bullet', n: 2, fan: 0.03, speed: 55, range: 45, size: 0.06, push: 2, up: 1, color: 0xffe23c, sound: 'gun' }),
    special: { do: 'mode', cd: 26, hold: 0.6, time: 4.5, boost: 2.1, haste: 1.8, cost: 1, ghost: true, color: 0x40ffd0, sound: 'power',
      shot: bolt({ cd: 2.4, look: 'bullet', n: 4, fan: 0.03, speed: 65, range: 45, size: 0.06, push: 3, up: 1, color: 0x40ffd0, sound: 'gun' }) },
    moves: ['GORILLA FISTS: grip and punch.   TWIN SHOT: trigger', 'OVERDRIVE: hold A or X. 4.5 s twice as fast, and every shot is four', 'Your body pays for it: one wound when it ends'] },
  { id: 'brute', name: 'FULL CHROME BRUTE', color: '#c0c8d0', boost: 0.7, size: 1.3, armor: 9,
    swing: punch({ cd: 1.6, reach: 2.2, push: 15, up: 5, crack: true, color: 0xffa060, sound: 'clank' }), shot: bolt({ cd: 2.8, look: 'bullet', n: 5, fan: 0.09, speed: 48, range: 30, size: 0.07, push: 3, up: 1, color: 0xffb060, sound: 'gun' }),
    special: bolt({ cd: 24, hold: 1.6, look: 'rocket', n: 5, fan: 0.4, speed: 15, range: 30, size: 0.12, blast: 1.8, seek: 3, push: 9, up: 5, color: 0xff7a30, sound: 'rocket' }),
    trick: { name: 'Dug In', slot: 1, when: 'still', need: 1.5, add: { n: 9, fan: 0.045, range: 44, push: 6 } },
    moves: ['IRON FIST: grip and punch.   ARM CANNON: trigger, five shots at once', 'Stand still for 1.5 s and it fires nine, closer together and further', 'ROCKETS: hold A or X. Plating stops one hit every 9 s. Slow, hard to miss'] },
  { id: 'symbol', name: 'SYMBOL OF COURAGE', color: '#ffd84a', boost: 1.15, size: 1.1,
    swing: punch({ cd: 1.4, reach: 2.8, wide: 0.7, push: 15, up: 5, crack: true, color: 0xfff0a0 }), shot: { do: 'dash', cd: 5, speed: 20, time: 0.4, lift: 0.5, reach: 1.1, wounds: 1, push: 9, up: 5, color: 0xffe070 },
    special: { do: 'cone', cd: 30, hold: 2.4, reach: 11, wide: 0.8, wounds: 2, push: 26, up: 11, quake: 2.2, crack: true, color: 0xffe880, sound: 'boom', tired: 6 },
    trick: { name: 'Smile Anyway', slot: 0, when: 'hurt', need: 2, add: { reach: 4.5, push: 24, up: 8, wounds: 2, color: 0xffd84a, sound: 'boom' } },
    moves: ['COURAGE PUNCH: grip and punch. Badly hurt, it hits twice as hard', 'HERO LEAP: trigger, up and forward', 'BEYOND THE LIMIT: hold A or X, an 11 metre smash. Then 6 s worn out'] },
  { id: 'wanderer', name: 'THREE-BLADE WANDERER', color: '#6adf8a', boost: 1.05,
    swing: cut({ cd: 0.8, reach: 2, wide: 0.4, color: 0xa0ffb8, edge: 0xffffff }), shot: bolt({ cd: 2.8, look: 'wave', size: 0.45, speed: 27, range: 28, color: 0x90ffb0, carve: true, sound: 'cut' }),
    special: { do: 'dash', cd: 20, hold: 1.2, speed: 24, time: 0.4, reach: 1.6, wounds: 2, push: 5, up: 6, color: 0x60ff90, carve: true },
    trick: { name: 'Third Blade', slot: 0, when: 'third', need: 3, add: { wounds: 2, reach: 2.5, arcs: 3, cd: 0.8 } },
    moves: ['TWIN CUTS: grip and swing, very fast. Every third one is three cuts', 'FLYING CUT: trigger, cuts blocks too', 'THREE BLADES AS ONE: hold A or X, straight through everybody ahead'] },
  { id: 'storm', name: 'STORM HEIR', color: '#9a8aff', boost: 1.15,
    swing: cut({ cd: 1.1, reach: 2.1, slow: 0.8, chain: 3, color: 0xa0b0ff, edge: 0xffffff, sound: 'spark' }), shot: bolt({ cd: 4, look: 'flame', speed: 17, range: 24, size: 0.3, blast: 1.9, push: 6, up: 4, color: 0xff7020, fire: true, sound: 'fire' }),
    special: { do: 'dash', cd: 20, hold: 1.5, speed: 23, time: 0.55, reach: 1.1, wounds: 2, push: 4, up: 4, color: 0x90a0ff, spark: true, sound: 'spark' },
    moves: ['STORM BLADE: grip and swing, numbs them, and jumps to whoever is near', 'GREAT FLAME: trigger, a fireball', 'THUNDER HAND: hold A or X, then you race ahead with lightning in your fist'] },
  { id: 'burner', name: 'BURNER CYBORG', color: '#ffb030', boost: 1.1,
    swing: punch({ cd: 1.1, push: 12, up: 4, color: 0xffa040, fire: true }), shot: { do: 'cone', cd: 3.2, reach: 6, wide: 0.88, wounds: 1, push: 4, up: 2, recoil: 7, color: 0xff8020, fire: true, sound: 'fire' },
    special: { do: 'beam', cd: 24, hold: 1.8, reach: 32, size: 0.55, time: 0.9, wounds: 2, push: 12, up: 4, crack: true, color: 0xffa030, sound: 'beam' },
    moves: ['ROCKET PUNCH: grip and punch', 'INCINERATE: trigger, fire from your palm. Aim it down and it lifts you', 'CORE CANNON: hold A or X, a beam 32 metres long. 24 seconds to load'] },
  { id: 'prince', name: 'PROUD VEGETABLE', color: '#70a0ff', boost: 1.15,
    swing: punch({ cd: 1, push: 10, up: 4, color: 0x90c0ff }), shot: bolt({ cd: 2.3, look: 'ball', n: 3, fan: 0.09, speed: 30, range: 34, size: 0.1, blast: 0.6, push: 3, up: 2, color: 0x80d0ff, sound: 'ki' }),
    special: { do: 'beam', cd: 27, hold: 2, reach: 30, size: 0.8, time: 1, wounds: 2, push: 14, up: 5, crack: true, color: 0xffe860, sound: 'beam', tired: 2 },
    trick: { name: 'Untouched', slot: 1, when: 'whole', add: { n: 5, fan: 0.08, color: 0xffe860 } },
    moves: ['ROYAL FIST: grip and punch.   VOLLEY: trigger, three balls of energy', 'Not a scratch on him? Then it is five. He is a prince, not a vegetable', 'LAST LIGHT: hold A or X, the widest beam there is'] },
  { id: 'wheel', name: 'THE EIGHT-SPOKED ONE', color: '#e8e0c8', boost: 0.85, size: 1.35, adapt: 2,
    swing: cut({ cd: 1.5, reach: 2.7, wide: 0.3, push: 7, up: 3, color: 0xfff4d0, edge: 0xffd060 }), shot: { do: 'spikes', cd: 6, range: 9, reach: 2.2, wounds: 1, push: 5, up: 7, rock: true, color: 0x8a7a60, sound: 'boom' },
    special: { do: 'mend', cd: 25, hold: 1.5, color: 0xffe090 },
    trick: { name: 'Turned Against You', slot: 0, when: 'adapted', add: { wounds: 2, reach: 3.2, color: 0xffe090, edge: 0xffffff } },
    moves: ['ARM BLADE: grip and swing.   STOMP: trigger, the ground bursts open', 'ADAPT: after two hits by one fighter, theirs stop, and your blade cuts deeper', 'TURN OF THE WHEEL: hold A or X, a wound closes. Big, and slow'] },
];
export const KIT = 20;                                        // message kinds 20-22: swing, shot, special. r: hand | number << 1 | in its mode << 6 | how a cut is tilted << 7 | with its trick << 11
export const SLOTS = ['swing', 'shot', 'special'];
export const indexOf = (id) => ROSTER.findIndex((f) => f.id === id);
// The extra number at the end of a pose (js/remote.js): 1024 | which | doing << 5
export const CHARGING = 1, MODE = 2, TIRED = 3, GUARD = 4;
export const packKit = (i, doing) => 1024 | i | doing << 5;
export const readKit = (n) => (n >= 1024 && (n & 31) < ROSTER.length ? { i: n & 31, doing: (n >> 5) & 7 } : null);
// What someone wears: the first eight fighters (each with its own file) come after the roster in the same number. The ninja and the two with a
// stand also use this place for what they're doing (packNinja: under 512, packStand: 512-1023), and that says who they are just as well.
const FIRST = ['strongest', 'king', 'onehit', 'saiyan', 'simian', 'ninja', 'toll', 'jest'];
export const packWear = (id) => (FIRST.includes(id) ? packKit(ROSTER.length + FIRST.indexOf(id), 0) : 0);
export const readWear = (n) => { if (n > 0 && n < 1024) n = packWear(n < 512 ? 'ninja' : n & 1 ? 'jest' : 'toll');
  const i = n & 31, id = n < 1024 ? null : ROSTER[i]?.id ?? FIRST[i - ROSTER.length]; return id ? { i, id, doing: ROSTER[i] ? (n >> 5) & 7 : 0 } : null; };
export const sizeOf = (k) => (!k ? 1 : (k.doing === MODE && ROSTER[k.i].special.size) || ROSTER[k.i].size || 1);
export const TRICK = 2048;
export const moveOf = (i, slot, on, trick = false) => { const f = ROSTER[i], m = (on && slot < 2 && f.special[SLOTS[slot]]) || f[SLOTS[slot]]; return trick && f.trick?.slot === slot ? { ...m, ...f.trick.add } : m; };
// The shortest time between two of these (ms), for the host; with some slack
export const gapOf = (r, slot) => { const i = (r >> 1) & 31, f = ROSTER[i]; return f ? moveOf(i, slot, (r >> 6) & 1).cd / (f.special.haste ?? 1) * 700 : Infinity; };
