// Car dynamics: a deliberately arcade bicycle model. Velocity is
// split into forward and lateral parts each step; grip bleeds the
// lateral part away, and holding the handbrake drops that grip so
// the tail steps out into a drift the player can hold and catch.
// Grass is slow and slippery; the road edge scrapes speed off.

import { PHYS, ROAD_HALF } from './config.js';
import { nearestIndex, roadAt } from './track.js';

/** A fresh car state at (x, y) facing `angle` (radians, 0 = east). */
export function createCar(x, y, angle) {
  return {
    x, y, angle,
    vx: 0, vy: 0,
    steer: 0, // current steering angle, eased toward the input
    speed: 0, // forward speed px/s (signed)
    lateralSpeed: 0, // sideways slide px/s — the drift readout
    drifting: false,
    onRoad: true,
    sample: 0, // nearest centreline index (the world's progress anchor)
    lateral: 0,
    wheelSpin: 0,
    scrape: 0, // seconds of wall/kerb scrape left to show
  };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/**
 * Advance one car by dt. `input` is { throttle, brake, steer, drift }
 * with steer in -1 (left) .. 1 (right) in screen terms (y down, angle
 * 0 = east, so a positive steer increases the heading angle and turns
 * the nose clockwise — toward the bottom of the screen when facing
 * east, i.e. to the car's right).
 * Returns events: { driftStarted, scrape } for sound and particles.
 */
export function stepCar(car, input, dt, track) {
  const events = { driftStarted: false, scrape: false };
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);

  // Split velocity into the car's own axes.
  let fwd = car.vx * cos + car.vy * sin;
  let lat = -car.vx * sin + car.vy * cos;

  // Steering: less lock at speed so the car stays catchable.
  const speedFrac = clamp(Math.abs(fwd) / PHYS.topSpeed, 0, 1);
  const lock = PHYS.steerMax * (1 - (1 - PHYS.steerFade) * speedFrac);
  const targetSteer = clamp(input.steer, -1, 1) * lock;
  const steerRate = 9 * dt;
  car.steer += clamp(targetSteer - car.steer, -steerRate, steerRate);

  // Yaw from the bicycle model; a drifting car yaws harder.
  const gripNow = car.onRoad ? 1 : PHYS.grassGrip;
  const yawGain = input.drift && Math.abs(fwd) > 60 ? 1.35 : 1;
  if (Math.abs(fwd) > 4) {
    car.angle += (fwd / PHYS.wheelbase) * Math.tan(car.steer) * dt * yawGain;
  }

  // Engine, brake and reverse.
  if (input.throttle > 0) fwd += PHYS.engine * input.throttle * dt;
  if (input.brake > 0) {
    if (fwd > 8) fwd -= PHYS.brake * input.brake * dt;
    else fwd = Math.max(fwd - PHYS.engine * 0.5 * input.brake * dt, -PHYS.reverseMax);
  }
  if (input.drift) fwd -= fwd * 0.55 * dt; // handbrake scrubs speed

  // Drag: air (quadratic), rolling, and the grass bog-down.
  fwd -= fwd * Math.abs(fwd) * (PHYS.drag / PHYS.topSpeed) * dt;
  fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), PHYS.rolling * dt);
  if (!car.onRoad) fwd -= fwd * PHYS.grassDrag * dt;

  // Grip: kill lateral velocity. The handbrake (or grass) lets it live.
  const wasDrifting = car.drifting;
  let grip = PHYS.grip * gripNow;
  if (input.drift && Math.abs(fwd) > 60) grip = PHYS.driftGrip;
  lat *= Math.exp(-grip * dt);
  car.drifting = Math.abs(lat) > 55 && Math.abs(fwd) > 90;
  if (car.drifting && !wasDrifting) events.driftStarted = true;

  // Recompose velocity in the (possibly new) heading frame.
  const cos2 = Math.cos(car.angle);
  const sin2 = Math.sin(car.angle);
  car.vx = fwd * cos2 - lat * sin2;
  car.vy = fwd * sin2 + lat * cos2;
  car.speed = fwd;
  car.lateralSpeed = lat;
  car.wheelSpin += fwd * dt;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Where are we on the road now?
  car.sample = nearestIndex(track, car.x, car.y, car.sample);
  const road = roadAt(track, car.sample, car.x, car.y);
  car.lateral = road.lateral;
  car.onRoad = road.onRoad;

  // The outer wall: a soft barrier a car-length past the kerb. Hitting
  // it scrubs speed and throws sparks instead of bouncing wildly.
  const wall = ROAD_HALF + 46;
  if (Math.abs(road.lateral) > wall) {
    const s = track.samples[car.sample];
    const push = (Math.abs(road.lateral) - wall) * Math.sign(road.lateral);
    car.x += s.ty * push;
    car.y -= s.tx * push;
    car.vx *= 0.72;
    car.vy *= 0.72;
    if (car.scrape <= 0) events.scrape = true;
    car.scrape = 0.25;
  }
  if (car.scrape > 0) car.scrape -= dt;
  return events;
}

/** Gentle car-to-car shove so the pack jostles instead of overlapping. */
export function resolveCarCollisions(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 30;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.4; a.vy += ny * rel * 0.4;
          b.vx -= nx * rel * 0.4; b.vy -= ny * rel * 0.4;
        }
      }
    }
  }
}
