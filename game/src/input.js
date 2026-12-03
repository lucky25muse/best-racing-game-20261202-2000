// Player input: WASD/arrows to drive, Space or Shift to drift, plus
// mouse steering (hold and point where the nose should go) and touch
// (left half steers, right half pedals). One plain object comes out;
// physics.js never knows which device produced it.

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';
export const ACTION_RESTART = 'restart';
// Title-screen selection: cycle the player's car class / circuit.
export const ACTION_CYCLE_CAR = 'cycle-car';
export const ACTION_CYCLE_TRACK = 'cycle-track';

export function makeInput() {
  return { throttle: 0, brake: 0, steer: 0, drift: false };
}

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  let mouseDown = false;
  let mouseX = 0;
  let mouseY = 0;
  const touches = new Map();

  const down = (code) => keys.has(code);

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') actions.push(ACTION_CONFIRM);
    if (e.code === 'KeyP' || e.code === 'Escape') actions.push(ACTION_PAUSE);
    if (e.code === 'KeyM') actions.push(ACTION_MUTE);
    if (e.code === 'KeyR') actions.push(ACTION_RESTART);
    if (e.code === 'KeyC') actions.push(ACTION_CYCLE_CAR);
    if (e.code === 'KeyT') actions.push(ACTION_CYCLE_TRACK);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  // Losing focus or hiding the tab must never leave a key, mouse hold,
  // or touch stuck on: drop every held control at once.
  const resetHeld = () => { keys.clear(); mouseDown = false; touches.clear(); };
  window.addEventListener('blur', resetHeld);
  window.addEventListener('visibilitychange', resetHeld);

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') { mouseDown = true; mouseX = e.offsetX; mouseY = e.offsetY; }
    else touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    actions.push(ACTION_CONFIRM);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { mouseX = e.offsetX; mouseY = e.offsetY; }
    else if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  });
  const release = (e) => {
    if (e.pointerType === 'mouse') mouseDown = false;
    else touches.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  /**
   * Read the current driving input. `carAngle` and the view centre let
   * mouse steering aim the nose at the pointer; keyboard overrides it.
   */
  function read(carAngle, viewW, viewH) {
    const input = makeInput();
    if (down('KeyW') || down('ArrowUp')) input.throttle = 1;
    if (down('KeyS') || down('ArrowDown')) input.brake = 1;
    if (down('KeyA') || down('ArrowLeft')) input.steer -= 1;
    if (down('KeyD') || down('ArrowRight')) input.steer += 1;
    if (down('Space') || down('ShiftLeft') || down('ShiftRight')) input.drift = true;

    if (input.steer === 0 && mouseDown) {
      const dx = mouseX - viewW / 2;
      const dy = mouseY - viewH / 2;
      if (Math.hypot(dx, dy) > 24) {
        let err = Math.atan2(dy, dx) - carAngle;
        while (err > Math.PI) err -= Math.PI * 2;
        while (err < -Math.PI) err += Math.PI * 2;
        input.steer = Math.max(-1, Math.min(1, err * 1.6));
      }
      input.throttle = 1;
    }
    for (const t of touches.values()) {
      if (t.x < viewW / 2) input.steer = Math.max(-1, Math.min(1, (t.x - viewW / 4) / 90));
      else if (t.y < viewH / 2) input.throttle = 1;
      else input.brake = 1;
    }
    return input;
  }

  function drainActions() {
    const out = actions.splice(0, actions.length);
    return out;
  }

  return { read, drainActions };
}
