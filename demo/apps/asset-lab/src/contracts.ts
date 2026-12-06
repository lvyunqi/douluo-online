import type { ResourceScope } from "@worldforge/web";
import type { Object3D, PerspectiveCamera, Scene } from "three";
import type { ValleyLocomotionPose } from "../../web/src/avatar/valley-rig";

export type Value = number | string | boolean;
export type Values = Record<string, Value>;
type Field = { key: string; label: string };
export type Control = Field & (
  | { type: "range"; value: number; min: number; max: number; step: number }
  | { type: "number"; value: number; min: number; max: number }
  | { type: "select"; value: string; options: Record<string, string> }
  | { type: "toggle"; value: boolean }
  | { type: "color"; value: string }
);

export const range = (key: string, label: string, value: number, min: number, max: number, step: number): Control =>
  ({ type: "range", key, label, value, min, max, step });
export const choice = (key: string, label: string, value: string, options: Record<string, string>): Control =>
  ({ type: "select", key, label, value, options });
export const toggle = (key: string, label: string, value: boolean): Control =>
  ({ type: "toggle", key, label, value });

export function defaults(controls: readonly Control[] = []): Values {
  return Object.fromEntries(controls.map(({ key, value }) => [key, value]));
}

export function checked(controls: readonly Control[], patch: Values): Values {
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw new TypeError("Expected a settings object");
  const result: Values = {};
  for (const [key, value] of Object.entries(patch)) {
    const field = controls.find((control) => control.key === key);
    if (!field) throw new RangeError(`Unknown setting: ${key}`);
    const valid =
      field.type === "range" ? typeof value === "number" && Number.isFinite(value) && value >= field.min && value <= field.max :
      field.type === "number" ? typeof value === "number" && Number.isInteger(value) && value >= field.min && value <= field.max :
      field.type === "select" ? typeof value === "string" && Object.hasOwn(field.options, value) :
      field.type === "color" ? typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) :
      typeof value === "boolean";
    if (!valid) throw new RangeError(`Invalid value for ${key}: ${String(value)}`);
    result[key] = value;
  }
  return result;
}

export interface Sample {
  seconds: number;
  dt: number;
  reset: boolean;
  paused?: boolean;
  /** Horizontal distance traveled in the avatar's model units. */
  locomotionDistance?: number;
  locomotionPose?: ValleyLocomotionPose;
}

export interface Specimen {
  contactAnchor?: Object3D;
  select?(): void | Promise<void>;
  deselect?(): void;
  apply?(values: Values, patch: Values): void;
  sample?(sample: Sample): void;
  inspect?(): Record<string, unknown>;
  importModel?(file: Blob): Promise<void>;
  replaceAtlas?(id: string, image: Blob | null): Promise<boolean>;
}

export interface Exhibit<Shared> {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  height: number;
  width?: number;
  viewWidth?: number;
  viewElevation?: number;
  portraitHeight?: number;
  viewFraming?(values: Readonly<Values>): { width: number; offsetX: number; offsetZ: number } | undefined;
  liveControls?: boolean;
  controls?: readonly Control[];
  material?: boolean;
  mount(context: MountContext<Shared>, x: number, z: number): Specimen | void;
}

export interface MountContext<Shared> {
  scope: ResourceScope;
  assetScope?: ResourceScope;
  clothProfile?: "player" | "peer";
  scene: Scene;
  shared: Shared;
  beforeDraw(callback: (camera: PerspectiveCamera) => void): void;
  redraw(): void;
}

export function metadata<Shared>(definition: Exhibit<Shared>) {
  const { id, name, category, description, tags, controls, material } = definition;
  return structuredClone({ id, name, category, description, tags, controls: controls ?? [], material: !!material });
}
