import { trackStartupFiles } from "./startup-files.js";
import { accountRequest } from "./account-api.js";

const orientationPrompt = document.getElementById("startup-orientation");
const notice = document.getElementById("startup-notice");
const journey = document.getElementById("startup-journey");
const account = document.getElementById("startup-account");
const creator = document.getElementById("startup-creator");
const loading = document.getElementById("loading");
const message = document.getElementById("loading-message");
const progress = document.getElementById("load-progress");
const count = document.getElementById("load-count");
const entryHint = document.getElementById("journey-enter");
const button = document.getElementById("loading-enter");
const music = document.getElementById("loading-music");
const musicToggle = document.getElementById("loading-music-toggle");
const musicUrl = `${import.meta.env.BASE_URL}audio/loading-kaze-to-iku-michi.m4a`;
const theme = document.querySelector('meta[name="theme-color"]');
const game = document.getElementById("game");
const params = new URLSearchParams(location.search);
const lab = params.get("view") === "assets";
const touchLab = lab && (params.get("flight") === "1" || params.get("soul-rings") === "1");
const coarsePointer = matchMedia("(pointer: coarse)").matches;
const touchStartup = !lab && coarsePointer;
const touchDevice = coarsePointer || navigator.maxTouchPoints > 0;
if (touchStartup) entryHint.firstElementChild.textContent = "点击进入";
const landscape = matchMedia("(orientation: landscape)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let loadedFiles = 0;
let totalFiles = 0;
let networkReady = false;
let phase = "正在加载游戏";
let connectionMessage = "";
let failure = "";
let enter;
let started = false;
let preloadReady = false;
let journeyShown = false;
let accountShown = false;
let admitting = false;
let entryRequested = false;
let entryTimer;
let resumeAdmission;
let musicEnabled = true;

function playMusic() {
  if (lab || !musicEnabled || journey.hidden || loading.hidden) return;
  if (!music.hasAttribute("src") || music.error) music.src = musicUrl;
  // Browsers can require a gesture. The loading screen button can retry playback.
  void music.play().catch(() => {});
}

function hideJourney() {
  journey.hidden = true;
  music.pause();
}

function stopMusic() {
  if (!music.hasAttribute("src")) return;
  music.pause();
  music.removeAttribute("src");
  music.load();
}

function showNotice() {
  loading.classList.toggle("landscape-fallback", touchStartup);
  syncDisplayMode();
  notice.hidden = false;
  // Start counting after the notice has had a frame to paint.
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(showJourney, 3000)));
}

function showJourney() {
  notice.hidden = true;
  journey.hidden = false;
  theme.content = "#203733";
  journeyShown = true;
  update();
  playMusic();
}

function update() {
  if (started) return;
  const filesReady = totalFiles > 0 && loadedFiles === totalFiles;
  const ready = !lab && preloadReady && filesReady && networkReady && !!enter && !failure;
  const percent = totalFiles ? 100 * (loadedFiles + Number(ready)) / (totalFiles + Number(!lab)) : 0;
  if (!lab && journeyShown && preloadReady && filesReady && !accountShown && !failure) {
    hideJourney();
    account.hidden = false;
    files.stop();
    void import("./account.js").catch((error) => {
      console.error(error);
      account.hidden = true;
      journey.hidden = false;
      fail("账号界面加载失败，请重新加载");
      playMusic();
    });
    // Prepare flight after essential startup files finish, while the player signs in.
    void import("./world/flight-space.js")
      .then(({ loadFlightSpace }) => loadFlightSpace())
      .catch((error) => console.error("飞行数据后台准备失败", error));
    accountShown = true;
  }
  journey.dataset.state = failure ? "failed" : ready ? "ready" : "loading";
  entryHint.hidden = lab || !admitting || !!failure || (touchStartup ? !ready : ready);
  progress.style.setProperty("--progress", `${percent}%`);
  progress.setAttribute("aria-valuenow", String(Math.floor(percent)));
  progress.setAttribute("aria-valuetext", `${loadedFiles} / ${totalFiles} 个文件${!lab && filesReady && !ready ? "，正在准备入场" : ""}`);
  document.getElementById("load-files").textContent = totalFiles ? `${loadedFiles} / ${totalFiles}` : "";
  count.textContent = `${Math.floor(percent)}%`;
  button.hidden = !failure;
  const status = failure || (ready ? "加载完成" : connectionMessage || (enter && !networkReady ? "正在连接多人游戏" : phase));
  if (message.textContent !== status) message.textContent = status;
  if (ready && !touchStartup) {
    if (entryRequested || reducedMotion.matches) finishEntry();
    else entryTimer ??= setTimeout(finishEntry, 390);
  } else {
    clearTimeout(entryTimer);
    entryTimer = undefined;
  }
}

function syncDisplayMode() {
  game.classList.toggle("landscape-fallback", started && (touchStartup || touchLab && touchDevice) && !landscape.matches);
  document.getElementById("startup-awakening").classList.toggle("landscape-fallback", touchStartup && !landscape.matches);
  creator.classList.toggle("landscape-fallback", touchStartup && !landscape.matches);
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

function openGame() {
  started = true;
  files.stop();
  stopMusic();
  syncDisplayMode();
  game.inert = false;
  loading.hidden = true;
  theme.content = "#0a0f1e";
  document.documentElement.classList.add("ui-font-ready");
}

function finishEntry() {
  clearTimeout(entryTimer);
  openGame();
  enter();
}

function requestEntry() {
  if (started || journey.hidden || entryHint.hidden) return;
  if (touchStartup) finishEntry();
  else entryRequested = true;
}

entryHint.addEventListener("click", requestEntry);
addEventListener("keydown", (event) => {
  if (touchStartup || journey.hidden || entryHint.hidden || event.defaultPrevented || event.repeat || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey ||
      ["Tab", "Escape", "Shift", "Control", "Alt", "Meta"].includes(event.key) ||
      /^F\d{1,2}$/.test(event.key) ||
      event.target instanceof Element && event.target.closest("button:not(#journey-enter), a, input, textarea, select")) return;
  event.preventDefault();
  requestEntry();
});

button.addEventListener("click", () => {
  if (failure) {
    location.reload();
  }
});
musicToggle.hidden = lab;
musicToggle.addEventListener("click", () => {
  musicEnabled = music.paused;
  if (musicEnabled) playMusic();
  else music.pause();
});
music.addEventListener("play", () => musicToggle.setAttribute("aria-pressed", "true"));
music.addEventListener("pause", () => musicToggle.setAttribute("aria-pressed", "false"));
music.addEventListener("error", () => musicToggle.setAttribute("aria-pressed", "false"));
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

async function prepareGame(initialTicket, appearance) {
  const [{ startGame }] = await Promise.all([gameModule, firstPaint]);
  return startGame({
    lab,
    touchDevice,
    initialTicket,
    appearance,
    authenticationRequired(resume) {
      resumeAdmission = resume;
      admitting = false;
      networkReady = false;
      game.inert = true;
      loading.hidden = false;
      hideJourney();
      account.hidden = false;
      update();
      account.dispatchEvent(new CustomEvent("account-admission-failed", {
        detail: "账号状态已变更，请确认后重试。",
      }));
    },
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
}

function gameFailed(error) {
  console.error(error);
  if (!failure) fail("游戏加载失败，请重新加载");
}

if (lab) {
  void prepareGame().catch(gameFailed);
} else {
  account.addEventListener("account-enter", async ({ detail }) => {
    if (admitting) return;
    admitting = true;
    entryRequested = false;
    account.hidden = true;
    journey.hidden = false;
    phase = "正在连接并准备游戏";
    update();
    playMusic();
    const appearance = detail?.appearance;
    let secret;
    try {
      ({ secret } = await accountRequest("characters/play-ticket", {}));
      if (!/^[0-9a-f]{64}$/.test(secret ?? "")) throw new Error("入场凭据无效");
    } catch (error) {
      admitting = false;
      hideJourney();
      account.hidden = false;
      update();
      account.dispatchEvent(new CustomEvent("account-admission-failed", {
        detail: error.status === 401 || error.status === 409
          ? "账号状态已变更，请确认后重试。" : "连接失败，请重试进入游戏。",
      }));
      return;
    }
    if (resumeAdmission) {
      const resume = resumeAdmission;
      resumeAdmission = undefined;
      resume(secret, appearance);
      if (started) {
        stopMusic();
        loading.hidden = true;
        game.inert = false;
      }
    } else {
      void prepareGame(secret, appearance).catch(gameFailed);
    }
  });
  Promise.all([gameModule, firstPaint, presentation, files.preload()]).then(() => {
    preloadReady = true;
    update();
  }).catch((error) => {
    console.error(error);
    if (!failure) fail("游戏资源加载失败，请重新加载");
  });
}
