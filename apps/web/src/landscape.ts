const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");

/** Undo the CSS quarter turn before interpreting gestures in game space. */
export function gameDelta(x: number, y: number): [number, number] {
  return portrait.matches ? [y, -x] : [x, y];
}

export function enableLandscape() {
  if (!matchMedia("(pointer: coarse)").matches) return;
  const orientation = screen.orientation as
    | (ScreenOrientation & { lock?: (s: string) => Promise<void> })
    | undefined;
  if (!orientation?.lock || !document.documentElement.requestFullscreen) return;
  const enter = async (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    window.removeEventListener("pointerup", enter);
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      await orientation.lock!("landscape");
    } catch {
      /* The rotated layout already provides a landscape play surface. */
    }
  };
  window.addEventListener("pointerup", enter);
}
