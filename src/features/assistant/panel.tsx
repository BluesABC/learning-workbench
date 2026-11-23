'use client';
import { readSSE } from '@/lib/ai/sse';
import { z } from 'zod';
import { agentDecision } from './routing';
import { requestWithReadRetry } from '@/lib/http/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ScheduledPlan } from './schemas';
import { Button } from '@/components/ui/button';
type Proposal = {
  id: string;
  kind: string;
  payload: {
    title: string;
    tasks?: string[] | ScheduledPlan['tasks'];
    startOn?: string;
    endOn?: string;
    dailyMinutes?: number;
    assumptions?: string[];
    restWeekdays?: number[];
    id?: string;
    version?: number;
    content?: string;
    before?: string;
  };
};
type Data = {
  configured: boolean;
  conversations: { id: string; title: string }[];
  messages: { id: string; role: string; content: string }[];
  proposals: Proposal[];
  memories: { id: string; content: string }[];
  notifications: { id: string; title: string; content: string; read: boolean }[];
  jobs: { id: string; kind: string; status: string; error: string | null }[];
  runs: {
    id: string;
    status: string;
    tokens: number;
    tools: { id: string; name: string; status: string }[];
  }[];
};
export function Assistant({
  mode = 'assistant',
  documentId,
}: {
  mode?: 'assistant' | 'notifications';
  documentId?: string;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [conversation, setConversation] = useState('');
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const messagesEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [data?.messages, answer, submitted]);

  const load = useCallback(
    async (id = conversation) => {
      const r = await requestWithReadRetry(
        '/api/workbench' + (id ? '?conversation=' + encodeURIComponent(id) : ''),
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setData(d);
    },
    [conversation],
  );
  useEffect(() => {
    let live = true;
    requestWithReadRetry(
      '/api/workbench' + (conversation ? '?conversation=' + encodeURIComponent(conversation) : ''),
    )
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setHistoryLoading(false);
      });
    return () => {
      live = false;
    };
  }, [conversation]);
  async function action(body: unknown) {
    setPending(true);
    setError('');
    try {
      const r = await requestWithReadRetry('/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setPending(false);
    }
  }
  async function send(e: React.FormEvent, requestMessage = message) {
    e.preventDefault();
    if (pending || historyLoading || !requestMessage.trim()) return;
    setPending(true);
    setAnswer('');
    setSubmitted(requestMessage);
    setError('');
    try {
      const r = await requestWithReadRetry(documentId ? '/api/assistant' : '/api/agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(!documentId ? { Accept: 'text/event-stream' } : {}),
        },
        body: JSON.stringify({
          message: requestMessage,
          ...(documentId ? { documentId } : {}),
          ...(conversation ? { conversationId: conversation } : {}),
        }),
      });
      if (!r.ok) {
        const d = await r.json();
        throw Error(d.error);
      }
      let id = r.headers.get('X-Conversation-Id') || conversation;
      if (!documentId) {
        if (r.headers.get('content-type')?.includes('text/event-stream')) {
          let complete = false;
          for await (const raw of readSSE(r)) {
            const event = z
              .discriminatedUnion('type', [
                z.object({ type: z.literal('delta'), text: z.string() }),
                z.object({
                  type: z.literal('done'),
                  decision: agentDecision,
                  conversationId: z.string(),
                }),
                z.object({ type: z.literal('error'), message: z.string() }),
                z.object({ type: z.literal('status') }),
                z.object({ type: z.literal('ping') }),
              ])
              .parse(raw);
            if (event.type === 'error') throw new Error(event.message);
            if (event.type === 'delta') setAnswer((text) => text + event.text);
            if (event.type === 'done') {
              complete = true;
              id = event.conversationId;
              setAnswer(event.decision.reply_message);
            }
          }
          if (!complete) throw new Error('回复流中断，请检查状态后重试');
        } else {
          setAnswer(agentDecision.parse(await r.json()).reply_message);
        }
        window.dispatchEvent(new Event('learning-state-changed'));
      } else {
        const reader = r.body?.getReader();
        if (!reader) throw Error('没有收到回复');
        const decoder = new TextDecoder();
        let text = '';
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          text += decoder.decode(chunk.value, { stream: true });
          setAnswer(text);
        }
        text += decoder.decode();
        setAnswer(text);
      }
      setConversation(id);
      setMessage('');
      await load(id);
      setAnswer('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '连接失败');
    } finally {
      setPending(false);
      setSubmitted('');
    }
  }
  return (
    <section className={mode === 'assistant' ? 'agent-screen' : undefined}>
      <h1 className="scene-page-title text-3xl font-semibold">
        {mode === 'assistant' ? '学习助手' : '学习复盘与通知'}
      </h1>
      {error && (
        <p role="alert" className="my-4 text-red-700">
          {error}
        </p>
      )}
      {!data ? (
        <p role="status">正在读取…</p>
      ) : (
        <>
          {mode === 'assistant' && (
            <>
              <p className="my-4 text-sm text-stone-500">
                {data.configured
                  ? '结合你的计划、笔记与知识库，找到下一步。'
                  : 'AI 服务尚未配置。记忆、知识资料和学习复盘仍可独立使用。'}
              </p>
              <div className="agent-chat-layout">
                <aside className="agent-history" aria-label="历史聊天记录">
                  <h2>聊天记录</h2>
                  <Button
                    disabled={pending}
                    onClick={() => {
                      if (conversation) setHistoryLoading(true);
                      setConversation('');
                      setAnswer('');
                      setMessage('');
                      setError('');
                      setData((current) => (current ? { ...current, messages: [] } : current));
                    }}
                  >
                    新对话
                  </Button>
                  {data.conversations.map((c) => (
                    <button
                      disabled={pending}
                      className="agent-history-item"
                      title={c.title}
                      aria-current={conversation === c.id ? 'page' : undefined}
                      key={c.id}
                      onClick={() => {
                        if (conversation === c.id) return;
                        setHistoryLoading(true);
                        setAnswer('');
                        setError('');
                        setData((current) => (current ? { ...current, messages: [] } : current));
                        setConversation(c.id);
                      }}
                    >
                      {c.title}
                    </button>
                  ))}
                </aside>
                <div className="agent-chat-main">
                  <header className="agent-chat-heading">
                    <strong>小知</strong>
                    <span>学习助理 · 计划与专注，随时聊聊</span>
                  </header>
                  <div
                    aria-live="polite"
                    className="agent-messages"
                    role="log"
                    aria-label="学习助手对话"
                  >
                    {historyLoading && (
                      <p className="agent-thinking" role="status">
                        正在读取对话…
                      </p>
                    )}
                    {!historyLoading && !data.messages.length && !submitted && (
                      <div className="agent-chat-empty">
                        <span>今天，从哪一步开始？</span>
                        <p>聊聊学习目标，或让我帮你安排一段专注时间。</p>
                      </div>
                    )}
                    {data.messages.map((m) => (
                      <article
                        key={m.id}
                        className={
                          'agent-message ' + (m.role === 'user' ? 'from-user' : 'from-assistant')
                        }
                      >
                        <p className="text-xs text-stone-500">
                          {m.role === 'user' ? '你' : '学习助手'}
                        </p>
                        <div className="markdown-preview break-words">
                          <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]}>
                            {displayReply(m.content)}
                          </ReactMarkdown>
                        </div>
                      </article>
                    ))}
                    {submitted && (
                      <article className="agent-message from-user">
                        <p>你</p>
                        <div className="markdown-preview">{submitted}</div>
                      </article>
                    )}
                    {pending && !answer && (
                      <p className="agent-thinking" role="status">
                        小知正在思考…
                      </p>
                    )}
                    {answer && (
                      <article className="agent-message from-assistant">
                        <p>小知</p>
                        <div className="markdown-preview break-words">
                          <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]}>
                            {answer}
                          </ReactMarkdown>
                        </div>
                      </article>
                    )}
                    <div ref={messagesEnd} />
                  </div>
                  <form onSubmit={send} className="agent-chat-composer">
                    <label className="block">
                      <span className="sr-only">消息</span>
                      <textarea
                        required
                        maxLength={12000}
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Enter' &&
                            !event.shiftKey &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            if (message.trim() && !pending && !historyLoading && data.configured)
                              event.currentTarget.form?.requestSubmit();
                          }
                        }}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        className="mt-2 w-full rounded-xl border border-stone-300 p-3"
                        placeholder="例如：根据我的学习情况，制定一周计划"
                      />
                    </label>
                    <Button disabled={pending || historyLoading || !data.configured}>
                      {pending ? '正在处理…' : '发送消息'}
                    </Button>
                  </form>
                </div>
              </div>
              <details className="agent-extra-tools">
                <summary>计划生成工具</summary>
                <section className="agent-plan-builder" aria-label="生成学习计划">
                  <h2>让学习目标，变成每天的行动</h2>
                  <p>
                    告诉我你想学什么、目前的基础和每天可用时间。生成后可继续对话调整，确认前不会写入计划。
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void send(
                        e,
                        `请根据我的目标生成个性化学习计划。学习目标：${f.get('goal')}；当前基础：${f.get('level')}；学习周期：${f.get('days')}天；每天可投入：${f.get('minutes')}分钟。请先查询我的学习情况，再分阶段安排学习、练习和复习，任务要具体可执行，控制总工作量，并生成可确认保存的学习计划草案。说明你的安排依据与假设，等我在页面确认后再保存。`,
                      );
                    }}
                  >
                    <label>
                      学习目标
                      <input
                        name="goal"
                        aria-label="学习目标"
                        required
                        maxLength={1000}
                        placeholder="例如：零基础学习 Python，能独立做一个数据分析小项目"
                        disabled={pending}
                      />
                    </label>
                    <div className="agent-plan-fields">
                      <label>
                        当前基础
                        <select name="level" disabled={pending}>
                          <option>零基础</option>
                          <option>了解一些基础</option>
                          <option>有实践经验，想进一步提升</option>
                        </select>
                      </label>
                      <label>
                        学习周期（天）
                        <input
                          name="days"
                          type="number"
                          min="1"
                          max="180"
                          defaultValue="14"
                          required
                          disabled={pending}
                        />
                      </label>
                      <label>
                        每天学习（分钟）
                        <input
                          name="minutes"
                          type="number"
                          min="10"
                          max="480"
                          defaultValue="30"
                          required
                          disabled={pending}
                        />
                      </label>
                    </div>
                    <Button disabled={pending || historyLoading || !data.configured}>
                      {pending ? '正在生成…' : '生成学习计划'}
                    </Button>
                    {!data.configured && (
                      <span role="status">配置 AI 模型服务后即可生成个性化计划。</span>
                    )}
                  </form>
                </section>
              </details>
              <section aria-label="待确认草案" className="mt-8">
                <h2 className="text-xl">待确认草案</h2>
                {!data.proposals.length && (
                  <p className="my-3 text-sm text-stone-500">没有待确认的修改。</p>
                )}
                {data.proposals.map((p) => (
                  <article
                    key={p.id}
                    className="my-4 rounded-xl border border-stone-200 bg-white p-5"
                  >
                    <h3 className="font-semibold">{p.payload.title}</h3>
                    {p.kind === 'plan' ? (
                      <PlanPreview payload={p.payload} />
                    ) : (
                      <>
                        <p className="my-3 text-sm">
                          文档改写 · 基于版本 {p.payload.version} ·{' '}
                          <Link className="underline" href={'/documents/' + p.payload.id}>
                            打开原文
                          </Link>
                        </p>
                        <div className="grid gap-3 md:grid-cols-2">
                          <details>
                            <summary>修改前</summary>
                            <pre className="max-h-60 overflow-auto whitespace-pre-wrap text-sm">
                              {p.payload.before}
                            </pre>
                          </details>
                          <details open>
                            <summary>修改后</summary>
                            <pre className="max-h-60 overflow-auto whitespace-pre-wrap text-sm">
                              {p.payload.content}
                            </pre>
                          </details>
                        </div>
                      </>
                    )}
                    <div className="mt-4 flex gap-3">
                      <Button
                        disabled={pending}
                        onClick={() => action({ action: 'accept', id: p.id })}
                      >
                        确认应用草案
                      </Button>
                      <Button
                        disabled={pending}
                        onClick={() => action({ action: 'reject', id: p.id })}
                      >
                        拒绝
                      </Button>
                    </div>
                  </article>
                ))}
              </section>
              <section className="mt-8 rounded-xl bg-white p-5">
                <h2 className="text-xl">学习偏好与记忆</h2>
                <p className="my-3 text-sm text-stone-500">
                  只保存你明确添加的偏好，最多 20 条；可随时修改或删除。
                </p>
                {data.memories.map((m) => (
                  <form
                    key={m.id}
                    className="my-3 flex flex-wrap gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      action({
                        action: 'memory',
                        id: m.id,
                        content: new FormData(e.currentTarget).get('content'),
                      });
                    }}
                  >
                    <input
                      aria-label="已有偏好"
                      name="content"
                      defaultValue={m.content}
                      required
                      maxLength={1000}
                      className="min-w-0 flex-1 rounded border p-2"
                    />
                    <Button disabled={pending}>修改</Button>
                    <Button
                      disabled={pending}
                      type="button"
                      onClick={() => action({ action: 'deleteMemory', id: m.id })}
                    >
                      删除偏好
                    </Button>
                  </form>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    action({
                      action: 'memory',
                      content: new FormData(e.currentTarget).get('content'),
                    });
                  }}
                  className="mt-4 flex flex-wrap gap-3"
                >
                  <input
                    aria-label="新偏好"
                    name="content"
                    required
                    maxLength={1000}
                    placeholder="例如：每天晚上有 30 分钟学习时间"
                    className="min-w-0 flex-1 rounded border p-2"
                  />
                  <Button disabled={pending}>保存偏好</Button>
                </form>
              </section>
              <details className="my-6">
                <summary>最近 AI 运行记录</summary>
                {data.runs.map((r) => (
                  <p key={r.id} className="my-2 text-sm">
                    {r.status} · {r.tokens} token ·{' '}
                    {r.tools.map((t) => `${t.name}(${t.status})`).join(' → ')}
                  </p>
                ))}
              </details>
            </>
          )}
          {mode === 'notifications' && (
            <>
              <div className="my-5 flex gap-3">
                <Button disabled={pending} onClick={() => action({ action: 'review' })}>
                  生成今日复盘
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => action({ action: 'review', weekly: true })}
                >
                  生成本周复盘
                </Button>
                <Button disabled={pending} onClick={() => load().catch((e) => setError(e.message))}>
                  刷新
                </Button>
              </div>
              <p className="text-sm text-stone-500">
                后台生成学习建议；同一天只生成一份，不会修改你的计划。
              </p>
              {data.notifications.map((n) => (
                <article key={n.id} className="my-5 rounded-2xl bg-white p-6">
                  <h2 className="text-xl">
                    {n.title}
                    {n.read ? '' : ' · 未读'}
                  </h2>
                  <div className="markdown-preview">
                    <ReactMarkdown skipHtml>{n.content}</ReactMarkdown>
                  </div>
                  {!n.read && (
                    <Button disabled={pending} onClick={() => action({ action: 'read', id: n.id })}>
                      标为已读
                    </Button>
                  )}
                </article>
              ))}
              <h2 className="mt-6 text-lg">后台处理状态</h2>
              {data.jobs.map((j) => (
                <p className="my-2 text-sm" key={j.id}>
                  {j.kind === 'review' ? '学习复盘' : '知识索引'} · {j.status}
                  {j.error ? ' · ' + j.error : ''}
                </p>
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}

function PlanPreview({ payload }: { payload: Proposal['payload'] }) {
  const weeks = new Map<number, Map<string, ScheduledPlan['tasks']>>();
  const start = Date.parse(payload.startOn ?? '');
  for (const task of payload.tasks ?? []) {
    if (typeof task === 'string') continue;
    const week = Math.floor((Date.parse(task.dueOn) - start) / (7 * 86400000)) + 1;
    const days = weeks.get(week) ?? new Map<string, ScheduledPlan['tasks']>();
    const tasks = days.get(task.dueOn) ?? [];
    tasks.push(task);
    days.set(task.dueOn, tasks);
    weeks.set(week, days);
  }
  if (!weeks.size) {
    return (
      <ol className="my-4 list-decimal pl-5">
        {payload.tasks?.map(
          (task, index) => typeof task === 'string' && <li key={index}>{task}</li>,
        )}
      </ol>
    );
  }
  return (
    <div className="my-4 space-y-3">
      <p className="text-sm">
        {payload.startOn} 至 {payload.endOn} · 每天最多 {payload.dailyMinutes} 分钟
      </p>
      {!!payload.restWeekdays?.length && (
        <p className="text-sm">
          休息日：{payload.restWeekdays.map((day) => '周' + '一二三四五六日'[day - 1]).join('、')}
        </p>
      )}
      {!!payload.assumptions?.length && (
        <ul className="list-disc pl-5 text-sm">
          {payload.assumptions.map((note, index) => (
            <li key={index}>安排假设：{note}</li>
          ))}
        </ul>
      )}
      {[...weeks].map(([week, days], index) => (
        <details key={week} open={index === 0} className="rounded-lg border border-stone-200 p-3">
          <summary className="cursor-pointer font-medium">
            第 {week} 周 ·{' '}
            {[...new Set([...days.values()].flat().map((task) => task.phase))].join('、')}
          </summary>
          {[...days].map(([date, tasks]) => (
            <div className="mt-3" key={date}>
              <p className="text-sm font-medium">
                {date} · 共 {tasks.reduce((sum, task) => sum + task.minutes, 0)} 分钟
              </p>
              <ul className="list-disc pl-5 text-sm">
                {tasks.map((task, index) => (
                  <li key={index}>
                    {task.title}（{task.minutes} 分钟） · 完成标准：{task.doneWhen}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}

function displayReply(content: string) {
  try {
    const parsed = agentDecision.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data.reply_message : content;
  } catch {
    return content;
  }
}
