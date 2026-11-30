# 飞行、尾流与地形 SDK

「风谷飞行」把 Petalwake 研究里的运动、镜头和环境算法接进一个可运行的 WebGL2 场景。资产实验室的「飞行实验」入口或 `?view=flight` 按需载入实验场和 WASM。首屏资产展台无需请求它们。[研究记录与固定版本源码](petalwake-research.md)

参考实现的 MIT 许可随 SDK 分发。风谷地形、滑翔翼和建筑由本仓库的程序代码生成。[Petalwake 许可](../../LICENSE-PETALWAKE)

## 控制与开发接口

桌面用 WASD 或方向键控制，Shift 加速，空格减速，E 降落或起飞。拖动视口可以环视。手机按住左侧生成固定在落点的摇杆，右侧拖动环视，减速、加速和起降各有独立按钮。标准映射手柄使用左杆、左右扳机和 A 键。

检查器可以关闭抬头辅助、尾流和镜头运动，开启分层运动模糊，手动调整天空时间和分辨率的目标刷新率。可以暂停后重复同一组输入，再对比轨迹、净空和特效预算。

```js
await assetLab.setView("flight");
assetLab.setPlaying(false);
assetLab.resetFlight(-24, 8, 40, 0);
assetLab.setFlight({ assist: true, blur: false });
const result = assetLab.flightStep(120, { pitch: -0.73 });
console.log(result.pose, result.metrics);
```

- `flightStep(ticks, input)` 按 60 Hz 推进 0～1800 步，并暂停普通播放。`setFlightInput(input)` 为实时播放设置持续脚本输入，传 `null` 恢复手动操作。
- `flightAction()` 请求进近或起飞，返回是否接受。`resetFlight(x, y, z, yaw)` 用米和弧度重设，支持省略参数回到出生点。
- `snapshot().flight` 包含飞行状态、时钟、分辨率、地形实例、尾流截面、云烘焙进度和缓冲统计。浏览器渲染统计为当前显示帧，包含该帧执行的环境与后处理 pass。`capture()` 返回当前视口 PNG。

## Rust 运动与路径

`engine-core::flight` 提供 `Flight::step`、`FlightTuning` 和 `FlightSpace`。世界 Y 轴向上，偏航 0 指向 −Z。步长以秒计，输入归一化到 [−1, 1]。默认配置的巡航、加速、限速分别为 16、27、39 m/s，属于展台参数。输入改变目标转向和俯仰角速度，速度随俯仰和风能变化。低空松杆保持离地高度，并按前视坡度修正。俯冲辅助最多查询四档角速度，每档沿预测圆弧扫六段，再由当步扫掠处理实际接触。

`FlightHeightfield` 提供双线性地形、水面、地图边界与 AABB。地形扫掠按网格边界分段，在每段求净空二次函数的极小值，避免漏过中间的山脊。建筑按轴做线段与扩张 AABB 的交集，能够表达悬空障碍。地面使用中心线加竖向半径，建筑扩张属保守碰撞。自定义地图可通过 `FlightSpace` 接入其它地形和障碍索引。

`plan_landing` 评估进近方向对应的圆弧、直线、圆弧和末端直段，最多十二组候选。高度剖面前后传播坡度限制，利用运动内核的扫掠逐段验收。运行期间再次扫掠，障碍出现时可中止进近。确认停靠后进入停驻，下一次起飞重新交还手动控制。

`engine-flight-web` 将同一 Rust 内核编译为独立 WASM。Web SDK 的 `FlightRuntime` 管理实例、地图数据、固定步输入、停靠请求与姿态缓冲。联机游戏可由 Rust 权威服务器调用这些原语，也可以使用 WASM 做本地预测。斗罗多人试炼接入飞行时还需定义飞行权限、协议、输入确认和快照纠偏。

## Web SDK 和 Three.js 适配

重置飞行时由 Rust 在改变模拟状态前验证站位。允许相切，穿地、出界或重叠抛出 `RangeError`。超过 16 个建筑盒时，首次空间查询生成静态 BVH，后续扫掠与站位共用索引，增加障碍后重新构建。保持加速可以开始进近，释放后重新按下可取消进近。起飞沿用停靠时的风能。

| 模块 | 算法与调用 |
|---|---|
| `ChaseCamera` | 最短角指数阻尼，速度驱动跟随距离与 FOV。宿主提供遮挡查询，镜头快速避挡并平滑恢复。 |
| `DampedSpring` | 解析欠阻尼振子。以冲量驱动视觉回弹，运动碰撞仍使用权威姿态。 |
| `WakeTrail` | 固定容量 SoA 环形缓冲、按路程发射、正则化双涡核与镜像地面。XZ 哈希缩小查询范围，CPU 粒子取两处主要贡献。 |
| `InteractionTexture` | 把路径或尾流投影批量光栅化到局部窗口。双缓冲历史按整 texel 滚动，四通道分别保存两轴弯折、扰动与泡沫。材质用同一 GLSL 读取。 |
| `QuantizedHeightfield`、`TerrainLod`、`TerrainSurface` | u16 高度、四叉树 min/max、视锥裁剪和 2:1 邻块平衡。共用一个实例批次和整数纹理，网格间插值和边沿对齐在顶点着色器执行。 |
| `vegetationLod` | 稳定 rank、密度按距离的 −1.5 次幂减少，实例尺寸按 0.75 次幂补偿。展台材质在 GPU 使用同一关系。 |
| `packQuantizedMesh`、`viewQuantizedMesh`、`quantizedGeometry` | 每顶点 20 字节，另按数量选择 u16 或 u32 索引。位置使用中心与半径尺度还原。非等比块在 Three.js 适配层一次性补偿法线，每顶点额外 12 字节浮点属性，可读取已有打包数据。分级索引的累计计数可传给 `setDrawRange`。 |
| `SurfaceStock` | 有界字节网格记录初始库存、剩余数量与归一化显示值。飞行实验按实际生成的开花草株播种。粒子取走花瓣后，草材质从同一份 48 × 48 的单通道纹理读取余量。浅水发射水滴，重置试验恢复库存。 |
| `CloudAtlas` | 在限定条带数内逐帧光线步进，以多次抖动累积云层。重烘焙期间保留已完成的天空，展台负责跨图混合。 |
| `gerstnerGLSL`、`LayeredRenderer` | 可组合水波函数。可选分层合成通过世界深度重投影模糊，再绘制清晰角色与粒子。 |
| `AdaptiveResolution` | 画质档位与目标帧预算独立于模拟时钟。降档、升档使用不同阈值和驻留时间。 |

纯算法从 `@game-engine/web` 导入，Three.js 实现从 `@game-engine/web/three` 导入。场景用 `ResourceScope` 持有缓冲、材质、渲染目标和监听器，退出飞行实验时统一释放。交互纹理使用三个 RGBA8 颜色附件，桌面 256² 为 768 KiB，触屏模式 128² 为 192 KiB，皆为附件理论大小。实验场地形以 129² 的 u16 高度存储，原始数据为 33,282 字节。

## 验证与构建产物

审查回归比较零模糊强度下的颜色、暂停截图的像素与镜头、贴墙环视的位置、非法重置后的进近状态及起飞前后的风能。[复现条件](petalwake-review.md)

GitHub Actions 生成 `engine-flight-wasm` 和已包含 WASM 的 `engine-asset-lab`。用开发服务器验证时，将 `engine-flight-wasm` 中的 `engine_flight_web.wasm` 放到 `apps/asset-lab/public/engine-flight.wasm`。默认资产展台和地图实验可独立于这个文件运行。

`npm run test:flight` 对运行中的资产实验室执行 Chrome 回归，覆盖 WASM 惰性请求、定步重放、俯冲、降落再起飞、WebGL 着色器、手机触控锚点和离开视图后的清理。测试地址可用 `ASSET_LAB_URL` 指定。目标手机的 GPU 帧时、温控和飞行手感需在真机量测。
