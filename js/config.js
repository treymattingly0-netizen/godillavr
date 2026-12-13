// All tuning values for movement and the player model live here.
// Distances are in meters, speeds in m/s.
export const CONFIG = {
  gravity: -9.8,

  // Body. The torso is the part that rests on the ground; it hangs below the head.
  headRadius: 0.14,
  torsoRadius: 0.30,
  torsoOffset: 0.50,        // torso center is this far below the head
  shoulderWidth: 0.24,      // half distance between shoulders
  shoulderDrop: 0.12,       // shoulders sit this far below the top of the torso sphere

  // Hands
  handRadius: 0.07,
  maxArmLength: 1.05,       // hand can never be farther than this from the head
  releaseSkin: 0.008,       // how far a stuck hand must pull away from a surface to let go

  // Launch (Gorilla-style "fling")
  velocityWindow: 0.075,    // seconds of body motion averaged to get launch velocity
  jumpMultiplier: 1.15,     // boost applied when you let go
  minBoostSpeed: 1.0,       // below this speed no boost is applied
  maxJumpSpeed: 7.0,        // launch speed cap

  // Ground
  groundFriction: 6.0,      // how quickly you stop sliding when the torso is on the ground
  maxFallSpeed: 25,
  killY: -30,               // respawn below this height

  spawn: [0, 0.2, 0],
  snapTurnDegrees: 45,
};
