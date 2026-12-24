import { POLICE_CAR, POLICE_RANGER, type CarType } from "./cars";

// Police who arrive by car (game/patrols.ts): it comes down the player's road, throws itself across it with its right
// side towards him, and the crew gets out on the far side and shoots from behind it. Units: metres, seconds, radians.

// posts: m along the car, from its middle to the front, where each of the crew stands. They stay clear of the cabin,
// which is too tall to shoot over.
export type PatrolCar = { type: CarType; fromStar: number; posts: readonly [number, number, number] };

export const PATROL = {
  // the last one the player has enough stars for comes
  cars: [
    { type: POLICE_CAR, fromStar: 2, posts: [2, 1.1, -2] },
    { type: POLICE_RANGER, fromStar: 4, posts: [1.8, -1.3, -2.3] },
  ] as readonly PatrolCar[],
  crew: 3, // they come on top of the star's limit (threat.ts); nobody else comes until the street is below it again
  every: [30, 40], // s between two cars, random between
  retry: 3, // s until the next try when there was no good place to come from
  maxNear: 2, // no new car while this many whole ones are around the player
  pool: 5, // cars of one type on the map at the same time, wrecks included
  goneDistance: 70, // m from the player, out of his sight: a car that did its job, or its wreck, is taken away

  // Where it comes from, on the player's road
  from: { ahead: [115, 150, 190], behind: [70, 100, 140] }, // m from him, tried in this order; ahead is far, he could see it
  endMargin: 8, // m kept from the end of the road
  laneInset: 5.5, // m from the kerb to the middle of the car: clear of the parked ones

  // Driving
  cruise: 19, // m/s
  lookAhead: 14, // m in front of it: the point of its lane it steers at
  swerveAt: 30, // m to the player along the road where it pulls the handbrake; it stops about 17 m from him
  blockedAt: 16, // m to a car in its lane: it swerves there instead
  stuck: { speed: 2, time: 0.7 }, // slower than this for this long on the way: it stops where it is
  spin: { rate: 2.6, gain: 6 }, // rad/s it turns at with the handbrake, and how sharply that ends (1/s)
  stopSpeed: 1.2, // m/s: slow enough to get out
  swerveMax: 3, // s: out they get, whatever the angle

  // Getting out
  doorAlong: 0.4, // m from the middle of the car to the front and rear doors: they appear next to the cabin
  doorTime: 0.35, // s between two of them
  postGap: 0.65, // m between the bodywork and the one behind it
  flankAngle: 0.35, // rad the player may get around the car, past its nose or tail, before they leave it
  hiddenTime: 4, // s without seeing the player before they come out
} as const;
