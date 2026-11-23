# 前端界面重新设计 · 2026-11-02

## 全局技能

安装位置：`C:/Users/14106/.codex/skills/`。

- frontend-design：anthropics/skills，界面设计与视觉层级。
- find-skills：vercel-labs/skills，发现技能。
- vercel-react-best-practices：vercel-labs/agent-skills，React / Next.js 性能规范。
- web-design-guidelines：vercel-labs/agent-skills，界面可用性与无障碍检查。

新安装的技能会在后续对话中自动发现，本轮已直接读取使用。

## 设计方案

服务于日常学习：导航清晰、任务易读、输入方便。色板：画布 #F5F7FB、面板 #FFFFFF、主色 #345DE3、正文 #192842、次级文字 #61718A、边界 #E3E9F2。字体使用系统中文无衬线，标题 30px、正文 14–15px，数字使用等宽数字。

桌面：浅色固定侧栏 / 顶部账号工具 / 左对齐主体。手机：六个入口两行显示 / 内容单列。移除重复英文眉题、装饰编号、植物轨道和渐变背景。重点展示任务、计时、消息、导入预览；首页展示具体目标与专注卡片。

覆盖首页、今日统计、计划、Markdown 导入、聊天室、文档及全局侧栏。主题样式集中在 src/app/redesign.css，业务数据和接口保持兼容。AI 侧栏改为动态加载，打开时才加载助手组件。

## 检查

类型检查、ESLint、Next.js 生产构建通过。浏览器导航及本地运行检查记录以实际执行结果为准。截图位于 docs/screenshots。

最终验收：桌面/手机导航共 6 项浏览器测试通过；Docker 新镜像构建通过，应用和 Worker 已更新；实际运行中的双人聊天、Markdown 导入、桌面与手机无横向溢出检查通过，截图已更新。
