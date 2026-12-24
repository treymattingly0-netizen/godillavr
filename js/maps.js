// Every map that can be voted for in the lobby (js/rounds.js). For now there's one: the field that js/main.js builds.
// spawns: [x, z] where people start and come back, away from the blocks.
// view: where the picture on the lobby's screen is taken: [from, looking at], each [x, y, z].
// A second map needs its own part of the world (see `hall` in js/world.js for how the lobby has one) and an entry here;
// the screens in the lobby (one per map, up to four) and the board take it from this list.
export const MAPS = [
  { id: 'field', name: 'THE FIELD', about: 'Open grass with blocks to climb', view: [[5.5, 3.6, 4.5], [-0.3, 0.9, -5]], spawns: [[0, 1.5], [8, 5], [-8, 5], [0, 9], [12, -9], [-12, -8], [-3, -15], [6, -16], [14, 1], [-13, 3]] },
];
