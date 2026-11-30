# Web Game Engine SDK

当前包是零运行时依赖的 TypeScript SDK 预览版，由根目录 npm workspace 管理。提供定步调度、场景资源生命周期、弹道、视觉随机流、摇杆映射、轨道相机状态和帧性能诊断。

## 使用

```ts
import {
  FixedStepAccumulator,
  FrameSamples,
  OrbitCamera,
  ballisticHeight,
  createVisualRandom,
  decayFactor,
  fallTime,
  gravityFromApex,
  radialStick,
  smoothstep,
} from "@game-engine/web";

const fixedStep = new FixedStepAccumulator(1000 / 60, 4);
const frame = fixedStep.advance(requestedFrameDeltaMs);
for (let i = 0; i < frame.steps; i++) simulateOneTick();
renderInterpolated(frame.alpha);

const treeRandom = createVisualRandom(2026);
const treeOffset = treeRandom();

const stick = radialStick(14, -6, 28);
const camera = new OrbitCamera({ initialPitch: 0.31 });
camera.orbit(stick.x * 0.05, stick.y * 0.05);
camera.update(requestedFrameDeltaMs / 1000);
const samples = new FrameSamples();
samples.push(requestedFrameDeltaMs, measuredDrawMs, wasRendered, frame.droppedSteps);
```

`FixedStepAccumulator` 累计毫秒、限制单帧模拟步数并返回插值比例。游戏仍拥有自己的模拟状态、输入命令和渲染循环。`reset()` 可在切后台或重置场景时清除余量。`advance(deltaMs, out)` 和 `radialStick(x, y, travel, deadZoneRatio, out)` 支持复用结果对象。

`radialStick` 根据同单位的位移与行程计算限幅后的摇杆帽位置，再将死区外的力度归一化。`OrbitCamera` 维护弧度制的方向与俯仰，按秒推进指数缓动，缩放输入为对数增量。镜头世界坐标、遮挡处理与手势由宿主提供。

`FrameSamples` 按毫秒采集帧间隔和绘制提交耗时，默认保存最近 240 帧，每累计 500 毫秒更新一次实际绘制 FPS。`report()` 读取 P95 和累计丢弃模拟步数，排序只发生在读取报告时。

`smoothstep`、`decayFactor`、`gravityFromApex`、`ballisticHeight` 和 `fallTime` 均为无 DOM、无 GPU 状态的纯函数。长度和时间单位由调用方提供，重力使用正值表示向下加速度。

`createVisualRandom` 沿用 demo 的 32 位线性同余序列，目的是保持当前程序化素材生成结果一致。它只用于装饰与视觉生成，不用于账号安全、战斗命中或掉落奖励。玩法随机数需由服务端独立生成。

## 项目接入

浏览器游戏可通过 `startFixedLoop({ stepMs, maxStepsPerFrame, step, render, visibilityChanged })` 启动，可选传入自定义 `FrameSource`。固定步推进玩法，显示回调接收实际帧时间、插值比例和丢弃步数。页面隐藏时取消待执行帧，恢复后的首帧以零增量开始。返回的停止函数可注册为应用资源释放动作。

`ResourceCache` 共享同一键的进行中与成功加载。失败会移除条目并允许重试，`clear()` 从缓存中移除持有的引用。适合键空间明确、可复用的配置、字节或编译产物。放入缓存的值由应用约定为只读，场景独占的 GPU 对象、监听器与定时器移交 `ResourceScope`。

`SceneSlot.enter(key, mount)` 先关闭旧场景，再用新 `ResourceScope` 同步挂载。相同键跳过挂载，挂载异常会释放已登记的资源。异步加载在进入前完成。用 `scope.own(resource)` 登记带 `dispose()` 的对象，或用 `scope.defer(release)` 登记释放回调，销毁按反序执行且只执行一次。

当前包从 TypeScript 源码导出，适用于本仓库的 Vite/TypeScript 工具链。斗罗 demo 通过 workspace 依赖导入，旧模块的 `smooth` 和 `random` 导出暂作兼容转发。构建摇树可按需移除未使用函数。

```sh
npm run test:engine
npm run build
npm run dev:example
```

版本 `0.1.0` 为 SDK 预览接口。源码接入有两个运行实例，分别为[山灯横版样例](../../examples/platformer/README.md)和斗罗试玩。还可以运行 `npm run pack:sdk`，从 `artifacts/engine-sdk` 取得含 ESM 和 TypeScript 声明的 npm 安装包。CI 产物名为 `engine-web-sdk`。

在另一个项目中安装并继续从 `@game-engine/web` 导入。

```sh
npm install /path/to/game-engine-web-0.1.0.tgz
```
