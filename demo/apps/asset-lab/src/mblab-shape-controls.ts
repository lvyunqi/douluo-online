import manifest from "./assets/mblab/anime-morphs.json";
import { choice, range } from "./contracts";

export type MBBody = keyof typeof manifest.bodies;
export type MorphGroups = Record<string, Record<string, readonly number[]>>;
export const mblabShapeData: Record<MBBody, { vertexCount: number; groups: MorphGroups }> = manifest.bodies;
export const mblabDeltaScale = manifest.deltaScale;

const aliases: Record<string, string> = {
  Head_SizeX: "faceWidth", Eyes_PosX: "eyeSpacing", Eyes_SizeZ: "eyeHeight",
  Chin_SizeZ: "chinHeight", Nose_SizeY: "noseDepth",
};
export const mblabShapeKey = (axis: string) => aliases[axis] ?? axis;

const sections: { label: string; portrait?: boolean; axes: Record<string, string> }[] = [
  { label: "头型与脸颊", portrait: true, axes: {
    Head_Size: "头部整体大小", Head_SizeX: "脸宽", Head_SizeZ: "头部高度", Head_Edges: "头部轮廓锐度",
    Head_Flat: "头型扁平度", Head_Round: "头型圆润度",
    Forehead_SizeX: "额头宽度", Forehead_SizeY: "额头纵深", Forehead_SizeZ: "额头高度",
    Forehead_PosZ: "额头位置", Forehead_Angle: "额头倾角", Forehead_Temple: "太阳穴轮廓", Forehead_sharpness: "额角锐度",
    Cheeks_Mass: "脸颊饱满度", Cheeks_Tone: "脸颊紧实度", Cheeks_SideCrease: "脸颊侧缘", Cheeks_Zygom: "颧骨突出度",
    Jaw_Prominence: "下颌突出度", Chin_SizeX: "下巴宽度", Chin_SizeZ: "下巴高度",
    Chin_Prominence: "下巴前突", Chin_Tone: "下巴轮廓紧实度",
  } },
  { label: "眼睛与眼角", portrait: true, axes: {
    Eyes_PosX: "眼距", Eyes_PosZ: "双眼位置", Eyes_SizeZ: "眼睛高度", Eyes_BagSize: "眼袋大小",
    Eyes_InnerPosX: "内眼角横向位置", Eyes_InnerPosZ: "内眼角高度",
    Eyes_OuterPosX: "外眼角横向位置", Eyes_OuterPosZ: "外眼角高度",
    Eyes_PupilSize: "瞳孔大小", Eyes_PupilSize2: "瞳孔形状细调",
  } },
  { label: "眉毛、眼睑与睫毛", portrait: true, axes: {
    Eyebrows_PosZ: "眉毛高度", Eyebrows_Angle: "眉毛倾角", Eyebrows_Size01: "眉形尺寸一",
    Eyebrows_Size02: "眉形尺寸二", Eyebrows_SizeY: "眉部纵深", Eyebrows_Tone: "眉部轮廓紧实度",
    Eyelids_Angle: "眼睑倾角", Eyelids_Crease: "眼睑褶皱", Eyelids_SizeZ: "眼睑高度",
    Eyelids_InnerPosZ: "眼睑内侧高度", Eyelids_MiddlePosZ: "眼睑中央高度", Eyelids_OuterPosZ: "眼睑外侧高度",
    Eyelids_LowerCurve: "下眼睑弧度", Eyelashes_Length: "睫毛长度",
  } },
  { label: "鼻子", portrait: true, axes: {
    Nose_SizeY: "鼻部纵深", Nose_PosY: "鼻部前后位置", Nose_RootPosZ: "鼻根高度", Nose_Curve: "鼻梁弧度",
    Nose_CenterSizeX: "鼻梁宽度", Nose_BasePosZ: "鼻底位置", Nose_BaseSizeX: "鼻翼宽度", Nose_BaseSizeZ: "鼻底高度",
    Nose_TipPosZ: "鼻尖高度", Nose_TipAngle: "鼻尖倾角", Nose_TipRound: "鼻尖圆润度",
  } },
  { label: "嘴唇与人中", portrait: true, axes: {
    Mouth_SizeX: "嘴巴宽度", Mouth_PosZ: "嘴巴高度", Mouth_PosY: "嘴巴前后位置", Mouth_Protusion: "嘴部突出度",
    Mouth_CornersPosZ: "嘴角高度", Mouth_UpperlipExt: "上唇外翻", Mouth_UpperlipSizeZ: "上唇厚度",
    Mouth_UpperlipVolume: "上唇饱满度", Mouth_LowerlipExt: "下唇外翻", Mouth_LowerlipSizeZ: "下唇厚度",
    Mouth_LowerlipVolume: "下唇饱满度", Mouth_PhiltrumProminence: "人中轮廓",
    Mouth_PhiltrumSizeX: "人中宽度", Mouth_PhiltrumSizeY: "人中纵深",
  } },
  { label: "整体比例与躯干", axes: {
    Body_Size: "全身大小", Torso_Length: "躯干长度", Torso_SizeX: "躯干宽度", Torso_SizeY: "躯干厚度",
    Torso_Mass: "躯干饱满度", Torso_Tone: "躯干紧实度", Torso_Vshape: "躯干倒三角", Torso_Dorsi: "背阔肌轮廓",
    Back_SizeX: "背部宽度", Waist_Size: "腰围", Pelvis_StomachVolume: "腹部饱满度",
  } },
  { label: "颈部、肩膀与锁骨", axes: {
    Neck_Length: "颈部长度", Neck_Size: "颈部粗细", Neck_Angle: "颈部倾角", Neck_Mass: "颈部饱满度", Neck_Tone: "颈部紧实度",
    Collarbone_Prominence: "锁骨突出度", Shoulders_Size: "肩部大小", Shoulders_SizeX: "肩宽",
    Shoulders_PosX: "肩部横向位置", Shoulders_PosZ: "肩部高度", Shoulders_Mass: "肩部饱满度",
    Shoulders_Tone: "肩部紧实度", Armpit_PosZ: "腋下高度",
  } },
  { label: "胸部", axes: {
    Torso_BreastMass: "胸部体积", Torso_BreastTone: "胸部紧实度", Torso_BreastPosX: "胸部横向间距",
    Torso_BreastPosZ: "胸部高度", Torso_AureolaSize: "乳晕尺寸", Torso_BreastNipple: "乳头轮廓",
  } },
  { label: "骨盆与臀部", axes: {
    Pelvis_Size: "骨盆整体大小", Pelvis_SizeX: "骨盆宽度", Pelvis_SizeY: "骨盆纵深", Pelvis_Length: "骨盆长度",
    Pelvis_Angle: "骨盆倾角", Pelvis_Shapely: "骨盆外轮廓", Pelvis_GluteusMass: "臀部饱满度", Pelvis_GluteusTone: "臀部紧实度",
    Pelvis_CrotchDist: "裆部间距", Pelvis_CrotchVolume: "裆部体积",
  } },
  { label: "手臂", axes: {
    Arms_UpperarmLength: "上臂长度", Arms_UpperarmSize: "上臂大小", Arms_UpperarmMass: "上臂饱满度",
    Arms_UpperarmTone: "上臂紧实度", Arms_ForearmLength: "前臂长度", Arms_ForearmSize: "前臂大小",
    Arms_ForearmMass: "前臂饱满度", Arms_ForearmTone: "前臂紧实度",
  } },
  { label: "手掌与手指", axes: {
    Hands_Size: "手掌整体大小", Hands_PalmLength: "手掌长度", Hands_Mass: "手部饱满度",
    Hands_FingersLength: "手指长度", Hands_FingersDiam: "手指粗细", Hands_FingersInterDist: "指间距",
    Hands_FingersTipSize: "指尖大小", Hands_NailsLength: "指甲长度",
  } },
  { label: "双腿与双脚", axes: {
    Legs_UpperlegLength: "大腿长度", Legs_UpperlegSize: "大腿大小", Legs_UpperlegsMass: "大腿饱满度",
    Legs_UpperlegsTone: "大腿紧实度", Legs_LowerlegLength: "小腿长度", Legs_LowerlegSize: "小腿大小",
    Legs_LowerlegsMass: "小腿饱满度", Legs_LowerlegsTone: "小腿紧实度", Feet_Size: "脚部大小", Feet_mass: "脚部饱满度",
  } },
];

export function mblabGroupAxes(group: string) {
  const [part, axes] = group.split("_");
  return axes.split("-").map(axis => `${part}_${axis}`);
}

function supportedAxes(groups: MorphGroups) {
  const result = new Map<string, Set<string>>();
  for (const [group, targets] of Object.entries(groups)) {
    mblabGroupAxes(group).forEach((axis, index) => {
      const signs = result.get(axis) ?? new Set<string>();
      for (const target of Object.keys(targets)) signs.add(target.split("-")[index]);
      result.set(axis, signs);
    });
  }
  return result;
}

const axes = { female: supportedAxes(mblabShapeData.female.groups), male: supportedAxes(mblabShapeData.male.groups) };
const allAxes = new Map(axes.female);
for (const [axis, signs] of axes.male) allAxes.set(axis, new Set([...(allAxes.get(axis) ?? []), ...signs]));

function makeSections(supported: ReturnType<typeof supportedAxes>) {
  const menu = sections.map(({ label, portrait, axes }) => ({
    label, portrait,
    controls: Object.entries(axes).flatMap(([axis, label]) => {
      const signs = supported.get(axis);
      return signs ? [range(mblabShapeKey(axis), label, 0, signs.has("min") ? -1 : 0, signs.has("max") ? 1 : 0, 0.05)] : [];
    }),
  })).filter(section => section.controls.length);
  if (menu.reduce((total, section) => total + section.controls.length, 0) !== supported.size)
    throw new Error("MB-Lab needs a label for each supported shape axis");
  return menu;
}

export const mblabSections = { female: makeSections(axes.female), male: makeSections(axes.male) };
export const mblabBodyControl = choice("body", "素体", "female", { female: "日漫女体", male: "日漫男体" });
export const mblabShapeControls = makeSections(allAxes).flatMap(section => section.controls);
