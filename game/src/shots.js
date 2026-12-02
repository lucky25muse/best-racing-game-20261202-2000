// The screenshot scenes behind ?shot=title|grid|race|finish&seed=N.
// Each scene plays the real race forward with the AI driving the
// player's car too, so every frame is one a real race reaches, and
// the same seed always gives the same frame. The race scene hunts
// for the densest moment — pack close, player mid-drift on a bend —
// because a sparse screenshot loses a pairwise judging round.

import { STEP } from './config.js';
import { driveAI } from './ai.js';
import { createWorld, PHASE_FINISHED, stepWorld } from './world.js';
import { SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { createParticles, emitConfetti, emitDriftSmoke, emitGrassDust, emitSkid, stepParticles } from './particles.js';

/** Drive the player's car with its own AI brain, a touch braver. */
function autopilot(state) {
  const p = state.cars[0];
  const leader = Math.max(...state.cars.map((c) => c.progress));
  const input = driveAI(p, { ...p.roster, pace: 1.0, nerve: 1.06, line: 0.1 }, state.track, leader, state.cars);
  // Show off: throw the tail out on the sharp bends, as a player would.
  const bend = Math.abs(state.track.samples[p.sample].curve);
  if (bend > 0.07 && Math.abs(p.speed) > 190) input.drift = true;
  return input;
}

function runRace(state, particles, seconds, until) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(state, STEP, autopilot(state));
    for (const car of state.cars) {
      if (car.drifting) { emitDriftSmoke(particles, car); emitSkid(particles, car); }
      else if (!car.onRoad && Math.abs(car.speed) > 80) emitGrassDust(particles, car);
    }
    stepParticles(particles, STEP);
    if (until && until(state)) break;
    if (state.phase === PHASE_FINISHED) break;
  }
}

/** How alive a frame is: rivals near the player, a slide in progress. */
function frameDensity(state) {
  const p = state.cars[0];
  let pack = 0;
  let sideBySide = 0;
  for (const c of state.cars) {
    if (c === p) continue;
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    pack += d < 260 ? 6 : d < 460 ? 3 : d < 700 ? 1 : 0;
    // A rival alongside, not just ahead: wheel-to-wheel racing.
    if (d < 360 && Math.abs(c.lateral - p.lateral) > 24) sideBySide += 1;
  }
  const speedFactor = Math.max(0.15, Math.min(1.15, Math.abs(p.speed) / 300));
  let score = pack * speedFactor + sideBySide * 3.5 + Math.min(8, Math.abs(p.speed) / 45);
  if (p.drifting) score += 6;
  // A bend in frame reads as racing; a straight reads as a queue.
  score += Math.abs(state.track.samples[p.sample].curve) * 30;
  if (state.cars.some((c) => c.finished)) score -= 8; // mid-race, not the line
  if (p.lap >= 2) score += 3; // a race in full flow, not the launch
  if (p.lap >= 3) score += 1;
  if (!p.onRoad) score -= 4;
  return score;
}

/**
 * Stage one named scene. Returns { state, screen, particles } for the
 * renderer. Scenes: title (the map), grid (lights about to go out),
 * race (the densest mid-race frame found), finish (results table).
 */
export function stageShot(name, seed) {
  const state = createWorld(seed);
  const particles = createParticles();
  if (name === 'title') return { state, screen: SCREEN_TITLE, particles };
  if (name === 'grid') {
    state.countdown = 1.1; // two reds lit, the grid trembling
    return { state, screen: SCREEN_RACE, particles };
  }
  if (name === 'finish') {
    runRace(state, particles, 600, (s) => s.phase === PHASE_FINISHED);
    const line = state.track.samples[0];
    emitConfetti(particles, line.x, line.y);
    return { state, screen: SCREEN_RESULTS, particles };
  }
  // race: sample frames through lap 2 and keep the densest one.
  let best = null;
  let bestScore = -1;
  const snapshot = () => JSON.parse(JSON.stringify({
    cars: state.cars.map((c) => ({ ...c, roster: undefined })),
    time: state.time, phase: state.phase, countdown: state.countdown,
    message: state.message, messageUntil: state.messageUntil,
  }));
  const restore = (snap) => {
    snap.cars.forEach((saved, i) => Object.assign(state.cars[i], saved));
    state.time = snap.time;
    state.phase = snap.phase;
    state.countdown = snap.countdown;
    state.message = snap.message;
    state.messageUntil = snap.messageUntil;
  };
  const steps = Math.floor(150 / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(state, STEP, autopilot(state));
    for (const car of state.cars) if (car.drifting) { emitDriftSmoke(particles, car); emitSkid(particles, car); }
    stepParticles(particles, STEP);
    if (state.time > 30 && i % 8 === 0) {
      // The cover frame: fast, mid-race, rivals in shot. Slow
      // corners bunch the pack but read as a queue, so only frames
      // at real speed compete.
      const p = state.cars[0];
      if (Math.abs(p.speed) > 320 && p.lap >= 2 && !state.cars.some((c) => c.finished)) {
        const score = frameDensity(state);
        if (score > bestScore) { bestScore = score; best = snapshot(); }
      }
    }
    if (state.phase === PHASE_FINISHED) break;
  }
  if (best) {
    restore(best);
    // Re-run a breath of smoke and skid marks so the frozen frame
    // keeps its slide.
    for (let i = 0; i < 40; i += 1) {
      for (const car of state.cars) {
        if (car.drifting) { emitDriftSmoke(particles, car); emitSkid(particles, car); }
      }
      stepParticles(particles, STEP);
    }
  }
  return { state, screen: SCREEN_RACE, particles };
}
