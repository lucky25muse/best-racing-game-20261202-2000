// Steering-direction regressions. Screen coords: y grows downward,
// heading 0 = east, positive heading turns clockwise (to the car's
// right). Pressing Left must turn the nose left (heading decreases),
// Right must turn it right, mouse aim must steer toward the pointer,
// and a far-left touch must steer left. Run: node game/test/steer.test.mjs
import assert from 'node:assert';

// Minimal window/canvas stubs so createInput runs headless.
const winHandlers = {};
globalThis.window = {
  addEventListener: (type, fn) => { (winHandlers[type] ||= []).push(fn); },
};
const canvasHandlers = {};
const canvas = {
  addEventListener: (type, fn) => { (canvasHandlers[type] ||= []).push(fn); },
  setPointerCapture: () => {},
};
const fireWin = (type, ev) => (winHandlers[type] || []).forEach((fn) => fn(ev));
const fireCanvas = (type, ev) => (canvasHandlers[type] || []).forEach((fn) => fn(ev));
const key = (code) => ({ code, repeat: false, preventDefault: () => {} });

const { createInput } = await import('../src/input.js');
const { createCar, stepCar } = await import('../src/physics.js');
const { buildTrack } = await import('../src/track.js');

const VIEW_W = 1280;
const VIEW_H = 800;

// Keyboard: Left/A -> steer -1 (left), Right/D -> steer +1 (right).
{
  const input = createInput(canvas);
  fireWin('keydown', key('ArrowLeft'));
  assert.strictEqual(input.read(0, VIEW_W, VIEW_H).steer, -1, 'ArrowLeft steers left');
  fireWin('keyup', key('ArrowLeft'));
  fireWin('keydown', key('ArrowRight'));
  assert.strictEqual(input.read(0, VIEW_W, VIEW_H).steer, 1, 'ArrowRight steers right');
  fireWin('keyup', key('ArrowRight'));
  fireWin('keydown', key('KeyA'));
  assert.strictEqual(input.read(0, VIEW_W, VIEW_H).steer, -1, 'A steers left');
  fireWin('keyup', key('KeyA'));
  fireWin('keydown', key('KeyD'));
  assert.strictEqual(input.read(0, VIEW_W, VIEW_H).steer, 1, 'D steers right');
  fireWin('keyup', key('KeyD'));
  console.log('PASS keyboard steering signs');
}

// Mouse: pointer above an east-facing car steers left, below steers right.
{
  const input = createInput(canvas);
  fireCanvas('pointerdown', { pointerId: 1, pointerType: 'mouse', offsetX: 640, offsetY: 100 });
  assert.ok(input.read(0, VIEW_W, VIEW_H).steer < 0, 'mouse above steers left');
  fireCanvas('pointermove', { pointerId: 1, pointerType: 'mouse', offsetX: 640, offsetY: 700 });
  assert.ok(input.read(0, VIEW_W, VIEW_H).steer > 0, 'mouse below steers right');
  fireCanvas('pointerup', { pointerId: 1, pointerType: 'mouse', offsetX: 640, offsetY: 700 });
  console.log('PASS mouse steering signs');
}

// Touch: far-left touch steers left, touch right of the left-half
// centre steers right.
{
  const input = createInput(canvas);
  fireCanvas('pointerdown', { pointerId: 2, pointerType: 'touch', offsetX: 40, offsetY: 400 });
  assert.ok(input.read(0, VIEW_W, VIEW_H).steer < 0, 'far-left touch steers left');
  fireCanvas('pointermove', { pointerId: 2, pointerType: 'touch', offsetX: 500, offsetY: 400 });
  assert.ok(input.read(0, VIEW_W, VIEW_H).steer > 0, 'inner-left touch steers right');
  fireCanvas('pointerup', { pointerId: 2, pointerType: 'touch', offsetX: 500, offsetY: 400 });
  console.log('PASS touch steering signs');
}

// Physics: at speed facing east, steer -1 decreases heading (left),
// steer +1 increases it (right).
{
  const track = buildTrack();
  const s0 = track.samples[0];
  const mk = () => {
    const car = createCar(s0.x, s0.y, 0);
    car.vx = 200;
    car.sample = 0;
    return car;
  };
  const left = mk();
  const right = mk();
  for (let i = 0; i < 30; i += 1) {
    stepCar(left, { throttle: 0, brake: 0, steer: -1, drift: false }, 1 / 60, track);
    stepCar(right, { throttle: 0, brake: 0, steer: 1, drift: false }, 1 / 60, track);
  }
  assert.ok(left.angle < 0, `steer -1 turns left (angle ${left.angle})`);
  assert.ok(right.angle > 0, `steer +1 turns right (angle ${right.angle})`);
  console.log('PASS physics yaw signs');
}

// End to end: ArrowLeft through createInput turns the car left.
{
  const track = buildTrack();
  const s0 = track.samples[0];
  const input = createInput(canvas);
  fireWin('keydown', key('ArrowLeft'));
  const car = createCar(s0.x, s0.y, 0);
  car.vx = 200;
  car.sample = 0;
  for (let i = 0; i < 30; i += 1) {
    stepCar(car, input.read(car.angle, VIEW_W, VIEW_H), 1 / 60, track);
  }
  fireWin('keyup', key('ArrowLeft'));
  assert.ok(car.angle < 0, `ArrowLeft turns car left (angle ${car.angle})`);
  console.log('PASS end-to-end ArrowLeft');
}

console.log('ALL STEER TESTS PASS');
