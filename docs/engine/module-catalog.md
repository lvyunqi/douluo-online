# 引擎模块分类与提取边界

版本：0.1 · 状态：现状盘点与目标归属提案 · 日期：2026-11-30

## 标记说明

| 标记 | 含义 |
|---|---|
| 已有 | 仓库中存在且已进入 demo 运行路径 |
| 可提取 | 算法已经存在，仍需去掉应用或斗罗上下文 |
| 已实现/未 SDK 化 | 在 demo 中可用，尚无稳定公共调用边界 |
| 待实现 | 文档或产品目标已提出，代码尚未具备 |
| 待验证 | 候选实现需在目标浏览器、手机或多核服务端测量 |

模块状态不代表质量等级。提取前需对照调用者、数据单位、生命周期和已有浏览器回归。

表中未重复写目录前缀的 TypeScript 文件均位于 `apps/web/src/`。斗罗玩法细节继续按[等级与魂环](../progression-and-soul-rings.md)、[武魂/魂技/魂骨](../martial-souls-skills-and-bones.md)、[成长与平衡](../character-growth-and-balance.md)、[随机觉醒](../randomness-and-awakening.md)及[死亡和经济](../death-trade-and-economy.md)维护。

## 当前代码映射

| 分类 | 现状 | 当前路径 | 当前用途 | 引擎归属建议 | 主要解耦工作 |
|---|---|---|---|---|---|
| 基础数学与调度 | 首次已提取 | `packages/engine-web/src/` | smoothstep、指数衰减、弹道公式、视觉随机数、定步累加器 | `@game-engine/web` | 持续保持零 Three.js/DOM 依赖，按第二款游戏验证 API |
| 可移植模拟 | 可提取 | `crates/game-core/src/lib.rs` | 固定步长 Field、角色槽位、输入与快照 | `engine-core::simulation` | 将 Field 的地图和战斗专名抽象为 World、Entity、Command 与规则回调 |
| 运动和接触 | 首批已提取 | `crates/engine-core/src/physics.rs`、`apps/web/src/physics.ts` | Rust 通用 steering/slide/ground contact，Web 弹道和跳跃轨迹 | `engine-core::physics` 与 `@game-engine/web` 数学模块 | 地图碰撞查询留在游戏规则层，增加跨 native/WASM 黄金轨迹 |
| 时间与帧调度 | Web 显示循环已提取 | `world-clock.ts`、`packages/engine-web/src/frame-loop.ts` | 固定步调度、绘制插值、后台暂停与恢复，视觉昼夜时钟 | `@game-engine/web` 与后续 Rust 时间模块 | 日历配方及服务器 tick 对时待验证其他游戏需求 |
| 空间与地图数据 | 混合应用与游戏数据 | `apps/web/src/state.ts`、`content/field.json`、`crates/game-core/build.rs` | 地图、NPC、出生点、山体和物理参数 | `engine-world` 加游戏 manifest | 拆分地图规则、静态场景、模拟配方与构建期内容编译 |
| 输入 | 摇杆数学已提取 | `packages/engine-web/src/input.ts`、`input.ts` | 径向限幅、死区重映射、触点捕获和按键命令 | `@game-engine/web` 与可插拔设备映射 | 将设备事件映射到通用 action，玩法控件由游戏包绑定 |
| 预测和网络 | 可提取的 demo 原型 | `apps/web/src/transport.ts`、`prediction.ts`、`crates/demo-server/src/main.rs` | WebSocket 输入、确认、快照插值和单地图同步 | `engine-net` 与 `server-runtime` | 生成协议绑定，拆传输、序号、同步策略和游戏命令 |
| 相机与场景渲染 | 相机状态已提取 | `packages/engine-web/src/camera.ts`、`renderer.ts`、`hd-renderer.ts` | 轨道角度缓动、Three.js 场景组装和渲染状态 | `@game-engine/web` 与渲染适配器 | 继续抽取视图和资源生命周期，构图与遮挡由游戏配置 |
| 高斯泼溅 | 批次与着色器已提取 | `packages/render-gaussian`、`hero-splats.ts`、`strand-splats.ts` | 椭球投影、实例量化、排序、柔性点、薄雾和灯晕 | 可选 `@game-engine/render-gaussian` | 后续验证场景块编码、LOD 与通用变形入口 |
| 地貌与水体生成 | 可提取，场景配置耦合 | `mountains.ts`、`rock-cliff.ts`、`waterfall.ts`、`stream.ts`、`water-motion.ts`、`creek-art.ts`、`landscape.ts` | 山体、岩崖、瀑布、流水和河岸生成 | `engine-procgen` 加主题包 | 区分算法参数、主题色板、地图拓扑和场景装配 |
| 植物与生态生成 | 可提取 | `botany.ts`、`forest-art.ts`、`leaf-brushes.ts`、`meadow-grass.ts`、`vegetation.ts`、`tree-roots.ts`、`plant-wind.ts` | 树种、叶簇、草地、花草、根部几何和植物风摆 | `engine-procgen` 与可选环境插件 | 将生态采样、实例数据与斗罗地图位置分离 |
| 环境动态与着色 | 已实现/未 SDK 化 | `world-clock.ts`、`environment.ts`、`sky-clouds.ts`、`environment-shadows.ts`、`sun-shafts.ts`、`fireflies.ts`、`flame.ts`、`flame-sprites.ts`、`ink-outline.ts` | 昼夜、云、方向光、阴影、丁达尔光束、萤火、火焰与深度/法线描边 | `engine-environment` 与 `engine-render-effects` 插件 | 将世界时钟、确定性风场、色彩主题与客户端表现更新隔离 |
| 角色与生物动作 | 可提取求解器，角色定义专属 | `hero-rig.ts`、`hero-motion.ts`、`hero-model.ts`、`hero-surface.ts`、`hero-splats.ts`、`locomotion.ts`、`secondary-motion.ts` | 角色表面、骨骼姿态、步态、发梢/衣摆/触须弹簧 | `engine-animation` 与游戏角色资源包 | 运动求解保持通用，骨骼拓扑、皮肤图集和性别化动作属于角色包 |
| 素材与构建 | 部分可提取 | `art.ts`、`painted-mesh.ts`、`hero.ts`、`skin-layout.ts`、`scripts/size.mjs` | 程序绘制、手绘网格、皮肤解析、产物 Brotli/gzip 统计 | `engine-content-tools` | 增加 manifest 校验、内容哈希、资源版本和按需块打包 |
| 加载与场景生命周期 | 两个游戏已接入 | `packages/engine-web/src/resources.ts`、`transport.ts`、`examples/platformer` | 静态资源并发去重，场景挂载与回收，WASM 模块复用 | `@game-engine/web` | 扩展资源清单、地图分块流送与部署缓存策略 |
| 游戏规则 | 游戏专属 | `state.ts`、演示逻辑和 `content/field.json` 中的地图字段 | 试炼阶段、魂兽、NPC、任务和互动 | `games/douluo` | 将规则代码、内容 ID、世界设置和渲染配方拆成单一所有者 |
| 账号和持久层 | 待实现 | 当前没有 PostgreSQL 实现 | 账号、角色和经济存档规划 | `server-auth` 与 `storage-postgres` 适配器 | 采用迁移、revision、幂等经济事件和有界保存队列 |
| 开发和 AI 接口 | 帧统计已提取 | `packages/engine-web/src/diagnostics.ts`、`window.soulDemo`、观测台 | 帧间隔、FPS、P95、环境快照与调控 | `@game-engine/web` 与后续游戏调试 API | 快照 schema 版本化、固定 seed 回放及开发命令注册 |

## 目标依赖关系

```text
apps/web
  engine-web ─── engine-core WASM ─── game rules WASM (按需)
      ├─ render-three
      ├─ input-web
      ├─ debug-web
      └─ engine-content schema

demo-server
  server-runtime ─── engine-core native
       ├─ game-douluo rules
       ├─ engine-net
       └─ storage-postgres adapter

content/douluo + tools/content-compiler
```

箭头表达依赖方向。规则模块不导入渲染器、数据库或传输层。内容编译器读取带版本的源文件，生成 Rust/TypeScript 类型、校验报告和发布 manifest。Rust crate 只有在独立编译目标、依赖约束或跨项目调用有收益时才拆分。

## 目标目录草案

```text
crates/
  engine-core/          # 数学、确定性模拟、实体与事件
  engine-protocol/      # 版本化消息 schema 与生成绑定
  server-runtime/       # 地图 actor、AOI 和多核调度
  storage-postgres/     # 账号、角色、事务与迁移适配
  game-douluo/          # 魂师规则、战斗、任务与领域事件
packages/
  engine-web/           # 定步、数学、输入、相机和诊断（已建立）
  render-gaussian/      # 可选 Three.js 高斯渲染（已建立）
apps/web/
  adapters/three/       # 当前 Three.js/WebGL2 后端
  adapters/canvas/      # 低能力回退
  devtools/             # 素材室、调试覆盖层和浏览器桥
content/
  schemas/              # Rust 与 TypeScript 共用 schema
  douluo/               # 斗罗专属地图、规则引用和资源
tools/content-compiler/ # 校验、生成、压缩和体积报告
```

此目录包括已建立的引擎包和后续迁移位置。迁移以调用边界为单位，多个早期模块可以继续留在一个 Rust crate。

## 共享与专属判定

### 可进入引擎 SDK

- 输入动作映射、固定步长调度、插值、移动预测、协议序号、实体句柄和可配置空间索引。
- 碰撞与射线接口、相机、渲染资源生命周期、图集/场景块缓存和质量档位。
- 可选的程序化场景、高斯批次、骨骼/弹簧动画、天气、光照与 VFX 扩展。
- 资源 manifest、schema 校验、固定种子回放、指标读取和素材预览协议。

### 留在斗罗游戏包

- 1—150+ 级成长、每十级魂环关口、神级突破、先天魂力、武魂品阶及双武魂切换。
- 魂环颜色与年限、魂技数量、第七魂技、魂骨掉落与进化、武魂真身代价。
- 金银铜魂币、武魂殿津贴、死亡掉落、复活道具、固定 NPC、任务剧情和魂兽生态。
- 斗罗地图主题、山体配方、角色外观、魂环/魂技特效、UI 文案和概率表。

### 留在宿主或适配器

- DOM、设备像素比、WebGL/WebGPU、Pointer Events、浏览器存储、HTTP/WebSocket、PostgreSQL 和部署配置。
- PostgreSQL 提供通用存储接口，斗罗角色表由游戏包迁移定义。服务器核心只通过仓储接口提交版本化领域事件和快照。

## 避免重复实现

每个跨层概念只保留一份规范来源。单位定义存入核心契约，消息定义从单一 schema 生成 Rust 与 TypeScript 绑定，内容实体引用稳定 ID，物理配方由 content compiler 校验后产出。开发工具和游戏运行时读取同一 manifest 与渲染模块，调试视图不得另写一套地形或角色算法。
