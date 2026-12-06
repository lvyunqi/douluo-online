import { GaussianBatch } from "@worldforge/render-gaussian";
import { CatmullRomCurve3, DynamicDrawUsage, Group, Matrix4, Mesh, Quaternion, Vector3 } from "three";

const turns = Math.PI * 2;
const sampleCount = 256;
const colors = ["#32d6dc", "#21b9c9", "#75ebe3", "#8af3e7"];

function makeStream(kind) {
  const upper = kind !== "lower", mirror = kind === "mirror";
  const controls = (upper ? [
    [-0.21, 1.00, -0.30], [-0.29, 1.20, -0.06], [-0.20, 1.39, 0.26], [-0.08, 1.30, 0.60],
    [-0.18, 1.37, 0.94], [-0.14, 1.42, 1.12], [-0.23, 1.46, 1.32], [-0.28, 1.49, 1.48],
  ] : [
    [0.20, 1.00, -0.28], [0.30, 1.04, 0.02], [0.32, 0.98, 0.35], [0.20, 1.02, 0.65],
    [0.29, 0.83, 0.91], [0.20, 0.61, 1.14], [0.29, 0.47, 1.30], [0.33, 0.44, 1.49],
  ]).map(([x, y, z]) => [mirror ? -x : x, y, z]);
  const curve = new CatmullRomCurve3(controls.map(([x, y, z]) => new Vector3(x, y, z)));
  curve.arcLengthDivisions = 512;
  const positions = new Float32Array((sampleCount + 1) * 3);
  const tangents = new Float32Array(positions.length), widths = new Float32Array(positions.length);
  const position = new Vector3(), tangent = new Vector3(), width = new Vector3();
  for (let index = 0; index <= sampleCount; index++) {
    const u = index / sampleCount;
    curve.getPointAt(u, position);
    curve.getTangentAt(u, tangent);
    width.set(0.10, 1, 0.15);
    width.addScaledVector(tangent, -width.dot(tangent)).normalize();
    position.toArray(positions, index * 3);
    tangent.toArray(tangents, index * 3);
    width.toArray(widths, index * 3);
  }
  return { positions, tangents, widths, length: curve.getLength(), upper };
}

export function createGaleWolfWind(scope, { density = 1 } = {}) {
  if (!Number.isFinite(density) || density <= 0) throw new RangeError("Wind density must be positive and finite");
  const segments = Math.max(24, Math.round(72 * density));
  const particleCount = Math.max(30, Math.round(90 * density));
  const streams = [makeStream("upper"), makeStream("lower"), makeStream("mirror")];
  const specs = [], points = [];
  function add(stream, phase, lane, layer, seed) {
    specs.push({ stream, phase, lane, layer, seed });
    points.push({ p: [0, 0, 0], s: [0.01, 0.01, 0.01], c: colors[layer], a: 0 });
  }
  for (let stream = 0; stream < streams.length; stream++) {
    for (let index = 0; index < segments; index++) {
      const phase = (index + 0.5) / segments;
      const seed = index * 2.39996 + stream * 1.73;
      for (let lane = 0; lane < 3; lane++) add(stream, phase, lane, 0, seed + lane * 1.91);
      for (let lane = 0; lane < 4; lane++) add(stream, phase, lane, 2, seed + lane * 2.17);
      if (index % 2 === 0) add(stream, phase, 0, 1, seed);
    }
    for (let index = 0; index < particleCount; index++) {
      const seed = index * 2.39996 + stream * 2.17;
      add(stream, (index + 0.37) / particleCount, index % 4, 3, seed);
    }
  }
  const batch = scope.own(new GaussianBatch(points, { blend: "add" }));
  const object = new Group();
  object.name = "gale-wolf-wind";
  const shoulder = new Vector3(0, 1, -0.29);
  const view = new Vector3();
  // Alpha fur leaves depth unwritten in SDK 0.1.0. Composite the far wind
  // before that fur and the near wind after it, sharing the animated buffer.
  const material = batch.mesh.material;
  material.uniforms.windOrigin = { value: shoulder };
  material.uniforms.windView = { value: view };
  material.uniforms.windPass = { value: 1 };
  material.vertexShader = "uniform vec3 windOrigin,windView;\nvarying float windDepth;\n" + material.vertexShader.replace(
    "gl_Position=clip;", "windDepth=dot(center-windOrigin,windView);\n  gl_Position=clip;",
  );
  material.fragmentShader = "uniform float windPass;\nvarying float windDepth;\n" + material.fragmentShader.replace(
    "gl_FragColor=vec4(rgb,a);",
    "float front=smoothstep(-.025,.025,windDepth);\n  a*=mix(1.-front,front,windPass);\n  gl_FragColor=vec4(rgb,a);",
  );
  const behindMaterial = scope.own(material.clone());
  behindMaterial.uniforms = { ...material.uniforms, windPass: { value: 0 } };
  const behind = new Mesh(batch.mesh.geometry, behindMaterial);
  behind.frustumCulled = false;
  behind.renderOrder = 1;
  object.add(behind, batch.mesh);
  scope.defer(() => object.removeFromParent());
  // The released 0.1.0 additive path preserves these exposed geometry attributes.
  const geometry = batch.mesh.geometry;
  const center = geometry.getAttribute("center").setUsage(DynamicDrawUsage);
  const sigma = geometry.getAttribute("sigma").setUsage(DynamicDrawUsage);
  const orientation = geometry.getAttribute("orientation").setUsage(DynamicDrawUsage);
  const pigment = geometry.getAttribute("pigment").setUsage(DynamicDrawUsage);
  const position = new Vector3(), tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  const frame = new Matrix4(), rotation = new Quaternion();
  let lastTime = NaN;

  function pose(seconds, moving = true) {
    const time = moving ? seconds : 0;
    if (time === lastTime) return;
    lastTime = time;
    for (let index = 0; index < specs.length; index++) {
      const spec = specs[index], stream = streams[spec.stream];
      const speed = spec.layer === 3 ? 0.23 + 0.035 * Math.sin(spec.seed) : 0.17;
      const progress = spec.phase + time * speed;
      const u = progress - Math.floor(progress);
      const sample = u * sampleCount;
      const before = Math.floor(sample) * 3, after = before + 3, mix = sample % 1;
      const p = stream.positions, t = stream.tangents, w = stream.widths;
      position.set(p[before] + (p[after] - p[before]) * mix,
        p[before + 1] + (p[after + 1] - p[before + 1]) * mix,
        p[before + 2] + (p[after + 2] - p[before + 2]) * mix);
      tangent.set(t[before] + (t[after] - t[before]) * mix,
        t[before + 1] + (t[after + 1] - t[before + 1]) * mix,
        t[before + 2] + (t[after + 2] - t[before + 2]) * mix).normalize();
      across.set(w[before] + (w[after] - w[before]) * mix,
        w[before + 1] + (w[after + 1] - w[before + 1]) * mix,
        w[before + 2] + (w[after + 2] - w[before + 2]) * mix);
      across.addScaledVector(tangent, -across.dot(tangent)).normalize();
      normal.crossVectors(tangent, across);
      rotation.setFromRotationMatrix(frame.makeBasis(tangent, across, normal));
      const envelope = Math.sin(Math.PI * u);
      const spread = 0.018 + 0.032 * Math.sin(Math.PI * u * 0.82) + 0.060 * u * u;
      const wave = u * turns * 2.1 - time * 1.7 + spec.stream * 2.2;
      const pulse = 0.67 + 0.33 * Math.sin(wave + spec.lane * 1.71);
      const ramp = Math.min(1, u / 0.09, (1 - u) / 0.18);
      const fade = ramp * ramp * (3 - 2 * ramp);
      const dissolve = 1 - Math.max(0, (u - 0.42) / 0.58);
      const angle = spec.lane * 2.39996 + wave * 0.37;
      // Fill a cross-section with soft volumes. Independent lanes peel away
      // into short fragments and dissolve downstream.
      const radius = spread * (0.35 + spec.lane * 0.17);
      position.addScaledVector(across, Math.cos(angle) * radius);
      position.addScaledVector(normal, Math.sin(angle) * radius * 0.8);
      position.addScaledVector(across, Math.sin(wave * 1.7 + spec.lane) * spread * 0.16);
      const spacing = stream.length / segments;
      let length = spacing * (0.70 + pulse * 0.26);
      let width = (0.010 + spread * 0.19) * (0.75 + pulse * 0.25);
      let thickness = width * 0.8;
      let opacity = 0.11 * fade * dissolve * (0.35 + pulse * 0.65);
      if (spec.layer === 1) {
        length *= 1.6;
        width = spread * 0.66;
        thickness = width;
        opacity = 0.024 * fade * dissolve;
      } else if (spec.layer === 2) {
        const curl = u * turns * (1.25 + spec.lane * 0.19) - time * 1.3 + spec.lane * 2.13;
        const crest = Math.max(0, Math.sin(wave * 1.2 + spec.lane * 2.07));
        const breakup = 0.5 + 0.5 * Math.sin(spec.seed * 1.37);
        position.addScaledVector(across, Math.sin(curl) * spread * (0.4 + u));
        position.addScaledVector(normal, Math.cos(curl * 1.1) * spread * (0.3 + u));
        position.addScaledVector(normal, Math.sin(spec.seed * 2.13) * spread * 0.32 * u);
        length *= 0.36 + breakup * 0.49;
        width = (0.004 + 0.006 * pulse) * (1 - u * 0.35);
        thickness = width * 0.85;
        opacity = fade * (0.012 + 0.24 * crest * crest * breakup) * Math.pow(dissolve, 0.65);
      } else if (spec.layer === 3) {
        const scatter = spread * (0.5 + u * 1.7);
        position.addScaledVector(normal, Math.cos(spec.seed * 1.3) * scatter);
        position.addScaledVector(across, Math.sin(spec.seed) * scatter);
        const fragment = 0.5 + 0.5 * Math.sin(spec.seed * 1.73);
        length = 0.003 + 0.010 * fragment * (1 - u * 0.5);
        width = 0.0018 + 0.0035 * fragment;
        thickness = width;
        opacity = (0.13 + 0.28 * fragment) * fade * Math.min(1, u * 2.2) * (0.55 + 0.45 * envelope);
      }
      opacity *= stream.upper ? 1 : 0.80;
      center.setXYZ(index, position.x, position.y, position.z);
      sigma.setXYZ(index, length, width, thickness);
      orientation.setXYZW(index, rotation.x, rotation.y, rotation.z, rotation.w);
      pigment.setW(index, opacity);
    }
    center.needsUpdate = true;
    sigma.needsUpdate = true;
    orientation.needsUpdate = true;
    pigment.needsUpdate = true;
  }
  pose(0, false);
  return {
    object,
    count: batch.count,
    pose,
    draw(camera) {
      object.worldToLocal(camera.getWorldPosition(view));
      view.sub(shoulder).normalize();
      // End-on viewing stacks more luminous kernels into the same pixels.
      const gain = 1 - 0.45 * view.z * view.z;
      batch.update(camera, 0, lastTime, gain);
      behind.visible = batch.mesh.visible;
    },
  };
}
