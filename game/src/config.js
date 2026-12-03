// Apex Serpent GP — shared constants: the view, the race format, the
// physics tuning and the six-car field. Everything here is a plain
// number or roster entry; track.js, physics.js, ai.js and render.js
// read from this file so the whole game tunes in one place.

/** Logical view size in CSS pixels; the canvas scales to the window. */
export const VIEW = { width: 1280, height: 800 };

/** Fixed simulation step (seconds) and the longest frame we catch up on. */
export const STEP = 1 / 60;
export const MAX_FRAME = 0.25;

/** Race format: three laps, six cars, standing start. */
export const LAPS = 3;
export const COUNTDOWN = 3.4; // seconds of lights before GO
export const BEST_KEY = 'apex-serpent-best-lap';

/**
 * Circuit shapes live in tracks.js (two circuits, day and night).
 * TRACK_POINTS stays as the Serpent's points for any older reader.
 */
export { SERPENT_POINTS as TRACK_POINTS } from './tracks.js';

/** Half the road's width in pixels; kerbs sit just outside this. */
export const ROAD_HALF = 58;

/**
 * Car physics tuning. Speeds are world px/s; the HUD converts to km/h
 * with KMH_PER_PX so the readout feels like a real grand prix car.
 */
export const PHYS = {
  engine: 340, // forward acceleration at full throttle
  brake: 520,
  reverseMax: 120,
  drag: 0.42, // quadratic-ish air drag factor
  rolling: 26, // constant rolling resistance
  grassDrag: 2.6, // extra drag multiplier off the road
  grassGrip: 0.55, // grip multiplier off the road
  grip: 7.2, // lateral velocity kill rate (1/s) on tarmac
  driftGrip: 1.7, // lateral kill rate while the handbrake is held
  steerMax: 0.62, // max steering angle (radians) at low speed
  steerFade: 0.45, // steering left at top speed (fraction)
  wheelbase: 34,
  topSpeed: 560,
};

export const KMH_PER_PX = 0.62;

/**
 * The field. The player drives car 0 (vermilion) in whichever class
 * they picked on the title screen; each AI car has its own paint,
 * pace and a fixed class, so every race mixes all three silhouettes.
 * `pace` scales its target speed, `nerve` how late it brakes, `line`
 * its preferred lateral offset on the racing line (-1..1).
 */
export const CARS = [
  { name: 'YOU', color: '#e6392b', accent: '#ffd23f', pace: 1.0, nerve: 1.0, line: 0, classId: 'wing' },
  { name: 'VEX', color: '#2b6fe6', accent: '#eaf2ff', pace: 0.985, nerve: 1.02, line: -0.35, classId: 'dart' },
  { name: 'MIRA', color: '#8e44ec', accent: '#ffe3f4', pace: 0.975, nerve: 0.97, line: 0.3, classId: 'wing' },
  { name: 'KODA', color: '#12b76a', accent: '#0b2e1f', pace: 0.965, nerve: 1.05, line: -0.15, classId: 'bruiser' },
  { name: 'SOL', color: '#f5a623', accent: '#3a2403', pace: 0.955, nerve: 0.94, line: 0.45, classId: 'dart' },
  { name: 'RUE', color: '#e8e8ec', accent: '#22242c', pace: 0.945, nerve: 1.0, line: -0.5, classId: 'bruiser' },
];

/** Grid slots: two columns behind the line, player starts P4. */
export const GRID_ORDER = [1, 2, 3, 0, 4, 5];
