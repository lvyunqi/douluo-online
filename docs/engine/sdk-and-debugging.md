# Engine SDK 与开发调试接口

版本：0.1 · 状态：API 草案 · 日期：2026-11-30

下文区分已接入的 SDK 能力和拟议接口。正式 SDK 发布前需由斗罗 demo 与第二个独立样例验证。

## SDK 组成

| 包或接口 | 调用方 | 职责 |
|---|---|---|
| Rust `engine-core` | 游戏规则与服务端 | 定步模拟、坐标、实体、事件、物理接口和确定性工具 |
| Rust `engine-protocol` | 客户端和服务端 | 版本化消息 schema、生成类型与二进制编解码 |
| Rust `server-runtime` | 游戏宿主 | 地图 actor、命令队列、AOI、实例调度和快照生成 |
| Rust `storage-postgres` | 服务端组装层 | 账号、角色、revision、事务与数据迁移 |
| TypeScript `engine-web` | Web 游戏入口 | 画布、生命周期、资源、帧循环、输入动作、视图与网络接入 |
| TypeScript `@game-engine/render-gaussian` | Three.js 渲染器 | 可选高斯实例批次、材质、着色器片段与释放 |
| Web adapter | 渲染/设备集成 | Three.js/WebGL2、Canvas、Pointer Events、音频和浏览器缓存 |
| `engine-devtools` | 本地开发和自动化 | 场景观测、固定 seed、状态快照、录制回放和性能指标 |

游戏开发者可在不改服务器主循环的前提下注册领域规则、地图 manifest、客户端视图和设备动作映射。单人模拟、联机权威模拟和 WASM 预测通过同一套核心数据类型通信。

当前 Web SDK 已落地数学、定步、摇杆、轨道相机、帧统计、资源缓存和场景作用域。可从 CI 下载带 ESM 和类型声明的安装包。高斯批次也由斗罗 Three.js 后端通过独立包调用。使用方式见 [Web SDK](../../packages/engine-web/README.md) 和[高斯插件](../../packages/render-gaussian/README.md)。

已实现的快照入口为斗罗 `window.soulDemo.snapshot()` 和山灯的 `window.platformerDemo.snapshot()`。两者共享帧统计字段，前者另有运行后端、联机 RTT 和 WebGL2 资源计数，后者提供关卡、角色位置与收集进度。

Rust `crates/engine-core` 当前只导出可移植运动和接触原语。地图状态与玩法循环尚由 `soul-field` 持有，不能把该 crate 描述为完整模拟器 SDK。

## 初始化和生命周期草案

```ts
const runtime = await EngineRuntime.mount({
  canvas: document.querySelector("#game-canvas"),
  manifestUrl: "/games/douluo/manifest.json",
  renderer: createThreeWebGL2Adapter(),
  input: createPointerInputAdapter(),
  transport: createWebSocketAdapter("/play"),
  debug: import.meta.env.DEV ? { overlay: true, seed: 731 } : undefined,
});

await runtime.install(douluoGame);
await runtime.start();

runtime.setQuality("medium");
await runtime.release();
```

`transport`、账号和服务端描述符都是可选配置。单机游戏不安装网络层，离线资源可从本地 manifest 或嵌入式资源包加载。

挂载顺序固定为能力探测、schema 校验、资源清单解析、渲染器创建、内容块预载、游戏模块注册、网络连接和运行。任一步失败都返回带阶段与资源 ID 的可恢复错误。释放时关闭输入监听、网络任务、定时器、资源句柄、GPU 对象、Worker 与音频节点。

`runtime` 生命周期不暴露底层 WebGL 状态作为游戏规则输入。游戏订阅版本化世界事件和性能诊断。界面读取服务端确认状态，并按需显示本地预测值。

## 游戏模块契约

服务端规则以 Rust 游戏模块编译进 host。模块注册内容 schema、命令校验、固定 tick 阶段、领域事件及持久化投影。客户端模块注册视图、HUD 面板、输入动作、特效定义和资源引用。客户端攻击反馈可以预测，最终命中、掉落、成长和经济事件由服务端确认。

```rust
pub trait GameModule {
    fn descriptor(&self) -> GameDescriptor;
    fn validate_command(&self, world: &WorldView, command: &GameCommand)
        -> Result<ValidatedCommand, RuleError>;
    fn fixed_step(&self, world: &mut World, commands: &[ValidatedCommand]);
    fn project_event(&self, event: &DomainEvent) -> PersistenceEffect;
}
```

此 trait 是边界示意。生产实现还需约定资源 ID、内容版本、命令大小、事件幂等键、系统优先序与错误分类。引擎模块只暴露通用类型，魂环、魂骨、等级和货币枚举由斗罗模块拥有。

## 跨平台协议

Rust 与 TypeScript 共用一份带 schema 版本的协议定义。构建生成各语言类型、编码器、解码器和 JSON Schema。服务端握手通告协议主版本、功能能力、游戏内容版本和地图实例版本。兼容窗口内的旧字段继续解析，新增字段采用明确默认行为。

实时输入包含命令序号、客户端期望 tick、动作位、量化方向和地图实例 ID。快照包含服务器 tick、最近确认序号、实体稳定句柄、字段变化掩码和状态版本。小偏差由客户端重放未确认输入校正，大偏差由权威状态重置。空闲实体可降低同步频率，AOI 外实体不会进入快照。

HTTP 注册、登录、角色目录、内容版本与标准错误使用 OpenAPI 生成类型。WebSocket 使用同源连接和二进制消息。传输后端保留替换点，WebTransport 只有在支持率、可恢复语义和网络测试通过后才接入。

## AI 友好的开发诊断

调试接口用于固定 seed 重放、定位数值与地图错误、检查画面预算和驱动浏览器验收。输入输出采用可校验 JSON Schema。每次命令返回请求 ID、当前内容版本、地图 ID、tick 和结构化错误。

| 操作 | 读/写 | 用途 |
|---|---|---|
| `GET /dev/v1/world/snapshot` | 只读 | 返回 seed、tick、地图、实体摘要、技能/效果和碰撞统计 |
| `GET /dev/v1/metrics` | 只读 | 返回帧间隔分位数、网络 RTT、模拟 tick、AOI、实体、资源和保存队列指标 |
| `GET /dev/v1/content/inspect` | 只读 | 按稳定 ID 查询 manifest、碰撞、导航和资源引用 |
| `POST /dev/v1/scenario/step` | 测试沙盒 | 推进固定数量模拟 tick，进行确定性回放 |
| `POST /dev/v1/scenario/command` | 测试沙盒 | 执行白名单命令，如传送、生成测试目标或触发技能 |
| `POST /dev/v1/replay/export` | 只读导出 | 输出内容版本、seed、输入和事件摘要用于复现 |

浏览器侧提供同构的 `engine.debug.snapshot()`、`engine.debug.inspect(resourceId)` 和 `engine.debug.replay(recording)`。浏览器快照包含绘制后端、画布尺寸、资源内存估算、可见实体、帧时间样本与网络 RTT。

写入接口只在本机开发构建或隔离测试服注册，必须通过白名单操作、实体数上限、地图范围校验和 dry-run 参数。正式构建没有开发路由。接口不接受任意脚本、SQL、文件路径或服务端规则覆盖。自动化浏览器使用隔离账号、测试数据和标记过的测试地图。

## 观测、回放和素材室

- 每份录制固定游戏包版本、地图内容哈希、seed、协议版本、输入序号和 tick 时间线。
- 回放结果提供事件摘要与状态哈希，出现差异时显示首个实体、字段与 tick。
- 素材室加载正式 manifest、角色骨架、场景生成器和 VFX 定义，预览数据来自同一运行时模块。
- 场景检查器显示地图边界、碰撞、AOI、寻路、视线、遮挡、光向、LOD、资源块与高斯排序范围。
- 截图/性能导出注明浏览器、设备像素比、视口、画质、seed、实体数和是否使用模拟网络。
- API 文档和字段 schema 可供自动化 Agent 查询。生产账号、个人数据和凭据不进入调试样本。
