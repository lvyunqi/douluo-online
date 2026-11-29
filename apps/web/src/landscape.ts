const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");

/** Undo the CSS quarter turn before interpreting gestures in game space. */
export function gameDelta(x: number, y: number): [number, number] {
  return portrait.matches ? [y, -x] : [x, y];
}

/** Position relative to the unrotated playfield, in CSS pixels. */
export function gamePoint(
  x: number,
  y: number,
  rect: DOMRect,
): [number, number] {
  return portrait.matches
    ? [y - rect.top, rect.right - x]
    : [x - rect.left, y - rect.top];
}

export const layoutRotation = portrait;

export function enableLandscape() {
  if (!matchMedia("(pointer: coarse)").matches) return;
  const orientation = screen.orientation as
    | (ScreenOrientation & { lock?: (s: string) => Promise<void> })
    | undefined;
  if (!orientation?.lock || !document.documentElement.requestFullscreen) return;
  // A native fullscreen transition can resize the viewport. Start it on a tap
  // after all fingers are up, never in the middle of a move/orbit gesture.
  const listeners = new AbortController();
  const active = new Set<number>();
  let tap = -1,
    x = 0,
    y = 0;
  portrait.addEventListener(
    "change",
    () => {
      tap = -1;
      active.clear();
    },
    { signal: listeners.signal },
  );
  window.addEventListener(
    "blur",
    () => {
      tap = -1;
      active.clear();
    },
    { signal: listeners.signal },
  );
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "touch") return;
      active.add(e.pointerId);
      tap = active.size === 1 ? e.pointerId : -1;
      x = e.clientX;
      y = e.clientY;
    },
    { signal: listeners.signal },
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId === tap && Math.hypot(e.clientX - x, e.clientY - y) > 8)
        tap = -1;
    },
    { signal: listeners.signal },
  );
  window.addEventListener(
    "pointercancel",
    (e) => {
      active.delete(e.pointerId);
      if (e.pointerId === tap) tap = -1;
    },
    { signal: listeners.signal },
  );
  const enter = async (e: PointerEvent) => {
    if (
      !active.delete(e.pointerId) ||
      active.size ||
      e.pointerId !== tap ||
      Math.hypot(e.clientX - x, e.clientY - y) > 8
    )
      return;
    listeners.abort();
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      await orientation.lock!("landscape");
    } catch {
      /* The rotated layout already provides a landscape play surface. */
    }
  };
  window.addEventListener("pointerup", enter, { signal: listeners.signal });
}
