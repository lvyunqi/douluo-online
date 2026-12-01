import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createVisualRandom } from "@worldforge/web";
import houseModel from "./reference/majo/bld_house_fantasy.glb?url";
import gazeboModel from "./reference/majo/bld_gazebo.glb?url";
import willowModel from "./reference/majo/tree_willow_2.glb?url";
import cherryModel from "./reference/majo/tree_cherry_2.glb?url";
import flowerModel from "./reference/majo/plant_flower_2.glb?url";
import terrainTextureSource from "./reference/petalwake/assets/textures/ground_c.webp";
import streetTextureSource from "./reference/petalwake/assets/textures/cobble_c.webp";

const random = createVisualRandom(131124);
let ready = false,
  pending;
const shoreline = [];
let brook;
const windMaterials = [];

function heightAt(x, z) {
  const foothill =
    0.36 * Math.sin(z * 0.008 + x * 0.006) +
    0.22 * Math.sin(x * 0.021 - z * 0.014);
  const knoll = 0.44 * Math.sin(x * 0.027 + z * 0.018) * Math.cos(z * 0.031);
  const path = Math.max(0, 1 - Math.abs(x) / 5.1);
  const trail = Math.exp(-((x - 0.72 * Math.sin(z * 0.018)) ** 2) / 4.2);
  const stream = Math.exp(-((x - 20 * Math.sin(z * 0.008 + 1.2)) ** 2) / 28);
  return foothill + knoll - path * 0.12 - trail * 0.06 - stream * 0.32;
}

function texturedGround(src, repeat = 8) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => {
    const texture = new T.Texture(image);
    texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(repeat, repeat * 1.35);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  });
}

function sculptedGround(texture) {
  const nx = 90,
    nz = 126,
    x0 = -155,
    x1 = 155,
    z0 = -104,
    z1 = 585;
  const positions = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx,
        z = z0 + ((z1 - z0) * j) / nz;
      positions.push(x, heightAt(x, z), z);
      uv.push((x - x0) / 15, (z - z0) / 17);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i,
        b = a + 1,
        c = a + nx + 1,
        d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ map: texture, roughness: 1, color: 0xf5edcf }),
  );
  mesh.position.y = -0.025;
  mesh.receiveShadow = true;
  mesh.name = "Petalwake textured terrain";
  return mesh;
}

function packedRoad(texture) {
  const segments = 620,
    positions = [],
    uv = [],
    indices = [];
  for (let i = 0; i <= segments; i++) {
    const z = -35 + (440 * i) / segments,
      center = 0.74 * Math.sin(z * 0.018);
    for (const side of [-1, 1]) {
      const x = center + side * (1.55 + 0.18 * Math.sin(z * 0.021));
      positions.push(x, heightAt(x, z) + 0.047, z);
      uv.push(side === -1 ? 0 : 1, (i / segments) * 86);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      map: texture,
      color: 0xe7d1aa,
      roughness: 1,
      side: T.DoubleSide,
    }),
  );
  mesh.receiveShadow = true;
  mesh.name = "Rural lane";
  return mesh;
}

function addStructuresRoot(scene, metal, stone) {
  const geometry = new T.TorusGeometry(4.3, 0.24, 8, 40);
  const arch = new T.Mesh(geometry, metal);
  arch.rotation.x = Math.PI / 2;
  arch.position.set(0, heightAt(0, 13) + 6.0, 13);
  arch.scale.set(1, 0.84, 1);
  arch.castShadow = true;
  scene.add(arch);
  for (const side of [-1, 1]) {
    const pier = new T.Mesh(new T.CylinderGeometry(0.75, 1, 5.7, 8), stone);
    pier.position.set(side * 3.4, heightAt(side * 3.4, 13) + 2.85, 13);
    pier.castShadow = true;
    pier.receiveShadow = true;
    scene.add(pier);
    const cap = new T.Mesh(new T.BoxGeometry(2.45, 0.38, 2), metal);
    cap.position.set(side * 3.4, heightAt(side * 3.4, 13) + 5.8, 13);
    cap.castShadow = true;
    scene.add(cap);
  }
  for (let side of [-1, 1]) {
    const base = new T.Mesh(new T.CylinderGeometry(0.2, 0.25, 0.8, 8), metal);
    base.position.set(side * 2.8, heightAt(side * 2.8, 11) + 0.4, 11);
    scene.add(base);
    const lantern = new T.Mesh(
      new T.OctahedronGeometry(0.29, 1),
      new T.MeshStandardMaterial({
        color: 0xffd083,
        emissive: 0xc47732,
        emissiveIntensity: 0.55,
      }),
    );
    lantern.position.set(side * 2.8, heightAt(side * 2.8, 11) + 1.05, 11);
    scene.add(lantern);
  }
}

async function gltf(url) {
  return new GLTFLoader().loadAsync(url);
}

function placeInstanced(root, assets, placements, wind = false) {
  const origins = new Map();
  for (const item of placements) {
    const gl = assets.get(item.model);
    if (!gl) continue;
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((node) => {
      if (!node.isMesh) return;
      const geo = node.geometry.clone().applyMatrix4(node.matrixWorld);
      const mat = (
        Array.isArray(node.material) ? node.material[0] : node.material
      ).clone();
      mat.side = T.DoubleSide;
      mat.roughness = Math.max(mat.roughness ?? 0.8, 0.75);
      if (wind && /leaf|canopy|leaves|bush/i.test(mat.name))
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uWorldWind = { value: 0 };
          shader.vertexShader = shader.vertexShader
            .replace(
              "#include <common>",
              "#include <common>\nuniform float uWorldWind;",
            )
            .replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\ntransformed.x += sin(uWorldWind + position.y*.72 + position.z*.35)*.035*clamp(position.y*.27,0.,1.);",
            );
          mat.userData.windShader = shader;
        };
      const key = item.model + "/" + node.uuid;
      let batch = origins.get(key);
      if (!batch) {
        batch = { geo, mat, items: [] };
        origins.set(key, batch);
      }
      const m = new T.Matrix4().compose(
        new T.Vector3(item.x, heightAt(item.x, item.z), item.z),
        new T.Quaternion().setFromAxisAngle(
          new T.Vector3(0, 1, 0),
          item.yaw ?? 0,
        ),
        new T.Vector3(item.scale ?? 1, item.scale ?? 1, item.scale ?? 1),
      );
      batch.items.push(m);
    });
  }
  for (const { geo, mat, items } of origins.values()) {
    const mesh = new T.InstancedMesh(geo, mat, items.length);
    items.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (wind) {
      for (const m of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        m.customProgramCacheKey = () => "east-gate-wind";
        windMaterials.push(m);
      }
    }
    root.add(mesh);
  }
}

function buildPlacements() {
  const urban = [],
    woods = [],
    flowers = [],
    shrubs = [];
  const houseModels = ["house", "house", "gazebo"];
  for (let i = 0; i < 11; i++) {
    const side = i % 2 ? 1 : -1;
    const z = 34 + Math.floor(i / 2) * 29;
    const x = side * (10 + random() * 6);
    const model = houseModels[i % houseModels.length];
    urban.push({
      model,
      x,
      z,
      yaw: side < 0 ? Math.PI : 0,
      scale: model === "house" ? [1.9174, 1.46, 1.65, 1.27][i % 4] : 2.5981,
    });
  }
  urban.push({ model: "house", x: 0, z: -2, yaw: 0, scale: 1.45 });
  for (let i = 0; i < 176; i++) {
    const angle = random() * Math.PI * 2,
      distance = 11 + random() ** 0.73 * 62;
    const z = 49 + random() * 475;
    const x = (i % 2 ? 1 : -1) * distance;
    if (Math.abs(x) < 8) continue;
    const model = i % 5 === 0 ? "willow" : "cherry";
    woods.push({
      model,
      x,
      z,
      yaw: random() * 6.28,
      scale: 0.8 + random() * 0.62,
    });
  }
  for (let i = 0; i < 1120; i++) {
    const side = i % 2 ? 1 : -1,
      x = side * (4.5 + random() ** 0.8 * 30),
      z = -29 + random() * 445;
    if (Math.abs(z - 91) < 6 || (Math.abs(z - 13) < 4 && Math.abs(x) < 7))
      continue;
    flowers.push({
      model: "flower",
      x,
      z,
      yaw: random() * 6.28,
      scale: 0.65 + random() * 0.9,
    });
  }
  for (let i = 0; i < 125; i++) {
    const side = i % 2 ? 1 : -1,
      x = side * (4.8 + random() * 17),
      z = 43 + random() * 335;
    shrubs.push({
      model: "gazebo",
      x,
      z,
      yaw: random() * 6.28,
      scale: 0.11 + random() * 0.12,
    });
  }
  return { urban, woods, flowers, shrubs };
}

async function buildCreek(scene, texture) {
  const points = [],
    n = 184;
  for (let i = 0; i <= n; i++) {
    const z = 37 + (142 * i) / n;
    points.push(
      new T.Vector3(
        20 * Math.sin(z * 0.008 + 1.2),
        heightAt(20 * Math.sin(z * 0.008 + 1.2), z) + 0.035,
        z,
      ),
    );
  }
  const curve = new T.CatmullRomCurve3(points),
    water = new T.Mesh(
      new T.PlaneGeometry(1, 1, 1, 1),
      new T.MeshStandardMaterial({
        color: 0x79c4c0,
        roughness: 0.17,
        metalness: 0.1,
        transparent: true,
        opacity: 0.88,
      }),
    );
  const left = [],
    right = [],
    uv = [],
    ix = [],
    steps = 240;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      p = curve.getPoint(t),
      tan = curve.getTangent(t).normalize(),
      normal = new T.Vector3(tan.z, 0, -tan.x).normalize(),
      w = 1.1 + 0.45 * Math.sin(t * 8);
    for (const s of [-1, 1]) {
      const q = p.clone().addScaledVector(normal, s * w);
      left.push(q.x, q.y, q.z);
    }
    uv.push(0, t * 16, 1, t * 16);
  }
  for (let i = 0; i < steps; i++) {
    const a = 2 * i;
    ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(left, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    color: 0x84c6c0,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.75,
    side: T.DoubleSide,
  });
  water.geometry.dispose();
  water.geometry = g;
  water.material = mat;
  water.position.y = 0;
  water.receiveShadow = true;
  scene.add(water);
  const stones = new T.IcosahedronGeometry(1, 1),
    palette = [0x837e67, 0x98927a, 0xb1a585];
  for (let i = 0; i < 82; i++) {
    const t = random(),
      side = i % 2 ? 1 : -1,
      p = curve.getPoint(t);
    const x = p.x + side * (1.5 + random() * 2.7),
      z = p.z + (random() - 0.5) * 2;
    const rock = new T.Mesh(
      stones,
      new T.MeshStandardMaterial({ color: palette[i % 3], roughness: 0.94 }),
    );
    rock.position.set(x, heightAt(x, z) + 0.12, z);
    rock.rotation.set(random() * 0.4, random() * 6, random() * 0.4);
    rock.scale.set(
      0.2 + random() * 0.65,
      0.18 + random() * 0.5,
      0.2 + random() * 0.7,
    );
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i + 0.4) / 10,
      p = curve.getPoint(a),
      wave = new T.Mesh(
        new T.TorusGeometry(0.24, 0.021, 5, 20),
        new T.MeshBasicMaterial({
          color: 0xe0efda,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        }),
      );
    wave.rotation.x = Math.PI / 2;
    wave.position.copy(p);
    wave.userData.originY = p.y;
    scene.add(wave);
    shoreline.push({ mesh: wave, phase: a * 7 });
  }
  const mist = new T.Group();
  scene.add(mist);
  for (let i = 0; i < 7; i++) {
    const puff = new T.Mesh(
      new T.SphereGeometry(1, 12, 9),
      new T.MeshBasicMaterial({
        color: 0xe5e5ce,
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
      }),
    );
    puff.position.set(points[40 + i * 18].x, 1.1, points[40 + i * 18].z);
    puff.scale.set(3.2, 0.45, 1.6);
    mist.add(puff);
  }
  brook = { curve, mat };
}
export function animateEnvironment(time) {
  if (brook) {
    brook.mat.roughness = 0.16 + 0.07 * Math.sin(time * 0.7);
    for (const x of shoreline) {
      const q = (time * 0.38 + x.phase) % 1.4;
      x.mesh.scale.setScalar(0.65 + q);
      x.mesh.material.opacity = Math.max(0, 0.46 - q * 0.34);
      x.mesh.position.y =
        x.mesh.userData.originY + Math.sin(time * 1.7 + x.phase) * 0.025;
    }
  }
  for (const material of windMaterials)
    if (material.userData.windShader)
      material.userData.windShader.uniforms.uWorldWind.value = time;
}

export async function eastRoad(scene) {
  if (ready) return;
  if (pending) return pending;
  pending = (async () => {
    const [ground, cobble] = await Promise.all([
      texturedGround(terrainTextureSource, 10),
      texturedGround(streetTextureSource, 1),
    ]);
    scene.add(sculptedGround(ground));
    scene.add(packedRoad(cobble));
    const mats = {
      stone: new T.MeshStandardMaterial({ color: 0xe3cda5, roughness: 0.88 }),
      metal: new T.MeshStandardMaterial({
        color: 0x568b82,
        roughness: 0.68,
        metalness: 0.1,
      }),
    };
    addStructuresRoot(scene, mats.metal, mats.stone);
    const map = new Map();
    const list = {
      house: houseModel,
      gazebo: gazeboModel,
      willow: willowModel,
      cherry: cherryModel,
      flower: flowerModel,
    };
    await Promise.all(
      Object.entries(list).map(async ([key, url]) =>
        map.set(key, await gltf(url)),
      ),
    );
    const placement = buildPlacements();
    placeInstanced(scene, map, placement.urban, false);
    placeInstanced(scene, map, placement.woods, true);
    placeInstanced(scene, map, placement.flowers, false);
    const stream = new T.Group();
    scene.add(stream);
    await buildCreek(stream, cobble);
    // Distant low-poly ridges form a hand-painted skyline through the light haze.
    const ridge = new T.Group();
    scene.add(ridge);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2,
        r = 220 + random() * 250,
        x = Math.sin(a) * r,
        z = 235 + Math.cos(a) * r;
      const h = 42 + random() * 110,
        rx = 56 + random() * 44,
        rz = 38 + random() * 56;
      const rock = new T.Mesh(
        new T.IcosahedronGeometry(1, 2),
        new T.MeshStandardMaterial({
          color: [0x849a83, 0x9aaa91, 0x7f988f, 0xb4b39b][i % 4],
          roughness: 1,
        }),
      );
      rock.position.set(x, h * 0.42, z);
      rock.scale.set(rx, h, rz);
      rock.castShadow = true;
      ridge.add(rock);
    }
    ready = true;
  })();
  return pending;
}
