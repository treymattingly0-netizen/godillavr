// All tuning values for movement and the player model live here.
// Distances are in meters, speeds in m/s.
export const CONFIG = {
  version: '261222.0501.a8fc', // set by tools/stamp.py, shown on the computer screen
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

  // Hollow Purple (js/purple.js), a limited-time power.
  purple: {
    until: '2026-12-30T08:00:00Z', // switches itself off then (set a later date to bring it back)
    chargeTime: 0.7,        // seconds holding a trigger to fill a blue / red orb
    mergeDistance: 0.28,    // bring your hands this close to merge them
    mergeTime: 0.8,         // seconds until the purple orb is ready
    pushSpeed: 1.3,         // push your hands forward this fast to fire
    cooldown: 8,            // seconds before you can charge again
    speed: 14, flyTime: 3, radius: 0.7,
    knockSpeed: 8, knockUp: 6.5, // how hard it throws whoever it hits
  },
};
