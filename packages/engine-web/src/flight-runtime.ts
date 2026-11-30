export const FLIGHT_STEP_MS = 1000 / 60;

export interface FlightMap {
  cells: number;
  origin: readonly [number, number];
  spacing: number;
  base: number;
  scale: number;
  heights: Uint16Array;
  water?: number;
  boxes?: readonly (readonly [number, number, number, number, number, number])[];
}

export interface FlightInput {
  turn?: number;
  pitch?: number;
  boost?: boolean;
  brake?: boolean;
}

interface FlightExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  flight_world(cells: number, x: number, z: number, spacing: number, base: number, scale: number, water: number): number;
  flight_height(i: number, value: number): void;
  flight_box(x: number, y: number, z: number, xx: number, yy: number, zz: number): void;
  flight_reset(x: number, y: number, z: number, yaw: number): number;
  flight_step(turn: number, pitch: number, flags: number): number;
  flight_land(x: number, y: number, z: number, yaw: number): number;
  flight_launch(): number;
}

export interface FlightPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  energy: number;
  clearance: number;
  pullUp: number;
  impact: number;
  mode: "flight" | "approach" | "parked";
  remaining: number;
}

/** Host for the optional Rust engine-flight-web module. Each instance owns its world and state. */
export class FlightRuntime {
  private values?: Float32Array;
  private readonly wasm: FlightExports;
  assist = true;

  static async create(module: WebAssembly.Module, map: FlightMap) {
    const instance = await WebAssembly.instantiate(module);
    return new FlightRuntime(instance.exports as FlightExports, map);
  }

  private constructor(wasm: FlightExports, map: FlightMap) {
    this.wasm = wasm;
    const { cells, origin, spacing, base, scale, water, heights, boxes } = map;
    if (!Number.isInteger(cells) || cells < 1 || heights.length !== (cells + 1) ** 2
      || ![...origin, spacing, base, scale, water ?? 0].every(Number.isFinite)
      || !wasm.flight_world(cells, ...origin, spacing, base, scale, water ?? Number.NaN)) {
      throw new RangeError("Invalid flight heightfield");
    }
    for (let i = 0; i < heights.length; i++) wasm.flight_height(i, heights[i]);
    for (const bounds of boxes ?? []) wasm.flight_box(...bounds);
  }

  reset(x: number, y: number, z: number, yaw: number, out: FlightPose): FlightPose {
    if (![x, y, z, yaw].every(Number.isFinite)) throw new RangeError("Invalid flight start");
    const pointer = this.wasm.flight_reset(x, y, z, yaw);
    if (!pointer) throw new RangeError("Flight start is outside the world or intersects a surface");
    return this.read(pointer, out);
  }

  step(input: FlightInput, out: FlightPose): FlightPose {
    const flags = Number(!!input.boost) | (Number(!!input.brake) << 1) | (Number(!this.assist) << 2);
    return this.read(this.wasm.flight_step(input.turn ?? 0, input.pitch ?? 0, flags), out);
  }

  land(x: number, y: number, z: number, yaw: number) {
    return [x, y, z, yaw].every(Number.isFinite) && !!this.wasm.flight_land(x, y, z, yaw);
  }

  launch() {
    return !!this.wasm.flight_launch();
  }

  private read(pointer: number, out: FlightPose) {
    const memory = this.wasm.memory.buffer;
    if (this.values?.buffer !== memory || this.values.byteOffset !== pointer)
      this.values = new Float32Array(memory, pointer, 13);
    const v = this.values;
    out.x = v[0]; out.y = v[1]; out.z = v[2];
    out.yaw = v[3]; out.pitch = v[4]; out.roll = v[5];
    out.speed = v[6]; out.energy = v[7]; out.clearance = v[8];
    out.pullUp = v[9]; out.impact = v[10]; out.mode = v[11] === 2 ? "parked" : v[11] === 1 ? "approach" : "flight";
    out.remaining = v[12];
    return out;
  }
}

export function createFlightPose(): FlightPose {
  return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, energy: 1, clearance: 0, pullUp: 0, impact: 0, mode: "flight", remaining: 0 };
}
