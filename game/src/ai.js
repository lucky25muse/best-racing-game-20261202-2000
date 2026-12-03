// The AI drivers. Each one chases a point on the racing line a
// speed-scaled distance ahead, brakes for the hardest bend it can
// see coming (later with more `nerve`), and carries a personal
// lateral offset so the field strings out instead of queuing. A mild
// rubber band keeps the pack honest: cars far behind gain a little
// pace, cars far ahead lose a little — the race stays a race.

import { PHYS, ROAD_HALF } from './config.js';
import { maxCurveAhead, pointAhead } from './track.js';
import { classStats } from './physics.js';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * The corner speed the road allows: the sharper the bend ahead, the
 * slower the target. Curvature here is radians of heading change
 * over ~48 px of road, so 0.02 is a fast sweep and 0.16 the hairpin.
 */
export function cornerSpeed(curve, car) {
  const stats = car ? classStats(car) : { topSpeed: 1, grip: 1 };
  const top = PHYS.topSpeed * stats.topSpeed;
  const c = Math.abs(curve);
  if (c < 0.015) return top;
  // Grip buys corner speed: the wing car carries bends the dart
  // must brake for, which is how the classes stay in one race.
  return clamp((150 + 190 / (c * 22)) * (0.82 + 0.18 * stats.grip), 115, top);
}

/**
 * Produce one AI car's input for this step. `state` carries the car's
 * roster entry and its race progress; `leaderProgress` feeds the
 * rubber band; `rivals` lets it lift off instead of rear-ending.
 */
export function driveAI(car, roster, track, leaderProgress, rivals) {
  const lookahead = 90 + Math.abs(car.speed) * 0.55;
  let offset = roster.line * ROAD_HALF * 0.85;
  // Overtaking: a rival dead ahead is a reason to change lanes,
  // not just to lift. Swing to whichever side has room so battles
  // go side by side instead of forming a queue.
  for (const r of rivals) {
    if (r === car) continue;
    const dx = r.x - car.x;
    const dy = r.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 6 && ahead < 110 && Math.abs(side) < 26 && car.speed > r.speed - 12) {
      offset += (car.lateral >= r.lateral ? 30 : -30);
    }
  }
  offset = clamp(offset, -ROAD_HALF * 0.72, ROAD_HALF * 0.72);
  const target = pointAhead(track, car.sample, lookahead, offset);
  // Blend toward the spline's apex line through the bend itself.
  const linePoint = track.line[target.index];
  const tx = linePoint.x + (target.x - linePoint.x) * 0.35;
  const ty = linePoint.y + (target.y - linePoint.y) * 0.35;

  const want = Math.atan2(ty - car.y, tx - car.x);
  const err = angleWrap(want - car.angle);
  const steer = clamp(err * 1.9, -1, 1);

  // Brake for the worst bend in the braking zone; nerve moves the zone.
  const brakeZone = (170 + Math.abs(car.speed) * 0.85) * roster.nerve;
  const worst = maxCurveAhead(track, car.sample, brakeZone);
  let targetSpeed = cornerSpeed(worst, car) * roster.pace;

  // Rubber band: +-7% pace by distance to the leader, fading near it.
  const gap = leaderProgress - car.progress;
  const band = clamp(gap / 2600, -1, 1) * 0.055;
  targetSpeed *= 1 + band;

  // Lift off rather than drive through the car ahead.
  for (const r of rivals) {
    if (r === car) continue;
    const dx = r.x - car.x;
    const dy = r.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = Math.abs(-dx * Math.sin(car.angle) + dy * Math.cos(car.angle));
    if (ahead > 0 && ahead < 64 && side < 20 && car.speed > r.speed) {
      targetSpeed = Math.min(targetSpeed, r.speed * 0.98);
    }
  }

  const throttle = car.speed < targetSpeed - 6 ? 1 : 0;
  const brake = car.speed > targetSpeed + 26 ? clamp((car.speed - targetSpeed) / 130, 0.3, 1) : 0;
  // The AI drifts the hairpin when it arrives too hot — style points.
  const drift = worst > 0.11 && car.speed > targetSpeed + 40;
  return { throttle, brake, steer, drift };
}
