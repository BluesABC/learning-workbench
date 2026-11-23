'use client';
import { requestWithReadRetry } from '@/lib/http/client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Reply,
  X,
  ArrowDown,
  Users,
  MessageCircle,
  RotateCw,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ChatDTO } from './service';
type Pending = { clientId: string; content: string; replyToId: string | null; failed: boolean };
export function ChatRoom() {
  const [needsLogin, setNeedsLogin] = useState(false);
  const [messages, setMessages] = useState<ChatDTO[]>([]);
  const [online, setOnline] = useState(0);
  const [user, setUser] = useState<{ id: string; name: string } | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [reply, setReply] = useState<ChatDTO | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const socket = useRef<WebSocket | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  const queue = useRef<Pending[]>([]);
  const loggedOut = useRef(false);
  function scrollBottom() {
    const el = viewport.current;
    if (el) el.scrollTop = el.scrollHeight;
  }
  function append(message: ChatDTO) {
    setMessages((current) => {
      const merged = [...current.filter((m) => m.id !== message.id), message].sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
      return bottom.current ? merged.slice(-200) : merged.slice(0, 200);
    });
    queue.current = queue.current.filter((p) => p.clientId !== message.clientId);
    setPending(queue.current);
    if (!bottom.current) setUnread((n) => n + 1);
  }
  async function history(older = false) {
    if (loggedOut.current) return;
    setLoading(true);
    setError('');
    const el = viewport.current;
    const oldHeight = el?.scrollHeight || 0;
    try {
      const r = await requestWithReadRetry(
        '/api/chat/messages' + (older && cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
      );
      if (r.status === 401) {
        loggedOut.current = true;
        setNeedsLogin(true);
        socket.current?.close();
        throw Error('登录已失效，请重新登录');
      }
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setCursor(d.nextCursor);
      if (older) {
        bottom.current = false;
        setMessages((current) => {
          const map = new Map([...d.messages, ...current].map((m: ChatDTO) => [m.id, m]));
          return [...map.values()]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
            .slice(0, 200);
        });
        requestAnimationFrame(() => {
          if (el) el.scrollTop = el.scrollHeight - oldHeight;
        });
      } else {
        bottom.current = true;
        setUnread(0);
        setMessages(d.messages);
        requestAnimationFrame(scrollBottom);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取消息失败');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    async function initial() {
      try {
        const r = await requestWithReadRetry('/api/chat/messages');
        if (r.status === 401) {
          loggedOut.current = true;
          setNeedsLogin(true);
          throw Error('请先登录');
        }
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (!disposed) {
          setCursor(d.nextCursor);
          setMessages((current) => {
            const map = new Map([...d.messages, ...current].map((m: ChatDTO) => [m.id, m]));
            return [...map.values()]
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
              .slice(-200);
          });
          requestAnimationFrame(scrollBottom);
        }
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : '无法加载消息');
      }
    }
    function connect() {
      if (disposed || loggedOut.current || !navigator.onLine) return;
      const ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`,
      );
      socket.current = ws;
      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ready') {
            attempts = 0;
            setConnected(true);
            setUser(data.user);
            setError('');
            for (const p of queue.current.filter((p) => !p.failed))
              ws.send(
                JSON.stringify({
                  type: 'message',
                  clientId: p.clientId,
                  content: p.content,
                  replyToId: p.replyToId,
                }),
              );
            void initial();
          } else if (data.type === 'presence') setOnline(data.online);
          else if (data.type === 'message') append(data.message);
          else if (data.type === 'error') {
            setError(data.error);
            queue.current = queue.current.map((p) =>
              p.clientId === data.clientId ? { ...p, failed: true } : p,
            );
            setPending([...queue.current]);
          }
        } catch {
          setError('收到无法识别的消息，请刷新页面');
        }
      };
      ws.onerror = () => {};
      ws.onclose = (event) => {
        if (disposed) return;
        setConnected(false);
        if (event.code === 1008) {
          loggedOut.current = true;
          setNeedsLogin(true);
          setError('登录已失效，请重新登录');
          return;
        }
        if (!loggedOut.current) {
          setError('连接暂时断开，正在重新连接…');
          retry = setTimeout(connect, Math.min(15000, 1000 * 2 ** attempts++));
        }
      };
    }
    function offline() {
      socket.current?.close();
      setConnected(false);
      setError('网络已断开，恢复后会自动重连');
    }
    function online() {
      if (retry) clearTimeout(retry);
      if (
        socket.current?.readyState !== WebSocket.OPEN &&
        socket.current?.readyState !== WebSocket.CONNECTING
      )
        connect();
    }
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    void initial();
    connect();
    // Worker replies are durable database messages, delivered even after reconnect.
    const refreshReplies = window.setInterval(() => {
      if (!document.hidden && !disposed && !loggedOut.current) void initial();
    }, 3000);
    return () => {
      window.clearInterval(refreshReplies);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      disposed = true;
      if (retry) clearTimeout(retry);
      socket.current?.close(1000);
    };
  }, []);
  useEffect(() => {
    if (bottom.current) scrollBottom();
  }, [messages, pending]);
  function send() {
    if (!text.trim() || !connected || queue.current.length >= 5) return;
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setConnected(false);
      setError('连接暂时断开，文字已保留，请连接后发送');
      return;
    }
    const value: Pending = {
      clientId: crypto.randomUUID(),
      content: text.trim(),
      replyToId: reply?.id || null,
      failed: false,
    };
    queue.current = [...queue.current, value];
    setPending([...queue.current]);
    socket.current?.send(JSON.stringify({ type: 'message', ...value }));
    setText('');
    setReply(null);
    bottom.current = true;
  }
  return (
    <div className="chat-layout">
      <section className="chat-main">
        <header className="chat-top">
          <span className={connected ? 'connection-state connected' : 'connection-state'}>
            <i />
            {connected ? '已连接' : '连接中'}
          </span>
        </header>
        <div
          className="chat-timeline"
          ref={viewport}
          role="log"
          aria-label="聊天室消息"
          onScroll={() => {
            const el = viewport.current;
            if (el) {
              bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
              if (bottom.current) setUnread(0);
            }
          }}
        >
          <div className="chat-history-control">
            {cursor && (
              <button disabled={loading} onClick={() => void history(true)}>
                {loading ? <LoaderCircle size={14} className="spin" /> : <RotateCw size={14} />}
                加载更早消息
              </button>
            )}
          </div>
          {!messages.length && !loading && (
            <div className="chat-empty">
              <MessageCircle size={38} />
              <h3>第一句问候，从你开始</h3>
              <p>说说你今天准备学什么吧。</p>
            </div>
          )}
          {messages.map((m) => {
            const mine = m.user.id === user?.id;
            return (
              <article
                className={`chat-message ${mine ? 'mine' : ''}`}
                key={m.id}
                data-message-id={m.id}
              >
                <span className="chat-avatar">{m.user.name.slice(0, 1)}</span>
                <div className="chat-message-body">
                  <div className="chat-message-meta">
                    <span>{mine ? '你' : m.user.name}</span>
                    <time dateTime={m.createdAt}>
                      {new Intl.DateTimeFormat('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                        hour: '2-digit',
                        minute: '2-digit',
                      }).format(new Date(m.createdAt))}
                    </time>
                  </div>
                  <div className="chat-bubble">
                    {m.replyTo && (
                      <blockquote className="chat-quote">
                        <strong>{m.replyTo.user.name}</strong>
                        <span>{m.replyTo.content}</span>
                      </blockquote>
                    )}
                    <div className="markdown-preview">
                      <ReactMarkdown
                        skipHtml
                        remarkPlugins={[remarkGfm]}
                        components={{ img: ({ alt }) => <span>[图片：{alt || '图片'}]</span> }}
                      >
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                  <button
                    className="chat-reply"
                    aria-label={`回复 ${m.user.name} 的消息`}
                    onClick={() => setReply(m)}
                  >
                    <Reply size={13} />
                    回复
                  </button>
                </div>
              </article>
            );
          })}
          {pending.map((p) => (
            <div className="chat-pending" key={p.clientId}>
              <span>{p.content}</span>
              {p.failed ? (
                <button
                  disabled={!connected}
                  onClick={() => {
                    if (socket.current?.readyState !== WebSocket.OPEN) return;
                    const next = { ...p, failed: false };
                    queue.current = queue.current.map((q) =>
                      q.clientId === p.clientId ? next : q,
                    );
                    setPending([...queue.current]);
                    socket.current?.send(JSON.stringify({ type: 'message', ...next }));
                  }}
                >
                  重试发送
                </button>
              ) : (
                <small>正在发送…</small>
              )}
            </div>
          ))}
        </div>
        {unread > 0 && (
          <button className="chat-new" onClick={() => void history(false)}>
            <ArrowDown size={14} />
            {unread} 条新消息，回到最新
          </button>
        )}
        <footer className="chat-compose">
          {error && (
            <div role="alert" className="chat-alert">
              {error}
              {needsLogin && <Link href="/login">前往登录</Link>}
            </div>
          )}
          {reply && (
            <div className="chat-reply-preview">
              <Reply size={16} />
              <span>
                回复 {reply.user.name}：{reply.content.slice(0, 90)}
              </span>
              <button aria-label="取消引用回复" onClick={() => setReply(null)}>
                <X size={16} />
              </button>
            </div>
          )}
          <label className="sr-only" htmlFor="chat-content">
            聊天消息
          </label>
          <textarea
            id="chat-content"
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="分享一点今天的收获…"
          />
          <div className="chat-compose-bottom">
            <span>Enter 发送 · Shift + Enter 换行</span>
            <Button disabled={!connected || !text.trim() || pending.length >= 5} onClick={send}>
              发送
              <Send size={15} />
            </Button>
          </div>
        </footer>
      </section>
      <aside className="chat-aside">
        <section className="community-card">
          <span className="eyebrow">LEARNING TOGETHER</span>
          <h3>
            一个人走得快，
            <br />
            一起走得更远。
          </h3>
          <p>学习不是孤军奋战。在这里，遇见同样认真生活的人。</p>
          <div className="online-count">
            <Users size={18} />
            <strong>{online}</strong>
            <span>位伙伴在线</span>
          </div>
        </section>
        <section className="chat-guidelines">
          <ShieldCheck size={23} />
          <h3>让讨论更有温度</h3>
          <ul>
            <li>友好交流，尊重不同的学习节奏。</li>
            <li>提问时补充背景，让答案更有帮助。</li>
            <li>这是公共聊天室，请勿发送私人信息。</li>
          </ul>
        </section>
      </aside>
    </div>
  );
}
