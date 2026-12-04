import { DataTexture, FloatType, MathUtils, Matrix4, RGBAFormat, Vector3, type MeshStandardMaterial } from "three";
import { capsuleCollisionGLSL, capsuleRayExit, ClothSurface, clothGridEdges, clothGridTethers } from "@worldforge/web";

const columns = 32, rows = 10;
const waistY = 1.09, hemY = .532;
const waistAxes = [.130, .085];
const hipEase = [.060, .040];
const hemEase = [.018, .023];
const capsules = [
  { a: 0, b: 1, radius: .078 }, { a: 3, b: 4, radius: .078 },
  { a: 1, b: 2, radius: .063 }, { a: 4, b: 5, radius: .063 },
];
const gravity = [0, -9.81, 0] as const;

export function uniformLiningDown(y: number) {
  return MathUtils.clamp((waistY - y) / (waistY - hemY), 0, 1);
}

export function uniformLiningPoint(out: Vector3, angle: number, down: number) {
  const ease = 1 - (1 - down) ** 4;
  const width = waistAxes[0] + hipEase[0] * ease + hemEase[0] * down;
  const depth = waistAxes[1] + hipEase[1] * ease + hemEase[1] * down;
  return out.set(Math.cos(angle) * width, MathUtils.lerp(waistY, hemY, down), Math.sin(angle) * depth);
}

// Simulate a continuous lining and transfer its displacement onto the
// irregular imported panels, keeping their pleats, trims and layer offsets.
export function createUniformDrape(bindPelvis: Matrix4, pelvisPose: Matrix4, legPoses: Matrix4[]) {
  const count = columns * rows;
  const rest = new Float32Array(count * 3), pinned = new Uint8Array(count);
  const targets = new Float32Array(rest.length), directions = new Float32Array(rest.length);
  const colliders = new Float32Array(legPoses.length * 3);
  const texels = new Float32Array(count * 4);
  const texture = new DataTexture(texels, columns, rows, RGBAFormat, FloatType);
  const point = new Vector3(), direction = new Vector3();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const i = row * columns + col;
      const angle = col * Math.PI * 2 / columns;
      uniformLiningPoint(point, angle, row / (rows - 1)).toArray(rest, i * 3);
      pinned[i] = Number(row === 0);
    }
  }
  const solver = new ClothSurface({ rest, pinned, capsules, resetDirections: directions,
    edges: [...clothGridTethers(columns, rows, rest), ...clothGridEdges(columns, rows, true)],
    clearance: .012, damping: 8, shapeMemory: 70, simulationHz: 120, iterations: 8, maxContactCorrection: .05 });
  const inverseBind = bindPelvis.clone().invert();
  const skin = new Matrix4(), frame = new Matrix4(), root = new Matrix4(), inverseRoot = new Matrix4();
  const legPoints = legPoses.map(() => new Vector3());
  const lowerOffset = new Vector3(), upperOffset = new Vector3(), contactPoint = new Vector3();
  const limb = new Vector3(), transverse = new Vector3(), toContact = new Vector3();
  const capsuleSpans = capsules.map(() => new Vector3());
  let replaced = true;

  function jointClearance(outward: Vector3) {
    let push = 0;
    capsules.forEach(({ a, b, radius }, index) => {
      const start = legPoints[a], end = legPoints[b];
      const clearance = radius + .021;
      const span = capsuleSpans[index];
      const along = span.dot(outward);
      limb.copy(span).addScaledVector(outward, -along);
      toContact.subVectors(contactPoint, start);
      const fromStart = toContact.dot(outward);
      transverse.copy(toContact).addScaledVector(outward, -fromStart);
      const lengthSq = Math.max(limb.lengthSq(), 1e-8);
      const t = MathUtils.clamp(transverse.dot(limb) / lengthSq, 0, 1);
      const distance = transverse.addScaledVector(limb, -t).length();
      const weight = 1 - MathUtils.smoothstep(distance, clearance, clearance + .055);
      const cap = Math.max(0, along) - fromStart + clearance;
      const tangent = t * along - fromStart + clearance * Math.sqrt(1 + along * along / lengthSq);
      const support = Math.max(0, Math.min(cap, tangent)) * weight;
      push = Math.max(push, support, capsuleRayExit(contactPoint, outward, start, end, clearance));
    });
    return push;
  }

  return {
    update(dt: number, reset: boolean, yaw: number, lift: number) {
      reset ||= replaced;
      replaced = false;
      skin.multiplyMatrices(pelvisPose, inverseBind);
      root.makeRotationY(yaw).setPosition(0, lift, 0);
      frame.multiplyMatrices(root, skin);
      inverseRoot.copy(root).invert();
      for (let i = 0; i < rest.length; i += 3) {
        point.fromArray(rest, i).applyMatrix4(frame).toArray(targets, i);
        if (reset) direction.set(rest[i], 0, rest[i + 2]).transformDirection(frame).toArray(directions, i);
      }
      legPoses.forEach((pose, i) => legPoints[i].setFromMatrixPosition(pose).applyMatrix4(root));
      for (const hip of [0, 3]) {
        // Keep the thigh cap below the pinned waistband as the leg bends.
        direction.subVectors(legPoints[hip + 1], legPoints[hip]).normalize();
        legPoints[hip].addScaledVector(direction, .13);
      }
      legPoints.forEach((leg, i) => leg.toArray(colliders, i * 3));
      const positions = solver.update(Math.min(dt, 1 / 30), targets, colliders, gravity, reset);
      for (const leg of legPoints) leg.applyMatrix4(inverseRoot);
      capsules.forEach(({ a, b }, i) => capsuleSpans[i].subVectors(legPoints[b], legPoints[a]));
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        // The display mesh needs a model-space displacement, without the
        // inertial frame's root translation or heading.
        point.fromArray(positions, k).applyMatrix4(inverseRoot);
        direction.fromArray(rest, k).applyMatrix4(skin);
        point.sub(direction);
        // The lining carries secondary motion. Preserve the tailored cut as
        // the proxy compresses, especially on takeoff and landing.
        const rise = MathUtils.clamp(point.y, -.045, .065);
        point.setY(0).clampLength(0, .09).setY(rise).toArray(texels, i * 4);
      }
      texture.needsUpdate = true;
    },
    reset() { replaced = true; },
    clearanceForJoint(point: Vector3, outward: Vector3) {
      let push = 0;
      for (const { a, b, radius } of capsules) {
        push = Math.max(push, capsuleRayExit(point, outward, legPoints[a], legPoints[b], radius + .014));
      }
      return push;
    },
    targetForJoint(angle: number, down: number, out: Vector3) {
      const column = Math.round(angle / (2 * Math.PI) * columns) % columns;
      const row = down * (rows - 1), lower = Math.floor(row), upper = Math.min(lower + 1, rows - 1);
      lowerOffset.fromArray(texels, (lower * columns + column) * 4);
      upperOffset.fromArray(texels, (upper * columns + column) * 4);
      lowerOffset.lerp(upperOffset, row - lower).multiplyScalar(MathUtils.smoothstep(down, .06, .40));
      uniformLiningPoint(out, angle, down);
      contactPoint.set(out.x * .84, out.y, out.z * .84).applyMatrix4(skin).add(lowerOffset);
      out.applyMatrix4(skin).add(lowerOffset);
      // Add support beside the capsule silhouette so neighboring fixed-length
      // links begin to lift before the knee reaches the center of a panel.
      uniformLiningPoint(direction, angle, down).setY(0).transformDirection(skin);
      const push = Math.min(jointClearance(direction), .25);
      return out.addScaledVector(direction, push * MathUtils.smoothstep(down, .16, .49));
    },
    inspect() { return { solver: "engine-xpbd-surface", particles: count, maxStretch: solver.maxStretch }; },
    dispose() { texture.dispose(); },
    apply(material: MeshStandardMaterial) {
      material.customProgramCacheKey = () => "o7218-skirt-surface";
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, {
          skirtDisplacement: { value: texture }, skirtSkin: { value: skin }, skirtLegs: { value: legPoints },
        });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", `
          #include <common>
          attribute float skirtPanel;
          uniform sampler2D skirtDisplacement;
          uniform mat4 skirtSkin;
          uniform vec3 skirtLegs[6];
          ${capsuleCollisionGLSL}
          vec3 skirtSample(float column, float row) {
            vec2 uv = (vec2(mod(column, ${columns}.), row) + .5) / vec2(${columns}., ${rows}.);
            return texture2D(skirtDisplacement, uv).xyz;
          }
          vec3 skirtOffset(float angle, float down) {
            float column = fract(angle / 6.2831853 + 1.0) * ${columns}.;
            float row = down * ${rows - 1}.;
            float x = floor(column), y = floor(row), nextY = min(y + 1.0, ${rows - 1}.);
            vec3 top = mix(skirtSample(x, y), skirtSample(x + 1.0, y), fract(column));
            vec3 bottom = mix(skirtSample(x, nextY), skirtSample(x + 1.0, nextY), fract(column));
            return mix(top, bottom, fract(row));
          }
          vec3 skirtClearance(vec3 panel, vec3 outward) {
            float push = 0.0;
            ${capsules.map(({ a, b, radius }) => `push = max(push, capsuleClothPush(panel, outward,
              skirtLegs[${a}], skirtLegs[${b}], ${(radius + .015).toFixed(3)}, .055));`).join("\n")}
            return outward * push;
          }
        `).replace("#include <skinning_vertex>", `
          #include <skinning_vertex>
          if (skirtPanel > .5 && position.y < ${waistY}) {
            float down = clamp((${waistY} - position.y) / (${waistY} - ${hemY}), 0.0, 1.0);
            vec2 axes = vec2(${waistAxes.join(", ")})
              + vec2(${hipEase.join(", ")}) * (1.0 - pow(1.0 - down, 4.0))
              + vec2(${hemEase.join(", ")}) * down;
            vec2 angular = position.xz / axes;
            float angle = atan(angular.y, angular.x);
            vec3 offset = skirtOffset(angle, down) * smoothstep(.06, .40, down);
            vec2 inner = vec2(cos(angle), sin(angle)) * axes * .84;
            vec3 outward = normalize(mat3(skirtSkin) * vec3(inner.x, 0.0, inner.y));
            // Project a common lining reference, so the layers do not all
            // converge on the same capsule surface when the knee pushes them.
            vec3 panel = (skirtSkin * vec4(inner.x, position.y, inner.y, 1.0)).xyz + offset;
            vec3 cloth = (skirtSkin * vec4(position, 1.0)).xyz + offset;
            cloth += skirtClearance(panel, outward) * smoothstep(.20, .53, down);
            transformed = mix(cloth, transformed, smoothstep(1.04, ${waistY}, position.y));
          }
        `);
      };
    },
  };
}
