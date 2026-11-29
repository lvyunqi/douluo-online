# Pixelfx 像素特效管线

版本：0.1 · 状态：像素特效与动作反馈提案 · 日期：2026-11-29

Pixelfx 提供 244 个代码特效、动作时间轴和图集导出工具。项目采用其 MIT 许可的核心与效果作为制作候选。本次核对版本为 `5294518`。复用时随代码或素材包保留版权与许可文本，适配文件按上游 NOTICE 保留来源。展示站字体 Patch Pixel 有独立条款，游戏 UI 使用自己的字体。[许可证](https://github.com/patch-gg/pixelfx/blob/5294518ce7c72e48b6100a744596e0acf57f2826/LICENSE) · [来源说明](https://github.com/patch-gg/pixelfx/blob/5294518ce7c72e48b6100a744596e0acf57f2826/NOTICE.md)

Sprite Fusion 发布了 25 个 MIT 像素特效，允许修改并用于商业游戏。例如从 Impact 详情下载的包包含 `impact.ts`，适合抽取接触瞬间的闪光和碎屑。Pixelfx 的部分效果已改编自同一作者，素材室按来源去重。[Sprite Fusion 特效库](https://www.spritefusion.com/pixel-art-vfx) · [Impact](https://www.spritefusion.com/pixel-art-vfx/impact)

## 1. 为什么使用 Pixelfx

Pixelfx 的效果以代码绘制到两个缓冲。

- `color` 保存不透明、抖动透明或真实半透明的像素颜色。
- `light` 保存加法光照，用于火焰、闪电、魂环和能量边缘。

效果没有外部图片依赖，可以使用种子、调色板、翻转、角度、光照强度和效果选项生成可复现变体。纯效果可以直接运行，也可以导出带 Aseprite 风格 JSON 的透明图集。游戏客户端优先使用图集处理大量远端效果，使用运行时效果处理玩家本地和需要跟随目标的效果。

## 2. 统一运行时接口

游戏层不直接依赖某个效果文件，而是通过统一定义创建实例。

```ts
export type VfxLayer = "back" | "world" | "front" | "screen";

export interface VfxEvent {
  eventId: string;
  startTick: number;
  effectId: string;
  layer: VfxLayer;
  origin: { x: number; y: number };
  anchor?: string;
  seed: number;
  paletteId?: string;
  scale?: number;
  angle?: number;
  flip?: boolean;
  sourceEntityId?: string;
  targetEntityId?: string;
  hitStopMs?: number;
  contentVersion: string;
}

export interface VfxInstance {
  update(dt: number): void;
  draw(frame: PixelFrame, layer: VfxLayer): void;
  done(): boolean;
  stop(): void;
}
```

`startTick` 表示效果在 30 Hz 世界时间线上的起点。服务端确认技能、命中和结果，客户端用事件 ID 去重并对齐预测实例。纯函数效果按经过秒数采样，模拟粒子从同一种子按固定视觉步长推进。中途加入时按目标时间取图集帧或恢复最近的粒子检查点。角色锚点取回放中的姿态，渲染帧之间插值。视觉粒子坐标由客户端生成。

## 3. 题材事件映射

| 游戏事件 | Pixelfx 方向 | 层级 | 设计要求 |
|---|---|---|---|
| 普通攻击 | melee、slash、impact | world/front | 前摇、命中停顿、受击闪光与方向一致 |
| 魂环吸收 | arcane、holy、spawn、ring | back/world | 环线展开、颜色纹理和吸收完成提示分层 |
| 魂骨掉落 | pickup、spark、arcane | world/front | 稀有度使用纹样和声音，不只依赖颜色 |
| 武魂觉醒 | spawn、light、nature 或 shadow | world/screen | 觉醒结果确认后播放，不用特效预示未确定概率 |
| 武魂真身 | transform、holy、fire、shadow | back/world/front | 变身轮廓、地面冲击和状态条同步 |
| 死亡与尸体 | death、smoke、impact | world | 保留尸体可见性和掉落提示，不遮挡救援倒计时 |
| 复活 | heal、holy、spawn | world/screen | 复活成功事件后播放，失败不消耗高亮演出 |
| 天气与生态 | fire、water、ice、nature、weather | back | 低频循环，远端玩家使用降密度版本 |
| UI 拾取与升级 | pickup、ui、transition | screen | 短促、不遮挡战斗危险提示 |

特效定义、音效定义和技能状态机共享同一事件时间轴。命中效果带 `hit` 时间，角色攻击的 windup、contact freeze 和 recovery 由动作定义读取，不由美术单独猜测。

## 4. 动作与打击感

带角色的攻击使用 Pixelfx 的 `act` 思路。动作至少包含 windup、release、hit、freeze 和 recovery。服务端世界继续按固定步长运行，freeze 只影响本地呈现、相机轻震和特效更新。

首轮反馈节奏采用以下范围。

| 阶段 | 建议时长 | 作用 |
|---|---:|---|
| windup | 80—220 ms | 告知方向和威胁 |
| 命中闪光 | 1—2 个显示帧 | 提高接触清晰度 |
| contact freeze | 40—120 ms | 形成重量感，最多影响本地呈现 |
| recovery | 100—300 ms | 给取消、闪避和下一次输入明确窗口 |

快速技能缩短 windup 和 recovery，长前摇大招必须有地面预警。远端玩家和远处魂兽使用缩短版特效，但命中预警、首领读招和队友倒地提示保留。

## 5. 资源生成和导入

### 5.1 候选查找

使用 Pixelfx 的目录和搜索工具先找近似效果，再决定直接复用、参数重着色或原创扩展。效果选择记录来源 ID、上游版本、修改说明、调色板和运行时预算。Codex 的 skill 位于上游 `skills/pixelfx`，导出与校验工具位于上游仓库的 `tools/`。在同一版本的 Pixelfx 源码目录中可以复现本次检查。

```sh
node tools/render.mjs fire/torch
node tools/render.mjs arcane/rune-circle --sheet
node tools/check.mjs arcane/rune-circle
```

默认符文环导出为 120 帧循环，单帧 136×100 像素，30 fps，脚底锚点 (68, 80)。本次导出的 PNG 为 1,256,946 字节，配套 JSON 可读取，效果检查通过。它适合放进开发素材室逐帧检查。游戏的魂环吸收演出在进入狩猎场景后按需预取，多个年限共用环带和符纹遮罩，通过色板与纹样参数产生变体。默认图集的体积已经超过整套首屏 800 KiB 目标，首屏只装入实际需要的帧或低成本程序效果。

### 5.2 图集导出

不需要跟随实体的效果导出透明图集和 JSON。导入规则如下。

1. 最近邻过滤。
2. 不使用有损纹理压缩。
3. 保留原点、帧率、循环标记和动作时间轴。
4. 按效果类别合并图集，避免每个效果一个纹理。
5. 使用资源哈希和内容版本，旧图集可在 IndexedDB 中复用。

像素图集使用 PNG 等无损格式。高斯环境数据、角色网格和像素特效不共享同一压缩策略。

### 5.3 运行时效果

运行时效果复制需要的 `src/core` 与具体效果文件，或通过项目自身的适配层封装。禁止在每个实体上创建新的随机源、画布或纹理。效果实例从对象池分配，结束后清理粒子、引用和事件订阅。

## 6. 复用与性能

### 6.1 复用层次

1. 同一个效果定义通过参数改变年限颜色、元素类型、大小和方向。
2. 同一个动作时间轴绑定不同角色轮廓和武器锚点。
3. 同一套粒子、抖动、光照和抖动透明工具服务多个类别。
4. 相同图集、调色板和 UI 纹样跨技能、魂骨、掉落和天气复用。
5. 事件结构、对象池和诊断字段统一，开发工具无需为每个效果单独适配。

### 6.2 预算降级

客户端根据质量档位调整效果，不修改技能结果。

| 档位 | 同屏活跃效果 | 单效果粒子预算 | light 缓冲 | 适用设备 |
|---|---:|---:|---|---|
| low | 24 | 32 | 关闭或弱化 | 低端手机 |
| medium | 48 | 64 | 开启关键效果 | 主流手机和平板 |
| high | 96 | 128 | 全部受控效果 | 桌面和高端设备 |

超出预算时按远近和重要性回收。先回收远端环境粒子，再回收重复命中特效，最后才降低本地技能表现。技能预警、首领阶段、倒地、复活和交互反馈不被普通粒子挤掉。

### 6.3 随机流隔离

视觉粒子使用 `visual_seed`，玩法事件使用服务端随机流。重新播放同一个技能不会消耗觉醒、掉落或暴击随机数。AI 回放只需要保存事件 ID、种子、角色姿态和内容版本。

## 7. 开发素材室

开发构建提供特效目录、参数面板和逐帧检查。

- 按攻击、冰、火、水、雷、自然、神圣、暗影、拾取、死亡、天气和 UI 分类搜索。
- 切换 seed、palette、flip、angle、light、scale 和效果专属选项。
- 显示 contact sheet、单帧、全速 GIF 或逐帧时间轴。
- 同屏比较运行时版本与图集版本，检查锚点、透明度、颜色和循环接缝。
- 显示实例数、粒子数、draw call、更新耗时、上传字节和对象池命中率。
- 以安全区、魂兽森林、首领战和手机竖屏作为固定预览场景。

建议开发接口如下。

```text
GET  /dev/v1/vfx/catalog
GET  /dev/v1/vfx/{effect_id}/metadata
POST /dev/v1/vfx/{effect_id}/preview
POST /dev/v1/vfx/replay-event
GET  /dev/v1/vfx/runtime-budget
```

预览接口只能生成客户端素材和诊断，不会写角色、技能、掉落或经济状态。生产构建移除目录写入、任意脚本执行和未授权素材路径。

## 8. 验收

- 同一事件、内容版本、视觉种子、锚点轨迹与质量档位，在相同视觉步与相机下比较关键帧。60 Hz 和 120 Hz 客户端分别在相同经过时间取样。
- 角色攻击的 contact 时间、命中判定事件和命中闪光在截图回归中对齐。
- Pixelfx 图集在最近邻采样下没有模糊边缘、黑边或错误透明度。
- 低端手机超出预算时仍能看到攻击预警、受击反馈、倒地和复活倒计时。
- 效果结束后对象池没有悬挂实例、未释放纹理或持续更新的粒子。
- 每个导入的效果都能从素材清单追溯到源文件、版本和版权文本。
