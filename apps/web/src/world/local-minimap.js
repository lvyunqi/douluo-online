const SIZE = 256;
const CENTER = SIZE / 2;
const VIEW_RADIUS = 105;
const SCALE = CENTER / VIEW_RADIUS;
const SAMPLE_STEP = 4;
const SAMPLE_SIDE = 68;
const SAMPLE_RADIUS = SAMPLE_SIDE * SAMPLE_STEP / 2;
const REDRAW_MS = 80;

function paintTerrainPixel(pixels, at, { h, road, water }, slope, datum) {
  if (water) {
    const shore = Math.max(0, 1 + h / 9);
    pixels[at] = 19 + shore * 14;
    pixels[at + 1] = 65 + shore * 34;
    pixels[at + 2] = 86 + shore * 31;
    pixels[at + 3] = 173;
    return;
  }

  const shade = Math.max(-15, Math.min(38, (h - datum) * 0.9 - slope * 17));
  const level = Math.abs(h / 10 - Math.round(h / 10));
  const contour = Math.min(1, slope * 4) * Math.max(0, 1 - level * 12) * 34;
  const path = Math.max(0, Math.min(1, (6 - road) / 3));
  const light = shade + contour;
  pixels[at] = (36 + light) * (1 - path) + 222 * path;
  pixels[at + 1] = (68 + light) * (1 - path) + 226 * path;
  pixels[at + 2] = (59 + light) * (1 - path) + 195 * path;
  pixels[at + 3] = 160 + path * 43;
}

/** North-up chart. Coordinates are world metres, and yaw is the camera boom angle. */
export function createLocalMinimap(canvas) {
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  const raster = canvas.ownerDocument.createElement("canvas");
  raster.width = raster.height = SAMPLE_SIDE;
  const terrain = raster.getContext("2d");
  const image = terrain.createImageData(SAMPLE_SIDE, SAMPLE_SIDE);
  const heights = new Float32Array(SAMPLE_SIDE);
  let sample, markers = [];
  let mapX = Infinity, mapZ = Infinity;
  let drawnX = Infinity, drawnZ = Infinity, drawnYaw = Infinity, nextDraw = 0;
  let job;

  function paint(x, z, yaw) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, CENTER - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#1c323c42";
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (Number.isFinite(mapX)) {
      const edge = SAMPLE_RADIUS * SCALE;
      ctx.drawImage(raster, CENTER + (mapX - x) * SCALE - edge,
        CENTER + (mapZ - z) * SCALE - edge, edge * 2, edge * 2);
    }
    ctx.fillStyle = "#fff4cd";
    ctx.strokeStyle = "#233239cc";
    ctx.lineWidth = 2;
    for (const marker of markers) {
      if (marker.visible && !marker.visible()) continue;
      const dx = marker.x - x, dz = marker.z - z;
      const distance = dx * dx + dz * dz;
      if (distance < 100 || distance > (VIEW_RADIUS - 5) ** 2) continue;
      const mx = CENTER + dx * SCALE, mz = CENTER + dz * SCALE;
      ctx.fillStyle = marker.kind === "town" ? "#ffdc8b" : marker.kind === "discovery" ? "#ddc9f4" : "#fff4cd";
      ctx.beginPath();
      if (marker.kind === "town") ctx.rect(mx - 4, mz - 4, 8, 8);
      else if (marker.kind) ctx.arc(mx, mz, 4, 0, Math.PI * 2);
      else {
        ctx.moveTo(mx, mz - 5);
        ctx.lineTo(mx + 4, mz);
        ctx.lineTo(mx, mz + 5);
        ctx.lineTo(mx - 4, mz);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.fill();
    }
    ctx.font = "600 22px system-ui";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeText("N", CENTER, 27);
    ctx.fillText("N", CENTER, 27);

    ctx.translate(CENTER, CENTER);
    ctx.rotate(-yaw);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#20323b";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  return {
    setTerrain(read, destinations) {
      sample = read;
      markers = Array.from(destinations);
      mapX = mapZ = Infinity;
      drawnX = drawnZ = drawnYaw = Infinity;
      nextDraw = 0;
      job = undefined;
    },
    update(x, z, yaw, now) {
      if (!sample) return;
      const outside = (cx, cz, limit) => Math.max(Math.abs(x - cx), Math.abs(z - cz)) > limit;
      if ((!job && outside(mapX, mapZ, SAMPLE_RADIUS - VIEW_RADIUS - 6)) ||
          (job && outside(job.x, job.z, VIEW_RADIUS))) {
        job = {
          x: Math.round(x / SAMPLE_STEP) * SAMPLE_STEP,
          z: Math.round(z / SAMPLE_STEP) * SAMPLE_STEP,
          datum: Math.max(0, sample(x, z).h), row: 0,
        };
      }
      let refreshed = false;
      if (job) {
        // Leave the existing map on screen while the next survey is sampled in short slices.
        const limit = performance.now() + 2;
        do {
          const pz = job.z - SAMPLE_RADIUS + (job.row + 0.5) * SAMPLE_STEP;
          let left;
          for (let col = 0; col < SAMPLE_SIDE; col++) {
            const px = job.x - SAMPLE_RADIUS + (col + 0.5) * SAMPLE_STEP;
            const at = (job.row * SAMPLE_SIDE + col) * 4;
            const point = sample(px, pz);
            const height = point.h;
            const above = job.row ? heights[col] : height;
            const slope = Math.hypot(height - (left ?? height), height - above) / SAMPLE_STEP;
            paintTerrainPixel(image.data, at, point, slope, job.datum);
            heights[col] = left = height;
          }
          job.row++;
        } while (job.row < SAMPLE_SIDE && performance.now() < limit);

        if (job.row === SAMPLE_SIDE) {
          terrain.putImageData(image, 0, 0);
          mapX = job.x;
          mapZ = job.z;
          job = undefined;
          refreshed = true;
        }
      }
      if (!refreshed && (now < nextDraw ||
          (!outside(drawnX, drawnZ, 0.25) && Math.abs(yaw - drawnYaw) < 0.018))) return;
      paint(x, z, yaw);
      drawnX = x;
      drawnZ = z;
      drawnYaw = yaw;
      nextDraw = now + REDRAW_MS;
    },
  };
}
