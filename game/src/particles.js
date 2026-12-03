// Tire smoke, kerb sparks, grass dust and finish-line confetti.
// One small pool of particles in world space; render.js draws them
// under and over the cars so speed and slides read without sound.

const MAX = 1200;

export function createParticles() {
  return { list: [] };
}

function spawn(p, x, y, vx, vy, life, size, color, grow = 0, kind = 'puff') {
  if (p.list.length >= MAX) p.list.shift();
  p.list.push({ x, y, vx, vy, life, maxLife: life, size, color, grow, kind, rot: Math.random() * Math.PI });
}

/**
 * Twin dark skid streaks left on the asphalt by sliding rear
 * tires — one per wheel, long-lived so a drift through a corner
 * paints the whole arc and the slide reads in a still frame.
 */
export function emitSkid(p, car) {
  const back = 17;
  const bx = car.x - Math.cos(car.angle) * back;
  const by = car.y - Math.sin(car.angle) * back;
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  for (const side of [-8, 8]) {
    const q = {
      x: bx + px * side, y: by + py * side, vx: 0, vy: 0,
      life: 10, maxLife: 10, size: 11, color: 'rgba(10,11,14,0.62)', grow: 0, kind: 'skid', rot: car.angle,
    };
    if (p.list.length >= MAX) p.list.shift();
    p.list.push(q);
  }
}

/** Smoke off both rear tires while a car slides: big, pale, billowing. */
export function emitDriftSmoke(p, car) {
  const back = 18;
  const bx = car.x - Math.cos(car.angle) * back;
  const by = car.y - Math.sin(car.angle) * back;
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  for (const side of [-8, 8]) {
    spawn(p, bx + px * side, by + py * side,
      -car.vx * 0.14 + (Math.random() - 0.5) * 36, -car.vy * 0.14 + (Math.random() - 0.5) * 36,
      0.7 + Math.random() * 0.35, 11, 'rgba(238,241,245,0.6)', 34);
  }
}

/** Brown dust kicked up on the grass. */
export function emitGrassDust(p, car) {
  spawn(p, car.x, car.y, -car.vx * 0.2 + (Math.random() - 0.5) * 40, -car.vy * 0.2 + (Math.random() - 0.5) * 40,
    0.5, 6, 'rgba(160,130,80,0.6)', 18);
}

/** Orange sparks off the barrier — a scrape you can see, not just hear. */
export function emitSparks(p, car) {
  for (let i = 0; i < 18; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const sp = 70 + Math.random() * 200;
    spawn(p, car.x, car.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.34, 2.8, '#ffb340');
  }
}

/** Confetti burst over the finish line. */
export function emitConfetti(p, x, y) {
  const colors = ['#e6392b', '#ffd23f', '#2b6fe6', '#12b76a', '#8e44ec', '#ffffff'];
  for (let i = 0; i < 90; i += 1) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
    const sp = 120 + Math.random() * 260;
    spawn(p, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 1.4 + Math.random(), 4, colors[i % colors.length]);
  }
}

export function stepParticles(p, dt) {
  for (let i = p.list.length - 1; i >= 0; i -= 1) {
    const q = p.list[i];
    q.life -= dt;
    if (q.life <= 0) { p.list.splice(i, 1); continue; }
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vx *= 0.96;
    q.vy *= 0.96;
    if (q.kind !== 'skid') q.vy += 26 * dt; // a whisper of gravity so confetti settles
    q.size += q.grow * dt;
    if (q.kind !== 'skid') q.rot += dt * 3;
  }
}

export function drawParticles(ctx, p, cam) {
  for (const q of p.list) {
    const x = (q.x - cam.x) * cam.zoom;
    const y = (q.y - cam.y) * cam.zoom;
    if (x < -60 || y < -60 || x > 1340 || y > 860) continue;
    const alpha = Math.max(0, q.life / q.maxLife);
    ctx.save();
    ctx.globalAlpha = q.kind === 'skid' ? Math.min(1, alpha * 1.6) : alpha;
    ctx.fillStyle = q.color;
    ctx.translate(x, y);
    ctx.rotate(q.rot);
    const size = q.size * cam.zoom;
    if (q.kind === 'skid') ctx.fillRect(-size, -size * 0.32, size * 2, size * 0.64);
    else ctx.fillRect(-size / 2, -size / 2, size, size * 0.7);
    ctx.restore();
  }
}
