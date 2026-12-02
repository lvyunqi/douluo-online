import { seaGodLake, shrekContains, shrekGround, shrekLakeDistance, shrekLayout, shrekRoadDistance } from "./shrek-layout.js";
import { shrekBoulevard, shrekPlaza, shrekSquareEdge } from "./shrek-plaza-layout.js";
import { shrekTrainingEdge } from "./shrek-training-layout.js";

const shoreRuns = [
  [-165, -135], [-124, -111], [-63, -1], [1, 43], [52, 127], [143, 168],
];

const { x: lakeX, z: lakeZ, rx, rz } = seaGodLake;
const degrees = Math.PI / 180;

function shorePoint(angle, offset = 0) {
  const dx = Math.cos(angle) * rx;
  const dz = Math.sin(angle) * rz;
  const radial = 1.024 / shrekLakeDistance(lakeX + dx, lakeZ + dz);
  const setback = offset / Math.hypot(dx, dz);
  // The east bank is separated from the academy terrace by a narrow shelf.
  return [Math.min(1943.6, lakeX + dx * radial) + dx * setback, lakeZ + dz * (radial + setback)];
}

function nearStructure(x, z, clearance) {
  return [shrekLayout.buildings, shrekLayout.wallSegments].some((shapes) => shapes.some((shape) => {
    const dx = x - shape.x, dz = z - shape.z;
    if (Math.abs(dx) > shape.w + shape.d + clearance || Math.abs(dz) > shape.w + shape.d + clearance) return false;
    const c = Math.cos(shape.yaw), s = Math.sin(shape.yaw);
    return Math.abs(dx * c - dz * s) < shape.w / 2 + clearance &&
      Math.abs(dx * s + dz * c) < shape.d / 2 + clearance;
  }));
}

function shoreOpen(x, z, clearance) {
  return shrekContains(x, z) && shrekRoadDistance(x, z, 4) > 3.1 &&
    shrekTrainingEdge(x, z) > 9 && !nearStructure(x, z, clearance);
}

function addShore(decorations) {
  for (const [from, to] of shoreRuns) {
    const start = from * degrees;
    const span = (to - from) * degrees;
    const panels = Math.ceil(span * (rx + rz) / 2 / 4.8);
    let [ax, az] = shorePoint(start);
    let lastRail;
    for (let index = 1; index <= panels; index++) {
      const angle = start + index / panels * span;
      const [bx, bz] = shorePoint(angle);
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      const startHeight = shrekGround(ax, az, 0), endHeight = shrekGround(bx, bz, 0);
      if (Math.min(startHeight, endHeight) > 1.4 && Math.abs(startHeight - endHeight) < 0.65 &&
          shoreOpen(ax, az, 1.5) && shoreOpen(x, z, 1.5) && shoreOpen(bx, bz, 1.5)) {
        lastRail = { kind: "rail", x, z, yaw: Math.atan2(az - bz, bx - ax),
          length: Math.hypot(bx - ax, bz - az), height: 1.22, theme: "shore" };
        decorations.push(lastRail);
        if (index % 8 === 4) {
          const middle = angle - span / panels / 2;
          const [seatX, seatZ] = shorePoint(middle, 5.6);
          const faceLake = Math.atan2(lakeX - seatX, lakeZ - seatZ);
          if (shoreOpen(seatX, seatZ, 2.8)) {
            decorations.push({ kind: "bench", x: seatX, z: seatZ, yaw: faceLake, theme: "shore" });
          }
          const [bedX, bedZ] = shorePoint(middle + 0.014, 6.4);
          if (shoreOpen(bedX, bedZ, 3.1)) {
            decorations.push({ kind: "planter", x: bedX, z: bedZ, yaw: faceLake, scale: 1.12, theme: "shore" });
          }
          const [lampX, lampZ] = shorePoint(middle - 0.014, 4.6);
          if (shoreOpen(lampX, lampZ, 1.6)) {
            decorations.push({ kind: "lamp", x: lampX, z: lampZ, yaw: faceLake, theme: "shore" });
          }
        }
      } else if (lastRail) {
        lastRail.endPost = true;
        lastRail = undefined;
      }
      ax = bx;
      az = bz;
    }
    if (lastRail) lastRail.endPost = true;
  }
}

function addPlaza(decorations) {
  const { x, z, halfWidth, halfLength } = shrekPlaza;
  function place(kind, dx, dz, options) {
    const px = x + dx, pz = z + dz;
    if (shrekSquareEdge(px, pz) > -1.5 || nearStructure(px, pz, 2.4)) return;
    decorations.push({ kind, x: px, z: pz, yaw: Math.atan2(-dx, -dz), theme: "plaza", ...options });
  }
  for (const side of [-1, 1]) {
    const outerX = side * (halfWidth - 6);
    for (const [index, dz] of [-37, -23, -9, 9, 23, 37].entries()) {
      place("column", outerX, dz, { height: index === 0 || index === 5 ? 9.5 : 8.3 });
    }
    for (const dz of [-30, 30]) {
      place("planter", side * (halfWidth - 8), dz, { scale: 1.28 });
      place("bench", side * (halfWidth - 13.5), dz, { scale: 1.1 });
    }
    for (const dz of [-18, 0, 18]) {
      place("green", side * (halfWidth - 8), dz, { scale: 1.34 });
      place("planter", side * (halfWidth - 13), dz, { scale: 1.12 });
      place("bench", side * (halfWidth - 12), dz + 4, { scale: 1.02 });
    }
    for (const front of [-1, 1]) {
      const outerZ = front * (halfLength - 6);
      for (const dx of [shrekBoulevard.halfWidth + 7, shrekBoulevard.halfWidth + 18]) {
        place("column", side * dx, outerZ, { height: 9.15 });
      }
      place("planter", side * (shrekBoulevard.halfWidth + 12.5), outerZ, { scale: 1.2 });
      place("lamp", side * 52, front * 43, { scale: 1.14 });
    }
  }
}

export function shrekLandmarkDecorations() {
  const decorations = [];
  addShore(decorations);
  addPlaza(decorations);
  return decorations;
}
