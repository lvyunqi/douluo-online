import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { ValleyLocomotion } from "../../web/src/avatar/valley-gait";
import type { ValleyLocomotionPose } from "../../web/src/avatar/valley-rig";
import { choice, type MountContext, type Sample, type Values } from "./contracts";

const smooth = (u: number) => u * u * (3 - 2 * u);
const movement = {
  stand: "站立", pivot: "原地转身", walk: "慢走", walkStops: "起步、停步与再起步", walkRun: "慢走渐变跑步 · 过渡检查", run: "摇杆推满 · 奔跑",
  jump: "原地跳跃", walkJump: "慢走跳跃", runJump: "奔跑中跳跃", chainJump: "落地再跳", slowDown: "奔跑减速至慢走",
};
const surfaces = { flat: "平地", stairs: "两级台阶", edge: "单脚踩台阶" };

export const gaitControls = [
  choice("movement", "步态演示", "walk", movement),
  choice("surface", "脚下地形", "flat", surfaces),
];

const input = { stand: 0, pivot: 0, walk: .49, walkStops: .28, walkRun: .49, run: 1, jump: 0, walkJump: .26, runJump: 1, chainJump: .64, slowDown: .62 };
const jumpAt: Partial<Record<keyof typeof input, readonly number[]>> = {
  jump: [.24], walkJump: [.36], runJump: [.18, 1.28],
  chainJump: [.24], slowDown: [.18],
};
const lengths: Partial<Record<keyof typeof input, number>> = {
  walkRun: 14, run: 14, walkJump: 3.4, runJump: 11, chainJump: 7.8, slowDown: 6.8,
};

// Feet and probes use the same rectangular treads as the display meshes, in metres.
const treads = {
  flat: [],
  stairs: [
    { x: 0, z: 0.6, width: 1.5, depth: 1.4, top: 0.14 },
    { x: 0, z: 1.08, width: 1.5, depth: 0.66, top: 0.28 },
  ],
  edge: [{ x: 0.35, z: 0.57, width: 0.65, depth: 0.84, top: 0.14 }],
} as const;

export class AvatarGaitPreview {
  private readonly controller = new ValleyLocomotion();
  private readonly stage = new Group();
  private readonly steps: Record<keyof typeof surfaces, Group>;
  private pose?: ValleyLocomotionPose;
  private movement: keyof typeof input = "walk";
  private surface: keyof typeof treads = "flat";
  private angle = 0;
  private cos = 1;
  private sin = 0;
  private progress = 0;
  private travelled = 0;
  private stopped = 0;
  private reset = true;

  constructor({ scene, scope }: MountContext<unknown>, readonly x: number, readonly z: number, readonly scale: number) {
    const geometry = scope.own(new BoxGeometry(1, 1, 1));
    const material = scope.own(new MeshStandardMaterial({ color: "#aaa38a", roughness: 0.84 }));
    const steps = (items: typeof treads[keyof typeof treads]) => {
      const result = new Group();
      for (const { x, z, width, depth, top } of items) {
        const mesh = new Mesh(geometry, material);
        mesh.scale.set(width / scale, top / scale, depth / scale);
        mesh.position.set(x / scale, top / (2 * scale), z / scale);
        result.add(mesh);
      }
      this.stage.add(result);
      return result;
    };
    this.steps = { flat: steps(treads.flat), stairs: steps(treads.stairs), edge: steps(treads.edge) };
    this.stage.position.set(x, 0, z);
    scene.add(this.stage);
  }

  apply(values: Values) {
    const movement = values.movement as keyof typeof input;
    const surface = values.surface as keyof typeof treads;
    const angle = Number(values.heading) * Math.PI / 180;
    this.reset ||= movement !== this.movement || surface !== this.surface || angle !== this.angle;
    this.movement = movement;
    this.surface = surface;
    this.angle = this.stage.rotation.y = angle;
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
    for (const key of Object.keys(this.steps) as (keyof typeof treads)[])
      this.steps[key].visible = key === surface;
  }

  // Convert from gameplay metres into the rotated exhibit's metre-space.
  private readonly groundAt = (x: number, z: number, referenceY: number) => {
    const dx = x - this.x * this.scale, dz = z - this.z * this.scale;
    const c = this.cos, s = this.sin;
    const localX = c * dx - s * dz, localZ = s * dx + c * dz;
    let top = 0;
    for (const step of treads[this.surface]) {
      if (step.top > referenceY + 0.25 || Math.abs(localX - step.x) > step.width / 2 ||
          Math.abs(localZ - step.z) > step.depth / 2) continue;
      top = Math.max(top, step.top);
    }
    return top;
  };

  sample(frame: Sample) {
    const edge = this.surface === "edge";
    const effort = edge ? 0 : input[this.movement];
    const jumpTimes = edge ? undefined : jumpAt[this.movement];
    const runTime = !edge && this.movement === "slowDown" ? 1.18 : 0;
    const length = lengths[this.movement] ?? 2.7;
    const pivot = this.movement === "pivot";
    const walkStops = !edge && this.movement === "walkStops";
    this.reset ||= frame.reset;
    if (this.stopped >= .42 || (walkStops && this.progress >= 7.4) || (pivot && this.progress >= 2.8) || (!effort && jumpTimes && this.progress >= 1.45)) this.reset = true;
    if (this.reset) this.progress = this.travelled = this.stopped = 0;
    const prev = this.progress;
    const dt = this.reset ? 0 : frame.dt;
    this.progress += dt;
    if (this.travelled >= length) this.stopped += dt;
    const transition = this.movement === "walkRun" ? .49 + .51 * smooth(Math.min(1, this.progress / 1.35)) : effort;
    // Briefly release movement during the first stop, then hold the final stop through idle.
    const released = walkStops && ((this.progress >= 2.5 && this.progress < 2.85) || this.progress >= 5.35);
    const force = released ? 0 : this.progress < runTime ? 1 : this.travelled < length ? transition : 0;
    const distance = Math.min(length - this.travelled, this.controller.movementPace(force) * 5 * dt);
    this.travelled += distance;
    const forward = effort ? this.travelled - length / 2 : 0;
    if (!this.reset && jumpTimes) {
      for (const start of jumpTimes)
        if (prev < start && this.progress >= start) this.controller.startJump(this.progress - start);
    }
    if (!this.reset && this.movement === "chainJump" && this.controller.jumps === 1 && this.controller.canJump)
      this.controller.startJump();
    const pose = this.controller.update(dt, distance, force, this.reset);
    pose.rootX = this.x * this.scale + this.sin * forward;
    pose.rootZ = this.z * this.scale + this.cos * forward;
    const turn = pivot ? Math.min(1, Math.max(0, (this.progress - .3) / 1.9)) : 0;
    pose.yaw = this.angle + 2 * Math.PI * turn * turn * (3 - 2 * turn);
    pose.scale = this.scale;
    pose.rootY = this.groundAt(pose.rootX, pose.rootZ, this.reset ? 0 : pose.rootY);
    pose.groundAt = this.groundAt;
    pose.reset = this.reset;
    this.reset = false;
    return this.pose = pose;
  }

  inspect() {
    const pose = this.pose;
    return pose && { gaitMode: pose.mode, gaitPhase: pose.phase, gaitSpeed: pose.speed,
      gaitLift: pose.lift, gaitRootHeight: pose.rootY, gaitRunBlend: pose.runBlend,
      jumpPhase: pose.jump?.phase, jumpBlend: pose.jump?.blend, jumpLead: pose.jump?.lead, jumps: this.controller.jumps };
  }
}
