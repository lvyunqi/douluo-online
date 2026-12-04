import { mblabTravelerExhibit } from "./mblab-traveler-exhibit";
import { shrekArchitectureExhibit } from "./shrek-architecture-exhibit";
import { shrekDecorationExhibit } from "./shrek-decoration-exhibit";
import { roadsideLandmarkExhibit } from "./roadside-landmark-exhibit";
import { districtSquareExhibit } from "./district-square-exhibit";
import { starDouRainforestExhibit } from "./star-dou-rainforest-exhibit";
import { starDouWaterExhibit } from "./star-dou-water-exhibit";
import { weatherPrecipitationExhibit } from "./weather-precipitation-exhibit";
import { explorationExhibit } from "./exploration-exhibit";
import { desertSceneryExhibit } from "./desert-scenery-exhibit";
import { shrekLifeTreeExhibit } from "./shrek-life-tree-exhibit";
import { shrekPavilionExhibit } from "./shrek-pavilion-exhibit";
import { shrekStatuesExhibit } from "./shrek-statues-exhibit";
import { shrekTrainingGroundExhibit } from "./shrek-training-ground-exhibit";
import {
  CircleGeometry, DepthTexture, DoubleSide, Frustum, GreaterCompare, Group, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, SphereGeometry, UnsignedIntType,
} from "three";
import { GaussianBatch, type GaussianSplat } from "@worldforge/render-gaussian";
import type { ResourceScope } from "@worldforge/web";
import { herbs, treeSpecies, type HerbId, type TreeId } from "../../web/src/botany";
import { Effects } from "../../web/src/demo-controls";
import { WorldEnvironment } from "../../web/src/environment";
import { brushMaterial, figure, house, torii } from "../../web/src/forest-art";
import { HeroFigures } from "../../web/src/hero-model";
import { CrownLibrary } from "../../web/src/leaf-brushes";
import { jumpLift, jumpMs } from "../../web/src/locomotion";
import { mountainMesh } from "../../web/src/mountains";
import { PaintMesh, random } from "../../web/src/painted-mesh";
import { PlantWind } from "../../web/src/plant-wind";
import { rockEscarpment } from "../../web/src/rock-cliff";
import { field } from "../../web/src/state";
import { springSite } from "../../web/src/stream";
import { groveArt, plantPatch } from "../../web/src/vegetation";
import { waterDropMesh } from "../../web/src/waterfall";
import { WorldClock } from "../../web/src/world-clock";
import { atlasSprite, fireSprite, hero, heroSprite, mistDeer, prepareCharacters } from "./characters";
import { modularAvatar, prepareAvatar, valleyAvatar, valleyGait } from "./avatar";
import { turnaroundAvatar } from "./turnaround-avatar";
import { eastGateAmbient } from "./east-gate-ambient";
import { fantasyCreatureExhibits, soulBeastExhibits } from "./fantasy-creatures";
import { wildlifeExhibits } from "./wildlife";
import { elainaReference, paintedValleyRig, raeaRobotRig } from "./reference-motion";
import { soulRingExhibit } from "./soul-ring-exhibit";
import { soulSkillExhibit } from "./soul-skills";
import { wolfTrainingExhibit } from "./wolf-training-exhibit";
import { choice, range, type Exhibit } from "./contracts";

export interface DouluoShared {
  environment: WorldEnvironment;
  wind: PlantWind;
  brush: ReturnType<typeof brushMaterial>;
  grass: ReturnType<typeof brushMaterial>;
  figures: HeroFigures;
  ball: SphereGeometry;
  treeSites: NonNullable<Parameters<typeof groveArt>[1]>;
}

export const prepareCatalog = () => Promise.all([prepareCharacters(), prepareAvatar()]);


export function douluoShared(scope: ResourceScope): DouluoShared {
  const environment = scope.own(new WorldEnvironment());
  const clock = new WorldClock();
  clock.setHour(10.5);
  const effects = new Effects();
  effects.set("treeShadows", 0);
  environment.setMap(0, [], []);
  environment.update(clock, effects.values);
  // The game shaders still bind their comparison samplers when shadow gain is zero.
  const depth = scope.own(new DepthTexture(1, 1, UnsignedIntType));
  depth.compareFunction = GreaterCompare;
  depth.needsUpdate = true;
  const u = environment.uniforms;
  u.uForestDepth.value = u.uNearForestDepth.value = u.uOutgoingForestDepth.value = depth;
  const wind = new PlantWind();
  return {
    environment, wind, brush: scope.own(brushMaterial(undefined, environment.uniforms)),
    grass: scope.own(brushMaterial(wind, environment.uniforms)),
    figures: scope.own(new HeroFigures(environment.uniforms)),
    ball: scope.own(new SphereGeometry(8.4, 40, 24)),
    treeSites: [],
  };
}

export function finishCatalog({ shared, scope, scene, beforeDraw }: Parameters<Exhibit<DouluoShared>["mount"]>[0]) {
  const grove = groveArt(0, shared.treeSites);
  const uniforms = shared.environment.uniforms;
  const bark = scope.own(brushMaterial(undefined, uniforms, true));
  for (const tree of grove.trees) {
    const mesh = tree.mesh(bark);
    scope.own(mesh.geometry);
    scene.add(mesh);
  }
  const crowns = scope.own(new CrownLibrary());
  scene.add(...crowns.build(grove.crowns, grove.cameraTrees, shared.wind, uniforms));
  const frustum = new Frustum(), projection = new Matrix4();
  beforeDraw((camera) => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    crowns.cull(frustum.setFromProjectionMatrix(projection), camera.position);
  });
  return (seconds: number) => {
    shared.wind.uniform.value.set(seconds * 1.65 % (Math.PI * 2), 0.95);
    uniforms.uTime.value = seconds;
  };
}

const presets = {
  glaze: { label: "青瓷釉", color: "#84c0a5", roughness: 0.24, metalness: 0.08, coat: 0.78 },
  stone: { label: "雾灰石", color: "#8d9c95", roughness: 0.88, metalness: 0, coat: 0 },
  copper: { label: "赤铜", color: "#c17f52", roughness: 0.34, metalness: 0.91, coat: 0.18 },
  amber: { label: "蜜蜡", color: "#e9a347", roughness: 0.4, metalness: 0, coat: 0.44 },
};
type Preset = keyof typeof presets;

function materialBall(id: string, name: string, preset: Preset): Exhibit<DouluoShared> {
  const base = presets[preset];
  return {
    id, name, category: "材质", description: "点触球体轮换预设。在同一光照下调整颜色、粗糙度、金属度和清漆，实时比较反射。",
    tags: ["材质球", "PBR", "预设", "清漆", "反射"], height: 18, width: 18, material: true,
    controls: [
      choice("preset", "材质预设", preset, Object.fromEntries(Object.entries(presets).map(([key, value]) => [key, value.label]))),
      { key: "color", label: "表面颜色", type: "color", value: base.color },
      range("roughness", "粗糙度", base.roughness, 0, 1, 0.01),
      range("metalness", "金属度", base.metalness, 0, 1, 0.01),
      range("coat", "清漆", base.coat, 0, 1, 0.01),
    ],
    mount({ scope, scene, shared }, x, z) {
      const material = scope.own(new MeshPhysicalMaterial({ clearcoatRoughness: 0.23, envMapIntensity: 0.82 }));
      const mesh = new Mesh(shared.ball, material);
      mesh.position.set(x, 8.55, z);
      scene.add(mesh);
      return {
        apply(values, patch) {
          if (typeof patch.preset === "string") {
            const { color, roughness, metalness, coat } = presets[patch.preset as Preset];
            Object.assign(values, { color, roughness, metalness, coat }, patch);
          }
          material.color.set(String(values.color));
          material.roughness = Number(values.roughness);
          material.metalness = Number(values.metalness);
          material.clearcoat = Number(values.coat);
        },
      };
    },
  };
}

function brushModel(
  id: string, name: string, description: string, height: number, width: number,
  build: (g: PaintMesh, r: ReturnType<typeof random>, splats: GaussianSplat[]) => void,
): Exhibit<DouluoShared> {
  return {
    id, name, category: "模型", description, height, width, tags: ["程序化网格", "顶点色", "笔触", "模型"],
    mount({ scope, scene, shared, beforeDraw }, x, z) {
      const geometry = new PaintMesh(), lights: GaussianSplat[] = [];
      build(geometry, random(731), lights);
      const mesh = geometry.mesh(shared.brush);
      scope.own(mesh.geometry);
      mesh.position.set(x, 0, z);
      scene.add(mesh);
      if (lights.length) {
        const glow = scope.own(new GaussianBatch(lights, { blend: "add", animated: true }));
        glow.mesh.position.set(x, 0, z);
        scene.add(glow.mesh);
        beforeDraw((camera) => glow.update(camera, 85, shared.environment.uniforms.uTime.value, 0.58));
      }
      return { inspect: () => ({ triangles: mesh.geometry.attributes.position.count / 3, lights: lights.length }) };
    },
  };
}

const guide: Exhibit<DouluoShared> = {
  id: "npc-guide", name: "守林人", category: "角色",
  description: "星斗林驿固定 NPC 的程序化网格，分面色与世界笔触着色复用场景材质。",
  tags: ["NPC", "顶点色", "笔触着色", "模型"], height: 19, width: 17,
  mount({ scope, scene, shared }, x, z) {
    const mesh = figure("guide").mesh(shared.brush);
    scope.own(mesh.geometry);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = 0.36;
    scene.add(mesh);
    return { inspect: () => ({ triangles: mesh.geometry.attributes.position.count / 3 }) };
  },
};

function tree(id: TreeId, growth: number): Exhibit<DouluoShared> {
  return {
    id: `tree-${id}`, name: treeSpecies[id].name, category: "植被", height: 33, width: 33,
    tags: ["树冠实例", "树根", "风场", "LOD", "笔触"],
    description: "游戏树种、程序化树根与实例化树冠。枝叶顶点按世界风场变形，远近切换共用树形模板。",
    mount({ shared }, x, z) { shared.treeSites.push([x, z, 27, id, growth]); },
  };
}

function herb(id: HerbId): Exhibit<DouluoShared> {
  return {
    id: `plant-${id}`, name: herbs[id].name, category: "植被", height: 9, width: 23,
    tags: ["程序化植被", "草", "花", "风场"],
    description: "与游戏共用 plantPatch 配方。固定随机种子生成株形，根部固定，叶茎随风场弯曲。",
    mount({ shared, scope, scene }, x, z) {
      const g = new PaintMesh();
      const rng = random(381);
      for (let i = 0; i < 8; i++) plantPatch(g, id, (i % 4 - 1.5) * 4.5, Math.floor(i / 4) * 5 - 2.5, rng, 5);
      const mesh = g.mesh(shared.grass);
      scope.own(mesh.geometry);
      mesh.position.set(x, 0, z);
      scene.add(mesh);
    },
  };
}

const mountains: Exhibit<DouluoShared> = {
  id: "terrain-mountains", name: "环谷远山", category: "地形",
  description: "缩尺展示完整游戏山脊环。经度为周期坐标，地形连续闭合，由多尺度噪声和脊线函数塑形。",
  tags: ["山体", "程序化地形", "周期噪声", "坡度着色"], height: 13, width: 40,
  mount({ shared, scope, scene }, x, z) {
    const mesh = mountainMesh(field.width, field.height, field.maps[1].mountains!, shared.environment.uniforms);
    scope.own(mesh.geometry);
    scope.own(mesh.material);
    mesh.scale.set(0.038, 0.067, 0.038);
    mesh.position.set(x - field.width * 0.019, 1.5, z - field.height * 0.019);
    scene.add(mesh);
    return { inspect: () => ({ triangles: mesh.geometry.index!.count / 3 }) };
  },
};

const falls: Exhibit<DouluoShared> = {
  id: "terrain-waterfall", name: "断崖与瀑布", category: "地形",
  description: "同一断崖生成器和游戏瀑布模型。抛物线定义主体下落，加上像素水线和粒子飞沫。",
  tags: ["断崖", "瀑布", "地形", "抛物线", "粒子"], height: 27, width: 39,
  controls: [range("inflow", "流量", 1, 0, 1.6, 0.05)],
  mount({ scene, scope, shared }, x, z) {
    const group = new Group(), rock = new PaintMesh();
    const { height, width, feed, side, spray } = springSite(1);
    const inflow = { value: 1 };
    rockEscarpment(rock, [[-11, feed[1] + 2, 20], [-11, -29, 23], [-8, -48, 22]], height, feed[1] - 0.7, random(919));
    const ledge = rock.mesh(shared.brush);
    scope.own(ledge.geometry);
    const u = shared.environment.uniforms;
    const water = waterDropMesh({ x: 0, z: 0, height, width, feed, side, spray }, u.uTime, u.uDaylight, inflow);
    scope.own(water.geometry);
    scope.own(water.material);
    group.add(ledge, water);
    group.scale.setScalar(0.64);
    group.position.set(x + 2, 0, z + 10);
    scene.add(group);
    return { apply(values) { inflow.value = Number(values.inflow); water.visible = inflow.value > 0; } };
  },
};

const gaussian: Exhibit<DouluoShared> = {
  id: "fx-gaussian", name: "各向异性高斯", category: "特效",
  description: "同时观察透明雾团与发光粒子。两组批次共享投影算法，使用不同的混合和实例排序策略。",
  tags: ["高斯泼溅", "协方差投影", "透明排序", "实例化", "低精度属性"], height: 19, width: 29,
  controls: [range("mist", "雾浓度", 0.82, 0, 2, 0.05), range("light", "光点强度", 1.12, 0, 2, 0.05)],
  mount({ scene, scope, beforeDraw, shared }, x, z) {
    const rng = random(433);
    const points = Array.from({ length: 44 }, (_, i): GaussianSplat => {
      const a = i * 2.39996323, radius = 1.5 + Math.sqrt(i) * 1.55;
      return {
        p: [x + Math.cos(a) * radius, 5 + rng() * 9, z + Math.sin(a) * radius],
        s: [1 + rng() * 2.6, 0.55 + rng() * 1.2, 1.1 + rng() * 2],
        c: i % 3 ? "#87b8a0" : "#e3d995", a: 0.49,
      };
    });
    const motes = points.map((p): GaussianSplat => ({ ...p, s: [0.53, 0.42, 0.49], c: "#ffd58d", a: 0.92 }));
    const cloud = scope.own(new GaussianBatch(points, { blend: "alpha", animated: true }));
    const glow = scope.own(new GaussianBatch(motes, { blend: "add", animated: true }));
    scene.add(cloud.mesh, glow.mesh);
    let mist = 0.82, light = 1.12;
    beforeDraw((camera) => {
      const t = shared.environment.uniforms.uTime.value;
      cloud.update(camera, 45, t, mist);
      glow.update(camera, 45, t, light);
    });
    return {
      apply(values) { mist = Number(values.mist); light = Number(values.light); },
      inspect: () => ({ instances: cloud.count + glow.count, instanceBytes: cloud.instanceBytes + glow.instanceBytes }),
    };
  },
};

const physics: Exhibit<DouluoShared> = {
  id: "physics-jump", name: "弹道与跳跃", category: "物理",
  description: "同一角色跳跃函数驱动球体。影子留在地面，显示实际高度与 30 Hz 模拟进度。",
  tags: ["跳跃", "物理", "定步模拟", "弹道", "接触"], height: 12, width: 20,
  controls: [range("speed", "回放倍率", 0.5, 0, 2, 0.05), choice("sampling", "采样方式", "smooth", { smooth: "连续插值", tick: "30 Hz 量化" })],
  mount({ scene, scope, shared }, x, z) {
    const ball = new Mesh(shared.ball, scope.own(new MeshPhysicalMaterial({ color: "#ffd6a0", roughness: 0.44 })));
    ball.scale.setScalar(0.17);
    const marker = new Mesh(
      scope.own(new CircleGeometry(1.45, 16)),
      scope.own(new MeshBasicMaterial({ color: "#4b5a48", side: DoubleSide, transparent: true, opacity: 0.68, depthWrite: false })),
    );
    marker.position.set(x, 0.08, z);
    marker.rotation.x = -Math.PI / 2;
    scene.add(marker, ball);
    let speed = 0.5, discrete = false, progress = 0;
    return {
      apply(values) { speed = Number(values.speed); discrete = values.sampling === "tick"; },
      sample({ seconds }) {
        const time = (seconds * speed) % 1.2;
        progress = Math.min(1, (discrete ? Math.floor(time * 30) / 30 : time) * 1000 / jumpMs);
        ball.position.set(x, 1.5 + jumpLift(progress), z);
      },
      inspect: () => ({ progress, y: ball.position.y - 1.5, grounded: progress === 0 || progress === 1 }),
    };
  },
};

export const catalog: readonly Exhibit<DouluoShared>[] = [
  materialBall("material-celadon", "青瓷釉材质球", "glaze"),
  mblabTravelerExhibit,
  modularAvatar,
  turnaroundAvatar,
  hero("female", "潮蓝 · 女角色"),
  hero("male", "松岚 · 男角色"),
  hero("female", "主角骨骼", true),
  materialBall("material-metal", "铜金属材质球", "copper"),
  heroSprite, mistDeer, guide, atlasSprite, fireSprite,
  brushModel("model-lodge", "星斗林驿", "游戏林驿模型。曲面屋瓦、木构、窗棂和灯笼合批，灯芯使用高斯点光晕。", 39, 41, (g, r, s) => house(g, 0, 0, r, s)),
  tree("oak", 112), tree("blossom", 110), tree("fir", 110),
  brushModel("model-gate", "木门与灯笼", "游戏的区域入口模型，包含程序化梁柱、瓦面和灯笼光晕。", 30, 37, (g, r, s) => torii(g, 0, 0, r, s)),
  mountains, falls, gaussian, physics, tree("cedar", 115),
  tree("birch", 115), tree("maple", 115), tree("camphor", 115),
  ...(Object.keys(herbs) as HerbId[]).map(herb),
  paintedValleyRig, raeaRobotRig, valleyAvatar, valleyGait, eastGateAmbient, elainaReference, soulRingExhibit, soulSkillExhibit,
  ...wildlifeExhibits, ...fantasyCreatureExhibits, ...soulBeastExhibits, wolfTrainingExhibit,
  shrekLifeTreeExhibit,
  shrekPavilionExhibit,
  shrekStatuesExhibit,
  shrekTrainingGroundExhibit,
  shrekArchitectureExhibit,
  shrekDecorationExhibit,
  roadsideLandmarkExhibit,
  districtSquareExhibit,
  starDouRainforestExhibit,
  starDouWaterExhibit,
  weatherPrecipitationExhibit,
  explorationExhibit,
  desertSceneryExhibit,
];
