import Link from 'next/link';
import { notFound } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, FileText, Download } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { db } from '@/lib/db/runtime';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const plan = await db.plan.findFirst({
    where: { id, userId: user.id },
    include: { tasks: true },
  });
  if (!plan) notFound();
  return (
    <>
      <Link className="back-link" href="/plans">
        <ArrowLeft size={16} />
        返回学习计划
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR LEARNING ROADMAP</p>
          <h1>{plan.title}</h1>
          <p>{plan.description}</p>
        </div>
        <FileText className="heading-icon" size={30} />
      </div>
      <section className="reader-card">
        <div className="section-heading">
          <h2>原始学习计划</h2>
          <a className="text-action" href={`/api/plans/${id}/document`} download>
            <Download size={16} />
            下载 Markdown
          </a>
        </div>
        <div className="markdown-preview">
          {plan.markdown ? (
            <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]}>
              {plan.markdown}
            </ReactMarkdown>
          ) : (
            <p>这是一份手动创建的计划，可以返回计划页管理任务。</p>
          )}
        </div>
      </section>
      <section className="reader-card">
        <h2>
          任务进度 · {plan.tasks.filter((t) => t.done).length}/{plan.tasks.length}
        </h2>
        <ul className="reader-tasks">
          {plan.tasks.map((t) => (
            <li key={t.id}>
              <span className={t.done ? 'task-dot done' : 'task-dot'} />
              {t.title}
              <small>{t.dueOn}</small>
            </li>
          ))}
        </ul>
        <Link className="text-action" href="/plans">
          返回计划页更新任务状态 →
        </Link>
      </section>
    </>
  );
}
