# Web Game Engine SDK

当前包是由根目录 npm workspace 管理的 TypeScript SDK 预览版。根入口零运行时依赖，提供定步调度、场景资源生命周期、弹道、视觉随机流、摇杆映射、相机状态、帧性能诊断和通用飞行与地形算法。

## 飞行、尾流与地形

`FlightRuntime` 装载独立 Rust WASM，`ChaseCamera` 消费插值姿态，`WakeTrail` 提供局部风速，`QuantizedHeightfield` 和 `TerrainLod` 组织数据与可见块。可选入口 `@game-engine/web/three` 使用 Three.js WebGL2，提供交互纹理、地形网格实例、分帧云烘焙、波浪着色器和分层渲染。[接入和调试文档](../../docs/engine/flight-and-wake.md)

## 保持关节旋转体积的蒙皮

`RigidSkinPalette(count)` 在装配时分配 `count × 8` 个 float。`update(matrices)` 接收列主序的刚性 4×4 蒙皮矩阵，原地转换为双四元数。输入旋转应正交且行列式为正，体型缩放先烘焙到绑定网格和支点。每帧复用 `values`，上传到 `skinDual`，每关节占两个 `vec4`。

`createRigidSkinningShader(count)` 返回含 `skin()` 的 GLSL 片段。顶点 `binding` 包含两个骨骼索引和第二权重，定义 `BYTE_WEIGHTS` 时权重按 0–255 解码。着色器先对齐四元数半球，再归一化混合，恢复刚性矩阵。身体、服装、法线和依附表面的高斯补笔共用结果。关节旋转可保持单位正交基，造型仍取决于关节位置、权重与拓扑。

斗罗角色增加两节腰椎，把腰腹弯曲分散到相邻控制点，并在肘、膝、踝附近增加截面。`scripts/avatar-skinning-smoke.mjs` 针对 CI 成品读取实际 GPU 顶点与旋转基，回放原版动作，检查行列式、CPU 四元数参考结果和各关节权重覆盖。数学单测由 CI 执行。

## 布料与服装接触

### 连续布面模拟

`ClothSurface` 接收绑定空间 `rest` 的打包 xyz、`pinned` 固定点标记、`edges` 的端点与柔度，以及身体胶囊描述。`clothGridEdges(columns, rows, wrap)` 生成结构、剪切与弯曲边的伸长约束，均设置 `maxLengthOnly`。压缩的粗网格边代表网格分辨率以下的折叠，避免强制撑开布点而将裁片楔在腿部。结构边抵抗拉长，剪切与弯曲边保留柔度。`contact` 标记需要中点接触检测的布边。周期网格可连接两端侧缝，独立裁片则分别生成网格并映射索引。

```ts
import { ClothSurface, clothGridEdges, clothGridTethers, createClothSurfaceShader } from "@game-engine/web";

const cloth = new ClothSurface({
  rest: garmentPositions,
  pinned: waistPins,
  edges: [...clothGridTethers(16, 9, garmentPositions), ...clothGridEdges(16, 9)],
  capsules: bodyCapsules,
  clearance: 0.14,
  damping: 3.5,
  shapeMemory: 9,
  simulationHz: 120,
  iterations: 8,
});
const positions = cloth.update(frameSeconds, targetPositions, bodyPoints, [0, -75, 0], seeked);
const shader = createClothSurfaceShader(16, 9, 16);
```

所有动态输入采用相同惯性坐标系。位置、胶囊半径与间隙使用宿主长度单位，时间为秒，加速度为长度单位每平方秒。目标位置定义腰部附着与弱形状记忆，其余粒子依赖速度、重力和布边约束运动。`clothGridTethers` 按横纵缝合路径预计算分层拉索的最大长度，加快整片响应，并允许弯折。内部默认以 120 Hz 固定步长执行 XPBD，`simulationHz` 可在 30–480 Hz 间指定整数频率，每帧最多十六步，复用数组。`update` 返回复用的渲染缓冲，外推不足一个物理步后再执行整片约束及当前身体接触校正。`maxStretch` 提供结构边最大长度比，`constraintCount` 提供约束数。普通动作切换保留动量，跳转、换装与传送传入 `reset=true`。

接触检测覆盖顶点与被标记边的中点，使用胶囊最近点和粒子逆质量分配修正。固定步边界的胶囊端点位移提供身体法向速度，接触向布料传递法向动量，切向速度保持自由。约束正反向交替求解。`maxContactCorrection` 可限制每轮单点修正量。`resetDirections` 可提供逐点单位逃逸方向，宿主在任意动作定位前更新，使前后裁片沿一致方向离开身体。腰带固定点应位于碰撞体外，版型和碰撞体尺寸需要共同校准。

渲染宿主将结果变换回模型空间，写入 `columns × rows` 的 RGBA 浮点位置纹理 `clothSurface`。`clothPin` 为归一化的行比例、列比例与表里层标记，外层为 1，内层为 0.5，普通顶点为 0。`drape()` 读取位置，`clothNormal()` 从邻点恢复法线。工厂的第三参数为每片宽度，传入后邻点法线采样限制在裁片边界内，省略时使用环向采样。裙身表里层复用一张纹理。当前接触支持身体胶囊，自碰撞、地面与场景接触需要宿主扩展。

### 解析接触场

`capsuleRayExit(point, unitDirection, a, b, radius)` 求沿单位方向离开胶囊体的最远非负距离，包含圆柱与两端球冠。调用方对所有身体胶囊的结果取最大值，推动布面保持在身体外侧。位置、端点、半径采用同一坐标系和长度单位。

`ClothContactField` 接收按扇区排列的布面采样点、单位外向方向、灵活度和胶囊描述。每个扇区可包含多层采样，返回预分配的 `Float32Array`，每对分量为径向位移和抬升。`update(points, dt, reset)` 的时间单位为秒，接触进入立即约束，离开时解析求解临界阻尼。暂停定位、切换衣服或跳转时间时传入 `reset=true`，也可调用 `reset()`。固定采样点的灵活度为零。坐标转换和样本生成由宿主提供。

```ts
import { ClothContactField, createClothDeformationShader } from "@game-engine/web";

const capsules = [{ a: 0, b: 1, radius: 0.88 }];
const contact = new ClothContactField({
  sectors: 24, samples: garmentSamples, capsules,
  clearance: 0.055, damping: 18, liftLimit: 0.55,
});
const displacement = contact.update(localBodyPoints, frameSeconds, seeked);
const vertexSource = createClothDeformationShader({
  sectors: 24, capsules, clearance: 0.055, frameMatrix: "joints[0]",
});
```

着色器工厂包含双支撑环插值、周期风动和最终胶囊约束，用于网格和实例补笔。主顶点着色器先蒙皮，再调用 `drape(posedPosition, bindPosition)`。上传 `clothLegs` 的模型空间胶囊端点、`clothOrigin` 的绑定空间布根、`skirtField` 的每扇区四分量、`clothTime` 秒数和 `clothWind` 强度。`frameMatrix` 是布根蒙皮矩阵的 GLSL 表达式。`clothPin` 三分量分别表示灵活度、闭合布的环向相位或开放布的前后侧、闭合标记。两支撑环分别位于灵活度 0.5 和 1。所有风动之后执行最终碰撞。开放衣片使用连续支撑包络，`contactSmoothing` 控制胶囊投影外的松脱宽度，默认 0.5 个长度单位，设为零时直接使用解析射线出口。

贴身衣裤由宿主共用骨骼、体型适配和覆盖分区。斗罗展台的两套骨架调用 `ClothSurface`，SDK 同时提供布面模拟、解析接触场和对应 GLSL 工厂。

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
