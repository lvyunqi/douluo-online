# 高斯渲染插件

`@game-engine/render-gaussian` 是供 Three.js 0.181.x 使用的可选 WebGL2 渲染包。斗罗的雾、灯、萤火、树冠、树根、光束与角色柔性部位复用其中的实例批次、材质或高斯核。地图布局、骨骼绑定、美术配方及开发开关由游戏提供。

```ts
import { GaussianBatch } from "@game-engine/render-gaussian";

const fog = new GaussianBatch(
  [{ p: [0, 2, -8], s: [2, 0.8, 2], c: "#8fadb5", a: 0.18 }],
  { blend: "alpha" },
);
scene.add(fog.mesh);

// 每帧更新相机矩阵后、提交绘制前执行。
camera.updateMatrixWorld();
fog.update(camera, 0, elapsedSeconds);

// 场景卸载时释放该批次的独占几何和材质。
fog.dispose();
```

- `p` 与 `s` 使用局部场景单位，`s` 为三条主轴的标准差。旋转可提供 `xyzw` 四元数，批次会归一化。颜色接受 Three.js 颜色字符串。
- 椭球经透视投影雅可比得到二维协方差，使用 Cholesky 分解生成实例四边形轴。透明模式在局部视深轴明显变化时检查排序， additive 模式的属性保持原顺序。
- 中心和标准差为 Float32，四元数四分量为归一化 Int16，颜色、透明度与可选动画属性为 Uint8。`instanceBytes` 统计实例 GPU 属性字节数。
- `gaussianMaterial`、`instancedQuad`、`orientedFootprint` 与 `gaussianKernel` 可组合着色器，`gaussianWeight` 用于生成阶段的 CPU 采样。自建几何和材质由创建者释放。

当前版本支持程序化高斯的宿主内集成。训练场景导入、场景分块以及实例 LOD 仍是待实现的接口。

运行 `npm run pack:sdk` 可生成 `game-engine-render-gaussian-0.1.0.tgz`。其他 Three.js 0.181.x 项目可以通过 `npm install` 安装该文件，并使用同一个导入路径。
