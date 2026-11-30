import type { WorldClock } from "./world-clock";

// The inspector and scripting API share the same ranges and live values.
export const effectLabels = {
  treeShadows: "树木投影",
  ink: "深度墨线",
  meadow: "草甸草束",
  mountains: "远山起伏",
  sunShafts: "林间日光束",
  leafPigment: "树冠笔触",
  clouds: "云量",
  cloudSpeed: "云速",
  cloudShadows: "地面云影",
  reflections: "溪面倒影",
  stars: "星光",
  mist: "薄雾",
  lamps: "灯光",
  fireflies: "萤火虫",
  flames: "火焰",
  flow: "流水波纹",
  refraction: "像素折射",
  caustics: "水底焦散",
  foam: "岸线泡沫",
  ripples: "交互涟漪",
  inflow: "山泉与瀑布",
  wind: "林间风力",
  treeClearance: "镜头近树避让",
  rootPigment: "根部苔纹",
};
export type Effect = keyof typeof effectLabels;
export class Effects {
  readonly values = {
    treeShadows: 1,
    ink: 0.65,
    meadow: 1,
    mountains: 1,
    sunShafts: 1,
    leafPigment: 1,
    clouds: 1,
    cloudSpeed: 1,
    cloudShadows: 1,
    reflections: 1,
    stars: 1,
    mist: 1,
    lamps: 1,
    fireflies: 1,
    flames: 1,
    flow: 1,
    refraction: 1,
    caustics: 1,
    foam: 1,
    ripples: 1,
    inflow: 1,
    wind: 1,
    treeClearance: 1,
    rootPigment: 1,
  };
  set(name: Effect, value: number) {
    if (
      !Object.hasOwn(effectLabels, name) ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 2
    )
      throw Error("环境强度范围为 0 至 2");
    this.values[name] = value;
  }
}

export type TrialState = {
  map: number;
  hp: number;
  phase: number;
  beastHP: number;
};
const phaseLabels = ["未接任务", "狩猎雾鹿", "待吸收魂环", "已突破"];

function button(label: string, click: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = click;
  return b;
}

function select(label: string, values: readonly (readonly [string, number])[]) {
  const el = document.createElement("select");
  el.setAttribute("aria-label", label);
  for (const [text, value] of values) el.add(new Option(text, String(value)));
  return el;
}

export function mountDemoControls(
  panel: HTMLElement,
  clock: WorldClock,
  setTime: (value: { hour?: number; rate?: number } | null) => void,
  effects: Effects,
  supported: readonly Effect[],
  trial: {
    state: () => TrialState;
    maps: readonly string[];
    apply: (patch: Partial<TrialState>) => void;
  } | null,
) {
  const root = document.createElement("section");
  root.className = "demo-controls";
  root.innerHTML = `
    <div class="clock-head"><strong>世界时间</strong><output></output></div>
    <input class="time-seek" type="range" min="0" max="1439" step="1" aria-label="昼夜时间轴">
    <div class="clock-row"><input type="time" step="60" aria-label="指定时分"></div>
    <div class="clock-presets"></div>`;
  panel.append(root);
  const status = root.querySelector("output")!;
  const range = root.querySelector<HTMLInputElement>(".time-seek")!;
  const time = root.querySelector<HTMLInputElement>("[type=time]")!;
  const row = root.querySelector<HTMLElement>(".clock-row")!;
  const presets = root.querySelector<HTMLElement>(".clock-presets")!;
  const speed = select(
    "昼夜倍率",
    [0.25, 1, 4, 16, 64].map((n) => [n + "×", n] as const),
  );
  const pause = button("", () => {
    setTime({ rate: clock.rate > 0 ? 0 : clock.resumeRate });
    refresh();
  });
  row.append(speed, pause);
  speed.onchange = () => {
    setTime({ rate: Number(speed.value) });
    refresh();
  };
  function seek(hour: number) {
    setTime({ hour, rate: 0 });
    refresh();
  }
  range.oninput = () => seek(Number(range.value) / 60);
  time.onchange = () => {
    if (time.value) {
      const [h, m] = time.value.split(":").map(Number);
      seek(h + m / 60);
    }
  };
  for (const [name, h] of [
    ["晨曦", 6],
    ["正午", 12],
    ["黄昏", 18],
    ["星夜", 0],
  ] as const)
    presets.append(button(name, () => seek(h)));
  presets.append(
    button("恢复世界时间", () => {
      setTime(null);
      refresh();
    }),
  );
  function refresh() {
    const minutes = Math.floor(clock.hour * 60 + 1e-8) % 1440;
    const text = [Math.floor(minutes / 60), minutes % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    const mode =
      clock.rate === 0
        ? "已暂停"
        : clock.snapshot().preview
          ? "本机预览"
          : "自然昼夜";
    status.value = text + " · " + mode;
    range.value = String(minutes);
    if (document.activeElement !== time) time.value = text;
    pause.textContent = clock.rate === 0 ? "继续" : "暂停";
    const resumeRate = clock.resumeRate;
    if (!Array.from(speed.options).some((o) => Number(o.value) === resumeRate))
      speed.add(new Option(resumeRate + "×", String(resumeRate)));
    speed.value = String(resumeRate);
  }
  refresh();
  function section(title: string) {
    const d = document.createElement("details"),
      summary = document.createElement("summary");
    summary.textContent = title;
    d.append(summary);
    root.append(d);
    return d;
  }
  const layers = section("环境强度");
  const sliders = new Map<Effect, HTMLInputElement>();
  for (const name of supported) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = "2";
    input.step = ".05";
    input.value = String(effects.values[name]);
    input.oninput = () => effects.set(name, Number(input.value));
    label.append(effectLabels[name], input);
    layers.append(label);
    sliders.set(name, input);
  }
  layers.append(
    button("恢复环境强度", () => {
      for (const [name, input] of sliders) {
        effects.set(name, 1);
        input.value = "1";
      }
    }),
  );
  const trialFields = new Map<keyof TrialState, HTMLSelectElement>();
  if (trial) {
    const sectionEl = section("单人试炼状态");
    const fields: {
      key: keyof TrialState;
      title: string;
      names: readonly string[];
    }[] = [
      { key: "map", title: "地图", names: trial.maps },
      { key: "phase", title: "任务阶段", names: phaseLabels },
      {
        key: "hp",
        title: "角色生命",
        names: ["倒地", "1", "2", "3", "4", "5"],
      },
      {
        key: "beastHP",
        title: "雾鹿生命",
        names: ["击败", "1", "2", "3", "4", "5"],
      },
    ];
    for (const { key, title, names } of fields) {
      const el = select(
        title,
        names.map((text, i) => [text, i] as const),
      );
      el.value = String(trial.state()[key]);
      trialFields.set(key, el);
      el.onchange = () => trial.apply({ [key]: Number(el.value) });
      const label = document.createElement("label");
      label.append(title, el);
      sectionEl.append(label);
    }
  }
  return () => {
    refresh();
    if (layers.open)
      for (const [name, input] of sliders)
        input.value = String(effects.values[name]);
    if (trial) {
      const state = trial.state();
      for (const [key, input] of trialFields) {
        input.value = String(state[key]);
        input.disabled = key === "beastHP" && state.map === 0;
      }
    }
  };
}
