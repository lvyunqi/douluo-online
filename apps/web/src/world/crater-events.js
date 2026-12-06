const MAX_ACTIVE = 12;
const CM = 100;

function hash(values) {
  let seed = 0x811c9dc5;
  for (const value of values) {
    seed = Math.imul(seed ^ value, 0x01000193);
    seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
  }
  return (seed ^ (seed >>> 13)) >>> 0;
}

export function createCraterEvents(world) {
  const events = [];
  let clock = 0;
  let applied = "";

  function advance(time) {
    clock = time;
    for (let index = events.length - 1; index >= 0; index--) {
      if (events[index].until <= time) events.splice(index, 1);
    }
    const active = events.filter(({ at }) => at <= time);
    const revision = active.map(({ id }) => id).join(",");
    if (revision === applied) return;
    applied = revision;
    world.restoreSpellScars(active.flatMap(({ stamps }) => stamps));
  }

  function prepare({ id, x, z, at, ttl, kind = 0, yaw = 0, allowProtected = false }) {
    const limit = world.WORLD.half;
    if (!Number.isSafeInteger(id) || id < 1 || id > 0xffffffff ||
        ![x, z, at, ttl, yaw].every(Number.isFinite) || ![0, 1].includes(kind) || at < 0 || ttl <= 0 || ttl > 120 ||
        Math.max(Math.abs(x), Math.abs(z)) > limit - 25) throw new RangeError("破坏事件参数超出范围");
    const xCm = Math.round(x * CM), zCm = Math.round(z * CM);
    const position = [xCm / CM, zCm / CM];
    const seed = hash([xCm, zCm, id, Math.round(yaw * 1000)]);
    const protectedGround = world.carveGuard(...position) >= 0.999;
    if (protectedGround && !allowProtected) throw new RangeError("地表位于建筑或受保护区域");
    const stamps = [];
    if (!protectedGround && kind === 1) {
      const directionX = Math.cos(yaw), directionZ = Math.sin(yaw);
      const sideX = -directionZ, sideZ = directionX;
      const depth = -0.24 - (seed & 255) / 255 * 0.12;
      for (let cut = -1; cut <= 1; cut++) {
        for (let sample = -1; sample <= 1; sample++) {
          const along = sample * 0.52;
          const across = cut * 0.68;
          const jitter = ((seed >>> ((cut + 1) * 5 + sample + 1)) & 15) / 100;
          stamps.push([
            position[0] + directionX * along + sideX * across,
            position[1] + directionZ * along + sideZ * across,
            0.62 + jitter, depth, 0.06, 1,
          ]);
        }
      }
    } else if (!protectedGround) {
      stamps.push([...position, 9 + (seed & 255) / 85, -2 - ((seed >>> 8) & 255) / 90, 0.22, 1]);
    }
    return { id, seed, at, until: at + ttl, stamps };
  }

  function add({ id, x, z, at = clock, ttl = 12, kind = 0, yaw = 0, allowProtected = false }) {
    const event = prepare({ id, x, z, at, ttl, kind, yaw, allowProtected });
    const previous = events.find((value) => value.id === id);
    if (previous) {
      if (previous.seed !== event.seed) throw new Error("重复的事件 ID");
      return event.seed;
    }
    if (events.length >= MAX_ACTIVE) throw new RangeError("已达到展台事件上限");
    events.push(event);
    events.sort((a, b) => a.at - b.at || a.id - b.id);
    advance(clock);
    return event.seed;
  }

  return {
    add,
    synchronize(event, now) {
      const prepared = event ? prepare({ ...event, at: now }) : null;
      events.length = 0;
      if (prepared) events.push(prepared);
      advance(now);
    },
    advance,
    reset() { events.length = 0; advance(0); },
    snapshot() {
      return { time: clock, active: events.filter(({ at, until }) => at <= clock && clock < until).map(({ id, seed }) => ({ id, seed })) };
    },
  };
}
