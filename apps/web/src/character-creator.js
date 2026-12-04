import { openAppearanceEditor } from "./character/editor.js";

const screen = document.getElementById("startup-creator");
const form = screen.querySelector("form");
let draft;

screen.querySelector("#creator-appearance").addEventListener("click", () => {
  openAppearanceEditor(draft, value => { draft = value; });
});

export function openCreator() {
  screen.hidden = false;
  screen.querySelector("#creator-submit").disabled = false;
  screen.querySelector("#creator-title").focus({ preventScroll: true });
}

export function closeCreator() {
  screen.hidden = true;
  form.reset();
  draft = undefined;
}

export function getAppearance() { return draft; }
