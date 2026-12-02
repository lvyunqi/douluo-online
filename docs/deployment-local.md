# 斗罗地图发布

本仓库的斗罗服务使用独立的本地发布脚本。发布目标取自本地加密凭据配套的配置，部署目录为 `/www/wwwroot/game/douluo-online`，服务名为 `douluo-online.service`。它不读取或改写数据库配置，不在本地构建 Rust。游戏入口是域名根路径。

## 首次配置

如果 Douluo 与 AcmeCore 使用同一台主机和 SSH 账户，从 AcmeCore 当前用户凭据初始化独立的 Douluo DPAPI 凭据和主机密钥固定值：

```powershell
& .\scripts\Initialize-DouluoServerCredential.ps1 -ReuseAcmeCoreCredential
```

首次配置也可从主机备注初始化，脚本只接受主机记录并校验本机 `known_hosts` 中已有的密钥：

```powershell
& .\scripts\Initialize-DouluoServerCredential.ps1 `
  -SourceFile "$env:USERPROFILE\Desktop\测试部署环境.txt"
```

凭据仅保存在当前 Windows 用户的 DPAPI 文件中，目录 ACL 只允许当前用户和 SYSTEM 访问。密码不会写入仓库、命令参数、日志或项目文档。

已有的美国业务机使用 `%USERPROFILE%\.codex\douluo-server`。国内业务机的 `profile.json`、`credential.xml` 和 `known_hosts` 放在该目录的 `domestic` 子目录内。登记国内配置后，发布和状态检查默认使用国内节点。可用 `-Target domestic` 或 `-Target us` 明确选择。

## 常用操作

```powershell
# 查看当前版本、systemd 和 6677/7788 健康状态
& .\scripts\Invoke-DouluoServer.ps1 -Action status

# 查看备用节点
& .\scripts\Invoke-DouluoServer.ps1 -Action status -Target us

# 下载当前提交的 GitHub Actions 网页产物并发布
& .\Publish-Douluo.ps1

# 同步发布对应提交的 Linux 服务端
& .\Publish-Douluo.ps1 -IncludeServer

# 查看版本目录和当前指向
& .\scripts\Invoke-DouluoServer.ps1 -Action inventory

# 明确指定一个旧版本回滚
& .\scripts\Invoke-DouluoServer.ps1 -Action rollback -TargetRelease <release-id>
```

如果当前提交只改了文档，发布时用 `-Commit <SHA>` 指定最近一次生成所需 CI 制品的提交。

发布过程先上传到隐藏暂存目录，再解包到 `releases/<release-id>`。网页资源放在版本目录的 `dist/`，域名根路径直接打开游戏，`/alpha/` 保留兼容入口，`/asset-lab/` 提供资产预览平台。资产实验室与游戏网页一同构建和发布。网页单独更新时沿用当前的服务端，联机代码更新时从同一提交取服务端产物。脚本原子切换 `current`，重启服务并检查网页、`/asset-lab/`、API `/health` 均返回 `200` 且 systemd active。检查失败自动回滚。

启用 GM 的节点使用独立监听，并从发布目录的 `gm-dist/` 提供工作台。执行 `Publish-Douluo.ps1 -IncludeServer` 时，脚本同时下载同一提交的 GM 网页产物。只更新游戏网页时，发布脚本复制当前版本的 GM 网页。启用 GM 后，健康检查还要求 GM 首页返回 `200`，未认证的 GM API 返回 `401`。历史发布如果把 `DOULUO_GM_WEB` 指到了固定版本，先把该 GM 网页复制到当前版本的 `gm-dist/`，再移除该覆盖项。配置方法见 [GM 工作台](gm-workbench.md)。

脚本发布到选定节点后，通过正式域名核对网页版本和 API 健康。CDN 正在回源另一节点时，用 `Invoke-DouluoServer.ps1 -Action status -Target <目标>` 查看单机状态。节点私网互联、CDN 回源和接管验证见[多节点部署教程](world-cluster.md)。

## 账号入口

账号版需要同时发布游戏网页与服务端。网页监听器同时提供 `/account.html` 和 `/api/v1/`，沿用原来的回源端口。反向代理保留请求的原始 `Host`，账号接口与网页使用同一个 HTTPS 域名。将 `/api/v1/` 从 CDN 缓存规则中排除。联机沿用原有 WebSocket 入口。

```nginx
location ^~ /api/v1/ {
    proxy_pass http://127.0.0.1:6677;
    proxy_set_header Host $http_host;
    proxy_cache off;
}
```

未登录请求 `GET /api/v1/auth/me` 应返回 `401` 与 `Cache-Control: no-store`。启用绑定前先将全部节点更新到支持账号准入的版本。回滚时也选用能识别已绑定游客的服务器版本。

## 约束

- Rust 格式检查、构建和测试仍由 GitHub Actions 完成。
- Chrome 取景和联机检查在本地运行。地图联机回归需要[启用游客测试 API](guest-test-api.md)的测试节点。
