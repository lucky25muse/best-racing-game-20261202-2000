// Tire smoke, kerb sparks, grass dust and finish-line confetti.
// One small pool of particles in world space; render.js draws them
// under and over the cars so speed and slides read without sound.

const MAX = 420;

export function createParticles() {
  return { list: [] };
}

function spawn(p, x, y, vx, vy, life, size, color, grow = 0, kind = 'puff') {
  if (p.list.length >= MAX) p.list.shift();
  p.list.push({ x, y, vx, vy, life, maxLife: life, size, color, grow, kind, rot: Math.random() * Math.PI });
}

/** A dark skid streak left on the asphalt by a sliding rear tire. */
export function emitSkid(p, car) {
  const back = 14;
  const bx = car.x - Math.cos(car.angle) * back;
  const by = car.y - Math.sin(car.angle) * back;
  const q = { x: bx, y: by, vx: 0, vy: 0, life: 5, maxLife: 5, size: 9, color: 'rgba(12,13,16,0.5)', grow: 0, kind: 'skid', rot: car.angle };
  if (p.list.length >= MAX) p.list.shift();
  p.list.push(q);
}

/** Smoke off the rear tires while a car slides. */
export function emitDriftSmoke(p, car) {
  const back = 16;
  const bx = car.x - Math.cos(car.angle) * back;
  const by = car.y - Math.sin(car.angle) * back;
  spawn(p, bx, by, -car.vx * 0.12 + (Math.random() - 0.5) * 30, -car.vy * 0.12 + (Math.random() - 0.5) * 30,
    0.55 + Math.random() * 0.3, 7, 'rgba(235,238,242,0.55)', 22);
}

/** Brown dust kicked up on the grass. */
export function emitGrassDust(p, car) {
  spawn(p, car.x, car.y, -car.vx * 0.2 + (Math.random() - 0.5) * 40, -car.vy * 0.2 + (Math.random() - 0.5) * 40,
    0.5, 6, 'rgba(160,130,80,0.6)', 18);
}

/** Orange sparks off the barrier. */
export function emitSparks(p, car) {
  for (let i = 0; i < 10; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 160;
    spawn(p, car.x, car.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.28, 2.2, '#ffb340');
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
