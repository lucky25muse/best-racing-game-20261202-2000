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
 * The circuit's control points, in world pixels (the world is about
 * 2600x1900). The shape is a serpent: a long start/finish straight
 * along the bottom, a fast uphill sweep on the right, a tight hairpin
 * at the top-left, a left-right chicane across the middle and a
 * downhill esses back to the line. track.js splines through these.
 */
export const TRACK_POINTS = [
  [1050, 1580], // start/finish line (bottom straight, heading east)
  [1600, 1580],
  [2000, 1500],
  [2350, 1250], // fast right-hand sweep up
  [2450, 900],
  [2320, 580],
  [2000, 400], // crest, bending left
  [1600, 340],
  [1250, 400], // into the chicane
  [1090, 510], // chicane left
  [1210, 640], // chicane right
  [1050, 670],
  [750, 575], // westbound toward the hairpin
  [555, 520],
  [400, 530], // hairpin north leg
  [325, 620], // the hairpin apex (west)
  [415, 730], // hairpin south leg, heading east
  [640, 780],
  [910, 800],
  [995, 935], // esses descent
  [845, 1125],
  [960, 1300],
  [830, 1430], // final corner, opening onto the straight
  [830, 1580],
];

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
 * The field. The player drives car 0 (vermilion). Each AI car has its
 * own paint, silhouette stripe and pace: `pace` scales its target
 * speed, `nerve` how late it brakes, `line` its preferred lateral
 * offset on the racing line (-1..1 of the road half-width).
 */
export const CARS = [
  { name: 'YOU', color: '#e6392b', accent: '#ffd23f', pace: 1.0, nerve: 1.0, line: 0 },
  { name: 'VEX', color: '#2b6fe6', accent: '#eaf2ff', pace: 0.985, nerve: 1.02, line: -0.35 },
  { name: 'MIRA', color: '#8e44ec', accent: '#ffe3f4', pace: 0.975, nerve: 0.97, line: 0.3 },
  { name: 'KODA', color: '#12b76a', accent: '#0b2e1f', pace: 0.965, nerve: 1.05, line: -0.15 },
  { name: 'SOL', color: '#f5a623', accent: '#3a2403', pace: 0.955, nerve: 0.94, line: 0.45 },
  { name: 'RUE', color: '#e8e8ec', accent: '#22242c', pace: 0.945, nerve: 1.0, line: -0.5 },
];

/** Grid slots: two columns behind the line, player starts P4. */
export const GRID_ORDER = [1, 2, 3, 0, 4, 5];
