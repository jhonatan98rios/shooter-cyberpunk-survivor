// Taking cover behind cars. Units: metres, seconds, radians.

export const COVER = {
  // The player gets up to aim over a car right in front of him (player/stance.ts)
  rise: {
    reach: 1.5, // m from his eye along his view
    margin: 0.25, // m below his crouched eye where the line starts: a view that only just clears the bonnet counts as blocked
  },
  // An enemy with a car in his own way (enemies/reposition.ts)
  reposition: {
    reach: 1.5, // m from him to the bodywork: closer, that car is his problem; farther, he shoots at it
    checkEvery: 0.2, // s between two looks at his line of fire
    gap: 0.65, // m between the bodywork and a place next to it
    step: 0.7, // m between two places along a side
    sway: 0.35, // m he may end up to either side of a place: the line has to be clear from there too
    around: 4, // m added to the way to a place on another side of the car
    settle: 5, // s he stays there before he moves as usual again. One of a car's crew stays as long as it hides him
    carSpeed: 2, // m/s: he does not follow a car faster than this. A crew gets out while theirs still rolls
    timeout: 4, // s to get there; after that he looks for another
    advance: 1.5, // s he walks at the target when there is no good place
  },
} as const;
