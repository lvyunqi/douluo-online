# 斗罗大陆地图运行

[斗罗星舆图](https://douluo.mryunqi.com/planet.html)可从 12 个地标入场。四座都城已有首批街区，也可探访龙城山门、昊天堡前庭、白虎公爵府、奥克城北境仓场、东阳港和极北之地南缘。东阳城地标向西南移约 280 m，落在原舆图点旁的陆岸。到达新地点后，角色和原游客 ID 继续使用同一份 PostgreSQL 存档。

舆图使用等角立方球地址，行走场景使用大陆的米制投影。史莱克东门位于东 14,100 m、北 2,250 m，网络坐标以东门为原点，用有符号厘米传输。已有游客坐标可直接读入。舆图海岸线和地面共享大陆高程函数，东驿道接入原地图，并由 Hermite 曲线接平地形。

地面按 5,120 m 四叉树根块流送。父块保留到四个子块齐备，再一次替换。角色脚下先细化到 80 m 叶块、2 m 顶点间距，切场景首帧就优先保住落脚处，周围按距离与帧预算补齐。相邻块采样同一高度函数，沿边以裙边遮住不同 LOD 的网格误差。外部风草使用随相机移动的高度纹理，移动时重用重叠的行。树林由整数格索引播种，使用原画风的树型、材质、风动与阴影。

联机鉴权与素材加载并行。通过舆图直达或刷新续玩，首批地形始终围绕服务端确认的位置细化。展台仍按取景点直接加载。浏览器首次进入时用 Worker 烘焙原地图的高度和道路距离纹理，并存入 IndexedDB。生产构建对纹理字节计算 SHA-256，纹理内容相同的发布共用缓存。首访仍在浏览器计算，发布包只携带采样算法和结果摘要。

地图素材首屏读取 9 个仍需原网格的模型。程序化植物使用从原 GLB 提取的包围盒，首屏无需下载这些模型。划艇在首帧后补到预留位置。地图素材、导航文件和角色骨架 GLB 遇到请求停滞或暂时性错误时会重试。展台的 `snapshot().mapAssets` 可查看首屏模型数、重试次数及划艇加载结果。 [弱网加载参考](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/api/perf.md#L641-L688)

触屏设备释放 60 秒未绘制的可重建几何 GPU 缓冲。可回收几何的属性缓冲估算超过 128 MiB 时，优先检查 15 秒未绘制的网格。场景保留 CPU 几何，返回时由 Three.js 上传。展台的 `snapshot().geometryResidency` 可查看当前驻留和累计回收估算。 [手机资源回收参考](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/api/perf.md#L790-L847)

史莱克东门根据相机与镇中心的距离渐入低角度暖阳，窗灯和炊烟沿用房屋上的窗户和烟囱位置。离开区域后释放效果资源，返回时重新挂载。触屏设备减少出烟的烟囱和烟团数量。地图展台的 `setEastGateLighting()` 支持 `auto`、`day`、`dusk` 和 `off`，`snapshot().eastGateAmbience` 可查看黄昏强度、实例数和挂载状态。

十一条陆路合计 183.0 km，从史莱克东驿道接往星斗大森林，再分向各城镇和极北之地。打包前在 128 m 高程网格上用 A* 选线，绕开水域和陡坡。道路折角只有通过坡度和底土检查才切圆，沿线每隔最多 16 m 校核一次地表。成品存整数米坐标和分米高程，约 33 KB。地形按 192 m 分桶查询附近路段，用平滑权重接起路基和肩坡。地表和风草共用随相机移动的道路距离纹理，留出同一条驿道，城镇广场沿用石铺材质。旧地图的河道与小径也按线段影响半径分桶，以加快首载地形场的生成。

各地共用《魔女之旅》参考项目的建筑和市集工厂。四座都城保留各自的屋瓦和摊棚配色，路侧住宅向后让出广场，石灯、花槽、摊棚和喷泉沿广场布置。建筑和街具先量脚下高程再补地基，按 28 m 合批。手机最多保留最近两个街区的合批网格。浏览器和 Rust 从同一份街区布置生成墙体和街具的落脚碰撞。修改布置后执行 `node apps/web/scripts/bake-districts.mjs`，流水线检查结果。服务端只接受目录中的到达点。

史莱克东门从街巷方向入场，采用参考项目的石铺广场材质，街边保留草场与林地。

东阳城的港道绕下约 40 m 高的陆岸，到石砌码头和 37 m 木栈桥。甲板高程、碰撞栏杆与取景点使用同一份布局。水面、地表和风草共享随镜头移动的 576 m 采样场，港湾水深控制浅滩泡沫、折射和涌浪。岸边停靠两艘参考项目的 CC0 木舟。

昊天堡建在约 791 m 的山脊平台，西北山脉的取样峰值超过 1,400 m。从天斗上山的驿道随高程重新选线。山脊由有界旋转椭圆叠加，局部坐标里两层脊状噪声形成沟谷。椭圆包络在边缘的值与一阶导数归零，低 LOD 与近地地表采样同一高程。北部雪线随纬度过渡，舆图着色、近地岩面、草和松林共用海拔规则。

昊天飞瀑位于堡南约 270 m 的驿道旁。溪流的六个高程点同时生成水面和沟床，水幕跨过约 15 m 的落差进入潭面。溪床距离沿用地表及风草的采样场，潭水、飞瀑与水雾复用参考项目的材质，共用世界时间。飞瀑在 430 m 内加载，手机档将水雾减至九片。流水作为场景效果，潭床沿用普通地形碰撞。舆图选择昊天堡后可联机进入飞瀑潭岸，游客沿用原 ID。

极北之地的首个落脚点位于北向 32.6 km，为游戏选位。龙城连往雪原的驿道长 14.92 km。南缘约海拔 360 m，设有木屋与石墙，往北三条支脊形成约 830 m 的主峰。雪线随纬度降低，舆图、岩面、积雪和植被上限共用同一条曲线。坡脚沿用参考项目的雪松和雪岩，按地块种子布置。

## 联机移动

正式版和服务端都按 30 Hz 移动。每条输入包含两个有符号方向分量和一个 16 位序号，服务端每步最多执行一条。网络中断后若同时到达超过 12 条，丢弃最旧的排队输入。服务端约每 100 ms 发一次快照，附带模拟 tick 及收件人已处理的输入序号。客户端从确认坐标重放仍待确认的输入。建筑和码头横向碰撞读取与 Rust 相同的烘焙数据。本机显示位置由前后两个模拟点插值，校正偏差单独衰减，镜头跟随显示位置。

远端玩家使用 180–380 ms 的插值缓冲。稳定的高往返延迟维持 180 ms，收到明显晚于近期基线的快照才临时增加缓冲。没有新快照时停在最后的已确认位置。快照集中到达后沿已确认的路径追赶，播放时间最多以实际帧间隔的 1.2 倍推进，静止区间直接跳过。`eastGate.snapshot().snapshotBufferMs` 显示插值缓冲，HUD 显示 WebSocket 往返时间。

其他玩家的位置随每个显示帧更新。骨架进入镜头后才创建，每帧最多创建一个。可见角色按等待时间和距离轮流更新骨骼，单帧预算为 3–5 ms，已开始的单次求解会执行完。其他玩家的裙摆按 30 Hz、3 次约束迭代模拟，仍使用当前腿部碰撞体。开发接口 `eastGate.snapshot().peerAnimation` 可查看可见人数、累计建模数、姿态更新次数和耗时。

在仓库根目录执行 `node apps/web/scripts/peer-crowd-smoke.mjs`，可用 `DOULUO_URL` 指定测试网页。脚本在同一镜头比较单人、六人同屏和再次单人，统计帧时间及应用回包时间，并检查角色离开视野后停止更新骨骼。测试使用模拟连接。

每个连接最多同时运行一次周期存档。坐标写入 PostgreSQL 时，连接继续收输入、发快照和回复延迟探测。断线后按顺序完成周期存档与最终坐标保存。

游戏内舆图通过现有联机会话传送。服务端按地标编号校验落点，清空排队的旧移动输入，并返回坐标与移动序号。客户端收到确认后切换取景，沿用已加载的素材和全屏状态，角色坐标按联机存档流程保存。

登录和传送使用对应地标的朝向和俯角，第三人称默认跟随距离为展台取景距离的 85%。触屏右侧单指拖动视角，上滑可抬头到正上方，双指张开拉近、捏合拉远。左侧摇杆可以同时操作。桌面用拖动和滚轮调整镜头。

触屏摇杆轻推慢走，继续推高会连续加速，推到约 72% 行程后逐渐进入跑步姿势。键盘 WASD 或方向键跑步，Z 慢走。松开或回收摇杆时逐渐减速，不再使用独立快走档，也不需要先跳跃才能跑。步态按碰撞后的实际位移推进，变速时左右脚沿共享相位交替，步幅和跑姿随输入平滑混合。足部 IK 使用地形与可站立平台的高度，为支撑脚锁住世界坐标。前脚抬起时后脚承重，前脚落地后通过双脚接地阶段把重心平滑转移到前脚。跑步时膝盖抬高，躯干轻微前倾，头部保持向前，双臂放松并交替摆动。站稳后，符合高度和踏面宽度的矮台阶可以托起单侧脚掌。近处角色采样地面，远处角色沿用平面步态。

脚离地时按实际位移推进，摆脚高度采用两端斜率为零的曲线。骨盆在双脚接地前预先降低，足部求解为膝盖保留弯曲余量。展台以平地连续采样检查走跑换步时的膝角变化，并从最终骨骼矩阵读取躯干和头部朝向。

动作参考采用《伊蕾娜》项目的共享步态相位和按关节修姿思路，以及 Blender 样例中的对侧摆臂和屈肘时序。游戏沿用已有的斗罗角色网格与 Painted Valley 骨架。[伊蕾娜动作说明](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/api/animation.md) · [女主角姿态修正](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/actors/heroine-motion.js) · [Blender 步态样例](https://github.com/phiat/blender-py-animate-threejs/blob/95676869244effae5ad11216297b31fd1c259489/create_character.py#L278-L370)

手机点右侧星芒、电脑按空格跳跃。原地跳双腿对称，双臂在身前微抬。移动跳躯干前倾，双腿前后伸开，前腿的对侧手臂前摆，同侧手臂后摆。下降时双臂向两侧打开保持平衡，前脚触地后由膝盖和骨盆缓冲。落地后按摇杆当前输入继续行走或跑步，连续落地再跳仍由跳跃按钮触发。原地转身由单脚支撑，另一只脚抬起跟随身体朝向。跳跃高度由本地求解，水平移动沿用固定步预测和碰撞。服务端为每次接受的跳跃广播玩家 ID 与服务器 tick，其他玩家按快照时间轴播放。[走跑与落脚展台](https://douluo.mryunqi.com/asset-lab/?asset=avatar-valley-gait)

其他游客沿服务端 tick 播放，约留出 200 ms 缓冲。缺少下一份快照时停在最后确认位置。脚步沿实际水平位移推进，碰墙时停步，网络校正的位移不计入步幅。`eastGate.snapshot()` 返回显示位置、服务端位置、未确认命令数和步态累计距离。

## 展台及验收

视频设置随当前游客身份保存在服务器，登录时恢复。流畅、均衡和高清使用固定档位。只有「自动」根据浏览器的渲染帧间隔逐档调节，连续三个帧间隔达到 90 ms 时直接降到最低档，帧率稳定后再逐档恢复。各细项选为「自动」时采用当前档位的值，手选细项优先。网络延迟在 HUD 中显示，联机移动以 30 Hz 模拟步运行。

可用 [流畅模式](https://douluo.mryunqi.com/?quality=low) 临时选中手动低档，直到在设置中修改。用 `eastGate.snapshot()` 查看 `gpu`、`quality`、`renderSize` 和 `renderFeatures`。浏览器隐藏 GPU 信息时，`gpu.renderer` 只会显示通用名称。

- [史莱克东驿道](https://douluo.mryunqi.com/?view=assets&asset=causeway) · [星斗大森林](https://douluo.mryunqi.com/?view=assets&asset=world-forest) · [星罗城](https://douluo.mryunqi.com/?view=assets&asset=world-xingluo) · [星罗广场](https://douluo.mryunqi.com/?view=assets&asset=world-xingluo-square)
- `assetLab.select(id)` 选择取景点，`assetLab.setView({ yaw, pitch, distance })` 调整弧度和距离，`assetLab.snapshot()` 返回入场地形中心、当前位置、地理块、草木和渲染数据。用 `assetLab.probeMove` 复验跨块及墙体，`assetLab.capture()` 截图。
- `apps/web/scripts/map-smoke.mjs` 检查地形、凹坑、风草与建筑。设 `DOULUO_VERIFY_CONTINENT=1` 和 `DOULUO_VERIFY_DISTRICTS=1` 检查大陆展区。设 `DOULUO_VERIFY_TRAVEL=1` 运行 `map-online-smoke.mjs`，从两个连接验证联机位置和服务端碰撞。
- 设 `DOULUO_VERIFY_ATLAS_TRAVEL=1` 运行 `map-online-smoke.mjs`，验证全屏舆图连续传送、摇杆恢复和位置存档。
- 设 `DOULUO_VERIFY_LANDMARKS=1` 回归新地标、重复进入和街区缓存。可直接打开[白虎公爵府展台](https://douluo.mryunqi.com/?view=assets&asset=world-white-tiger)。
- 设 `DOULUO_VERIFY_ROADS=1` 检查舆图路线及[史莱克至星斗驿道展台](https://douluo.mryunqi.com/?view=assets&asset=east-trunk-road)。
- 设 `DOULUO_VERIFY_HARBOR=1` 检查东阳港道坡度、甲板落脚、栏杆与[码头展台](https://douluo.mryunqi.com/?view=assets&asset=world-dongyang-harbor)。设 `DOULUO_VERIFY_TRAVEL=dongyang-harbor` 运行联机回归，也可[直接进入东阳港](https://douluo.mryunqi.com/?region=dongyang-harbor)。
- 设 `DOULUO_VERIFY_MOUNTAINS=1` 检查峰脊高程和城堡地基，通过[昊天山道展台](https://douluo.mryunqi.com/?view=assets&asset=haotian-pass)巡看。
- 设 `DOULUO_VERIFY_CASCADE=1` 检查沟床、潭岸和水幕时钟。设 `DOULUO_VERIFY_TRAVEL=haotian-falls` 运行联机回归。[飞瀑展台](https://douluo.mryunqi.com/?view=assets&asset=haotian-falls) · [联机前往](https://douluo.mryunqi.com/?region=haotian-falls)
- 设 `DOULUO_VERIFY_NORTH=1` 检查极北雪线、驿道路基和峰脊。 [极北之地展台](https://douluo.mryunqi.com/?view=assets&asset=world-far-north) · [联机前往](https://douluo.mryunqi.com/?region=far-north)

[猎魂草场联机地形测试](https://douluo.mryunqi.com/?region=meadow&tools=terrain)可在出生点附近触发一次凹坑。服务端检验触发距离，只发 15 字节的事件 ID、厘米坐标和剩余时间。浏览器按位置和 ID 算种子，重建凹坑并在 8 秒后恢复。迟到的游客收到同一事件和剩余时间。运行 `terrain-online-smoke.mjs` 检查传播、迟到重放和恢复。

星球另一侧目前可在舆图查看。实际行走范围覆盖四国大陆投影区。地形破坏的联机触发在猎魂草场开放。真机帧率和整球旅行待验证。
