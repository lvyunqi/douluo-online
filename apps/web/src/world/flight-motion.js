// The server uses the same quantized 60 Hz step. Angles are radians * 10,000.
export const TAKEOFF = 1, LAND = 2, BOOST = 4;
const CLEARANCE = 42, CEILING = 30_000, STEP = 1 / 60;
const TAU = 2 * Math.PI;
const MOVE_CLEAR = 0, MOVE_SLID = 1, MOVE_BLOCKED = 2;
const FLIGHT_MOVE = new Float64Array(4);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const round = (x) => Math.sign(x) * Math.round(Math.abs(x));
const damp = (x, y, k) => x + (y - x) * (1 - Math.exp(-k * STEP));
const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrap = (x) => {
  const a = x % TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
};

export function advanceFlight(point, space, turn, throttle, rise, flags, launchYaw, carry = 0) {
  if (!space) return;
  let f = point.flight;
  if (!f || !f.mode) {
    if (!(flags & TAKEOFF) || !space.contains(point.x, point.z)) return;
    const y = (f?.y ?? space.launch(point.x, point.z)) + CLEARANCE;
    if (y < space.sea || !space.clear(point.x, point.z, y)) return;
    const heading = round(wrap(launchYaw / 10000) * 10000);
    f = point.flight = { mode: 1, y, heading, course: heading, bank: 0, speed: carry, vy: 350, gust: 0 };
  } else if ((flags & LAND) && canLand(point, space)) {
    f.mode = 2;
  }
  for (let i = 0; i < 2 && f.mode; i++) {
    fly(point, f, space, clamp(turn / 127, -1, 1), clamp(throttle / 127, -1, 1),
      clamp(rise / 127, -1, 1), !!(flags & BOOST));
  }
}

export function canLand(point, space) {
  const f = point.flight;
  if (!f || f.mode !== 1 || f.speed > 440 || !space.contains(point.x, point.z)) return false;
  const floor = space.surface(point.x, point.z, f.y);
  return floor > space.sea && f.y - floor <= 140 && space.clear(point.x, point.z, floor);
}

function fly(p, f, space, turn, throttle, rise, boost) {
  const { x, z } = p;
  const floor = space.surface(x, z, f.y);
  if (f.mode === 2 && (rise > .2 || throttle > .25)) f.mode = 1;
  if (f.mode === 2) {
    turn = 0; throttle = -1; rise = -.35; boost = false;
  }
  const gust = damp(f.gust / 1000, boost && throttle > 0 ? 1 : 0, boost ? 4.2 : 2.4);
  let speed = f.speed / 100;
  if (throttle > 0) {
    const target = 15 * throttle + 11 * gust;
    const exchange = -7.5 * (f.vy / 100) / Math.max(8, speed);
    speed = clamp(damp(speed, target, speed > target ? .84 : 1.25 + .92 * gust) + exchange * STEP, 0, 29);
  } else {
    speed = Math.max(0, speed - (throttle < 0 ? 5.5 - 14.5 * throttle : 5.5) * STEP);
  }
  const moving = smooth(2, 15, speed), fast = smooth(15, 26, speed);
  const bank = damp(f.bank / 10000, turn * moving * (.65 + .28 * fast), 5.6);
  const yawRate = -((1 - moving) * turn * 1.65 + moving * Math.tan(bank) * 21 / Math.max(11.7, speed));
  const heading = wrap(f.heading / 10000 + yawRate * STEP);
  const oldCourse = f.course / 10000;
  let course = wrap(oldCourse + wrap(heading - oldCourse) * (1 - Math.exp(-(10 - 6.5 * fast) * STEP)));
  const dx = Math.sin(course), dz = Math.cos(course);
  let vyTarget = rise * 9;
  const frontX = x + dx * speed * 22, frontZ = z + dz * speed * 22;
  if (speed > 8 && space.contains(frontX, frontZ)) {
    const gap = f.y - space.surface(frontX, frontZ, f.y) - CLEARANCE;
    if (vyTarget < 0 || gap < 0) vyTarget = Math.max(vyTarget, clamp(-gap / 22 - 1, -22, 7));
  }
  const ceiling = Math.max(CEILING, floor + CEILING);
  if (f.mode === 1 && f.y > ceiling - 400) vyTarget = Math.min(vyTarget, Math.max(0, ceiling - f.y) * .015);
  let vy = damp(f.vy / 100, vyTarget, 4.5);
  let nx = x + round(dx * speed * 100 * STEP), nz = z + round(dz * speed * 100 * STEP);
  let ny = Math.min(Math.max(f.y, ceiling), f.y + round(vy * 100 * STEP));
  const target = f.mode === 2 ? floor : floor + CLEARANCE;
  let blocked = true;
  if (space.contains(nx, nz)) {
    const nextFloor = space.surface(nx, nz, f.y);
    const minimum = nextFloor + (f.mode === 2 ? 0 : CLEARANCE);
    if (minimum <= ny + 30) {
      const oldY = ny;
      const lifted = Math.max(ny, minimum);
      const result = space.resolveMove(FLIGHT_MOVE, x, z, nx - x, nz - z, f.y, lifted);
      nx = round(FLIGHT_MOVE[0]);
      nz = round(FLIGHT_MOVE[1]);
      const resolvedMinimum = result === MOVE_CLEAR ? minimum :
        space.surface(nx, nz, f.y) + (f.mode === 2 ? 0 : CLEARANCE);
      if (resolvedMinimum <= lifted + 30) {
        ny = Math.max(lifted, resolvedMinimum);
        if (ny > oldY) vy = Math.max(0, vy);
        if (result === MOVE_BLOCKED) speed *= .98;
        else if (result === MOVE_SLID) {
          const into = dx * FLIGHT_MOVE[2] + dz * FLIGHT_MOVE[3];
          if (into < 0) {
            const slideX = dx - into * FLIGHT_MOVE[2];
            const slideZ = dz - into * FLIGHT_MOVE[3];
            if (slideX * slideX + slideZ * slideZ > 1e-6) course = wrap(Math.atan2(slideX, slideZ));
          }
          speed *= .995;
        }
        blocked = false;
      }
    }
  }
  if (blocked) {
    nx = x; nz = z; speed *= .76;
  }
  if (nx === x && nz === z && ny < target) { ny = target; vy = Math.max(0, vy); }
  if (!space.clear(nx, nz, ny)) { ny = f.y; vy = 0; }
  p.x = nx; p.z = nz;
  f.y = ny;
  f.heading = round(heading * 10000); f.course = round(course * 10000); f.bank = round(bank * 10000);
  f.speed = round(speed * 100); f.vy = round(vy * 100); f.gust = round(gust * 1000);
  if (f.mode === 2 && ny <= space.surface(nx, nz, ny) + 2) {
    f.mode = 0;
    f.speed = f.vy = f.gust = f.bank = 0;
  }
}
