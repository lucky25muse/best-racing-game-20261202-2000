// Car-class and circuit regressions: the three classes must trade
// off (no strictly-best car), both circuits must build and race to
// a finish, and scenery must stay off the road.
// Run: node game/test/classes.test.mjs
import assert from 'node:assert';

const { CAR_CLASSES, classById } = await import('../src/cars.js');
const { TRACK_DEFS } = await import('../src/tracks.js');
const { buildTrack, nearestIndex } = await import('../src/track.js');
const { createCar, stepCar } = await import('../src/physics.js');
const { createWorld, stepWorld, PHASE_FINISHED } = await import('../src/world.js');
const { driveAI } = await import('../src/ai.js');
const { STEP, ROAD_HALF } = await import('../src/config.js');

// Trade-offs: dart fastest, wing grippiest, bruiser hardest launch.
{
  const dart = classById('dart');
  const wing = classById('wing');
  const bruiser = classById('bruiser');
  assert.ok(dart.topSpeed > wing.topSpeed && dart.topSpeed > bruiser.topSpeed, 'dart has the highest top speed');
  assert.ok(wing.grip > dart.grip && wing.grip > bruiser.grip, 'wing car has the most grip');
  assert.ok(bruiser.engine > dart.engine && bruiser.engine > wing.engine, 'bruiser launches hardest');
  assert.ok(bruiser.mass > wing.mass && wing.mass > dart.mass, 'mass order bruiser > wing > dart');
  assert.strictEqual(CAR_CLASSES.length, 3, 'exactly three classes');
  console.log('PASS class trade-offs');
}

// Physics feels the classes: on a straight the dart outruns the
// wing car; in a slide the wing car kills lateral speed faster.
{
  const track = buildTrack();
  const s0 = track.samples[0];
  // Top speed on an endless straight (a synthetic centreline), so
  // the measurement is pure engine-versus-drag per class.
  const straight = (() => {
    const samples = [];
    for (let x = -400; x < 30000; x += 8) samples.push({ x, y: 0, tx: 1, ty: 0, curve: 0, dist: x + 400 });
    return { samples, line: samples, count: samples.length, length: 30400 };
  })();
  const topSpeedOf = (classId) => {
    const car = createCar(0, 0, 0, classId);
    car.sample = 50;
    for (let i = 0; i < 60 * 16; i += 1) {
      stepCar(car, { throttle: 1, brake: 0, steer: 0, drift: false }, STEP, straight);
    }
    return car.speed;
  };
  const dartTop = topSpeedOf('dart');
  const wingTop = topSpeedOf('wing');
  assert.ok(dartTop > wingTop + 20, `dart top speed beats wing (${dartTop.toFixed(0)} vs ${wingTop.toFixed(0)})`);
  const slide = (classId) => {
    const car = createCar(s0.x, s0.y, 0, classId);
    car.sample = 0;
    car.vx = 300;
    car.vy = 160; // big lateral slide to kill
    for (let i = 0; i < 30; i += 1) stepCar(car, { throttle: 0, brake: 0, steer: 0, drift: false }, STEP, track);
    return Math.abs(car.lateralSpeed);
  };
  assert.ok(slide('wing') < slide('dart'), 'wing car kills a slide faster than the dart');
  console.log('PASS class physics');
}

// Both circuits build, differ, and keep scenery off the asphalt.
{
  assert.strictEqual(TRACK_DEFS.length, 2, 'two circuits');
  const lengths = [];
  for (const def of TRACK_DEFS) {
    const track = buildTrack(def.points);
    assert.ok(track.count > 250, `${def.id} has a real centreline (${track.count} samples)`);
    lengths.push(track.length);
    assert.ok(track.scenery.trees.length > 20, `${def.id} grows trees (${track.scenery.trees.length})`);
    for (const t of track.scenery.trees) {
      const i = nearestIndex(track, t.x, t.y);
      const s = track.samples[i];
      const d = Math.hypot(s.x - t.x, s.y - t.y);
      assert.ok(d > ROAD_HALF + 30, `${def.id} tree clears the road (${d.toFixed(0)}px)`);
    }
  }
  assert.ok(Math.abs(lengths[0] - lengths[1]) > 200, 'circuits differ in length');
  console.log('PASS circuits build with off-road scenery');
}

// Full AI races finish on both circuits with a close field.
for (const def of TRACK_DEFS) {
  const state = createWorld(7, { trackId: def.id, playerClass: 'dart' });
  let steps = 0;
  const seen = [];
  while (state.phase !== PHASE_FINISHED && steps < 60 * 420) {
    const p = state.cars[0];
    const leader = Math.max(...state.cars.map((c) => c.progress));
    seen.push(...stepWorld(state, STEP, driveAI(p, { ...p.roster, pace: 1.0, nerve: 1.05, line: 0.1 }, state.track, leader, state.cars)));
    steps += 1;
  }
  assert.strictEqual(state.phase, PHASE_FINISHED, `${def.id} race finishes`);
  // The player's first timed lap is a personal best by
  // construction, so the best-lap flash must have armed and
  // the event must have fired with the lap's real time.
  const bests = seen.filter((e) => e.type === 'bestlap' && e.car.index === 0);
  assert.ok(bests.length >= 1, `${def.id} best-lap event fired (${bests.length})`);
  assert.ok(bests.every((e) => e.lapTime > 5), `${def.id} best-lap times are real laps`);
  assert.ok(state.bestLapFlash && state.bestLapFlash.lapTime === state.cars[0].bestLap, `${def.id} flash shows the standing best lap`);
  assert.ok(state.cars.every((c) => c.finished), `${def.id} whole field finishes`);
  const times = state.cars.map((c) => c.finishTime);
  const spread = Math.max(...times) - Math.min(...times);
  assert.ok(spread < 45, `${def.id} field stays close (spread ${spread.toFixed(1)}s)`);
  const classes = new Set(state.cars.map((c) => c.classId));
  assert.strictEqual(classes.size, 3, `${def.id} grid mixes all three classes`);
  console.log(`PASS ${def.id} race finishes, spread ${spread.toFixed(1)}s`);
}

// Malformed world options fall back whole: stats, silhouette and
// the HUD class badge all read the resolved class id, never the
// raw option string.
{
  const state = createWorld(0, { trackId: 'not-a-track', playerClass: 'not-a-class' });
  const p = state.cars[0];
  assert.strictEqual(p.classId, 'wing', 'unknown player class resolves to wing');
  assert.strictEqual(state.playerClass, 'wing', 'world stores the resolved class');
  assert.strictEqual(p.classStats, classById('wing'), 'stats match the resolved class');
  assert.strictEqual(state.trackDef.id, 'serpent', 'unknown track falls back to the Serpent');
  const car = createCar(0, 0, 0, 'not-a-class');
  assert.strictEqual(car.classId, 'wing', 'createCar normalizes an unknown class id');
  assert.strictEqual(car.classStats, classById('wing'), 'unknown id drives with wing stats');
  // Missing ids resolve the same way: the stored id and the stats
  // both come from the one resolved class, never a neutral mix.
  for (const bad of [undefined, null, '']) {
    const c = createCar(0, 0, 0, bad);
    assert.strictEqual(c.classId, 'wing', `createCar(${String(bad)}) resolves to wing`);
    assert.strictEqual(c.classStats, classById('wing'), `createCar(${String(bad)}) drives with wing stats`);
  }
  console.log('PASS malformed options resolve whole');
}

// A place gained flashes an overtake: force one by teleporting
// the player ahead of a rival and stepping the world.
{
  const state = createWorld(3, { trackId: 'serpent', playerClass: 'dart' });
  state.phase = 'racing';
  state.time = 10;
  const p = state.cars[0];
  const rival = state.cars[1];
  p.progress = rival.progress - 50;
  stepWorld(state, STEP, { throttle: 0, brake: 0, steer: 0, drift: false });
  const before = p.position;
  p.progress = rival.progress + 500;
  p.sample = rival.sample;
  p.lastSample = rival.sample;
  // The gain must hold 0.35s before it flashes: step past that.
  let events = [];
  for (let i = 0; i < 30; i += 1) {
    events = events.concat(stepWorld(state, STEP, { throttle: 0, brake: 0, steer: 0, drift: false }));
  }
  assert.ok(p.position < before, `player gained a place (${before} -> ${p.position})`);
  assert.ok(events.some((e) => e.type === 'overtake'), 'overtake event fired');
  assert.ok(state.overtake && state.overtake.position === p.position, 'overtake flash armed');
  console.log('PASS overtake flash on a place gained');
}

console.log('ALL CLASS/TRACK TESTS PASS');
