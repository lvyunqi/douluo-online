// The CSS landscape fallback rotates the game 90°. A swipe toward its top then moves screen-right.
export function bindRotatedScroll(game, panel, ignore) {
  let gesture;
  panel.addEventListener("pointerdown", (event) => {
    if (gesture || event.pointerType !== "touch" || !game.classList.contains("landscape-fallback") ||
        ignore && event.target.closest(ignore)) return;
    gesture = { id: event.pointerId, x: event.clientX, top: panel.scrollTop, dragging: false };
  });
  panel.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const delta = event.clientX - gesture.x;
    if (!gesture.dragging) {
      if (Math.abs(delta) < 6) return;
      gesture.dragging = true;
      panel.setPointerCapture(event.pointerId);
    }
    panel.scrollTop = gesture.top + delta;
  });
  const end = (event) => { if (gesture?.id === event.pointerId) gesture = undefined; };
  panel.addEventListener("pointerup", end);
  panel.addEventListener("pointercancel", end);
}
