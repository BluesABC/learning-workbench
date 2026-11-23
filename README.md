# Learning Workbench · 学习工作台

中文 AI 学习工作台：围绕学习计划、每日任务、专注计时、笔记资料和学习助理“小知”建立学习闭环。

当前包版本：1.1.0；文档更新：2026-11-23。线上入口：[study.zofolio.top](https://study.zofolio.top)。

## 功能

- 邮箱密码注册与登录，服务端会话及用户数据隔离。
- 学习计划与任务维护，Markdown 计划上传、预览和确认导入。
- 专注/休息计时，倒计时及正计时，暂停、恢复、结束；开始专注后滑动展开全屏，收起后继续计时。
- Markdown 笔记、自动保存、版本冲突保护、历史恢复和导出。
- 多人公共聊天室：WebSocket 消息、引用回复、在线人数、分页历史和重连。
- 对话式 AI 助手：左侧会话历史、单行标题省略、底部输入、Markdown 消息气泡和实时流式回复。
- 按目标、可用学习时间、基础逐项追问，生成待确认计划草案；用户确认后才创建正式计划和任务。
- 自然语言控制计时、查询学习计划、更新任务状态；每轮最多执行一个对应工具。
- 显式学习偏好、个人知识资料、群聊中明确提及“小知”后的助理回复。
- TXT/Markdown/PDF/DOCX 解析、后台索引、1024 维 pgvector 检索与关键词降级。
- 持久 Worker、任务租约及重试、每日/每周复盘与通知。
- 热带雨林、下雨天、雪日和书桌背景，场景记忆、减弱动效和本地白噪音；聊天正文按背景明暗保持对比度。

## 技术栈

| 层 | 实现 |
| --- | --- |
| 前端与 HTTP | Next.js 16.4.6 App Router、React 19.3、TypeScript |
| 样式与内容 | Tailwind CSS 4、自定义 CSS、Lucide、React Markdown / remark-gfm |
| 认证与数据 | Better Auth、Prisma 7、PostgreSQL 16 + pgvector |
| AI | OpenAI 兼容 Chat Completions、Zod 校验、SSE；文档工具链使用 AI SDK |
| 实时通信与任务 | 自定义 Node.js / WebSocket 服务器、PostgreSQL 持久任务与独立 Worker |
| 验证与部署 | Playwright、ESLint、Docker Compose、Nginx / HTTPS、GitHub Actions |

依赖以 package-lock.json 为准。项目为模块化单体，当前适用于单应用实例；没有引入 Redis 或微服务。

## 本地运行

需要 Node.js 24 LTS 和 Docker。

1. 将 `.env.example` 复制为 `.env`；已有配置不要覆盖。
2. 设置独立的 `POSTGRES_PASSWORD`，同步修改 `DATABASE_URL` 中的密码；设置至少 32 字符随机 `BETTER_AUTH_SECRET`，本地站点地址为 `http://localhost:3000`。
3. 执行：

```powershell
npm ci
npm run db:up
npm run db:deploy
npm run dev
```

另开终端运行 `npm run worker`。访问 [本地工作台](http://localhost:3000)。数据库默认仅绑定本机 55432，使用命名卷持久化。应用已有迁移使用 `db:deploy`，开发新迁移使用 `db:migrate`，不要用 `db push` 更新生产数据库。

没有模型配置时，学习、笔记、显式偏好、知识关键词检索和规则复盘仍可使用，助手会提示未配置。

## AI 配置

DeepSeek 或其他 OpenAI 兼容服务使用：

```dotenv
AI_API_KEY=
AI_BASE_URL=
AI_MODEL=
AI_BACKUP_MODEL=
AI_DAILY_TOKEN_LIMIT=100000
```

DeepSeek 示例地址为 `https://api.deepseek.com/v1`，模型使用账号实际可用的名称，例如 `deepseek-chat`。密钥仅填写在本地或服务器 `.env`，不要提交。

也支持 `OPENAI_API_KEY / OPENAI_MODEL / OPENAI_BASE_URL / OPENAI_BACKUP_MODEL`；对应 `AI_*` 值优先，地址默认 `https://api.openai.com/v1`。详细步骤见 [模型配置](docs/GPT_SETUP.md)。

独立助手 `/api/agent` 使用结构化路由，超时 90 秒，单次输出最多 4000 token，结构无效且尚未输出回复时最多纠正一次，每轮最多一个工具；支持 SSE 与原有 JSON 调用。计时和计划操作的回复以真实工具结果为准。该路径不自动切换备用模型。

文档侧栏的 `/api/assistant` 保留 AI SDK 工具链及主备切换，不能将其备用配置理解为所有接口都会自动切换。详见 [Agent 实现](docs/AGENT_PLAN_GENERATION.md)。

向量服务填写 `EMBEDDING_API_KEY / EMBEDDING_BASE_URL / EMBEDDING_MODEL`，要求 1024 维；不配置时使用关键词检索。更换向量模型后需重新索引资料。

## 项目结构

| 目录 | 职责 |
| --- | --- |
| `src/app` | 开始页、功能页面、HTTP 接口 |
| `src/features/learning` | 计划任务、签到、专注计时与统计 |
| `src/features/assistant` | 聊天面板、结构化路由、工具、偏好、草案、群聊助理 |
| `src/features/documents`、`knowledge` | Markdown 文档、版本、资料解析与检索 |
| `src/features/chat`、`server` | 聊天业务、HTTP / WebSocket 服务 |
| `src/lib` | 认证、数据库、模型配置、SSE 和网络公共逻辑 |
| `src/jobs`、`scripts/worker.ts` | 持久后台任务和 Worker |
| `prisma` | 数据模型及 8 份版本化迁移 |
| `tests` | 独立测试数据库、协议夹具与桌面/手机端测试 |
| `docs`、`.agents/skills` | 说明、验收记录和项目开发规范 |

## 检查与测试

```powershell
$env:PLAYWRIGHT_CHANNEL='msedge'
npm run check
```

也可安装测试 Chromium：`npx playwright install chromium`，随后移除 `PLAYWRIGHT_CHANNEL` 配置。

测试使用独立的 `learning_workbench_test` 数据库，拒绝远程数据库；协议夹具监听本机 3201，应用测试端口 3100。手机测试是 Chromium 手机视口模拟。

最近一次完整回归为 48 项通过；后续聊天和流式改动的专项 8 项通过，ESLint 与生产构建通过，并完成真实模型和正式域名流式验收。完整范围与实际结果见 [当前验收记录](docs/FINAL_ACCEPTANCE.md)。GitHub Actions 运行结果以仓库 Actions 页面为准。

## 部署

```powershell
docker compose -f compose.yaml -f compose.app.yaml build
docker compose -f compose.yaml -f compose.app.yaml run --rm app npm run db:deploy
docker compose -f compose.yaml -f compose.app.yaml up -d
```

应用默认仅监听宿主机 `127.0.0.1:3000`，请通过反向代理提供 HTTPS。聊天室需要 `/ws` Upgrade 转发，AI SSE 需要关闭代理缓冲并允许超过 90 秒的读取超时。修改环境变量后重新创建 app / worker 容器。

当前线上使用独立服务器 Compose 配置，**不要直接用仓库的本地 Compose 覆盖线上配置**。线上目录、发布与回滚方式见 [部署维护](docs/DEPLOYMENT.md)。

## 文档

- [Agent 与流式回复](docs/AGENT_PLAN_GENERATION.md)
- [GPT / DeepSeek 配置](docs/GPT_SETUP.md)
- [聊天界面与氛围样式](docs/NATURE_UI.md)
- [聊天室与 Markdown 计划导入](docs/COMMUNITY_AND_PLAN_IMPORT.md)
- [部署维护](docs/DEPLOYMENT.md)
- [当前验收记录](docs/FINAL_ACCEPTANCE.md)
- [更新记录](docs/CHANGELOG.md)

## 已知边界

没有邮箱验证、密码找回邮件、第三方登录、OCR、3D 或文档协作合并。PDF 需有文本层。个人业务数据没有实时跨设备推送，可刷新查看；聊天室提供实时消息，后台助理回复由轮询补齐。

每日 token 额度是请求前检查，进行中的单次请求可能超过剩余额度。流式中断不会自动重放写入操作，应检查计时或计划状态后再重试。历史阶段文档和旧截图仅作为记录，当前行为以本 README、Agent 文档和当前验收为准。
