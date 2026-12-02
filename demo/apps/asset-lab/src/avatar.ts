import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineBasicMaterial, LineSegments, SRGBColorSpace, Texture, type AnimationClip } from "three";
import type { ResourceScope } from "@worldforge/web";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import eyeArt from "../../web/src/assets/avatar-eyes.png";
import { smooth } from "../../web/src/locomotion";
import { HeroMotion, unit } from "../../web/src/hero-motion";
import { AvatarCloth } from "../../web/src/avatar/cloth";
import { buildFace, type FaceStyle } from "../../web/src/avatar/face";
import { femaleAvatarBindPoint, femaleHeadOffsetY, fitFemaleAvatar } from "../../web/src/avatar/female-profile";
import { buildBody, buildHair, buildOutfit, hairAtlas, hairLabels, outfitAtlas, outfitLabels, type HairId, type OutfitId } from "../../web/src/avatar/hero-parts";
import { AvatarMotion, avatarBoneCount, avatarBoneSegmentCount, avatarJoints } from "../../web/src/avatar/motion";
import { AvatarSurface, AvatarWardrobe, type AvatarPart } from "../../web/src/avatar/render";
import { avatarAtlasIds, type AvatarAtlasId } from "../../web/src/avatar/wardrobe-atlas";
import { elainaGait } from "../../web/src/avatar/elaina-gait";
import type { ValleyAvatarRig } from "../../web/src/avatar/valley-rig";
import { choice, defaults, range, toggle, type Exhibit, type Sample } from "./contracts";
import { type DouluoShared } from "./douluo-catalog";
import { HeroPreview, heroActions, type HeroAction } from "./hero-preview";
import { loadValleyClips, valleyBoneCount, valleyClipLabels } from "./valley-assets";
import { AvatarAtlases } from "./avatar-atlas";
import { AvatarGaitPreview, gaitControls } from "./avatar-gait";
import { elainaMotion } from "./elaina-assets";
import { elainaWalkMotion } from "./elaina-walk-assets";

export const elainaWalkSet = "elaina-walk";
const motionLibraries = { elaina: elainaMotion, [elainaWalkSet]: elainaWalkMotion };
type MotionLibrary = keyof typeof motionLibraries;

const eyes = new Image();
eyes.src = eyeArt;
export const prepareAvatar = () => eyes.decode();

function createAvatarAssets(scope: ResourceScope) {
  const ink = scope.own(new Texture(eyes));
  ink.colorSpace = SRGBColorSpace;
  ink.needsUpdate = true;
  const faces = { classic: scope.own(buildFace()), cel: scope.own(buildFace("cel")) };
  const femaleFaces = {
    classic: scope.own(faces.classic.clone().translate(0, femaleHeadOffsetY * unit, 0)),
    cel: scope.own(faces.cel.clone().translate(0, femaleHeadOffsetY * unit, 0)),
  };
  return {
    kits: new Map<boolean, { wardrobe: AvatarWardrobe; outfitParts: Map<OutfitId, AvatarPart> }>(),
    faces, femaleFaces, ink, atlases: new AvatarAtlases(scope),
    hairstyles: { modular: new Map<HairId, AvatarPart>(), female: new Map<HairId, AvatarPart>() },
  };
}

const avatarAssets = new WeakMap<ResourceScope, ReturnType<typeof createAvatarAssets>>();

function getAvatarAssets(scope: ResourceScope) {
  let assets = avatarAssets.get(scope);
  if (!assets) avatarAssets.set(scope, assets = createAvatarAssets(scope));
  return assets;
}

export function prepareAvatarPaint(scope: ResourceScope) {
  const { atlases } = getAvatarAssets(scope);
  return Promise.all(avatarAtlasIds.map((id) => atlases.load(id)));
}
const bindHipWidth = femaleAvatarBindPoint(avatarJoints.legs[1][0])[0] - femaleAvatarBindPoint(avatarJoints.legs[0][0])[0];
const bindShoulderWidth = femaleAvatarBindPoint(avatarJoints.arms[1][0])[0] - femaleAvatarBindPoint(avatarJoints.arms[0][0])[0];
function bindLength(a: number, b: number) {
  const p = femaleAvatarBindPoint(a), q = femaleAvatarBindPoint(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const [thigh, knee, ankle] = avatarJoints.legs[0];
const bindThighLength = bindLength(thigh, knee);
const bindShinLength = bindLength(knee, ankle);
const bindNeckLength = bindLength(avatarJoints.neck, avatarJoints.head);

export const avatarSkinTones = {
  natural: "#fbd4b5", fair: "#f9ded1", warm: "#e9b68e", tan: "#b87958", deep: "#88543e",
};
const skinLabels = { natural: "原色", fair: "瓷白", warm: "暖杏", tan: "浅棕", deep: "深棕" };
const naturalSkin = new Color(avatarSkinTones.natural);
const skinTint = Object.fromEntries(Object.entries(avatarSkinTones).map(([id, color]) => {
  const tone = new Color(color);
  return [id, new Color(tone.r / naturalSkin.r, tone.g / naturalSkin.g, tone.b / naturalSkin.b)];
}));
const faceControls = [
  choice("skin", "肤色", "natural", skinLabels),
  choice("expression", "表情", "auto", { auto: "自然眨眼", neutral: "自然", smile: "微笑", blink: "闭眼", joy: "笑眼" }),
  range("jaw", "下颌宽度", 0, -1, 1, 0.05),
  range("eyes", "眼距", 0, -1, 1, 0.05),
  range("cheeks", "脸颊宽度", 0, -1, 1, 0.05),
  range("chin", "下巴高度", 0, -1, 1, 0.05),
  range("nose", "鼻梁高度", 0, -1, 1, 0.05),
];
const viewControls = [
  range("heading", "朝向", 12, -180, 180, 1),
  range("wind", "风力", 0.65, 0, 2, 0.05),
  toggle("bones", "显示关节", false),
];

function avatarExhibit(valley: boolean, gait = false): Exhibit<DouluoShared> {
  const motionSource = valley ? [choice("motionSet", "动作来源", "valley", {
    valley: "Painted Valley 原版", elaina: "伊蕾娜原版", [elainaWalkSet]: "伊蕾娜 · Motion Room 步行组合",
  })] : [];
  const motionControls = gait ? gaitControls : valley ? [
    choice("clip", "原版动作", "Idle", valleyClipLabels),
    choice("elainaClip", "伊蕾娜动作", elainaMotion.defaultClip, elainaMotion.labels),
    choice("walkClip", "步行组合动作", "Female_Walk", elainaWalkMotion.labels),
    range("speed", "播放倍率", 1, 0.25, 2, 0.05),
    toggle("loop", "循环播放", true),
  ] : [choice("action", "动作", "idle", heroActions)];
  const controls = [
    choice("outfit", "服装", valley ? "hanfu" : "river", outfitLabels),
    choice("hair", "发型", valley ? "apricot" : "pony", hairLabels),
    choice("face", "脸型", valley ? "cel" : "classic", { cel: "软圆杏眼", classic: "旅者原貌" }),
    ...motionSource, ...motionControls, ...faceControls, ...viewControls, toggle("gaussian", "局部高斯补笔", valley),
  ];
  const bones = valley ? valleyBoneCount : avatarBoneCount;
  const segments = valley ? valleyBoneCount - 1 : avatarBoneSegmentCount;
  return {
  id: gait ? "avatar-valley-gait" : valley ? "avatar-valley" : "avatar-modular",
  name: gait ? "女角色 · 走跑与落脚" : valley ? "斗罗素体 · Painted Valley 骨架" : "手绘卡通 · 模块化角色", category: "角色",
  description: gait ? "从慢走平滑过渡到跑步，也可单独检查跳跃和落脚。用平地或台阶检查步态，开启关节显示查看肩肘与髋膝。" : valley
    ? "可在斗罗女性素体上预览 Motion Room 步行组合、伊蕾娜原版和 Painted Valley 动作，暂停检查关节。"
    : "可旋转的 3D 素体。换衣、换发型，调整下颌和眼距。播放走跑跳，开启高斯补笔对比发梢和衣摆。",
  tags: ["3D", "换装", "捏脸", "表情", "GPU 蒙皮", "高斯泼溅"],
  height: 20.4, width: gait ? 20 : 14.5, viewElevation: valley ? 8 : 19, controls, liveControls: true,
  mount(context, x, z) {
    const { scene, scope, assetScope = scope, redraw } = context;
    const assets = getAvatarAssets(assetScope);
    const { ink, atlases } = assets;
    const faces = valley ? assets.femaleFaces : assets.faces;
    const hairParts = valley ? assets.hairstyles.female : assets.hairstyles.modular;
    const fit = valley ? fitFemaleAvatar : undefined;
    let kit = assets.kits.get(valley);
    if (!kit) {
      const body = buildBody(fit);
      for (const { geometry } of Object.values(body)) assetScope.own(geometry);
      kit = { wardrobe: assetScope.own(new AvatarWardrobe(body)), outfitParts: new Map() };
      assets.kits.set(valley, kit);
    }
    const { wardrobe, outfitParts } = kit;
    const motion = valley ? undefined : new HeroMotion();
    const preview = motion && new HeroPreview(motion);
    const gaitPreview = gait ? new AvatarGaitPreview(context, x, z, 1.94 / 20.4) : undefined;
    const pose = motion && new AvatarMotion(motion);
    const matrices = pose?.matrices ?? new Float32Array(avatarBoneCount * 16);
    let imported: ValleyAvatarRig | undefined;
    let valleyAsset: GLTF | undefined;
    const libraries = new Map<MotionLibrary, ReadonlyMap<string, AnimationClip>>();
    const loadStatus = new Map<MotionLibrary, string>();
    let activeExtra: AnimationClip | undefined;
    let activeSet = "valley";
    let sprinting = false;
    let status = "未加载", disposed = false;
    let lastSample: Sample = { seconds: 0, dt: 0, reset: true };
    const cloth = scope.own(new AvatarCloth(matrices, valley ? femaleAvatarBindPoint : undefined, fit, context.clothProfile));
    const avatar = scope.own(new AvatarSurface(matrices, valley ? faces.cel : faces.classic, ink, atlases.uniforms, cloth, unit));
    const bonePoints = new Float32Array(segments * 6);
    const attribute = new BufferAttribute(bonePoints, 3).setUsage(DynamicDrawUsage);
    const skeleton = new LineSegments(
      scope.own(new BufferGeometry()).setAttribute("position", attribute),
      scope.own(new LineBasicMaterial({ color: "#e5fff0", depthTest: false, depthWrite: false })),
    );
    skeleton.frustumCulled = false;
    skeleton.visible = false;
    skeleton.renderOrder = 6;
    avatar.group.add(skeleton);
    avatar.group.position.set(x, 0, z);
    avatar.group.visible = !valley;
    scene.add(avatar.group);
    let settings = defaults(controls);
    let appearance = "";
    let assemblies = 0;
    let selected = false;
    let paintPacks: AvatarAtlasId[] = [];
    scope.defer(() => { disposed = true; imported?.dispose(); });
    function requestPaint() {
      for (const pack of paintPacks) if (!atlases.ready(pack)) {
        void atlases.load(pack).then(() => { if (!disposed) redraw(); }, () => {});
      }
    }
    function sample(next: Sample) {
      lastSample = next;
      const { seconds, dt, reset, paused } = next;
      const heading = Number(settings.heading) * Math.PI / 180;
      const wind = Number(settings.wind);
      if (imported) {
        const locomotion = gaitPreview?.sample(next) ?? next.locomotionPose;
        const clip = locomotion ? locomotion.mode === "idle" ? "Idle"
          : locomotion.mode === "run" ? "Run" : "Walk" : String(settings.clip);
        let authored: { clip: string; phase?: number; loop: boolean } | undefined;
        const library = settings.motionSet as MotionLibrary;
        const extraClips = locomotion?.flight ? undefined : libraries.get(library);
        if (locomotion && extraClips) {
          sprinting = locomotion.mode === "run" && (locomotion.runBlend ?? 0) >= (sprinting ? .86 : .94);
          authored = (library === elainaWalkSet ? locomotion.walkAction : undefined) ?? elainaGait(locomotion, sprinting);
        }
        const previewClip = library === elainaWalkSet ? settings.walkClip : settings.elainaClip;
        const extra = extraClips?.get(authored?.clip ?? String(previewClip));
        const scrub = !locomotion && paused === true
          && ((extra?.name ?? clip) !== imported.clip || extra !== activeExtra || heading !== imported.yaw);
        activeExtra = extra;
        activeSet = extra ? library : "valley";
        imported.sample(extra ?? clip, seconds, dt, Number(settings.speed ?? 1), locomotion?.yaw ?? heading,
          authored?.loop ?? (locomotion !== undefined || settings.loop === true), reset || scrub || locomotion?.reset === true, wind,
          next.locomotionDistance, locomotion, authored?.phase);
        avatar.group.rotation.y = gaitPreview && locomotion ? locomotion.yaw : locomotion ? 0 : imported.yaw;
        if (gaitPreview && locomotion) avatar.group.position.set(
          locomotion.rootX / locomotion.scale, locomotion.rootY / locomotion.scale, locomotion.rootZ / locomotion.scale);
      } else if (pose && preview && motion) {
        preview.sample(next, "female", settings.action as HeroAction, heading);
        pose.update();
        avatar.group.rotation.y = motion.yaw;
        avatar.group.position.y = preview.lift;
      }
      if (imported || pose) {
        avatar.updatePose(matrices);
        cloth.sample(seconds, wind, dt, reset || paused === true, avatar.group.rotation.y, avatar.group.position.y);
      }
      if (skeleton.visible) {
        (imported ?? pose)?.writeBoneSegments(bonePoints);
        attribute.needsUpdate = true;
      }
      const expression = settings.expression;
      const phase = seconds % 4.1;
      const blink = expression === "auto" ? 1 - smooth(0.018, 0.1, Math.abs(phase - 2.74)) : expression === "blink" || expression === "joy" ? 1 : 0;
      avatar.expression.set(blink, expression === "smile" || expression === "joy" ? 1 : 0);
    }
    function requestExtraMotion() {
      const library = settings.motionSet as MotionLibrary;
      if (!valleyAsset || !Object.hasOwn(motionLibraries, library) || libraries.has(library) || loadStatus.get(library) === "加载中") return;
      loadStatus.set(library, "加载中");
      void motionLibraries[library].load(valleyAsset).then((clips) => {
        if (disposed) return;
        libraries.set(library, clips);
        loadStatus.set(library, "就绪");
        if (settings.motionSet === library)
          sample({ ...lastSample, dt: 0, reset: !gaitPreview && !lastSample.locomotionPose });
      }).catch((error: unknown) => {
        if (!disposed) loadStatus.set(library, error instanceof Error ? error.message : "动作加载失败");
      }).finally(() => { if (!disposed) redraw(); });
    }
    return {
      contactAnchor: gaitPreview ? avatar.group : undefined,
      select() {
        selected = true;
        requestPaint();
        if (!valley || imported || status === "加载中") return;
        status = "加载中";
        return Promise.all([loadValleyClips(), import("../../web/src/avatar/valley-rig")]).then(([asset, { ValleyAvatarRig }]) => {
          if (disposed) return;
          imported = new ValleyAvatarRig(asset.scene, asset.animations, matrices);
          if (imported.boneCount !== bones) throw new Error("Painted Valley 骨架关节数不匹配");
          sample({ ...lastSample, dt: 0, reset: true });
          avatar.group.visible = true;
          status = "就绪";
          valleyAsset = asset;
          requestExtraMotion();
        }).catch((error: unknown) => {
          if (disposed) return;
          imported?.dispose();
          imported = undefined;
          status = error instanceof Error ? error.message : "骨骼加载失败";
        }).finally(() => { if (!disposed) redraw(); });
      },
      apply(values, patch = values) {
        settings = values;
        if (patch.motionSet !== undefined) requestExtraMotion();
        gaitPreview?.apply(values);
        avatar.face.geometry = faces[values.face as FaceStyle];
        const outfit = values.outfit as OutfitId;
        const hair = values.hair as HairId;
        const key = `${outfit}/${hair}`;
        if (key !== appearance) {
          let garment = outfitParts.get(outfit);
          if (!garment) {
            garment = buildOutfit(outfit, fit);
            assetScope.own(garment.geometry);
            outfitParts.set(outfit, garment);
          }
          let wig = hairParts.get(hair);
          if (!wig) {
            wig = buildHair(hair);
            if (valley) {
              wig.geometry.translate(0, femaleHeadOffsetY * unit, 0);
              wig.tips = wig.tips?.map(tip => ({
                ...tip, at: [tip.at[0], tip.at[1] + femaleHeadOffsetY, tip.at[2]] as const,
              }));
            }
            assetScope.own(wig.geometry);
            hairParts.set(hair, wig);
          }
          avatar.setParts(wardrobe.assemble(key, garment, wig), [...(garment.tips ?? []), ...(wig.tips ?? [])]);
          cloth.setOutfit(outfit,garment.drapes === true);
          appearance = key;
          paintPacks = [...new Set([outfitAtlas[outfit], hairAtlas[hair]].filter((id): id is AvatarAtlasId => id !== undefined))];
          if (selected) requestPaint();
          assemblies++;
        }
        avatar.skinTint.copy(skinTint[String(values.skin)] ?? skinTint.natural);
        avatar.shape.set(Number(values.jaw), Number(values.eyes));
        avatar.sculpt.set(Number(values.cheeks), Number(values.chin), Number(values.nose));
        avatar.accents.visible = values.gaussian === true;
        skeleton.visible = values.bones === true;
      },
      sample,
      async replaceAtlas(id, image) {
        const replaced = await atlases.replace(id, image);
        if (replaced && !disposed) redraw();
        return replaced;
      },
      inspect: () => ({
        appearance, assemblies, bones, segments,
        ...(valley ? {
          status, bodyProfile: "female", bindHipWidth, bindShoulderWidth,
          bindThighLength, bindShinLength, bindNeckLength, headOffsetY: femaleHeadOffsetY,
          clips: imported?.readyClips ?? 0, clip: imported?.clip ?? String(settings.clip),
          motionSet: activeSet, motionStatus: loadStatus.get(settings.motionSet as MotionLibrary) ?? "未加载",
          elainaClips: libraries.get("elaina")?.size ?? (libraries.has(elainaWalkSet) ? Object.keys(elainaMotion.labels).length : 0),
          walkClips: libraries.has(elainaWalkSet) ? Object.keys(elainaWalkMotion.labels).length : 0,
          clipTime: imported?.time ?? 0, duration: imported?.duration ?? 0,
          cycleDistance: imported?.cycleDistance ?? 0,
          groundOffset: imported?.floorCorrection ?? 0,
          ...gaitPreview?.inspect(),
          footPlacement: imported?.locomotionState(),
        } : { action: motion!.action, pose: motion!.phase, height: preview!.lift }),
        blink: avatar.expression.x, smile: avatar.expression.y,
        skin: String(settings.skin),
        faceStyle: String(settings.face), faceVertices: avatar.face.geometry.attributes.position.count,
        wardrobePaint: paintPacks.length > 0 && paintPacks.every(id => atlases.ready(id)),
        cloth: cloth.active,
        clothSolver: cloth.inspect().solver,
        clothSimulation: cloth.inspect(),
        skinning: "dual-quaternion",
        skinJoints: matrices.length / 16,
        triangles: ((avatar.shell.geometry.index?.count ?? 0) + (avatar.face.geometry.index?.count ?? 0)) / 3,
        opaqueDraws: 2,
        splats: avatar.accents.visible ? avatar.accents.geometry.instanceCount : 0,
      }),
    };
  },
  };
}

export const modularAvatar = avatarExhibit(false);
export const valleyAvatar = avatarExhibit(true);
export const valleyGait = avatarExhibit(true, true);
export const isWardrobeExhibit = (id: string) => id === modularAvatar.id || id === valleyAvatar.id || id === valleyGait.id;
