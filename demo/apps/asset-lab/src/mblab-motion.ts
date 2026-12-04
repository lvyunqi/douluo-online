import { AnimationClip, AnimationMixer, LinearInterpolant, LoopOnce, MathUtils, type AnimationAction, type Object3D } from "three";
import { choice } from "./contracts";
import motionUrl from "./assets/mblab/motion-room-female.glb?url";

const labels = {
  idle: "站立待机",
  walkStart: "走路起步",
  walk: "行走",
  walkStop: "走路停步",
  walkRestart: "停步后再次起步",
  walkArcLeft: "行走弧线左",
  run: "跑步",
  runStop: "跑步急停",
  turnLeft: "原地左转",
  turnRight: "原地右转",
};
type ClipId = keyof typeof labels;
export type MblabMotion = "static" | "sequence" | ClipId;
export const mblabMotionControl = choice("motion", "女性动作", "static", {
  static: "静态捏脸姿势", sequence: "走跑与转向连播", ...labels,
});

const loops = new Set<ClipId>(["idle", "walk", "run"]);
const fade = 0.18;
const choreography: readonly [ClipId, number?][] = [
  ["idle", 1.2], ["walkStart"], ["walk", 2], ["walkArcLeft"], ["walk", 1],
  ["walkRestart"], ["walk", 1], ["walkStop"], ["idle", 0.75],
  ["turnRight"], ["idle", 0.65], ["turnLeft"], ["idle", 0.75],
  ["walkStart"], ["walk", 1], ["run", 3], ["runStop"], ["idle", 1],
];

let source: Promise<AnimationClip[]> | undefined;
export function loadMblabClips(readBytes?: (url: string) => Promise<ArrayBuffer>) {
  return source ??= import("three/addons/loaders/GLTFLoader.js").then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const url = new URL(motionUrl, location.href);
    const gltf = readBytes ? await loader.parseAsync(await readBytes(url.href), new URL(".", url).href)
      : await loader.loadAsync(url.href);
    return gltf.animations;
  }).catch(error => {
    source = undefined;
    throw error;
  });
}

export async function loadMblabMotion(root: Object3D) {
  const animations = await loadMblabClips();
  const mixer = new AnimationMixer(root);
  const headingValue = new Float32Array(3);
  const clips = new Map((Object.keys(labels) as ClipId[]).map(id => {
    const source = animations.find(clip => clip.name === id);
    if (!source) throw new Error(`缺少 Motion Room 动作 ${id}`);
    const heading = source.tracks.find(track => track.name === "heading.position");
    const turns = id === "walkArcLeft" || id === "turnLeft" || id === "turnRight";
    if (turns && !heading) throw new Error(`缺少转向轨道 ${id}`);
    const angle = heading?.values.at(-3) ?? 0;
    const curve = heading && new LinearInterpolant(heading.times, heading.values, 3, headingValue);
    const clip = new AnimationClip(id, source.duration, source.tracks.filter(track => track !== heading));
    return [id, {
      action: mixer.clipAction(clip).setLoop(LoopOnce, 1),
      duration: clip.duration,
      label: labels[id],
      angle,
      headingAt(time: number) {
        return curve?.evaluate(time)[0] ?? 0;
      },
    }] as const;
  }));
  let duration = 0, cycleHeading = 0;
  const sequence = choreography.map(([id, count], index) => {
    const clip = clips.get(id)!;
    const length = count === undefined ? clip.duration
      : id === "idle" ? count : count * clip.duration;
    const offset = index === choreography.length - 1 ? clip.duration - length : 0;
    const segment = { id, clip, start: duration, length, heading: cycleHeading, offset };
    duration += length;
    cycleHeading += clip.angle;
    return segment;
  });

  let previousMode: MblabMotion = "static";
  let active = new Set<AnimationAction>();
  return {
    sample(mode: MblabMotion, seconds: number) {
      if (mode === "static") {
        if (previousMode !== "static") mixer.stopAllAction();
        previousMode = mode;
        active.clear();
        root.rotation.y = 0;
        return null;
      }
      previousMode = mode;
      const cycles = mode === "sequence" ? Math.floor(seconds / duration) : 0;
      const elapsed = seconds - cycles * duration;
      let index = -1;
      if (mode === "sequence") {
        index = sequence.findIndex(segment => elapsed < segment.start + segment.length);
      }
      const segment = sequence[index];
      const id = segment?.id ?? mode as ClipId;
      const clip = clips.get(id)!;
      const local = elapsed - (segment?.start ?? 0);
      const time = loops.has(id) ? (local + (segment?.offset ?? 0)) % clip.duration : Math.min(local, clip.duration);
      const previous = index > 0 ? sequence[index - 1] : undefined;
      const weight = previous && previous.id !== id ? MathUtils.smoothstep(local, 0, fade) : 1;
      const next = new Set([clip.action]);
      if (previous && weight < 1) next.add(previous.clip.action);
      for (const action of active) if (!next.has(action)) action.stop();
      active = next;
      clip.action.play().setEffectiveWeight(weight);
      clip.action.paused = true;
      clip.action.time = time;
      if (previous && weight < 1) {
        const outgoing = previous.clip.action;
        outgoing.play().setEffectiveWeight(1 - weight);
        outgoing.paused = true;
        outgoing.time = loops.has(previous.id)
          ? (previous.offset + previous.length + local) % previous.clip.duration : previous.clip.duration;
      }
      mixer.update(0);
      // Preserve each source turn angle. Accumulate the net heading across
      // cycles so looping never snaps the character back to the start angle.
      const rotation = cycles * cycleHeading + (segment?.heading ?? 0) + clip.headingAt(time);
      root.rotation.y = Math.atan2(Math.sin(rotation), Math.cos(rotation));
      return {
        clip: id, label: clip.label, time, seconds: elapsed,
        duration: mode === "sequence" ? duration : clip.duration,
        heading: MathUtils.radToDeg(root.rotation.y),
      };
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
