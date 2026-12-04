# 斗罗大陆在线 RPG

访问已部署游戏的根路径 `/` 注册或登录。每个账号可创建一个角色，角色头顶显示建角时填写的名字。同一浏览器保留登录，换设备登录同一账号可继续游玩。东门资产展台入口为 `/?view=assets`。网页和联机服务见 [apps/web](apps/web/) 与 [crates/east-gate](crates/east-gate/)。

- [MB-Lab 女体与 Motion Room 移动动作](docs/mblab-motion-room.md)
- [注册登录、角色档案与战斗属性](docs/accounts-and-character-profile.md) · [武魂觉醒与角色成长实现](docs/character-progression.md) · [觉醒概率](docs/randomness-and-awakening.md) · [游客测试 API](docs/guest-test-api.md) · [首批开发计划 · 战斗与魂技](docs/first-playable.md) · [正式版总体设计](docs/game-design.md) · [角色与魂骨成长](docs/character-growth-and-balance.md) · [开放世界任务、城市出生与固定 NPC](docs/npcs-quests-dialogue.md)
- 斗罗星舆图（`/planet.html`） · [斗罗大陆地理图 · 城市与宗门](docs/world-geography/README.md) · [斗罗星尺寸、城市间距与首区范围](docs/world-geography/world-scale.md)
- [地图实现、展台与回归](docs/world-geography/map-runtime.md) · [史莱克城、海神湖与黄金古树](docs/world-geography/shrek-city.md)
- [单人试玩源码与启动方法](demo/README.md) · 资产实验室（`/asset-lab/`）
- [服务端 GM 工作台](docs/gm-workbench.md)
- [WorldForge 引擎](https://github.com/lvyunqi/WorldForge) · [图像生成](docs/image-generation.md)
- [伊蕾娜飞控研究 · 操纵、尾迹与碰撞](docs/engine/elaina-flight.md) · [高斯轮廓光与残影特效备忘](docs/engine/gaussian-avatar-effects.md)
- [原著魂兽 · 高斯模型与资产实验室](docs/engine/soul-beasts.md) · [疾风狼设计稿](docs/魂兽文案/疾风狼.md)
- [正式地图飞行 · 键鼠、触屏和展台](docs/engine/world-flight.md)
- [伊蕾娜步行动作组合与来源](docs/character-movement-animation.md)
- [联机服务 · 多节点部署教程](docs/world-cluster.md)

东门的 Rust 服务从环境变量 `DOULUO_DATABASE_URL` 读取 PostgreSQL 连接串。业务机由 systemd 加载 `/etc/douluo-online/guest.env`，文件仅 root 可读。位置存档周期随部署模式调整。

## English

The Douluo Online design lives in `docs/`. The existing trial, asset lab and flight experiment live in the standalone [demo workspace](demo/README.md), which uses WorldForge.
