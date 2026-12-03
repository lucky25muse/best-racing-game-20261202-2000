// The race itself: the grid, the countdown lights, lap and sector
// bookkeeping, live positions and the finish. Progress is measured
// in centreline samples unwrapped across laps, with three sector
// gates per lap so cutting across the infield never counts as a lap.

import { CARS, COUNTDOWN, GRID_ORDER, LAPS } from './config.js';
import { createCar, resolveCarCollisions, stepCar } from './physics.js';
import { driveAI } from './ai.js';
import { buildTrack } from './track.js';
import { trackById } from './tracks.js';
import { classById } from './cars.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const SECTORS = 3; // gates per lap, evenly spaced around the circuit

/**
 * A fresh race on one circuit in one player class. `options.trackId`
 * picks the circuit (tracks.js), `options.playerClass` the player's
 * car class (cars.js); the AI field keeps its roster classes so all
 * three silhouettes are always on the grid.
 */
export function createWorld(seed = 1, options = {}) {
  const trackDef = trackById(options.trackId);
  const track = buildTrack(trackDef.points);
  const state = {
    track,
    trackDef,
    // Resolved through classById so a malformed option can never
    // split the player's stats from the silhouette the HUD names.
    playerClass: options.playerClass ? classById(options.playerClass).id : CARS[0].classId,
    seed,
    phase: PHASE_COUNTDOWN,
    time: 0, // race clock (runs once the lights go out)
    countdown: COUNTDOWN,
    cars: [],
    events: [], // { type, car } drained by main.js for sound/particles
    winner: null,
    message: '',
    messageUntil: 0,
    overtake: null, // { position, until } — the player's last gain, flashed by the HUD
    pendingOvertake: null, // { position, since } — a gain not yet held long enough to flash
    playerPosition: null, // last settled position, for gain detection
  };
  placeGrid(state);
  updatePositions(state);
  return state;
}

/** Two columns of cars behind the line, following the road's curve. */
function placeGrid(state) {
  const { track } = state;
  state.cars = CARS.map((roster, i) => {
    const slot = GRID_ORDER.indexOf(i);
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const back = 44 + row * 48;
    // Walk back along the centreline so the grid hugs the final corner.
    const idx = ((track.count - Math.round(back / 8)) % track.count + track.count) % track.count;
    const s = track.samples[idx];
    const x = s.x - s.ty * col * 28;
    const y = s.y + s.tx * col * 28;
    const classId = i === 0 ? state.playerClass : roster.classId;
    const car = createCar(x, y, Math.atan2(s.ty, s.tx), classId);
    car.roster = roster;
    car.index = i;
    car.lap = 1;
    car.sector = 0;
    car.progress = -back; // px of race distance, negative on the grid
    car.sample = idx;
    car.lastSample = idx;
    car.lapStart = 0;
    car.lastLap = null;
    car.bestLap = null;
    car.finished = false;
    car.finishTime = null;
    car.position = slot + 1;
    return car;
  });
}

/** Sector gate index (0..SECTORS-1) a sample belongs to. */
function sectorOf(track, sample) {
  return Math.floor((sample / track.count) * SECTORS) % SECTORS;
}

/** Unwrap one car's progress and count its laps through the gates. */
function updateProgress(state, car) {
  const { track } = state;
  const n = track.count;
  let delta = car.sample - car.lastSample;
  if (delta > n / 2) delta -= n;
  if (delta < -n / 2) delta += n;
  car.lastSample = car.sample;
  car.progress += delta * 8; // samples are ~8 px apart

  const sector = sectorOf(track, car.sample);
  // Crossing into sector 0 from sector 2 (forwards) completes a lap;
  // check that before advancing the gate, or the gate eats the lap.
  // The grid sits in sector 2 with car.sector 0, so the first line
  // crossing starts lap 1 instead of completing it.
  if (sector !== 0 && sector === (car.sector + 1) % SECTORS) car.sector = sector;
  if (sector === 0 && car.sector === SECTORS - 1 && delta > 0) {
    car.sector = 0;
    car.lap += 1;
    const lapTime = state.time - car.lapStart;
    car.lapStart = state.time;
    let isBest = false;
    if (car.lap > 1) {
      car.lastLap = lapTime;
      if (car.bestLap === null || lapTime < car.bestLap) { car.bestLap = lapTime; isBest = true; }
    }
    if (car.index === 0) {
      state.events.push({ type: 'lap', car, lap: car.lap, lapTime });
      if (isBest) {
        // A personal best is the lap-time chase made visible:
        // flash it centre-screen (render.js reads bestLapFlash)
        // and let main.js announce it.
        state.bestLapFlash = { lapTime, until: state.time + 2.0 };
        state.events.push({ type: 'bestlap', car, lapTime });
      }
      if (car.lap === LAPS) {
        state.message = 'FINAL LAP';
        state.messageUntil = state.time + 2.2;
      }
    }
    if (car.lap > LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = state.time;
      state.events.push({ type: 'finish', car });
      if (state.winner === null) state.winner = car;
      // The race ends when the whole field is home, so the results
      // table shows real gaps instead of DNFs.
      if (state.cars.every((c) => c.finished)) state.phase = PHASE_FINISHED;
    }
  }
}

/** Positions 1..6 by race distance; finished cars keep their order. */
function updatePositions(state) {
  const order = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  order.forEach((car, i) => { car.position = i + 1; });
  state.order = order;
  notePlayerOvertake(state);
  return order;
}

/**
 * Watch the player's settled position for a gain. A place taken
 * is the race's best moment, so the HUD flashes it and main.js
 * hears an event for the whoosh: position changes you can see.
 * The gain must hold for a beat first — a nose ahead for one
 * step in a hairpin scrum is not an overtake yet, and the flash
 * must never claim a place the tower no longer shows.
 */
function notePlayerOvertake(state) {
  const p = state.cars[0];
  if (!p) return;
  const prev = state.playerPosition;
  state.playerPosition = p.position;
  if (prev === null || prev === undefined) return;
  if (state.phase !== PHASE_RACING || state.time < 4) return;
  if (p.position < prev) {
    state.pendingOvertake = { position: p.position, since: state.time };
  } else if (state.pendingOvertake && p.position > state.pendingOvertake.position) {
    state.pendingOvertake = null; // handed back before it settled
  }
  if (state.pendingOvertake && state.time - state.pendingOvertake.since >= 0.35) {
    state.overtake = { position: state.pendingOvertake.position, until: state.time + 1.5 };
    state.events.push({ type: 'overtake', car: p, position: state.pendingOvertake.position });
    state.pendingOvertake = null;
  }
}

/**
 * Advance the race by dt. `playerInput` drives car 0; the AI drives
 * the rest. During the countdown cars may rev (throttle is heard but
 * the brakes hold), which is what makes the start feel like a start.
 */
export function stepWorld(state, dt, playerInput) {
  state.events = [];
  if (state.phase === PHASE_COUNTDOWN) {
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.phase = PHASE_RACING;
      state.message = 'GO!';
      state.messageUntil = 1.1;
      state.events.push({ type: 'go' });
    }
    return state.events;
  }
  state.time += dt;
  const leader = Math.max(...state.cars.map((c) => c.progress));
  for (const car of state.cars) {
    let input;
    if (car.index === 0 && !car.finished) input = playerInput;
    else input = driveAI(car, car.roster, state.track, leader, state.cars);
    const ev = stepCar(car, input, dt, state.track);
    if (ev.driftStarted) state.events.push({ type: 'drift', car });
    if (ev.scrape) state.events.push({ type: 'scrape', car });
    if (!car.finished) updateProgress(state, car);
  }
  resolveCarCollisions(state.cars);
  updatePositions(state);
  return state.events;
}

/** The player car's headline numbers for the HUD. */
export function playerHud(state) {
  const p = state.cars[0];
  const leader = state.order ? state.order[0] : p;
  const gapPx = leader.progress - p.progress;
  return {
    lap: Math.min(p.lap, LAPS),
    laps: LAPS,
    position: p.position,
    field: state.cars.length,
    speedKmh: Math.round(Math.abs(p.speed) * 0.62),
    time: state.time,
    lastLap: p.lastLap,
    bestLap: p.bestLap,
    gapSeconds: p.position === 1 ? 0 : gapPx / Math.max(120, Math.abs(p.speed)),
    drifting: p.drifting,
    onRoad: p.onRoad,
    className: p.classStats.name || 'WIDE WING',
    trackName: state.trackDef.name,
  };
}

/** Final classification rows for the results screen. */
export function results(state) {
  const order = updatePositions(state);
  const winnerTime = order[0].finishTime;
  return order.map((car) => ({
    name: car.roster.name,
    className: car.classStats.name || '',
    color: car.roster.color,
    position: car.position,
    time: car.finished ? car.finishTime : null,
    gap: car.finished && winnerTime !== null ? car.finishTime - winnerTime : null,
    bestLap: car.bestLap,
    isPlayer: car.index === 0,
  }));
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
