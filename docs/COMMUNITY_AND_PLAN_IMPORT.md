# 多人聊天室、Markdown 计划与界面升级

本轮版本：1.1.0，2026-11-01。项目：`E:/c++project/learning-workbench`。

## 使用入口

- **今天**：签到、待办、近七天学习趋势和专注计时。
- **计划**：手动创建计划，或选择 `.md` / `.markdown` 文件导入。
- **聊天室**：登录后进入公共学习聊天室，其他已登录用户可同时交流。
- **资料**：个人 Markdown 笔记；知识库继续负责 PDF、DOCX 和知识检索。

计划导入演示文件见 [学习计划示例](examples/学习计划示例.md)。导入不需要配置模型服务。

## Markdown 导入

1. 上传 UTF-8 Markdown，文件最多 1 MB、正文最多 20 万字符。
2. 服务端用 unified、remark-parse、remark-gfm 构建语法树，识别一级标题、清单和日期。优先提取勾选清单，其次提取任务章节，最后尝试普通列表；代码块不会被当作任务。
3. 展示预览；用户可以修改计划名称、任务标题、完成状态、日期，添加或删除任务。每份计划最多导入 80 项。
4. 确认后在事务内创建 Plan 和 Task。PlanImport 草稿绑定用户，原子领取防止重复点击和并发确认造成重复计划。
5. 原始 Markdown 完整保存在计划中，可阅读和下载。任务表驱动当前进度；更新任务不会反写原文。

新接口：`POST /api/plans/import`（上传预览）、`PATCH /api/plans/import`（确认）、`GET /api/plans/:id/document`（下载）。草稿、计划详情和原文均按用户归属检查。Markdown 不执行 HTML 或脚本。

## 多人聊天室

浏览器使用 WebSocket，HTTP 和 `/ws` 共用一个 Node 服务及端口。`server/app.ts` 启动 Next.js 自定义服务器；因此启动请使用 `npm run dev` 或 `npm start`。

- Better Auth 验证真实签名会话，握手检查 Origin；发送消息和心跳时再次检查会话，注销后的连接关闭。
- ChatMessage 保存正文、发送者、客户端请求 ID、引用对象和时间。`(userId, clientId)` 唯一约束处理断线重发；数据库事务锁保证同一用户并发限流有效。
- 每位用户每 10 秒最多发送 8 条，正文最多 2000 字；消息包、慢连接和心跳有边界控制。
- 支持公共房间、在线人数、引用回复、安全 Markdown、历史记录、每页 50 条游标分页、断线恢复、发送失败重试。页面最多保留 200 条，阅读历史时显示新消息提示。
- 在线人数按用户去重，同一账号多个标签页只算一人。

聊天室为所有登录用户共享；个人计划、文档和知识资料仍按账号隔离。当前采用单应用实例广播，适用于本地和单实例部署。多实例扩容需要另接跨实例广播；部署平台需支持长连接及 WebSocket Upgrade，不适用仅提供短请求的无服务器运行环境。

## 界面设计

参考 summer-checkin 的深绿底色、浅绿强调色和学习模块组织方式，重新实现适合本项目的侧边导航、顶部操作栏、欢迎页、今日仪表盘、计划卡片、导入预览、聊天室和资料卡片。使用 CSS 图形及 Lucide 图标，无需外部字体或图片服务。

移动端改为顶部导航，内容单列；聊天消息区独立滚动。保留加载、空状态、失败提示、键盘操作和减少动画设置。AI 仍可通过全局侧栏进入。

## 主要代码

| 模块 | 文件 |
| --- | --- |
| 服务启动、WebSocket 鉴权及广播 | `server/app.ts` |
| 聊天持久化、去重、限流及分页 | `src/features/chat/service.ts` |
| 聊天连接、消息和引用交互 | `src/features/chat/room.tsx` |
| Markdown 解析 | `src/features/plans/markdown.ts` |
| 导入草稿及事务确认 | `src/features/plans/import-service.ts` |
| 导入交互 | `src/features/plans/import-panel.tsx` |
| 今日与计划界面 | `src/features/learning/learning.tsx` |
| 导航及主题 | `src/components/navigation.tsx`、`src/app/globals.css` |
| 迁移从空库验证 | `scripts/verify-migrations.ts` |
| 新功能浏览器验收 | `tests/e2e/community.spec.ts` |

## 数据迁移

新增迁移 `20261101100000_chat_and_markdown_plans`，增加 ChatMessage、PlanImport 和 Plan.markdown；保留已有计划和其他数据。

修正历史迁移 `20261101052519_learning_lifecycle` 中过早删除索引的问题：使用 `DROP INDEX IF EXISTS`，使空数据库按时间顺序执行全部迁移成功。本机既有开发库和测试库的对应迁移校验值已同步，并确认向量索引存在；没有重置数据库。其他已使用旧版本开发库的环境，在使用 `migrate dev` 前应先核对该历史迁移的校验记录，避免接受重置数据库的提示。

`npm run db:verify` 在本机数据库服务上创建随机命名临时数据库、执行完整迁移并清理临时数据库；只允许 localhost / 127.0.0.1，不操作现有业务库。需要创建数据库权限。

真实模型服务按用户选择仍未配置；本轮聊天与计划导入不依赖 AI，AI 集成继续使用本地协议服务验收。

## 本轮验收结果

- 类型检查、ESLint、Next.js 生产构建通过。
- 桌面 Chromium 和 iPhone 13 移动视口全量回归 20 项通过。
- 补充跨账号导入草稿及原文下载隔离检查后，新功能专项复测 4 项全部通过。
- 聊天覆盖双账号收发、引用、刷新保留、离线恢复、重复发送去重、2000 字限制、发送频率限制、游标分页无重叠、错误 Origin / 未登录握手拒绝及会话撤销关闭。
- 导入覆盖代码块排除、完成状态、预览编辑、确认前不创建计划、并发幂等、非法文件类型、账号隔离及原文下载。
- 从空数据库执行全部 7 个迁移通过；临时验证库已清理。
- Docker 新镜像构建、数据库迁移、应用和 Worker 启动通过；本地 3000 端口再次完成双账号真实浏览器聊天与 Markdown 导入，并确认页面无脚本错误、手机无横向溢出。
- 截图使用临时演示账号，检查后已删除账号及关联数据，保留原有用户数据。

### 界面预览

[桌面今日页](screenshots/today-desktop.png) · [手机今日页](screenshots/today-mobile.png) · [桌面聊天室](screenshots/chat-desktop.png) · [手机聊天室](screenshots/chat-mobile.png) · [桌面计划导入](screenshots/plans-desktop.png) · [手机计划导入](screenshots/plans-mobile.png)

![桌面今日页](screenshots/today-desktop.png)

## 后续体验修正

- 计划上传支持直接拖入文件，拖入时显示目标状态；每次接收一份 Markdown 文档。文件选择方式继续保留。
- 识别任务章节时保留其下嵌套小标题的任务，到同级或更高级的其他章节才结束。一级文档标题中的“任务”字样不会把整份文档误判成任务章节。
- 手机导航改为两行排列，今天、计划、资料、聊天室、知识库和 AI 助手六个入口全部可见。
- 聊天发送前检查实际连接状态；断线瞬间保留输入文字。未连接时禁止重试发送，避免点击产生脚本错误。

普通分章节清单也可使用，示例见 [分章节学习计划](examples/分章节学习计划示例.md)。

本轮修正验收：类型检查、ESLint 和生产构建通过；聊天室、拖拽导入、Markdown 解析和页面导航共 16 项针对性测试全部通过，覆盖桌面及手机视口。
