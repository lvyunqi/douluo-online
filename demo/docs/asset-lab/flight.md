# 风谷飞行实验

打开[飞行展台](https://douluo.mryunqi.com/asset-lab/?view=flight)。WASD 或方向键调整航向，Shift 加速，空格减速，E 降落或起飞。手机左侧摇杆控制飞行，右侧拖动镜头。检查器可以暂停、调时间、切画质和开关辅助。

```js
await assetLab.setView("flight");
assetLab.setPlaying(false);
assetLab.resetFlight(-24, 8, 40, 0);
assetLab.setFlight({ assist: true, blur: false });
const { pose, metrics } = assetLab.flightStep(120, { pitch: -0.73 });
const png = assetLab.capture();
```

`flightStep(ticks, input)` 以 60 Hz 推进 0–1800 步，`flightAction()` 请求降落或起飞。`snapshot().flight` 返回镜头、姿态、尾流、云和渲染统计。非法出生位置抛出 `RangeError` 并保留当前状态。地图和镜头距离用米，角度用弧度。

在 `demo/` 中执行 `npm run dev:lab`，从已安装的 WorldForge SDK 准备匹配的飞行 WASM。运行中的展台可用 `ASSET_LAB_URL` 指定地址，再执行 `npm run test:flight` 检查碰撞、回放、截图及触控。[引擎接口](https://github.com/lvyunqi/WorldForge/blob/v0.1.0/docs/integration.md)
