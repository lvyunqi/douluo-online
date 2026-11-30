# 山灯

两关 Canvas 2D 横版游戏，用来验证同一个 Web SDK 可以驱动不同视角和玩法。样例的运行时依赖仅为 `@game-engine/web`，构建产物可直接托管为静态站点。

```sh
npm ci
npm run dev:example
```

方向键或 A、D 移动，空格跳跃。手机用屏幕下方的方向和跳跃键。收集该关所有灯火后走进出口，掉下山崖会回到出生点。重开会清除当前关的收集进度。

## 接入顺序

1. 用 `ResourceCache` 按 URL 读取版本化关卡包。每次重开与换关复用同一份静态数据。
2. 用 `SceneSlot` 挂载关卡。绘制阶段需要的像素背景预先生成一次，关卡关闭时由 `ResourceScope` 释放画布。
3. 用 `startFixedLoop` 按 60 Hz 模拟。游戏定义 XY 平面、向下为正的像素坐标，以及平台、收集、胜利条件。角色跳跃使用 SDK 的弹道重力公式。
4. 显示帧读取插值比例，并对镜头应用指数缓动。 `FrameSamples` 提供 HUD 的 FPS 和调试快照的帧间隔 P95。

`src/world.ts` 给出两轴平台碰撞与落地判断，`src/levels.json` 定义关卡，`src/paint.ts` 管理像素背景和角色绘制，`src/main.ts` 负责宿主装配。带 `?inspect` 打开可通过 `window.platformerDemo.snapshot()` 读取进度、位置与帧统计。

## 产物与本地回归

```sh
npm run build:example
npm run preview:example -- --port 48178
# 在另一个终端运行
node scripts/engine-platformer-smoke.mjs
```

生产目录为仓库根目录的 `artifacts/platformer`。GitHub Actions 将同一目录上传为 `engine-platformer-example`，使用 HTTP 静态服务预览。
