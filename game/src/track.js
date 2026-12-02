// The circuit: a closed Catmull-Rom spline through TRACK_POINTS,
// resampled into evenly spaced samples with tangents and curvature.
// Everything that needs to know "where is the road" asks this module:
// physics for surface grip, the AI for its racing line, the world for
// lap progress, and the renderer for the asphalt, kerbs and minimap.

import { ROAD_HALF, TRACK_POINTS } from './config.js';

const SAMPLE_STEP = 8; // world px between centreline samples

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline once; the result is shared everywhere. */
export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) raw.push(catmull(p0, p1, p2, p3, s / steps));
  }
  const m = raw.length;
  const samples = raw.map(([x, y], i) => {
    const prev = raw[(i - 1 + m) % m];
    const next = raw[(i + 1) % m];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    return { x, y, tx: tx / len, ty: ty / len, curve: 0, dist: 0 };
  });
  // Cumulative distance and signed curvature (angle change per sample).
  let total = 0;
  for (let i = 0; i < m; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < m; i += 1) {
    const a = samples[(i - 3 + m) % m];
    const b = samples[(i + 3) % m];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    samples[i].curve = Math.atan2(cross, dot); // signed; + = turning left
  }
  // Smooth curvature so the AI brakes for corners, not noise.
  const smoothed = samples.map((s, i) => {
    let sum = 0;
    for (let k = -4; k <= 4; k += 1) sum += samples[(i + k + m) % m].curve;
    return sum / 9;
  });
  samples.forEach((s, i) => { s.curve = smoothed[i]; });

  // The racing line: shift the centreline toward each corner's apex,
  // more where the road bends harder. AI cars chase this line.
  const line = samples.map((s) => {
    const apex = Math.max(-1, Math.min(1, -s.curve * 6));
    const off = apex * ROAD_HALF * 0.55;
    return { x: s.x - s.ty * off, y: s.y + s.tx * off };
  });

  return { samples, line, length: total, count: m };
}

/** Sample index nearest to (x, y), searching near a hint for speed. */
export function nearestIndex(track, x, y, hint = -1) {
  const { samples, count } = track;
  let best = 0;
  let bestD = Infinity;
  if (hint >= 0) {
    for (let k = -40; k <= 40; k += 1) {
      const i = (hint + k + count) % count;
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (bestD < 220 * 220) return best;
  }
  for (let i = 0; i < count; i += 1) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * Where a point sits relative to the road at sample i: signed lateral
 * offset (px, + = left of travel) and whether it is on the asphalt.
 */
export function roadAt(track, i, x, y) {
  const s = track.samples[i];
  const dx = x - s.x;
  const dy = y - s.y;
  const lateral = -dx * s.ty + dy * s.tx;
  const along = dx * s.tx + dy * s.ty;
  return { lateral, along, onRoad: Math.abs(lateral) <= ROAD_HALF + 6 };
}

/** A point `ahead` px along the centreline from sample i, offset sideways. */
export function pointAhead(track, i, ahead, lateral = 0) {
  const steps = Math.round(ahead / SAMPLE_STEP);
  const j = (i + steps) % track.count;
  const s = track.samples[j];
  return { x: s.x - s.ty * lateral, y: s.y + s.tx * lateral, index: j, curve: s.curve };
}

/** The hardest bend in the next `ahead` px — the AI's braking cue. */
export function maxCurveAhead(track, i, ahead) {
  const steps = Math.round(ahead / SAMPLE_STEP);
  let worst = 0;
  for (let k = 0; k <= steps; k += 2) {
    const c = Math.abs(track.samples[(i + k) % track.count].curve);
    if (c > worst) worst = c;
  }
  return worst;
}

/** World bounds of the whole circuit (for the minimap and title map). */
export function trackBounds(track) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const s of track.samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  return { minX, minY, maxX, maxY };
}
