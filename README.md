# 斗罗大陆像素风多人 RPG

玩家在手机或桌面浏览器中探索有界地图、组队猎杀魂兽、吸收魂环，并通过固定 NPC 接取任务或交易。项目目前处于设计阶段。

## 设计文档

| 主题 | 文档 |
|---|---|
| 总体方案与资料 | [架构、地图、网络与路线](docs/game-design.md) · [公开资料与设定核对](docs/sources.md) |
| 角色成长 | [数值与魂骨成长](docs/character-growth-and-balance.md) · [等级与魂环](docs/progression-and-soul-rings.md) · [武魂、魂技与魂骨](docs/martial-souls-skills-and-bones.md) |
| 世界玩法 | [随机觉醒与掉落](docs/randomness-and-awakening.md) · [死亡、交易与经济](docs/death-trade-and-economy.md) · [固定 NPC、任务与对话](docs/npcs-quests-dialogue.md) |
| 操作与性能 | [战斗 HUD 和横竖屏触控](docs/ui-design.md) · [手机渲染与首载预算](docs/mobile-rendering-budgets.md) |
| 场景与特效 | [程序化场景与高斯泼溅](docs/procedural-scene-and-gaussian-rendering.md) · [Pixelfx 像素特效与素材室](docs/pixel-vfx-pipeline.md) |

## 当前状态

- 本地 Git 仓库已初始化，主分支为 main。
- 尚无游戏代码、构建脚本或可运行原型。
- Rust 格式检查、构建、Clippy 和测试仅在 GitHub Actions 执行，见 [.github/workflows/rust-ci.yml](.github/workflows/rust-ci.yml)。
- 文档中的性能数字是首轮工程目标，需要在目标设备与代表性地图上实测后调整。

## 设计摘要

浏览器端采用 TypeScript 与 PixiJS 的可降级 2.5D 渲染路线。角色、魂兽、NPC 和战斗特效优先使用像素精灵与实例化图集，静态环境由代码生成，首发默认使用烘焙图层，魂兽森林试验实时高斯泼溅。Rust 服务端负责权威模拟，PostgreSQL 持久化账号、角色、物品与货币。地图实例有尺寸上限，每张地图整体配置安全、PVE 或开放 PvP 规则。素材块与 AOI 网格仅用于资源和空间查询。客户端渲染不人为限帧，服务端固定步长模拟，网络状态与画面插值分离。高斯环境和 Pixelfx 特效都有 WebGL2、烘焙纹理或低粒子回退路径。
