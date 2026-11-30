# 通用游戏引擎与 SDK 规划

版本：0.1 · 状态：架构规划提案 · 日期：2026-11-30

## 目标

本仓库从可玩的斗罗题材 demo 演进为可复用的 Web 游戏引擎和 SDK。斗罗项目继续作为首个完整游戏与压力场景。玩法规则、武魂、魂环、魂骨、NPC、任务、地图和美术资源属于游戏包。坐标、时间、物理接触、空间索引、资源生命周期、输入、渲染后端、网络同步、持久化适配和开发诊断属于引擎能力。

第一阶段面向浏览器里的 2D、2.5D 与 3D 实时游戏。单机模式不强制启用服务器、账号或 PostgreSQL，多人模式可以选择接入权威模拟和网络同步。横版动作、俯视动作与 RPG 通过输入、相机、物理、渲染和游戏规则模块组合，不要求复用相同的玩法系统。原生移动应用和主机支持属于独立平台工作，不在当前 Web SDK 承诺范围。

通用浏览器能力已用第二个独立游戏验证。[山灯](../../examples/platformer/README.md)使用 Canvas 2D、XY 玩法平面和两张平台关卡。它的唯一运行时依赖是 Web SDK，可静态托管。

## 当前状态基线

Rust workspace 包含 `engine-core`、`soul-field` 与 `demo-server`。浏览器端使用 TypeScript、Vite、Three.js 0.181 和 WebGL2。`soul-field` 同时支持 native 与 WASM 编译，服务端使用 Tokio/Axum 与 WebSocket，浏览器含 Canvas 2D 视觉回退。联机现有功能为单进程试炼，账号、PostgreSQL 持久存档、多实例调度和正式内容编译器待实现。两个 TypeScript 包均为仓库内部预览。

## 首次实际提取

`@game-engine/web` 提供固定步累加器、数学函数、弹道公式、视觉随机流、摇杆径向死区、轨道相机状态与帧性能统计。斗罗客户端复用这些接口推进模拟、插值角度、采集 FPS 和 P95。摇杆触点归属、镜头构图与树冠遮挡仍由游戏配置和设备层处理。原有 `locomotion.smooth`、`painted-mesh.random` 提供兼容转发。

服装接触已提取到 `packages/engine-web/src/cloth.ts`，包含胶囊射线出口、闭合布面接触场、临界阻尼回弹与 GPU 风动和碰撞着色器工厂。角色层提供身体端点、绑定空间变换、裙形、服装配方和蒙皮权重，资产展台调用同一实现。贴身裤装沿用身体骨架，飘动衣摆叠加引擎接触约束。[布料 API](../../packages/engine-web/README.md)

通用刚性蒙皮位于 `packages/engine-web/src/skinning.ts`。CPU 把关节矩阵写入复用的双四元数 palette，GPU 对两个权重执行半球对齐和归一化混合，身体、服装及高斯补笔共享。宿主维护骨架、体型、关节权重和局部加密拓扑。SDK 同时导出 palette 与 GLSL 工厂。[蒙皮 API](../../packages/engine-web/README.md)

该包包含独立 Node 测试和源码导出。Rust workspace 也已新增无外部依赖的 `crates/engine-core`，首批抽出方向输入限速、静态碰撞后的分轴滑动和跳跃接触计时。`soul-field` 现依赖该 crate，并通过兼容 re-export 保留原 `soul_field::physics` 路径。地图占用测试、角色状态、战斗和任务仍属于 `soul-field`。

`@game-engine/render-gaussian` 是独立的 Three.js 插件，提供协方差投影、透明实例排序、量化 GPU 属性、着色器片段和批次释放。角色皮肤、树冠笔刷、次级动作、环境参数及灯光配方由游戏定义。[高斯插件接入说明](../../packages/render-gaussian/README.md)

两个 Web 游戏共用 SDK 的定步显示循环、资源缓存和场景作用域。斗罗共享编译后的 WASM 模块，每次进入试炼单独实例化模拟。WebGL2 地图切换会释放独占几何、纹理及高斯批次，树冠模板、通用材质与火焰图集由渲染器跨地图复用。Canvas 回退会清理地表块与场景记录。浏览器调试快照通过 `gpuResources` 给出 WebGL2 几何、纹理和着色器程序计数。

现有环境、动作、程序化地形、高斯泼溅、阴影、水流和角色模块提供了可提取的算法样本。`apps/web/src/main.ts`、`hd-renderer.ts`、`content/field.json` 和 `window.soulDemo` 仍混有应用装配、游戏规则、资源和调试入口，适合作为逐步划边界的对象。具体归属见[模块分类与提取边界](module-catalog.md)和[Web SDK 包说明](../../packages/engine-web/README.md)。

当前技术事实以工作区 Cargo 配置、`package.json` 和可运行试玩为准。旧文档中的 PixiJS 方案已按当前 Three.js 路径对齐。产品规则继续由[多人 RPG 总体设计](../game-design.md)及其分项文档维护。

## 产品分层

```mermaid
flowchart TB
  Game[游戏包：规则、内容、UI、表现组合]
  SDK[Engine SDK：加载、生命周期、扩展点、诊断]
  Core[可移植核心：数学、定步模拟、物理接口、实体与事件]
  Client[浏览器适配：Three.js、输入、音频、缓存、网络]
  Server[服务端适配：地图实例、并行调度、账号、PostgreSQL]
  Tools[内容与调试工具：编译、素材室、回放、性能快照]
  Game --> SDK
  SDK --> Core
  SDK --> Client
  SDK --> Server
  Tools --> SDK
```

核心不读取 DOM、WebGL、HTTP、WebSocket、PostgreSQL 或斗罗专用数据。适配器通过窄接口接入核心。游戏包注册规则、内容 schema、系统阶段、资源和 UI 视图。内容工具在发布时校验版本、ID、引用与资源预算。

| 层次 | 稳定职责 | 当前实现或载体 |
|---|---|---|
| 游戏包 | 角色成长、战斗、任务、经济、地图与美术配置 | `content/field.json` 与斗罗设计文档，仍需分离混合字段 |
| 可移植引擎核心 | 维度/坐标配置、随机数、时间步、运动、碰撞接口、实体句柄、事件 | `crates/engine-core` 的通用运动原语与 `crates/game-core` 的 demo 固定 tick |
| 浏览器 SDK | 初始化、画布、输入、渲染、场景流送、生命周期、网络客户端 | `packages/engine-web` 的基础能力、`packages/render-gaussian` 的渲染插件，以及 `apps/web/src` 的宿主装配 |
| 服务端运行时 | 权威地图实例、限长命令、AOI、并行调度和恢复 | `crates/demo-server` 的单进程 WebSocket 原型 |
| 平台适配 | WebGL2、Canvas 回退、IndexedDB、WebSocket、PostgreSQL | Three.js/WebGL2 和 WebSocket 已有，IndexedDB 与 PostgreSQL 待实现 |
| 创作与开发工具 | 内容验证、素材预览、固定 seed、录制回放、指标和 AI 可读 API | `window.soulDemo` 与观测台可作迁移起点 |

## 核心边界

### 玩法规则与引擎算法

引擎提供可复用的移动、碰撞、技能几何、实体生命周期、定步调度、事件派发、随机流、空间查询和资源管理。斗罗规则由游戏包定义，例如魂环突破条件、双武魂切换、魂骨部位、武魂真身、掉落表和安全地图规则。核心 API 使用通用实体、标签、命令、事件和内容 ID。

地图是可选的世界组织方式。斗罗多人游戏用有界运行实例配置 safe、pve 或 open_pvp 规则，并用素材块加载资源、AOI 索引邻近实体。横版单机平台游戏可以使用关卡与房间，完全不创建联网实例或玩家 AOI。引擎空间查询可支持碰撞、视线、导航、渲染剔除及网络兴趣管理，但每个查询维护自己的数据和更新频率。

### 时间与物理

坐标系由游戏描述符明确注册，包含维度、上方向、左右手性、长度单位和角度单位。斗罗当前 2.5D 地图采用 XZ 玩法平面、Y 高度；横版平台游戏可以采用 XY 平面。转换只发生在明确的边界，不在引擎内部默认假设所有游戏坐标相同。

权威实时模拟按配置的固定步推进。浏览器显示跟随设备刷新率，摄像机、插值和纯表现动画使用实际帧间隔。渲染刷新率不决定伤害、碰撞和掉落结果。单机游戏可在本地运行同一模拟而不启动网络层。后台恢复通过有限补步和状态重同步处理。

引擎提供 `PhysicsBackend` 接口与适合当前俯视游戏的轻量运动后端。后续评估 Rapier 等通用刚体后端时，先核对 native/WASM 行为一致性、包体、初始化时间和目标手机帧时。碰撞、射线、接触事件与刚体积分采用统一调用边界，游戏按需选择功能级别。

### 渲染与高斯模块

渲染 API 面向场景、镜头、材质、实例、后处理、质量档位和诊断数据。当前 Three.js / WebGL2 后端继续承载可玩内容，Canvas 2D 保留兼容回退。WebGPU 是可选后端，测量证明覆盖率和收益后再加入默认路径。

项目自有高斯模块是可选环境与柔性表现插件。椭球协方差投影、实例化四边形、透明排序、LOD、量化打包和生命周期由该插件封装。玩法碰撞、网络实体和服务端战斗状态不依赖高斯数据。常规骨骼角色、魂兽和 UI 反馈仍可使用图集、网格与像素特效。

## 复用原则

1. 先形成被两个调用方验证的纯函数或数据契约，再提升为公开 SDK。单一游戏私有逻辑留在游戏包。
2. 复用以 schema、算法、生命周期和适配器为边界。目录拆分服从依赖方向，不为每个小函数生成独立 crate。
3. 引擎 API 明确单位、坐标轴、时间单位、随机数种子、对象所有权、容量上限和错误语义。
4. Rust 规则核心可在 native 与 WASM 构建，浏览器侧通过版本化绑定使用。跨语言规则不维护重复业务枚举。
5. 插件只在固定生命周期阶段注册系统、资源、输入映射和视图。插件初始化不能隐式修改全局时钟或其他游戏的随机流。
6. 每个可复用模块提供能力探测、资源释放、诊断摘要和最小可运行示例。
7. 网络、账号、数据库、刚体、骨骼动画和高斯渲染均为按需能力，不是创建最小游戏实例的强制依赖。

## 规划文档

- [资产实验室](asset-lab.md)提供模型、骨骼、精灵、材质和实际地图的展示入口与浏览器 API。

- [模块分类与提取边界](module-catalog.md)记录当前文件、未来归属和解耦工作。
- [算法、物理与资源压缩](algorithms-and-assets.md)整理通用算法和数据生命周期。
- [SDK 与开发调试接口](sdk-and-debugging.md)定义应用装配、游戏扩展点和 AI 可调用诊断。
- [引擎演进路线与验收](roadmap.md)给出迁移步骤、性能测量和发布验收。
- [飞行实验、尾流与地形 SDK](flight-and-wake.md)记录 Rust 飞行、自动停靠与 Web 环境模块的实现和调试接口。[Petalwake 源码研究](petalwake-research.md)保留实现的上游参考。

斗罗专属成长规则、多人玩法、地图和 UI 继续由现有[游戏设计文档](../game-design.md)维护。环境算法、高斯泼溅、动作系统和手机性能预算分别见[昼夜与环境算法](../world-environment.md)、[程序化场景与高斯泼溅](../procedural-scene-and-gaussian-rendering.md)、[动作系统](../secondary-motion.md)和[手机性能预算](../mobile-rendering-budgets.md)。
