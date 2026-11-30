# 图片生成 API

素材制作脚本可通过 OpenAI Images API 兼容接口连接 NewAPI。它只在本地 Node.js 进程中运行，不把凭据发送给游戏浏览器。

## 配置

复制 `.env.example` 为 `.env.local`，在本机填写 `NEWAPI_API_KEY` 和 `NEWAPI_IMAGE_MODEL`。本地配置已由 `.gitignore` 排除，不要把密钥写入源码或提交。

```dotenv
NEWAPI_BASE_URL=https://apis.extralink.net
NEWAPI_API_KEY=你的密钥
NEWAPI_IMAGE_MODEL=gpt-image-2.6
```

## 使用

列出服务端公开的模型：

```sh
node --env-file=.env.local scripts/newapi-image.mjs models
```

生成图片并保存到指定路径：

```sh
node --env-file=.env.local scripts/newapi-image.mjs generate --prompt "像素风斗罗大陆森林驿站，清晰轮廓，透明背景" --out artifacts/forest-station.png
```

也可以通过 `--model` 覆盖默认模型，或通过 `--size` 设置尺寸，例如 `--size 1024x1024`。脚本请求 `/v1/images/generations`，支持响应中的 `b64_json` 和 `url` 图片格式。

如果模型列表为空，可向渠道管理员确认当前密钥可用的图片模型，再设置 `NEWAPI_IMAGE_MODEL`。
