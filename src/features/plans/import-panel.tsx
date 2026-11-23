'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { UploadCloud, FileText, Check, ArrowRight, Plus, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/button';
import type { ImportedTask } from './markdown';
type Preview = {
  id: string;
  filename: string;
  markdown: string;
  title: string;
  tasks: ImportedTask[];
  method: string;
  truncated: boolean;
  totalTasks: number;
};
export function PlanImport({ onImported }: { onImported?: () => void }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    setPreview(null);
    setError('');
    try {
      const body = new FormData();
      body.set('file', file);
      const r = await fetch('/api/plans/import', { method: 'POST', body });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setPreview(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/plans/import', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: preview.id, title: preview.title, tasks: preview.tasks }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setPreview(null);
      onImported?.();
      router.push('/plans/' + d.id);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败');
    } finally {
      setBusy(false);
    }
  }
  function change(index: number, value: Partial<ImportedTask>) {
    if (preview)
      setPreview({
        ...preview,
        tasks: preview.tasks.map((t, i) => (i === index ? { ...t, ...value } : t)),
      });
  }
  return (
    <section className="import-panel">
      <div className="import-heading">
        <span className="icon-tile">
          <UploadCloud size={22} />
        </span>
        <div>
          <p className="eyebrow">BRING YOUR OWN PLAN</p>
          <h2>把一份文档，变成行动清单</h2>
          <p>上传 .md 学习计划，预览、调整任务后再确认导入。</p>
        </div>
      </div>
      <label
        className={dragging ? 'import-dropzone dragging' : 'import-dropzone'}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (busy) return;
          const files = e.dataTransfer.files;
          if (files.length !== 1) {
            setError('请每次上传一份 Markdown 学习计划');
            return;
          }
          void upload(files[0]);
        }}
      >
        <FileText size={25} />
        <span>
          {busy
            ? '正在读取文档…'
            : dragging
              ? '松开以读取学习计划'
              : '选择或拖入 Markdown 学习计划'}
        </span>
        <small>支持勾选清单、任务章节和普通列表 · 最大 1 MB</small>
        <input
          aria-label="上传 Markdown 学习计划"
          type="file"
          accept=".md,.markdown"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = '';
          }}
        />
      </label>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {preview && (
        <div className="import-preview" aria-label="计划导入预览">
          <div className="section-heading">
            <div>
              <p className="eyebrow">预览并确认</p>
              <h3>{preview.filename}</h3>
            </div>
            <button
              type="button"
              aria-label="关闭导入预览"
              onClick={() => setPreview(null)}
              disabled={busy}
            >
              <X size={20} />
            </button>
          </div>
          <label className="field-label">
            导入计划名称
            <input
              value={preview.title}
              maxLength={120}
              onChange={(e) => setPreview({ ...preview, title: e.target.value })}
            />
          </label>
          <p className="import-method">
            {preview.method} · 识别 {preview.totalTasks} 项任务
            {preview.truncated ? '，仅保留前 80 项，请检查' : ''}
          </p>
          <div className="import-task-list">
            {preview.tasks.map((t, i) => (
              <div className="import-task" key={i}>
                <input
                  aria-label={`导入任务 ${i + 1} 已完成`}
                  type="checkbox"
                  checked={t.done}
                  onChange={(e) => change(i, { done: e.target.checked })}
                />
                <input
                  aria-label={`导入任务 ${i + 1} 标题`}
                  value={t.title}
                  maxLength={160}
                  onChange={(e) => change(i, { title: e.target.value })}
                />
                <input
                  aria-label={`导入任务 ${i + 1} 日期`}
                  type="date"
                  value={t.dueOn || ''}
                  onChange={(e) => change(i, { dueOn: e.target.value || null })}
                />
                <button
                  aria-label={`移除导入任务 ${i + 1}`}
                  onClick={() =>
                    setPreview({ ...preview, tasks: preview.tasks.filter((_, n) => n !== i) })
                  }
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          <button
            className="text-action"
            disabled={preview.tasks.length >= 80}
            onClick={() =>
              setPreview({
                ...preview,
                tasks: [
                  ...preview.tasks,
                  { title: '', done: false, dueOn: null, priority: 'normal' },
                ],
              })
            }
          >
            <Plus size={16} />
            添加任务
          </button>
          {!preview.tasks.length && (
            <p className="muted-copy">未识别到任务。可手动添加，原始文档仍会完整保留。</p>
          )}
          <details className="source-preview">
            <summary>查看原始 Markdown</summary>
            <div className="markdown-preview">
              <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]}>
                {preview.markdown}
              </ReactMarkdown>
            </div>
          </details>
          <div className="import-footer">
            <span>
              <Check size={15} />
              保留原文 · 任务可继续编辑
            </span>
            <Button
              disabled={
                busy ||
                !preview.title.trim() ||
                !preview.tasks.length ||
                preview.tasks.some((t) => !t.title.trim())
              }
              onClick={() => void confirm()}
            >
              {busy ? '正在导入…' : '确认导入学习计划'}
              <ArrowRight size={16} />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
