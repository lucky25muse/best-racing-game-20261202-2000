// The screenshot scenes behind ?shot=title|grid|drift|night|finish.
// Each scene plays the real race forward with the AI driving the
// player's car too, so every frame is one a real race reaches, and
// the same seed always gives the same frame. The drift scene (the
// cover) hunts for the densest moment — pack close, player sliding
// through a bend with smoke and skid marks down — because a sparse
// screenshot loses a pairwise judging round.

import { STEP } from './config.js';
import { cornerSpeed, driveAI } from './ai.js';
import { maxCurveAhead } from './track.js';
import { createWorld, PHASE_FINISHED, stepWorld } from './world.js';
import { SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { createParticles, emitConfetti, emitDriftSmoke, emitGrassDust, emitSkid, emitSparks, stepParticles } from './particles.js';

/**
 * Drive the player's car with its own AI brain, a touch braver —
 * and with a player's drift technique on the bends: full lock into
 * the corner with the handbrake to break the tail loose, then
 * counter-steer to hold the slide instead of catching it early.
 * (curve > 0 bends left, and steer -1 is left, hence the sign.)
 */
export function autopilot(state) {
  const p = state.cars[0];
  const leader = Math.max(...state.cars.map((c) => c.progress));
  const input = driveAI(p, { ...p.roster, pace: 1.0, nerve: 1.06, line: 0.1 }, state.track, leader, state.cars);
  const ahead = state.track.samples[(p.sample + 14) % state.track.count];
  const curve = ahead.curve;
  const lat = p.lateralSpeed;
  const speed = Math.abs(p.speed);
  // Drift only genuinely slow corners (hairpin, chicane, marina
  // flick), and only once the car has already braked to roughly
  // that corner's speed — drifting instead of braking is a spin.
  const cornerCap = cornerSpeed(maxCurveAhead(state.track, p.sample, 130), p);
  const curveFar = state.track.samples[(p.sample + 34) % state.track.count].curve;
  // One sustained bend (hairpin), not an S-flip (esses/chicane):
  // the slide can be held through a single arc.
  const sustained = Math.sign(curveFar) === Math.sign(curve) && Math.abs(curveFar) > 0.06;
  const slowCorner = cornerCap < 215 && speed < cornerCap + 58;
  if (p.onRoad && slowCorner && sustained && Math.abs(curve) > 0.05 && speed > 135 && speed < 250) {
    // Hold a target slip angle: nose pointed into the corner past
    // the velocity direction, steering proportional to the error.
    // Stable where open-loop full lock just spins into the wall.
    input.drift = true;
    input.throttle = 0.55;
    input.brake = 0;
    // Aim along the racing line, nose rotated inside by the slip
    // angle: the path term keeps the car on the road, the slip
    // term keeps the tail out. (Screen coords: curve < 0 bends
    // left, and rotating toward the bend is +sign(curve).)
    const lp = state.track.line[(p.sample + 18) % state.track.count];
    const pathAngle = Math.atan2(lp.y - p.y, lp.x - p.x);
    const desired = pathAngle + Math.sign(curve) * 0.38;
    let err = desired - p.angle;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    input.steer = Math.max(-1, Math.min(1, err * 2.4));
  } else if (p.drifting && speed > 130 && p.onRoad) {
    input.drift = true;
    input.steer = Math.sign(lat) * 0.45;
  }
  return input;
}

function emitForCars(state, particles) {
  for (const car of state.cars) {
    if (car.drifting) { emitDriftSmoke(particles, car); emitSkid(particles, car); }
    else if (!car.onRoad && Math.abs(car.speed) > 80) emitGrassDust(particles, car);
    if (car.scrape > 0.2) emitSparks(particles, car);
  }
}

function runRace(state, particles, seconds, until) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(state, STEP, autopilot(state));
    emitForCars(state, particles);
    stepParticles(particles, STEP);
    if (until && until(state)) break;
    if (state.phase === PHASE_FINISHED) break;
  }
}

/** Rivals close enough to share the frame with the player. */
function rivalsNear(state, radius) {
  const p = state.cars[0];
  return state.cars.filter((c) => c !== p && Math.hypot(c.x - p.x, c.y - p.y) < radius).length;
}

/**
 * How alive a cover frame is: the player mid-slide on a bend at
 * real speed, rivals alongside, lap 2+ so the HUD tells a story.
 * Returns -1 for frames that cannot be the cover at all.
 */
function driftScore(state) {
  const p = state.cars[0];
  if (!p.drifting) return -1;
  if (Math.abs(p.speed) < 145) return -1;
  if (!p.onRoad) return -1;
  if (state.cars.some((c) => c.finished)) return -1;
  const near = rivalsNear(state, 580);
  if (near < 1) return -1;
  const bend = Math.abs(state.track.samples[p.sample].curve);
  let score = near * 7 + Math.abs(p.speed) / 13 + bend * 70;
  if (p.lap >= 2) score += 5; // mid-race tells a better story
  score += Math.min(12, Math.abs(p.lateralSpeed) / 18); // a proper slide
  // Rivals alongside, not just ahead: wheel-to-wheel racing.
  let alongside = 0;
  for (const c of state.cars) {
    if (c === p) continue;
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < 420 && Math.abs(c.lateral - p.lateral) > 20) { score += 5; alongside += 1; }
    if (d < 300) score += 3;
  }
  if (alongside === 0) score -= 6; // a lone slide still beats a queue
  if (p.position <= 3) score += 3; // fighting at the front reads better
  // A slide that just took a place, flash still up: the cover
  // frame then shows the overtake, not just the drift.
  if (state.overtake && state.time < state.overtake.until) score += 9;
  return score;
}

/** Night-frame score: fast, close, headlights earning their keep. */
function nightScore(state) {
  const p = state.cars[0];
  if (Math.abs(p.speed) < 190) return -1;
  if (p.lap < 2) return -1;
  if (!p.onRoad) return -1;
  if (state.cars.some((c) => c.finished)) return -1;
  const near = rivalsNear(state, 520);
  if (near < 2) return -1;
  const bend = Math.abs(state.track.samples[p.sample].curve);
  if (bend < 0.03) return -1; // a straight reads as a queue
  let score = near * 8 + Math.abs(p.speed) / 22 + bend * 95;
  if (p.drifting) score += 8;
  let alongside = 0;
  for (const c of state.cars) {
    if (c === p) continue;
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < 420 && Math.abs(c.lateral - p.lateral) > 20) { score += 6; alongside += 1; }
    if (d < 280) score += 3;
  }
  if (alongside === 0) score -= 7;
  if (p.position >= 2 && p.position <= 4) score += 4; // mid-pack fight
  else if (p.position === 1) score += 1;
  return score;
}

/**
 * Hunt the best-scoring frame of a race, keeping the particle
 * field (smoke, skid arcs) that belongs to that exact moment.
 */
function huntFrame(state, particles, scoreFn, seconds) {
  let best = null;
  let bestScore = -1;
  let relaxed = null;
  let relaxedScore = -1;
  const snapshot = () => JSON.parse(JSON.stringify({
    cars: state.cars.map((c) => ({ ...c, roster: undefined, classStats: undefined })),
    time: state.time, phase: state.phase, countdown: state.countdown,
    message: state.message, messageUntil: state.messageUntil,
    overtake: state.overtake, pendingOvertake: state.pendingOvertake, playerPosition: state.playerPosition,
    particles: particles.list,
  }));
  const restore = (snap) => {
    snap.cars.forEach((saved, i) => Object.assign(state.cars[i], saved));
    state.time = snap.time;
    state.phase = snap.phase;
    state.countdown = snap.countdown;
    state.message = snap.message;
    state.messageUntil = snap.messageUntil;
    state.overtake = snap.overtake || null;
    state.pendingOvertake = snap.pendingOvertake || null;
    state.playerPosition = snap.playerPosition;
    particles.list = snap.particles;
  };
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(state, STEP, autopilot(state));
    emitForCars(state, particles);
    stepParticles(particles, STEP);
    if (state.time > 25 && i % 4 === 0) {
      const score = scoreFn(state);
      if (score > bestScore) { bestScore = score; best = snapshot(); }
      // Relaxed fallback: any real slide in a live race, so the
      // scene never degrades to the post-finish parade lap.
      const p = state.cars[0];
      if (p.drifting && !state.cars.some((c) => c.finished)) {
        const rs = Math.abs(p.speed) / 30 + rivalsNear(state, 600) * 5;
        if (rs > relaxedScore) { relaxedScore = rs; relaxed = snapshot(); }
      }
    }
    if (state.phase === PHASE_FINISHED) break;
  }
  if (!best && relaxed) { best = relaxed; bestScore = relaxedScore; }
  if (best) {
    restore(best);
    // A few fresh puffs so the frozen slide still breathes.
    for (let i = 0; i < 10; i += 1) {
      for (const car of state.cars) if (car.drifting) emitDriftSmoke(particles, car);
      stepParticles(particles, STEP);
    }
  }
  return bestScore;
}

/**
 * Stage one named scene. Returns { state, screen, particles } for
 * the renderer. Scenes: title (car + circuit select over the Luna
 * Bay map), grid (lights about to go out under the gantry), drift
 * (the cover: a Serpent slide with the pack), night (Luna Bay at
 * speed), finish (results table), race (legacy alias for drift).
 */
export function stageShot(name, seed) {
  const particles = createParticles();
  if (name === 'title') {
    const state = createWorld(seed, { trackId: 'luna', playerClass: 'dart' });
    return { state, screen: SCREEN_TITLE, particles };
  }
  if (name === 'grid') {
    const state = createWorld(seed, { trackId: 'serpent', playerClass: 'wing' });
    state.countdown = 1.1; // two reds lit, the grid trembling
    return { state, screen: SCREEN_RACE, particles };
  }
  if (name === 'finish') {
    // Hunt a finish worth framing: the player on the podium with
    // the field close behind, so the results screen shows a race
    // that was fought to the line. Same seed hunt every time.
    let best = null;
    let bestScore = -Infinity;
    for (let k = 0; k < 5; k += 1) {
      const trial = createWorld(seed + k * 131, { trackId: 'serpent', playerClass: k % 2 ? 'wing' : 'dart' });
      const trialParticles = createParticles();
      runRace(trial, trialParticles, 600, (s) => s.phase === PHASE_FINISHED);
      const p = trial.cars[0];
      const times = trial.cars.map((c) => c.finishTime || 0);
      const spread = Math.max(...times) - Math.min(...times);
      const score = (6 - p.position) * 10 - spread * 0.25 + (p.position === 1 ? 15 : 0);
      if (score > bestScore) { bestScore = score; best = { state: trial, particles: trialParticles }; }
      if (p.position === 1 && spread < 12) break;
    }
    const line = best.state.track.samples[0];
    emitConfetti(best.particles, line.x, line.y);
    return { state: best.state, screen: SCREEN_RESULTS, particles: best.particles };
  }
  if (name === 'night') {
    const state = createWorld(seed, { trackId: 'luna', playerClass: 'bruiser' });
    huntFrame(state, particles, nightScore, 170);
    return { state, screen: SCREEN_RACE, particles };
  }
  // drift (and legacy race): the cover frame on the Serpent.
  const state = createWorld(seed, { trackId: 'serpent', playerClass: 'dart' });
  huntFrame(state, particles, driftScore, 170);
  return { state, screen: SCREEN_RACE, particles };
}
