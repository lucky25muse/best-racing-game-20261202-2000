// Rendering: the circuit (grass, asphalt, kerbs, start line, corner
// boards), the cars (each with its own silhouette and livery), the
// camera that follows the player, and the HUD — lap counter, race
// position, speed readout, minimap with live dots, countdown lights
// and the results table. The interface stays off the road: panels
// hug the corners, the big numbers sit where a glance finds them.

import { KMH_PER_PX, LAPS, ROAD_HALF, VIEW } from './config.js';
import { trackBounds } from './track.js';
import { drawParticles } from './particles.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, formatTime, playerHud, results } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const GRASS_A = '#3f7d33';
const GRASS_B = '#37702d';
const ASPHALT = '#3a3f47';
const ASPHALT_EDGE = '#2c3038';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const fit = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
    scale = fit;
    canvas.width = Math.round(VIEW.width * fit * dpr);
    canvas.height = Math.round(VIEW.height * fit * dpr);
    canvas.style.width = `${Math.round(VIEW.width * fit)}px`;
    canvas.style.height = `${Math.round(VIEW.height * fit)}px`;
    ctx.setTransform(fit * dpr, 0, 0, fit * dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  return {
    draw(state, screen, particles, bestLap) {
      drawScene(ctx, state, screen, particles, bestLap);
    },
    get scale() { return scale; },
  };
}

/** Camera centred a little ahead of the player, zooming out with speed. */
function cameraFor(state) {
  const p = state.cars[0];
  const zoom = 1 - Math.min(0.16, Math.abs(p.speed) / 4200);
  const lookX = p.x + p.vx * 0.32;
  const lookY = p.y + p.vy * 0.32;
  const w = VIEW.width / zoom;
  const h = VIEW.height / zoom;
  return { x: lookX - w / 2, y: lookY - h / 2, w, h, zoom };
}

function pathTrack(ctx, track, cam, width, style) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width * cam.zoom;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const x = (s.x - cam.x) * cam.zoom;
    const y = (s.y - cam.y) * cam.zoom;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
}

/** Red/white kerb blocks on both edges, denser where the road bends. */
function drawKerbs(ctx, track, cam) {
  const n = track.count;
  for (let i = 0; i < n; i += 3) {
    const s = track.samples[i];
    const bend = Math.abs(s.curve);
    if (bend < 0.012 && i % 9 !== 0) continue;
    const side = s.curve > 0 ? 1 : -1; // outside of the bend
    for (const sgn of [side, -side]) {
      const off = sgn * (ROAD_HALF + 7);
      const x = (s.x - s.ty * off - cam.x) * cam.zoom;
      const y = (s.y + s.tx * off - cam.y) * cam.zoom;
      if (x < -30 || y < -30 || x > VIEW.width + 30 || y > VIEW.height + 30) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(s.ty, s.tx));
      ctx.fillStyle = (Math.floor(i / 3) % 2 === 0) ? '#d7263d' : '#f4f4f6';
      ctx.fillRect(-9 * cam.zoom, -4.5 * cam.zoom, 18 * cam.zoom, 9 * cam.zoom);
      ctx.restore();
    }
  }
}

/** The chequered start/finish line plus its gantry posts. */
function drawStartLine(ctx, track, cam) {
  const s = track.samples[0];
  const x = (s.x - cam.x) * cam.zoom;
  const y = (s.y - cam.y) * cam.zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cell = (ROAD_HALF * 2) / 8;
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f8fa' : '#14161c';
      ctx.fillRect((r - 1) * 9 * cam.zoom, (-ROAD_HALF + c * cell) * cam.zoom, 9 * cam.zoom, cell * cam.zoom);
    }
  }
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(-3 * cam.zoom, -(ROAD_HALF + 16) * cam.zoom, 6 * cam.zoom, 12 * cam.zoom);
  ctx.fillRect(-3 * cam.zoom, (ROAD_HALF + 4) * cam.zoom, 6 * cam.zoom, 12 * cam.zoom);
  ctx.restore();
}

/** Corner boards: white chevrons on the outside of the big bends. */
function drawCornerBoards(ctx, track, cam) {
  const n = track.count;
  for (let i = 60; i < n; i += 22) {
    const s = track.samples[i];
    if (Math.abs(s.curve) < 0.055) continue;
    const off = (s.curve > 0 ? 1 : -1) * (ROAD_HALF + 30);
    const x = (s.x - s.ty * off - cam.x) * cam.zoom;
    const y = (s.y + s.tx * off - cam.y) * cam.zoom;
    if (x < -40 || y < -40 || x > VIEW.width + 40 || y > VIEW.height + 40) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillStyle = '#f4f4f6';
    ctx.fillRect(-14 * cam.zoom, -7 * cam.zoom, 28 * cam.zoom, 14 * cam.zoom);
    ctx.fillStyle = '#d7263d';
    ctx.beginPath();
    ctx.moveTo(-8 * cam.zoom, -4 * cam.zoom);
    ctx.lineTo(2 * cam.zoom, 0);
    ctx.lineTo(-8 * cam.zoom, 4 * cam.zoom);
    ctx.lineTo(-3 * cam.zoom, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** One car, drawn nose-east then rotated: body, wings, wheels, stripe. */
function drawCar(ctx, car, cam, isPlayer, showLabel = true) {
  const x = (car.x - cam.x) * cam.zoom;
  const y = (car.y - cam.y) * cam.zoom;
  if (x < -80 || y < -80 || x > VIEW.width + 80 || y > VIEW.height + 80) return;
  const z = cam.zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.angle);
  ctx.scale(z * 1.12, z * 1.12);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 24, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels (front pair steers).
  ctx.fillStyle = '#14161c';
  const wheel = (wx, wy, steer) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(steer);
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  };
  wheel(13, -11, car.steer * 0.8);
  wheel(13, 11, car.steer * 0.8);
  wheel(-13, -11, 0);
  wheel(-13, 11, 0);
  // Body: nose, cockpit, rear wing — a grand-prix silhouette.
  ctx.fillStyle = car.roster.color;
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(10, -5);
  ctx.lineTo(-4, -8);
  ctx.lineTo(-16, -9);
  ctx.lineTo(-19, 0);
  ctx.lineTo(-16, 9);
  ctx.lineTo(-4, 8);
  ctx.lineTo(10, 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = car.roster.accent;
  ctx.fillRect(-2, -3.5, 16, 7); // centre stripe
  ctx.fillStyle = '#14161c';
  ctx.fillRect(-22, -11, 5, 22); // rear wing
  ctx.fillRect(18, -9, 4, 18); // front wing
  ctx.fillStyle = '#20242e';
  ctx.beginPath();
  ctx.ellipse(-3, 0, 7, 4.6, 0, 0, Math.PI * 2); // cockpit
  ctx.fill();
  ctx.fillStyle = '#f4f4f6';
  ctx.beginPath();
  ctx.arc(-3, 0, 2.6, 0, Math.PI * 2); // helmet
  ctx.fill();
  ctx.restore();

  // Name tag + player marker, kept upright (hidden on the title map).
  if (!showLabel) return;
  ctx.save();
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,14,12,0.55)';
  const label = isPlayer ? '▼ YOU' : car.roster.name;
  const w = ctx.measureText(label).width + 12;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 34 * z, w, 17, 5);
  ctx.fill();
  ctx.fillStyle = isPlayer ? '#ffd23f' : '#eef2f5';
  ctx.fillText(label, x, y - 21 * z);
  ctx.restore();
}

function drawWorld(ctx, state, particles) {
  const cam = cameraFor(state);
  // Grass with mowing stripes.
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = GRASS_B;
  const stripe = 120 * cam.zoom;
  const ox = ((-cam.x * cam.zoom) % (stripe * 2) + stripe * 2) % (stripe * 2);
  for (let x = ox - stripe * 2; x < VIEW.width; x += stripe * 2) ctx.fillRect(x, 0, stripe, VIEW.height);
  // Run-off apron, asphalt, centre dashes.
  pathTrack(ctx, state.track, cam, (ROAD_HALF + 26) * 2, '#8a8f96');
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2 + 6, ASPHALT_EDGE);
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2, ASPHALT);
  ctx.setLineDash([16 * cam.zoom, 22 * cam.zoom]);
  pathTrack(ctx, state.track, cam, 3.4, 'rgba(244,244,246,0.5)');
  ctx.setLineDash([]);
  drawKerbs(ctx, state.track, cam);
  drawCornerBoards(ctx, state.track, cam);
  drawStartLine(ctx, state.track, cam);
  // Skid marks under a drifting player make the slide readable.
  drawParticles(ctx, particles, cam);
  const sorted = [...state.cars].sort((a, b) => a.y - b.y);
  for (const car of sorted) drawCar(ctx, car, cam, car.index === 0);
  return cam;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,16,14,0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The minimap: the whole serpent circuit with a dot per car. */
function drawMinimap(ctx, state, x, y, w, h) {
  const b = trackBounds(state.track);
  const pad = 90;
  const sx = w / (b.maxX - b.minX + pad * 2);
  const sy = h / (b.maxY - b.minY + pad * 2);
  const s = Math.min(sx, sy);
  const ox = x + (w - (b.maxX - b.minX) * s) / 2;
  const oy = y + (h - (b.maxY - b.minY) * s) / 2;
  const px = (wx) => ox + (wx - b.minX) * s;
  const py = (wy) => oy + (wy - b.minY) * s;
  ctx.strokeStyle = 'rgba(244,244,246,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  state.track.samples.forEach((sm, i) => {
    if (i === 0) ctx.moveTo(px(sm.x), py(sm.y)); else ctx.lineTo(px(sm.x), py(sm.y));
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#14161c';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start tick.
  const s0 = state.track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(px(s0.x) - 3, py(s0.y) - 3, 6, 6);
  for (const car of state.cars) {
    ctx.fillStyle = car.roster.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.index === 0 ? 4.5 : 3.4, 0, Math.PI * 2);
    ctx.fill();
    if (car.index === 0) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}

function drawHud(ctx, state) {
  const hud = playerHud(state);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Top centre: lap + position, the two numbers that matter most.
  panel(ctx, VIEW.width / 2 - 190, 14, 380, 74);
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`LAP ${hud.lap}/${hud.laps}`, VIEW.width / 2 - 88, 58);
  ctx.fillStyle = '#f4f4f6';
  ctx.fillText(`P${hud.position}/${hud.field}`, VIEW.width / 2 + 92, 58);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText(hud.position === 1 ? 'LEADER' : `+${hud.gapSeconds.toFixed(1)}s to leader`, VIEW.width / 2 + 92, 78);
  ctx.fillText(hud.lap === hud.laps ? 'FINAL LAP' : `${hud.laps - hud.lap} to go`, VIEW.width / 2 - 88, 78);

  // Top left: times.
  panel(ctx, 14, 14, 218, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b9c6bf';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('RACE TIME', 28, 38);
  ctx.fillText('LAST LAP', 28, 66);
  ctx.fillText('BEST LAP', 28, 94);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(formatTime(hud.time), 122, 39);
  ctx.fillText(formatTime(hud.lastLap), 122, 67);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(formatTime(hud.bestLap), 122, 95);

  // Top right: live tower.
  panel(ctx, VIEW.width - 196, 14, 182, 26 + state.cars.length * 24);
  ctx.font = '700 14px system-ui, sans-serif';
  (state.order || state.cars).forEach((car, i) => {
    const y = 42 + i * 24;
    ctx.fillStyle = car.roster.color;
    ctx.fillRect(VIEW.width - 182, y - 10, 10, 10);
    ctx.fillStyle = car.index === 0 ? '#ffd23f' : '#eef2f5';
    ctx.fillText(`${i + 1}  ${car.roster.name}`, VIEW.width - 164, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? 'FIN' : `L${Math.min(car.lap, LAPS)}`, VIEW.width - 26, y);
    ctx.textAlign = 'left';
  });

  // Bottom left: minimap.
  panel(ctx, 14, VIEW.height - 186, 232, 172);
  drawMinimap(ctx, state, 22, VIEW.height - 178, 216, 156);

  // Bottom right: speedometer.
  panel(ctx, VIEW.width - 226, VIEW.height - 150, 212, 136);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '800 62px system-ui, sans-serif';
  ctx.fillText(String(hud.speedKmh), VIEW.width - 120, VIEW.height - 74);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('km/h', VIEW.width - 120, VIEW.height - 50);
  // Speed bar.
  const frac = Math.min(1, hud.speedKmh / (560 * KMH_PER_PX));
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(VIEW.width - 206, VIEW.height - 38, 172, 8);
  ctx.fillStyle = frac > 0.85 ? '#e6392b' : '#ffd23f';
  ctx.fillRect(VIEW.width - 206, VIEW.height - 38, 172 * frac, 8);
  ctx.textAlign = 'left';

  // Centre flashes: drift, off-track, GO / FINAL LAP.
  ctx.textAlign = 'center';
  if (hud.drifting) {
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('DRIFT!', VIEW.width / 2, VIEW.height - 120);
  }
  if (!hud.onRoad && state.phase !== PHASE_COUNTDOWN) {
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffb340';
    ctx.fillText('OFF TRACK', VIEW.width / 2, VIEW.height - 88);
  }
  if (state.message && state.time < state.messageUntil) {
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = 'rgba(10,14,12,0.8)';
    ctx.lineWidth = 6;
    ctx.strokeText(state.message, VIEW.width / 2, 190);
    ctx.fillText(state.message, VIEW.width / 2, 190);
  }
  ctx.textAlign = 'left';
}

/** Countdown lights: three reds, then GO. */
function drawCountdown(ctx, state) {
  const remain = state.countdown;
  const lit = remain > 2.4 ? 1 : remain > 1.4 ? 2 : 3;
  ctx.textAlign = 'center';
  panel(ctx, VIEW.width / 2 - 130, 120, 260, 96);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < lit ? '#e6392b' : '#3a3f47';
    ctx.beginPath();
    ctx.arc(VIEW.width / 2 - 62 + i * 62, 158, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('Rev with W — launch on GO!', VIEW.width / 2, 202);
  ctx.textAlign = 'left';
}

function drawTitle(ctx, state, bestLap) {
  // The circuit itself, drawn large: the track you are about to race.
  const cam = { x: 120, y: 60, zoom: Math.min(VIEW.width / 2700, VIEW.height / 2050) };
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  pathTrack(ctx, state.track, cam, (ROAD_HALF + 26) * 2, '#8a8f96');
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2, ASPHALT);
  drawKerbs(ctx, state.track, cam);
  drawStartLine(ctx, state.track, cam);
  for (const car of state.cars) drawCar(ctx, car, cam, car.index === 0, false);

  panel(ctx, VIEW.width / 2 - 330, 46, 660, 150);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText('APEX SERPENT GP', VIEW.width / 2, 108);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Three laps. Six cars. One serpent of a circuit.', VIEW.width / 2, 140);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('Hairpin · chicane · esses — brake early, drift late.', VIEW.width / 2, 166);

  panel(ctx, VIEW.width / 2 - 330, VIEW.height - 196, 660, 150);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to race', VIEW.width / 2, VIEW.height - 152);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('WASD / arrows drive · Space drifts · mouse steers · P pause · M mute', VIEW.width / 2, VIEW.height - 120);
  ctx.fillText(bestLap ? `Your best lap here: ${formatTime(bestLap)}` : 'You start P4 in the vermilion car — hunt the pack down.', VIEW.width / 2, VIEW.height - 92);
  ctx.textAlign = 'left';
}

function drawResults(ctx, state) {
  drawWorld(ctx, state, { list: [] });
  ctx.fillStyle = 'rgba(6,10,9,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = results(state);
  const me = rows.find((r) => r.isPlayer);
  panel(ctx, VIEW.width / 2 - 300, 110, 600, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('🏁 FINISH', VIEW.width / 2, 172);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(me.position === 1 ? 'You win the Apex Serpent GP!' : `You finish P${me.position} of ${rows.length}`, VIEW.width / 2, 206);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  rows.forEach((r, i) => {
    const y = 252 + i * 38;
    ctx.fillStyle = r.color;
    ctx.fillRect(VIEW.width / 2 - 262, y - 13, 14, 14);
    ctx.fillStyle = r.isPlayer ? '#ffd23f' : '#eef2f5';
    ctx.fillText(`P${r.position}  ${r.name}`, VIEW.width / 2 - 238, y);
    ctx.textAlign = 'right';
    ctx.fillText(r.time === null ? 'DNF' : (r.gap === 0 ? formatTime(r.time) : `+${r.gap.toFixed(1)}s`), VIEW.width / 2 + 120, y);
    ctx.fillStyle = '#b9c6bf';
    ctx.fillText(`best ${formatTime(r.bestLap)}`, VIEW.width / 2 + 262, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b9c6bf';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('ENTER — race again · the serpent awaits', VIEW.width / 2, 540);
  ctx.textAlign = 'left';
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,10,9,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('P resumes · R restarts the race', VIEW.width / 2, VIEW.height / 2 + 36);
  ctx.textAlign = 'left';
}

/** Speed streaks at the frame edges: velocity you can see. */
function drawSpeedStreaks(ctx, state) {
  const p = state.cars[0];
  const frac = Math.abs(p.speed) / 560;
  if (frac < 0.55) return;
  ctx.save();
  ctx.strokeStyle = `rgba(244,244,246,${(frac - 0.55) * 0.5})`;
  ctx.lineWidth = 2;
  const cx = VIEW.width / 2;
  const cy = VIEW.height / 2;
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2 + (state.time * 0.7 + i);
    const r0 = 430 + (i % 3) * 40;
    const r1 = r0 + 40 + frac * 60;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

function drawScene(ctx, state, screen, particles, bestLap) {
  if (screen === SCREEN_TITLE) { drawTitle(ctx, state, bestLap); return; }
  if (screen === SCREEN_RESULTS) { drawResults(ctx, state); return; }
  drawWorld(ctx, state, particles);
  drawSpeedStreaks(ctx, state);
  drawHud(ctx, state);
  if (state.phase === PHASE_COUNTDOWN) drawCountdown(ctx, state);
  if (screen === SCREEN_PAUSED) drawPaused(ctx);
}
