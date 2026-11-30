# 公开资料与设定核对

记录本设计使用的公开资料、事实范围和后续核对办法。设计文档只归纳题材级机制，不复制原著段落、动画分镜、角色立绘、音乐或游戏脚本。

## 已核对的公开信息

- 2026-11-30 核对 Petalwake 提交 `25443cef0eba802052d9ef24c94ba3c4157b6f2e` 的 README、MIT 许可及飞行、相机、降落、尾流、植被、地形、城镇打包和渲染源码。上游采用 Three.js r187 / WebGL2，README 声明桌面浏览器首次加载约 95 MB。算法分析与本项目 SDK 复用提案见 [Petalwake 研究记录](engine/petalwake-research.md)，手感和性能等待试玩测量。移植代码或实质性片段时保留 Copyright (c) 2026 Jacob Miller 与 MIT 许可文本。[固定版本](https://github.com/jjcm/petalwake/tree/25443cef0eba802052d9ef24c94ba3c4157b6f2e) · [README](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/README.md) · [LICENSE](https://github.com/jjcm/petalwake/blob/25443cef0eba802052d9ef24c94ba3c4157b6f2e/LICENSE)
- Pixelfx 版本 `5294518` 提供 244 个像素特效。源码采用 MIT，NOTICE 列出来自 Sprite Fusion 和 Hollow Crown 的改编来源，并注明展示站字体 Patch Pixel 的独立条款。本次核对了 skill 文件，实际导出符文环图集并通过上游效果检查。[Pixelfx 源码](https://github.com/patch-gg/pixelfx/tree/5294518ce7c72e48b6100a744596e0acf57f2826) · [许可证](https://github.com/patch-gg/pixelfx/blob/5294518ce7c72e48b6100a744596e0acf57f2826/LICENSE) · [NOTICE](https://github.com/patch-gg/pixelfx/blob/5294518ce7c72e48b6100a744596e0acf57f2826/NOTICE.md)
- Sprite Fusion 的特效库 FAQ 明示 25 个效果采用 MIT，可修改并用于商业游戏。Impact 下载包内为 TypeScript 源文件。项目可以复用这些效果并保留许可文本。[特效库与 FAQ](https://www.spritefusion.com/pixel-art-vfx) · [Impact 下载入口](https://www.spritefusion.com/pixel-art-vfx/impact)
- [Ink Studio 主仓库](https://github.com/siliconjungle/shapeshift-labs-ink-studio)及其[程序化场景文档](https://github.com/siliconjungle/shapeshift-labs-ink-studio/blob/main/docs/procedural.md)、[浏览器渲染文档](https://github.com/siliconjungle/shapeshift-labs-ink-studio/blob/main/docs/browser-renderer.md)、[Gaussian glTF 文档](https://github.com/siliconjungle/shapeshift-labs-ink-studio/blob/main/docs/gaussian-gltf.md)和[压缩场景文档](https://github.com/siliconjungle/shapeshift-labs-ink-studio/blob/main/docs/compressed-scenery.md)用于研究程序化环境、稳定对象 ID、浏览器高斯泼溅和资源压缩。它们是技术参考，不代表斗罗项目自动取得其中第三方素材的再分发权。

- 维基百科中文条目将《斗罗大陆》列为唐家三少于 2008—2009 年在起点中文网发表的网络小说，并列出系列作品与改编。该页面可访问，但属于二手资料。来源：[维基百科《斗罗大陆》](https://zh.wikipedia.org/wiki/%E6%96%97%E7%BD%97%E5%A4%A7%E9%99%86)。
- 条目列出的起点中文网首作书目链接为 [起点中文网作品页](https://book.qidian.com/info/1115277/)。本次自动请求触发站点反爬响应，未能读取作品页正文，因此这里不把未经该页面确认的细分设定当作已核实事实。
- 项目发起人于 2026-11-29 提供了完整等级表、十级魂环突破机制和常见/特殊魂环配色。它们是本项目当前采用的设计基线，记录于 [等级成长与魂环视觉设计](progression-and-soul-rings.md)，不等同于已经逐条从原著或动画正典核验。
- 项目发起人于 2026-11-29 补充先天魂力、武魂分类、魂技、魂骨和武魂真身规则。它们作为可配置原型设定记录于 [武魂、魂技、魂骨与武魂真身设计](martial-souls-skills-and-bones.md)，概率、倍率和时长保留核验状态。
- 项目发起人于 2026-11-29 补充随机觉醒、死亡后 60 秒救援、道具或魂技复活、尸体掉落与拾取、整图安全地图和货币经济资料。对应玩法方案记录于 [随机系统与武魂觉醒概率](randomness-and-awakening.md) 和 [死亡、地图规则、交易与经济设计](death-trade-and-economy.md)。货币换算、物价、津贴和拾取参数属于项目输入或原型值，尚未逐条由原著、动画或官方授权资料核验。
- 项目发起人于 2026-11-29 补充固定位置 NPC 可提供对话剧情、任务触发和部分物品交易。该要求的服务端交互、任务进度、内容结构和 AI 验收见 [固定 NPC、任务与对话剧情设计](npcs-quests-dialogue.md)，并与既有玩家交易及经济账本复用。
- 项目发起人于 2026-11-29 要求统筹设定并重点细化角色数值与魂骨成长。首轮可模拟的等级、属性、伤害、魂环倍率和魂骨精炼/进化值集中记录在 [角色成长与战斗数值总案](character-growth-and-balance.md)。这些游戏平衡参数为本项目原创提案，不是经过原著或官方资料验证的数值。

## 武魂与魂骨规则检索记录

- [先天魂力与魂骨检索](https://www.google.com/search?q=%E6%96%97%E7%BD%97%E5%A4%A7%E9%99%86+%E5%85%88%E5%A4%A9%E6%BB%A1%E9%AD%82%E5%8A%9B+10%E7%BA%A7+20%E7%BA%A7+%E5%85%AD%E7%BF%BC%E5%A4%A9%E4%BD%BF+%E9%AD%82%E9%AA%A8+%E5%8D%81%E4%B8%87%E5%B9%B4%E5%BF%85%E6%8E%89)的搜索结果中，百度百科与搜狐等二手页面提及六翼天使先天魂力 20 级。该结果支持把它作为可配置特例，仍不替代原著或官方授权资料。
- [第七魂技和真身副作用检索](https://www.google.com/search?q=%E6%96%97%E7%BD%97%E5%A4%A7%E9%99%86+%E7%AC%AC%E4%B8%83%E9%AD%82%E6%8A%80+%E6%AD%A6%E9%AD%82%E7%9C%9F%E8%BA%AB+%E6%8C%81%E7%BB%AD%E6%97%B6%E9%97%B4+%E8%99%9A%E5%BC%B1%E6%9C%9F+%E9%AD%82%E9%AA%A8+%E6%8E%89%E7%8E%87)的结果支持“第七魂技为武魂真身”的常见说法。二手摘要未显示统一固定持续时间，真身百分比、30 分钟时长和七天虚弱期按玩法参数处理。
- 搜索结果出现十万年魂环可提供两个魂技的二手说明，也出现“九个魂技”上限的常见规则。游戏原型将魂环数、可选技能定义和同时装备的主动栏位拆分，以兼容两种说法。最终设定仍须按授权内容版本核对。
- 魂骨检索结果提到魂骨具有成长性，但本轮没有找到能确认“千分之一以下掉率”“十万年魂兽必掉”或“外附魂骨低于万分之一”的官方原始依据。以上数值保留为项目掉落配置候选。

## 魂环图像检索记录

- 2026-11-29 搜索了[《斗罗大陆》魂环色彩动画图片](https://www.google.com/search?tbm=isch&q=%E6%96%97%E7%BD%97%E5%A4%A7%E9%99%86+%E9%AD%82%E7%8E%AF+%E8%89%B2%E5%BD%A9+%E5%8A%A8%E7%94%BB)。结果混有动画片段、用户视频和第三方手游宣传图。图片可提供环形构图和亮度层次的观察样本，不能作为权利归属或年限色彩关系的权威证据。
- 搜索[40 万至 90 万年魂环配色](https://www.google.com/search?q=%E3%80%8A%E6%96%97%E7%BD%97%E5%A4%A7%E9%99%86%E3%80%8B+40%E4%B8%87%E5%B9%B4+50%E4%B8%87%E5%B9%B4+70%E4%B8%87%E5%B9%B4+90%E4%B8%87%E5%B9%B4+%E9%AD%82%E7%8E%AF+%E9%A2%9C%E8%89%B2) 时，结果主要来自非官方盘点、搜索摘要和不同作品版本。没有取得能核对上述四个年份与颜色一一对应关系的官方原始页面。
- 本轮图像检索观察到的通用构图线索包括椭圆轨道、环带内外缘、高亮核心和短促的流动纹理。它们已抽象为原创程序材质设计，不直接使用搜索图片或动画截图作为游戏贴图。

## 题材机制提炼

本项目将以下内容当作玩法原型的题材抽象，而非最终正典设定表：

- 角色通过独特的武魂能力形成战斗风格。
- 魂兽狩猎与魂环成长把探索、战斗、能力解锁连接起来。
- 魂力阶段、技能组合、装备和团队协作提供多条成长轴。
- 学院、宗门、试炼、秘境与强敌适合组织多人目标和章节节奏。
- 多种魂兽生态、栖息地与天气条件可以形成差异化地图遭遇。

名字、角色关系、原著地点、魂环颜色与年限的具体对应、技能描述、势力标记、剧情事件及任何改编专属内容，都须由授权设定资料确认后再进入正式内容库。项目发起人提供的等级与配色暂用于可替换的原型配置。

## 权利与内容生产

若计划对外发布以《斗罗大陆》为名的衍生游戏，应在内容制作和发行前确认权利授权范围。原型期可使用原创占位角色、地图、名称、图形和音乐，并把题材机制存入可替换的数据包。这样玩法代码与未来获准使用的内容不会相互绑定。

## 参考资料使用日期

题材资料与早期技术来源核对日期为 2026-11-29，Petalwake 源码核对日期为 2026-11-30。网络页面可能更新，引用代码时按记录的固定提交追溯。
