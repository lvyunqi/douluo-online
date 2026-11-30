# 斗罗试玩本地发布

本仓库的斗罗服务使用独立的本地发布脚本。脚本只允许访问固定业务机、固定部署目录 `/www/wwwroot/game/douluo-online` 和固定服务 `douluo-online.service`。它不读取或改写数据库配置，不在本地构建 Rust。游戏入口是域名根路径。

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

## 常用操作

```powershell
# 查看当前版本、systemd 和 6677/7788 健康状态
& .\scripts\Invoke-DouluoServer.ps1 -Action status

# 本地构建 Web，再生成新版本目录并原子切换
& .\scripts\Invoke-DouluoServer.ps1 -Action deploy-web -BuildWeb

# 使用已经构建好的 apps/web/dist 发布
& .\scripts\Invoke-DouluoServer.ps1 -Action deploy-web

# 查看版本目录和当前指向
& .\scripts\Invoke-DouluoServer.ps1 -Action inventory

# 明确指定一个旧版本回滚
& .\scripts\Invoke-DouluoServer.ps1 -Action rollback -TargetRelease <release-id>
```

发布过程先上传到隐藏暂存目录，再解包到 `releases/<release-id>`。网页资源放在版本目录的 `dist/`，域名根路径直接打开游戏。另保留 `/alpha/` 兼容入口。新版本复用当前已验证的 `demo-server`，创建 `current` 临时软链接后原子替换，重启服务并检查网页、API `/health` 均返回 `200` 且 systemd active。检查失败会自动把 `current` 切回原版本并重启服务。

## 约束

- Rust 格式检查、构建和测试仍由 GitHub Actions 完成。
- 当前发布脚本只更新 Web 资源，服务端二进制沿用当前线上版本。
- 资产实验室和正式游戏共用同一业务目录，后续可增加固定的 `deploy-lab` 动作，不允许传入任意远程路径或命令。
