// The three car classes. Each is a different machine, not a paint
// job: a silhouette you can tell apart at a glance (render.js draws
// a long dart, a wide-wing grip car and a boxy bruiser) and a stat
// trade-off you can feel (physics.js and ai.js read these numbers).
// No class is simply best — the dart wins straights, the wing car
// wins corners, the bruiser wins launches and shoving matches.

/**
 * Class stats multiply the base PHYS tuning:
 * - topSpeed: fraction of PHYS.topSpeed the car can reach
 * - grip: fraction of PHYS.grip (how hard lateral slide is killed)
 * - engine: fraction of PHYS.engine (launch and pull out of corners)
 * - mass: collision weight in resolveCarCollisions (heavier shoves)
 * - driftGrip: lateral kill while handbraking (lower = slides longer)
 */
export const CAR_CLASSES = [
  {
    id: 'dart',
    name: 'SLIM DART',
    tagline: 'Fastest in a straight line, nervous in corners',
    topSpeed: 1.09,
    grip: 0.84,
    engine: 1.0,
    mass: 0.85,
    driftGrip: 1.35,
    bars: { speed: 5, grip: 2, accel: 3 },
  },
  {
    id: 'wing',
    name: 'WIDE WING',
    tagline: 'Planted through bends, gives away top speed',
    topSpeed: 0.96,
    grip: 1.22,
    engine: 0.94,
    mass: 1.0,
    driftGrip: 2.1,
    bars: { speed: 3, grip: 5, accel: 3 },
  },
  {
    id: 'bruiser',
    name: 'HEAVY BRUISER',
    tagline: 'Launches hardest, shrugs off contact, heavy tail',
    topSpeed: 0.93,
    grip: 0.98,
    engine: 1.18,
    mass: 1.35,
    driftGrip: 1.6,
    bars: { speed: 2, grip: 3, accel: 5 },
  },
];

/** Look a class up by id; unknown ids fall back to the wing car. */
export function classById(id) {
  return CAR_CLASSES.find((c) => c.id === id) || CAR_CLASSES[1];
}

/** The class at a selection index, wrapping both ways. */
export function classAt(index) {
  const n = CAR_CLASSES.length;
  return CAR_CLASSES[((index % n) + n) % n];
}
