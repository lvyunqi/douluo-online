# Web Game Engine SDK

当前包是零运行时依赖的 TypeScript SDK 预览版，由根目录 npm workspace 管理。提供定步调度、弹道、视觉随机流、摇杆映射、轨道相机状态和帧性能诊断。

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

当前包从 TypeScript 源码导出，适用于本仓库的 Vite/TypeScript 工具链。斗罗 demo 通过 workspace 依赖导入，旧模块的 `smooth` 和 `random` 导出暂作兼容转发。构建摇树可按需移除未使用函数。

```sh
npm run test:engine
npm run build
```

版本 `0.1.0` 为仓库内部预览接口，尚未发布到 npm。外部项目接入和语义化版本承诺，等第二个不同类型的游戏验证后再确定。
