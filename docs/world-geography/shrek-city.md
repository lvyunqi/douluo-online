# 史莱克城、海神湖与黄金古树

《绝世唐门》第六章把史莱克城写成有高墙的贸易大城。学院位于城市东部，海神湖为纪念唐三而建，内院位于湖心岛。第五十四章把海神阁定位在海神岛。《终极斗罗》第二百二十六章描写了环湖向外延伸的建筑、穿插在街区里的绿化和高到穿云的巨树。游戏以斗二的城、学院、湖岛关系为骨架，借用斗四的巨树尺度与环湖天际线。[《绝世唐门》第六章](https://mshxz.bookresource.qq.com/chapter/2517792/42371919/) · [第五十四章](https://mshxz.bookresource.qq.com/chapter/2517792/43381233/) · [《终极斗罗》史莱克城](https://book.qq.com/book-read/23406185/226)

《魔女之旅》伊蕾娜项目的远钟城沿主街安排连续立面，在背面留出院地，再用城墙和城台组织高差。史莱克城沿用这种组织关系，老城有露木构的高山墙，市集用暖瓦、拱形店面和遮阳篷，环湖南岸的浅石宅与学院青瓦院落朝向海神湖。参考固定于 `shoal-rat/majo-no-tabitabi` 提交 `ac4066ca8b966129f6d16bb1227847d45d320c76`。[远钟城全景](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/docs/images/preview.webp) · [街区布局](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/world/builders/mage-city.js#L1301-L1425) · [城台地形](https://github.com/shoal-rat/majo-no-tabitabi/blob/ac4066ca8b966129f6d16bb1227847d45d320c76/src/data/bellcrown.js#L74-L126)

城区约 1.52 × 0.77 千米，外城在西、南两侧延展，并沿东部城墙补齐街面。岸上 405 栋建筑中有 205 栋欧式石屋。东门出生点连到城墙北门，从北门沿主干道向南进入 128 × 112 米的史莱克广场。进广场前依次经过戴沐白与朱竹清、奥斯卡与宁荣荣、马红俊与小舞三对群像。含台座的高度约 24–28 米，大道中央留出约 29 米的连续通行空间。唐三居于广场中心，含台座高约 41 米，底座外留出环行空间。广场以浅色石板铺设，中心嵌深色圆环。[地形与街区布局](../../apps/web/src/world/planet/shrek-layout.js) · [广场与雕像坐标](../../apps/web/src/world/planet/shrek-plaza-layout.js)

外城石屋分为尖山墙住宅、台阶山墙住宅、带老虎窗的折坡排屋、带高窗的低层作坊、浅石女儿墙楼。西外城多暖瓦和山墙，南外城多灰蓝折坡屋顶和作坊，东部临学院街段多浅石楼。东街与南街共有 10 栋白色大理石楼，门口设四柱和石檐，墙面及石柱共用一张 128 × 128 的大理石纹理。屋型按地块坐标固定，并沿用街区实例化渲染。正式地图展台的 `shrek-west-houses`、`shrek-south-houses` 和 `shrek-marble-houses` 分别查看三处街景，独立资产展台的 `shrek-architecture` 可切换七处街屋样本。[建筑工厂](../../apps/web/src/world/planet/shrek-architecture.js) · [街屋展品](../../demo/apps/asset-lab/src/shrek-architecture-exhibit.ts)

海神湖的设计轴长约 740 × 508 米，海神岛约 232 × 180 米。湖面环绕整座岛，可从东岸飞抵岛上的开阔地。海神岛抬升至湖面上约 15 米，黄金古树主干从岛顶长出。

外城的街边和门前配有铸铁路灯、木条长椅、石花坛、草坛与行道树。市集用暖色花木呼应条纹遮阳篷，学院街和湖岸种植浅紫色花卉。广场两侧及四角设浅石罗马柱和盘绕的藤蔓，进广场的主轴及中央雕像周围留出通路。海神湖岸在步行段设置随坡面起伏的铁栏和石墩，岸上留有开口。街景装饰按 56 米分块合批，远处简化植物和铁艺细节，路灯沿用世界的夜间照明贴图。地图取景 `shrek-market-street`、`shrek-colonnade` 和 `sea-god-promenade` 分别查看市集街、藤柱与湖岸。独立展台使用 `?asset=shrek-decoration` 查看三处街景道具，可切换细节和路灯状态。[街区布置](../../apps/web/src/world/planet/shrek-street-decoration.js) · [湖岸和广场布置](../../apps/web/src/world/planet/shrek-landmarks-decoration.js)

学院露天训练场在海神湖东南、纪念广场西南，场地约 224 × 160 米。四座拱门接入环湖大道、外城街网和广场侧巷。场内有主擂台、四块分区练习场和连续的环场步道。16 排石看台由 12 条楼梯相连，顶部高于场地 7.84 米。扣除拱门和楼梯后，各段连续看台按每 0.55 米一席向下取整，设计容量约 12,624 席。[训练场布局](../../apps/web/src/world/planet/shrek-training-layout.js)

海神阁由东面的议事大殿和南北两座居所组成。大殿平面 41 × 28 米，中央留出贯通两扇门的走道，两侧设议席。居所共有六间带床和书桌的房间，每间从内院一侧进出。黄金古树在岛面以上约 144 米，伞冠约 281 × 247 米，伸过岛岸。低处的横枝从合抱的树干伸出，沿大殿两侧和居所后檐弯曲，气根垂在檐角外侧，门廊和庭院留出通路。[海神阁布局](../../apps/web/src/world/planet/shrek-pavilion-layout.js) · [黄金古树工厂](../../apps/web/src/world/planet/shrek-life-tree.js)

唐三石雕以 GPT 生成的单体图为输入，经 TRELLIS 重建衣甲、头发、三叉戟和披风体积。重建后以手掌的握点为基准校直戟柄，保留柄饰和三根尖齿。桌面近景为 9,170 个三角面、约 250 KB，移动近景为 4,300 个三角面、约 157 KB。远景从校直后的移动档减面得到，为 1,200 个三角面、约 18 KB，保留戟柄和尖齿轮廓。导出的原始高斯模型约有 17.7 万点，留作制作素材。[TRELLIS 生成应用](https://huggingface.co/spaces/trellis-community/TRELLIS/tree/91c1b5afbf24094b3ec7d8a27ae2e49608bd668f) · [TRELLIS 模型](https://huggingface.co/microsoft/TRELLIS-image-large/tree/25e0d31ffbebe4b5a97464dd851910efc3002d96)

戴沐白和朱竹清为本地手工雕刻。戴沐白使用白虎浮雕胸甲和长披风，朱竹清使用侧扬的长马尾、逐指弯曲的爪饰、猫面腰扣和分片衣摆。WorldForge 从雕体表面采样各向异性高斯，按各自的五官、浮雕和指爪分配点密度。两尊雕像的地图近景均由实体网格提供轮廓和投影，每尊叠加桌面 3,072 点或移动 1,152 点。拉远后关闭高斯绘制与排序，远景切换为低模。展台可单独显示人物的高斯造型，台座继续用网格渲染。宁荣荣掌托九宝琉璃塔，塔身设九道独立层檐。[雕像工厂](../../apps/web/src/world/planet/shrek-statues.js) · [高斯采样](../../apps/web/src/world/planet/shrek-sculpture-splats.js)

建筑按空间区块实例化，窗格、挂饰和海神阁陈设受距离控制。黄金古树的网格在远景、移动端近景和桌面近景分别约为 2.8 万、4.3 万和 9.5 万个三角面。近景树冠使用 1,480 个移动端高斯点或 4,200 个桌面高斯点。海神湖复用水面和反射流程，俯瞰取景跳过平面反射。雕像台座、外城建筑、海神阁墙体和地板、粗壮树根都进入碰撞烘焙。[场景工厂](../../apps/web/src/world/planet/shrek-city.js) · [高斯树冠](../../apps/web/src/world/planet/shrek-canopy.js)

地图展台的 `shrek-training-ground` 查看训练场和周边街区，`shrek-training-entry` 查看东入口。独立资产展台使用 `?asset=shrek-training-ground`，可切换桌面和移动档，读取看台容量和网格统计。两档均保留 16 排看台，石材细节和训练器材按距离显示。训练场模型远景为 10 次绘制，近景为 15 次。移动档远景约 8,700 个三角面，近景约 28,200 个。[训练场工厂](../../apps/web/src/world/planet/shrek-training-ground.js)

在正式地图展台用 `?view=assets&asset=shrek-city` 查看全景。`shrek-avenue`、`shrek-plaza` 和 `shrek-tang-san` 分别查看主干道、广场和唐三像。海神湖东岸、岛上、议事大殿和居所取景分别对应 `sea-god-lake`、`sea-god-island`、`sea-god-council` 和 `sea-god-residence`。独立资产展台的 `shrek-statues` 可以在同一机位切换「原版」和「精雕版」。戴沐白和朱竹清还支持「纯高斯（手工雕像）」，此模式每尊使用桌面 24,576 点或移动 8,192 点。唐三进入视锥后按距离加载对应 GLB，切档时先保留已经载入的模型。`shrek-life-tree` 可切换树冠画质，`shrek-pavilion` 可隐藏屋顶查看室内布局。[七怪雕像展品](../../demo/apps/asset-lab/src/shrek-statues-exhibit.ts) · [黄金古树展品](../../demo/apps/asset-lab/src/shrek-life-tree-exhibit.ts) · [海神阁展品](../../demo/apps/asset-lab/src/shrek-pavilion-exhibit.ts)
