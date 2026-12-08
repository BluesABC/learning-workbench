# 部署与维护

更新：2026-11-23。线上域名：[study.zofolio.top](https://study.zofolio.top)。

## 当前拓扑

- 服务器项目目录：`/opt/learning-workbench`，由 Docker Compose 管理 app、worker、postgres。
- app 使用自定义 Node 服务器同时提供 Next.js 页面、API 和 `/ws`，宿主机仅绑定 `127.0.0.1:13000`。
- app 通过外部网络连接共享 Nginx 网关，网络别名为 `study-app`；不要停止或覆盖其他网站的网关。
- 数据库使用 PostgreSQL 16 + pgvector 命名卷；Worker 使用同一数据库。
- `.env` 只保存在服务器，包含独立数据库、认证和模型配置，不纳入 Git。
- 服务器 Compose 为独立配置（JSON 形式的合法 YAML），与仓库本地 Compose 不同。

## 代理与 HTTPS

`study.zofolio.top` 的 DNS A 记录应指向当前服务器。HTTPS 证书已配置，原证书通过手工 DNS TXT 验证签发；不能假定无 DNS 凭据的自动续期一定成功，续期时需按证书工具要求完成验证。

聊天室代理需保留 `Upgrade`、`Connection` 与 Host；SSE 需 `proxy_buffering off`，读取超时建议覆盖 90 秒请求上限及网络余量。API 自带 `X-Accel-Buffering: no` 和 `Cache-Control: no-cache, no-transform`；不要让缓存/CDN 将事件攒齐后返回。修改 Nginx 前先验证配置，再平滑重载。

## 日常检查

```sh
cd /opt/learning-workbench
docker compose ps
docker compose logs --tail=100 app worker
curl -fsS https://study.zofolio.top/api/health
```

日志不应输出密钥或私人正文。修改模型配置后执行：

```sh
docker compose up -d --no-deps --force-recreate app worker
```

重新创建会重新载入 `.env`；单纯 `restart` 不会更新容器环境变量。

## 发布方式

常规代码发布：本地检查并构建新的镜像，使用独立版本标签；备份线上 Compose 与数据库，执行版本化迁移，再更新 app / worker 镜像并验证健康及关键功能。不要删除数据卷，不要用 `db push` 替代迁移。

最近的聊天及 SSE 更新使用完整 Next.js 构建目录发布：

- 新版本：`/opt/learning-workbench/releases/chat-stream-20261123/.next`。
- 上一版：`/opt/learning-workbench/releases/chat-20261123/.next`。
- 当前 app 挂载新版本完整 `.next` 到 `/app/.next`，worker 继续运行此前 Agent 镜像。
- 发布时合并保留上一版静态文件，不覆盖新文件，避免已打开网页引用旧分块时出现 404。
- 回滚配置：`/opt/learning-workbench/compose-before-chat-stream-20261123.json`，使用前先确认仍是要恢复的配置。

**只适合与当前运行时依赖和服务源码兼容的构建更新。** 若更改依赖、自定义服务器、Worker 或数据库模型，必须更新对应镜像/迁移，不能仅替换 `.next`。后续完整镜像发布时需显式检查并移除旧构建挂载，否则挂载可能遮住镜像内的新构建。

仓库 Compose 用于本地复现，不应直接覆盖服务器 Compose。公开发布前保留已有网关连接、私网端口及认证配置。

## 发布后验收与回滚

1. 检查健康接口与 app / worker 状态。
2. 登录后切换功能页面，确认所选背景、样式及静态分块加载正常。
3. 助手发送普通问题，确认出现多段增量；确认最终消息保存且可从左侧历史重开。
4. 试用计时、生成计划草案；确认前不应创建正式计划。
5. 检查普通聊天、群聊求助及后台任务。

若新版本失败，恢复已核对的上一版镜像或完整构建挂载，再重新创建 app；涉及迁移时依据迁移的实际兼容性处理，不能自动覆盖数据库。当前聊天/SSE 更新没有迁移，回滚无需恢复数据库备份。

## GitHub 与配置

仓库仅保存代码、迁移、空配置模板和说明。`.env`、构建缓存、依赖、测试产物、临时脚本和数据库备份不上传。GitHub Actions 使用测试专用数据库和协议夹具，不使用生产模型密钥，不自动部署生产服务器。


2026-12-08 更新：自动交付配置见[CI/CD](CI-CD.md)。替代上文“不会自动部署”的历史默认：仅受保护main且DEPLOY_ENABLED=true才自动发布；首次仍关闭，PR永不部署。数据库版本差异阻断发布，现有私有.env与数据卷沿用。
