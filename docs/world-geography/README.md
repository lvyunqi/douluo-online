# 斗罗大陆地理图 · 城市与宗门

![绝世唐门时期的四国、城市与宗门驻地](douluo-ii-atlas.webp)

按项目提供的版图绘制，采用《绝世唐门》四国并立时期的国界。图中兼收小说后文回溯的地名和宗门驻地，适合讨论大世界布局。占领区会随剧情推进而变化。原图北端有裁切，图上没有标尺，城与城之间的像素距离只能用于排版。[作品资料](https://www.wuxiaworld.com/novel/the-unrivaled-tang-sect)

网页舆图把海岸轮廓与城市落点投影到等角立方球。拖动旋转，滚轮或双指缩放。点城市后可从舆图下方进入联机场景，东阳城另有港口入口。北缘沿裁切线外延了一段海岸，供制图闭合。地面按同一大陆轮廓流送，并在道路、城镇与海港补足可行走细节。 [在线舆图](https://douluo.mryunqi.com/planet.html) · [地图运行](map-runtime.md)

舆图展台接口为 `window.planetLab`。用 `list()` 查看地标 ID，用 `select("shrek")` 定位后调用 `step(60)` 取样。 `sample(13500, 2250)` 返回大陆投影坐标对应的单位向量、L9 分块地址和海拔。

## 城市和宗门

| 地区 | 地点 | 文本能确定的位置与关系 | 查阅章节 |
| --- | --- | --- | --- |
| 天魂、斗灵、星罗交界 | 史莱克城、史莱克学院、唐门 | 城在天魂东南，东接斗灵方向，南望星罗，星斗大森林在东南。学院坐落城东。唐门重建后也在此城，两者各有驻地。 | [斗罗大陆第一学院](https://www.wuxiaworld.com/novel/the-unrivaled-tang-sect/uts-chapter-6-1) · [中文章节](https://www.tianyabooks.com/net/douluodalu2/59390.html) · [魂导堂成型](https://www.tianyabooks.com/net/douluodalu2/59648.html) |
| 天魂 | 天斗城、唐门旧址、铁血宗 | 天斗城是天魂首都。唐雅一脉曾居城内，此处后来挂上铁血宗匾额。书中还交代这处旧址与万年前唐三的创宗原址有别。 | [唐雅返回天斗城](https://www.tianyabooks.com/net/douluodalu2/59539.html) |
| 天魂 | 昊天宗、昊天堡 | 王冬从日月东疆进入天魂，带霍雨浩前往离天斗城不远的险峰，堡在山顶。图中山峰相对首都的具体方位为绘图选位。 | [云深不知处](https://www.tianyabooks.com/net/douluodalu2/59594.html) · [两个爹？](https://www.tianyabooks.com/net/douluodalu2/59595.html) |
| 天魂 | 龙城、地龙门、天龙门 | 龙城在帝国东北部，是北部地区的大城。按南秋秋对沦陷前的回忆，地龙门占城北，天龙门在城南。 | [龙城的位置](https://www.tianyabooks.com/net/douluodalu2/59863.html) · [地龙门秘地](https://www.tianyabooks.com/net/douluodalu2/59864.html) |
| 天魂 | 本体宗 | 后文明确本体宗是天魂的护国宗门。本图将它列在说明栏，山门位置待考。 | [本体之秘](https://www.tianyabooks.com/net/douluodalu2/59926.html) |
| 斗灵 | 灵斗城 | 原著直接称为斗灵帝国首都。可以确定所属国，首都在绿色疆域中的具体位置为示意。 | [日月帝国的斩首行动](https://www.tianyabooks.com/net/douluodalu2/59969.html) |
| 星罗 | 星罗城、白虎公爵府 | 两者都在帝国中北部。公爵府在城外西北方，中文开篇和史莱克出征时各提一次五十里。 | [灵眸少年](https://www.tianyabooks.com/net/douluodalu2/59385.html) · [再述府城距离](https://www.tianyabooks.com/net/douluodalu2/59455.html) |
| 日月 | 明都、日月皇家魂导师学院、明德堂 | 首都全名日月城，通称明都。霍雨浩赴明都学习时拿到学院地图，上面把明德堂标在试验区中央。 | [全新的魂导世界](https://www.tianyabooks.com/net/douluodalu2/59553.html) |
| 日月 | 奥克城、东阳城 | 两座都是北方城镇。奥克城靠近北疆，霍雨浩从图上的奥克城往东指到东阳城。东阳城位于帝国北方偏东，距离天魂边境不到一千公里。 | [奥克城](https://www.tianyabooks.com/net/douluodalu2/59934.html) · [东阳城](https://www.tianyabooks.com/net/douluodalu2/59935.html) |
| 日月 | 圣灵教、邪魔森林 | 总部藏在邪魔森林边缘的地下。森林与总部的关系有明确描写，森林在这张参考图上的位置有待核实。 | [进入邪魔森林](https://www.tianyabooks.com/net/douluodalu2/60008.html) · [圣灵灭](https://www.tianyabooks.com/net/douluodalu2/60009.html) |

图上的圆点表示城市，双圈表示都城，菱形表示城外地标。有城内方位的宗门列在右栏。星斗大森林的位置同时参考了底图色块和史莱克学院的方位描述。地图按关系保留可辨识的邻近与方向；各地点都没有经纬度依据。

## 用于讨论世界大小的三条记录

- **近郊路程**可用星罗城到白虎公爵府作参照，中文两处写作西北五十里。Wuxiaworld 的英文开篇译成了 fifty meters，此处采用两处一致的中文里数。[中文开篇](https://www.tianyabooks.com/net/douluodalu2/59385.html) · [中文复述](https://www.tianyabooks.com/net/douluodalu2/59455.html) · [英文开篇](https://www.wuxiaworld.com/novel/the-unrivaled-tang-sect/uts-chapter-1-1)
- **城内尺度**可用星罗皇宫所在内城作参照，中文写明长 960 米、宽 750 米。这是城中一个可单独建模的地标。[星罗城描写](https://www.tianyabooks.com/net/douluodalu2/59462.html)
- **跨区距离**有东阳城至天魂边境“不到一千公里”这一上限。书中给出的是一座城到一段边境的范围，单靠它无法反推大陆宽度。游戏把本图的可见范围定为东西 96 km、南北 70 km，各城落点与实际旅行时间见尺寸表。[东阳城](https://www.tianyabooks.com/net/douluodalu2/59935.html) · [正式世界尺寸](world-scale.md)

第一部的诺丁、索托和武魂城适合另绘历史图层。尤其是索托城外的初代史莱克学院与本图的史莱克城，时间和地理背景都不同。[索托城南门出发](https://www.tianyabooks.com/net/douluodalu1/60046.html) · [初代学院村址](https://www.tianyabooks.com/net/douluodalu1/60047.html)

## 绘制依据

海岸与分区轮廓从用户提供的 637 × 358 版图提取，北部按原图截断。山川和植被用项目 GPT 图像接口生成，再按陆地和分区蒙版合成，城名与宗门用中文字体单独排版。生成的河流、山脊与植被仅供观察地貌风格。公开检索另有标注为《绝世唐门》的流传舆图，该资料页将来源写为“网络获取”。[公开舆图记录](https://xuanhuan.skin/maps/douluo2-dalu/)

<details>
<summary>地形底图的生成提示词</summary>

Landscape atlas terrain plate, edge-to-edge continental INTERIOR, true orthographic overhead shaded relief, no horizon. Entire frame filled with land right to all four edges, no sea, no shorelines, no letters, no frame, no legend, no symbols. Elegant painterly Chinese fantasy geography but grounded in realistic satellite relief and Swiss atlas hillshading: sunlit broken alpine ridgelines in the upper middle, tawny ochre uplands and jade river basins west, soft green humid plains northeast, densely wooded hills across the middle-right where the Great Star Dou Forest sits, warmer green southern plains. Sparse intricate ultramarine rivers draining through broad connected valleys, gentle rolling lowlands occupy most of the image, a few spectacular peaks. Fine-grained printed topographic watercolor on mineral paper, restrained earthy palette, rich but natural, clear at thumbnail scale. This seamless land-only art plate will be cropped with a separate exact land and ocean mask and overlaid with Chinese labels.

</details>
