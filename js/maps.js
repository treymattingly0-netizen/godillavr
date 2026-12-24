// Every map that can be voted for in the lobby (js/rounds.js). For now there's one: the field that js/main.js builds.
// spawns: [x, z] where people start and come back, away from the blocks.
// A second map needs its own part of the world (see `hall` in js/world.js for how the lobby has one) and an entry here;
// the vote, the computer and the board take it from this list.
export const MAPS = [
  { id: 'field', name: 'THE FIELD', spawns: [[0, 1.5], [8, 5], [-8, 5], [0, 9], [12, -9], [-12, -8], [-3, -15], [6, -16], [14, 1], [-13, 3]] },
];
