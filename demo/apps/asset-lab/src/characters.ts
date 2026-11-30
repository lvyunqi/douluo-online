import {
  BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, Group, LineBasicMaterial,
  LineSegments, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, SphereGeometry,
  Sprite, SpriteMaterial, SRGBColorSpace, type Texture,
} from "three";
import { Atlas, surface } from "../../web/src/art";
import { flameFrame, flameFrames } from "../../web/src/flame";
import { FlameSprites } from "../../web/src/flame-sprites";
import { figure } from "../../web/src/forest-art";
import { artReady, baseSkin, paintHero } from "../../web/src/hero";
import { HeroFigures } from "../../web/src/hero-model";
import { boneCount, boneSegmentCount, type HeroSocket } from "../../web/src/hero-motion";
import { FOOT_Y, JUMP, RUN, STRIKE, TILE_H, TILE_W, WALK, poseAt } from "../../web/src/hero-rig";
import { HeroSplats } from "../../web/src/hero-splats";
import { jumpLift, jumpMs, type BodyProfile } from "../../web/src/locomotion";
import { mistDeerStrands } from "../../web/src/mist-deer";
import { strandAsset, StrandFigure } from "../../web/src/strand-splats";
import { choice, defaults, range, toggle, type Exhibit, type Sample } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";
import { HeroPreview, heroActions as actions, type HeroAction } from "./hero-preview";

export const prepareCharacters = () => Promise.all([artReady, baseSkin(true).decode()]);
const sockets = { none: "隐藏", rightHand: "右手", leftHand: "左手", head: "头顶", back: "背部", leftFoot: "左脚", rightFoot: "右脚" };

export function hero(profile: BodyProfile, name: string, rig = false): Exhibit<DouluoShared> {
  const controls = [
    choice("action", "动作", rig ? "walk" : "idle", actions),
    range("heading", "朝向", rig ? 38 : 24, -180, 180, 1),
    choice("surface", "角色表面", rig ? "hidden" : "hybrid", {
      hybrid: "网格与高斯柔化", mesh: "蒙皮网格", splats: "全高斯表面", hidden: "隐藏表面",
    }),
    toggle("bones", "显示骨骼", rig),
    choice("socket", "挂点标记", rig ? "rightHand" : "none", sockets),
  ];
  return {
    id: rig ? "hero-rig" : `hero-${profile}`, name, category: "角色",
    description: rig
      ? "查看运行时关节层级，切换动作并检查左右手、背部、头部和双脚挂点。"
      : "使用游戏内像素皮肤。步幅由位移驱动，膝盖通过两段 IK 解算，发尾与衣摆以阻尼弹簧跟随。",
    tags: ["GPU 蒙皮", "骨骼", "IK", "次级运动", "高斯泼溅", "像素皮肤", "挂点"],
    height: 25, width: 17, controls, liveControls: true,
    mount({ scene, scope, shared }, x, z) {
      const skin = baseSkin(profile === "male");
      const group = new Group();
      group.position.set(x, 0, z);
      scene.add(group);
      const body = shared.figures.create();
      scope.own(body.material);
      const splats = scope.own(new HeroSplats());
      const positions = new Float32Array(boneSegmentCount * 6);
      const attribute = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
      const bones = new LineSegments(
        scope.own(new BufferGeometry()).setAttribute("position", attribute),
        scope.own(new LineBasicMaterial({ color: "#ffe1a0", depthTest: false, depthWrite: false })),
      );
      bones.frustumCulled = false;
      bones.renderOrder = 5;
      const marker = new Mesh(
        scope.own(new SphereGeometry(0.55, 10, 6)),
        scope.own(new MeshBasicMaterial({ color: "#81ffde", depthTest: false, depthWrite: false })),
      );
      marker.renderOrder = 6;
      group.add(body, splats.mesh, bones, marker);
      const socketMatrix = new Matrix4();
      const preview = new HeroPreview(body.motion);
      let values = defaults(controls);
      return {
        apply(settings) { values = settings; },
        sample(sample) {
          const action = values.action as HeroAction;
          preview.sample(sample, profile, action, Number(values.heading) * Math.PI / 180);
          const t = preview.elapsed;
          body.position.y = preview.lift;
          body.rotation.y = body.motion.yaw;
          const expression = action === "strike" && t < 0.25 ? 3 : action === "idle" && poseAt(t * 1000, 0, false, -Infinity) === 2 ? 1 : 0;
          shared.figures.apply(body, false, expression, 0);
          body.visible = values.surface === "mesh" || values.surface === "hybrid";
          const showSplats = values.surface === "hybrid" || values.surface === "splats";
          if (showSplats) splats.update(body, values.surface === "splats", skin);
          splats.mesh.visible = showSplats;
          bones.visible = values.bones === true;
          marker.visible = values.socket !== "none";
          if (bones.visible) {
            body.motion.writeBoneSegments(positions);
            attribute.needsUpdate = true;
            bones.position.copy(body.position);
            bones.quaternion.copy(body.quaternion);
          }
          if (marker.visible) {
            body.updateMatrix();
            body.motion.socketMatrix(values.socket as HeroSocket, socketMatrix).premultiply(body.matrix);
            marker.position.setFromMatrixPosition(socketMatrix);
          }
        },
        inspect: () => ({
          bones: boneCount, segments: boneSegmentCount, action: body.motion.action,
          phase: body.motion.phase, contacts: body.motion.contacts, height: body.position.y,
          triangles: body.visible ? (body.geometry.index?.count ?? body.geometry.attributes.position?.count ?? 0) / 3 : 0,
          splats: splats.mesh.visible ? splats.mesh.geometry.instanceCount : 0,
          splatBytes: splats.mesh.visible ? (splats.mesh.geometry.userData.pointBytes ?? 0) : 0,
        }),
      };
    },
  };
}

export const mistDeer: Exhibit<DouluoShared> = {
  id: "beast-mist-deer", name: "雾鹿", category: "角色",
  description: "雾鹿原型网格与柔性枝角、尾巴。运动链沿游戏锚点生成，各链共用高斯片元着色器。",
  tags: ["魂兽", "柔性链", "枝角", "次级运动", "高斯泼溅"], height: 22, width: 23,
  controls: [range("motion", "扰动", 0.8, 0, 2, 0.05), toggle("strands", "显示柔性链", true)],
  mount({ scene, scope, shared }, x, z) {
    const mesh = figure("beast").mesh(shared.brush);
    scope.own(mesh.geometry);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = 0.48;
    const asset = strandAsset(mistDeerStrands);
    scope.own(asset.geometry);
    const strands = new StrandFigure(asset, shared.environment.uniforms);
    scope.own(strands.mesh.material);
    mesh.add(strands.mesh);
    scene.add(mesh);
    let amount = 0.8, visible = true;
    function tick(seconds: number, dt: number, reset: boolean) {
      strands.update(dt, Math.sin(seconds * 3.2) * 20 * amount, Math.cos(seconds * 4.3) * 13 * amount, 0, reset);
    }
    return {
      apply(values) { amount = Number(values.motion); visible = values.strands === true; },
      sample({ seconds, dt, reset }) {
        if (reset) {
          const steps = 120, step = 1 / 60;
          const start = Math.max(seconds - steps * step, 0);
          let previous = start;
          tick(start, 0, true);
          for (let frame = 1; start + frame * step < seconds; frame++) {
            previous = start + frame * step;
            tick(previous, step, false);
          }
          if (seconds > start) tick(seconds, seconds - previous, false);
        } else tick(seconds, dt, false);
        strands.mesh.visible = visible;
      },
      inspect: () => ({ chains: mistDeerStrands.length, nodes: asset.nodeCount, splats: visible ? asset.geometry.instanceCount : 0 }),
    };
  },
};

function spriteTexture(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

function billboard(texture: Texture) {
  return new Sprite(new SpriteMaterial({ map: texture, alphaTest: 0.45 }));
}

export const heroSprite: Exhibit<DouluoShared> = {
  id: "sprite-hero", name: "像素主角", category: "精灵",
  description: "Canvas 回退的分片关节动画。以原像素分辨率绘制，支持五面视图和男女动作。",
  tags: ["Canvas 2D", "精灵", "角色", "像素图集", "序列帧"], height: 23, width: 20,
  controls: [
    choice("profile", "角色", "female", { female: "潮蓝 · 女", male: "松岚 · 男" }),
    choice("direction", "方向", "0", { "0": "正面", "1": "前侧", "2": "侧面", "3": "后侧", "4": "背面" }),
    choice("action", "动作", "run", actions), toggle("flip", "水平镜像", false),
  ],
  mount({ scope, scene }, x, z) {
    const canvas = surface(TILE_W, TILE_H);
    const g = canvas.getContext("2d")!;
    const texture = scope.own(spriteTexture(canvas));
    const sprite = billboard(texture);
    scope.own(sprite.material);
    sprite.scale.set(23 * TILE_W / TILE_H, 23, 1);
    sprite.center.y = 1 - FOOT_Y / TILE_H;
    sprite.position.set(x, 0, z);
    scene.add(sprite);
    let values = defaults(heroSprite.controls), frame = -1;
    return {
      apply(settings) { values = settings; frame = -1; },
      sample({ seconds }: Sample) {
        const phase = Math.floor(seconds * 13) % 16;
        const t = seconds % 1.55;
        const action = values.action;
        const next =
          action === "run" ? RUN + phase : action === "walk" ? WALK + phase :
          action === "jump" && t < jumpMs / 1000 ? JUMP + Math.min(11, Math.floor(t * 1000 / jumpMs * 12)) :
          action === "strike" && t < 0.25 ? STRIKE + Math.floor(t / 0.025) :
          poseAt(seconds * 1000, 0, false, -Infinity);
        sprite.position.y = action === "jump" ? jumpLift(Math.min(1, t * 1000 / jumpMs)) : 0;
        if (frame === next) return;
        frame = next;
        g.clearRect(0, 0, TILE_W, TILE_H);
        const profile = values.profile as BodyProfile;
        paintHero(g, TILE_W / 2, FOOT_Y, TILE_H, Number(values.direction), frame, values.flip === true, baseSkin(profile === "male"), profile);
        texture.needsUpdate = true;
      },
      inspect: () => ({ frame, width: TILE_W, height: TILE_H }),
    };
  },
};

const sprites = {
  guide: "守林人", beast: "雾鹿", stone: "石头", lamp: "灯笼", fire: "篝火", lodge: "林驿", ruin: "遗迹",
  gate: "木门", oak: "山栎", blossom: "绯樱", camphor: "青樟", maple: "枫香", birch: "白桦",
  fir: "冷杉", cedar: "苍松", sedge: "细叶野草", fern: "羽叶蕨", daisy: "白瓣野菊", bells: "紫穗花", reed: "水岸香蒲",
};

export const atlasSprite: Exhibit<DouluoShared> = {
  id: "sprite-atlas", name: "道具精灵库", category: "精灵",
  description: "浏览游戏 Canvas 回退使用的 20 种像素素材，包括 NPC、魂兽、建筑、道具和植被。",
  tags: ["Canvas 2D", "像素图集", "精灵", "NPC", "魂兽"], height: 23, width: 22,
  controls: [choice("sprite", "图集素材", "lodge", sprites)],
  mount({ scope, scene }, x, z) {
    const atlas = new Atlas();
    const canvas = surface(128, 108);
    const g = canvas.getContext("2d")!;
    const texture = scope.own(spriteTexture(canvas));
    const sprite = billboard(texture);
    scope.own(sprite.material);
    sprite.scale.set(23 * 128 / 108, 23, 1);
    sprite.center.y = 0;
    sprite.position.set(x, 0, z);
    scene.add(sprite);
    return {
      apply(values) {
        g.clearRect(0, 0, 128, 108);
        const item = atlas.sprites.get(String(values.sprite))!;
        g.drawImage(item.img, Math.round((128 - item.img.width) / 2), 108 - item.img.height);
        texture.needsUpdate = true;
      },
      inspect: () => ({ sprites: atlas.sprites.size }),
    };
  },
};

export const fireSprite: Exhibit<DouluoShared> = {
  id: "sprite-flame", name: "像素火焰", category: "精灵",
  description: "共用火焰图集与采样函数。只在帧号改变时移动 UV，可用于篝火或魂技。",
  tags: ["火焰", "粒子", "动画图集", "精灵"], height: 17, width: 14,
  controls: [range("height", "火焰高度", 14, 2, 18, 0.5), range("speed", "速度", 1, 0, 2, 0.1)],
  mount({ scope, scene }, x, z) {
    const fire = scope.own(new FlameSprites());
    const sprite = fire.create();
    sprite.position.set(x, 0, z);
    scene.add(sprite);
    let speed = 1, frame = 0;
    return {
      apply(values) { fire.size(sprite, Number(values.height)); speed = Number(values.speed); },
      sample({ seconds }) {
        const t = seconds * speed;
        fire.sample(t);
        frame = flameFrame(t);
      },
      inspect: () => ({ frame, frames: flameFrames.columns * flameFrames.rows }),
    };
  },
};
