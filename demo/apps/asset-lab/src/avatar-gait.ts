import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { ValleyLocomotion, valleyPace } from "../../web/src/avatar/valley-gait";
import type { ValleyLocomotionPose } from "../../web/src/avatar/valley-rig";
import { choice, type MountContext, type Sample, type Values } from "./contracts";

const movement = {
  stand: "站立", walk: "慢走", brisk: "快走", run: "轻跃起跑",
  jump: "原地跳跃", briskJump: "快走起跳", runJump: "奔跑起跳", chainJump: "移动连跳", slowDown: "奔跑转快走",
};
const surfaces = { flat: "平地", stairs: "两级台阶", edge: "单脚踩台阶" };

export const gaitControls = [
  choice("movement", "步态演示", "walk", movement),
  choice("surface", "脚下地形", "flat", surfaces),
];

const input = { stand: 0, walk: 0.24, brisk: 0.63, run: 1, jump: 0, briskJump: 0.63, runJump: 1, chainJump: .56, slowDown: .65 };
const jumpAt: Partial<Record<keyof typeof input, readonly number[]>> = {
  jump: [.24], briskJump: [.36], runJump: [.47], chainJump: [.24, 1.02],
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
    const runJump = this.movement === "runJump";
    const runTime = !edge && this.movement === "slowDown" ? .43 : 0;
    const speed = valleyPace(effort) * (runJump ? 3.3 : 5);
    const length = runJump || runTime || this.movement === "chainJump" ? 3.8 : 2.7;
    const runDistance = runTime * 5;
    const movingTime = speed ? runTime + (length - runDistance) / speed : Infinity;
    const loop = !speed && jumpTimes ? 1.45 : movingTime + .42;
    this.reset ||= frame.reset;
    if (this.reset) this.progress = 0;
    const prev = this.progress;
    this.progress += this.reset ? 0 : frame.dt;
    if (this.progress >= loop) {
      this.progress = 0;
      this.reset = true;
    }
    const travelled = Math.min(this.progress, runTime) * 5 + Math.max(0, Math.min(this.progress, movingTime) - runTime) * speed;
    const previous = Math.min(prev, runTime) * 5 + Math.max(0, Math.min(prev, movingTime) - runTime) * speed;
    const distance = this.reset ? 0 : travelled - previous;
    const force = this.progress < runTime ? 1 : this.progress < movingTime ? effort : 0;
    const forward = speed ? travelled - length / 2 : 0;
    if (!this.reset && jumpTimes) {
      for (const start of jumpTimes)
        if (prev < start && this.progress >= start) this.controller.startJump(this.progress - start);
    }
    const pose = this.controller.update(this.reset ? 0 : frame.dt, distance, force, this.reset);
    pose.rootX = this.x * this.scale + this.sin * forward;
    pose.rootZ = this.z * this.scale + this.cos * forward;
    pose.yaw = this.angle;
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
      gaitLift: pose.lift, gaitRootHeight: pose.rootY, gaitLaunches: this.controller.launches,
      jumpPhase: pose.jump?.phase, jumpBlend: pose.jump?.blend, jumpLead: pose.jump?.lead, jumps: this.controller.jumps };
  }
}
