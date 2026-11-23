'use client';
import { requestWithReadRetry } from '@/lib/http/client';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
type Doc = { id: string; title: string; content: string; status: string; error: string | null };
type Hit = {
  documentId: string;
  title: string;
  position: number;
  content: string;
  score: number;
  source: string;
};
export function Knowledge() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [hits, setHits] = useState<Hit[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const load = useCallback(async () => {
    const r = await requestWithReadRetry('/api/knowledge');
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    setDocs(d);
  }, []);
  useEffect(() => {
    requestWithReadRetry('/api/knowledge')
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        setDocs(d);
      })
      .catch((e) => setError(e.message));
    const timer = setInterval(() => load().catch(() => {}), 5000);
    return () => clearInterval(timer);
  }, [load]);
  async function submit(body: FormData | object) {
    const name =
      body instanceof FormData
        ? (body.get('file') as File | null)?.name
        : (body as { title?: string }).title;
    if (
      name &&
      docs.some((d) => d.title === name) &&
      !window.confirm('同名资料会被替换，并重新建立索引。确定继续？')
    )
      return;
    setPending(true);
    setError('');
    try {
      const r = await requestWithReadRetry('/api/knowledge', {
        method: 'POST',
        ...(body instanceof FormData
          ? { body }
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setPending(false);
    }
  }
  return (
    <section>
      <h1 className="scene-page-title text-3xl font-semibold">个人知识库</h1>
      <p className="my-4 text-sm text-stone-500">
        上传 TXT、Markdown、PDF 或 DOCX，或粘贴正文。后台处理完成后可检索并供 AI 引用。
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <form
          className="space-y-3 rounded-xl bg-white p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            submit({ title: f.get('title'), content: f.get('content') });
          }}
        >
          <label className="block">
            资料名称
            <input
              required
              maxLength={160}
              name="title"
              className="mt-2 w-full rounded border p-2"
            />
          </label>
          <label className="block">
            资料正文
            <textarea
              required
              minLength={10}
              maxLength={200000}
              name="content"
              className="mt-2 min-h-36 w-full rounded border p-2"
            />
          </label>
          <Button disabled={pending}>导入资料</Button>
        </form>
        <form
          className="space-y-4 rounded-xl bg-white p-5"
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <label className="block">
            选择文件（最多 5 MB）
            <input
              type="file"
              name="file"
              required
              accept=".txt,.md,.pdf,.docx"
              className="mt-3 block w-full text-sm"
            />
          </label>
          <Button disabled={pending}>上传文件</Button>
          <p className="text-sm text-stone-500">
            扫描 PDF 请先 OCR。处理失败会显示原因，可删除后重新上传。
          </p>
        </form>
      </div>
      <form
        className="my-6 flex flex-wrap gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          try {
            const query = String(new FormData(e.currentTarget).get('query'));
            const r = await requestWithReadRetry(
              '/api/knowledge?query=' + encodeURIComponent(query),
            );
            const d = await r.json();
            if (!r.ok) throw Error(d.error);
            setHits(d);
          } catch (e) {
            setError(e instanceof Error ? e.message : '检索失败');
          }
        }}
      >
        <input
          name="query"
          aria-label="检索问题"
          required
          maxLength={1000}
          className="min-w-0 flex-1 rounded border p-3"
        />
        <Button>检索资料</Button>
      </form>
      {hits.map((h, i) => (
        <article key={i} className="my-3 rounded-xl bg-emerald-50 p-4">
          <h2>
            {h.title} · 片段 {h.position + 1} · {h.source === 'vector' ? '向量' : '关键词'}检索
          </h2>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{h.content}</p>
        </article>
      ))}
      <h2 className="my-5 text-xl">我的资料</h2>
      {!docs.length && <p>还没有导入资料。</p>}
      {docs.map((d) => (
        <article key={d.id} className="my-4 rounded-xl bg-white p-5">
          <h3 className="font-semibold">{d.title}</h3>
          <p className="my-2 text-sm">
            处理状态：{d.status}
            {d.error ? ' · ' + d.error : ''}
          </p>
          <details className="my-3">
            <summary>查看原文</summary>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-sm">
              {d.content}
            </pre>
          </details>
          <Button
            disabled={pending}
            onClick={async () => {
              if (!window.confirm('删除这份资料及其搜索索引？')) return;
              setPending(true);
              try {
                const r = await requestWithReadRetry('/api/knowledge', {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: d.id }),
                });
                if (!r.ok) throw Error('删除失败');
                await load();
                setHits([]);
              } catch (e) {
                setError(e instanceof Error ? e.message : '删除失败');
              } finally {
                setPending(false);
              }
            }}
          >
            删除资料
          </Button>
        </article>
      ))}
    </section>
  );
}
