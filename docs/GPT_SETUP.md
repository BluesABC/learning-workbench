# GPT / DeepSeek 模型配置

更新：2026-11-23。模型配置入口是 `src/lib/ai/config.ts`，实际密钥填写在项目或服务器的 `.env`，不用修改前端代码。

## DeepSeek 或兼容服务

```dotenv
AI_API_KEY=
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
AI_BACKUP_MODEL=
AI_DAILY_TOKEN_LIMIT=100000
```

仓库 `.env.example` 保持密钥为空。地址需为 HTTP(S) 的 Chat Completions 基址，不包含 `/chat/completions`；模型名使用服务账号实际可用的名称。对 `api.deepseek.com` 的结构化调用会禁用 thinking，直接处理结构化决策与正文。

## OpenAI

```dotenv
OPENAI_API_KEY=
OPENAI_MODEL=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_BACKUP_MODEL=
```

对应 `AI_*` 值优先于 `OPENAI_*`，建议只填一套，避免旧配置覆盖新配置。密钥、模型和有效地址必须齐全；缺失时 UI 显示未配置。

独立助手 `/api/agent` 使用结构化 JSON 和 SSE，配置备用模型不会使该路径自动切换。文档工具侧栏 `/api/assistant` 保留 AI SDK 主备逻辑，尚未输出正文且尚未执行工具时才允许切换。两条路径都不能对可能已写入的操作盲目重试。

## 使配置生效

本地开发：保存 `.env`，重启应用和 Worker。不要覆盖现有数据库与认证配置。

本地 Docker：

```sh
docker compose -f compose.yaml -f compose.app.yaml up -d --force-recreate app worker
```

当前服务器：在宝塔文件管理中打开 `/opt/learning-workbench/.env`，只修改模型配置；随后服务器执行：

```sh
cd /opt/learning-workbench
docker compose up -d --no-deps --force-recreate app worker
```

不要把本地 `.env` 整份复制覆盖服务器，也不要将密钥发到聊天、写进文档或提交 GitHub。无需仅因更换密钥而重新构建镜像。

## 验证

进入 `/assistant` 发送普通问题，应逐段出现回复；再尝试“开始专注25分钟”，检查实际计时状态。计划问题收集完整信息后生成草案，需要点击确认才保存。

2026-11-23 已使用配置中的真实服务完成本地与正式域名流式验收；这不表示未配置的 GPT 或其他服务账号也已验证。无模型密钥时仍可运行确定性协议集成测试，见 README。

向量服务需另行填写 `EMBEDDING_*`，要求 1024 维，聊天服务不一定同时支持该向量模型。不配置向量服务时使用关键词检索。
