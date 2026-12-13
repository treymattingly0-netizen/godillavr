// All tuning values for movement and the player model live here.
// Distances are in meters, speeds in m/s.
export const CONFIG = {
  gravity: -9.8,

  // Body. The torso is the part that rests on the ground; it hangs below the head.
  headRadius: 0.11,
  torsoRadius: 0.20,
  torsoOffset: 0.36,        // torso center is this far below the head
  torsoBack: 0.14,          // and this far behind it, so you can see the ground below you
  shoulderWidth: 0.15,      // half distance between shoulders
  shoulderDrop: 0.07,       // shoulders sit this far below the top of the torso sphere

  // Hands
  handRadius: 0.055,
  maxArmLength: 0.95,       // hand can never be farther than this from the head

  // Fling on release (like Gorilla Tag): letting go multiplies your recent speed
  velocityWindow: 0.05,     // seconds of motion averaged for the launch
  jumpMultiplier: 1.1,      // boost each time your hands leave a surface
  minBoostSpeed: 1.0,       // no boost below this speed
  maxJumpSpeed: 6.5,        // launch speed cap
  maxSpeed: 8.0,            // overall speed cap

  // Ground
  groundFriction: 2.0,      // how quickly you stop sliding when the torso is on the ground
  maxFallSpeed: 25,
  killY: -30,               // respawn below this height

  spawn: [0, 0.2, 0],
  snapTurnDegrees: 45,
};
