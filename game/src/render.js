// Rendering: the circuit (themed ground, asphalt, kerbs, start
// gantry, scenery), the cars (three silhouettes you can tell apart
// blindfolded), the camera that follows the player, and the HUD —
// lap counter, race position, speed readout, minimap with live
// dots, countdown lights and the results table. Night racing at
// Luna Bay adds headlight cones and glowing edge lights. The
// interface stays off the road: panels hug the corners.

import { KMH_PER_PX, LAPS, PHYS, ROAD_HALF, VIEW } from './config.js';
import { trackBounds } from './track.js';
import { drawParticles } from './particles.js';
import { CAR_CLASSES, classById } from './cars.js';
import { TRACK_DEFS } from './tracks.js';
import { buildTrack } from './track.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, formatTime, playerHud, results } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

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
  const zoom = 1.04 - Math.min(0.2, Math.abs(p.speed) / 3000);
  const lookX = p.x + p.vx * 0.3;
  const lookY = p.y + p.vy * 0.3;
  const w = VIEW.width / zoom;
  const h = VIEW.height / zoom;
  return { x: lookX - w / 2, y: lookY - h / 2, w, h, zoom };
}

function toScreen(cam, x, y) {
  return [(x - cam.x) * cam.zoom, (y - cam.y) * cam.zoom];
}

function pathTrack(ctx, track, cam, width, style) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width * cam.zoom;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const [x, y] = toScreen(cam, s.x, s.y);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
}

/** Red/white kerb blocks on both edges, denser where the road bends. */
function drawKerbs(ctx, track, cam, night) {
  const n = track.count;
  for (let i = 0; i < n; i += 3) {
    const s = track.samples[i];
    const bend = Math.abs(s.curve);
    if (bend < 0.012 && i % 9 !== 0) continue;
    const side = s.curve > 0 ? 1 : -1; // outside of the bend
    for (const sgn of [side, -side]) {
      const off = sgn * (ROAD_HALF + 7);
      const [x, y] = toScreen(cam, s.x - s.ty * off, s.y + s.tx * off);
      if (x < -30 || y < -30 || x > VIEW.width + 30 || y > VIEW.height + 30) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(s.ty, s.tx));
      ctx.fillStyle = (Math.floor(i / 3) % 2 === 0) ? '#d7263d' : (night ? '#ffe9a8' : '#f4f4f6');
      ctx.fillRect(-9 * cam.zoom, -4.5 * cam.zoom, 18 * cam.zoom, 9 * cam.zoom);
      ctx.restore();
    }
  }
}

/** Glowing edge lights that stitch the night circuit together. */
function drawEdgeLights(ctx, track, cam) {
  ctx.save();
  for (let i = 0; i < track.count; i += 6) {
    const s = track.samples[i];
    for (const sgn of [1, -1]) {
      const off = sgn * (ROAD_HALF + 20);
      const [x, y] = toScreen(cam, s.x - s.ty * off, s.y + s.tx * off);
      if (x < -20 || y < -20 || x > VIEW.width + 20 || y > VIEW.height + 20) continue;
      ctx.fillStyle = 'rgba(255,214,120,0.25)';
      ctx.beginPath();
      ctx.arc(x, y, 7 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd678';
      ctx.beginPath();
      ctx.arc(x, y, 2.6 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Trees, tire stacks and the grandstand — life off the asphalt. */
function drawScenery(ctx, state, cam) {
  const theme = state.trackDef.theme;
  const { trees, tires, stand } = state.track.scenery;
  // Tire stacks first (they hug the kerbs): a pair of stacks seen
  // from above — black tire, white wall, red hub.
  for (const t of tires) {
    const [x, y] = toScreen(cam, t.x, t.y);
    if (x < -50 || y < -50 || x > VIEW.width + 50 || y > VIEW.height + 50) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t.angle);
    const z = cam.zoom;
    for (const k of [-11, 11]) {
      ctx.fillStyle = '#14161c';
      ctx.beginPath();
      ctx.arc(k * z, 0, 9.5 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4f4f6';
      ctx.beginPath();
      ctx.arc(k * z, 0, 5.8 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7263d';
      ctx.beginPath();
      ctx.arc(k * z, 0, 2.8 * z, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // Trees: trunk shadow, dark canopy, lit top.
  for (const t of trees) {
    const [x, y] = toScreen(cam, t.x, t.y);
    const r = t.r * cam.zoom;
    if (x < -60 || y < -60 || x > VIEW.width + 60 || y > VIEW.height + 60) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(x + 3 * cam.zoom, y + 4 * cam.zoom, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.tree;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.treeTop;
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstand by the start line: roof, crowd rows, banner.
  {
    const [x, y] = toScreen(cam, stand.x, stand.y);
    if (x > -220 && y > -160 && x < VIEW.width + 220 && y < VIEW.height + 160) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(stand.angle);
      const z = cam.zoom;
      ctx.fillStyle = '#22242c';
      ctx.fillRect(-95 * z, -38 * z, 190 * z, 76 * z);
      ctx.fillStyle = '#3a3f47'; // roof band
      ctx.fillRect(-95 * z, -38 * z, 190 * z, 9 * z);
      const crowd = ['#ffd23f', '#e6392b', '#2b6fe6', '#f4f4f6', '#12b76a', '#8e44ec'];
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 13; col += 1) {
          ctx.fillStyle = crowd[(row * 7 + col * 3) % crowd.length];
          ctx.beginPath();
          ctx.arc((-84 + col * 14) * z, (-16 + row * 13) * z, 4.6 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(-95 * z, 24 * z, 190 * z, 14 * z);
      ctx.fillStyle = '#14161c';
      ctx.font = `800 ${Math.round(11 * z)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(state.trackDef.name, 0, 35 * z);
      ctx.restore();
    }
  }
}

/** The chequered start/finish line and the gantry that spans it. */
function drawStartLine(ctx, state, cam) {
  const track = state.track;
  const s = track.samples[0];
  const [x, y] = toScreen(cam, s.x, s.y);
  const z = cam.zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cell = (ROAD_HALF * 2) / 8;
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f8fa' : '#14161c';
      ctx.fillRect((r - 1) * 9 * z, (-ROAD_HALF + c * cell) * z, 9 * z, cell * z);
    }
  }
  // Gantry posts off the road, beam and start lights over it.
  ctx.fillStyle = '#22242c';
  ctx.fillRect(-4 * z, -(ROAD_HALF + 26) * z, 8 * z, 22 * z);
  ctx.fillRect(-4 * z, (ROAD_HALF + 4) * z, 8 * z, 22 * z);
  ctx.fillRect(-5 * z, -(ROAD_HALF + 14) * z, 10 * z, (ROAD_HALF * 2 + 28) * z);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(-5 * z, -(ROAD_HALF + 14) * z, 10 * z, 4 * z);
  ctx.fillRect(-5 * z, (ROAD_HALF + 10) * z, 10 * z, 4 * z);
  // Start lights on the beam: reds during the countdown, green after.
  const racing = state.phase !== PHASE_COUNTDOWN;
  const lit = racing ? 0 : (state.countdown > 2.4 ? 1 : state.countdown > 1.4 ? 2 : 3);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = racing ? '#12b76a' : (i < lit ? '#e6392b' : '#3a3f47');
    ctx.beginPath();
    ctx.arc(0, (-26 + i * 26) * z, 7 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Corner boards: white chevrons on the outside of the big bends. */
function drawCornerBoards(ctx, track, cam) {
  const n = track.count;
  for (let i = 60; i < n; i += 36) {
    const s = track.samples[i];
    if (Math.abs(s.curve) < 0.1) continue;
    const off = (s.curve > 0 ? 1 : -1) * (ROAD_HALF + 30);
    const [x, y] = toScreen(cam, s.x - s.ty * off, s.y + s.tx * off);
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

/**
 * One car's body, nose-east, drawn at the origin at unit scale.
 * The three classes are three silhouettes a thumbnail can tell
 * apart: the dart is a long needle with a dorsal fin, the wing
 * car is all rear wing and sidepods, the bruiser is a wide box
 * with a bull bar and roof rack. Every body gets a dark outline
 * and a white number roundel so the shape survives being shrunk
 * to contact-sheet size. Shared by the race and title cards.
 */
function drawCarShape(ctx, classId, color, accent, steer) {
  const wheel = (wx, wy, w, h, s) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(s);
    ctx.fillStyle = '#14161c';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#3a3f47';
    ctx.fillRect(-w / 4, -h / 4, w / 2, h / 2);
    ctx.restore();
  };
  const outline = () => {
    ctx.strokeStyle = 'rgba(8,10,14,0.9)';
    ctx.lineWidth = 1.7;
    ctx.stroke();
  };
  const roundel = (x, y, r) => {
    ctx.fillStyle = '#f4f4f6';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14161c';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  };
  if (classId === 'dart') {
    wheel(18, -9, 11, 5, steer * 0.8);
    wheel(18, 9, 11, 5, steer * 0.8);
    wheel(-16, -9, 12, 6, 0);
    wheel(-16, 9, 12, 6, 0);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(35, 0); // needle nose, longer than the other cars
    ctx.lineTo(14, -3.2);
    ctx.lineTo(-6, -5.2);
    ctx.lineTo(-20, -5.8);
    ctx.lineTo(-23, 0);
    ctx.lineTo(-20, 5.8);
    ctx.lineTo(-6, 5.2);
    ctx.lineTo(14, 3.2);
    ctx.closePath();
    ctx.fill();
    outline();
    ctx.fillStyle = accent;
    ctx.fillRect(-4, -4.4, 28, 2.1); // twin stripes
    ctx.fillRect(-4, 2.3, 28, 2.1);
    ctx.fillStyle = '#14161c';
    ctx.beginPath(); // dorsal fin: the dart's shark silhouette
    ctx.moveTo(-20, 0);
    ctx.lineTo(-9, -3.4);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-9, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-26, -8.5, 4, 17); // small rear wing
    ctx.fillRect(27, -6.5, 3.5, 13); // slim front wing
    ctx.fillStyle = '#20242e';
    ctx.beginPath();
    ctx.ellipse(-3, 0, 6.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    roundel(-3, 0, 2.3);
  } else if (classId === 'bruiser') {
    wheel(14, -14, 13, 9, steer * 0.7);
    wheel(14, 14, 13, 9, steer * 0.7);
    wheel(-14, -14, 14, 10, 0);
    wheel(-14, 14, 14, 10, 0);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(23, -9);
    ctx.lineTo(25, 0);
    ctx.lineTo(23, 9);
    ctx.lineTo(8, 12.5);
    ctx.lineTo(-17, 12.5);
    ctx.lineTo(-22, 6);
    ctx.lineTo(-22, -6);
    ctx.lineTo(-17, -12.5);
    ctx.lineTo(8, -12.5);
    ctx.closePath();
    ctx.fill();
    outline();
    ctx.fillStyle = accent;
    ctx.fillRect(-19, -12.5, 7, 25); // tail band
    ctx.fillStyle = '#14161c';
    ctx.fillRect(22, -11, 4.5, 22); // bull bar
    ctx.fillRect(22, -11, 4.5, 3);
    ctx.fillRect(-24, -13, 3.5, 26); // spoiler lip
    ctx.fillStyle = '#20242e';
    ctx.fillRect(-9, -5.5, 14, 11); // roof block
    ctx.fillStyle = accent;
    ctx.fillRect(2, -2.5, 4, 5); // roof scoop
    ctx.fillStyle = '#14161c';
    ctx.fillRect(-8, -8, 12, 1.8); // roof rack rails
    ctx.fillRect(-8, 6.2, 12, 1.8);
    roundel(-2, 0, 2.6);
  } else {
    // wing: wide body, sidepods, the big rear wing.
    wheel(14, -12.5, 11, 6, steer * 0.8);
    wheel(14, 12.5, 11, 6, steer * 0.8);
    wheel(-14, -12.5, 12, 7, 0);
    wheel(-14, 12.5, 12, 7, 0);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(11, -5);
    ctx.lineTo(-2, -7);
    ctx.lineTo(-6, -12); // sidepod shoulder
    ctx.lineTo(-18, -11);
    ctx.lineTo(-21, 0);
    ctx.lineTo(-18, 11);
    ctx.lineTo(-6, 12);
    ctx.lineTo(-2, 7);
    ctx.lineTo(11, 5);
    ctx.closePath();
    ctx.fill();
    outline();
    ctx.fillStyle = accent;
    ctx.fillRect(-2, -3.5, 18, 7); // centre stripe
    ctx.fillStyle = '#14161c';
    ctx.fillRect(-25, -17, 6, 34); // the wide rear wing, endplates out
    ctx.fillStyle = accent;
    ctx.fillRect(-25, -17, 6, 4.5);
    ctx.fillRect(-25, 12.5, 6, 4.5);
    ctx.fillStyle = '#14161c';
    ctx.fillRect(20, -12, 4, 24); // front wing
    ctx.fillRect(20, -12, 7, 2.4); // front endplates
    ctx.fillRect(20, 9.6, 7, 2.4);
    ctx.fillStyle = '#20242e';
    ctx.beginPath();
    ctx.ellipse(-3, 0, 7, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    roundel(-3, 0, 2.6);
  }
}

/** A headlight cone thrown ahead of a car on the night circuit. */
function drawHeadlights(ctx, car, cam) {
  const [x, y] = toScreen(cam, car.x, car.y);
  if (x < -220 || y < -220 || x > VIEW.width + 220 || y > VIEW.height + 220) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.angle);
  const z = cam.zoom;
  const grad = ctx.createRadialGradient(18 * z, 0, 4, 18 * z, 0, 190 * z);
  grad.addColorStop(0, 'rgba(255,230,160,0.34)');
  grad.addColorStop(1, 'rgba(255,230,160,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(16 * z, -5 * z);
  ctx.lineTo(195 * z, -52 * z);
  ctx.lineTo(195 * z, 52 * z);
  ctx.lineTo(16 * z, 5 * z);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(19 * z, -5 * z, 2.4 * z, 0, Math.PI * 2);
  ctx.arc(19 * z, 5 * z, 2.4 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** One car on the road: shadow, exhaust flame, body, name tag. */
function drawCar(ctx, car, cam, isPlayer, showLabel = true) {
  const [x, y] = toScreen(cam, car.x, car.y);
  if (x < -90 || y < -90 || x > VIEW.width + 90 || y > VIEW.height + 90) return;
  const z = cam.zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.angle);
  ctx.scale(z * 1.38, z * 1.38);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 26, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Exhaust flame at full chat: speed you can see in a still.
  if (Math.abs(car.speed) > 360) {
    ctx.fillStyle = 'rgba(255,150,40,0.85)';
    ctx.beginPath();
    ctx.moveTo(-24, -3);
    ctx.lineTo(-24 - (Math.abs(car.speed) - 360) / 14, 0);
    ctx.lineTo(-24, 3);
    ctx.closePath();
    ctx.fill();
  }
  drawCarShape(ctx, car.classId, car.roster.color, car.roster.accent, car.steer);
  ctx.restore();

  if (!showLabel) return;
  ctx.save();
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,14,12,0.55)';
  const label = isPlayer ? '▼ YOU' : car.roster.name;
  const w = ctx.measureText(label).width + 12;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 38 * z, w, 17, 5);
  ctx.fill();
  ctx.fillStyle = isPlayer ? '#ffd23f' : '#eef2f5';
  ctx.fillText(label, x, y - 25 * z);
  ctx.restore();
}

function drawWorld(ctx, state, particles) {
  const cam = cameraFor(state);
  const theme = state.trackDef.theme;
  const night = state.trackDef.night;
  // Ground with mowing / shore stripes.
  ctx.fillStyle = theme.groundA;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = theme.groundB;
  ctx.globalAlpha = night ? 0.4 : 1; // mowing stripes, muted after dark
  const stripe = 120 * cam.zoom;
  const ox = ((-cam.x * cam.zoom) % (stripe * 2) + stripe * 2) % (stripe * 2);
  for (let x = ox - stripe * 2; x < VIEW.width; x += stripe * 2) ctx.fillRect(x, 0, stripe, VIEW.height);
  ctx.globalAlpha = 1;
  // The bay inside the Luna Bay loop.
  if (theme.water) {
    const b = trackBounds(state.track);
    const [cx, cy] = toScreen(cam, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    ctx.fillStyle = theme.water;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (b.maxX - b.minX) * 0.24 * cam.zoom, (b.maxY - b.minY) * 0.2 * cam.zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,240,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Run-off apron, asphalt, centre dashes.
  pathTrack(ctx, state.track, cam, (ROAD_HALF + 26) * 2, theme.apron);
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2 + 6, theme.asphaltEdge);
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2, theme.asphalt);
  ctx.setLineDash([16 * cam.zoom, 22 * cam.zoom]);
  pathTrack(ctx, state.track, cam, 3.4, night ? 'rgba(255,233,168,0.65)' : 'rgba(244,244,246,0.5)');
  ctx.setLineDash([]);
  drawKerbs(ctx, state.track, cam, night);
  if (night) drawEdgeLights(ctx, state.track, cam);
  drawScenery(ctx, state, cam);
  drawCornerBoards(ctx, state.track, cam);
  drawStartLine(ctx, state, cam);
  // Skid marks and smoke under the cars make slides readable.
  drawParticles(ctx, particles, cam);
  if (night) for (const car of state.cars) drawHeadlights(ctx, car, cam);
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

/** The minimap: the whole circuit with a dot per car. */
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

  // Top left: times, circuit and class.
  panel(ctx, 14, 14, 218, 118);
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
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#8fd0ff';
  ctx.fillText(`${hud.trackName} · ${hud.className}`, 28, 118);

  // Top right: live tower with each car's class initial.
  panel(ctx, VIEW.width - 196, 14, 182, 26 + state.cars.length * 24);
  ctx.font = '700 14px system-ui, sans-serif';
  (state.order || state.cars).forEach((car, i) => {
    const y = 42 + i * 24;
    ctx.fillStyle = car.roster.color;
    ctx.fillRect(VIEW.width - 182, y - 10, 10, 10);
    ctx.fillStyle = car.index === 0 ? '#ffd23f' : '#eef2f5';
    ctx.fillText(`${i + 1}  ${car.roster.name}`, VIEW.width - 164, y);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(car.classId[0].toUpperCase(), VIEW.width - 66, y);
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = car.index === 0 ? '#ffd23f' : '#eef2f5';
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? 'FIN' : `L${Math.min(car.lap, LAPS)}`, VIEW.width - 26, y);
    ctx.textAlign = 'left';
  });

  // Bottom left: minimap.
  panel(ctx, 14, VIEW.height - 186, 232, 172);
  drawMinimap(ctx, state, 22, VIEW.height - 178, 216, 156);

  // Bottom right: speedometer, scaled to the player's class.
  panel(ctx, VIEW.width - 226, VIEW.height - 150, 212, 136);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '800 62px system-ui, sans-serif';
  ctx.fillText(String(hud.speedKmh), VIEW.width - 120, VIEW.height - 74);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('km/h', VIEW.width - 120, VIEW.height - 50);
  const topKmh = PHYS.topSpeed * state.cars[0].classStats.topSpeed * 1.14 * KMH_PER_PX;
  const frac = Math.min(1, hud.speedKmh / topKmh);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(VIEW.width - 206, VIEW.height - 38, 172, 8);
  ctx.fillStyle = frac > 0.85 ? '#e6392b' : '#ffd23f';
  ctx.fillRect(VIEW.width - 206, VIEW.height - 38, 172 * frac, 8);
  ctx.textAlign = 'left';

  // Centre flashes: overtake, drift, off-track, GO / FINAL LAP.
  ctx.textAlign = 'center';
  if (state.overtake && state.time < state.overtake.until) {
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillStyle = '#7dff8a';
    ctx.strokeStyle = 'rgba(10,14,12,0.85)';
    ctx.lineWidth = 5;
    const text = `▲ OVERTAKE! P${state.overtake.position}`;
    ctx.strokeText(text, VIEW.width / 2, VIEW.height - 162);
    ctx.fillText(text, VIEW.width / 2, VIEW.height - 162);
  }
  if (state.bestLapFlash && state.time < state.bestLapFlash.until) {
    // Purple, the timing-screen colour for a personal best.
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillStyle = '#e08aff';
    ctx.strokeStyle = 'rgba(10,14,12,0.85)';
    ctx.lineWidth = 5;
    const text = `★ BEST LAP ${formatTime(state.bestLapFlash.lapTime)}`;
    ctx.strokeText(text, VIEW.width / 2, VIEW.height - 204);
    ctx.fillText(text, VIEW.width / 2, VIEW.height - 204);
  }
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

/** A mini circuit outline for the title-screen track cards. */
function drawTrackMini(ctx, def, x, y, w, h, selected) {
  const track = buildTrack(def.points);
  const b = trackBounds(track);
  const s = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
  const ox = x + (w - (b.maxX - b.minX) * s) / 2;
  const oy = y + (h - (b.maxY - b.minY) * s) / 2;
  ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(244,244,246,0.7)';
  ctx.lineWidth = selected ? 4 : 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    const px = ox + (sm.x - b.minX) * s;
    const py = oy + (sm.y - b.minY) * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  const s0 = track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(ox + (s0.x - b.minX) * s - 3, oy + (s0.y - b.minY) * s - 3, 6, 6);
}

/** One stat bar (SPD/GRP/ACC) on a title car card. */
function drawStatBar(ctx, label, value, x, y) {
  ctx.fillStyle = '#b9c6bf';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  for (let i = 0; i < 5; i += 1) {
    ctx.fillStyle = i < value ? '#ffd23f' : 'rgba(255,255,255,0.16)';
    ctx.fillRect(x + 34 + i * 13, y - 4, 10, 8);
  }
}

function drawTitle(ctx, state, bestLap) {
  const theme = state.trackDef.theme;
  // The selected circuit itself, drawn large behind the panels.
  const b = trackBounds(state.track);
  const zoom = Math.min(VIEW.width / (b.maxX - b.minX + 320), VIEW.height / (b.maxY - b.minY + 320));
  const cam = {
    x: (b.minX + b.maxX) / 2 - VIEW.width / zoom / 2,
    y: (b.minY + b.maxY) / 2 - VIEW.height / zoom / 2,
    zoom,
  };
  ctx.fillStyle = theme.groundA;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  if (theme.water) {
    const [cx, cy] = toScreen(cam, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    ctx.fillStyle = theme.water;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (b.maxX - b.minX) * 0.24 * zoom, (b.maxY - b.minY) * 0.2 * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  pathTrack(ctx, state.track, cam, (ROAD_HALF + 26) * 2, theme.apron);
  pathTrack(ctx, state.track, cam, ROAD_HALF * 2, theme.asphalt);
  drawKerbs(ctx, state.track, cam, state.trackDef.night);
  drawStartLine(ctx, state, cam);
  for (const car of state.cars) drawCar(ctx, car, cam, car.index === 0, false);

  panel(ctx, VIEW.width / 2 - 350, 30, 700, 128);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 50px system-ui, sans-serif';
  ctx.fillText('APEX SERPENT GP', VIEW.width / 2, 88);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Three laps · six cars · three classes · two circuits', VIEW.width / 2, 118);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('Pick a car and a circuit, then hunt the pack down from P4.', VIEW.width / 2, 142);

  // Selection panel: car cards left, circuit cards right.
  const px = VIEW.width / 2 - 470;
  const py = VIEW.height - 318;
  panel(ctx, px, py, 940, 252);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText('YOUR CAR  (C)', px + 22, py + 30);
  ctx.fillText('CIRCUIT  (T)', px + 512, py + 30);

  CAR_CLASSES.forEach((cls, i) => {
    const cy = py + 44 + i * 66;
    const selected = state.playerClass === cls.id;
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(px + 16, cy, 462, 58, 8);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(px + 72, cy + 29);
    ctx.scale(1.5, 1.5);
    drawCarShape(ctx, cls.id, '#e6392b', '#ffd23f', 0);
    ctx.restore();
    ctx.fillStyle = selected ? '#ffd23f' : '#f4f4f6';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(cls.name, px + 132, cy + 22);
    ctx.fillStyle = '#b9c6bf';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(cls.tagline, px + 132, cy + 40);
    drawStatBar(ctx, 'SPD', cls.bars.speed, px + 370, cy + 14);
    drawStatBar(ctx, 'GRP', cls.bars.grip, px + 370, cy + 30);
    drawStatBar(ctx, 'ACC', cls.bars.accel, px + 370, cy + 46);
  });

  TRACK_DEFS.forEach((def, i) => {
    const cy = py + 44 + i * 100;
    const selected = state.trackDef.id === def.id;
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(px + 506, cy, 418, 92, 8);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawTrackMini(ctx, def, px + 520, cy + 8, 150, 76, selected);
    ctx.fillStyle = selected ? '#ffd23f' : '#f4f4f6';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText(def.name, px + 688, cy + 36);
    ctx.fillStyle = '#b9c6bf';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(def.tagline, px + 688, cy + 58);
  });

  panel(ctx, VIEW.width / 2 - 470, VIEW.height - 58, 940, 50);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to race', VIEW.width / 2, VIEW.height - 32);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#b9c6bf';
  ctx.fillText('WASD / arrows drive · Space drifts · mouse steers · C car · T circuit · P pause · M mute', VIEW.width / 2, VIEW.height - 12);
  if (bestLap) {
    ctx.fillText(`Your best lap on ${state.trackDef.name}: ${formatTime(bestLap)}`, VIEW.width / 2, py - 12);
  }
  ctx.textAlign = 'left';
}

/**
 * The podium: the top three cars on their steps, winner highest
 * in the middle. A finish line means something when the race
 * ends on a podium, not just a table — and the three silhouettes
 * side by side show the classes apart at a glance.
 */
function drawPodium(ctx, state, rows) {
  const base = 392;
  const steps = [
    { row: rows[1], x: VIEW.width / 2 - 205, h: 52, medal: '#c0c8d0' },
    { row: rows[0], x: VIEW.width / 2 - 68, h: 82, medal: '#ffd23f' },
    { row: rows[2], x: VIEW.width / 2 + 69, h: 36, medal: '#e09a5a' },
  ];
  for (const s of steps) {
    if (!s.row) continue;
    const car = state.cars.find((c) => c.roster.name === s.row.name);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(s.x, base - s.h, 136, s.h);
    ctx.fillStyle = s.medal;
    ctx.fillRect(s.x, base - s.h, 136, 6);
    ctx.fillStyle = '#f4f4f6';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(s.row.position), s.x + 68, base - 10);
    if (car) {
      // Ground the car on its step: a soft shadow under the
      // wheels, and a gold glow behind the winner.
      if (s.row.position === 1) {
        const glow = ctx.createRadialGradient(s.x + 68, base - s.h - 26, 4, s.x + 68, base - s.h - 26, 76);
        glow.addColorStop(0, 'rgba(255,210,63,0.32)');
        glow.addColorStop(1, 'rgba(255,210,63,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(s.x - 8, base - s.h - 102, 152, 152);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(s.x + 68, base - s.h - 3, 46, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(s.x + 68, base - s.h - 26);
      ctx.scale(1.55, 1.55);
      drawCarShape(ctx, car.classId, car.roster.color, car.roster.accent, 0);
      ctx.restore();
    }
    ctx.fillStyle = s.row.isPlayer ? '#ffd23f' : '#eef2f5';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(s.row.isPlayer ? 'YOU' : s.row.name, s.x + 68, base - s.h - 52);
  }
  ctx.textAlign = 'left';
}

function drawResults(ctx, state) {
  drawWorld(ctx, state, { list: [] });
  ctx.fillStyle = 'rgba(6,10,9,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = results(state);
  const me = rows.find((r) => r.isPlayer);
  panel(ctx, VIEW.width / 2 - 310, 62, 620, 560);
  // Confetti over the ceremony: the finish-line burst, kept
  // falling behind the results. Seeded from the race seed so a
  // given race always celebrates the same way.
  {
    let s = (state.seed * 2654435761) >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const colors = ['#ffd23f', '#c0c8d0', '#e09a5a', '#7dff8a', '#8fd0ff', '#ff7d9c'];
    for (let i = 0; i < 110; i += 1) {
      const x = VIEW.width / 2 - 300 + rnd() * 600;
      const y = 70 + ((rnd() * 540 + state.time * (14 + rnd() * 22)) % 540);
      const w = 5 + rnd() * 6;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rnd() * Math.PI);
      ctx.globalAlpha = 0.45 + rnd() * 0.5;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-w / 2, -w / 4, w, w / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 42px system-ui, sans-serif';
  ctx.fillText('🏁 FINISH', VIEW.width / 2, 126);
  ctx.fillStyle = '#f4f4f6';
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText(me.position === 1 ? `You win at ${state.trackDef.name}!` : `You finish P${me.position} of ${rows.length} at ${state.trackDef.name}`, VIEW.width / 2, 160);
  drawPodium(ctx, state, rows);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const medals = ['#ffd23f', '#c0c8d0', '#e09a5a'];
  rows.forEach((r, i) => {
    const y = 434 + i * 28;
    if (i < 3) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(VIEW.width / 2 - 284, y - 19, 568, 26);
    }
    ctx.fillStyle = medals[i] || r.color;
    ctx.fillRect(VIEW.width / 2 - 272, y - 13, 14, 14);
    ctx.fillStyle = r.isPlayer ? '#ffd23f' : '#eef2f5';
    ctx.fillText(`P${r.position}  ${r.name}`, VIEW.width / 2 - 248, y);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(r.className, VIEW.width / 2 - 150, y);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = r.isPlayer ? '#ffd23f' : '#eef2f5';
    ctx.textAlign = 'right';
    ctx.fillText(r.time === null ? 'DNF' : (r.gap === 0 ? formatTime(r.time) : `+${r.gap.toFixed(1)}s`), VIEW.width / 2 + 120, y);
    ctx.fillStyle = '#b9c6bf';
    ctx.fillText(`best ${formatTime(r.bestLap)}`, VIEW.width / 2 + 272, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b9c6bf';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('ENTER — race again · C / T on the title change car and circuit', VIEW.width / 2, 604);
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
  const frac = Math.abs(p.speed) / (PHYS.topSpeed * p.classStats.topSpeed);
  if (frac < 0.42) return;
  ctx.save();
  ctx.strokeStyle = `rgba(244,244,246,${(frac - 0.42) * 0.55})`;
  ctx.lineWidth = 2.4;
  const cx = VIEW.width / 2;
  const cy = VIEW.height / 2;
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2 + (state.time * 0.9 + i * 1.7);
    const r0 = 400 + (i % 3) * 45;
    const r1 = r0 + 55 + frac * 95;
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
