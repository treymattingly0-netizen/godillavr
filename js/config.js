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
  releaseSkin: 0.004,       // a hand counts as off a surface once it is this far from it
  groundNormalY: 0.6,       // surfaces facing up less than this count as walls
  wallSlideSpeed: 0.5,      // a hand resting on a wall slips down at this speed (0 = hangs forever)

  // Launch (Gorilla-style "fling")
  velocityWindow: 0.1,      // seconds of body motion averaged to get launch velocity
  jumpMultiplier: 1.15,     // boost applied when you let go
  minBoostSpeed: 1.0,       // below this speed no boost is applied
  maxJumpSpeed: 7.0,        // launch speed cap

  // Ground
  groundFriction: 2.0,      // how quickly you stop sliding when the torso is on the ground
  maxFallSpeed: 25,
  killY: -30,               // respawn below this height

  spawn: [0, 0.2, 0],
  snapTurnDegrees: 45,
};
