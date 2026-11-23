---
name: learning-workbench-build
description: Initialize and implement the Learning Workbench project's learning plans, tasks, focus tracking, Markdown documents, authentication, database and UI. Use for development within this repository.
---

# 学习工作台业务开发

先读项目根目录 AGENTS.md 和 docs/IMPLEMENTATION_PLAN.md，确定当前阶段及已有实现。只实现用户当前要求的范围。

## 开发流程

1. 检查文件、依赖、锁文件和相关模块；初始化时选择兼容版本，保留已有规范。
2. 涉及 Next.js 时先查本地随包文档，缺失时查匹配版本官方文档。
3. 从数据约束和业务服务开始，再接入接口和页面；所有用户对象查询包含归属限制。
4. 使用 src/features/<业务>/ 组织模块，服务端验证与前端表单共享安全的 Schema，避免泄露服务器代码。
5. 写入包含事务、唯一约束和并发策略；文档保存采用版本比较，专注记录采用唯一提交标识。
6. 页面实现加载、空状态、失败重试和移动端；先可用，再增加动效。
7. 对变更风险运行匹配检查，交付说明实际完成内容及剩余工作。

## 本项目决策

- 任务数据驱动进度，文档不自动双向同步任务。
- 计时根据起止时间戳恢复，不用 setInterval 累加作为时间真值。
- 专注、签到、任务分别统计，不重复计算学习时长。
- Markdown 不可信内容需净化；富文本与文档历史按实际阶段引入。
- 新增依赖前确认现有技术不能合理满足需求；基础阶段不引入队列中间件和实时服务。

AI 相关实现同时阅读 ../learning-workbench-agent/SKILL.md。
