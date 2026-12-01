const TRAIL_MS = 130;
const TRAIL_LENGTH = 36;
const MAX_POINTS = 14;
const PIXEL_BUDGET = 420_000;

export function createTouchTrail(canvas) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const points = [];
  let ctx;
  let width = 0;
  let height = 0;
  let scale = 1;
  let frame = 0;
  let x = 0;
  let y = 0;
  let direction = 0;
  let showArrow = false;

  function clearCanvas() {
    ctx?.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
  }

  function paintTrail(now) {
    if (points.length < 2) return;
    const tip = points.at(-1), previous = points.at(-2);
    const recentX = tip.x - previous.x, recentY = tip.y - previous.y;
    let remaining = TRAIL_LENGTH * (1 - (now - tip.time) / TRAIL_MS);

    // Walk back from the finger, cutting the tail at sharp turns and at its length limit.
    for (let i = points.length - 1; i > 0 && remaining > 0; i--) {
      const head = points[i], tail = points[i - 1];
      const dx = head.x - tail.x, dy = head.y - tail.y;
      if (dx * recentX + dy * recentY <= 0) break;
      const length = Math.hypot(dx, dy);
      const fraction = Math.min(1, remaining / length);
      const endX = head.x - dx * fraction, endY = head.y - dy * fraction;
      const freshness = (1 - (now - tail.time) / TRAIL_MS) * remaining / TRAIL_LENGTH;
      remaining -= length;

      const ink = ctx.createLinearGradient(head.x, head.y, endX, endY);
      ink.addColorStop(0, `rgba(247, 252, 255, ${freshness * .65})`);
      ink.addColorStop(1, `rgba(247, 252, 255, ${remaining > 0 ? freshness * .38 : 0})`);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.8 + freshness * 4;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }
  }

  function draw() {
    frame = 0;
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    if (!nextWidth || !nextHeight) return;
    if (width !== nextWidth || height !== nextHeight) {
      width = nextWidth;
      height = nextHeight;
      scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(PIXEL_BUDGET / (width * height)));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }

    clearCanvas();
    const now = performance.now();
    if (reducedMotion.matches) points.length = 0;
    while (points.length && now - points[0].time >= TRAIL_MS) points.shift();
    paintTrail(now);

    if (showArrow) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(direction);
      ctx.beginPath();
      ctx.moveTo(25, 0);
      ctx.lineTo(0, -9);
      ctx.quadraticCurveTo(2, -5, 6, 0);
      ctx.quadraticCurveTo(2, 5, 0, 9);
      ctx.closePath();
      ctx.globalAlpha = 0.58;
      ctx.strokeStyle = "#203948";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 0.77;
      ctx.fillStyle = "#f6fcff";
      ctx.fill();
      ctx.restore();
    }

    if (points.length > 1) frame = requestAnimationFrame(draw);
  }

  return {
    start(px, py) {
      if (!reducedMotion.matches) points.push({ x: px, y: py, time: performance.now() });
    },
    move(px, py, dx, dy) {
      ctx ??= canvas?.getContext("2d");
      if (!ctx) return;

      x = px;
      y = py;
      direction = Math.atan2(dy, dx);
      showArrow = Math.hypot(dx, dy) >= 3;
      const last = points.at(-1);
      if (!reducedMotion.matches && (!last || Math.hypot(px - last.x, py - last.y) >= 2)) {
        points.push({ x, y, time: performance.now() });
        if (points.length > MAX_POINTS) points.shift();
      }
      if (!frame) frame = requestAnimationFrame(draw);
    },
    clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      points.length = 0;
      showArrow = false;
      clearCanvas();
    },
  };
}
