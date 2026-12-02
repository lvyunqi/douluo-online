# 斗罗联机服务多节点部署

以下以两台 Ubuntu 业务机为例。网页域名用 `game.example.com` 表示，联机 API 域名用 `api.example.com` 表示。网页由 A 提供，游戏连接可经 A 或 B 进入同一个世界。A 先启动时会先取得主节点租约，任期失效后 B 可以接管。

只部署一台机器时，保留现有 `DOULUO_DATABASE_URL` 和本机监听即可，参见[单机发布](deployment-local.md)。

| 机器 | 私网地址示例 | Rust 本机监听 | 节点互访端口 | CDN API 源站示例 |
| --- | --- | --- | --- | --- |
| A，现有业务机 | `10.20.0.11` | `127.0.0.1:7788` | `10.20.0.11:7790` | `api-origin-a.example.net` |
| B，备用业务机 | `10.20.0.12` | `127.0.0.1:7788` | `10.20.0.12:7790` | `api-origin-b.example.net` |

文中的域名、私网 IP 和 SSH 目标均为示例，部署时替换为自己的值。节点私网用 RFC 1918 IPv4 或 IPv6 ULA，可通过 WireGuard 等方式互通。两台机的公网入口都走 HTTPS，私网 `7790` 仅放行节点互访，数据库端口仅开放给实际需要访问的机器。

## 1. 准备共享 PostgreSQL

两台节点连接**同一个数据库主库中的同一个数据库**。A 和 B 可以使用不同地址连接同一实例，例如 A 用 `127.0.0.1`，B 用 A 的私网 IP。沿用线上 `douluo` 角色和数据库，数据库角色须能执行服务初始化所用的建表和表结构更新。

如果 PostgreSQL 目前只监听 A 本机，可在已有监听列表上增加 A 的私网 IP，在 `pg_hba.conf` 增加 B 的来源规则。规则按顺序匹配，把这条放在适用的拒绝规则之前。以下以数据库和角色均为 `douluo` 为例。

```conf
# postgresql.conf
listen_addresses = 'localhost,10.20.0.11'

# pg_hba.conf
host douluo douluo 10.20.0.12/32 scram-sha-256
```

修改监听地址需要重启 PostgreSQL，安排在切换窗口内。从 B 验证连通性，命令会提示输入密码，结果应显示 `transaction_read_only = off`。

```bash
psql -W -h 10.20.0.11 -p 5432 -U douluo -d douluo \
  -c 'SELECT current_database(), inet_server_addr(); SHOW transaction_read_only;'
```

Rust 客户端使用 `NoTls`。数据库端须允许来自受信私网的非 TLS 连接，跨机房链路用加密隧道承载。若 PostgreSQL 和 A 在同一台机器，B 能接管 A 的**游戏进程**故障。要覆盖 A **整机**故障，数据库也要有独立可用的主库地址，例如运行在独立机器或具备自动切换的 PostgreSQL 实例。

## 2. 在 B 安装与 A 相同的 CI 制品

现有 A 的更新继续使用[本地发布脚本](deployment-local.md)。确认 A 的服务端版本；如果需要更新 A，从本机执行 `Publish-Douluo.ps1 -Commit <完整提交 SHA> -IncludeServer`。选择 GitHub Actions 两个发布工作流都已成功的提交。选定后，B 也使用同一提交的 `demo-server-linux` 制品。

以下在本机 PowerShell 从仓库根目录执行。把示例提交替换为本次选定的提交，把 `ops@game-b` 替换为 B 的 SSH 登录地址。当前 Ubuntu CI 制品适用于 Linux x86-64，B 可用 `uname -m` 确认架构。

```powershell
$releaseCommit = 'faee41bce6c19aa83bd21d22d29b26dd81be199d'
$backupSsh = 'ops@game-b'
$stage = Join-Path 'target/cluster-stage' $releaseCommit
$run = gh run list --workflow rust-ci.yml --branch main --commit $releaseCommit --event push `
  --status success --limit 1 --json databaseId --jq '.[0].databaseId'
if ($LASTEXITCODE -ne 0 -or -not $run) { throw '没有找到该提交的成功构建' }
gh run download $run -n demo-server-linux -D $stage
if ($LASTEXITCODE -ne 0) { throw '下载服务端制品失败' }
git show "${releaseCommit}:demo/deploy/douluo-online.service" |
  Set-Content -Encoding ascii (Join-Path $stage 'douluo-online.service')
if ($LASTEXITCODE -ne 0) { throw '读取服务配置失败' }
scp (Join-Path $stage 'demo-server') (Join-Path $stage 'douluo-online.service') "${backupSsh}:"
if ($LASTEXITCODE -ne 0) { throw '上传到备用机失败' }
```

在首次部署的 B 上执行以下命令。已有部署目录的 B 沿用现有版本切换流程。下方 `release` 使用上一步提交的前十位。

```bash
root=/www/wwwroot/game/douluo-online
release=ci-world-faee41bce6
sudo install -d -m 0755 "$root/releases/$release"
sudo install -m 0755 "$HOME/demo-server" "$root/releases/$release/demo-server"
sudo install -m 0644 "$HOME/douluo-online.service" /etc/systemd/system/douluo-online.service
sudo ln -s "releases/$release" "$root/current"
sudo systemctl daemon-reload
```

此时先停在安装步骤，等第 4 步再启动 B。B 作为 API 源站时只需安装服务端。正式网页继续用 A 的 `6677`，B 的 API 回源端口是本机 `7788`。

在 A、B 分别执行 `sha256sum /www/wwwroot/game/douluo-online/current/demo-server`，确认两个 SHA-256 一致。

## 3. 配置两台机器的 Nginx

现有 Rust 服务继续监听 `127.0.0.1:7788`，本地发布脚本也通过这个地址检查进程。新增一段只监听私网 IP 的 Nginx 配置，将节点间流量转发给本机 Rust 服务。

在两台机器的 Nginx `http` 配置中各加入一次 `map` 和下方私网 `server`。B 把 `listen` 地址改为 `10.20.0.12:7790`。两台机的 `allow` 列表都保留两个节点地址。

```nginx
map $http_upgrade $douluo_ws_connection {
    default upgrade;
    ''      close;
}

server {
    listen 10.20.0.11:7790;
    allow 10.20.0.11;
    allow 10.20.0.12;
    deny all;

    location ~ ^/alpha/internal/(play|ready)$ {
        proxy_pass http://127.0.0.1:7788;
        proxy_http_version 1.1;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $douluo_ws_connection;
        proxy_read_timeout 120s;
        proxy_cache off;
    }

    location / { return 404; }
}
```

在每台机器上处理 API 源站域名的 **HTTPS server 块**中加入以下规则。A 已有 API 反代时，将这几条规则合入其配置。为 CDN 实际使用的回源域名设置匹配的 `server_name` 和证书。

```nginx
location ^~ /alpha/internal/ { return 404; }

location = /alpha/ready {
    proxy_pass http://127.0.0.1:7788;
    proxy_cache off;
}

location = /alpha/play {
    proxy_pass http://127.0.0.1:7788;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $douluo_ws_connection;
    proxy_read_timeout 120s;
    proxy_send_timeout 120s;
    proxy_buffering off;
    proxy_cache off;
}
```

每台机器验证并重载 Nginx。

```bash
sudo nginx -t && sudo systemctl reload nginx
```

私网 IP 由 VPN 提供时，确保机器重启后隧道先于 Nginx 启动。例如使用 `wg-quick@wg0.service` 时，在 `nginx.service` 的 systemd drop-in 的 `[Unit]` 段加入 `Wants=wg-quick@wg0.service` 和 `After=wg-quick@wg0.service`。

## 4. 配置环境变量并按顺序启动

在 A、B 分别编辑 `/etc/douluo-online/guest.env`。该文件由仓库的 systemd 服务读取，两台机各自保留至同一数据库的连接串。文件权限设为 `0600`，属主为 root。

```bash
sudo install -d -m 0700 /etc/douluo-online
sudo touch /etc/douluo-online/guest.env
sudo chown root:root /etc/douluo-online/guest.env
sudo chmod 0600 /etc/douluo-online/guest.env
sudoedit /etc/douluo-online/guest.env
```

用 `openssl rand -hex 32` 生成一次令牌，将整个结果写入两台机。节点名必须唯一，`PEERS` 和 `TOKEN` 在两台机上必须一致，节点目录要包含自身。目录里的地址使用 Nginx 私网监听的 **7790** 端口。

A 的配置如下。保留 A 原有数据库连接串，或者填写共享 PostgreSQL 的地址。

```ini
DOULUO_DATABASE_URL=postgresql://douluo:<URL编码后的密码>@127.0.0.1:5432/douluo
DOULUO_CLUSTER_NODE=game-a
DOULUO_CLUSTER_PEERS=game-a=10.20.0.11:7790,game-b=10.20.0.12:7790
DOULUO_CLUSTER_TOKEN=<两台相同的随机令牌>
```

B 的配置如下。若数据库位于独立实例，填写该实例的地址。

```ini
DOULUO_DATABASE_URL=postgresql://douluo:<URL编码后的密码>@10.20.0.11:5432/douluo
DOULUO_CLUSTER_NODE=game-b
DOULUO_CLUSTER_PEERS=game-a=10.20.0.11:7790,game-b=10.20.0.12:7790
DOULUO_CLUSTER_TOKEN=<两台相同的随机令牌>
```

在切换窗口先停止 A 的旧单节点进程，再以集群配置启动 A。

```bash
# A
sudo systemctl stop douluo-online.service
sudo systemctl start douluo-online.service
curl --retry 8 --retry-delay 1 --retry-connrefused --max-time 3 -fsS -o /dev/null \
  -w '%{http_code}\n' http://127.0.0.1:7788/alpha/ready
sudo journalctl -u douluo-online.service -n 30 --no-pager
```

A 返回 `200` 且日志出现 `east-gate authority node=game-a epoch=…` 后，启动 B。

```bash
# B
sudo systemctl enable --now douluo-online.service
curl --retry 8 --retry-delay 1 --retry-connrefused --max-time 3 -fsS -o /dev/null \
  -w '%{http_code}\n' http://127.0.0.1:7788/alpha/ready
curl -sS -o /dev/null -w '%{http_code}\n' \
  http://10.20.0.11:7790/alpha/internal/ready
```

B 本机 `/alpha/ready` 应返回 `200`。第二条请求未带令牌，应返回 `401`，说明 B 的请求经过私网 Nginx 到达了 A。两台都启动之后，从 A 用同样命令访问 `10.20.0.12:7790`，确认反向链路也返回 `401`。

## 5. 配置 CDN 回源

在 CDN 的 `api.example.com` 源站组加入 A 和 B 的 **HTTPS API 源站**。先逐台检查源站的证书、可用性与内部路由拦截，再启用轮询。

```bash
# 将两个域名换成实际源站域名。从可访问源站的管理机执行。
for origin in api-origin-a.example.net api-origin-b.example.net; do
  curl -fsS -o /dev/null -w "$origin %{http_code}\n" "https://$origin/alpha/ready"
  curl -sS -o /dev/null -w "$origin %{http_code}\n" "https://$origin/alpha/internal/ready"
done
```

每个源站应分别返回 `200` 和 `404`。

| CDN 项目 | 设置 |
| --- | --- |
| 源站与证书 | 两个 API 源站，回源协议 HTTPS。回源 Host 与 TLS SNI 使用源站上已配置且证书覆盖的域名。 |
| 回源策略 | 对健康源站轮询。若 CDN 支持在建连失败时换源重试，可以开启。 |
| 健康探测 | 每个源站单独探测 `GET /alpha/ready`，仅 `200` 判健康。可用较短的探测间隔，例如 5 秒、连续 2 次失败摘除，按供应商支持的设置调整。 |
| WebSocket | `/alpha/play` 开启 WebSocket 升级。源站连接确立后，直到断开都使用该入口。 |
| 缓存 | `/alpha/ready` 与 `/alpha/play` 走缓存旁路。 |
| 网页源站 | `game.example.com` 的静态资源回源 A。网页入口的 `/alpha/play` 接到同一个 API 源站组。 |

自建部署时，浏览器默认从网页域名连接 `/alpha/play`。可在 CDN 上给网页域名加一条路径回源规则，把这个路径路由到 API 源站组。完成配置后打开游戏，在浏览器开发者工具的网络面板确认 WebSocket 返回 `101` 并能正常进入游戏。

`/health` 用于进程检查。CDN 用 `/alpha/ready` 判断游戏入口是否可用。备用节点定时检查当前主节点，CDN 读取最近的一次检查结果。

## 6. 验收接管

1. 从正式网页进游戏，记下游客 ID。走到一个易辨认的位置，停留至少 3 秒让位置存档。
2. 选择维护窗口，在当前主节点执行 `sudo systemctl stop douluo-online.service`。A 先启动且未切换过时，当前主节点是 A。
3. 在备用机执行 `sudo journalctl -u douluo-online.service -n 30 --no-pager`，确认出现对应节点的 `east-gate authority` 日志，且本机 `/alpha/ready` 返回 `200`。
4. 查看 CDN 是否摘除了故障源站，确认网页自动重连后游客 ID 和存档位置符合预期。
5. 恢复停止的节点。它正常加入后，两台源站应恢复 `200`，当前主节点继续处理世界模拟。

GitHub Actions 双节点测试中，从强制终止主进程到备用节点就绪约 **4.8 秒**。生产耗时还取决于 CDN 摘除、浏览器重试和私网延迟。集群中移动位置约每 2 秒保存一次，重连恢复最近成功存档的位置。玩家在飞行中断线时恢复到起飞点，临时模拟状态随新任期重建。[流水线验收记录](https://github.com/lvyunqi/douluo-online/actions/runs/46788821157)

## 扩容与切回单节点

增加节点时，安装同一 CI 制品，配置独立节点名，将新节点加入所有机器的 `DOULUO_CLUSTER_PEERS`、私网放行名单和 CDN 源站组。在维护窗口让现有节点加载完整目录，再启动并验收新节点，最后开启其 CDN 流量。备用节点可分担公网接入并提供接管，每个世界的模拟仍由一个主节点运行。共享 PostgreSQL 故障时，集群等待它恢复。若主节点仍可续租但私网链路断开，无法联系它的入口会暂时不可用。

切回 A 单节点时按这个顺序操作。

1. 从 CDN 移除 B 等备用源站，保留 A。
2. 在每台备用节点上执行 `sudo systemctl disable --now douluo-online.service`。
3. 停止 A 上的集群进程，在 `guest.env` 中删除 `DOULUO_CLUSTER_NODE`、`DOULUO_CLUSTER_PEERS` 和 `DOULUO_CLUSTER_TOKEN` 三行，保留原数据库配置。
4. 启动 A，确认 `/alpha/ready` 返回 `200`，再从正式网页验证同 ID 进入游戏。单节点约每 10 秒保存发生变化的位置，正常退出也会保存。

## 常见问题

| 现象 | 检查 |
| --- | --- |
| 服务启动后反复退出 | 查看 `journalctl -u douluo-online.service`。检查三个集群变量是否齐全、是否包含本机节点、令牌是否为 32 至 256 位字母、数字、连字符或下划线。 |
| A 的 `/health` 为 `200`，`/alpha/ready` 持续为 `503` | 检查数据库连接串、主库可写性和角色权限。暂时没有主节点时等待租约选举结束后再查。 |
| A 就绪、B 持续为 `503` | 从 B 测试 A 的私网 IP 和 `7790`。未认证请求应返回 `401`。再核对双方的令牌、节点目录、反代规则和私网延迟。 |
| 两台源站都就绪，正式域名进不去 | 查看 CDN 源站健康、回源 Host/SNI、证书和 `/alpha/play` 的 WebSocket 配置。 |
