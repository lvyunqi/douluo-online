import { trackStartupFiles } from "./startup-files.js";

const orientationPrompt = document.getElementById("startup-orientation");
const notice = document.getElementById("startup-notice");
const journey = document.getElementById("startup-journey");
const loading = document.getElementById("loading");
const message = document.getElementById("loading-message");
const progress = document.getElementById("load-progress");
const count = document.getElementById("load-count");
const button = document.getElementById("loading-enter");
const buttonText = button.firstElementChild;
const fullscreenButton = document.getElementById("game-fullscreen");
const theme = document.querySelector('meta[name="theme-color"]');
const game = document.getElementById("game");
const params = new URLSearchParams(location.search);
const lab = params.get("view") === "assets";
const coarsePointer = matchMedia("(pointer: coarse)").matches;
const touchStartup = !lab && coarsePointer;
const touchDevice = coarsePointer || navigator.maxTouchPoints > 0;
const landscape = matchMedia("(orientation: landscape)");
let loadedFiles = 0;
let totalFiles = 0;
let networkReady = false;
let phase = "正在加载游戏";
let connectionMessage = "";
let failure = "";
let enter;
let started = false;

function showNotice() {
  loading.classList.toggle("landscape-fallback", touchStartup);
  notice.hidden = false;
  // Start counting after the notice has had a frame to paint.
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(showJourney, 3000)));
}

function showJourney() {
  notice.hidden = true;
  journey.hidden = false;
  theme.content = "#203733";
}

function update() {
  if (started) return;
  const filesReady = totalFiles > 0 && loadedFiles === totalFiles;
  const percent = totalFiles ? Math.floor(100 * loadedFiles / totalFiles) : 0;
  const ready = !lab && filesReady && networkReady && !!enter && !failure;
  journey.dataset.state = failure ? "failed" : ready ? "ready" : "loading";
  progress.style.setProperty("--progress", `${totalFiles ? 100 * loadedFiles / totalFiles : 0}%`);
  progress.setAttribute("aria-valuenow", String(percent));
  progress.setAttribute("aria-valuetext", `${loadedFiles} / ${totalFiles} 个文件`);
  document.getElementById("load-files").textContent = totalFiles ? `${loadedFiles} / ${totalFiles}` : "";
  count.textContent = `${percent}%`;
  button.hidden = !ready && !failure;
  buttonText.textContent = failure ? "重新加载" : "进入游戏";
  const status = failure || (ready ? "加载完成" : connectionMessage || (enter && !networkReady ? "正在连接多人游戏" : phase));
  if (message.textContent !== status) message.textContent = status;
}

function syncDisplayMode() {
  game.classList.toggle("landscape-fallback", started && touchStartup && !landscape.matches);
  fullscreenButton.hidden = !(started && touchStartup && document.fullscreenEnabled);
  fullscreenButton.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
}

async function requestLandscape() {
  try {
    if (!document.fullscreenElement)
      await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
  } catch {
    // The rotated game layout also works when the browser denies fullscreen.
  }
  try {
    await screen.orientation?.lock?.("landscape");
  } catch {
    // Keep the rotated layout until the viewport is physically horizontal.
  }
}

fullscreenButton.addEventListener("click", async () => {
  fullscreenButton.disabled = true;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await requestLandscape();
  } catch {
    // Keep the current display mode if the browser denies the switch.
  } finally {
    fullscreenButton.disabled = false;
    syncDisplayMode();
  }
});

function openGame() {
  started = true;
  files.stop();
  syncDisplayMode();
  game.inert = false;
  loading.hidden = true;
  theme.content = "#0a0f1e";
  document.documentElement.classList.add("ui-font-ready");
}

button.addEventListener("click", () => {
  if (failure) {
    location.reload();
  } else if (!started && journey.dataset.state === "ready") {
    openGame();
    enter();
  }
});
landscape.addEventListener("change", syncDisplayMode);
document.addEventListener("fullscreenchange", syncDisplayMode);

if (lab) {
  showJourney();
} else if (touchStartup) {
  const art = orientationPrompt.querySelector("template");
  art.replaceWith(art.content);
  orientationPrompt.hidden = false;
  orientationPrompt.addEventListener("click", (event) => {
    void requestLandscape();
    orientationPrompt.hidden = true;
    showNotice();
    if (event.detail === 0) notice.querySelector("h1").focus({ preventScroll: true });
  }, { once: true });
} else {
  showNotice();
}

function fail(text) {
  failure = text;
  update();
}

const images = [...loading.querySelectorAll("img")];
const files = trackStartupFiles(images, (completed, total) => {
  loadedFiles = completed;
  totalFiles = total;
  update();
});
const presentation = Promise.all([
  ...images.map((image) => image.decode()),
  document.fonts.load('400 16px "Douluo WenKai"'),
]).catch((error) => {
  console.error(error);
  fail("开屏资源加载失败，请重新加载");
});

const firstPaint = new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});
const gameModule = import("./main.js");
Promise.all([gameModule, firstPaint]).then(([{ startGame }]) => {
  return startGame({
    lab,
    touchDevice,
    fail,
    progress(label) {
      phase = label;
      update();
    },
    workerFinished: files.workerFinished,
    network(ready) {
      networkReady = ready;
      update();
    },
    connection(text) {
      connectionMessage = text;
      update();
    },
    place(name) {
      document.getElementById("loading-title").textContent = name;
    },
    async ready(onEnter) {
      await presentation;
      files.sync();
      enter = onEnter;
      if (lab && !failure) {
        openGame();
        enter();
      } else {
        phase = "正在准备入场";
        update();
      }
    },
  });
}).catch((error) => {
  console.error(error);
  if (!failure) fail("游戏加载失败，请重新加载");
});
