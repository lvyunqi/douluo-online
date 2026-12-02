# 斗罗大陆在线 RPG

打开[史莱克东门联机预览](https://douluo.mryunqi.com/)会自动创建游客，角色头顶显示随机八位 ID。同一浏览器下次进入时继续使用原角色。移动和游客服务见 [apps/web](apps/web/) 与 [crates/east-gate](crates/east-gate/)，设计文档在 `docs/`。[东门资产展台](https://douluo.mryunqi.com/?view=assets)

- [首批开发计划 · 史莱克东门猎魂路](docs/first-playable.md) · [正式版总体设计](docs/game-design.md) · [角色与魂骨成长](docs/character-growth-and-balance.md) · [NPC 与任务](docs/npcs-quests-dialogue.md)
- [在线斗罗星舆图](https://douluo.mryunqi.com/planet.html) · [斗罗大陆地理图 · 城市与宗门](docs/world-geography/README.md) · [斗罗星尺寸、城市间距与首区范围](docs/world-geography/world-scale.md)
- [地图实现、展台与回归](docs/world-geography/map-runtime.md)
- [试玩源码与启动方法](demo/README.md) · [星斗林驿单人试玩](https://douluo.mryunqi.com/?mode=training) · [在线资产实验室](https://douluo.mryunqi.com/asset-lab/)
- [WorldForge 引擎](https://github.com/lvyunqi/WorldForge) · [图像生成](docs/image-generation.md)
- [伊蕾娜飞控研究 · 操纵、尾迹与碰撞](docs/engine/elaina-flight.md) · [高斯轮廓光与残影特效备忘](docs/engine/gaussian-avatar-effects.md)
- [正式地图飞行 · 键鼠、触屏和展台](docs/engine/world-flight.md)
- [联机服务 · 单节点与集群接管](docs/world-cluster.md)

东门的 Rust 服务从环境变量 `DOULUO_DATABASE_URL` 读取 PostgreSQL 连接串。业务机由 systemd 加载 `/etc/douluo-online/guest.env`，文件仅 root 可读。游客凭据保存在当前浏览器的网站数据中，清除后再次进入会获得新的 ID。位置存档周期随部署模式调整。

## English

The Douluo Online design lives in `docs/`. The existing trial, asset lab and flight experiment live in the standalone [demo workspace](demo/README.md), which uses WorldForge.
