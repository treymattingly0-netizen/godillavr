// The time that attacks and effects go by. It's the real time, except that it stands still while Midnight Toll
// has stopped it (js/stands.js), and goes on from there afterwards. (Rounds, the network and voices use the real time.)
let lost = 0, since = null;
export const clock = () => (since ?? performance.now()) - lost;
export const stopped = () => since !== null;
export function stopClock(on) {
  if (on === (since !== null)) return;
  if (on) since = performance.now(); else { lost += performance.now() - since; since = null; }
}
