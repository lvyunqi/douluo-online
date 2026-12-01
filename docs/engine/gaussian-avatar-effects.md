# 高斯轮廓光与残影特效备忘

## 头发虚影的成因

角色由不透明的头发网格和贴在发束表面的高斯补笔组成。补笔继承发束的骨骼权重，并用相机朝向的椭圆绘制。旧顶点着色器把补笔中心乘以模型视图矩阵，再直接把模型单位的椭圆半径加到视图坐标。正式版把高 20.4 模型单位的角色缩放为 1.94 米，导致补笔在实际画面中比预期宽约 10.5 倍。重叠的半透明发色越过发际线，形成暖色虚影。单位缩放的角色展品会掩盖这一问题。

修复让中心与椭圆半径使用相同的角色缩放。当前蒙皮变换为刚性变换，角色等比缩放，着色器读取 `length(modelViewMatrix[0].xyz)` 后再展开两个半轴。轮廓外的扩散消失，原有发束网格和局部补笔保留。 [角色补笔着色器](../../demo/apps/web/src/avatar/render.ts) · [正式版角色缩放](../../apps/web/src/traveler.js)

## 用于技能原型

要复刻旧版虚影，参考修复前 `5b5a595` 的展开方式。它在视图空间将未缩放的椭圆叠在骨骼位置上，再按 `alpha = opacity * gaussian(radius)` 衰减。角色缩放在 0.095 左右时，等效于将正常轮廓补笔放大约 10.5 倍。 [修复前的着色器](https://github.com/lvyunqi/douluo-online/blob/5b5a595/demo/apps/web/src/avatar/render.ts)

- 技能光晕可在角色之外创建独立高斯批次。中心取角色或指定骨骼的世界坐标，半径以米配置，沿轮廓或关键关节铺少量实例。需要发光时用 `add`，有色烟影用 `alpha`。两者保留深度测试，让墙体和其他不透明物体挡住效果，并保持场景深度不变。
- 移动残影可在固定时间间隔记录少量已显示的骨骼位置。已生成的中心留在采样时的世界坐标，按年龄降低透明度并回收。持续跟随角色的版本适合护体光晕，保留历史位置的版本适合冲刺残影。
- 原型先固定视角、采样时间与实例数。比较开关前后的遮挡、透明叠色及远近轮廓，并在手机上测量发射密度和持续时间带来的帧时间开销。

## 复查入口

- 正式版地图展台使用 `?view=assets&asset=gate`。暂停后设置 `yaw: 1.36 + Math.PI, pitch: 0.18, distance: 4.6`，在同一帧对比，`assetLab.setVideoSettings({ preset: "low", resolution: "100", bloom: "off" })` 可排除辉光干扰。 [东门取景点](https://douluo.mryunqi.com/?view=assets&asset=gate)
- `avatar-valley` 展品可调 `hair: "swallow"` 和 `gaussian`，用 `assetLab.inspect("avatar-valley").metrics.splats` 核对补笔是否绘制。`fx-gaussian` 展品已有透明雾与发光粒子的独立批次，可用于试验技能混合方式。 [角色展品](https://douluo.mryunqi.com/asset-lab/?asset=avatar-valley) · [高斯特效展品](https://douluo.mryunqi.com/asset-lab/?asset=fx-gaussian)

本地 Chrome WebGL 对照使用东门正面镜头、`hanfu/swallow` 和 1000 × 600 画幅。关闭辉光后，以关闭补笔的同帧为基准，RGB 通道绝对差之和达到 12 的像素从 2329 降到 7。修复后 66 个补笔实例仍参与绘制，头发外侧的暖色虚影消失。
