# 斗罗大陆像素风多人 RPG

项目目前处于设计阶段。整体架构、地图模式、性能目标和分阶段路线见 [docs/game-design.md](docs/game-design.md)。游戏内 HUD、手机横竖屏触控、战斗布局、角色/魂骨界面与自适应方案见 [docs/ui-design.md](docs/ui-design.md)。统一等级、经验、角色属性、战斗倍率和魂骨成长规则见 [docs/character-growth-and-balance.md](docs/character-growth-and-balance.md)。等级与魂环设定见 [docs/progression-and-soul-rings.md](docs/progression-and-soul-rings.md)，武魂、魂技与魂骨设定见 [docs/martial-souls-skills-and-bones.md](docs/martial-souls-skills-and-bones.md)，觉醒与掉落概率见 [docs/randomness-and-awakening.md](docs/randomness-and-awakening.md)，死亡复活、整图安全规则、交易和经济模型见 [docs/death-trade-and-economy.md](docs/death-trade-and-economy.md)，固定 NPC、任务和对话剧情见 [docs/npcs-quests-dialogue.md](docs/npcs-quests-dialogue.md)。设定来源边界见 [docs/sources.md](docs/sources.md)。

## 当前状态

- 本地 Git 仓库已初始化，主分支为 main。
- 尚无游戏代码、构建脚本或可运行原型。
- Rust 格式检查、构建、Clippy 和测试仅在 GitHub Actions 执行，见 [.github/workflows/rust-ci.yml](.github/workflows/rust-ci.yml)。
- 文档中的性能数字是首轮工程目标，需要在目标设备与代表性地图上实测后调整。

## 设计摘要

浏览器端采用 TypeScript 与 PixiJS 的 2D 渲染路线，Rust 服务端负责权威模拟，PostgreSQL 持久化账号、角色、物品与货币。地图实例有尺寸上限，每张地图整体配置安全、PVE 或开放 PvP 规则。素材块与 AOI 网格仅用于资源和空间查询。客户端渲染不人为限帧，服务端固定步长模拟，网络状态与画面插值分离。
