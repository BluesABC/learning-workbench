# 实施计划（初始设计与后续状态）

> 本文保留最初分阶段方案。2026-11-23 当前已实现多人聊天室、WebSocket、独立对话助手及 SSE，最新范围以 README、AGENT_PLAN_GENERATION 和 FINAL_ACCEPTANCE 为准。

## 已确定方向

TypeScript 全栈，模块化单体。主入口为“今天、计划、资料”，AI 作为全局侧栏。首版不引入 Redis、WebSocket 或 Python 常驻服务。

## 阶段与验收

1. 工程初始化：Next.js、TypeScript、Tailwind、基础 UI、检查脚本和锁文件。验收：空页面可运行且生产构建通过。
2. 账号与数据库：Prisma 迁移、Better Auth、服务端权限。验收：两个用户不能交叉访问数据。
3. 学习闭环：Plan、Task、FocusSession、DailyCheckin。验收：计划创建、任务完成、专注记录和统计贯通；重复提交不重复入账。
4. 文档工作台：Markdown 编辑预览、自动保存、版本冲突处理、历史恢复。验收：刷新内容保留，旧请求不能覆盖新版本。
5. 交互 Agent：会话、查询工具、计划草案、确认提交、文档差异预览、用量。验收：结构化计划可靠保存，错误不会产生半份计划。
6. 知识库与记忆：文档解析任务、pgvector、来源引用、可管理偏好。验收：资料隔离、删除索引和失败重试有效。
7. 后台复盘：持久 Job、Worker、定时报告、通知。验收：重启恢复，周期任务数据库去重。
8. 可选体验：环境音、场景、3D、聊天室。根据真实需求逐项决定。

## 数据模型建议

首期：User、Session、Account（认证字段依 Better Auth 所选版本）、Plan、Task、FocusSession、DailyCheckin、Document、DocumentRevision。
AI 阶段：Conversation、Message、AgentRun、ToolExecution、UsageRecord。
后台与知识阶段：Job、Notification、UserMemory、KnowledgeDocument、DocumentChunk。

## 待初始化时落实

- 依赖版本与 Node 版本；不凭空填写包版本。
- 应用默认时区与用户时区支持范围。
- 开发数据库连接方式与测试数据库。
- 对话模型供应商、备用模型和 embedding 维度。
- 文件存储与部署目标，未明确前不配置外部服务。

## 当前进度

第 1–7 阶段已实现；第 8 阶段采用轻量场景与白噪音，3D 保留为可选扩展。按后续需求已补齐多人聊天室、Markdown 计划导入和界面升级，见 COMMUNITY_AND_PLAN_IMPORT.md。最终验收见 FINAL_ACCEPTANCE.md，早期阶段文档为历史记录。
