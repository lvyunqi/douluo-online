# 游客测试 API

正式网页只提供账号注册和登录。测试进程可用游客快速验证入场、跨节点切换、重新入场、位置、画质和飞行。测试环境由服务端读取 `DOULUO_TEST_GUEST_TOKEN`，使用 `openssl rand -hex 16` 生成 32 位十六进制令牌。服务端和测试客户端配置同一个值。集群由权威节点校验令牌，各测试节点保持一致。环境变量留空时游客入场和游客绑定均关闭。

## 快速检查

测试客户端通过环境变量读取令牌和连接地址。默认连接本机监听器。用 `DOULUO_TEST_GUEST_KEY` 指定 64 位十六进制凭据可复用同一游客档，留空时分配新档。需要指定已配置到达点时，用 `DOULUO_TEST_GUEST_ROUTE` 传路由编号。

```sh
node apps/web/scripts/east-gate-test-guest.mjs
```

设置 `DOULUO_REALTIME_URL` 可切换 WebSocket 地址。用 `node apps/web/scripts/east-gate-realtime-smoke.mjs` 验证多人移动、飞行与更新频率。需要 Chrome 画面回归时，配置 `DOULUO_URL` 和 `DOULUO_WSS` 后运行 `node apps/web/scripts/map-online-smoke.mjs`。脚本在 Node 侧给测试连接添加令牌，浏览器页面只运行正式账号客户端。

## 协议

WebSocket 路径为 `/alpha/play`。游客测试的二进制首包为 `[15][16 字节测试令牌][32 字节游客凭据][可选 1 字节到达点]`。随后使用序列输入、延迟探测和正式地图广播。需要测试旧移动协议时，首字节用 `16`。未授权的游客连接收到 `[4, 5]` 后断开。

测试已有会话认领游客时，用 `POST /api/v1/characters/claim-guest`，提交 `name` 与原凭据的十六进制 `credential`。注册测试可把相同字段放在 `POST /api/v1/auth/register` 的 `claim` 对象中。两个入口都需要 `Authorization: Bearer <测试令牌>` 及正常的同源请求头。成功后保留角色 ID、位置和画质，原游客凭据失效。
