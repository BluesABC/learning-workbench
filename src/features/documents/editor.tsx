'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { Button } from '@/components/ui/button';
type Draft = { title: string; content: string };
type Doc = Draft & { id: string; version: number };
type Revision = Draft & { id: string; version: number };
export function DocumentEditor({ initial }: { initial: Doc }) {
  const [draft, setDraft] = useState<Draft>({ title: initial.title, content: initial.content });
  const [version, setVersion] = useState(initial.version);
  const [status, setStatus] = useState('已保存');
  const [history, setHistory] = useState<Revision[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const saved = useRef<Draft>({ title: initial.title, content: initial.content });
  const current = useRef(draft);
  const [baseline, setBaseline] = useState<Draft>({
    title: initial.title,
    content: initial.content,
  });
  const versionRef = useRef(initial.version);
  const saving = useRef(false);
  const dirty = draft.title !== baseline.title || draft.content !== baseline.content;
  const save = useCallback(async () => {
    if (saving.current) return;
    const value = { ...current.current };
    if (!value.title.trim() || value.title.length > 120 || value.content.length > 200000) {
      setStatus('保存失败：请检查标题或正文长度');
      return;
    }
    saving.current = true;
    setStatus('保存中…');
    try {
      const r = await fetch(`/api/documents/${initial.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...value, version: versionRef.current }),
      });
      const data = await r.json();
      if (r.status === 409) {
        setStatus('版本冲突：其他页面已更新，当前草稿保留在编辑区。');
        return;
      }
      if (!r.ok) throw Error(data.error);
      saved.current = { title: value.title.trim(), content: value.content };
      setBaseline(saved.current);
      // 当前输入可能比正在保存的快照更新，不能以旧响应替换编辑器。
      if (current.current.title === value.title && current.current.content === value.content) {
        current.current = saved.current;
        setDraft(saved.current);
      }
      versionRef.current = data.version;
      setVersion(data.version);
      setHistory(null);
      setStatus(
        current.current.title === value.title && current.current.content === value.content
          ? '已保存'
          : '待保存',
      );
    } catch (e) {
      setStatus(`保存失败：${e instanceof Error ? e.message : '网络不可用'}`);
    } finally {
      saving.current = false;
    }
  }, [initial.id]);
  useEffect(() => {
    if (
      !dirty ||
      status.startsWith('版本冲突') ||
      status.startsWith('保存失败') ||
      status === '保存中…'
    )
      return;
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
  }, [draft, dirty, status, save, version]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      const d = current.current;
      if (d.title !== saved.current.title || d.content !== saved.current.content) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, []);
  useEffect(() => {
    const guard = (event: MouseEvent) => {
      if (!dirty || !(event.target instanceof Element)) return;
      const link = event.target.closest('a[href]');
      if (link?.hasAttribute('download')) return;
      if (link && !window.confirm('当前内容尚未保存，确定离开？')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', guard, true);
    return () => document.removeEventListener('click', guard, true);
  }, [dirty]);
  function edit(next: Draft) {
    current.current = next;
    setDraft(next);
    if (!status.startsWith('版本冲突')) setStatus('待保存');
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([current.current.content], { type: 'text/markdown;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `${current.current.title.replace(/[\\/:*?"<>|]/g, '_') || '文档'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function showHistory() {
    setHistoryError('');
    try {
      const r = await fetch(`/api/documents/${initial.id}/revisions`);
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setHistory(d);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : '读取失败');
    }
  }
  async function reloadLatest() {
    if (
      !window.confirm(
        '将采用服务器最新内容，替换编辑区草稿。需要保留当前内容时，请先导出 Markdown。',
      )
    )
      return;
    try {
      const r = await fetch(`/api/documents/${initial.id}`);
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      saved.current = { title: d.title, content: d.content };
      setBaseline(saved.current);
      current.current = saved.current;
      setDraft(saved.current);
      versionRef.current = d.version;
      setVersion(d.version);
      setStatus('已保存');
      setHistory(null);
    } catch {
      setStatus('保存失败：无法读取最新版本');
    }
  }
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">文档工作台</h1>
        <Link href="/documents" className="text-sm text-emerald-800 underline">
          返回资料
        </Link>
      </div>
      <label className="block text-sm">
        文档标题
        <input
          value={draft.title}
          onChange={(e) => edit({ ...draft, title: e.target.value })}
          maxLength={120}
          className="mt-2 w-full rounded-xl border border-stone-300 bg-white p-3"
        />
      </label>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <p role="status" className="text-sm text-stone-600">
          {status} · 版本 {version}
        </p>
        <Button
          disabled={!dirty || status === '保存中…' || status.startsWith('版本冲突')}
          onClick={() => void save()}
        >
          立即保存
        </Button>
        <Button onClick={download}>导出 Markdown</Button>
        <Button onClick={() => void showHistory()}>版本历史</Button>
      </div>
      {status.startsWith('版本冲突') && (
        <div role="alert" className="mb-5 rounded-xl bg-amber-50 p-4">
          <p>为避免覆盖他人的修改，自动保存已暂停。可先导出当前草稿，再采用服务器版本。</p>
          <Button onClick={() => void reloadLatest()}>采用服务器最新版本</Button>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <label className="block text-sm">
          Markdown 正文
          <textarea
            value={draft.content}
            onChange={(e) => edit({ ...draft, content: e.target.value })}
            maxLength={200000}
            spellCheck={false}
            className="mt-2 min-h-[420px] w-full resize-y rounded-xl border border-stone-300 bg-white p-4 font-mono text-sm leading-7"
          />
        </label>
        <section aria-label="Markdown 预览" className="min-w-0">
          <h2 className="text-sm">实时预览</h2>
          <div className="markdown-preview mt-2 min-h-[420px] overflow-x-auto break-words rounded-xl border border-stone-200 bg-white p-5">
            {draft.content ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} skipHtml>
                {draft.content}
              </ReactMarkdown>
            ) : (
              <p className="text-stone-400">开始写下你的第一段笔记。</p>
            )}
          </div>
        </section>
      </div>
      {historyError && <p role="alert">{historyError}</p>}
      {history && (
        <section aria-label="版本历史" className="mt-6 rounded-xl bg-white p-5">
          <h2 className="text-xl">版本历史</h2>
          <p className="my-3 text-sm text-stone-500">
            最近 50 个版本。恢复内容后会保存为新版本，旧版本继续保留。
          </p>
          {history.map((r) => (
            <details key={r.id} className="border-b border-stone-200 py-3">
              <summary>
                版本 {r.version} · {r.title}
              </summary>
              <pre className="my-3 max-h-40 overflow-auto whitespace-pre-wrap text-sm">
                {r.content || '（空白文档）'}
              </pre>
              <Button
                disabled={dirty || status === '保存中…' || status.startsWith('版本冲突')}
                onClick={() => edit({ title: r.title, content: r.content })}
              >
                恢复版本 {r.version} 到编辑区
              </Button>
            </details>
          ))}
        </section>
      )}
    </section>
  );
}
