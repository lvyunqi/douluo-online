# Petalwake 源码研究与引擎扩展提案

引擎实现、飞行实验入口和验证方式已收录于 [飞行、尾流与地形 SDK](flight-and-wake.md)。本文保留原版源码分析与移植取舍。

记录日期为 2026-11-30。本文保存飞行控制、环境交互和资源组织的源码研究，供引擎后续逐项验证。当前完成静态源码核对，飞行手感、加载体积、帧时和手机兼容性等待实际试玩测量。

## 项目与研究版本

| 项目 | 记录 |
|---|---|
| 仓库 | `jjcm/petalwake` |
| 固定版本 | `25443cef0eba802052d9ef24c94ba3c4157b6f2e`，提交时间为 2026-11-10 UTC |
| 玩法 | 扫帚飞行、低空掠过花海和水面、屋顶降落、送货探索 |
| 技术 | Vanilla JavaScript、Three.js r187、WebGL2、自定义着色器 |
| 上游运行说明 | 桌面浏览器、Chrome 开发验证、首次载入约 95 MB，均为 README 声明 |
| 许可 | MIT，版权署名为 Copyright (c) 2026 Jacob Miller，移植代码或实质性片段时保留版权及许可文本 |

项目入口和试玩链接保存在这里，下面的源码引用均固定到研究提交。后续跟进上游时记录新增提交与差异。[项目仓库](https://github.com/jjcm/petalwake) · [在线试玩](https://petalwake.non.io/v2) · [版本说明](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/README.md) · [MIT 许可](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/LICENSE)

## 对现有引擎的补充方向

| 方向 | 上游值得提炼的实现 | 本仓库接入位置 | 研究顺序 |
|---|---|---|---|
| 追逐镜头 | 速度驱动构图、最短角插值、遮挡收近与缓慢回退、状态混合 | Web SDK 相机模块，游戏提供遮挡查询 | 第一批 |
| 局部交互场 | 同一条运动轨迹驱动草、花瓣、树、水面和粒子 | WebGL2 可选渲染模块，接现有风场和资源作用域 | 第一批 |
| 飞行控制 | 高速转弯限制、俯冲拉起、地形前视、贴地巡航 | Rust 运动核心与 Web 展台 | 第二批 |
| 自动接近与降落 | 圆弧—直线—圆弧候选、地形净空、高度剖面 | 通用路径算法，游戏配置停靠点与动作 | 第二批 |
| 植被连续 LOD | 稳定哈希筛选、密度与尺寸互补、多层交接 | 现有草花与高斯实例 LOD | 第二批 |
| 内容与预热 | 分块量化、CDLOD、天空分帧烘焙 | 内容工具和预算任务调度 | 后续按测量推进 |

现有 SDK 已提供指数衰减、smoothstep、种子视觉随机、固定步累加器、轨道相机和资源作用域。扩展时复用这些基础能力，先用追逐镜头和局部风场形成可单独验收的展台。模块现状见 [SDK 数学](../../packages/engine-web/src/math.ts)、[轨道相机](../../packages/engine-web/src/camera.ts)、[显示循环](../../packages/engine-web/src/frame-loop.ts)、[随机流](../../packages/engine-web/src/random.ts)和[资源生命周期](../../packages/engine-web/src/resources.ts)。

## 飞行控制

### 坐标、输入和速度

上游以 XZ 为水平面、Y 为高度，角度采用弧度。设偏航为 ψ、俯仰为 θ，单位前向为下式。巡航、加速、刹车目标速度分别为 33、62、13 m/s，整体限速为 8～92 m/s。这些数值用于理解上游手感，未来斗罗地图按角色尺度和可视距离调参。[方向与速度常量](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L13) · [前向计算](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L162)

```text
forward = (sin(ψ) cos(θ), sin(θ), -cos(ψ) cos(θ))
velocity = speed × forward
position += velocity × dt
```

输入先汇聚为转向、俯仰、加速和刹车。角速度通过指数阻尼跟踪输入，高速时降低最大偏航角速度，机体侧倾随转向强度平滑变化。源码中的 speedK 归一化与转弯上限如下。[转向与侧倾](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L281)

```text
blend = 1 - exp(-rate × dt)
value += (target - value) × blend
speedK = clamp((speed - 8) / (33 - 8), 0.35, 1.6)
maxTurn = 1.28 / speedK^0.42
turnRate = damp(turnRate, turnInput × maxTurn, 5.5, dt)
yaw += turnRate × dt
```

速度更新组合目标速度回归与沿朝向的重力分量。俯冲自然提速、爬升自然减速，加速另有资源消耗，低空掠行补充资源，操作反馈与场景交互相互联系。目标恒定时指数阻尼具有时间步可组合性，整个控制器的碰撞、积分和输入采样仍需要固定步验证。[速度与俯仰耦合](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L338) · [低空资源恢复](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L467)

```text
dv/dt = (targetSpeed - speed) × response - 17 × sin(pitch)
```

### 预测式俯冲拉起

最值得复用的是提前计算拉起路径。设当前俯仰 θ₀ 为负、速度 V、尝试的抬头角速度 ω，圆弧半径为 R = V / ω。源码沿当前朝向采样六个站点，将俯仰从 θ₀ 逐步推到水平。每个站点的水平前进距离和高度如下。[拉起预测与搜索](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L114)

```text
θᵢ = θ₀ × (1 - i / 6)
xᵢ = R × (sin(θᵢ) - sin(θ₀))
yᵢ = y₀ - R × (cos(θᵢ) - cos(θ₀))
sampleXZ = currentXZ + horizontalForward × xᵢ
clearanceᵢ = yᵢ - surfaceHeight(sampleXZ)
```

依次检查地形、水面和建筑屋顶净空，建筑额外检查站点中点。角速度在 0.3～4 rad/s 内做最多六次二分，优先选择较缓的可行拉起。控制阶段把预测抬头速度与玩家抬头输入合成，再对俯仰角速度做阻尼，接近水平时减弱辅助。[辅助输入合成](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L301)

迁移时把预测辅助与最终碰撞约束组合。复杂地形下，改变半径也会改变采样位置，净空可行性可能出现多个区间，二分结果需要安全扫掠复核。桥洞、屋檐和悬空平台通过多层碰撞查询提供净空，采样间隔按速度和最小障碍厚度约束。预测查询设总预算，记录每步采样数、最小净空和辅助激活原因，便于调试。

### 放手贴地与落地弹性

释放俯仰输入时保存离地高度 AGL，前视距离取 `max(speed × 0.55, 8)` 米，以前方高度差估计坡度，再叠加限幅的高度误差反馈。低空增强跟随，高空逐渐回平。这样玩家可以持续掠过起伏地形，草和水面的交互也能更稳定地保持在视野内。[地形前视与高度保持](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L315)

落地下沉采用阻尼弹簧，冲击速度给弹簧速度一个脉冲。上游使用半隐式积分，参数为固有角频率 7.2 rad/s、阻尼比 0.19。可提炼通用冲击响应，用于坐骑着陆、落脚、镜头冲击和道具摆动，并在固定步中限制冲击幅度。[近地缓冲与落地弹簧](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L355)

```text
acceleration = -ω² × offset - 2ζω × offsetVelocity
offsetVelocity += acceleration × dt
offset += offsetVelocity × dt
```

### 障碍避让与查询成本

建筑避让沿前方预测位置检查高度，以六次二分找墙面边界，并在周围十二个方向探测水平法线。碰壁后修正朝向，产生擦墙滑动。严重穿入建筑时含最多 160 次脱困步进，这个分支需要单独统计峰值查询量。上游高度查询表达每个 XZ 位置的最高表面，适合其地形与屋顶组织。[墙面查询和脱困](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/flight.js#L173)

本项目的通用运动层可保留前视避让作为可配置辅助，同时接入现有静态碰撞和未来 shape cast。地图层提供地形、高度层与障碍候选，控制器消费查询结果。助力强度、允许接近距离和地图边界由玩法包配置。

## 追逐镜头与自动降落

### 速度驱动的相机构图

相机分别平滑偏航、俯仰、侧倾、跟随距离、构图高度和 FOV。角度差通过 `atan2(sin Δ, cos Δ)` 选择最短方向，高速和加速逐渐拉远视野。前视目标与抖动在相机俯仰坐标系中组织，减轻爬升与俯冲时角色偏离画面的情况。[角度阻尼](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/camera.js#L8) · [构图更新](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/camera.js#L138)

遮挡沿目标到相机采十二点，较低障碍通过抬高镜头绕过，较高遮挡通过缩短镜头距离处理。遮挡进入快速响应，释放缓慢回退。迁移时把源码每帧增加的 `0.002` 回退项改为按秒速度，镜头半径参与扫掠，避免不同显示刷新率下回退速度差异。[遮挡策略](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/camera.js#L114)

降落后的环绕镜头与追逐镜头通过 smoothstep 权重、位置 lerp 和四元数 slerp 过渡。可复用到角色展台、对话、坐骑起降和交互动作。手机配置独立控制 FOV 扩张、侧倾和震动幅度，支持减弱镜头运动。[相机状态混合](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/camera.js#L198)

### 有曲率约束的接近路线

自动降落先生成“圆弧—直线—圆弧”的平面候选路线，组合左右转向、不同半径、制动直线距离和末端进近长度。路线末端接一条朝向固定的直线。候选按长度、过短进近、额外盘旋和坡度惩罚排序，再评估地形净空。这种结构可以借鉴 Dubins 路径的 CSC 思路，当前候选范围和评分决定实际选择。[圆弧与切线构造](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/game/approach.js#L28) · [候选生成](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/game/approach.js#L96)

高度剖面每米采样中心与两侧净空，前后传播坡度限制，再平滑高度，查询时使用 Catmull–Rom 插值。样条可能在样点之间过冲，后续实现应对插值曲线做净空复核。路径评估宜放在开始停靠或障碍版本变化时，使用候选数量和总采样长度预算。[高度剖面与评分](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/game/approach.js#L129) · [曲线求值](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/game/approach.js#L68)

降落控制分接近、落稳、下坐骑、停靠、上坐骑和起飞阶段，路径、姿态、镜头与反馈按阶段组织。通用 SDK 可以提取路径求值与状态过渡，停靠点、模型切换和动作时机留给内容层。[降落状态机](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/game/landing.js#L1)

## 共享尾流与环境交互

### 环形轨迹和正则化涡流

尾流保存 256 个截面站点，每个站点含两个反向旋转的涡核，按 SoA TypedArray 存储，以环形索引复用内存。轨迹按路程发射，间距随速度取 `clamp(speed × 0.03, 1.1, 2.6)` 米，瞬移超过 80 米时重置历史。按距离采样能稳定高速轨迹的空间连续性。[容量与存储](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/vortex.js#L23) · [发射逻辑](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/vortex.js#L183)

每个截面的局部横截面上，设相对涡核的两个坐标为 a、b，核半径为 r，旋流速度可写为下式。有限核半径限制中心速度，两个涡核使用相反符号的 k。涡强随时间衰减、核半径平方随时间扩张，再组合轴向拖曳和扰动。[CPU 风速采样](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/vortex.js#L378)

```text
v_swirl = k × (-b, a) / (a² + b² + r²)
k_next = k × exp(-dt / decayTime)
r²_next = r² + diffusionRate × dt
```

近地时加入地下镜像涡，使气流沿地面扩散，产生扫开花海、水雾卷起的形态。算法把两个涡核互相诱导的速度与镜像贡献组合，保留有组织的旋流和逐渐衰减的历史。[涡核演化与镜像](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/vortex.js#L254)

### 查询加速与多人扩展

上游在角色附近重建 96²、格宽 7 米的二维查找表，每格保存离格心最近的轨迹站点。粒子采样从这个候选开始，最多沿轨迹邻接移动十次。固定容量下，清表成本为 O(G²)，站点登记约为 O(N × 覆盖格数)，每次采样的邻接修正有明确上限。[查找表与近邻修正](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/vortex.js#L321)

自交轨迹、高低交叠和多人尾流需要保留多个候选，再按三维距离与强度筛选。未来扩展可将局部影响源放入空间桶，近处取有限个强贡献，远处合并为低频扰动。明确每个视图的源数、站点数、存活时间和采样上限，避免按玩家数量无限复制全尺寸纹理。

### 草、水和粒子读取同一份运动信息

CPU 花瓣、水花、尘土采样涡核风速，GPU 把轨迹带写入俯视速度纹理，再更新历史交互纹理。历史纹理的 RG 保存草木倾斜，B 保存扰动，A 保存泡沫新鲜度。草、花、树和水面消费同一局部空间信息，运动方向和恢复节奏自然关联。[共享场实现](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/wake.js#L1)

纹理窗口中心对齐整 texel，移动时历史按整数像素偏移，减少连续重采样造成的历史模糊。快速移动的接触点通过“前一点到后一点的线段距离”写入连续足迹，草受压与恢复使用不同指数时间常数。地图切换和大幅瞬移时清空历史，边界新进入区域初始化为空。[连续路径写入](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/wake.js#L104) · [窗口移动与衰减](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/wake.js#L132)

上游默认使用三个 1024² RGBA16F 渲染目标，分别为双缓冲历史与速度场。仅基础颜色附件就约占 24 MiB。下表由 `3 × size² × 8 bytes` 估算，实际占用还受驱动和附件配置影响。降低分辨率时需同时调整窗口范围，保留角色附近足够的空间分辨率。[目标格式与容量](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/fx/wake.js#L25)

| 尺寸 | 三张基础颜色附件估算 | extent 为 512 米时每 texel 覆盖 |
|---|---|---|
| 1024² | 24 MiB | 0.5 米 |
| 512² | 6 MiB | 1 米 |
| 256² | 1.5 MiB | 2 米 |

手机候选方案从较小局部窗口起步，探测半浮点可渲染能力，提供低精度编码或解析影响源回退。调试接口显示尺寸、覆盖米数、GPU pass 数、活跃源数和资源释放计数。GPU 纹理、材质与几何接入现有 `ResourceScope`。

### 与斗罗表现模块的组合

| 影响源 | 共用输入 | 可复用消费者 |
|---|---|---|
| 玩家走跑、坐骑落地 | 路径段、半径、速度、冲击事件 | 草倾倒、落叶、尘土、浅水痕 |
| 飞行魂兽、御空移动 | 双涡核轨迹、离地高度、衰减 | 花瓣旋流、树梢响应、雾丝、水面泡沫 |
| 风系魂技、冲击波 | 中心、方向、范围、持续时间 | 衣摆、头发、触须、植被、粒子 |
| 瀑布落点 | 固定源、流量、局部速度场 | 水雾、泡沫、岸草扰动 |

现有 `plant-wind.ts`、`secondary-motion.ts`、`water-motion.ts` 和高斯插件可以读取统一影响量。网格顶点、骨骼末端和高斯实例中心按各自 LOD 采样。碰撞与伤害由权威模拟计算，视觉风场按设备预算调节。未来 SDK 接口需写清输出是速度、加速度还是位移，约定单位与组合方式。

## 植被、地形与资源压缩

### 稳定筛选和覆盖保持

花海实例使用位置哈希生成稳定 rank，距离改变时平滑降低保留阈值。远处实例数量按 `d^-1.5` 递减，尺寸按 `d^0.75` 增大，使世界空间中密度乘单株面积近似稳定。多层 shell 交接处平滑分配份额，减少花海远景突然稀疏或明显换层。[实例筛选与尺寸补偿](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/meadow.js#L291)

```text
density(d) ∝ d^-1.5
size(d) ∝ d^0.75
density(d) × size(d)² ∝ 1
```

这是覆盖率的视觉近似。相机俯角、遮挡和透明像素填充仍影响屏幕成本，可用于草、花簇、树冠笔刷和高斯远景。稳定哈希保持候选身份，材质阈值缓变，避免每次变档重新抽样闪烁。验收同时记录实例数、透明覆盖面积和 GPU 帧时。

### CDLOD 与高度数据

地形使用四叉树选择 LOD、复用规则网格，并在顶点阶段 morph 到粗一级网格。源码给出细级可达范围与粗级 morph 起点的约束，参数为 `LEAF = 24`、`RANGE = 150`、`MORPH0 = 0.74`。这项约束随网格尺寸和选择规则一起迁移。[LOD 接缝约束](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/terrain.js#L7)

```text
RANGE + 2 × LEAF × sqrt(2) <= 2 × MORPH0 × RANGE
150 + 48 × sqrt(2) ≈ 217.88 <= 222
```

高度以 u16 文件载入，运行时展开为 CPU Float32Array 和 GPU R32F 纹理。CPU 双线性查询提供高度，有限差分提供法线，min/max 层级辅助节点裁剪。文件压缩和运行时常驻内存分别核算，4096² 的单个 Float32 高度数组约为 64 MiB。[载入与展开](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/terrain.js#L114) · [高度与法线](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/terrain.js#L167) · [min/max 层级](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/terrain.js#L226)

本项目已有有界地图与程序化山体，可以先验证块级 min/max 和共享网格的收益。远景视觉地形与服务端地图碰撞各自维护加载范围，飞行跨地图时预取前方资源并完成权威实例切换。

### 城镇量化和 LOD 打包

建筑工具把位置量化到分块中心与 extent，法线、AO、UV、颜色、材质和风权重分别打包。运行时用 TypedArray 视图直接创建 GPU 属性，以 chunk 变换恢复位置，按 LOD 的累计索引数量控制 drawRange。[打包实现](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/tools/town/assemble.py#L83) · [GPU 属性装配](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/town.js#L75)

| 属性 | 每顶点字节 |
|---|---|
| 位置 int16 × 3，加材质和风权重打包 int16 | 8 |
| 法线 int8 × 3，加 AO int8 | 4 |
| UV int16 × 2 | 4 |
| 颜色 uint8 × 4 | 4 |
| 合计 | 20 |

位置量化步长为 `extent / 32767`，单轴舍入误差上界为 `extent / (2 × 32767)`，另计元数据舍入误差。索引按顶点数量选 u16 或 u32，多个 LOD 索引拼接，逐段补齐四字节对齐。统计包体时累计顶点、索引、对齐和元数据，HTTP 编码后再记录实际传输字节。[位置和索引编码](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/tools/town/assemble.py#L85)

上游城镇索引中，三个立即加载块的原始 bytes 分别为 49,242,248、10,427,172 和 12,404,076，合计约 68.7 MiB。后续采用这种打包方法时，结合本项目首载预算按出生区、视距和运动方向流送，以实际首可玩字节评估加载方案。[城镇块索引](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/assets/town/index.json)

## 天空、水面与渲染预算

云在启动阶段用 ray marching 烘焙经纬天空纹理，按 16 条带、3 次抖动累积拆帧处理，结束后释放累积目标，保留最终纹理。适合提炼成带进度的预算任务调度。接入现有昼夜时钟时，云形、太阳方向或天气版本变化触发分区重烘焙，以双缓冲平滑切换结果。[分帧天空烘焙](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/clouds.js#L17) · [条带执行和释放](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/clouds.js#L70)

海面结合 Gerstner 波、相机中心径向网格、浅水折射、岸线泡沫、焦散和反射，并读取共享尾流场。平面反射增加场景渲染次数，未来按视角、可见水面面积和质量档位控制，静态天空反射可跨帧复用。现有溪流、瀑布模块可先接共享扰动和泡沫历史。[水面实现](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/world/water.js)

上游后处理先渲染世界 HDR/MSAA，再做相机运动模糊，随后绘制清晰的骑手和粒子，最后组合 bloom、god rays 与 tonemap。模糊层回写世界深度，保持清晰层的遮挡。可为引擎提供分层后处理参考，质量档位分别控制全屏 pass、分辨率和 MSAA。[渲染顺序与深度](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/core/pipeline.js#L1)

自适应分辨率使用 1、0.85、0.72、0.6、0.5 五档，累计 1.5 秒窗口，降档和升档使用不同阈值，并设置驻留时间。上游阈值围绕 48/58 FPS，接入引擎时改用设备目标帧时和持续负载判定，渲染跟随显示刷新率。输入、模拟和网络调度保持各自时间域。[分辨率滞回控制](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/main.js#L203)

## SDK 提取与多人适配提案

下列契约用于后续实现评审，参数范围和性能预算等待展台测量。优先把纯数学和状态更新放进现有包，Three.js 资源单独接浏览器适配层，两个实际调用场景验证后再稳定公开 API。

| 能力 | 输入与单位 | 输出与边界 | 复用基础 |
|---|---|---|---|
| 飞行控制 | 固定步秒数、归一化输入、状态、地形与碰撞查询 | 米、米/秒、弧度，返回接触与起降事件，查询次数有上限 | `engine-core` 运动原语、现有模拟协议 |
| 追逐相机 | 插值后的目标姿态、米/秒速度、实际显示 dt、遮挡查询 | 位置、四元数、FOV，配置独立平滑率 | `camera.ts`、`math.ts` |
| 局部影响源 | 路径段、方向、米制半径、秒制寿命、明确物理量的强度 | CPU 采样或 GPU 场视图，容量和叠加规则可配置 | `random.ts`、现有风场与高斯实例 |
| 交互历史纹理 | 影响源列表、窗口中心、像素尺寸、覆盖米数 | 纹理与世界到 UV 变换，重置和释放可观测 | `ResourceScope`、渲染质量档位 |
| 接近路径 | 起终点姿态、转弯半径、坡度与净空限制 | 按弧长查询的位置、切向、曲率，失败时返回原因 | 数学模块与地图查询适配 |
| 渐进烘焙 | 任务版本、分块进度、每帧时间预算 | 可用结果、进度、取消与释放 | 资源缓存、场景作用域、诊断统计 |

上游主循环每帧只执行一次变步模拟，并把 dt 截到 0.05 秒。迁移到多人项目时使用现有固定步累加器推进控制和碰撞，渲染消费插值姿态。长帧通过有限补步与状态恢复处理，回放输入带 tick 序号。服务端验证飞行能力、速度、资源和碰撞结果，本地预测后按确认输入重放，远端按快照插值。[上游主循环](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/main.js#L223) · [本项目固定步实现](../../packages/engine-web/src/fixed-step.ts)

网络同步优先传递控制与权威姿态，加速、触地和起飞作为事件驱动本机表现。远端视觉轨迹从插值位置生成，纠偏和传送达到阈值时重置尾流历史。视觉随机使用已有种子随机流。风系魂技影响战斗时同步权威范围与命中事件，客户端按效果配置重建草、水、衣摆和粒子扰动。

手机继续使用本项目触点归属和浮动摇杆。飞行模式映射转向与俯仰，提供加速、刹车与降落操作，镜头交给独立触点，处理丢失焦点和 pointercancel。上游输入覆盖键鼠与手柄，可研究死区和回正曲线。[上游输入](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/player/input.js)

当前本项目使用 Three.js 0.181，上游使用 r187，着色器、深度约定、渲染目标能力和资源释放需要逐项适配。资产展台通过现有 API 风格提供可脚本设置的输入、镜头、地形种子、风场强度和质量档位，返回可序列化快照。上游 `game.sim` 和 `game.shot` 提供固定输入推进与截图入口，可作为调试能力的参考。[脚本模拟入口](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/src/main.js#L462)

## 后续研究与验收清单

| 场景 | 需要记录的结果 |
|---|---|
| 平地直飞、俯冲拉起、连续转弯 | 30/60/120 Hz 显示下固定输入回放的最终状态、轨迹、辅助介入时刻和净空 |
| 山脊、薄墙、屋顶、桥洞 | 扫掠命中、路径拒绝原因、查询次数 P95 与最坏单步耗时 |
| 遮挡镜头、起降镜头交接 | 遮挡进入/退出轨迹、回退时间、穿墙次数和角色构图 |
| 两条轨迹交叉、多人同时掠行 | 场查询误差、候选丢弃、源数上限和帧时增长 |
| 草、水、花瓣和高斯表现共用风场 | 方向一致性、轨迹连续性、窗口滚动边界和恢复时间 |
| 植被 LOD 交界与快速转镜头 | 稳定实例身份、画面跳变、透明覆盖和 GPU 帧时 |
| 冷启动、跨区预取、后台恢复 | 首可玩字节与耗时、常驻内存、纹理峰值和任务取消情况 |
| 手机持续运行与高刷新显示 | CPU/GPU 帧时、帧间隔 P50/P95/P99、质量驻留、触控冲突与持续负载 |
| 进入/退出展台和切换地图 | 几何、纹理、材质、影响源与缓存计数是否回到预期基线 |

下一轮先实际体验原版飞行，记录巡航、贴地、拉起和镜头过渡的操作序列，再在展台做最小追逐镜头与草水交互样例。后续实现沿用仓库构建验证约定，性能结论附设备、分辨率、种子、源数和测量方法。源码研究记录于此，验收结果随对应实现补充。
