# 魂迹 · 斗罗大陆在线试炼

从 10 级魂士开始，在星斗林驿接取任务，入林击败雾鹿，吸收第一枚魂环。支持桌面和手机，可单人试玩或加入多人地图。[单人试玩](https://douluo.mryunqi.com/) · [多人试玩](https://douluo.mryunqi.com/?mode=online) · [资产展台](https://douluo.mryunqi.com/asset-lab/)

## 本地开发

需要 Node.js 24。资产展台安装后即可运行。

```sh
npm ci
npm run dev:lab
```

运行单人游戏时，先从本仓库对应提交的成功 CI 下载 `demo-core` 到 `apps/web/src/`，再运行 `npm run dev`。联机服务和单人 WASM 使用同一份 Rust 玩法代码。正式账号与 PostgreSQL 存档还在规划中。[运行和操作](docs/first-demo.md)

| 目录 | 内容 |
| --- | --- |
| `apps/web/` | 游戏画面、输入、角色和联网客户端 |
| `apps/asset-lab/` | 角色、骨骼、材质和飞行实验的检查器 |
| `crates/game-core/`、`crates/demo-server/` | 权威玩法模拟、WebSocket 服务 |
| `content/` | 地图、试炼和服装配置 |
| `docs/` | 游戏设计、数值和展台接口 |

引擎在 WorldForge 独立维护。网页使用发布的 npm 安装包，飞行 WASM 随 Web SDK 分发。Rust 使用同一版本的固定提交；升级时同步更新两份锁文件。[WorldForge](https://github.com/lvyunqi/WorldForge) · [引擎接入与展台 skill](https://github.com/lvyunqi/WorldForge/blob/v0.1.0/skills/worldforge/SKILL.md)

## 文档

- 玩法与数值：[总体设计](docs/game-design.md) · [角色与魂骨成长](docs/character-growth-and-balance.md) · [魂环](docs/progression-and-soul-rings.md) · [武魂与魂技](docs/martial-souls-skills-and-bones.md) · [觉醒](docs/randomness-and-awakening.md) · [经济与死亡](docs/death-trade-and-economy.md) · [NPC 与任务](docs/npcs-quests-dialogue.md)
- 画面与操作：[角色与换装](docs/asset-lab/avatars.md) · [环境与光照](docs/world-environment.md) · [手机 HUD](docs/ui-design.md) · [移动端预算](docs/mobile-rendering-budgets.md)
- 开发工具：[资产展台 API](docs/asset-lab/README.md) · [飞行回放](docs/asset-lab/flight.md) · [图像生成](docs/image-generation.md)

## English

A browser RPG trial for desktop and mobile. Take the ranger’s quest, defeat the forest deer and absorb your first soul ring. The Web client and asset lab use the released WorldForge SDK. Native multiplayer and offline WASM share the same Rust game rules.

With Node.js 24, run `npm ci` and `npm run dev:lab` to inspect assets. For the solo game, download the matching `demo-core` CI artifact into `apps/web/src/`, then run `npm run dev`. [Play](https://douluo.mryunqi.com/) · [Asset lab](https://douluo.mryunqi.com/asset-lab/) · [Engine source](https://github.com/lvyunqi/WorldForge)
