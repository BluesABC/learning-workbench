import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, FileText, ArrowUpRight, Feather } from 'lucide-react';
import { getSession } from '@/lib/auth/session';
import { listDocuments } from '@/features/documents/service';
import { CreateDocument } from '@/features/documents/create-document';
export const metadata: Metadata = { title: '学习资料' };
export default async function DocumentsPage() {
  const session = await getSession();
  const docs = session ? await listDocuments(session.user.id) : [];
  return (
    <>
      <header className="page-heading">
        <div>
          <p className="eyebrow">THOUGHTS WORTH KEEPING</p>
          <h1>学习资料</h1>
          <p>收藏思考，整理笔记，留下理解的痕迹。</p>
        </div>
        <span className="heading-icon">
          <BookOpen size={27} />
        </span>
      </header>
      <div className="documents-toolbar">
        {session ? (
          <>
            <CreateDocument />
            <Link className="text-action" href="/knowledge">
              个人知识库
              <ArrowUpRight size={14} />
            </Link>
          </>
        ) : (
          <Link className="app-button" href="/login">
            登录后创建文档
          </Link>
        )}
        <span>{docs.length} 份笔记，记录成长的轨迹</span>
      </div>
      {docs.length ? (
        <ul className="document-grid">
          {docs.map((d) => (
            <li key={d.id}>
              <Link href={`/documents/${d.id}`} className="document-card">
                <span className="document-card-icon">
                  <FileText size={23} />
                </span>
                <span className="document-version">版本 {d.version}</span>
                <h2>{d.title}</h2>
                <p>每一次整理，都是理解的加深。</p>
                <footer>
                  <span>打开笔记</span>
                  <ArrowUpRight size={16} />
                </footer>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="documents-empty">
          <span>
            <Feather size={32} />
          </span>
          <h2>这里，留给下一次灵感</h2>
          <p>从一份笔记开始，把学到的知识变成自己的理解。</p>
        </div>
      )}
    </>
  );
}
