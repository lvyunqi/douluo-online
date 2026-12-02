# 资产实验室

平面陈列真实模型的场景常称 **Asset Zoo** 或 **Asset Showcase**，材质对照区常称 **Material Lab**。本项目把它们合在独立的「资产实验室」，并加入实际地图的渲染检查入口。

## 打开实验室

从仓库根目录运行：

```sh
cd demo
npm ci
npm run dev:lab -- --port 48179
```

访问 [本地资产实验室](http://127.0.0.1:48179/)。`?asset=hero-rig` 直达骨骼样本，`?view=scene` 进入完整地图。手机可单指环视、双指缩放，轻触材质球轮换预设。桌面也支持滚轮缩放。目录支持按类别、名称、ID 和技术标签筛选，选择条目会聚焦。输入回放秒数可暂停并定位姿势。

`?view=flight` 进入风谷飞行实验。它使用独立的 Rust WASM，提供单步回放、自动停靠、风场与画质控制。操作、API 与产物见 [飞行、尾流与地形 SDK](flight.md)。

`npm run build:lab` 生成独立静态包 `artifacts/asset-lab/`，支持子路径托管。`npm run preview:lab -- --port 48179` 用于检查生产包。GitHub Actions 将它归档为 `engine-asset-lab`。实验室入口需要 WebGL2，Canvas 2D 精灵由实际游戏的 Canvas 绘图代码生成，再展示到 WebGL2 展台。实验室自身可独立运行。

部署后的资产实验室入口为 `/asset-lab/`。网页工作流会构建资产实验室，并将它放入同一网页发布包的 `dist/asset-lab/`。斗罗网页服务直接从当前版本目录提供静态文件，发布与回滚会同时切换游戏网页和资产实验室。

## 技术覆盖

| 能力 | 在哪里检查 | 配方或运行模块 |
| --- | --- | --- |
| 3D 素体、换装、捏脸、动态表情、37 关节和局部高斯补笔 | 手绘卡通角色展品（`/asset-lab/?asset=avatar-modular`） | `avatar.ts`、`apps/web/src/avatar/`、`content/avatar-wardrobe.json` |
| 65 关节驱动斗罗素体，可切换 Painted Valley、伊蕾娜原版与 Motion Room 步行组合 | 斗罗素体 · Painted Valley 骨架（`/asset-lab/?asset=avatar-valley`） | `avatar.ts`、`elaina-walk-assets.ts`、`apps/web/src/avatar/valley-rig.ts` |
| 女角色慢走到跑步的平滑切换、跳跃和台阶落脚 | 走跑与落脚（`/asset-lab/?asset=avatar-valley-gait`） | `avatar-gait.ts`、`apps/web/src/avatar/valley-gait.ts`、`apps/web/src/avatar/valley-locomotion.ts` |
| 原版骨架、动作库和交叉淡入淡出 | Painted Valley（`/asset-lab/?asset=painted-valley-rig`）的 65 关节与 33 段动作，Raea 机器人示例（`/asset-lab/?asset=raea-robot-rig`）的 43 关节与 14 段动作 | `reference-motion.ts`、`assets/motion/` |
| 男女角色、PNG 皮肤、GPU 蒙皮、两段腿部 IK、足底接触、发尾和衣摆 | `hero-female`、`hero-male`，切换待机、行走、奔跑、跳跃、挥击和表面模式 | `hero.ts`、`hero-rig.ts`、`hero-surface.ts`、`hero-motion.ts`、`hero-model.ts`、`hero-splats.ts`、`locomotion.ts` |
| 骨骼与装备挂点 | `hero-rig`，查看运行时关节线和左右手、头顶、背部、双脚挂点 | `HeroMotion.writeBoneSegments`、`HeroMotion.socketMatrix` |
| NPC、魂兽、柔性链 | `npc-guide`、`beast-mist-deer`，调节鹿角和尾部的扰动 | `forest-art.ts`、`mist-deer.ts`、`secondary-motion.ts`、`strand-splats.ts` |
| 像素精灵与图集动画 | `sprite-hero` 的五面男女动作，`sprite-atlas` 的 20 种素材，`sprite-flame` 的火焰帧和播放倍率 | `hero.ts`、`art.ts`、`flame.ts`、`flame-sprites.ts` |
| 笔触建筑和灯晕 | `model-lodge`、`model-gate` | `forest-art.ts`、`painted-mesh.ts`、高斯插件 |
| 东门灯窗与炊烟 | `?asset=fx-east-gate-ambient` | `east-gate-ambient.ts`、正式版 `apps/web/src/world/east-gate-ambient.js` |
| 七种树、五种草花、地表草甸、风和剔除 | 展台树种和草花，场景实验的风力、草束、树冠笔触、根部苔纹和近树避让 | `botany.ts`、`vegetation.ts`、`tree-roots.ts`、`leaf-brushes.ts`、`plant-wind.ts`、`meadow-grass.ts`、`tree-camera.ts` |
| 山体、断崖、瀑布、溪面、焦散和涟漪 | `terrain-mountains`、`terrain-waterfall`，场景实验的水流观察点和「触发涟漪」 | `mountains.ts`、`rock-cliff.ts`、`waterfall.ts`、`stream.ts`、`creek-art.ts`、`water-motion.ts` |
| PBR 材质参数 | `material-celadon`、`material-metal`，同一球体几何和摄影棚光源下比较颜色、金属度、粗糙度和清漆 | Three.js `MeshPhysicalMaterial`，展台自有预设 |
| 高斯投影、透明排序和量化实例 | `fx-gaussian` 比较透明雾团和加法光点，场景实验检查真实薄雾、灯晕和萤火虫 | `@worldforge/render-gaussian`、`fireflies.ts` |
| 日月星空、云和云影、阴影、光束、深度墨线 | 场景实验的林间日光、夜景、天空、瀑布和断崖预设及 23 个效果控制项 | `HDRenderer`、`WorldClock`、`environment.ts`、`environment-shadows.ts`、`sky-clouds.ts`、`sun-shafts.ts`、`ink-outline.ts` |
| 角色跳跃和定步可视化 | `physics-jump` 切换连续采样和 30 Hz 量化，读出高度和接地进度 | `physics.ts` 和 Web SDK 弹道原语 |
| Rust/WASM 模拟、真实碰撞、任务战斗、WebSocket、输入预测与校正 | 「单人试炼」「多人试炼」进入游戏入口，用游戏的 `window.soulDemo` 读取状态 | `soul-field`、`demo-server`、`transport.ts`、`prediction.ts`、`input.ts` |

角色展品直接调用游戏角色的运动、蒙皮和高斯着色器，骨骼线从同一个关节树采样。样本的回放时钟、动作循环与摄影棚光源由展台控制，场景实验使用实际 `HDRenderer`、地图生成、实时世界时钟和后处理。场景实验中的角色站位由观察点提供。试炼链接默认指向现有试玩地址，可设置 `VITE_ASSET_LAB_GAME_URL` 指向同版本的本地或测试客户端。

## 浏览器 API v1

`window.assetLab` 在初始资源就绪后提供。控制项范围与界面一致，参数校验在应用更新前完成。时间使用秒，世界时刻使用 0–24 小时。返回的目录、状态和参数副本可由脚本安全修改。

| 调用 | 用途 |
| --- | --- |
| `catalog()` | 枚举展品 ID、类别、技术标签和控件声明。 |
| `inspect(id?)`、`snapshot()` | 读取当前参数和指标，以及全局视图、时钟、FPS、帧时 P95、绘制和 GPU 计数。 |
| `select(id, focus?)`、`focus(id?)`、`overview()` | 选中展品、聚焦或回到全景。 |
| `project(id?)` | 获取展品中心在浏览器视口中的 CSS 像素坐标，供触控与点击测试使用。 |
| `configure(id, patch)`、`setMaterial(id, patch)` | 更新一个展品。材质预设先应用默认值，再应用同次调用给出的覆写字段。 |
| `setPlaying(boolean)`、`seek(seconds)`、`reset()` | 控制统一回放时钟。固定展品设置后，暂停并重复 seek 可比较同一时刻的展品采样。场景中的阴影和镜头保有各自的时序缓存。 |
| `step(frames = 1)` | 暂停展台并以每步 1/60 秒推进，显示最后一帧。 |
| `await setView("gallery" \| "scene")` | 切换视图。第一次进入场景实验时加载游戏渲染入口。 |
| `sceneControls()`、`setScene({ preset?, hour?, rate? })`、`setEffect(name, strength)` | 在场景实验中枚举观察点和效果，调节时刻、时间倍率和效果强度。 |
| `trigger("flame" \| "ripple")` | 在当前观察点调用游戏的火焰或溪水冲击路径。水流观察点便于查看涟漪。 |
| `capture()` | 立即绘制并返回当前 3D 画布的 PNG data URL，可用于截图对比。 |

播放中切换角色动作时，走跑共享位移和相位，跳跃、挥击从当下姿态过渡。暂停后切动作或朝向会预览当前秒数的新姿势，`seek()` 可重复生成同一截帧。

原版展品选中后才下载 GLB。可逐条切换动作、调整倍率、显示骨骼，支持暂停与按秒定位。动作菜单显示中文，`configure()` 的 `clip` 仍使用 GLB 原始 ID，例如「奔跑」对应 `Run`。Painted Valley 的「固定地面位置」可切换有无根节点平移，保留转身。资产授权与版本见[第三方素材说明](../../apps/asset-lab/src/assets/motion/README.md)。

伊蕾娜旅行装展品使用 `?asset=elaina-motion-reference`。从展品里的上游链接下载 `elaina.glb`，点击「导入本机 GLB」后默认播放 `Female_Walk`，可切换四段新步行动作与 11 段原版。脚本可用 `assetLab.importModel("elaina-motion-reference", file)` 导入，再用 `configure()` 和 `seek()` 复现姿态。

`?asset=avatar-valley&motionSet=elaina&elainaClip=Cast_Fire` 直接预览斗罗角色的施法动作。切换「动作来源」可回到 Painted Valley 原版动作，上次选择的原版动作和外观会保留。脚本使用 `configure("avatar-valley", { motionSet: "elaina", elainaClip: "Cast_Fire" })`，待 `inspect("avatar-valley").metrics.motionSet` 变为 `"elaina"` 后，用 `seek(0.4)` 检查姿势。走跑在展台原地回放。

`avatar-valley-gait` 使用与正式版相同的步态和骨骼求解器。平地可预览原地转身、慢走转跑、移动跳跃、落地再跳及跑步减速至慢走。选两级台阶可以看抬脚与落地。选单脚踩台阶时角色站定。先 `seek(0)`，再 `step(帧数)` 可以复现同一帧。`inspect()` 返回步态相位、领跳脚 `jumpLead`、转身抬起的脚 `footPlacement.turnFoot`、脚相对身体的前后位置 `footPlacement.feet[].ahead` 和骨盆前后偏移 `footPlacement.pelvisForward`。

正式游戏默认使用 `elaina-walk`。打开 `?asset=avatar-valley&motionSet=elaina-walk&walkClip=Female_Walk` 可逐段查看起步、循环行走、停步和停后再起步。走跑展品可用 `assetLab.configure("avatar-valley-gait", { motionSet: "elaina-walk", movement: "runJump" })` 重放游戏的跑跳；`motionSet: "elaina"` 保留原来的八段，`motionSet: "valley"` 保留 Painted Valley 原版动作。[动作来源与骨架适配](../../../docs/character-movement-animation.md)

`fx-east-gate-ambient` 用样屋展示正式地图的实例化灯窗和炊烟。切换「东门光照」可比较白天、黄昏和关闭特效。暂停后用 `configure("fx-east-gate-ambient", { lighting: "dusk" })` 选黄昏，分别 `seek(0.65)` 和 `seek(2.65)` 再 `capture()`，可观察炊烟变化。`inspect()` 返回灯窗数、炊烟粒子数、黄昏强度和资源挂载状态。

```js
const lab = window.assetLab
lab.setPlaying(false)
lab.select("avatar-modular", true)
lab.configure("avatar-modular", { outfit: "forest", hair: "short", jaw: -0.2, eyes: 0.15,
  expression: "smile", action: "walk", bones: true, gaussian: true })
lab.seek(0.8)
console.log(lab.inspect("avatar-modular"))

lab.select("hero-rig", true)
lab.configure("hero-rig", { action: "run", bones: true, socket: "rightHand", surface: "hybrid" })
lab.seek(0.8)
console.log(lab.inspect("hero-rig"))
const posePng = lab.capture()

await lab.setView("scene")
lab.setScene({ preset: "water", hour: 13.25, rate: 0 })
lab.setEffect("caustics", 0)
lab.trigger("ripple")
console.log(lab.snapshot().scene)
```

## 注册和验证

- `apps/asset-lab/src/contracts.ts` 定义展品和控件协议。通用 `Gallery` 负责展位、拾取、镜头、采样和资源所有权。斗罗的注册表位于 `douluo-catalog.ts`，角色、骨骼和精灵的装配位于 `characters.ts`。
- 新展品声明稳定 ID、高度和拾取宽度，并在 `mount` 中复用模型或插件。通过共享上下文缓存材质、球面几何和树冠模板。展台共用实例化底座及接触阴影。动画可复用 `sample`，截帧测试使用其 `reset` 参数重建历史依赖状态。修改参数后的下一帧由同一接口重绘。
- `runtime.ts` 是延迟加载的真实地图装配。当前可见视图驱动绘制，暂停后静止展台跳过 WebGL 绘制。应用按画布像素上限控制设备分辨率，诊断报告包含展台绘制批次和渲染缓冲大小。
- 保持本地实验室运行后，执行 `npm run test:lab` 在 Chrome 验证过滤、材质触控、骨骼回放、精灵帧、环境 API 和 PNG 截图。可用 `ASSET_LAB_URL` 指定预览地址，`ASSET_LAB_SHOTS` 输出截图目录，`ASSET_LAB_PRODUCTION=1` 检查场景模块的懒加载。Rust 测试由 GitHub Actions 运行。
- `node scripts/avatar-motion-smoke.mjs` 使用同一角色骨骼直接检查 30、60、120 Hz 下的步态相位连续性、空中切动作和指定时间重放。

新增展品沿用游戏资产工厂。接入方法见 [WorldForge 展台 skill](https://github.com/lvyunqi/WorldForge/blob/v0.1.0/skills/worldforge/SKILL.md)。
