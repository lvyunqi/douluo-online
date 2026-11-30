# 斗罗大陆像素风多人 RPG

首个可玩 demo「星斗林驿」支持桌面与手机。与守林人交谈，向东穿过木门，击败雾鹿并吸收百年魂环，即可由 10 级魂士突破为 11 级魂师。[试玩入口](https://douluo.mryunqi.com/) · [多人入口](https://douluo.mryunqi.com/?mode=online) · [运行与验证](docs/first-demo.md)

## 设计文档

| 主题 | 文档 |
|---|---|
| 通用引擎 | [引擎与 SDK 总览](docs/engine/README.md) · [资产实验室与测试 API](docs/engine/asset-lab.md) · [模块化角色、换装与捏脸](docs/engine/modular-avatars.md) · [模块分类与提取边界](docs/engine/module-catalog.md) · [算法、物理与资源压缩](docs/engine/algorithms-and-assets.md) · [SDK 与开发调试接口](docs/engine/sdk-and-debugging.md) · [引擎演进路线与验收](docs/engine/roadmap.md) · [Web SDK](packages/engine-web/README.md) · [高斯渲染插件](packages/render-gaussian/README.md) |
| 独立样例与安装包 | [山灯 · 横版 Canvas 2D](examples/platformer/README.md)，运行 `npm run dev:example`。运行 `npm run pack:sdk` 生成可安装的 Web 与高斯 SDK |
| 总体方案与资料 | [架构、地图、网络与路线](docs/game-design.md) · [公开资料与设定核对](docs/sources.md) |
| 角色成长 | [数值与魂骨成长](docs/character-growth-and-balance.md) · [等级与魂环](docs/progression-and-soul-rings.md) · [武魂、魂技与魂骨](docs/martial-souls-skills-and-bones.md) |
| 世界玩法 | [随机觉醒与掉落](docs/randomness-and-awakening.md) · [死亡、交易与经济](docs/death-trade-and-economy.md) · [固定 NPC、任务与对话](docs/npcs-quests-dialogue.md) |
| 操作与性能 | [战斗 HUD 和横竖屏触控](docs/ui-design.md) · [手机渲染与首载预算](docs/mobile-rendering-budgets.md) |
| 生物与植被动作 | [发梢、角穗、鹿尾与林地风场的模块化实现](docs/secondary-motion.md) |
| 环境与光照 | [昼夜时钟、灯光与自有高斯渲染模块](docs/world-environment.md) |
| 场景与特效 | [程序化场景与高斯泼溅](docs/procedural-scene-and-gaussian-rendering.md) · [角色骨骼、皮肤与高斯试绘](docs/hero-rig-and-skins.md) · [Pixelfx 像素特效与素材室](docs/pixel-vfx-pipeline.md) |
| 开发工具 | [NewAPI 图片生成接口](docs/image-generation.md) |
| 飞行与环境 SDK | [飞行实验、尾流与地形 SDK](docs/engine/flight-and-wake.md) · [Petalwake 算法研究](docs/engine/petalwake-research.md) · [实现审查与复现记录](docs/engine/petalwake-review.md) |

## 当前状态

- 单人试炼使用 CI 编译的 WebAssembly，联机试炼由 Rust 服务运行同一份模拟核心。角色进度按试玩会话计，正式账号与 PostgreSQL 存档属于下一阶段。
- 引擎拆分已起步。现有 demo 调用 `crates/engine-core` 的 Rust 运动原语、`packages/engine-web` 的帧调度、摇杆、轨道相机和性能采样，以及 `packages/render-gaussian` 的高斯批次和材质。
- 当前试玩采用 Three.js / WebGL2 渲染可环视的林驿，以原创像素主角、立体场景和实时高斯薄雾组成 HD 2.5D 画面。手机支持横向布局、单指环视、双指缩放。无 WebGL2 时使用 Canvas 2D 固定视角。「观测台」可查看人物图集、场景素材、绘制尺寸和帧间隔。
- Rust 格式检查、构建、Clippy 和测试仅在 GitHub Actions 执行，见 [.github/workflows/rust-ci.yml](.github/workflows/rust-ci.yml)。
- 文档中的性能数字是首轮工程目标，需要在目标设备与代表性地图上实测后调整。

## 设计摘要

浏览器端采用 TypeScript 与可降级的 2.5D 渲染。程序化场景按地图载入，玩家精灵共享图集。Rust 服务端负责权威模拟，正式版规划使用 PostgreSQL 持久化账号、角色、物品与货币。地图实例有尺寸上限，每张地图整体配置安全、PVE 或开放 PvP 规则。素材块与 AOI 网格用于资源和空间查询。客户端渲染跟随显示刷新率，服务端固定步长模拟，网络状态与画面插值分离。
