import { SceneSlot } from "@worldforge/web";
import {
  Color, Group, InstancedBufferAttribute, InstancedMesh, MathUtils, MeshBasicMaterial,
  Object3D, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils,
} from "three";

const lightingModes = ["auto", "day", "dusk", "off"];
const town = "peacefulCountry";

function createWindows(scope, spots) {
  const geometry = scope.own(new PlaneGeometry(1, 1));
  const material = scope.own(new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  const mesh = scope.own(new InstancedMesh(geometry, material, spots.length));
  mesh.name = "east-gate-warm-windows";
  const transform = new Object3D();
  const honey = new Color(0xffbb68), amber = new Color(0xfb9b4a), glass = new Color();
  for (const [i, { position, width, height, yaw }] of spots.entries()) {
    transform.position.copy(position);
    transform.rotation.y = yaw;
    transform.scale.set(width - 0.06, height - 0.06, 1);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, glass.copy(honey).lerp(amber, (i % 7) / 6));
  }
  mesh.computeBoundingSphere();
  return mesh;
}

function createSmoke(scope, spots, mobile) {
  const puffs = mobile ? 3 : 5;
  const geometry = scope.own(new PlaneGeometry(1, 1));
  const phases = new Float32Array(spots.length * puffs);
  geometry.setAttribute("puffPhase", new InstancedBufferAttribute(phases, 1));
  const time = { value: 0 }, shade = { value: 0 };
  const material = scope.own(new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), time, shade },
    transparent: true, depthWrite: false, fog: true, toneMapped: false,
    vertexShader: /* glsl */`
      uniform float time;
      attribute float puffPhase;
      varying vec2 vUv;
      varying float vAge;
      #include <fog_pars_vertex>
      void main() {
        float age = fract(time * 0.123 + puffPhase);
        float sway = sin(time * 0.85 + puffPhase * 23.0) * age * 0.24;
        vec3 drift = vec3(1.5 * age + sway, 3.2 * age, 0.85 * age - sway);
        vec4 center = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec4 mvPosition = viewMatrix * (center + vec4(drift, 0.0));
        mvPosition.xy += position.xy * mix(0.34, 1.62, age);
        gl_Position = projectionMatrix * mvPosition;
        vUv = uv;
        vAge = age;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float shade;
      varying vec2 vUv;
      varying float vAge;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radius = length(p) + sin(p.x * 5.0 + p.y * 4.0 + vAge * 12.0) * 0.08;
        float density = (1.0 - smoothstep(0.1, 1.0, radius)) * smoothstep(0.0, 0.13, vAge) * (1.0 - vAge);
        vec3 ink = mix(vec3(0.72, 0.76, 0.78), vec3(0.62, 0.53, 0.49), shade);
        gl_FragColor = vec4(ink, 0.38 * density);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const mesh = scope.own(new InstancedMesh(geometry, material, phases.length));
  mesh.name = "east-gate-chimney-smoke";
  // The billboards expand and drift away from the static instance centers.
  mesh.frustumCulled = false;
  const transform = new Object3D();
  for (const [i, position] of spots.entries()) {
    transform.position.copy(position);
    transform.updateMatrix();
    for (let j = 0; j < puffs; j++) {
      const index = i * puffs + j;
      phases[index] = (j / puffs + i * 0.37) % 1;
      mesh.setMatrixAt(index, transform.matrix);
    }
  }
  return { mesh, time, shade };
}

/** @param {(amount: number) => void} [onDuskChange] For preview surfaces. */
export function createEastGateAmbient(scene, eastTown, mobile, onDuskChange) {
  const slot = new SceneSlot();
  const nearRadius = mobile ? 76 : 92;
  const releaseRadius = nearRadius + 18;
  let lighting = "auto", layer, dusk = 0, mounts = 0, releases = 0;

  return {
    setLighting(value) {
      if (!lightingModes.includes(value)) throw new RangeError("无效的东门环境光设置");
      lighting = value;
    },
    update(camera, seconds, night) {
      const ambient = eastTown?.ambient;
      if (!ambient?.windows.length || !ambient.chimneys.length) return;
      const { site } = eastTown;
      const distance = Math.hypot(camera.position.x - site.x, camera.position.z - site.z);
      if (!layer && distance <= nearRadius && lighting !== "off") {
        slot.enter(town, (scope) => {
          const group = new Group();
          group.name = "east-gate-ambient";
          const windows = createWindows(scope, ambient.windows);
          const chimneys = mobile ? ambient.chimneys.filter((_, index) => index % 2 === 0) : ambient.chimneys;
          const smoke = createSmoke(scope, chimneys, mobile);
          group.add(windows, smoke.mesh);
          scene.add(group);
          layer = { group, windows, smoke };
          mounts++;
          scope.defer(() => { group.removeFromParent(); layer = undefined; releases++; });
        });
      } else if (distance > releaseRadius || lighting === "off") {
        slot.clear();
      }
      const visible = Boolean(layer && distance <= nearRadius);
      const nearDusk = 1 - MathUtils.smoothstep(distance, 25, nearRadius);
      const nextDusk = nearDusk * (lighting === "auto" ? night : Number(lighting === "dusk"));
      if (dusk !== nextDusk) {
        dusk = nextDusk;
        onDuskChange?.(dusk);
      }
      if (!layer) return;
      const warmth = lighting === "auto" ? night : dusk;
      layer.group.visible = visible;
      layer.windows.material.opacity = 0.16 + 0.66 * warmth;
      layer.smoke.time.value = seconds;
      layer.smoke.shade.value = warmth;
    },
    stats() {
      return {
        lighting, dusk, allocated: Boolean(layer), visible: layer?.group.visible ?? false,
        windows: layer?.windows.count ?? 0, smoke: layer?.smoke.mesh.count ?? 0,
        windowOpacity: layer?.windows.material.opacity ?? 0, mounts, releases,
      };
    },
  };
}
