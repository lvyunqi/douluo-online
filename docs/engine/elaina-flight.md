# 伊蕾娜飞控研究

2026-12-01。参考《魔女之旅》2.0.1，提交 `ac4066ca8b966129f6d16bb1227847d45d320c76`，与斗罗正式地图采用的修订一致。斗罗对照版本为 `f0c9c34`，飞行展台使用 WorldForge v0.1.0。[上游仓库](https://github.com/shoal-rat/majo-no-tabitabi/tree/ac4066ca8b966129f6d16bb1227847d45d320c76) · [斗罗飞行展台](https://douluo.mryunqi.com/asset-lab/?view=flight)

建议第一段可玩航线从草甸起飞，压低高度掠过花带，连续转弯进入湖面，再拉升越过岸边的树。先让玩家关掉速度表也能感到加速、转弯和离地。易碎物随后放在同一航线旁，专门验证正撞、擦过、两人同时撞和恢复。

## 飞控与贴地

上游分别保存机头朝向 `heading`、实际航向 `course` 和倾侧角 `bank`。低速时可以小半径掉头、横移，高速时先压低一侧，再改变航迹。镜头转过来的一瞬间，原来的水平动量还在。横向输入在高速也保留少量侧移。[运动方程](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/player/broom-motion.js#L6-L35)

| 操作 | 上游实现 | 斗罗接入时要保留的体验 |
| --- | --- | --- |
| 起飞、巡航、退出 | 起飞继承 80% 水平速度，向上给初速度。基础巡航 15 m/s，加速 26 m/s，主动上下飞基础速度 9 m/s。退出还保留 55% 水平动量 | 地面奔跑、起飞和落地能连成一条轨迹 |
| 加速、收油、俯冲 | 加速量按指数渐入渐出。前进中按实测升降率交换速度，增量为 `−7.5 × riseRate / max(8, abs(speed)) × dt`。放开加速继续前推仍会滑行，松开前进才减速至悬停。耗尽魔力进入缓降，恢复超过 15 才解除 | 过山脊下坡会变快。贴着平湖一直压下降键不会平白越飞越快 |
| 转弯 | 高速偏航角速度近似 `−21 × tan(bank) / max(0.78 × cruise, abs(speed))`。实际航向追机头，追随系数从 10 降到 3.5，角度走最短弧 | 同样的倾侧角，速度越快，转弯半径越大。急转时角色、位移、镜头有可见先后 |
| 贴坡、过屋檐 | 下降且速度超过 8 m/s 时看前方 0.22 s 的地形和水面，限制下沉速度。当前点再查平台、物理支撑、上方遮挡。贴地目标间距 0.42 m，上坡用有界修正托起 | 草坡、湖面、桥面和桥洞要分别取样。相机避障与飞行器碰撞各自求解 |
| 着陆、入水 | 贴近目标高度、速度低于 5 m/s、满足下降条件时自动下帚。掠水速度至少 6 m/s、持续下降超过 0.3 s 才转入潜水 | 能掠过湖面，也能主动入水。斗罗游泳开放前，先把水面作为飞行下界 |

[起降、能量与净空判断](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/player/broom.js#L51-L205)

手机上，伊蕾娜把左摇杆的横向位移变成目标航向转速，满幅约 1.5 rad/s。右手拖动视角，骑乘时跳键变成爬升，冲刺键变成加速。斗罗已有右侧飞行按钮和锁定手势，建议保留原有位置，用左手完成日常转弯。明确区分跟随相机与自由环视，进入环视时记住航向，松手平滑回正，避免看队友一眼就撞上山。[伊蕾娜触控](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/ui/touch.js#L580-L596) · [斗罗按钮](../../apps/web/src/touch-actions.js)

## 速度在画面里怎么表现

逐帧对照花田和湖面两段官方录屏。花田段能看到扫帚通过后，镜头前还有卷起来的花瓣，远一点仍看得到两侧草倒伏的痕迹。湖面段在角色过去后还留下扩散的亮色波纹。这两种视觉反馈都有世界坐标和寿命。[花田录屏](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/images/broom-wake.gif) · [湖面录屏](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/images/swim.gif)

1. **先让镜头读出加速。** 速度权重 `drive = 0.38 × smoothstep(2,15,v) + 0.62 × smoothstep(15,26,v)`。基础视场角随它从 60° 变为 73°，加速起点另有一次衰减的约 6° 扩张。追尾距离为 `4.55 + 2.8 × drive − 0.55 × skim` 米，贴地时略靠近并把视线压低，高速时望向前方最多约 0.105 秒的路程。画面跟随倾侧的滚转限制在 ±0.12 rad。相机碰墙迅速缩近，障碍离开后较慢放远。[速度权重](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/broom-wake.js) · [追尾镜头](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/player/camera.js#L103-L184) · [地平线滚转](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/player/camera.js#L252-L261)
2. **给加速一个起点和终点。** 帚尾金线约 0.15 秒渐入、约 0.4 秒淡出，线段寿命 0.2 秒。加速、速度超过 18 m/s 且贴地权重低于 0.25 时才在前侧生成速度线。贴地时让草和飞沫承担速度反馈。声音也分层，风声随高度和速度改变，加速音只在按下时响一次。[尾灯与速度线](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/player/broom.js#L192-L215) · [环境声](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/audio/director.js#L205-L212)
3. **角色要在转弯前看路。** 坐姿、加速姿势决定骨盆和腿。上层用加速度、升降和转向驱动脊柱、肩、颈部，再用双关节 IK 把手放回握点。握点超出臂长时先减小上身扭转。布料在骑乘局部坐标中受风并避开握杆。斗罗可给飞行魂技分别配置骨盆锚点、左右手目标和帘摆范围。无握杆的飞行形态只启用平衡与迎风动作。[骑姿与接触点](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/actors/broom-pose.js) · [上身与衣摆](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/actors/flight-dynamics.js#L88-L245)
4. **高空用云层交代高度。** 晴天云底设在海拔 112 m，云厚 66 m。阴天降低云底。天空、遮挡合成和云影共用高度。上游浏览器用例分别采样云内、云顶向上和云顶回看。首批低空航线可先沿用斗罗已有天空。飞行上限开放到云层后，再核对三种视角。[云层算法](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/render/cloud-layer.js) · [上游穿云用例](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/tools/acceptance/journey-cloud-flight.mjs#L118-L138)

## 三种尾迹的算法与开销

| 尾迹 | 数据和更新方式 | 多人版取舍 |
| --- | --- | --- |
| 空气中的双涡 | 每段记录在世界坐标。上游用 48 槽环形缓存，速度权重很低或离表面超过 5 m 停止写入。已有段继续衰减，寿命 2.5 秒。每段有一对反向旋涡，地表下放一对镜像涡抵消地表法向风速，两侧因此把花瓣向外扫。转弯外侧增力。粒子记住上一帧最近的槽，长尾迹只查该槽附近和最近段。传送时清空旧段 | WorldForge 已有定容、分通道数组与空间桶的 `WakeTrail`。沿用一套尾流采样，补上转弯负载、材质和传送语义。上游草场直接读取 `sections/next/count`，SDK 不公开这些内部数据，需要按新增轨迹段适配 |
| 草地与花瓣 | 飞行路线扫成带，每个纹素记录草叶倾倒方向、压平量和花瓣损失。CPU 保存稀疏的 8×8 小块，GPU 只看随观察者滚动的窗口。手机窗口 128²，倒伏的草约 18–40 秒站起，花约 70–120 秒长回。连续扫过同一丛，第二次飞出的花瓣会减少。道路、裸地和水面不产花瓣 | 同一视野共用草地历史和实例池。优先保住近处两侧分开的草痕，设备吃紧时先减飞叶数。远处只写可见的草带。地表恢复靠时间采样 |
| 水面与飞沫 | 以帚尾下沿对动态水面的距离、相对水流速度和岸边水深驱动。间距小于 1.65 m 才可能施压。40 Hz 局部阻尼波方程形成中间波谷、外侧波峰。另一层纹理记录旧泡沫，飞沫落水再生涟漪。低档压力场 88²，无新源后仅再演化约 5 秒 | 近身湖面最多一块压力场。第一版远处飞行者只写廉价泡沫轨迹。若多人确实需要共同压出波峰，再扩展为同一窗口内的有限多源注入，按屏幕占比筛选 |

[空气尾迹与镜像涡](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/broom-air-trail.js) · [草地窗口](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/flora/wake-field.js#L30-L75) · [花瓣生成与遮罩](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/flora/slipstream.js#L203-L235) · [水压场](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/water/pressure-field.js) · [入水和飞沫](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/water/flight-wake.js#L99-L145)

## 撞到东西时实际会怎样

伊蕾娜的位置由飞控积分，Rapier 的运动学胶囊跟随角色。胶囊能推开动态物体，但水平推速通常被限制在最多 5 m/s，并随物体质量降低。物体受损用的是接触步内它自身速度的变化量。事件另带两者碰前相对速度。普通陶罐的易碎阈值约 7 m/s，超过阈值后逐次扣耐久。耐久用尽再统一移除物体、生成碎片并发出破碎事件。剧情里撞上沙耶和屋瓦是单独的过场。[跟随胶囊](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/physics/characters.js#L54-L78) · [冲击量与推速限制](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/physics/physics.js#L189-L243) · [物品耐久](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/props/prop.js#L289-L313) · [屋顶事件](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/story/episode-scenes.js#L333-L380)

用原项目的飞控、Rapier 和程序化水罐做了两组对照。地面是平的，省去剧情、渲染和法术。水罐静置两秒，两个用例分别从干净的世界开始。

| 场景 | 实际结果 |
| --- | --- |
| 从罐前 20 m、离地 0.42 m 起步，以约 26 m/s 沿罐中心线飞过 | 角色通过罐的位置。罐保持 18/18 耐久，未记录硬碰撞或破碎事件 |
| 把同款水罐中心放到地上方 12 m，自由落地 | 对地冲击读数 23.77 m/s，碰前相对速度 22.38 m/s，实际收到 1 次破碎事件 |

斗罗如果要做到“飞行正面能撞碎路边瓦罐”，建议把它写成可调的玩法规则。每个模拟步用上一位置到新位置的胶囊做连续扫掠，先按地图空间桶筛候选，再取最早命中点和法线。用法向接近速度 `max(0, −dot(v骑手 − v物体, n))` 区分擦边与正撞。这里 `n` 指向骑手。布旗走受风反馈，陶罐按材质和耐久破碎，墙体挡住并让剩余速度沿墙滑动。按地图安全标记屏蔽破坏，联机服务只裁定命中的物品、破碎版本和恢复时刻。种子取自地图版本、物品稳定 ID 和本次破碎版本，各端据此生成视觉碎片。若有掉落，服务端另行创建一次。[物品配置参考](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/props/catalog.js#L38-L50) · [对照试验](probes/majo-flight-contact.mjs)

## 对照斗罗现状与接入顺序

| 现在已有 | 接入时具体补什么 |
| --- | --- |
| 风谷展台以 60 Hz 推进 WorldForge 飞行 WASM，有俯冲拉起、贴地辅助、进近着陆、追尾相机、尾涡、地表粒子、回放 API。地图为固定高度场和碰撞盒 | 保留飞行求解和回放。v0.1.0 的公开输入只有转向、俯仰、加速和刹车，姿态里只有一个偏航。悬停，以及机头与实际航向分别变化，需要扩展可选飞行模式。SDK 也需要能导入完整的权威模拟状态，供预测回滚 |
| 正式地图已含草场、花瓣、水压与飞沫代码。地图适配器每帧向参考场景写入角色脚点，速度初值为零，没有提供骑乘状态、帚尾锚点与尾流。右侧飞行按钮只显示按压和锁定反馈 | 由同一份插值姿态适配地图表现。明确地表高度、角色中心、尾流发射点三者的距离。即使飞行魂技没有扫帚，也可用身后局部锚点采样。离地后角色 Y 要来自飞行模拟 |
| 正式联机客户端预测 X/Z 厘米位置，服务器 30 Hz 推进、房间有变更时最高 10 Hz 发布快照。现有墙体导航描述二维平面，跳跃是独立事件。现有陨坑消息只代表一个固定草甸落点 | 飞行增加 Y、速度、朝向和飞行状态。导出带底高、顶高的屋顶/桥面碰撞体，以及客户端和服务端一致的高度采样。把可破坏物列表按区块维护。旧的陨坑单事件不能承载多人同时撞碎不同物品 |

[风谷飞行实验](../../demo/docs/asset-lab/flight.md) · [WorldForge 飞行输入与地图](https://github.com/lvyunqi/WorldForge/blob/v0.1.0/packages/engine-web/src/flight-runtime.ts) · [正式地图适配](../../apps/web/src/world/majo-region.js) · [地面导航](../../apps/web/src/world/guest-navigation.js) · [客户端预测](../../apps/web/src/world/guest-motion.js) · [服务器模拟](../../crates/east-gate/src/lib.rs) · [陨坑事件](../../crates/east-gate/src/terrain.rs)

1. **风谷展台先校准操纵。** 同一条航线切换现有滑翔机和伊蕾娜式飞行。逐 tick 输出机头角、航向、倾侧、净空、速度和相机 FOV。和转弯、松加速、掠草、越岭四段录像逐项对照。练习场同时放桥面和桥洞。伊蕾娜零偏航朝 +Z，WorldForge 零偏航朝 −Z。正式地图还用 `mapPosition` 旋转并平移地面坐标。先测东西南北四个方向，再调摆幅。
2. **正式地图先接地形和联机。** 建议沿用 30 Hz 输入，一条输入在客户端和服务端各执行两个 60 Hz 模拟子步。发送量化的操纵轴、目标航向/俯仰、动作位和序号。权威快照必须足以恢复影响下一步的状态，包括角速度、实际航向、加速渐变量和能量。按 ACK 重放未确认输入，远端人物按快照插值，镜头和粒子按显示帧更新。跨区在球面局部切平面中计算，交接时变换位置、速度和朝向。已加载与待加载区共享边界高度。断线、传送和重生重建尾迹起点。
3. **接环境与易碎物。** 为本地和可见玩家分配一个共享粒子预算。位置快照驱动远端环境效果。破碎和恢复是独立、可去重的权威事件。补发活动物品版本给晚加入者。切换画质只能改变碎片数量和飞沫密度，各端对物品是否还能碰撞必须一致。
4. **验收同一条航线。** 30/60/120 Hz 显示下回放同一组 tick 输入，检查终点、净空和第一次命中。双人从相反方向撞一个罐只发一次掉落。高延迟下飞过山脊，记录预测纠正距离和画面尖峰。6 人陆续加入并在同一湖面转弯，记录客户端 p95 帧时、服务器 p95 tick 耗时、快照字节/秒与 RTT。天玑手机另测长按、摇杆回中、横屏和两人交叉飞行。以上属于正式版验收项。

## 本次验证与复现

在固定提交的独立检出中安装 lockfile 指定的依赖并运行上游 JavaScript 测试。三组全部通过。下面命令从上游检出根目录执行。

```sh
git checkout --detach ac4066ca8b966129f6d16bb1227847d45d320c76
npm ci --omit=dev --ignore-scripts
node tools/acceptance/broom-wake.mjs
node tools/acceptance/meadow-wake.mjs
node tools/acceptance/pressure-waves.mjs
```

- 飞控测试覆盖倾侧转弯、松加速滑行、俯冲换速、地表镜像涡和传送。另用基础参数 15/26 m/s，从 15 m/s 起步，加速一秒、目标偏航 0.75 rad。30/60/120 Hz 得到 23.473 / 23.431 / 23.410 m/s。60 Hz 时机头已转到 44.15°，航迹只转到 36.84°。[飞控用例](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/tools/acceptance/broom-wake.mjs)
- 草地测试覆盖草叶分向、花瓣耗减、远离再返回、恢复和路面遮罩。水面测试使用 0.76 m 帚尖净空和给定测试速度。低档在 28/34 m/s 时，沿航迹最后一个能分辨双波峰的截面分别在尾后 28/55 m。高档为 37/57 m。34 m/s 是水面压力测试输入，游戏基础加速目标是 26 m/s。[草场用例](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/tools/acceptance/meadow-wake.mjs) · [水面用例](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/tools/acceptance/pressure-waves.mjs)
- 从斗罗仓库根目录执行 `node docs/engine/probes/majo-flight-contact.mjs <上游检出目录> fly`，将最后一个参数改为 `drop` 可复现水罐对照。该试验使用原有飞行和碰撞代码，平地省去了建筑与渲染。
- 本轮核对了两段上游游戏录屏，并在 Node 下实测上述算法。穿云、斗罗角色在飞行中的观感、手机 GPU 帧时和联机表现仍待接入后的展台与真机验证。
