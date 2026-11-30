# 星斗林驿 · 斗罗试玩

从 10 级魂士开始，在星斗林驿向守林人接取任务，入林击败雾鹿，吸收第一枚魂环。[单人试玩](https://douluo.mryunqi.com/?mode=training) · [多人试玩](https://douluo.mryunqi.com/?mode=online) · [资产实验室](https://douluo.mryunqi.com/asset-lab/) · [飞行实验](https://douluo.mryunqi.com/asset-lab/?view=flight)

## 本地运行

需要 Node.js 24。从仓库根目录运行：

```sh
cd demo
npm ci
npm run dev:lab
```

单人试玩还需要从对应提交的 GitHub Actions 下载 `demo-core` 到 `apps/web/src/`，随后运行 `npm run dev`。试玩服务、单人 WASM 与展台的构建产物由 CI 提供。[试玩操作与回归](docs/first-demo.md) · [资产实验室 API](docs/asset-lab/README.md) · [飞行回放](docs/asset-lab/flight.md)

| 目录 | 内容 |
| --- | --- |
| `apps/web/` | 单人、联机试玩页面 |
| `apps/asset-lab/` | 角色、骨骼、材质、场景和飞行实验 |
| `crates/` | 试玩玩法核心和 Rust 联机服务 |
| `content/` | 地图、角色和服装配方 |
| `scripts/` | 试玩构建、资源生成和回归 |
| `deploy/` | 试玩服务部署配置 |
| `docs/` | 试玩运行、资产实验和实现笔记 |

Web SDK、飞行 WASM 及 Rust 内核均来自 [WorldForge](https://github.com/lvyunqi/WorldForge)。

## English

The existing Douluo trial and asset lab are maintained here. Run `npm ci` and `npm run dev:lab` from `demo/`. For the solo trial, download the matching `demo-core` CI artifact into `apps/web/src/` before starting `npm run dev`.
