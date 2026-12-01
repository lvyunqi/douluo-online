const TAP_SLOP = 10;
const SWITCH_DISTANCE = 24;

export function bindTouchActions(wheel, canPlay, jump) {
  const button = wheel.querySelector("button");
  const game = wheel.parentElement;
  let gesture;

  function select(flight) {
    wheel.dataset.action = flight ? "flight" : "jump";
    button.setAttribute("aria-label", flight ? "飞行" : "跳跃");
    button.setAttribute("aria-description", flight ? "飞行尚未开放，向上滑切回跳跃" : "向下滑切换飞行");
    button.setAttribute("aria-keyshortcuts", flight ? "ArrowUp ArrowDown" : "Space ArrowUp ArrowDown");
    if (flight) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  function activate() {
    if (canPlay() && wheel.dataset.action === "jump") jump();
  }

  function cancel() {
    gesture = undefined;
    delete wheel.dataset.dragging;
    wheel.style.removeProperty("--action-drag");
  }

  function travel(event) {
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    const vertical = gesture.rotated ? -x : y;
    const horizontal = gesture.rotated ? y : x;
    return { vertical: Math.abs(vertical) > Math.abs(horizontal) ? vertical : 0, distance: Math.hypot(x, y) };
  }

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !canPlay() || gesture) return;
    if (event.pointerType === "mouse") {
      activate();
      return;
    }
    gesture = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      rotated: game.classList.contains("landscape-fallback"),
      height: button.offsetHeight,
      moved: false,
    };
    button.setPointerCapture(event.pointerId);
  });

  button.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { vertical, distance } = travel(event);
    if (distance >= TAP_SLOP) gesture.moved = true;
    if (!gesture.moved) return;
    wheel.dataset.dragging = "";
    const displacement = wheel.dataset.action === "jump"
      ? Math.min(gesture.height, Math.max(0, vertical))
      : Math.max(-gesture.height, Math.min(0, vertical));
    wheel.style.setProperty("--action-drag", `${displacement}px`);
  });

  button.addEventListener("pointerup", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { vertical, distance } = travel(event);
    const tap = !gesture.moved && distance < TAP_SLOP;
    cancel();
    if (!canPlay()) return;
    if (Math.abs(vertical) >= SWITCH_DISTANCE) select(vertical > 0);
    else if (tap) activate();
  });

  const cancelPointer = (event) => { if (gesture?.id === event.pointerId) cancel(); };
  button.addEventListener("pointercancel", cancelPointer);
  button.addEventListener("lostpointercapture", cancelPointer);
  button.addEventListener("click", (event) => { if (event.detail === 0) activate(); });
  button.addEventListener("keydown", (event) => {
    if (event.code === "Space") event.stopPropagation();
    if (!canPlay() || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    event.stopPropagation();
    select(event.key === "ArrowUp");
  });
  button.addEventListener("wheel", (event) => {
    if (!canPlay() || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    select(event.deltaY < 0);
  }, { passive: false });

  return cancel;
}
