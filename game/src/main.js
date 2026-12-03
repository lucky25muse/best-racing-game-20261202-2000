// Boot and the one loop: input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is
// there. Screens: title, race, paused, results. Sound follows the
// player's car; particles follow the action.
//
// ?seed=N fixes the race. ?shot=title|grid|race|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.

import { BEST_KEY, MAX_FRAME, PHYS, STEP, VIEW } from './config.js';
import { ACTION_CONFIRM, ACTION_CYCLE_CAR, ACTION_CYCLE_TRACK, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { classAt } from './cars.js';
import { trackAt } from './tracks.js';
import { createWorld, formatTime, PHASE_COUNTDOWN, PHASE_FINISHED, stepWorld } from './world.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { createParticles, emitConfetti, emitDriftSmoke, emitGrassDust, emitSkid, emitSparks, stepParticles } from './particles.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);

/** Best laps are kept per circuit: a Serpent time is not a Luna time. */
function bestKey(trackId) {
  return `${BEST_KEY}-${trackId}`;
}

function readBest(trackId = 'serpent') {
  try {
    const v = Number.parseFloat(window.localStorage.getItem(bestKey(trackId)) ?? '');
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function saveBest(trackId, value) {
  try {
    window.localStorage.setItem(bestKey(trackId), String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function announce(text) {
  if (status) status.textContent = text;
}

function runShot(name) {
  const scene = stageShot(name, seed);
  let painted = 0;
  function paint() {
    renderer.draw(scene.state, scene.screen, scene.particles, readBest(scene.state.trackDef.id));
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  // Title-screen selection: indices into cars.js / tracks.js.
  let carIndex = 1; // WIDE WING
  let trackIndex = 0; // APEX SERPENT
  const selection = () => ({ trackId: trackAt(trackIndex).id, playerClass: classAt(carIndex).id });
  let state = createWorld(seed, selection());
  let particles = createParticles();
  let screen = SCREEN_TITLE;
  let best = readBest(state.trackDef.id);
  let accumulator = 0;
  let last = performance.now();
  let lastBeepSecond = -1;

  function refreshTitle() {
    state = createWorld(seed, selection());
    particles = createParticles();
    best = readBest(state.trackDef.id);
    announce(`${classAt(carIndex).name} at ${trackAt(trackIndex).name}. Press Enter to race.`);
  }

  function newRace() {
    state = createWorld(seed + Math.floor(Math.random() * 100000), selection());
    particles = createParticles();
    screen = SCREEN_RACE;
    lastBeepSecond = -1;
    best = readBest(state.trackDef.id);
    announce(`Race starting at ${state.trackDef.name} in the ${classAt(carIndex).name}. Three laps against five rivals.`);
  }

  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'go') { audio.countdownBeep(true); announce('Go!'); }
      if (ev.type === 'lap' && ev.car.index === 0) {
        audio.lap();
        announce(ev.lap > 3 ? 'Finished!' : `Lap ${ev.lap} of 3.`);
        if (ev.car.bestLap && (best === null || ev.car.bestLap < best)) {
          best = ev.car.bestLap;
          saveBest(state.trackDef.id, best);
        }
      }
      if (ev.type === 'bestlap' && ev.car.index === 0) {
        announce(`Best lap: ${formatTime(ev.lapTime)}.`);
      }
      if (ev.type === 'finish' && ev.car.index === 0) {
        audio.finish();
        const line = state.track.samples[0];
        emitConfetti(particles, line.x, line.y);
        state.message = 'FINISH!';
        state.messageUntil = state.time + 2.4;
        announce(`Finished in position ${ev.car.position}. Waiting for the field.`);
      }
      if (ev.type === 'scrape' && ev.car.index === 0) {
        audio.scrape();
        emitSparks(particles, ev.car);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;

    for (const action of input.drainActions()) {
      if (action === ACTION_CONFIRM) {
        audio.unlock();
        if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) newRace();
      }
      if (action === ACTION_PAUSE) {
        if (screen === SCREEN_RACE) screen = SCREEN_PAUSED;
        else if (screen === SCREEN_PAUSED) screen = SCREEN_RACE;
      }
      if (action === ACTION_MUTE) audio.setMuted(!audio.muted);
      if (action === ACTION_RESTART && screen !== SCREEN_TITLE) newRace();
      if (action === ACTION_CYCLE_CAR && screen === SCREEN_TITLE) { carIndex += 1; refreshTitle(); }
      if (action === ACTION_CYCLE_TRACK && screen === SCREEN_TITLE) { trackIndex += 1; refreshTitle(); }
    }

    if (screen === SCREEN_RACE) {
      accumulator += dt;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const p = state.cars[0];
        const drive = input.read(p.angle, VIEW.width, VIEW.height);
        const events = stepWorld(state, STEP, drive);
        handleEvents(events);
        for (const car of state.cars) {
          if (car.drifting) { emitDriftSmoke(particles, car); emitSkid(particles, car); }
          else if (!car.onRoad && Math.abs(car.speed) > 90) emitGrassDust(particles, car);
        }
        stepParticles(particles, STEP);
        if (state.phase === PHASE_COUNTDOWN) {
          const sec = Math.ceil(state.countdown);
          if (sec !== lastBeepSecond && sec >= 1 && sec <= 3) {
            lastBeepSecond = sec;
            audio.countdownBeep(false);
          }
          audio.drive(0.08, false, drive.throttle);
        } else if (state.phase === PHASE_FINISHED) {
          audio.engineOff();
          screen = SCREEN_RESULTS;
        } else {
          audio.drive(Math.abs(p.speed) / (PHYS.topSpeed * p.classStats.topSpeed), p.drifting, drive.throttle);
        }
        if (screen !== SCREEN_RACE) break;
      }
    } else {
      audio.engineOff();
      stepParticles(particles, dt);
    }

    renderer.draw(state, screen, particles, best);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
