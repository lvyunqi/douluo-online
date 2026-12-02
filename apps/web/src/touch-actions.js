const TAP_SLOP = 10;
const SWITCH_DISTANCE = 24;
const FLIGHT_HOLD_MS = 400;
const ACTION_PRESS_MS = 150;
const LOCK_SNAP_DISTANCE = 8;

const ACTION_LABELS = {
  flight: "飞行",
  jump: "跳跃",
  "soul-rings": "魂环",
};

export function syncSoulRingAction(wheel) {
  if (wheel.dataset.action !== "soul-rings" || wheel.hasAttribute("data-airborne")) return;
  const button = wheel.querySelector("#player-action");
  button.setAttribute("aria-pressed", String(wheel.hasAttribute("data-soul-ring-active")));
  button.setAttribute("aria-description", "点按开启或收起九枚魂环。下滑切回跳跃。");
}

export function bindTouchActions(wheel, canPlay, jump, flightControls, soulRings = () => {}) {
  const button = wheel.querySelector("#player-action");
  const lockGuide = wheel.querySelector(".action-lock-guide");
  const game = wheel.parentElement;
  let gesture;
  let holdTimer;
  let pressTimer;
  let locked = false;

  function setLocked(value) {
    locked = value;
    wheel.toggleAttribute("data-flight-locked", value);
    button.setAttribute("aria-pressed", String(value));
    button.setAttribute("aria-description", value
      ? "点按起飞。向右滑解锁。"
      : "点按起飞。长按后向左滑可锁定，向上滑切回跳跃。");
    button.setAttribute("aria-keyshortcuts", value ? "Space Enter ArrowRight" : "Space Enter ArrowDown ArrowLeft");
  }

  function select(action) {
    if (locked) return;
    wheel.dataset.action = action;
    button.setAttribute("aria-label", ACTION_LABELS[action]);
    if (action === "flight") {
      setLocked(false);
    } else {
      wheel.removeAttribute("data-flight-locked");
      if (action === "soul-rings") {
        syncSoulRingAction(wheel);
        button.setAttribute("aria-keyshortcuts", "Space Enter ArrowUp");
      } else {
        button.removeAttribute("aria-pressed");
        button.setAttribute("aria-description", "点按跳跃。上滑切换魂环，下滑切换飞行。");
        button.setAttribute("aria-keyshortcuts", "Space Enter ArrowUp ArrowDown");
      }
    }
  }

  function selectBySwipe(vertical) {
    const action = wheel.dataset.action;
    if (action === "jump") select(vertical > 0 ? "flight" : "soul-rings");
    else if ((action === "soul-rings" && vertical > 0) || (action === "flight" && vertical < 0)) select("jump");
  }

  function clearPressFeedback() {
    clearTimeout(pressTimer);
    delete wheel.dataset.flightPressed;
    delete wheel.dataset.soulRingPressed;
  }

  function pulsePress(attribute) {
    clearPressFeedback();
    wheel.dataset[attribute] = "";
    pressTimer = setTimeout(() => delete wheel.dataset[attribute], ACTION_PRESS_MS);
  }

  function activate() {
    if (!canPlay()) return;
    if (wheel.dataset.airborne) {
      if (wheel.dataset.airborne === "land") flightControls.toggle();
      return;
    }
    if (wheel.dataset.action === "jump") {
      jump();
      return;
    }
    if (wheel.dataset.action === "soul-rings") {
      soulRings();
      pulsePress("soulRingPressed");
      return;
    }
    flightControls.toggle();
    pulsePress("flightPressed");
  }

  function cancelGesture() {
    const pointer = gesture?.id;
    gesture = undefined;
    clearTimeout(holdTimer);
    if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    delete wheel.dataset.dragging;
    delete wheel.dataset.flightGesture;
    delete wheel.dataset.flightReady;
    wheel.style.removeProperty("--action-drag");
    wheel.style.removeProperty("--flight-drag");
    flightControls.rise(0);
    wheel.removeAttribute("data-flight-vertical");
  }

  function travel(event) {
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    const vertical = gesture.rotated ? -x : y;
    const horizontal = gesture.rotated ? y : x;
    const verticalSwipe = Math.abs(vertical) > Math.abs(horizontal);
    return {
      vertical: verticalSwipe ? vertical : 0,
      horizontal: verticalSwipe ? 0 : horizontal,
      distance: Math.hypot(x, y),
    };
  }

  function beginFlightSwipe(mode) {
    wheel.dataset.flightGesture = mode;
    gesture.flightSwipe = mode;
    gesture.flightDistance = lockGuide.offsetWidth;
  }

  function flightDisplacement(horizontal) {
    const direction = gesture.flightSwipe === "lock" ? -1 : 1;
    return direction * Math.min(gesture.flightDistance, Math.max(0, horizontal * direction));
  }

  function reachesFlightTarget(displacement) {
    return Math.abs(displacement) >= gesture.flightDistance - LOCK_SNAP_DISTANCE;
  }

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !canPlay() || gesture) return;
    const flight = wheel.dataset.action === "flight";
    if (event.pointerType === "mouse" && !flight) {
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
      airborne: !!wheel.dataset.airborne,
    };
    button.setPointerCapture(event.pointerId);
    if (gesture.airborne) return;
    if (locked) {
      beginFlightSwipe("unlock");
    } else if (flight) {
      holdTimer = setTimeout(() => {
        if (gesture && !gesture.moved && canPlay()) beginFlightSwipe("lock");
      }, FLIGHT_HOLD_MS);
    }
  });

  button.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { vertical, horizontal, distance } = travel(event);
    if (gesture.airborne) {
      const delta = gesture.rotated ? gesture.x - event.clientX : event.clientY - gesture.y;
      const rise = -Math.sign(delta) * Math.min(1, Math.max(0, (Math.abs(delta) - 8) / 35));
      flightControls.rise(rise);
      if (rise) wheel.dataset.flightVertical = rise > 0 ? "up" : "down";
      else wheel.removeAttribute("data-flight-vertical");
      gesture.moved ||= distance >= TAP_SLOP;
      return;
    }
    if (!gesture.moved && distance >= TAP_SLOP) {
      gesture.moved = true;
      clearTimeout(holdTimer);
      if (vertical && gesture.flightSwipe === "lock") {
        gesture.flightSwipe = undefined;
        delete wheel.dataset.flightGesture;
      }
    }
    if (!gesture.moved) return;
    if (gesture.flightSwipe) {
      const displacement = flightDisplacement(horizontal);
      wheel.toggleAttribute("data-flight-ready", reachesFlightTarget(displacement));
      wheel.style.setProperty("--flight-drag", `${displacement}px`);
      return;
    }
    wheel.dataset.dragging = "";
    const action = wheel.dataset.action;
    const displacement = action === "flight"
      ? Math.max(-gesture.height, Math.min(0, vertical))
      : action === "jump"
        ? Math.max(-gesture.height, Math.min(gesture.height, vertical))
        : Math.min(gesture.height, Math.max(0, vertical));
    wheel.style.setProperty("--action-drag", `${displacement}px`);
  });

  button.addEventListener("pointerup", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { vertical, horizontal, distance } = travel(event);
    const tap = !gesture.moved && distance < TAP_SLOP;
    const flightSwipe = gesture.flightSwipe === "lock" && vertical && !gesture.moved
      ? undefined
      : gesture.flightSwipe;
    const reached = flightSwipe && reachesFlightTarget(flightDisplacement(horizontal));
    const airborne = gesture.airborne;
    cancelGesture();
    if (!canPlay()) return;
    if (airborne) {
      if (tap) activate();
      return;
    }
    if (flightSwipe) {
      if (reached) setLocked(flightSwipe === "lock");
      else if (flightSwipe === "unlock" && tap) activate();
    } else if (Math.abs(vertical) >= SWITCH_DISTANCE) {
      selectBySwipe(vertical);
    } else if (tap) {
      activate();
    }
  });

  const cancelPointer = (event) => { if (gesture?.id === event.pointerId) cancelGesture(); };
  button.addEventListener("pointercancel", cancelPointer);
  button.addEventListener("lostpointercapture", cancelPointer);
  button.addEventListener("contextmenu", (event) => {
    if (wheel.dataset.action === "flight") event.preventDefault();
  });
  button.addEventListener("click", (event) => {
    if (event.detail !== 0 || gesture || !canPlay()) return;
    activate();
  });
  button.addEventListener("keydown", (event) => {
    if (event.code === "Space") event.stopPropagation();
    if (wheel.dataset.airborne) return;
    const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    if (!canPlay() || !(vertical || (horizontal && wheel.dataset.action === "flight"))) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture) return;
    if (vertical) selectBySwipe(event.key === "ArrowDown" ? -1 : 1);
    else setLocked(event.key === "ArrowLeft");
  });
  button.addEventListener("wheel", (event) => {
    if (!canPlay() || wheel.dataset.airborne || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    if (!gesture) selectBySwipe(-event.deltaY);
  }, { passive: false });

  return () => {
    cancelGesture();
    clearPressFeedback();
  };
}
