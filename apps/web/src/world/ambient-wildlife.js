import { SceneSlot } from "@worldforge/web";
import { Frustum, Group, Matrix4, Sphere, Vector3 } from "three";
import { mulberry32 } from "../reference/majo-world/core/util.js";
import { createFantasyCreature } from "./fantasy-creatures.js";
import { butterflyVariants, createWildlifeModels, rabbitLift, RABBIT_HOP_SECONDS } from "./wildlife-models.js";
import { destinations, ORIGIN_X, ORIGIN_Z } from "./planet/ground-chart.js";

const forest = destinations.get("forest");
const harbor = destinations.get("dongyang-harbor");
const falls = destinations.get("haotian-falls");
const habitats = [
  { id: "east-gate", x: ORIGIN_X - 8, z: ORIGIN_Z + 7 },
  { id: "forest-path", x: 2077, z: -25, butterflyPalette: "lilac", fantasy: ["earwing", -2, 4] },
  { id: "meadow", x: 1909, z: -201, butterflyPalette: "cinnabar", fantasy: ["cloud-ray", -5, -1] },
  { id: "lakeshore", x: 1874, z: -177, butterflyPalette: "lake-blue", fantasy: ["moon-jelly", -3, 3] },
  { id: "star-forest", x: forest.x + 7, z: forest.z + 6, butterflyPalette: "rose", fantasy: ["earwing", -6, -8] },
  { id: "harbor", x: harbor.x, z: harbor.z, birdsOnly: true, fantasy: ["cloud-ray", 4, -1] },
  { id: "waterfall", x: falls.x, z: falls.z, birdsOnly: true, fantasy: ["moon-jelly", -2, -2] },
];
const kinds = ["butterfly", "bird", "rabbit"];
const tau = Math.PI * 2;
const hopDuration = RABBIT_HOP_SECONDS * 5;
const legDuration = 6;
const viewDistance = 62;
const retainDistance = 77;
const butterflySearchRadius = 24;
const fantasyFlights = {
  earwing: { rx: 3.8, rz: 2.3, height: 2.7, lift: 0.48, speed: 1.06, bank: 0.26 },
  "moon-jelly": { rx: 1.8, rz: 1.5, height: 2.25, lift: 0.34, speed: 0.43, bank: 0.07 },
  "cloud-ray": { rx: 5.2, rz: 3.7, height: 3.5, lift: 0.55, speed: 0.53, bank: 0.20 },
};
const orbitOffsets = [[0, 0], [-2, 2], [2, -2], [0, -4], [0, 4], [-5, 0], [5, 0]];

function findRabbitPerch(habitat, world, woodland, i, random, probe) {
  const ox = -3.5 - i * 3;
  const oz = 0.5 + i * 2.8;
  for (let attempt = 0; attempt < 14; attempt++) {
    const spread = attempt ? 11 : 2;
    const x = habitat.x + ox + (random() - 0.5) * spread;
    const z = habitat.z + oz + (random() - 0.5) * spread;
    const yaw = random() * tau;
    const dx = -Math.sin(yaw) * 2.7, dz = -Math.cos(yaw) * 2.7;
    if (world.roadDist(x, z) < 1.6) continue;
    let safe = true;
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const px = x + t * dx, pz = z + t * dz;
      const y = world.heightAt(px, pz);
      probe.set(px, y + 0.08, pz);
      if (y < world.seaLevel + 0.42 || world.slopeAt(px, pz) > 0.46 ||
          world.resolveCollisions(probe, 0.26, 0.5) || woodland.resolveCollisions(probe, 0.26, 0.5)) {
        safe = false;
        break;
      }
    }
    if (safe) return { x, z, yaw, dx, dz };
  }
}

function butterflyGround(world, x, z, y) {
  return y >= world.seaLevel + 0.42 && Math.abs(world.deformOffsetAt(x, z)) < 0.32;
}

function butterflyPerches(habitat, world, flora, woodland, probe, limit) {
  const { x, z } = habitat;
  const plants = flora.butterflyPlantsNear(x, z, butterflySearchRadius)
    .concat(woodland.fernsNear(x, z, butterflySearchRadius));
  const distance = (plant) => (plant.x - x) ** 2 + (plant.z - z) ** 2;
  plants.sort((a, b) => Number(b.flowering) - Number(a.flowering) || distance(a) - distance(b));
  const perches = [];
  for (const plant of plants) {
    const { x, z } = plant;
    if (world.roadDist(x, z) < 3.5 || world.isReserved(x, z, 0.65)) continue;
    if (perches.some((perch) => (perch.x - x) ** 2 + (perch.z - z) ** 2 < 1.8 ** 2)) continue;
    const y = world.heightAt(x, z);
    if (!butterflyGround(world, x, z, y)) continue;
    probe.set(x, y + 0.23, z);
    if (world.resolveCollisions(probe, 0.8, 1.3) || woodland.resolveCollisions(probe, 0.8, 1.3)) continue;
    perches.push(plant);
    if (perches.length === limit) break;
  }
  return perches;
}

function flutter(animal, world, seconds) {
  const { object, perch } = animal;
  const t = seconds * 1.33;
  const x = perch.x + Math.sin(t) * 0.43 + Math.sin(t * 1.81) * 0.10;
  const z = perch.z + Math.cos(t) * 0.34;
  const ground = world.heightAt(x, z);
  object.visible = (perch.standing?.() ?? true) && butterflyGround(world, x, z, ground);
  if (!object.visible) return;
  const y = ground + 0.96 + 0.21 * Math.sin(t * 1.26);
  object.position.set(x, y, z);
  object.rotation.set(0.15 * Math.cos(t * 1.26), Math.atan2(-Math.cos(t), Math.sin(t)),
    Math.sin(t) * 0.22, "YXZ");
  animal.pose(seconds);
}

function circle(animal, base, seconds) {
  const { object, index, perch } = animal;
  const a = seconds * 0.69 + index * 0.31;
  const r = 10 + index * 1.15;
  const x = perch.x + Math.sin(a) * r, z = perch.z + Math.cos(a) * r * 0.8;
  object.position.set(x, base + 5.6 + index * 0.8 + 1.1 * Math.sin(a * 2), z);
  object.rotation.set(0.13 * Math.cos(a * 2), Math.atan2(-Math.cos(a), 0.8 * Math.sin(a)), -0.23, "YXZ");
  animal.pose(seconds + index * 0.14);
}

function forage(animal, world, seconds) {
  const { object, perch } = animal;
  const leg = Math.floor(seconds / legDuration);
  const age = seconds % legDuration;
  const moving = age < hopDuration;
  const outward = leg % 2 === 0;
  const progress = Math.min(1, age / hopDuration);
  const t = outward ? progress : 1 - progress;
  const x = perch.x + t * perch.dx, z = perch.z + t * perch.dz;
  const y = world.heightAt(x, z);
  // Temporary terrain edits can flood an otherwise valid resting point.
  object.visible = y >= world.seaLevel + 0.28;
  object.position.set(x, y + 0.018 + (moving ? rabbitLift(age) : 0), z);
  const turn = Math.max(0, (age - (legDuration - 0.45)) / 0.45);
  object.rotation.y = perch.yaw + Math.PI * (leg % 2 + turn);
  animal.pose(age, moving);
}

function findFantasyOrbit(habitat, world, woodland, probe) {
  const [kind, ox, oz] = habitat.fantasy;
  const flight = fantasyFlights[kind];
  for (const [dx, dz] of orbitOffsets) {
    const x = habitat.x + ox + dx, z = habitat.z + oz + dz;
    const path = Array.from({ length: 20 }, (_, i) => {
      const angle = i * tau / 20;
      return [x + Math.sin(angle) * flight.rx, z + Math.cos(angle) * flight.rz];
    });
    let surface = world.seaLevel;
    for (const [px, pz] of path) surface = Math.max(surface, world.heightAt(px, pz));
    const y = surface + flight.height;
    const blocked = path.some(([px, pz]) => {
      probe.set(px, y - flight.lift - 0.7, pz);
      return world.resolveCollisions(probe, 0.72, 1.4 + flight.lift * 2) ||
        woodland.resolveCollisions(probe, 0.72, 1.4 + flight.lift * 2);
    });
    if (!blocked) return { ...flight, x, y, z };
  }
}

function flyFantasy(creature, orbit, seconds) {
  const { object } = creature;
  const angle = seconds * orbit.speed + 0.7;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  object.position.set(orbit.x + sin * orbit.rx, orbit.y + Math.sin(angle * 2) * orbit.lift,
    orbit.z + cos * orbit.rz);
  object.rotation.set(0.1 * Math.cos(angle * 2), Math.atan2(-cos * orbit.rx, sin * orbit.rz), -orbit.bank, "YXZ");
}

export function createAmbientWildlife(scene, world, flora, woodland, mobile) {
  const slot = new SceneSlot();
  const probe = new Vector3();
  const projection = new Matrix4(), frustum = new Frustum(), creatureBounds = new Sphere(new Vector3(), 1.6);
  const limits = mobile ? [2, 2, 1] : [3, 3, 2];
  let active;

  function mount(habitat, scope) {
    const group = new Group();
    group.name = "ambient-wildlife";
    const createAnimal = createWildlifeModels(scope);
    const animals = [];
    const base = world.heightAt(habitat.x, habitat.z);
    const habitatIndex = habitats.indexOf(habitat);
    const butterflyAnchors = habitat.birdsOnly ? [] : butterflyPerches(habitat, world, flora, woodland, probe, limits[0]);
    const firstPalette = Math.max(0, butterflyVariants.findIndex(({ id }) => id === habitat.butterflyPalette));
    for (const [type, kind] of kinds.entries()) {
      if (habitat.birdsOnly && kind !== "bird") continue;
      const random = mulberry32(1871 + habitatIndex * 4049 + type * 823);
      for (let index = 0; index < limits[type]; index++) {
        let perch = habitat;
        if (kind === "butterfly") perch = butterflyAnchors[index];
        if (kind === "rabbit") perch = findRabbitPerch(habitat, world, woodland, index, random, probe);
        if (!perch) continue;
        const variant = kind === "butterfly" ? (firstPalette + index) % butterflyVariants.length : index;
        const actor = createAnimal(kind, variant);
        const phase = kind === "bird" ? 1.3 : random() * 9;
        group.add(actor.object);
        animals.push({ ...actor, kind, index, perch, phase, variant });
      }
    }
    const orbit = habitat.fantasy && findFantasyOrbit(habitat, world, woodland, probe);
    const fantasy = orbit && createFantasyCreature(habitat.fantasy[0], scope, { density: mobile ? 0.60 : 1 });
    if (fantasy) group.add(fantasy.object);
    scene.add(group);
    active = { habitat, base, group, animals, fantasy, orbit };
    scope.defer(() => { group.removeFromParent(); active = undefined; });
  }

  return {
    update(feet, seconds, camera) {
      let next, distance = Infinity;
      for (const habitat of habitats) {
        const dx = feet.x - habitat.x, dz = feet.z - habitat.z;
        const squared = dx * dx + dz * dz;
        if (squared < distance) { next = habitat; distance = squared; }
      }
      if (distance > retainDistance ** 2) { if (active) slot.clear(); return; }
      if (distance < viewDistance ** 2 && active?.habitat !== next) {
        slot.enter(next.id, (scope) => mount(next, scope));
      }
      if (!active) return;
      const altitude = Math.abs(feet.y - active.base);
      active.group.visible = distance < viewDistance ** 2 && altitude < 35;
      if (!active.group.visible) return;
      for (const animal of active.animals) {
        const t = seconds + animal.phase;
        if (animal.kind === "bird") circle(animal, active.base, t);
        else if (animal.kind === "butterfly") flutter(animal, world, t);
        else forage(animal, world, t);
      }
      const { fantasy, orbit } = active;
      if (fantasy) {
        flyFantasy(fantasy, orbit, seconds);
        creatureBounds.center.copy(fantasy.object.position);
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        fantasy.object.visible = frustum.intersectsSphere(creatureBounds);
        if (fantasy.object.visible) {
          fantasy.pose(seconds);
          fantasy.draw(camera, seconds);
        }
      }
    },
    stats() {
      const counts = { butterfly: 0, bird: 0, rabbit: 0 };
      if (active?.group.visible) {
        for (const { kind, object } of active.animals) if (object.visible) counts[kind]++;
      }
      return { habitat: active?.habitat.id ?? null, ...counts };
    },
    butterflyStats() {
      if (!active?.group.visible) return [];
      return active.animals.filter(({ kind, object }) => kind === "butterfly" && object.visible)
        .map(({ object, perch, variant }) => ({
          palette: butterflyVariants[variant].id, plant: perch.key,
          anchor: [perch.x, perch.z], position: object.position.toArray(),
        }));
    },
    fantasyStats() {
      if (!active?.fantasy) return null;
      return { kind: active.habitat.fantasy[0], splats: active.fantasy.count,
        visible: active.group.visible && active.fantasy.object.visible };
    },
  };
}
